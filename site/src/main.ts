// The windows on this page are the Pine app itself: its own page (app/index.html, as pine builds it), each
// in a frame of the window's size that is scaled to its place in the grid. Instead of a daemon the app has
// a recording of one (app/reel.js, scripts/capture.mjs), so what moves in a window is the app at work: a
// message is typed, the agent answers, a diff opens. This file puts the frames in, draws the pointer of
// the hand that works them, and keeps the lists beside them in step. Everything else on the page is CSS.

import { Browser, Modeller, type Tween } from "./apps";
import { initBenchmarks } from "./benchmarks";
import { SAYS } from "./says";

const still = matchMedia("(prefers-reduced-motion: reduce)");
const num = (el: Element, name: string, or = 0) => Number(getComputedStyle(el).getPropertyValue(name)) || or;

type Reel = { play(): void; pause(): void; seek(name: string): Promise<void>; slot(): { x: number; y: number } | undefined; dock(over?: boolean): Promise<void>; stepped(): void; follow(t: number): void };
type Said = { reel: string; type: "ready" | "chapter" | "end" | "pointer" | "view" | "scroll" | "torn" | "fresh" | "step" | "clock" | "sent" | "say" | "keys"; t?: number; carried?: string; name?: string; ms?: number; parts?: Record<string, number>; x?: number; y?: number; dy?: number; down?: boolean; grab?: boolean; off?: boolean };

/** How quickly something that follows comes to where it is going: after this long, two thirds of the way is done. */
const TAU = 110;
/** A step of following, however long the frame was. */
const damp = (from: number, to: number, ms: number, tau = TAU) => to + (from - to) * Math.exp(-ms / tau);

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// The pictures of machines (scripts/renders/scene.py). Each screen in one is a page of --pw x --ph points, laid on the glass by a
// matrix that takes its corners to where they are in the picture: top left, top right, bottom right, bottom left.
type Corners = [number, number][];
const GLASS: Record<string, Record<string, Corners>> = {
	laptop: {"laptop": [[0.36826, 0.07353], [0.80691, 0.18312], [0.75083, 0.56145], [0.32251, 0.44298]]},
	pair: {"laptop": [[0.15678, 0.24267], [0.44273, 0.17858], [0.46356, 0.50372], [0.18256, 0.57147]], "other": [[0.54646, 0.05876], [0.82478, 0.10911], [0.80338, 0.43096], [0.5296, 0.37767]]},
	phone: {"phone": [[0.47499, 0.04059], [0.84485, 0.14981], [0.55275, 0.85498], [0.1641, 0.73191]]},
};
/** The matrix that lays a page of w x h on four corners, given in pixels. */
function lay(w: number, h: number, [a, b, c, d]: Corners): string {
	const dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0];
	const dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1];
	const n = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / n, k = (dx1 * sy - sx * dy1) / n;
	const m = [(b[0] - a[0] + g * b[0]) / w, (b[1] - a[1] + g * b[1]) / w, 0, g / w, (d[0] - a[0] + k * d[0]) / h, (d[1] - a[1] + k * d[1]) / h, 0, k / h, 0, 0, 1, 0, a[0], a[1], 0, 1];
	return `matrix3d(${m.map((x) => x.toFixed(8)).join()})`;
}
for (const photo of document.querySelectorAll<HTMLElement>("[data-photo]")) {
	const bed = photo.querySelector<HTMLElement>(".lay")!, glass = GLASS[photo.dataset.photo!];
	const fit = () => {
		for (const s of bed.querySelectorAll<HTMLElement>("[data-screen]")) s.style.transform = lay(num(s, "--pw"), num(s, "--ph"), glass[s.dataset.screen!].map(([x, y]) => [x * bed.clientWidth, y * bed.clientHeight]) as Corners);
	};
	fit();
	new ResizeObserver(fit).observe(bed);
}

const POINTER = '<svg viewBox="0 0 24 24"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.6 3-1.3-2.8-6.5H18L5 2.5Z"/></svg><b></b><span></span>';

