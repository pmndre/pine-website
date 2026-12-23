// The windows on this page are the Pine app itself: its own page (app/index.html, as pine builds it), each
// in a frame of the window's size that is scaled to its place in the grid. Instead of a daemon the app has
// a recording of one (app/reel.js, scripts/capture.mjs), so what moves in a window is the app at work: a
// message is typed, the agent answers, a diff opens. This file puts the frames in, draws the pointer of
// the hand that works them, and keeps the lists beside them in step. Everything else on the page is CSS.

const still = matchMedia("(prefers-reduced-motion: reduce)");
const num = (el: Element, name: string, or = 0) => Number(getComputedStyle(el).getPropertyValue(name)) || or;

type Reel = { play(): void; pause(): void; seek(name: string): Promise<void> };
type Said = { reel: string; type: "ready" | "chapter" | "end" | "pointer" | "view" | "scroll" | "torn" | "fresh"; carried?: string; name?: string; ms?: number; x?: number; y?: number; dy?: number; down?: boolean; off?: boolean };

/** How quickly something that follows comes to where it is going: after this long, two thirds of the way is done. */
const TAU = 110;
/** A step of following, however long the frame was. */
const damp = (from: number, to: number, ms: number, tau = TAU) => to + (from - to) * Math.exp(-ms / tau);

const POINTER = '<svg viewBox="0 0 24 24"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.6 3-1.3-2.8-6.5H18L5 2.5Z"/></svg><b></b><span></span>';

