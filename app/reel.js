// The Pine app's own page, played from a recording.
//
// This file is loaded into the app's page (app/index.html) before the app itself. It stands where the
// app's main process stands: it is `window.pine`, the bridge the page talks through, and answers every
// call with what the real daemon answered when the session was recorded (scripts/capture.mjs). The
// daemon's events come in as they came then, and what the owner did then (typed, clicked) is done again
// here, on the page's real controls. So everything that is drawn is drawn by the app.
//
//   app/index.html#story=code            the story, from its start
//   app/index.html#story=code&at=diff    from one of its checkpoints
//
// A story is app/stories/<name>.json:
//   epoch            the time of day at its start
//   state            what the main process says of itself (pine:state)
//   tl               what happened, in order: [t, "send", channel, args] | [t, "act", {...}] | [t, "mark", {...}]
//   calls, pool      every answer of the daemon: calls["GET /agents"] = [[t, index into pool], ...]
//   tabs             the tabs the app had the daemon keep, over time
//   invoke           what the main process answered to the rest (the terminal, mostly)
//   media            pictures the daemon served, as files beside the story
//
// The page that shows it (site/src/main.ts) is told where the pointer is and which chapter plays, by
// postMessage, and steers with window.reel: play(), pause(), seek(name).
(() => {
	"use strict";
	const q = new URLSearchParams(location.hash.slice(1));
	const NAME = q.get("story") || "layout";
	/** A window of one conversation, at the time of a checkpoint: nothing is played in it. */
	const ONLY = q.get("only");
	const host = window.parent !== window ? window.parent : null;
	const post = (type, more) => host?.postMessage({ reel: NAME, type, ...more }, location.origin);
	const pnow = () => performance.now();
	const macro = (() => {
		const ch = new MessageChannel();
		const waiting = [];
		ch.port1.onmessage = () => waiting.shift()?.();
		return () => new Promise((r) => (waiting.push(r), ch.port2.postMessage(0)));
	})();
	const raw = (ms) => new Promise((r) => setTimeout(r, ms));

	// ---- the clock: the recording's time, which the page takes for the time of day -------------------

	const clock = {
		base: 0, t0: 0, limit: 0, running: false,
		now() { return this.running ? Math.min(this.limit, this.base + (pnow() - this.t0)) : this.base; },
		set(t) { this.base = t; this.t0 = pnow(); this.limit = Math.max(this.limit, t); },
		run(limit) { this.base = this.now(); this.t0 = pnow(); this.limit = Math.max(limit, this.base); this.running = true; },
		stop() { this.base = this.now(); this.running = false; },
	};
	let epoch = Date.now();
	const RealDate = Date;
	class ReelDate extends RealDate {
		constructor(...a) { if (a.length) super(...a); else super(epoch + clock.now()); }
		static now() { return Math.round(epoch + clock.now()); }
	}
	window.Date = ReelDate;
	// The view panel runs a view in a frame of its own, which has a clock of its own: it is told this one's
	// time, a few times a second (view-clock.js, which the capture puts into the frame's page).
	setInterval(() => {
		for (const f of document.querySelectorAll("iframe[data-slot=view-frame]")) f.contentWindow?.postMessage({ reelNow: ReelDate.now() }, "*");
	}, 200);
	// A scroll area measures whether its content overflows when it is laid out, and the app's own window is laid out
	// again when it is shown. This frame never is: a list measured while the page was still settling keeps a scrollbar
	// for content it no longer has (the side bar with a handful of agents). One whose mark is wrong measures again.
	setInterval(() => {
		for (const v of document.querySelectorAll("[data-slot=scroll-area-viewport]")) {
			const area = v.closest("[data-slot=scroll-area]");
			const marked = area?.hasAttribute("data-has-overflow-y");
			if (area && marked !== v.scrollHeight > v.clientHeight + 1) v.dispatchEvent(new Event("scroll"));
		}
	}, 500);

	// What the app keeps in the browser (which list is folded, how wide a panel is) is this window's alone.
	const kept = new Map();
	if (ONLY || ["events", "browser", "computer", "code", "design", "canvas", "swarm", "phone", "room"].includes(NAME)) kept.set("pine.sidebar", "hidden");
	try {
		Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k), clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } } });
	} catch {}

	// The window is a picture on somebody's page: nothing that happens in it moves that page or takes its keys.
	// So nothing in it gets the focus (a frame that has it has the page's keys), and bringing something into view
	// scrolls what scrolls inside the window and nothing above it. Opened by itself, the page keeps its focus.
	const focus = HTMLElement.prototype.focus;
	HTMLElement.prototype.focus = function (options) { if (!host) focus.call(this, { ...options, preventScroll: true }); };
	/** Where an element is; one that has no box of its own (display: contents) is where what is in it is. */
	const boxOf = (el) => {
		if (el.getClientRects().length) return el.getBoundingClientRect();
		const range = document.createRange();
		range.selectNodeContents(el);
		return range.getClientRects().length ? range.getBoundingClientRect() : undefined;
	};
	Element.prototype.scrollIntoView = function (how) {
		const block = how === false ? "end" : (typeof how === "object" && how?.block) || "start";
		const behavior = typeof how === "object" ? how?.behavior : undefined;
		const margin = getComputedStyle(this);
		for (let box = this.parentElement; box; box = box.parentElement) {
			const style = getComputedStyle(box);
			if (box.scrollHeight <= box.clientHeight + 1 || !/auto|scroll|hidden/.test(style.overflowY)) continue;
			// (What is not drawn at all is nowhere: nothing scrolls for it, as in the browser's own.)
			const el = boxOf(this);
			if (!el) return;
			const top = box.getBoundingClientRect().top + box.clientTop + (parseFloat(style.scrollPaddingTop) || 0);
			const bottom = box.getBoundingClientRect().top + box.clientTop + box.clientHeight - (parseFloat(style.scrollPaddingBottom) || 0);
			const first = el.top - (parseFloat(margin.scrollMarginTop) || 0), last = el.bottom + (parseFloat(margin.scrollMarginBottom) || 0);
			const by = block === "start" ? first - top : block === "end" ? last - bottom : block === "center" ? (first + last) / 2 - (top + bottom) / 2 : first < top ? first - top : last > bottom ? last - bottom : 0;
			if (Math.abs(by) >= 1) box.scrollTo({ top: box.scrollTop + by, behavior });
		}
	};

	// A fault of the app's conversation view, kept from showing here. Opened on a conversation that has messages
	// already, the view takes the first of them for a new one as soon as a message comes in the place of the
	// "working" line (a command the owner ran is such a one), and goes to the very top. In the app that takes a
	// restart in the middle of a conversation; here a story is started in the middle whenever a chapter is
	// picked. So in a story that starts at a chapter, a jump of that view to its first line goes to its end.
	if (q.get("at")) {
		const scrollTo = Element.prototype.scrollTo;
		Element.prototype.scrollTo = function (...a) {
			const to = a[0];
			if (this.dataset?.slot === "message-scroller-viewport" && to && typeof to === "object" && to.top === 0 && this.scrollTop > 0) return scrollTo.call(this, { ...to, top: this.scrollHeight });
			return scrollTo.apply(this, a);
		};
	}

	/** The browser's own `scrollTop`: what is below puts another in its place. */
	const realTop = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
	/** How far the conversation was scrolled on purpose so far: by the glide below, and when the visitor did it last. */
	let glided = 0, wheeled = -Infinity;

	// The conversation keeps its newest line in view by going there at once, a whole row at a time. In the app a row
	// comes every few seconds; here the waits are cut, rows come several a second, and the window would shake. So the
	// view glides after the place the app sends it to. The app is told it is there already: it reckons with that.
	if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
		const top = realTop;
		const glides = new Map();
		/** How stiff the pull is (per second), and the longest way that is glided: what is farther is a place gone to. */
		const PULL = 7, FAR = 420;
		let frame = 0, was = 0;
		const tick = (now) => {
			const dt = Math.min(0.04, Math.max(0.001, (now - was) / 1000));
			was = now;
			for (const [el, g] of glides) {
				if (!el.isConnected) { glides.delete(el); continue; }
				// (The browser moves the view by itself when something above it grows, so that what is in it stays: from there on, then.)
				const by = top.get.call(el) - g.put;
				if (Math.abs(by) > 1.5) g.at += by;
				// (A spring that does not swing. It keeps its speed when the place changes, so row after row is one movement.)
				const x = g.at - g.to, v = (g.v + PULL * x) * dt, e = Math.exp(-PULL * dt);
				g.at = g.to + (x + v) * e;
				g.v = (g.v - PULL * v) * e;
				const done = Math.abs(g.at - g.to) < 0.4 && Math.abs(g.v) < 4;
				const before = top.get.call(el);
				top.set.call(el, done ? g.to : g.at);
				g.put = top.get.call(el);
				glided += g.put - before;
				if (done) glides.delete(el);
				// (The content has become shorter: it is at its end.)
				else if (g.put < g.at - 1.5) { g.at = g.put; g.v = Math.min(0, g.v); }
			}
			frame = glides.size ? requestAnimationFrame(tick) : 0;
		};
		Object.defineProperty(Element.prototype, "scrollTop", {
			configurable: true, enumerable: true,
			get() { return glides.get(this)?.to ?? top.get.call(this); },
			set(to) {
				if (this.dataset?.slot !== "message-scroller-viewport") return top.set.call(this, to);
				const g = glides.get(this), at = g?.at ?? top.get.call(this);
				if (this.hasAttribute("data-pending-scroll") || at < 1 && !g && to > FAR / 2 || Math.abs(to - at) > FAR) {
					glides.delete(this);
					return top.set.call(this, to);
				}
				if (g) g.to = to;
				else glides.set(this, { at, to, v: 0, put: at });
				if (!frame) (was = performance.now(), frame = requestAnimationFrame(tick));
			},
		});
		// The visitor's own scrolling comes first.
		for (const type of ["wheel", "touchstart", "pointerdown"]) addEventListener(type, (e) => { if (e.isTrusted) (glides.clear(), wheeled = pnow()); }, { capture: true, passive: true });
	}

	// On a Mac the system draws the window's three buttons into the page's top left corner and tells the page how
	// much room they take (env(titlebar-area-x), which the app's `pl-window-buttons` reads). The site draws them
	// (site/src/style.css), and a browser has no such room to tell of, so it is said here.
	// (A phone has none: phone=1.)
	const PX = q.get("phone") ? "8px" : "78px";
	const ROOM = q.get("phone") ? "" : `padding-left: ${PX} !important`;
	addEventListener("DOMContentLoaded", () => void document.head.append(Object.assign(document.createElement("style"), { textContent: `.overscroll-contain, [data-slot=scroll-area-viewport], [data-slot=message-scroller-viewport] { overscroll-behavior-y: auto !important; } :root { --spacing-window-buttons: ${PX} !important; } .left-window-buttons { left: ${PX} !important; } .pl-window-buttons { ${ROOM}; } @media (width < 40rem) { .max-sm\\:pl-window-buttons { ${ROOM}; } }` })));

	// Chain vertical wheel scrolling out to the host page once an inner scroll container hits its top or bottom
	// edge (or when scrolling over non-scrollable chrome), so scrolling inside the Pine window never traps page scroll.
	if (host) {
		window.addEventListener("wheel", (e) => {
			if (e.defaultPrevented || e.ctrlKey) return;
			const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
			const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaMode === 2 ? e.deltaX * innerWidth : e.deltaX;
			if (!dy || Math.abs(dy) < Math.abs(dx)) return;
			const path = typeof e.composedPath === "function" ? e.composedPath() : [];
			for (const node of path) {
				if (!(node instanceof HTMLElement) || node === document.documentElement || node === document.body) continue;
				if (node.scrollHeight <= node.clientHeight + 1) continue;
				const oy = getComputedStyle(node).overflowY;
				if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") continue;
				const canScroll = dy > 0
					? node.scrollTop + node.clientHeight < node.scrollHeight - 1
					: node.scrollTop > 1;
				if (canScroll) return;
			}
			e.preventDefault();
			try {
				host.scrollBy({ top: dy, behavior: "instant" });
			} catch {
				post("scroll", { dy });
			}
		}, { passive: false });
	}

	// ---- the story ------------------------------------------------------------------------------------

	let S;
	let seeded = null;
	/** For the events story, jump straight to the incoming event/task so the empty welcome screen never flashes. */
	function seedOf(s, m) {
		if (!["events", "hero"].includes(NAME) || !s || !m) return null;
		for (let j = m.i + 1; j < s.tl.length; j++) {
			const step = s.tl[j];
			if (step[1] === "mark" && (step[2].checkpoint || step[2].end)) break;
			if (step[1] === "send" && step[2] === "pine:events") {
				const ev = step[3]?.[0]?.find((x) => /^agent\/[^/]+\/started$/.test(x.topic));
				if (ev?.payload?.agent && ev.payload.session) return { i: j, t: step[0], ev, p: ev.payload };
			}
		}
		return null;
	}
	const story = fetch(`stories/${NAME}.json`).then((r) => r.json()).then((s) => {
		S = s;
		epoch = s.epoch;
		// The page asks its first questions as soon as it is told this: the time is that of where the story starts.
		let idx = s.tl.findIndex((e) => e[1] === "mark" && e[2].checkpoint === q.get("at"));
		if (idx < 0) idx = s.tl.findIndex((e) => e[1] === "mark" && e[2].checkpoint);
		const start = idx >= 0 ? { i: idx, t: s.tl[idx][0], ...s.tl[idx][2] } : null;
		seeded = seedOf(s, start);
		clock.set(start?.t ?? 0);
		return s;
	});
	const missed = new Set();
	/** Of a list in order of time, the entry whose time is nearest. */
	function nearest(list, t) {
		let lo = 0, hi = list.length - 1;
		while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid][0] < t) lo = mid + 1; else hi = mid; }
		if (lo > 0 && Math.abs(list[lo - 1][0] - t) <= Math.abs(list[lo][0] - t)) lo--;
		return list[lo][1];
	}
	/** The last entry at or before a time; the first, when there is none. */
	function last(list, t) {
		let found = list[0];
		for (const e of list) { if (e[0] > t) break; found = e; }
		return found?.[1];
	}
	// Where the window is switched to another machine's pine, the two answer the same addresses: what counts is what the
	// one that is in use at a time has said.
	let turns;
	function here(list, t) {
		turns ??= NAME === "machines" ? S.tl.filter((e) => e[1] === "send" && e[2] === "pine:service" && e[3][0]?.status === "starting").map((e) => e[0]) : [];
		if (!list || !turns.length) return list;
		const from = turns.findLast((x) => x <= t) ?? -Infinity, to = turns.find((x) => x > t) ?? Infinity;
		const mine = list.filter((e) => e[0] >= from && e[0] < to);
		return mine.length ? mine : list;
	}
	function answer(method, url) {
		const t = clock.now();
		// The tabs the app has kept are those the recording's app had kept by now, whatever this one says.
		if (method === "POST" && url === "/ui/tabs") return { ok: true, status: 200, data: { ok: true } };
		if (ONLY && method === "GET" && url === "/ui/tabs") return { ok: true, status: 200, data: { tabs: [{ agent: "main", session: ONLY }], active: 0, code: false } };
		if (method === "GET" && url === "/ui/tabs") return { ok: true, status: 200, data: structuredClone(last(S.tabs, t) ?? { tabs: [], active: 0, code: false }) };
		if (seeded && method === "GET") {
			const { p, ev } = seeded;
			if (url.startsWith("/tasks?")) {
				const sp = new URLSearchParams(url.slice(7));
				if (sp.get("agent") === p.agent && sp.get("session") === p.session) {
					return {
						ok: true,
						status: 200,
						data: [{
							id: p.task,
							agent: p.agent,
							session: p.session,
							kind: p.kind,
							prompt: p.prompt,
							status: "running",
							priority: 10,
							created: ev.ts,
							started: ev.ts,
							hops: 0,
							depth: 0,
							meta: { ...(p.label ? { label: p.label } : {}), trust: ev.trust },
						}],
					};
				}
			}
			if (url.startsWith(`/agents/${p.agent}/live`)) {
				const sp = new URLSearchParams(url.includes("?") ? url.slice(url.indexOf("?") + 1) : "");
				if ((sp.get("session") || "main") === p.session) return { ok: true, status: 200, data: { running: [p.task], events: [] } };
			}
		}
		const list = here(S.calls[`${method} ${url}`], t);
		// What the hand does in the agent's browser (a click, keys) is answered by the daemon with the browser as it
		// is then, which the panel takes for its state: here that is the browser as the recording had it by now.
		const into = !list && method === "POST" && /^\/agents\/([^/]+)\/browser\/input$/.exec(url);
		if (into) {
			const seen = Object.keys(S.calls).find((k) => k.startsWith(`GET /agents/${into[1]}/browser?`));
			if (seen) return structuredClone(S.pool[nearest(S.calls[seen], t)]);
		}
		if (!list) {
			const clean = url.split("?")[0];
			if (method === "GET") {
				if (clean === "/git/status") return { ok: true, status: 200, data: { folders: {}, worktrees: {} } };
				if (clean === "/work") return { ok: true, status: 200, data: { boards: [], todos: [], goals: [], swarms: [] } };
				if (clean === "/acp") return { ok: true, status: 200, data: { installed: [], offered: [] } };
				if (clean === "/acp/available") return { ok: true, status: 200, data: [] };
				if (clean === "/storage/trash") return { ok: true, status: 200, data: { items: [], total: 0, root: "" } };
				if (clean === "/events") return { ok: true, status: 200, data: [] };
				if (clean === "/tasks" && !url.includes("session=")) return { ok: true, status: 200, data: [] };
				if (/^\/agents\/[^/]+\/model$/.test(clean)) return { ok: true, status: 200, data: {} };
				if (/^\/agents\/[^/]+\/programs$/.test(clean)) return { ok: true, status: 200, data: [] };
				if (/^\/agents\/[^/]+\/boards$/.test(clean)) return { ok: true, status: 200, data: [] };
				if (/^\/agents\/[^/]+\/design$/.test(clean)) return { ok: true, status: 200, data: {} };
				if (/^\/agents\/[^/]+\/nudge$/.test(clean)) return { ok: true, status: 200, data: {} };
				if (/^\/agents\/[^/]+\/bookmarks$/.test(clean)) return { ok: true, status: 200, data: [] };
				if (clean === "/skills") return { ok: true, status: 200, data: [] };
				if (/^\/agents\/[^/]+\/canvas$/.test(clean)) return { ok: true, status: 200, data: { state: { open: false, items: [] }, cursors: [] } };
				if (/^\/agents\/[^/]+\/view\/tree$/.test(clean)) return { ok: true, status: 200, data: { entries: [] } };
				if (/^\/agents\/[^/]+\/view\/changes$/.test(clean)) return { ok: true, status: 200, data: { files: [], branch: "" } };
			}
			if (!missed.has(`${method} ${url}`)) (missed.add(`${method} ${url}`), console.warn("[reel] not in the recording:", method, url));
			return method === "POST" ? { ok: true, status: 200, data: {} } : { ok: false, status: 404, data: { error: "not found" } };
		}
		// (A design or canvas is looked at again and again: it is what it was by then, never what is still to come. What asks for a
		// change asks a moment before the recording had the answer.)
		if (/\/(design\/bundle|canvas(\/doc)?)\?/.test(url)) return structuredClone(S.pool[last(list, t + 300)]);
		return structuredClone(S.pool[nearest(list, t)]);
	}
	const invoked = (channel, or) => { const list = S?.invoke?.[channel]; return list?.length ? structuredClone(nearest(list, clock.now())) : or; };

	// Pictures the daemon serves (pine-media:) are files beside the story.
	const NONE = "data:,";
	function pictureOf(url) {
		if (typeof url !== "string" || !url.startsWith("pine-media:")) return url;
		const key = url.replace(/^pine-media:\/\/[^/]*/, "").replace(/([?&])n=\d+&?/, "$1").replace(/[?&]$/, "");
		const m = S?.media?.[key];
		if (!m) return NONE;
		if (typeof m === "string") return m;
		// (The capture fetches a picture after the app has shown it, so its time comes a little late: before it, the first one.)
		const now = clock.now();
		let file = m[0]?.[1];
		for (const [t, f] of m) if (t <= now) file = f;
		return file ?? NONE;
	}
	const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
	Object.defineProperty(HTMLImageElement.prototype, "src", { ...src, set(v) { src.set.call(this, pictureOf(v)); } });
	const setAttribute = Element.prototype.setAttribute;
	HTMLImageElement.prototype.setAttribute = function (name, value) {
		// (The daemon offers a picture in several sizes; the recording has the one.)
		if (/^srcset$/i.test(name) && String(value).includes("pine-media:")) return;
		return setAttribute.call(this, name, name === "src" ? pictureOf(value) : value);
	};

	// ---- the bridge -----------------------------------------------------------------------------------

	const listeners = {};
	const on = (channel) => (fn) => ((listeners[channel] ??= new Set()).add(fn), () => void listeners[channel].delete(fn));
	const emit = (channel, ...args) => listeners[channel]?.forEach((fn) => { try { fn(...structuredClone(args)); } catch (e) { console.error("[reel]", channel, e); } });
	let inflight = 0;
	const asked = async (what) => {
		inflight++;
		try { await story; await macro(); return what(); } finally { inflight--; }
	};
	const nothing = () => asked(() => undefined);
	let lifted;
	window.pine = {
		state: () => asked(() => ({ ...structuredClone(S.state), focused: true, connected: true, updates: false })),
		ready: () => void asked(() => (emit("pine:service", serviceAt(clock.now())), emit("pine:connection", true))),
		call: (method, url) => asked(() => answer(method, url)),
		retry: nothing, update: nothing, restart: nothing, use: nothing, open: nothing, reveal: nothing, notify: nothing, badge: nothing, contextMenu: nothing, voiceStop: nothing, saveText: nothing,
		init: () => asked(() => 1), browserInstall: () => asked(() => 1),
		prefs: (change) => asked(() => ({ ...S.state.prefs, ...change })),
		addHost: (h) => asked(() => ({ ...S.state.prefs })), forgetHost: () => asked(() => ({ ...S.state.prefs })),
		pickFolder: () => asked(() => invoked("pine:pick-folder")),
		command: () => asked(() => ({ state: "unavailable", text: "" })),
		voiceStart: () => Promise.reject(new Error("Dictation is in the Pine app only.")),
		pathOf: () => "",
		localDaemons: () => asked(() => []),
		termOpen: () => asked(() => invoked("pine:term-open", { kept: "", cwd: "", fresh: true })),
		termRun: () => asked(() => invoked("pine:term-run", { reports: true })),
		termWrite: nothing, termResize: nothing, termClose: nothing,
		// A conversation's tab that is let go outside the window goes to a window of its own, which the page around this one shows.
		tabDrag: (d) => ((lifted = d?.tab), nothing()),
		// ... and one that is dropped on this window's row of tabs from there is asked for, and opens here again.
		tabDrop: () => asked(() => (lifted ? { tab: structuredClone(lifted) } : undefined)),
		onTabDrag: on("pine:tab-drag"),
		tabDragEnd: (d) => asked(() => (d?.outside ? (post("torn", { agent: lifted?.agent, session: lifted?.session }), true) : false)),
		onTermData: on("pine:term-data"), onTermExit: on("pine:term-exit"), onTermRun: on("pine:term-run"),
		onService: on("pine:service"), onEvents: on("pine:events"), onConnection: on("pine:connection"),
		onMenu: on("pine:menu"), onFocus: on("pine:focus"), onInitLine: on("pine:init-line"), onVoice: on("pine:voice"),
	};

	// ---- the player -----------------------------------------------------------------------------------

	let gen = 0;
	let paused = true;
	let gates = [];
	const gate = () => (paused ? new Promise((r) => gates.push(r)) : undefined);
	class Stopped extends Error {}
	const alive = (mine) => { if (mine !== gen) throw new Stopped(); };
	/** Wait, in time that stands still while the reel is paused. */
	async function wait(ms, mine) {
		let left = ms;
		while (left > 0) {
			await gate();
			alive(mine);
			const from = pnow();
			await raw(Math.min(left, 60));
			left -= pnow() - from;
		}
		alive(mine);
	}
	/** Until the app has asked what it wanted to ask and has drawn it. */
	async function settled(mine, least = 60) {
		const from = pnow();
		for (let calm = 0; calm < 4 || pnow() - from < least; ) {
			await raw(12);
			if (mine !== undefined) alive(mine);
			calm = inflight ? 0 : calm + 1;
			if (pnow() - from > 4000) break;
		}
	}

	// The pointer: where it is, in the window's pixels. The page that shows the window draws it.
	let pointer;
	/** What the hand carries, by name (a tab on its way to another place). */
	let carried;
	const say = (down = false, grab = false) => {
		post("pointer", pointer ? { x: pointer.x, y: pointer.y, down, grab: Boolean(grab || carried), ...(carried ? { carried } : {}) } : { off: true });
		if (!host) own(pointer, down || grab);
	};
	let ownEl;
	function own(p, down) {
		ownEl ??= document.body.appendChild(Object.assign(document.createElement("div"), { style: "position:fixed;left:0;top:0;z-index:99999;width:14px;height:14px;margin:-7px;border-radius:50%;background:#fff;mix-blend-mode:difference;pointer-events:none;transition:scale .1s" }));
		ownEl.style.display = p ? "" : "none";
		if (p) (ownEl.style.translate = `${p.x}px ${p.y}px`), (ownEl.style.scale = down ? "0.6" : "1");
	}
	// Where the conversation is in the window (it moves when a panel opens beside it): a page that shows a part of the window shows that part.
	if (host) {
		let was;
		setInterval(() => {
			const box = document.querySelector("[data-slot=composer]")?.getBoundingClientRect();
			const x = box?.width ? Math.round(box.left + box.width / 2) : undefined;
			if (x !== undefined && x !== was) post("view", { x: (was = x) });
		}, 400);
	}
	const W = () => window.innerWidth, H = () => window.innerHeight;
	/** Natural human hand easing: smooth takeoff, confident mid-arc, gentle aimed settle. */
	const ease = (t) => {
		const s = t * t * (3 - 2 * t);
		return s * 0.45 + (1 - (1 - t) ** 3) * 0.55;
	};
	/** Just off the window, beyond the edge that is nearest to a place in it. */
	const outside = (p) => {
		const d = [[p.y, { x: p.x + 60, y: -70 }], [W() - p.x, { x: W() + 80, y: p.y + 50 }], [H() - p.y, { x: p.x + 90, y: H() + 80 }]];
		return d.sort((a, b) => a[0] - b[0])[0][1];
	};
	/** The hand goes from where it is to a place, in a bow that leans away from the middle of the window. */
	async function glide(to, mine, leaving = false, over, carrying = false) {
		const from = pointer ?? outside(to);
		const dx = to.x - from.x, dy = to.y - from.y, dist = Math.hypot(dx, dy);
		if (dist < 3) return void ((pointer = leaving ? undefined : to), say());
		const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
		// To the side of the way that is farther from the middle: near an edge the bow leaves the window for a moment.
		let nx = -dy / dist, ny = dx / dist;
		if ((mid.x - W() / 2) * nx + (mid.y - H() / 2) * ny < 0) (nx = -nx), (ny = -ny);
		const bow = Math.min(carrying ? 28 : over ? 24 : 130, dist * (carrying ? 0.09 : over ? 0.1 : 0.22));
		const c = { x: mid.x + nx * bow, y: mid.y + ny * bow };
		const ms = carrying
			? Math.max(580, Math.min(860, 380 + dist * 0.78))
			: Math.max(260, Math.min(520, 160 + dist * 0.48));
		const start = pnow();
		let prev = from;
		for (;;) {
			await gate();
			alive(mine);
			const t = Math.min(1, (pnow() - start) / ms), e = ease(t), u = 1 - e;
			const next = { x: u * u * from.x + 2 * u * e * c.x + e * e * to.x, y: u * u * from.y + 2 * u * e * c.y + e * e * to.y };
			const vx = next.x - prev.x, vy = next.y - prev.y;
			prev = next;
			pointer = next;
			say(false, Boolean(carrying));
			over?.(pointer, vx, vy, t);
			if (t >= 1) break;
			await new Promise((r) => requestAnimationFrame(r));
		}
		if (leaving) (pointer = undefined), say();
	}

	/**
	 * A change of the window that is not a jump: what was there goes over into what comes. The app opens a panel, splits
	 * the window or fills a list at once, as an app should; on a page that is watched, not used, the eye loses the
	 * thread there. So a still copy of the window as it was lies over it, its parts move to where they are now, and it
	 * fades. (Not with the browser's view transitions: Chromium's page crashes where one meets a menu that closes.)
	 */
	const soft = Boolean(host) && !matchMedia("(prefers-reduced-motion: reduce)").matches;
	/** (`busy`: a change is under way, and the copy lies over the window.) */
	let turning, busy = false;
	const still = (el) => Boolean(el.closest?.("[data-still]"));
	/** The parts of the window that are the same thing before and after a change, by name. */
	function parts() {
		const named = new Map();
		const put = (el, name) => { if (el && !still(el) && !named.has(name) && el.getClientRects().length) named.set(name, el); };
		put(document.querySelector("[data-slot=sidebar-shell]"), "side");
		for (const body of document.querySelectorAll("[data-slot=group-body]")) {
			const chat = body.querySelector("[data-slot=conversation-head]")?.dataset.session;
			put(body, chat ? `chat-${chat}` : body.querySelector("[data-slot=code-panel]") ? "code" : "panel");
		}
		put(document.querySelector("[data-slot=drop-zones] > div"), "mark");
		for (const zone of document.querySelectorAll("[data-slot=zones-stack] > [data-section]")) put(zone, `sec-${zone.dataset.section}`);
		put(document.querySelector("[data-slot=sidebar-list-inner] > [data-slot=sidebar-group]"), "main-list");
		for (const row of document.querySelectorAll("[data-slot=sidebar-list-inner] [draggable=true][data-session]")) put(row, `row-${row.dataset.session}`);
		return named;
	}
	const EASE = "cubic-bezier(.3, .7, .1, 1)";
	/** The window as it is now, as a picture made of its own elements. */
	function copy(chats) {
		const root = document.getElementById("root"), from = parts();
		const olds = [...root.querySelectorAll("*")];
		const scrolled = olds.map((el, i) => [i, realTop.get.call(el), el.scrollLeft]).filter(([, y, x]) => y || x);
		const ghost = root.cloneNode(true), all = [...ghost.querySelectorAll("*")];
		const at = new Map(olds.map((el, i) => [el, all[i]]));
		const boxes = new Map([...from].map(([name, el]) => [name, { box: el.getBoundingClientRect(), el: at.get(el) }]));
		olds.forEach((el, i) => {
			const c = all[i];
			c.removeAttribute("autofocus");
			c.removeAttribute("id");
			if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement && el.type !== "file") c.value = el.value;
			else if (el instanceof HTMLCanvasElement && el.width && el.height) c.getContext("2d")?.drawImage(el, 0, 0);
			// (A page in the page can't be copied: see `holes`.)
			else if (el instanceof HTMLIFrameElement) {
				c.removeAttribute("src");
				c.removeAttribute("srcdoc");
				for (const [name, p] of from) if (p.contains(el)) boxes.get(name).page = true;
			}
		});
		ghost.id = "still";
		ghost.dataset.still = "";
		ghost.inert = true;
		ghost.setAttribute("aria-hidden", "true");
		/** Where the copy has a hole, and the window itself is seen: pages in the page, and conversations that only go on. */
		const holes = () => {
			const now = parts(), cut = [];
			for (const [name, { box: a, page }] of boxes) {
				const b = now.get(name)?.getBoundingClientRect();
				if (page || chats && name.startsWith("chat-") && b && Math.abs(a.left - b.left) + Math.abs(a.top - b.top) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height) < 2) cut.push(a);
			}
			ghost.style.clipPath = cut.length ? `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z ${cut.map((a) => `M${a.left} ${a.top}h${a.width}v${a.height}h${-a.width}Z`).join(" ")}")` : "none";
			return now;
		};
		return { ghost, boxes, holes, show() {
			document.getElementById("root").after(ghost);
			for (const [i, y, x] of scrolled) (y && realTop.set.call(all[i], y), x && (all[i].scrollLeft = x));
		} };
	}
	/** (`chats`: conversations that stay where they are go on by themselves, as after a click that sends something.) */
	async function turn(change, { least = 70, chats = false, dur = 320 } = {}) {
		if (!soft || document.visibilityState === "hidden") return change();
		await turning;
		let over;
		busy = true;
		turning = new Promise((done) => (over = () => { busy = false; done(); }));
		const was = copy(chats);
		try {
			// (In one go with the change, so that nothing is drawn between the two.)
			const does = change();
			was.holes();
			was.show();
			const out = await does;
			await raw(least);
			const to = was.holes(), timing = { duration: dur, easing: EASE, fill: "both" };
			let moved = false;
			const shift = new Map();
			for (const [name, { box: a }] of was.boxes) {
				const b = to.get(name)?.getBoundingClientRect();
				if (b) shift.set(name, { dx: a.left - b.left, dy: a.top - b.top });
			}
			for (const [name, { box: a, el }] of was.boxes) {
				const real = to.get(name), b = real?.getBoundingClientRect();
				if (!b) continue;
				const dx = a.left - b.left, dy = a.top - b.top;
				// (What has another size shows as much of itself as the part is wide and high at the moment.)
				const more = [Math.max(0, b.width - a.width), Math.max(0, b.height - a.height)], less = [Math.max(0, a.width - b.width), Math.max(0, a.height - b.height)];
				if (Math.abs(dx) + Math.abs(dy) + more[0] + more[1] + less[0] + less[1] < 2) continue;
				// Skip rows whose parent zone or main list already translates by the same delta.
				if (name.startsWith("row-")) {
					const sec = real.closest("[data-slot=zones-stack] > [data-section]");
					const parentKey = sec ? `sec-${sec.dataset.section}` : real.closest("[data-slot=sidebar-list-inner] > [data-slot=sidebar-group]") ? "main-list" : undefined;
					const ps = parentKey ? shift.get(parentKey) : undefined;
					if (ps && Math.abs(ps.dx - dx) < 2 && Math.abs(ps.dy - dy) < 2) continue;
				}
				moved ||= !(name.startsWith("row-") || name.startsWith("sec-") || name === "main-list");
				const row = name.startsWith("row-") || name.startsWith("sec-") || name === "main-list" || name === "mark";
				real.animate([{ transform: `translate(${dx}px, ${dy}px)`, ...(row ? {} : { clipPath: `inset(0 ${more[0]}px ${more[1]}px 0)` }) }, { transform: "none", ...(row ? {} : { clipPath: "inset(0)" }) }], { ...timing, fill: "none" });
				el.animate([{ transform: "none", ...(row ? {} : { clipPath: "inset(0)" }) }, { transform: `translate(${-dx}px, ${-dy}px)`, ...(row ? {} : { clipPath: `inset(0 ${less[0]}px ${less[1]}px 0)` }) }], timing);
			}
			busy = moved;
			// What is new beside what was there comes in from its side.
			for (const name of ["code", "panel"]) if (to.has(name) && !was.boxes.has(name)) to.get(name).animate([{ transform: "translateX(70px)" }, { transform: "none" }], { duration: 400, easing: EASE });
			void was.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(dur * 0.8), easing: "ease-in-out", fill: "both" }).finished.catch(() => {}).then(() => { was.ghost.remove(); over(); });
			return out;
		} catch (e) {
			was.ghost.remove();
			over();
			throw e;
		}
	}
	// A picture in an answer leaves room for what is said about it: the windows on the page are smaller than an app's.
	addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: `[data-slot=message-scroller-content] img { max-height: ${{ events: 144, hero: 200 }[NAME] ?? 240}px !important; }` })));
	if (soft) addEventListener("DOMContentLoaded", () => {
		document.head.append(Object.assign(document.createElement("style"), { textContent: `
			#still { position: fixed; inset: 0; height: 100%; isolation: isolate; pointer-events: none; }
			#still * { animation: none; transition: none !important; pointer-events: none !important; }
			[data-frame-file] iframe { transition: opacity .35s; }
			[data-slot=drop-zones] > div { transition: all .24s cubic-bezier(.2, .7, .1, 1) !important; animation: reel-mark .24s; }
			@keyframes reel-mark { from { opacity: 0; } }
		` }));
		// What comes into the conversation comes up into it. (What is only drawn again, with the words it had, does not.)
		const known = new WeakSet();
		const words = (el) => (el.textContent ?? "").replace(/\s+/g, " ").slice(0, 60);
		let lately = [];
		const ITEM = "[data-slot=message-scroller-item], [data-slot=trace-line], [data-slot=message-content] img";
		new MutationObserver((list) => {
			const now = pnow();
			lately = lately.filter((l) => now - l.at < 400);
			for (const m of list) for (const n of m.removedNodes) if (n.nodeType === 1 && !still(n)) for (const el of [n, ...n.querySelectorAll(ITEM)]) lately.push({ at: now, words: words(el) });
			if (!moving) return;
			const fresh = [];
			for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && !still(n)) for (const el of [n, ...n.querySelectorAll(ITEM)]) if (el.matches(ITEM) && !known.has(el)) (known.add(el), fresh.push(el));
			for (const el of fresh) {
				if (fresh.some((o) => o !== el && o.contains(el)) || !el.isConnected) continue;
				const w = words(el);
				if (w && lately.some((l) => l.words && (l.words.startsWith(w.slice(0, 24)) || l.words.includes(w.slice(0, 24))))) continue;
				el.animate([{ opacity: 0, transform: "translateY(12px)" }, {}], { duration: 380, easing: "cubic-bezier(.2,.7,.1,1)" });
			}
		}).observe(document.body, { childList: true, subtree: true });
		// What is above a line gets shorter (the steps of an agent that is done fold into one line): the lines below go there, and do not jump.
		// (By their words: the app draws an answer anew once it is complete.)
		const LINE = "[data-slot=message-scroller-item]", BLOCK = "p, img, pre, blockquote, table, h1, h2, h3, [data-slot=bubble]";
		let seen = new Map(), at = 0, content;
		/** (Without what an animation adds to it at the moment.) */
		const added = (el) => el?.getAnimations().length ? new DOMMatrixReadOnly(getComputedStyle(el).transform).m42 : 0;
		const look = () => {
			const found = new Map(), items = new Map();
			for (const el of moving ? (content?.querySelectorAll(BLOCK) ?? []) : []) {
				const r = el.getBoundingClientRect(), name = `${el.tagName} ${el.getAttribute("src") ?? words(el).slice(0, 32)}`;
				if (!r.height) continue;
				const item = el.closest(LINE);
				if (!items.has(item)) items.set(item, added(item));
				found.set(name, found.has(name) ? null : { item, top: r.top - items.get(item) - added(el), left: r.left });
			}
			return found;
		};
		/** Where the lines are now, next to where they were drawn last: who is somewhere else starts from there. */
		const compare = () => {
			const now = look(), done = new Set(), meant = glided - at;
			at = glided;
			if (!busy && pnow() - wheeled > 400) for (const [name, line] of now) {
				const was = seen.get(name);
				if (!was || !line?.item || done.has(line.item)) continue;
				done.add(line.item);
				const by = was.top - meant - line.top;
				if (Math.abs(by) > 3 && Math.abs(by) < 320 && Math.abs(was.left - line.left) < 2) line.item.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 420, easing: EASE, composite: "add" });
			}
			seen = now;
		};
		// (Told of a new size after the app was, and before it is drawn.)
		const sizes = new ResizeObserver(compare);
		const watch = () => {
			const c = [...document.querySelectorAll("[data-slot=message-scroller-content]")].find((el) => !still(el));
			if (c !== content) (sizes.disconnect(), (content = c), (seen = new Map()), c && (sizes.observe(c), c.parentElement && sizes.observe(c.parentElement)));
			compare();
			requestAnimationFrame(watch);
		};
		watch();
	});
	let moving = false;

	/** What an act is done to: the first thing on the page that fits and can be seen. (The capture finds it the same way.) */
	function find(spec) {
		const re = spec.text ? new RegExp(spec.text) : null;
		const list = [...document.querySelectorAll(spec.sel)].filter((el) => {
			if (still(el)) return false;
			// (The input that takes a file is not drawn: the app's button stands for it.)
			if (spec.do === "attach") return true;
			const r = el.getBoundingClientRect();
			return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && (!re || re.test((el.textContent ?? "").trim()));
		});
		return list[spec.last ? list.length - 1 : (spec.nth ?? 0)] ?? null;
	}
	async function found(spec, mine, ms = 6000) {
		const from = pnow();
		for (;;) {
			const el = find(spec);
			if (el) return el;
			if (pnow() - from > ms) return console.warn("[reel] nothing fits", JSON.stringify(spec)), null;
			await raw(40);
			alive(mine);
		}
	}
	const spot = (el, at) => {
		const r = el.getBoundingClientRect();
		// (A place in it, as shares of its size: a headline on an artboard.)
		if (at) return { x: r.left + r.width * at[0], y: r.top + r.height * at[1] };
		return { x: r.left + Math.min(r.width / 2, 44), y: r.top + r.height / 2 };
	};
	/** What the keys go to: what was last clicked or typed into. (The frame cannot have the focus, so the page's own notion of it says nothing.) */
	let keyed;
	/** What lies under a place: the thing itself or a part of it, or (`top`) whatever is on top there. */
	const aimed = (el, at, top) => { const under = document.elementFromPoint(at.x, at.y); return under && (top || el.contains(under)) ? under : el; };
	function press(el, at, target = aimed(el, at)) {
		keyed = el;
		const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: at.x, clientY: at.y, screenX: at.x, screenY: at.y, button: 0, buttons: 1, detail: 1 };
		const p = { ...o, pointerId: 1, pointerType: "mouse", isPrimary: true, width: 1, height: 1, pressure: 0.5 };
		target.dispatchEvent(new PointerEvent("pointerdown", p));
		target.dispatchEvent(new MouseEvent("mousedown", o));
		(target.closest("button, a, input, textarea, [tabindex]") ?? el).focus?.({ preventScroll: true });
		target.dispatchEvent(new PointerEvent("pointerup", { ...p, buttons: 0, pressure: 0 }));
		target.dispatchEvent(new MouseEvent("mouseup", { ...o, buttons: 0 }));
		target.dispatchEvent(new MouseEvent("click", { ...o, buttons: 0 }));
	}
	const setValue = (el, value) => {
		Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(el, value);
		el.dispatchEvent(new Event("input", { bubbles: true }));
	};
	const key = (name) => {
		const el = keyed?.isConnected ? keyed : (document.activeElement ?? document.body);
		for (const type of ["keydown", "keyup"]) el.dispatchEvent(new KeyboardEvent(type, { key: name, code: name, bubbles: true, cancelable: true, composed: true }));
	};

	/** The end of the row of tabs, where a tab of another window can be let go. */
	const rowEnd = () => document.querySelector("[data-slot=row-end]");
	let docked;
	/** A torn off window is over the row of tabs (`over`), then let go there: its conversation is a tab of this window again. */
	async function dock(over) {
		const data = new DataTransfer();
		data.setData("application/x-pine-tab", JSON.stringify({ window: "other" }));
		if (over) emit("pine:tab-drag", true);
		await raw(30);
		const to = rowEnd()?.firstElementChild ?? rowEnd();
		if (!to) return docked?.();
		const r = to.getBoundingClientRect();
		const send = (type) => to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data, clientX: r.left + 4, clientY: r.top + r.height / 2 }));
		send("dragenter");
		send("dragover");
		if (over) return;
		await turn(() => { send("drop"); emit("pine:tab-drag", false); }, { least: 120 });
		docked?.();
		docked = undefined;
	}

	/**
	 * Something is picked up, carried and let go: on a place in something, or outside the window. The page gets the
	 * events a browser sends for it, all with the one DataTransfer (the capture does the same), and shows on the way
	 * where it could land. A real lifted clone of the dragged row or tab travels smoothly right under the cursor.
	 */
	async function drag(a, el, mine, quick) {
		const data = new DataTransfer();
		const send = (on, type, at, more) => on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data, clientX: at.x, clientY: at.y, screenX: at.x, screenY: at.y, ...more }));
		if (!quick) await turning;
		const rect0 = el.getBoundingClientRect();
		const from = spot(el);
		const inSide = Boolean(el.closest("[data-slot=sidebar-list-inner]"));
		const isSplit = a.to.sel === "[data-slot=drop-zones]";
		if (!quick) {
			await glide(from, mine);
			await wait(90, mine);
			say(false, true);
			await wait(90, mine);
		}
		// Real lifted card ghost cloned directly from the dragged element (anchored to the exact grab point under the cursor).
		let ghost;
		const grabX = from.x - rect0.left, grabY = from.y - rect0.top;
		const prevOpacity = el.style.opacity;
		const placeGhost = (pt, tilt = 0, scale = 1.03) => {
			if (!ghost) return;
			ghost.style.transform = `translate3d(${(pt.x - grabX).toFixed(1)}px, ${(pt.y - grabY).toFixed(1)}px, 0) scale(${scale}) rotate(${tilt.toFixed(2)}deg)`;
		};
		if (!quick) {
			ghost = el.cloneNode(true);
			ghost.dataset.still = "";
			ghost.setAttribute("aria-hidden", "true");
			ghost.style.cssText = [
				"position:fixed",
				"left:0",
				"top:0",
				`width:${Math.max(120, Math.min(240, rect0.width))}px`,
				`height:${rect0.height}px`,
				"margin:0",
				"z-index:99998",
				"pointer-events:none",
				"border-radius:8px",
				"background:rgba(30,33,44,0.96)",
				"border:1px solid rgba(255,255,255,0.16)",
				"box-shadow:0 18px 36px -8px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.06)",
				"overflow:hidden",
				"opacity:0.98",
				"transform-origin:center center",
				"will-change:transform,opacity",
				"transition:opacity 0.14s ease",
			].join(";");
			document.body.appendChild(ghost);
			placeGhost(from, 0, 1.03);
			el.style.opacity = "0.28";
		}
		carried = undefined;
		const startDrag = () => send(el, "dragstart", from);
		try {
			// Smoothly reveal sidebar drop zones (Pinned / Archive / New zone) via FLIP instead of a harsh 130px jump.
			if (!quick && inSide) {
				const before = new Map();
				for (const row of document.querySelectorAll("[data-slot=sidebar-list-inner] [draggable=true][data-session], [data-slot=zones-stack] > [data-section]")) {
					if (!still(row)) before.set(row, row.getBoundingClientRect().top);
				}
				startDrag();
				await raw(16);
				for (const [row, top0] of before) {
					if (!row.isConnected) continue;
					const dy = top0 - row.getBoundingClientRect().top;
					if (Math.abs(dy) > 2) row.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 240, easing: EASE });
				}
				const nz = document.querySelector("[data-section=new-zone]");
				if (nz && !still(nz)) nz.animate([{ opacity: 0, transform: "scale(0.96)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: EASE });
			} else {
				startDrag();
			}
			if (!quick) say(false, true);
			await (quick ? raw(60) : wait(inSide ? 240 : 140, mine));
			let end, under, dropped = false, smoothTilt = 0;
			const over = (at) => {
				const on = document.elementFromPoint(at.x, at.y);
				if (on !== under) {
					if (under?.isConnected) send(under, "dragleave", at, { relatedTarget: on });
					if (on) send(on, "dragenter", at);
					under = on;
				}
				if (on) send(on, "dragover", at);
			};
			const trackGhost = (pt, vx = 0) => {
				const targetTilt = Math.max(-2.6, Math.min(2.6, vx * 0.22));
				smoothTilt += (targetTilt - smoothTilt) * 0.22;
				placeGhost(pt, smoothTilt, 1.03);
			};
			if (a.to.out) {
				// Pull cleanly into open space inside the window frame so the pop-out transition stays visible and natural.
				end = { x: W() * 0.68, y: H() * 0.44 };
				if (!quick) (await glide(end, mine, false, trackGhost, true), await wait(90, mine));
				data.dropEffect = "none";
			} else {
				const target = await found(a.to, mine, 3000);
				if (target) {
					end = spot(target, a.to.at ?? [0.5, 0.5]);
					// Only trigger drop-zone highlights once the pointer enters the actual destination,
					// preventing distracting flashes over unrelated sidebar zones or wrong split edges along the path.
					const nearTarget = (pt, vx = 0) => {
						trackGhost(pt, vx);
						if (isSplit) {
							if (Math.hypot(pt.x - end.x, pt.y - end.y) <= 95) over(pt);
							return;
						}
						if (inSide) {
							const hit = document.elementFromPoint(pt.x, pt.y);
							if (hit && (hit === target || target.contains(hit))) over(pt);
							return;
						}
						over(pt);
					};
					if (!quick) await glide(end, mine, false, nearTarget, true);
					placeGhost(end, 0, 1.01);
					over(end);
					await (quick ? raw(60) : wait(inSide ? 360 : 340, mine));
					over(end);
					await raw(30);
					const on = document.elementFromPoint(end.x, end.y) ?? target;
					if (ghost) (ghost.remove(), (ghost = undefined));
					if (el.isConnected) el.style.opacity = prevOpacity;
					const drop = () => (send(on, "drop", end), send(el.isConnected ? el : document.body, "dragend", end), (dropped = true));
					await (quick ? drop() : turn(drop, { least: 40, dur: 280 }));
				}
			}
			if (ghost) (ghost.remove(), (ghost = undefined));
			if (el.isConnected) el.style.opacity = prevOpacity;
			if (dropped);
			else if (a.to.out && !quick) await turn(() => send(el, "dragend", end ?? from));
			else if (el.isConnected || a.to.out) send(el, "dragend", end ?? from);
			else send(document.body, "dragend", end ?? from);
		} finally {
			if (ghost) ghost.remove();
			if (el.isConnected) el.style.opacity = prevOpacity;
			carried = undefined;
		}
		// Let sidebar drop zones finish settling before the next action computes target positions.
		if (!quick && !a.to.out) (say(false, false), await wait(inSide ? 240 : 150, mine));
		// The window that was torn off flies about on the page around this one, whose hand brings it back.
		if (a.to.out && host && !quick) {
			await new Promise((r) => (docked = r));
			alive(mine);
			pointer = undefined;
			say();
		}
	}

	/** One thing the owner did, done again. `quick`: at once and without the hand (what sets a checkpoint up). */
	async function act(a, mine, quick = false) {
		if (a.do === "menu") {
			const open = async () => {
				emit("pine:menu", a.command);
				// The panel comes with the width it is given.
				if (a.wide) (await raw(60), await act({ do: "widen", steps: a.wide }, mine, true));
			};
			if (quick || a.quiet) return open();
			// (The app's menu bar is not in its window: the page around says which keys the owner pressed.)
			const KEYS = { "code-changes": "⇧⌘G" };
			if (KEYS[a.command]) (post("keys", { name: KEYS[a.command] }), await wait(280, mine));
			// (The canvas shows its pages once they are there, and not white before.)
			return turn(open, { least: a.command === "code-design" || a.command === "code-canvas" ? 320 : 120 });
		}
		if (a.do === "key") {
			key(a.key);
			if (a.key === "Enter" && !quick) post("sent");
			return;
		}
		if (a.do === "widen") {
			// The edge between the conversation and the panel beside it, by its own keys.
			for (let i = 0; i < a.steps; i++) {
				const edge = [...document.querySelectorAll("[data-slot=dock-edge]")].filter((el) => !still(el)).at(-1) ?? (await found({ sel: "[data-slot=dock-edge]" }, mine));
				edge?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", shiftKey: true, bubbles: true, cancelable: true }));
				await raw(30);
			}
			return;
		}
		// (What a narrow window keeps behind a button is behind none in a wide one.)
		if (a.narrow && innerWidth >= 768) return;
		// (And in a narrow one the panel has the whole window: there is no edge to pull.)
		if (a.do === "widen" && innerWidth < 768) return;
		if (a.do === "rest") return quick || !pointer ? undefined : glide(outside(pointer), mine, true);
		const el = await found(a, mine, a.maybe ? 300 : quick ? 3000 : 6000);
		if (!el) return;
		el.scrollIntoView({ block: "nearest" });
		if (a.do === "drag") return drag(a, el, mine, quick);
		if (a.do === "stroke") {
			if (quick || !Array.isArray(a.pts) || !a.pts.length) return;
			await turning;
			await glide(spot(el, a.pts[0]), mine);
			await wait(90, mine);
			say(false, true);
			await wait(60, mine);
			for (let i = 1; i < a.pts.length; i++) {
				const to = spot(el, a.pts[i]);
				const from = pointer ?? to;
				const ms = Math.max(70, Math.min(220, Math.hypot(to.x - from.x, to.y - from.y) * 1.4));
				const start = pnow();
				for (;;) {
					await gate();
					alive(mine);
					const t = Math.min(1, (pnow() - start) / ms);
					pointer = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
					say(false, true);
					if (t >= 1) break;
					await new Promise((r) => requestAnimationFrame(r));
				}
			}
			await wait(80, mine);
			say(false, false);
			return;
		}
		const show = !quick && !a.quiet;
		if (a.do === "click") {
			if (show) {
				await glide(spot(el, a.at), mine);
				await wait(80, mine);
				say(true);
				await wait(60, mine);
			}
			// It may have been drawn again while the hand was on its way.
			const now = (el.isConnected ? el : find(a)) ?? el;
			// (What opens a menu has the app's own way of coming; everything else may change the window.)
			const opens = now.closest("[aria-haspopup], [data-slot=popover-trigger], [data-slot=agent-picker]");
			// (A change ends before the next one begins.)
			await turning;
			const at = spot(now, a.at), target = aimed(now, at, Boolean(a.at));
			const does = () => press(now, at, target);
			await (show && !opens && !a.twice && !a.at ? turn(does, { chats: true }) : does());
			if (a.twice) {
				await raw(50);
				const again = (now.isConnected ? now : find(a)) ?? now;
				press(again, at);
				again.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, composed: true, view: window, clientX: at.x, clientY: at.y, detail: 2 }));
			}
			if (show) (await wait(70, mine), say(false));
			return;
		}
		if (a.do === "type") {
			if (show && document.activeElement !== el) {
				await glide(spot(el), mine);
				await wait(50, mine);
				say(true);
				press(el, spot(el));
				await wait(40, mine);
				say(false);
			}
			el.focus();
			keyed = el;
			if (quick) return void setValue(el, a.value);
			for (let i = 1; i <= a.value.length; i++) {
				setValue(el, a.value.slice(0, i));
				const ch = a.value[i - 1];
				// (A long message is typed faster: nobody waits for the end of a line.)
				await wait((ch === " " ? 22 + Math.random() * 20 : /[.,:]/.test(ch) ? 40 + Math.random() * 26 : 11 + Math.random() * 16) / Math.max(1, a.value.length / 24), mine);
			}
			return wait(110, mine);
		}
		if (a.do === "attach") {
			const data = new DataTransfer();
			data.items.add(new File([a.content ?? ""], a.name, { type: a.type ?? "text/plain" }));
			el.files = data.files;
			el.dispatchEvent(new Event("change", { bubbles: true }));
		}
	}

	// (Which pine the window uses is told where a story is about that.)
	/** The pine the window is on at a time of the story (it may have been switched to another machine's). */
	const serviceAt = (t) => S.tl.findLast((e) => e[0] <= t && e[1] === "send" && e[2] === "pine:service" && e[3][0]?.status === "ready")?.[3][0] ?? S.state.state;
	const SKIP = new Set(["pine:menu", "pine:focus", "pine:connection", ...(["machines", "studio"].includes(NAME) ? [] : ["pine:service"])]);
	/** The longest that nothing happens: a wait of the recording that was longer is cut to this. */
	const LULL = 260;
	/** The longest the hand waits before it moves: its way to the control is the moment an owner takes. */
	const REACH = 50;
	const isHand = (e) => e?.[1] === "act" && ["click", "type", "drag"].includes(e[2].do) && !e[2].quiet;
	/**
	 * How long the player waits before an entry. The recording's own waits are not the story's: the capture
	 * waited until the app was quiet before each step and before each checkpoint, and that is time in which
	 * nothing happens. What is meant to stay on the screen is a hold, and it alone is waited for in full.
	 */
	function pause(i) {
		const e = S.tl[i], before = S.tl[i - 1];
		if (!before) return 0;
		const gap = Math.max(0, e[0] - before[0]);
		if (e[1] === "mark" && (e[2].checkpoint || e[2].end || e[2].hold)) return 0;
		if (before[1] === "mark" && before[2].hold) return Math.min(gap, 30);
		if (e[1] === "act") return isHand(e) ? Math.min(gap, REACH) : 0;
		return Math.min(gap, LULL);
	}
	/** The story of a second window (the other machine's, or Ana's in the shared room). */
	const FOLLOWS = ["ana", "studio"].includes(NAME);
	let leader = 0, told;
	const AWAY = ["browser", "computer"].includes(NAME);
	/** A call of the agent's to another window, and about how long the page around takes for its step. */
	const STEP = /^(browser|app)_\w+$/, STEP_MS = 950;
	let stepped;
	const marks = () => S.tl.map((e, i) => ({ i, t: e[0], ...(e[1] === "mark" ? e[2] : {}) })).filter((m) => m.checkpoint);
	let playing;
	/** About how long the part that starts at an entry plays: to its end, or to the next checkpoint. */
	function lasts(from) {
		let ms = 0;
		for (let i = from + 1; i < S.tl.length; i++) {
			const [, kind, a] = S.tl[i];
			ms += pause(i);
			if (kind === "mark" && (a.checkpoint || a.end || a.fresh || a.feed)) break;
			if (kind === "mark" && a.hold) ms += a.hold;
			if (AWAY && kind === "send" && a === "pine:events" && S.tl[i][3][0]?.some((e) => e.payload?.phase === "start" && STEP.test(e.payload.tool))) ms += STEP_MS;
			if (kind === "act") ms += a.quiet ? 0 : a.do === "type" ? 420 + Math.min(a.value.length, 24) * 20 : a.do === "click" ? 600 : a.do === "drag" ? 1900 : a.do === "rest" ? 260 : 0;
		}
		return ms;
	}
	/** How long each part plays, for a line that runs through more than one of them. */
	const parted = () => Object.fromEntries(marks().map((m) => [m.checkpoint, lasts(m.i)]));
	/** A log that does not end: what the sources reported in the recording comes again and again, at the time it is now. */
	async function feed(mine) {
		clock.run(Infinity);
		let id = 1_000_000;
		for (let n = 0; ; n++) {
			const e = S.feed[n % S.feed.length];
			// Something happens in the world now and then; what the agents do about it follows quickly.
			await wait(e.topic.startsWith("source/") ? 220 + Math.random() * 800 : 40 + Math.random() * 140, mine);
			emit("pine:events", [{ ...e, id: id++, ts: Date.now() }]);
		}
	}

	/** Play from an entry of the timeline to the story's end, or to where a part of it ends. */
	async function run(from, mine) {
		clock.set(S.tl[from]?.[0] ?? 0);
		for (let i = from; i < S.tl.length; i++) {
			const [t, kind, a, args] = S.tl[i];
			const ms = i > from ? pause(i) : 0;
			if (ms > 0 && t > clock.now()) {
				clock.run(t);
				await wait(ms, mine);
				clock.stop();
			}
			clock.set(t);
			// (A second window of a story keeps to the time of the first one, which the page around passes on.)
			if (FOLLOWS) while (leader < epoch + t) (await wait(30, mine));
			if (host && t !== told) post("clock", { t: epoch + (told = t) });
			if (kind === "send") {
				if (!SKIP.has(a)) emit(a, ...args);
				// Where the agent works in another window, that window does its step first, and the recording goes on after it.
				const call = AWAY && host && a === "pine:events" && args[0]?.find((e) => e.payload?.phase === "start" && STEP.test(e.payload.tool));
				if (call) {
					await gate();
					post("step", { name: call.payload.tool });
					await new Promise((r) => (stepped = r));
					alive(mine);
				}
			}
			else if (kind === "act") {
				// The hand does not leave the window when it is needed again in a moment (as the player plays it).
				let soon = Infinity;
				if (a.do === "rest") for (let j = i + 1, ms = 0; j < S.tl.length && ms < 2000; j++) { ms += pause(j); if (isHand(S.tl[j])) { soon = ms; break; } }
				if (soon >= 2000) await act(a, mine);
			}
			else if (kind === "mark") {
				if (a.say) post("say", { name: a.say });
				if (a.checkpoint && i !== from) post("chapter", { name: (playing = a.checkpoint), ms: lasts(i), parts: parted() });
				if (a.feed && S.feed?.length) return feed(mine);
				if (a.hold) (clock.run(S.tl[i + 1]?.[0] ?? t), await wait(a.hold, mine), clock.stop());
				if (a.end) return post("end", { name: playing });
				// (What follows starts in a new window: the page that shows this one loads it.)
				if (a.fresh && host) return post("fresh", { name: a.fresh });
			}
			await gate();
			alive(mine);
		}
		post("end", { name: playing });
	}
	const going = (p) => p.catch((e) => { if (!(e instanceof Stopped)) console.error("[reel]", e); });

	/** Start at a checkpoint. The app is either just loaded (it asked the daemon at that time) or is told its pine started again. */
	async function begin(name, again) {
		const mine = ++gen;
		await story;
		const all = marks();
		const m = all.find((x) => x.checkpoint === name) ?? all[0];
		if (!m) return console.warn("[reel] the story has no checkpoint");
		playing = m.checkpoint;
		const seed = seedOf(S, m);
		clock.stop();
		clock.set(m.t);
		pointer = undefined;
		say();
		moving = false;
		const fill = async () => {
			if (again) {
				// What the app is still asking for (it may be in the middle of the last start) is answered first.
				await settled(mine, 0);
				clock.set(m.t);
			}
			seeded = seed;
			if (again) {
				// A dialog or a menu that was open is put away, and the app asks for everything anew.
				key("Escape");
				emit("pine:service", { status: "starting" });
				emit("pine:service", serviceAt(m.t));
			}
			await settled(mine, again ? 30 : 250);
		};
		await (again ? turn(fill, { least: 0 }) : fill());
		if (ONLY) return void post("ready", { name: m.checkpoint });
		for (const a of m.setup ?? []) (await act(a, mine, true), await settled(mine, 30));
		const startFrom = (seed ? seed.i : m.i) + 1;
		post("ready", { name: m.checkpoint });
		post("chapter", { name: m.checkpoint, ms: lasts(startFrom - 1) + (seed ? 400 : 0), parts: parted() });
		for (const e of S.tl.slice(m.i, startFrom)) if (e[2].say) post("say", { name: e[2].say });
		await gate();
		alive(mine);
		moving = true;
		// (What happened is read first, then what the agent makes of it.)
		if (seed) await wait(400, mine);
		seeded = null;
		await run(startFrom, mine);
	}

	window.reel = {
		name: NAME,
		get story() { return S; },
		play() { paused = false; gates.splice(0).forEach((r) => r()); },
		pause() { paused = true; },
		/** Go to a checkpoint without loading the page again. */
		seek(name) { return going(begin(name, true)); },
		/** Where a window can be docked, in this one's pixels, and the two halves of doing it. */
		slot() { const r = rowEnd()?.getBoundingClientRect(); return r ? { x: r.left + 4, y: r.top + r.height / 2 } : undefined; },
		dock,
		/** The step in the other window is done. */
		stepped() { stepped?.(); stepped = undefined; },
		/** The time the first window's story has come to. */
		follow(t) { leader = t; },
		clock,
		missed,
	};
	if (!host || q.get("play")) window.reel.play();
	// The app boots by itself once this script has run; the story starts when it has drawn what it asked for.
	addEventListener("DOMContentLoaded", () => void going(begin(q.get("at") || undefined, false)));
})();