for (const shot of document.querySelectorAll<HTMLElement>("[data-reel]")) {
	/** The story it plays. Where others follow (data-chain or data-then), their chapters are named "story:chapter". */
	const home = shot.dataset.reel!;
	const chain = (shot.dataset.chain ?? [home, shot.dataset.then].filter(Boolean).join(" ")).split(" ").filter(Boolean);
	let story = home;
	const full = (chapter: string) => (story === home ? chapter : `${story}:${chapter}`);
	/** A story in parts that follow one another, each with a line in a list (hero, code); or parts of their own, one shown at a time (events). */
	const apart = shot.hasAttribute("data-apart");
	/** Drawn at 1:1 native Pine UI scale and scrollable inside the frame. */
	const native = shot.hasAttribute("data-native");
	const section = shot.closest("section");
	const modes = [...(section?.querySelectorAll<HTMLElement>("[data-mode]") ?? [])];
	const marks = [...(section?.querySelectorAll<HTMLElement>("[data-show]") ?? [])];
	/** A mark may stand for several chapters that follow each other ("steps goal"): a click starts the first. */
	const partsOf = (m: HTMLElement) => m.dataset.show!.split(" ");
	// (A window without a list beside it names its parts itself.)
	const names = [...new Set(marks.length ? marks.flatMap(partsOf) : (shot.dataset.at ?? "").split(" ").filter(Boolean))];
	const list = marks[0]?.parentElement;
	/** What happened, over the window that shows what Pine made of it (events). */
	const cards = [...(shot.parentElement?.querySelectorAll<HTMLElement>("[data-for]") ?? [])];
	const holdButton = (list ?? section)?.querySelector<HTMLButtonElement>("[data-hold]");

	/** The line over the window that says what happens in it. */
	const line = section?.querySelector<HTMLElement>("[data-say]");
	const tell = (name?: string) => {
		const text = name && SAYS[name];
		if (!line || !text || line.lastElementChild?.textContent === text) return;
		for (const old of line.children) { old.classList.add("off"); setTimeout(() => old.remove(), 260); }
		line.append(Object.assign(document.createElement("span"), { textContent: text }));
	};
	/** What came of it is told as well, once it has. */
	let done = false;
	const deal = () => {
		for (const c of cards) {
			const keys = (c.dataset.for ?? "").split(" ");
			c.classList.toggle("on", keys.includes(at) || (done && keys.includes(`${at}:done`)));
		}
	};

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
		hand.style.transform = `translate(${(point.x - num(shot, "--xv")) * s}px, ${(point.y - num(shot, "--yv")) * s}px) scale(var(--ps, 1))`;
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
	/** The keys the owner pressed, where a step is done by them. */
	const chip = shot.appendChild(Object.assign(document.createElement("kbd"), { className: "keys" }));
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

	/** Something on the page around the window, over a time that stands still while the window does. What was begun for a window that is gone never ends. */
	const tween: Tween = (ms, step) => new Promise((done) => {
		const mine = turn;
		let t = 0, was = performance.now();
		const tick = (now: number) => {
			if (turn !== mine) return;
			if (seen && !stopped) t += Math.min(50, now - was);
			was = now;
			step(Math.min(1, t / ms));
			if (t < ms) requestAnimationFrame(tick);
			else done();
		};
		requestAnimationFrame(tick);
	});

	/**
	 * A tab that is let go outside the window becomes a window of its own: the app once more, with that conversation in
	 * it and nothing else. It is loaded when its chapter starts, opens under the hand when the tab is let go, is set
	 * down over the corner of this one, and after a while the hand takes it back to the row of tabs.
	 */
	let second: HTMLElement | undefined;
	const tear = () => {
		if (!shot.dataset.torn || second) return;
		second = shot.appendChild(Object.assign(document.createElement("div"), { className: "shot torn" }));
		const inside = second.appendChild(Object.assign(document.createElement("div"), { className: "win" }));
		const chapter = at.split(":").pop();
		const app = Object.assign(document.createElement("iframe"), { className: "app on", title: "The Pine app, a second window", tabIndex: -1, inert: true, src: `/app/#story=${story}&at=${chapter}&only=${shot.dataset.torn}` });
		app.setAttribute("aria-hidden", "true");
		inside.append(app);
		second.style.setProperty("--s", String(second.clientWidth / num(second, "--wv", 640)));
	};
	const mend = () => { second?.remove(); second = undefined; };
	async function trip() {
		const el = second, app = reel();
		if (!el || !app) return;
		const s = num(shot, "--s", 1), held = { x: 150 * num(el, "--s", 1), y: 20 * num(el, "--s", 1) };
		/** The window with its title at a place of this one, in pixels, and the hand on it. */
		const put = (x: number, y: number, size: number) => {
			el.style.transform = `translate(${x - el.offsetLeft - held.x * size}px, ${y - el.offsetTop - held.y * size}px) scale(${size})`;
			hand.style.transform = `translate(${x}px, ${y}px)`;
		};
		const rest = { x: el.offsetLeft + held.x, y: el.offsetTop + held.y };
		const from = point ? { x: (point.x - num(shot, "--xv")) * s, y: (point.y - num(shot, "--yv")) * s } : rest;
		const aimEase = (t: number) => {
			const c = Math.max(0, Math.min(1, t));
			const sc = c * c * (3 - 2 * c);
			return sc * 0.45 + (1 - (1 - c) ** 3) * 0.55;
		};
		const fly = (a: typeof rest, b: typeof rest, z0: number, z1: number, ms: number) => {
			const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
			const bow = Math.min(36, dist * 0.08);
			const cx = (a.x + b.x) / 2 + (dist ? (-dy / dist) * bow : 0);
			const cy = (a.y + b.y) / 2 + (dist ? (dx / dist) * bow : 0);
			return tween(ms, (t) => {
				const e = aimEase(t), u = 1 - e;
				put(u * u * a.x + 2 * u * e * cx + e * e * b.x, u * u * a.y + 2 * u * e * cy + e * e * b.y, z0 + (z1 - z0) * e);
			});
		};
		const moveHand = (a: typeof rest, b: typeof rest, ms: number) => tween(ms, (t) => {
			const e = aimEase(t);
			hand.style.transform = `translate(${a.x + (b.x - a.x) * e}px, ${a.y + (b.y - a.y) * e}px)`;
		});
		hand.querySelector("span")!.textContent = "";
		el.classList.add("live");
		hand.classList.add("on", "grab");
		if (still.matches) { put(rest.x, rest.y, 1); hand.classList.remove("on", "grab"); return; }
		await fly(from, rest, 0.44, 1, 480);
		el.classList.add("down");
		hand.classList.remove("grab");
		// Gently relax cursor slightly off the titlebar while viewer sees both windows side by side.
		const idle = { x: rest.x + 42, y: rest.y + 52 };
		await moveHand(rest, idle, 260);
		await tween(880, () => {});
		tell("layout:back");
		// Smoothly move cursor back to the popped-out window's titlebar, grab it, and carry it up to dock.
		await moveHand(idle, rest, 280);
		hand.classList.add("grab");
		await tween(120, () => {});
		el.classList.remove("down");
		const slot = app.slot() ?? { x: 300, y: 20 };
		const to = { x: (slot.x - num(shot, "--xv")) * s + 24, y: slot.y * s };
		void tween(380, () => {}).then(() => app.dock(true));
		await fly(rest, to, 1, 0.46, 580);
		await tween(180, () => {});
		el.classList.add("gone");
		hand.classList.remove("grab");
		await app.dock(false);
		await tween(140, () => {});
		mend();
	}

	// ---- the window Pine works in, and the window of somebody else

	const screen = shot.closest<HTMLElement>(".screen");
	/** The browser and the 3D app beside the window: the recording stops at each call until its step is done. */
	const beside = "beside" in shot.dataset ? { browser: new Browser(tween), computer: new Modeller(tween) } as Record<string, Browser | Modeller> : undefined;
	let steps = 0;
	for (const app of Object.values(beside ?? {})) screen!.append(app.el);
	/** What Pine draws around the whole screen while it works another app (in the browser its tab has the border). */
	const steer = beside && screen!.appendChild(Object.assign(document.createElement("div"), { className: "steer", innerHTML: "<p>Pine is using your computer</p>" }));

	/**
	 * Whose window stands beside this one: the owner's other computer, or a friend who joins the conversation. It plays
	 * a recording of its own that was made at the same time, and keeps to the clock of this one.
	 */
	const seat = shot.dataset.guest ? section!.querySelector<HTMLElement>("[data-seat]")! : undefined;
	const seatHand = seat && seat.appendChild(Object.assign(document.createElement("i"), { className: "pointer", innerHTML: POINTER }));
	seatHand?.setAttribute("aria-hidden", "true");
	let guest: HTMLIFrameElement | undefined;
	let stale = false;
	let spoke = 0;
	const guestReel = () => (guest?.contentWindow as (Window & { reel?: Reel }) | null | undefined)?.reel;
	const settle = () => {
		if (!seat || !guest) return;
		// (In a machine's screen the window is as large as the screen; on the page it is scaled to its place.)
		const w = num(seat, "--pw", num(seat, "--w", 500)), s = seat.clientWidth / w;
		guest.style.width = `${w}px`;
		guest.style.height = `${seat.clientHeight / s}px`;
		guest.style.transform = `scale(${s})`;
		seat.style.setProperty("--s", String(s));
	};
	if (seat) new ResizeObserver(settle).observe(seat);
	const enter = () => {
		if (!seat || !guest) return;
		for (const f of seat.querySelectorAll("iframe")) if (f !== guest) setTimeout(() => f.remove(), 450);
		guest.classList.add("on");
		seat.classList.add("live");
	};
	/** The link comes to the friend's computer as a message, and is opened there. */
	const letter = shot.dataset.late ? seat?.querySelector<HTMLElement>(".letter") : undefined;
	const guestStory = () => (story === home ? shot.dataset.guest : shot.dataset.thenGuest);
	const isLate = (chapter: string) => Boolean(shot.dataset.late) && full(chapter) === shot.dataset.late;
	const arrive = () => letter?.classList.remove("in", "pressed");
	const enterBy = async () => {
		if (!letter || letter.classList.contains("in")) return;
		letter.classList.add("in");
		await tween(900, () => {});
		letter.classList.add("pressed");
	};
	const invite = (chapter: string) => {
		const gs = guestStory();
		if (!seat || !gs || (guest && !stale)) return;
		stale = false;
		const late = isLate(chapter);
		seat.classList.toggle("waiting", late);
		if (late) { seat.classList.remove("live"); for (const f of seat.querySelectorAll("iframe")) { f.classList.remove("on"); setTimeout(() => f.remove(), 450); } }
		guest = Object.assign(document.createElement("iframe"), { className: "app", title: "Another window of Pine", tabIndex: -1, inert: true, src: `/app/#story=${gs}&at=${chapter}` });
		guest.setAttribute("aria-hidden", "true");
		seat.append(guest);
		settle();
	};
	/** On a narrow screen one of the two shows: the one where something happens. */
	const look = (there: boolean) => {
		clearTimeout(spoke);
		if (there) spoke = window.setTimeout(() => look(false), 2400);
		shot.closest("[data-photo]")?.classList.toggle("there", there);
	};
	if (seat) addEventListener("message", (e) => {
		const said = e.data as Said;
		if (e.origin !== location.origin || !guest || e.source !== guest.contentWindow) return;
		// (Who comes later is there from the first thing that happens in their window.)
		if (said.type === "ready" && (!isLate(said.name ?? "") || still.matches)) { seat.classList.remove("waiting"); enter(); }
		else if (said.type === "clock") { seat.classList.remove("waiting"); enter(); look(true); }
		else if (said.type === "pointer" && seatHand) {
			if (said.off) seatHand.classList.remove("on");
			else {
				const s = num(seat, "--s", 1);
				seatHand.style.transform = `translate(${(said.x ?? 0) * s}px, ${(said.y ?? 0) * s}px) scale(var(--ps, 1))`;
				seatHand.classList.add("on");
				seatHand.querySelector("span")!.textContent = said.carried ?? "";
				if (said.down) { seatHand.classList.remove("click"); void seatHand.offsetWidth; seatHand.classList.add("click"); }
			}
		}
	});

	/** The phone as it lies there: something comes in, and a tap on it opens the app. */
	const lock = screen?.querySelector<HTMLElement>(".lock");
	async function unlock() {
		if (still.matches) return void lock!.classList.add("open");
		tell("phone:lock");
		await tween(350, () => {});
		lock!.classList.add("rung");
		await tween(1200, () => {});
		lock!.classList.add("tapped");
		await tween(240, () => {});
		lock!.classList.add("open");
		lock!.classList.remove("tapped");
		await tween(280, () => {});
		opened = true;
		if (seen && may()) reel()?.play();
	}
	let opened = false;

	/** The app, loaded anew: from the story's start, or from one of its checkpoints. */
	function load(from?: string) {
		const [chapter, of] = (from ?? "").split(":").reverse();
		story = of ?? home;
		arrive();
		seat?.classList.remove("waiting");
		mend();
		steps = 0;
		for (const [name, app] of Object.entries(beside ?? {})) { app.reset(); if (app instanceof Modeller) void app.load(); else if (name === story) app.open(); }
		lock?.classList.remove("open", "rung");
		steer?.classList.remove("on");
		if (still.matches && !asked) (beside?.[story] as Modeller | undefined)?.finished?.();
		stale = true;
		look(false);
		ready = opened = false;
		shot.classList.remove("live");
		hand.classList.remove("on");
		seatHand?.classList.remove("on");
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
	const syncModes = (name: string) => {
		if (!modes.length) return;
		const activeStory = name.includes(":") ? name.split(":")[0] : home;
		for (const b of modes) b.setAttribute("aria-selected", String((b.dataset.mode ?? "").split(" ").includes(activeStory)));
		for (const m of marks) m.hidden = Boolean(m.dataset.in && !m.dataset.in.split(" ").includes(activeStory));
	};
	const mark = (name: string, ms?: number, each: Record<string, number> = {}) => {
		const was = at;
		at = name;
		if (ms) done = false;
		syncModes(name);
		deal();
		for (const m of marks) {
			const on = partsOf(m).includes(name);
			if (on && !m.classList.contains("on")) bring(m);
			// The line under a part runs for as long as the part takes (again, when it starts again).
			// (A line of several parts runs once through all of them.)
			const parts = partsOf(m), rest = parts.slice(parts.indexOf(name) + 1);
			if (on && ms && m.classList.contains("on") && parts.indexOf(was) >= 0 && parts.indexOf(was) < parts.indexOf(name)) continue;
			if (on && ms) m.style.setProperty("--show-ms", `${Math.round(rest.reduce((sum, part) => sum + (each[part.split(":").pop()!] ?? 0), ms))}ms`);
			if (on && !(apart && m.classList.contains("on") && was === name)) { m.classList.remove("on"); void m.offsetWidth; }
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

	/** After a story the next one in the chain, or back to the first. */
	const after = () => {
		const nextStory = chain.length > 1 ? chain[(chain.indexOf(story) + 1) % chain.length] : home;
		if (nextStory === home) return load(undefined);
		load(names.find((n) => n.startsWith(`${nextStory}:`)));
	};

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
			for (const f of win.querySelectorAll("iframe")) if (f !== frame) { f.classList.add("off"); setTimeout(() => f.remove(), 700); }
			if (lock) void unlock();
			else if (seen && may()) reel()?.play();
		} else if (said.type === "chapter" && said.name) {
			mark(full(said.name), said.ms, said.parts);
			if (said.name === "window") tear();
			invite(said.name);
		} else if (said.type === "torn") void trip();
		else if (said.type === "say") {
			tell(said.name);
			if (/-done$/.test(said.name!) || said.name === "done" || said.name === "goal-met") { done = true; deal(); }
			// (Pine gives the screen back when it is done.)
			if (said.name === "model-done") steer?.classList.remove("on");
			if (said.name === "share") arrive();
			if (said.name === "share-sent") void enterBy();
		} else if (said.type === "keys") {
			chip.textContent = said.name!;
			chip.classList.remove("on");
			void chip.offsetWidth;
			chip.classList.add("on");
		} else if (said.type === "step") {
			const app = beside?.[story];
			tell(`${story}:${steps}`);
			steer?.classList.toggle("on", app instanceof Modeller);
			if (app) void app.step(steps++).then(() => reel()?.stepped());
			else reel()?.stepped();
		} else if (said.type === "clock") {
			guestReel()?.follow(said.t!);
			guestReel()?.play();
		}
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
			}, apart ? 900 : 180); // (what an agent made of an event is there to be read)
		} else if (said.type === "view" && !("fixed" in shot.dataset)) {
			talk = said.x;
			if (!hand.classList.contains("on")) aim();
		} else if (said.type === "scroll" && typeof said.dy === "number") {
			window.scrollBy({ top: said.dy, behavior: "instant" });
		} else if (said.type === "pointer") {
			if (said.off) {
				hand.classList.remove("on", "grab");
				// The hand has left: after a moment the window shows the conversation again.
				if (room()) camHome = window.setTimeout(() => aim(), 1200);
				return;
			}
			point = { x: said.x ?? 0, y: said.y ?? 0 };
			if (room()) aim(point.x);
			place();
			hand.classList.add("on");
			hand.classList.toggle("grab", Boolean(said.grab));
			hand.querySelector("span")!.textContent = said.carried ?? "";
			if (said.down) { hand.classList.remove("click"); void hand.offsetWidth; hand.classList.add("click"); }
		}
	});

	for (const b of modes) {
		b.addEventListener("click", () => {
			const group = (b.dataset.mode ?? "").split(" ");
			const first = marks.find((m) => (m.dataset.in ?? "").split(" ").some((s) => group.includes(s)));
			if (first) go(partsOf(first)[0]);
		});
	}
	for (const m of marks) {
		const name = partsOf(m)[0];
		m.addEventListener("click", () => go(name));
		// A list of the sources: the one under the pointer plays, and stays while the pointer is on the list.
		if (m.closest("[data-hover]")) m.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { held = true; if (name !== at) go(name); } });
	}
	/** It goes on: with what was playing, or with what comes after it when that was over. */
	const on = () => {
		if (!ready || !seen || !may() || (lock && !opened && !still.matches)) return;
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
	// (The App Store first: only an Android phone gets Google Play in its place.)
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

initBenchmarks();