for (const shot of document.querySelectorAll<HTMLElement>("[data-reel]")) {
	/** The story it plays. Where another one follows (data-then), a chapter of that one is named "story:chapter". */
	const home = shot.dataset.reel!;
	let story = home;
	const full = (chapter: string) => (story === home ? chapter : `${story}:${chapter}`);
	/** A story in parts that follow one another, each with a line in a list (hero, code); or parts of their own, one shown at a time (events). */
	const apart = shot.hasAttribute("data-apart");
	/** Drawn at 1:1 native Pine UI scale and scrollable inside the frame. */
	const native = shot.hasAttribute("data-native");
	const marks = [...(shot.closest("section")?.querySelectorAll<HTMLElement>("[data-show]") ?? [])];
	/** A mark may stand for several chapters that follow each other ("steps goal"): a click starts the first. */
	const partsOf = (m: HTMLElement) => m.dataset.show!.split(" ");
	// (A window without a list beside it names its parts itself.)
	const names = [...new Set(marks.length ? marks.flatMap(partsOf) : (shot.dataset.at ?? "").split(" ").filter(Boolean))];
	const list = marks[0]?.parentElement;
	const holdButton = (list ?? shot.closest(".stage"))?.querySelector<HTMLButtonElement>("[data-hold]");

	/** The window's height as the page says it; a window that fills the room it is given gets that room's height instead. */
	const high = shot.style.getPropertyValue("--h");
	const fit = () => {
		if (native) {
			shot.style.setProperty("--s", "1");
			shot.style.setProperty("--w", String(Math.round(shot.clientWidth)));
			shot.style.setProperty("--h", String(Math.round(shot.clientHeight)));
			aim();
			return;
		}
		const s = shot.clientWidth / num(shot, "--wv", 1280);
		shot.style.setProperty("--s", String(s));
		shot.style.setProperty("--h", getComputedStyle(shot).aspectRatio === "auto" && s ? String(Math.round(shot.clientHeight / s)) : high);
		aim();
	};

	// Where a window is wider than its place (a phone shows a part of it), the part that shows follows the hand:
	// to the side bar when it clicks there, to the panel when a diff opens, and back when it has left.
	let point: { x: number; y: number } | undefined;
	let talk: number | undefined;
	let cam = NaN, camTo = NaN, camFrame = 0, camHome = 0, camAt = 0;
	const room = () => Math.max(0, num(shot, "--win", 1280) - num(shot, "--wv", 1280));
	const place = () => {
		if (!point) return;
		const s = num(shot, "--s", 1);
		hand.style.transform = `translate(${(point.x - num(shot, "--xv")) * s}px, ${(point.y - num(shot, "--yv")) * s}px)`;
	};
	const pan = (now: number) => {
		camFrame = 0;
		const to = Math.min(room(), Math.max(0, camTo));
		cam = Math.abs(to - cam) < 0.6 ? to : damp(cam, to, Math.min(50, now - camAt), 180);
		camAt = now;
		shot.style.setProperty("--xc", cam.toFixed(1));
		place();
		if (cam !== to) camFrame = requestAnimationFrame(pan);
	};
	function aim(x?: number) {
		clearTimeout(camHome);
		// (Of a window that is fixed one part shows, wherever the hand goes.)
		if (!room() || "fixed" in shot.dataset) return void (shot.style.removeProperty("--xc"), (cam = NaN), place());
		// Where nothing is pointed at, the conversation shows: the app says where its middle is.
		const rest = talk === undefined ? num(shot, "--xh") : talk - num(shot, "--wv", 1280) / 2;
		if (Number.isNaN(cam)) cam = Math.min(room(), Math.max(0, rest));
		camTo = x === undefined ? rest : x - num(shot, "--wv", 1280) / 2;
		if (!camFrame) (camAt = performance.now()), (camFrame = requestAnimationFrame(pan));
	}

	const win = shot.appendChild(Object.assign(document.createElement("div"), { className: "win" }));
	const hand = shot.appendChild(Object.assign(document.createElement("i"), { className: "pointer", innerHTML: POINTER }));
	hand.setAttribute("aria-hidden", "true");
	fit();
	new ResizeObserver(fit).observe(shot);

	let frame: HTMLIFrameElement | undefined;
	let ready = false;
	let seen = false;
	/** The owner's pointer is on the list of sources (or reading inside a native window): what is shown stays. */
	let held = false;
	let reading = false;
	let at = names[0] ?? "";
	let turn = 0;
	/** The story is over, and nothing came after it because the window was off the screen. */
	let ended = false;
	/** With reduced motion nothing plays by itself: only what the owner asked for, by a click or by pointing. */
	let asked = false;
	/** The owner has stopped it with the button beside the list. */
	let stopped = false;
	const may = () => !stopped && (!still.matches || asked);
	const reel = () => (frame?.contentWindow as (Window & { reel?: Reel }) | null | undefined)?.reel;

	/**
	 * A tab that is let go outside the window goes to a window of its own, over the corner of this one: the app once
	 * more, with that conversation in it and nothing else. It is loaded when its chapter starts, and shown when the
	 * tab is let go.
	 */
	let second: HTMLElement | undefined;
	const tear = (show: boolean) => {
		if (!shot.dataset.torn) return;
		if (!second) {
			second = shot.appendChild(Object.assign(document.createElement("div"), { className: "shot torn" }));
			const inside = second.appendChild(Object.assign(document.createElement("div"), { className: "win" }));
			const app = Object.assign(document.createElement("iframe"), { className: "app on", title: "The Pine app, a second window", tabIndex: -1, inert: true, src: `/app/#story=${home}&at=${at}&only=${shot.dataset.torn}` });
			app.setAttribute("aria-hidden", "true");
			inside.append(app);
			second.style.setProperty("--s", String(second.clientWidth / num(second, "--wv", 640)));
		}
		if (show) second.classList.add("live");
	};
	const mend = () => { second?.remove(); second = undefined; };

	/** The app, loaded anew: from the story's start, or from one of its checkpoints. */
	function load(from?: string) {
		const [chapter, of] = (from ?? "").split(":").reverse();
		story = of ?? home;
		mend();
		ready = false;
		shot.classList.remove("live");
		hand.classList.remove("on");
		point = undefined;
		aim();
		const next = document.createElement("iframe");
		next.className = "app";
		next.title = "The Pine app";
		if (!native) {
			// It is a picture of the app at work: it takes no pointer, no keys and no focus.
			next.tabIndex = -1;
			next.inert = true;
			next.setAttribute("aria-hidden", "true");
		}
		turn++;
		next.src = `/app/#story=${story}${chapter ? `&at=${chapter}` : ""}${"phone" in shot.dataset ? "&phone=1" : ""}`;
		// The window that was there stays until the new one has drawn itself.
		frame = next;
		win.append(next);
	}
	/** On a narrow screen the list is a row that scrolls: the part that plays comes into it. (Only the row moves, never the page.) */
	const bring = (m: HTMLElement) => {
		if (!list || list.scrollWidth <= list.clientWidth + 1) return;
		const row = list.getBoundingClientRect(), box = m.getBoundingClientRect();
		list.scrollTo({ left: list.scrollLeft + box.left - row.left - (row.width - box.width) / 2, behavior: still.matches ? "instant" : "smooth" });
	};
	const mark = (name: string, ms?: number) => {
		at = name;
		for (const m of marks) {
			const on = partsOf(m).includes(name);
			if (on && !m.classList.contains("on")) bring(m);
			// The line under a part runs for as long as the part takes (again, when it starts again).
			if (on && ms) m.style.setProperty("--show-ms", `${Math.round(ms)}ms`);
			if (on) { m.classList.remove("on"); void m.offsetWidth; }
			m.classList.toggle("on", on);
			m.setAttribute("aria-pressed", String(on));
		}
	};
	const hold = (on: boolean) => {
		stopped = on;
		list?.classList.toggle("paused", on || !seen);
		holdButton?.classList.toggle("held", on);
		holdButton?.setAttribute("aria-label", on ? "Play" : "Pause");
	};
	const go = (name: string) => {
		asked = true;
		hold(false);
		ended = false;
		mark(name);
		if (!frame) return void load(name);
		// Parts of their own start in the app as it is, which is told that its pine started again. A part of a longer story needs the window that story has made by then: the app is loaded there.
		if (apart && ready) return void (reel()?.seek(name), seen && reel()?.play());
		load(name);
	};

	/** After a story its other one, where there is one, or the same from its start. */
	const after = () => load(story === home && shot.dataset.then ? names.find((n) => n.startsWith(`${shot.dataset.then}:`)) : undefined);

	/** Of parts of their own, the one after the one that played. (It is not something the owner asked for.) */
	const next = () => {
		const name = names[(names.indexOf(at) + 1) % names.length];
		mark(name);
		void reel()?.seek(name);
	};

	addEventListener("message", (e) => {
		const said = e.data as Said;
		if (e.origin !== location.origin || said?.reel !== story || e.source !== frame?.contentWindow) return;
		if (said.type === "ready") {
			ready = true;
			shot.classList.add("live");
			frame!.classList.add("on");
			for (const f of win.querySelectorAll("iframe")) if (f !== frame) setTimeout(() => f.remove(), 450);
			if (seen && may()) reel()?.play();
		} else if (said.type === "chapter" && said.name) {
			mark(full(said.name), said.ms);
			if (said.name === "window") tear(false);
		} else if (said.type === "torn") tear(true);
		else if (said.type === "fresh" && said.name && !still.matches) load(full(said.name));
		else if (said.type === "end" || said.type === "fresh") {
			// With reduced motion a part plays once, when it is asked for, and stays at its end.
			if (still.matches) return void ((ended = true), hold(true));
			// A story in parts starts over; of parts of their own the next one comes, unless the owner points at this one.
			// (Unless the owner has asked for another part meanwhile.)
			const was = turn, here = at;
			setTimeout(() => {
				if (turn !== was || at !== here || held || reading) return;
				// Nobody is looking: it goes on when the window is on the screen again.
				if (!seen || stopped) return void (ended = true);
				if (apart) next();
				else after();
			}, 350);
		} else if (said.type === "view" && !("fixed" in shot.dataset)) {
			talk = said.x;
			if (!hand.classList.contains("on")) aim();
		} else if (said.type === "scroll" && typeof said.dy === "number") {
			window.scrollBy({ top: said.dy, behavior: "instant" });
		} else if (said.type === "pointer") {
			if (said.off) {
				hand.classList.remove("on");
				// The hand has left: after a moment the window shows the conversation again.
				if (room()) camHome = window.setTimeout(() => aim(), 1200);
				return;
			}
			point = { x: said.x ?? 0, y: said.y ?? 0 };
			if (room()) aim(point.x);
			place();
			hand.classList.add("on");
			hand.querySelector("span")!.textContent = said.carried ?? "";
			if (said.down) { hand.classList.remove("click"); void hand.offsetWidth; hand.classList.add("click"); }
		}
	});

	for (const m of marks) {
		const name = partsOf(m)[0];
		m.addEventListener("click", () => go(name));
		// A list of the sources: the one under the pointer plays, and stays while the pointer is on the list.
		if (m.closest("[data-hover]")) m.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && (name !== at || !held)) { held = true; go(name); } });
	}
	/** It goes on: with what was playing, or with what comes after it when that was over. */
	const on = () => {
		if (!ready || !seen || !may()) return;
		if (!ended) return void reel()?.play();
		ended = false;
		if (apart) next();
		else after();
	};
	holdButton?.addEventListener("click", () => {
		if (still.matches && !asked) return void go(at);
		hold(!stopped);
		if (stopped) reel()?.pause();
		else on();
	});
	if (still.matches) hold(true);
	if (names.length) for (const m of marks) m.setAttribute("aria-pressed", String(m.classList.contains("on")));
	shot.closest("section")?.querySelector("[data-hover]")?.addEventListener("pointerleave", () => { held = false; });
	if (native) {
		shot.addEventListener("pointerenter", () => { reading = true; });
		shot.addEventListener("pointerleave", () => { reading = false; });
	}

	// The app is loaded when its window comes near the screen, and plays while it is on it.
	new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); if (frame) return; if (still.matches && names.length) mark(apart ? at : names[names.length - 1]); load(apart || still.matches ? at : undefined); } }, { rootMargin: "100% 0px" }).observe(shot);
	new IntersectionObserver(([e]) => {
		seen = e.isIntersecting;
		list?.classList.toggle("paused", stopped || !seen);
		if (!ready) return;
		if (seen && may()) on();
		else reel()?.pause();
	}, { threshold: 0.3 }).observe(shot);
}

// The live window: the app with a small pine of its own (app/live.js), which the visitor works themselves. The
// list beside it names its agents: a click brings one to the front, and the window says which one is.
for (const shot of document.querySelectorAll<HTMLElement>("[data-live]")) {
	const list = [...(shot.closest("section")?.querySelectorAll<HTMLElement>("[data-agent]") ?? [])];
	const fit = () => shot.style.setProperty("--s", String(shot.clientWidth / num(shot, "--wv", 1280)));
	const win = shot.appendChild(Object.assign(document.createElement("div"), { className: "win" }));
	fit();
	new ResizeObserver(fit).observe(shot);
	let frame: HTMLIFrameElement | undefined;
	let frameReady = false;
	let wanted = shot.dataset.live ?? "main";
	const mark = (agent: string) => { for (const li of list) li.classList.toggle("on", li.dataset.agent === agent); };
	const pick = (agent: string) => {
		wanted = agent;
		mark(agent);
		if (frameReady) frame?.contentWindow?.postMessage({ live: "show", agent }, location.origin);
	};
	mark(wanted);
	addEventListener("message", (e) => {
		const said = e.data as { live?: string; agent?: string };
		if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow || !said?.live) return;
		if (said.live === "ready") {
			frameReady = true;
			frame.classList.add("on");
			shot.classList.add("live");
			if (wanted !== (shot.dataset.live ?? "main")) frame.contentWindow?.postMessage({ live: "show", agent: wanted }, location.origin);
		} else if (said.live === "agent" && said.agent) {
			wanted = said.agent;
			mark(said.agent);
		} else if (said.live === "scroll" && typeof (said as { dy?: number }).dy === "number") {
			window.scrollBy({ top: (said as { dy: number }).dy, behavior: "instant" });
		}
	});
	for (const li of list) {
		li.tabIndex = 0;
		li.setAttribute("role", "button");
		li.addEventListener("click", () => pick(li.dataset.agent!));
		li.addEventListener("keydown", (e) => {
			if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(li.dataset.agent!); }
		});
	}
	// Loaded when it comes near the screen: until then it costs nothing.
	new IntersectionObserver(([e], o) => {
		if (!e.isIntersecting) return;
		o.disconnect();
		frame = Object.assign(document.createElement("iframe"), { className: "app", title: "The Pine app, live: click around", src: `/app/live.html#agent=${shot.dataset.live ?? "main"}` });
		win.append(frame);
	}, { rootMargin: "50% 0px" }).observe(shot);
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
	button.addEventListener("click", async () => {
		try {
			await navigator.clipboard.writeText(button.dataset.copy ?? "");
			button.textContent = "Copied";
		} catch {
			button.textContent = "Select it";
		}
		setTimeout(() => (button.textContent = "Copy"), 1600);
	});
}

// The install card: the app for the visitor's own computer first, the other systems one click away.
// What the browser says is a guess (Safari never says Apple silicon from Intel), so every other file
// is linked beside the button. The file names come from the latest release, asked of GitHub once;
// without an answer the buttons go to the release's page.
type Os = "mac" | "win" | "linux" | "phone";
const card = document.querySelector<HTMLElement>("[data-dl]");
if (card) {
	const tabs = [...card.querySelectorAll<HTMLButtonElement>(".os-tabs [data-os]")];
	const panes = [...card.querySelectorAll<HTMLElement>(".dl-os")];
	const show = (os: Os) => {
		for (const tab of tabs) { tab.setAttribute("aria-selected", String(tab.dataset.os === os)); tab.tabIndex = tab.dataset.os === os ? 0 : -1; }
		for (const pane of panes) pane.hidden = pane.dataset.os !== os;
	};
	for (const [i, tab] of tabs.entries()) {
		tab.addEventListener("click", () => show(tab.dataset.os as Os));
		tab.addEventListener("keydown", (e) => {
			const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
			if (!by) return;
			const to = tabs[(i + by + tabs.length) % tabs.length];
			show(to.dataset.os as Os);
			to.focus();
		});
	}

	// A phone gets the Phone tab, as Android or as iOS. iPadOS says it is a Mac, and only its touch tells it apart.
	const asked = new URLSearchParams(location.search).get("os");
	const ua = navigator.userAgent;
	const ios = asked === "ios" || /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
	const android = asked === "android" || /Android/.test(ua);
	const forced = asked === "ios" || asked === "android" ? "phone" : (asked as Os | null);
	const guessed: Os | null = ios || android ? "phone" : /Windows/.test(ua) ? "win" : /Mac OS X|Macintosh/.test(ua) ? "mac" : /Linux|X11/.test(ua) ? "linux" : null;
	const os = forced ?? guessed ?? "mac";
	const phone = card.querySelector<HTMLElement>('.dl-os[data-os="phone"]');
	// (The App Store first: only an Android phone gets the APK in its place.)
	if (phone) phone.dataset.phone = android && !ios ? "android" : "ios";
	// Sending the page to a computer means something only on a phone.
	if (guessed !== "phone") card.querySelector(".dl-share")?.setAttribute("hidden", "");
	show(os);
	// The first button of the page says what the visitor will get, and leads here, where the choice is.
	const first = document.querySelector<HTMLElement>("[data-dl-hero]");
	if (first && guessed) first.textContent = { mac: "Download for macOS", win: "Download for Windows", linux: "Download for Linux", phone: "Get Pine" }[guessed];

	// Chromium tells the architecture: the visitor's own kind of machine gets its file first, and the
	// line under the button offers the other one. Safari and Firefox do not tell it.
	const ud = (navigator as Navigator & { userAgentData?: { getHighEntropyValues(h: string[]): Promise<{ architecture?: string }> } }).userAgentData;
	const other: Record<Exclude<Os, "phone">, { arm: [string, string, string, string]; x86: [string, string, string, string] }> = {
		mac: { arm: ["mac-arm64", "mac-x64", "Apple silicon", "Intel Mac? Download for Intel"], x86: ["mac-x64", "mac-arm64", "Intel", "Apple silicon? Download for Apple silicon"] },
		win: { arm: ["win-arm64", "win-x64", "ARM", "x64 PC? Download for x64"], x86: ["win-x64", "win-arm64", "x64", "ARM PC? Download for ARM"] },
		linux: { arm: ["linux-appimage-arm64", "linux-appimage-x64", "arm64", "x86_64? AppImage for x86_64"], x86: ["linux-appimage-x64", "linux-appimage-arm64", "x86_64", "ARM? AppImage for arm64"] },
	};
	if (guessed && guessed !== "phone") ud?.getHighEntropyValues(["architecture"]).then(({ architecture }) => {
		const kind = architecture === "arm" ? "arm" : architecture === "x86" ? "x86" : null;
		if (!kind) return;
		const [main, alt, name, line] = other[guessed][kind];
		const pane = card.querySelector<HTMLElement>(`.dl-os[data-os="${guessed}"]`);
		const button = pane?.querySelector<HTMLAnchorElement>(".dl-btn");
		const altLink = pane?.querySelector<HTMLAnchorElement>("[data-dl-alt]");
		const info = pane?.querySelector("[data-dl-info]");
		if (!button || !altLink || !info?.firstChild) return;
		button.dataset.dlFile = main;
		altLink.dataset.dlFile = alt;
		const [question, label] = line.split("? ");
		altLink.textContent = label;
		const before = altLink.previousSibling;
		// Only the question just before the link changes: "Debian or Ubuntu? ... · ARM? " keeps its start.
		if (before?.textContent) before.textContent = before.textContent.replace(/[^·?]*\?\s*$/, (m) => `${m.startsWith(" ") ? " " : ""}${question}? `);
		info.firstChild.textContent = `${name} · `;
		// On Linux the .deb follows the AppImage: the visitor's own kind first, the other beside the other AppImage.
		const deb = pane?.querySelector<HTMLAnchorElement>("[data-dl-deb]");
		const altDeb = pane?.querySelector<HTMLAnchorElement>("[data-dl-alt-deb]");
		if (deb && altDeb) {
			deb.dataset.dlFile = kind === "arm" ? "linux-deb-arm64" : "linux-deb-x64";
			altDeb.dataset.dlFile = kind === "arm" ? "linux-deb-x64" : "linux-deb-arm64";
			altDeb.textContent = kind === "arm" ? ".deb for x86_64" : ".deb for arm64";
		}
		link();
	}).catch(() => {});

	const patterns: Record<string, RegExp> = {
		"mac-arm64": /-arm64\.dmg$/, "mac-x64": /-x64\.dmg$/,
		"win-x64": /-x64-setup\.exe$/, "win-arm64": /-arm64-setup\.exe$/,
		"linux-appimage-x64": /-x86_64\.AppImage$/, "linux-appimage-arm64": /-arm64\.AppImage$/,
		"linux-deb-x64": /-amd64\.deb$/,
		"linux-deb-arm64": /-arm64\.deb$/,
		android: /\.apk$/,
	};
	let assets: Array<{ name: string; browser_download_url: string }> = [];
	const link = () => {
		for (const a of document.querySelectorAll<HTMLAnchorElement>("[data-dl-file]")) {
			const hit = assets.find((x) => patterns[a.dataset.dlFile ?? ""]?.test(x.name));
			if (hit) a.href = hit.browser_download_url;
		}
	};
	fetch("https://api.github.com/repos/pmndre/pine/releases/latest")
		.then((r) => (r.ok ? r.json() : Promise.reject()))
		.then((release: { tag_name: string; assets: typeof assets }) => {
			assets = release.assets;
			for (const v of card.querySelectorAll("[data-dl-version]")) v.textContent = release.tag_name;
			link();
		})
		.catch(() => {});
}

// Send this page on to a computer: the system's share sheet where there is one (phones), else the address copied.
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-share]")) {
	const label = button.textContent;
	button.addEventListener("click", async () => {
		const url = `${location.origin}/#install`;
		try {
			if (navigator.share) await navigator.share({ title: "Pine", text: "Install Pine on this computer", url });
			else {
				await navigator.clipboard.writeText(url);
				button.textContent = "Link copied";
				setTimeout(() => (button.textContent = label), 1600);
			}
		} catch {}
	});
}
