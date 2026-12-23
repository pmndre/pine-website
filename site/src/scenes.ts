// The way through the page: what the stage shows in each section, and how it gets from one to the next. A section
// is as long as it takes to look at it; the way to the next one is one window of scrolling, during which the
// devices travel and the desktop slides over to the next app, as far as the page is scrolled. Nothing is cut.

import { Group, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3 } from "three";
import { Browser, Modeller, Mug, type Tween } from "./apps";
import { box, display, laptop, phone } from "./devices";
import { bee, props, sheet } from "./props";
import { Player, still, type Box, type Spot } from "./player";
import { Stage, type Cam, type Pane } from "./stage";

const root = document.querySelector<HTMLElement>(".stage")!;
const stage = new Stage(root.querySelector("canvas")!, root.querySelector<HTMLElement>(".under")!);
const hand = root.querySelector<HTMLElement>(".hand")!;
const narrow = () => stage.w < 860;

const damp = (from: number, to: number, ms: number, tau: number) => to + (from - to) * Math.exp(-ms / tau);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

// ---- what stands on the stage --------------------------------------------------------------------------

const mac = laptop();
const big = display();
const mini = box();
const ana = laptop("#b9bcc4");
const cell = phone();
/** The mug Pine models: it stays about once it has left the screen. */
const cup = new Group();
const things: Record<string, Group> = { laptop: mac.group, display: big.group, mini, ana: ana.group, phone: cell.group, cup };
for (const g of Object.values(things)) stage.scene.add(g);

/** The laptop's desktop, 1152 points wide: a strip of screens side by side, as on a Mac, one for each section. */
const LW = 1152;
const panes = {
	laptop: stage.show(mac.screen, LW, "desk"),
	display: stage.show(big.screen, 1440, "desk"),
	ana: stage.show(ana.screen, LW, "desk light"),
	phone: stage.show(cell.screen, 390, "cell"),
} satisfies Record<string, Pane>;

/** What the clock and the camera take of the phone's screen. */
const PHONE_BAR = 54;

const strips: Record<string, HTMLElement> = {};
for (const [name, pane] of Object.entries(panes)) {
	strips[name] = pane.el.appendChild(Object.assign(document.createElement("div"), { className: "strip" }));
	if (name !== "phone") pane.el.insertAdjacentHTML("beforeend", '<div class="bar"><svg viewBox="0 0 800 800"><use href="#logo"/></svg><b>Pine</b><span>File</span><span>Edit</span><span>View</span><span>Window</span><span>Help</span><i></i></div>');
	else pane.el.insertAdjacentHTML("beforeend", '<div class="phone-bar"><b>9:41</b><i></i></div>');
	const owner = { ana: "Ana" }[name as string];
	if (owner) pane.el.querySelector(".bar i")!.textContent = owner;
}
/** A screen of a device's strip. */
function space(on: keyof typeof panes, index: number): HTMLElement {
	const el = strips[on].appendChild(Object.assign(document.createElement("div"), { className: "space" }));
	el.style.left = `${index * 100}%`;
	return el;
}

// ---- the shots -----------------------------------------------------------------------------------------

type Pose = [x: number, y: number, z: number, yaw?: number, pitch?: number, scale?: number];
type Shot = { cam: Cam; at: Record<string, Pose | null>; slide: Record<string, number> };

/** Beside the text on a wide window, under it on a narrow one. */
const beside = (): Cam["box"] => (narrow() ? [0.5, 0.66, 0.94, 0.56] : [0.67, 0.52, 0.6, 0.74]);
const under = (): Cam["box"] => (narrow() ? [0.5, 0.66, 0.96, 0.56] : [0.5, 0.63, 0.86, 0.62]);

const FAR: Record<string, Pose> = { display: [9, 0, -4, -0.5], mini: [12, 0, -3], ana: [8, 0, 1.4, -0.7], phone: [1.4, -2.6, 4, 0.8], cup: [5.5, 0, 2, 2] };

const shots: Record<string, () => Shot> = {
	hero: () => ({ cam: { t: [0, 1.05, 0], yaw: 0, pitch: 0.16, w: 4.1, h: 3, box: narrow() ? [0.5, 0.86, 1.02, 0.5] : [0.5, 0.88, 0.66, 0.74] }, at: { laptop: [0, 0, 0] }, slide: { laptop: 0 } }),
	use: () => ({ cam: { t: [0, 1.12, 0], yaw: 0, pitch: 0.08, w: 3.7, h: 2.7, box: narrow() ? [0.5, 0.5, 0.98, 0.7] : [0.5, 0.5, 0.86, 0.84] }, at: { laptop: [0, 0, 0] }, slide: { laptop: 0 } }),
	events: () => ({ cam: { t: [0.1, 1.12, 0], yaw: -0.36, pitch: 0.13, w: 4.1, h: 2.9, box: beside() }, at: { laptop: [0, 0, 0] }, slide: { laptop: 1 } }),
	layout: () => ({ cam: { t: [0.25, 1.3, 0], yaw: 0.2, pitch: 0.1, w: 4.5, h: 3.2, box: beside() }, at: { laptop: [0, 0, 1.1, 0.12], display: [3.6, 0, -1.6, -0.3] }, slide: { laptop: 2, display: 0 } }),
	// (Where the torn-off window flies: both screens.)
	wide: () => ({ cam: { t: [2.3, 1.9, -0.2], yaw: 0.02, pitch: 0.09, w: 8.9, h: 5, box: beside() }, at: {}, slide: {} }),
	code: () => ({ cam: { t: [0, 2.6, 0], yaw: -0.24, pitch: 0.05, w: 6.5, h: 4.4, box: beside() }, at: { laptop: [-13, 0, 2, 0.7], display: [0, 0, 0] }, slide: { laptop: 3, display: 1 } }),
	swarm: () => ({ cam: { t: [0, 2.5, 0.6], yaw: -0.06, pitch: 0.1, w: 7.6, h: 5.4, box: beside() }, at: {}, slide: {} }),
	browser: () => ({ cam: { t: [0, 1.16, 0], yaw: 0.3, pitch: 0.1, w: 4, h: 2.8, box: beside() }, at: { laptop: [0, 0, 0] }, slide: { laptop: 3, display: 1 } }),
	computer: () => ({ cam: { t: [0.1, 1.14, 0.1], yaw: -0.22, pitch: 0.12, w: 4.1, h: 2.9, box: beside() }, at: { laptop: [0, 0, 0], cup: [0.95, 0.4, 1.35, 0.5] }, slide: { laptop: 4, display: 2 } }),
	design: () => ({ cam: { t: [0.1, 2.45, 0], yaw: 0.24, pitch: 0.06, w: 6.7, h: 4.9, box: beside() }, at: { laptop: [-13, 0, 2, 0.7], display: [0, 0, 0], cup: [2.5, 0.4, 0.9, 2.6] }, slide: { laptop: 5, display: 2 } }),
	machines: () => ({ cam: { t: [1.95, 1.9, 0], yaw: -0.08, pitch: 0.1, w: 8.9, h: 5, box: beside() }, at: { laptop: [-0.5, 0, 1.4, 0.22], display: [3.1, 0, -1, -0.22], mini: [3.35, 0, 0.25, -0.22], cup: [5.1, 0.4, 0.3, 3.4] }, slide: { laptop: 5, display: 3 } }),
	room: () => ({ cam: { t: [0, 1.1, 0], yaw: 0, pitch: 0.12, w: 7.6, h: 2.9, box: narrow() ? [0.5, 0.66, 0.96, 0.5] : [0.5, 0.63, 0.84, 0.62] }, at: { laptop: [-1.95, 0, 0.1, 0.2], ana: [1.95, 0, 0.1, -0.2], cup: [0, 0.4, -1.2, 4] }, slide: { laptop: 6, ana: 0 } }),
	mobile: () => ({ cam: { t: [0, 1.0, 0], yaw: -0.3, pitch: 0.06, w: 1.6, h: 1.7, box: narrow() ? [0.5, 0.7, 0.8, 0.56] : [0.68, 0.52, 0.5, 0.86] }, at: { laptop: [-9, 0, -4, 0.5], phone: [0, 1.0, 0, -0.1], cup: [1.15, 0.65, -0.6, 5] }, slide: { laptop: 6, ana: 0 } }),
};

// ---- the sections --------------------------------------------------------------------------------------

type Focus = { pane: Pane; at: Spot; z: number };
type Act = {
	id: string; el: HTMLElement; top: number; end: number;
	players: Player[]; names: string[]; marks: HTMLElement[]; list?: HTMLElement;
	focus?: (act: Act) => Focus | undefined;
	begin?: (act: Act, name: string) => void;
	chapter?: (act: Act, name: string, ms: number) => void;
	end_?: (act: Act) => void;
	frame?: (act: Act, ms: number) => void;
	stopped: boolean; asked: boolean; on: boolean; loaded: boolean; pane?: Pane;
	/** Another shot of the same section, while something in it asks for it. */
	other?: string;
	/** What moves here, on its own clock: it stands still when the section does. */
	moves: Array<{ t: number; ms: number; step: (t: number) => void; done: () => void }>;
	/** Counts what was begun: what belongs to an earlier start ends quietly. */
	turn: number;
	/** It was left in the middle of something: it begins that anew when the page comes back to it. */
	again?: boolean;
	/** What the section has put on the stage is taken away again. */
	clear?: () => void;
};

const acts: Act[] = [...document.querySelectorAll<HTMLElement>("[data-act]")].map((el) => {
	const marks = [...el.querySelectorAll<HTMLElement>("[data-show]")];
	return { id: el.dataset.act!, el, top: 0, end: 0, players: [], marks, names: marks.flatMap((m) => m.dataset.show!.split(" ")), list: marks[0]?.parentElement ?? undefined, stopped: still.matches, asked: false, on: false, loaded: false, moves: [], turn: 0 };
});
const act = (id: string) => acts.find((a) => a.id === id)!;

function mark(a: Act, name: string, ms?: number) {
	for (const m of a.marks) {
		const on = m.dataset.show!.split(" ").includes(name);
		if (on && !m.classList.contains("on") && a.list && a.list.scrollWidth > a.list.clientWidth + 1) a.list.scrollTo({ left: m.offsetLeft - a.list.offsetLeft - 20, behavior: still.matches ? "instant" : "smooth" });
		if (on) {
			if (ms) m.style.setProperty("--show-ms", `${Math.round(ms)}ms`);
			m.classList.remove("on");
			void m.offsetWidth;
		}
		m.classList.toggle("on", on);
		m.setAttribute("aria-pressed", String(on));
	}
}
const may = (a: Act) => !a.stopped && (!still.matches || a.asked);
function hold(a: Act, on: boolean) {
	a.stopped = on;
	a.list?.classList.toggle("paused", on);
	const b = a.el.querySelector("[data-hold]");
	b?.classList.toggle("held", on);
	b?.setAttribute("aria-label", on ? "Play" : "Pause");
}

/** Something that moves for a while, in the time of a section. */
const moving = (a: Act): Tween => (ms, step) => new Promise((done) => { if (still.matches) (step(1), done()); else a.moves.push({ t: 0, ms, step, done }); });
const wait = (a: Act, ms: number) => moving(a)(ms, () => {});

/** A section whose window plays a recording: its chapters one after the other, then, without a break, from the start. */
function plays(id: string, on: keyof typeof panes, index: number, story: string, at: Box, more: Partial<Act> & { apart?: boolean; more?: string; k?: number } = {}) {
	const a = act(id);
	const p = new Player(story, at, more.more, more.k);
	space(on, index).append(p.el);
	a.players.push(p);
	a.pane = panes[on];
	Object.assign(a, { ...more, apart: undefined });
	const first = a.names[0] ?? a.el.dataset.at ?? "";
	const start = (name: string) => { a.turn++; a.moves = []; a.other = undefined; a.clear?.(); mark(a, name); a.begin?.(a, name); if (more.apart && p.ready) p.seek(name); else p.load(name); };
	p.onchapter = (name, ms) => { mark(a, name, ms); a.chapter?.(a, name, ms); };
	p.onpress = press;
	p.onend = () => {
		if (still.matches) return hold(a, true);
		if (a.end_) return a.end_(a);
		const here = p.at;
		// Of a story in two recordings the other comes next; a list of sources goes on with the next one.
		const i = a.names.indexOf(here), of = here.split(":")[0];
		const next = more.apart ? a.names[(i + 1) % a.names.length] : a.names.find((n) => n.includes(":") && n.split(":")[0] !== of && a.names.indexOf(n) > i) ?? first;
		setTimeout(() => { if (p.at === here && p.over) start(next); }, 120);
	};
	for (const m of a.marks) m.addEventListener("click", () => { a.asked = true; hold(a, false); start(m.dataset.show!.split(" ")[0]); p.play(); });
	a.el.querySelector("[data-hold]")?.addEventListener("click", () => {
		if (still.matches && !a.asked) { a.asked = true; hold(a, false); start(p.at || first); return p.play(); }
		hold(a, !a.stopped);
		if (a.stopped) p.pause();
		else p.play();
	});
	if (still.matches) hold(a, true);
	return Object.assign(a, { start: () => start(first), go: start, player: p });
}

/** The conversation, or where the hand is when it is at work: what a close shot is a shot of. */
const follow = (z: number, zn = 2.4) => (a: Act): Focus | undefined => {
	const p = a.players[0];
	if (!p?.ready || !a.pane) return;
	const h = p.hand;
	return { pane: a.pane, at: h ? { x: h.x, y: h.y } : { x: narrow() ? p.talk : p.box[0] + p.box[2] / 2, y: p.box[1] + p.box[3] * 0.55 }, z: narrow() ? zn : h ? z : 1 + (z - 1) * 0.35 };
};

const LAP: Box = [36, 46, 1080, 640];
const BIG: Box = [80, 50, 1280, 730];
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const spring = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** A place on a device's screen, in the scene; `out` is how far in front of the glass. */
function on(pane: Pane, x: number, y: number, out = 0) {
	pane.mesh.updateWorldMatrix(true, false);
	return pane.mesh.localToWorld(V((x / pane.px - 0.5) * pane.w, (0.5 - y / pane.py) * pane.h, out));
}
/** Something small and bright that goes from one place to another, in a bow. */
function spark(a: Act, from: () => Vector3, to: () => Vector3, ms = 620, lift = 0.7) {
	const ball = new Mesh(new SphereGeometry(0.055, 20, 14), new MeshBasicMaterial({ color: "#3fd6ab", toneMapped: false }));
	const tail = Array.from({ length: 9 }, (_, i) => { const m = new Mesh(ball.geometry, new MeshBasicMaterial({ color: "#3fd6ab", transparent: true, opacity: 0.5 - i * 0.05, toneMapped: false })); m.scale.setScalar(0.9 - i * 0.085); return m; });
	const all = [ball, ...tail];
	stage.scene.add(...all);
	const at = (m: Mesh, t: number) => { const u = ease(clamp(t)); m.position.lerpVectors(from(), to(), u); m.position.y += Math.sin(Math.PI * u) * lift; };
	return moving(a)(ms, (t) => { at(ball, t); tail.forEach((m, i) => at(m, t - (i + 1) * 0.022)); if (t >= 1) stage.scene.remove(...all); });
}

// ---- something happens ---------------------------------------------------------------------------------
// The thing comes to the laptop and goes into the screen; there the agent's window opens and it gets to work.

const things_ = props();
for (const p of Object.values(things_)) { p.group.visible = false; stage.scene.add(p.group); }
let clock = 0;
/** What is taken off the stage goes quickly, but is seen going. */
const leaving = new Set<Group>();
const dismiss = (g: Group) => { if (g.visible) leaving.add(g); };
const enter = (g: Group) => { leaving.delete(g); g.visible = true; };
const events = plays("events", "laptop", 1, "events", [156, 44, 840, 652], {
	k: 1.32,
	apart: true,
	focus: (a) => (a.players[0].gated ? undefined : follow(1.22, 2)(a)),
	begin: (a, name) => void happens(a, name),
	clear: () => { for (const p of Object.values(things_)) dismiss(p.group); },
	frame: (_a, ms) => { clock += ms / 1000; },
});
async function happens(a: Act, name: string) {
	const p = a.players[0], prop = things_[name], turn = a.turn, move = moving(a);
	if (still.matches || !prop) return;
	p.gated = true;
	p.el.classList.add("asleep");
	const g = prop.group;
	const rest = V(0.12, 1.12, 0.75), from = V(2.5, 2.7, 2.6);
	enter(g);
	g.rotation.set(0, 0, 0);
	const place = (v: Vector3, s: number, turnBy: number) => { g.position.copy(v); g.scale.setScalar(s); g.rotation.y = stage.camera.rotation.y * 0.6 + turnBy; };
	await move(560, (t) => { const u = spring(t); place(from.clone().lerp(rest, u), 0.4 + 0.86 * u, (1 - u) * 1.6); prop.act(0, clock); });
	await move(prop.ms, (t) => { place(rest.clone().setY(rest.y + Math.sin(clock * 2.4) * 0.02), 1.26, 0); prop.act(t, clock); });
	await move(200, (t) => { place(rest.clone().setZ(rest.z + Math.sin(t * Math.PI * 0.5) * 0.16), 1.26, 0); prop.act(1, clock); });
	const to = on(panes.laptop, 576, 330, 0.02);
	await move(300, (t) => { const u = t * t; place(rest.clone().setZ(rest.z + 0.16).lerp(to, u), 1.26 * (1 - u * 0.86), u * 0.5); });
	if (turn !== a.turn) return;
	g.visible = false;
	p.el.classList.remove("asleep");
	p.open();
}

// ---- the window, arranged ------------------------------------------------------------------------------
// A tab that is let go outside the window becomes a window: it lifts off the laptop, flies to the display that stands
// beside it, and is brought back by the hand and docked where it came from.

const POINT = panes.laptop.w / panes.laptop.px;
const loose = stage.float(640, 460, POINT, "torn", 11);
loose.group.visible = false;
const layout = plays("layout", "laptop", 2, "layout", LAP, {
	k: 1.14,
	focus: (a) => (a.other ? undefined : follow(1.42, 2.4)(a)),
	chapter: (_a, name) => { if (name === "window") tearing(); },
	clear: () => { dismiss(loose.group); carried = undefined; },
});
/** The torn-off window's app: that conversation and nothing else. It is loaded when its chapter begins, and shown when the tab is let go. */
function tearing() {
	const frame = Object.assign(document.createElement("iframe"), { className: "app on", title: "The Pine app, a second window", tabIndex: -1, inert: true, src: "/app/#story=layout&at=window&only=slaunchpo" });
	frame.setAttribute("aria-hidden", "true");
	const win = Object.assign(document.createElement("div"), { className: "app-win live" });
	win.style.cssText = "inset:0";
	win.append(frame);
	loose.el.replaceChildren(win);
}
layout.player.onsaid = (said) => { if (said.type === "torn") void flies(layout); };
async function flies(a: Act) {
	const turn = a.turn, move = moving(a), reel = () => a.players[0].reel;
	const back = () => { void reel()?.dock(true).then(() => reel()?.dock(false)); };
	if (still.matches) return back();
	const q = { mac: new Quaternion(), big: new Quaternion() };
	const { group } = loose;
	/** The window on a screen, its middle at a point of it, in the size of that screen's points. */
	const put = (u: number, start: Vector3, lift: number, small = 1) => {
		panes.laptop.mesh.getWorldQuaternion(q.mac);
		panes.display.mesh.getWorldQuaternion(q.big);
		const end = on(panes.display, 720, 420, 0.06);
		group.position.lerpVectors(start, end, u);
		group.position.z += Math.sin(Math.PI * u) * lift;
		group.position.y += Math.sin(Math.PI * u) * lift * 0.35;
		group.quaternion.slerpQuaternions(q.mac, q.big, u);
		group.rotateZ(Math.sin(Math.PI * u) * -0.07);
		group.scale.setScalar(mix(1, (panes.display.w / panes.display.px / POINT) * 1.35, u) * small);
	};
	/** The hand holds the window by its title. */
	const grip = () => { carried = { pane: loose, x: 210, y: 25 }; };
	const from = () => on(panes.laptop, 860, 560, 0.3);
	a.other = "wide";
	enter(group);
	grip();
	await move(260, (t) => put(0, from(), 0, 0.5 + 0.5 * spring(t)));
	await move(980, (t) => put(ease(t), from(), 1.3));
	press();
	await move(160, () => put(1, from(), 0));
	await move(420, (t) => { put(1, from(), 0); carried = { pane: loose, x: 210 + ease(t) * 190, y: 25 + ease(t) * 210 }; });
	await move(620, () => put(1, from(), 0));
	await move(420, (t) => { put(1, from(), 0); carried = { pane: loose, x: 400 - ease(t) * 190, y: 235 - ease(t) * 210 }; });
	press();
	await move(140, () => put(1, from(), 0));
	const slot = reel()?.slot() ?? { x: 300, y: 25 };
	// (The window's title, where the hand has it, goes to the row of tabs.)
	const home = () => on(panes.laptop, LAP[0] + slot.x * 1.14 + 60, LAP[1] + slot.y * 1.14 + 150, 0.1);
	void wait(a, 640).then(() => { if (turn === a.turn) (a.other = undefined, void reel()?.dock(true)); });
	await move(940, (t) => put(1 - ease(t), home(), 1.1));
	await move(200, (t) => put(0, home(), 0, 1 - 0.75 * t * t));
	if (turn !== a.turn) return;
	group.visible = false;
	carried = undefined;
	press();
	await reel()?.dock(false);
	loose.el.replaceChildren();
}

// ---- code, and the swarm -------------------------------------------------------------------------------

const LANGS = ["DE", "FR", "ES", "IT", "NL", "PL", "PT", "SV", "CS", "TR", "JA", "KO"];
const bees = LANGS.map((l) => { const b = bee(l); b.group.visible = false; stage.scene.add(b.group); return b; });
const flock = { out: 0, to: 0, done: 0, s: 0 };
const code = plays("code", "display", 1, "code", BIG, {
	k: 1.28,
	focus: (a) => (a.other ? undefined : follow(1.34, 1.7)(a)),
	clear: () => { flock.to = 0; },
	chapter: (a, name, ms) => {
		if (!name.startsWith("swarm:")) flock.done = 0;
		if (!name.startsWith("swarm:") || name === "swarm:swarm") return void (flock.to = 0, a.other = undefined);
		if (name === "swarm:check") return void wait(a, 500).then(() => { flock.to = 0; a.other = undefined; });
		a.other = "swarm";
		if (name === "swarm:overview") flock.done = 0;
		flock.to = 1;
		if (name === "swarm:board") void moving(a)(Math.max(2500, ms * 0.8), (t) => { flock.done = Math.floor(t * 12.99); });
	},
	frame: (_a, ms) => {
		flock.s += ms / 1000;
		flock.out = damp(flock.out, flock.to, ms, 420);
		const order = [4, 0, 7, 2, 10, 5, 1, 8, 11, 3, 6, 9];
		bees.forEach((b, i) => {
			const u = clamp(flock.out * 1.35 - (i / 12) * 0.35);
			b.group.visible = u > 0.02;
			if (!b.group.visible) return;
			b.done(order.indexOf(i) < flock.done);
			// They stand in a ring before the display, and it turns.
			const w = (i / 12) * Math.PI * 2 + flock.s * 0.16, r = 3.15;
			const ring = V(Math.cos(w) * r, 0.62 + Math.sin(w) * 0.34 + Math.sin(flock.s * 1.6 + i) * 0.03, 1.9 + Math.sin(w) * -0.9);
			const home = V((((i % 4) - 1.5) * 0.7), 3.3 - Math.floor(i / 4) * 0.4, 0.1);
			b.group.position.lerpVectors(home, ring, ease(u));
			b.group.position.z += Math.sin(Math.PI * u) * 0.8;
			b.group.scale.setScalar(0.25 + 0.85 * u);
			b.group.rotation.set(0, stage.camera.rotation.y * 0.7, 0);
		});
	},
});

// ---- the browser, and another app ----------------------------------------------------------------------

const NARROW: Box = [28, 44, 446, 648];
const tweenIn = (id: string): Tween => (ms, step) => moving(act(id))(ms, step);

const web = new Browser(tweenIn("browser"));
const browser = plays("browser", "laptop", 3, "browser", NARROW, {
	k: 1.12,
	begin: () => web.reset(),
	focus: (a) => beside_(a, web.el, 1.24),
});
browser.player.el.after(web.el);
const tool = new Modeller(tweenIn("computer"));
const computer = plays("computer", "laptop", 4, "computer", NARROW, {
	k: 1.12,
	begin: () => { tool.reset(); cupOut = 0; },
	focus: (a) => (cupOut > 0 ? undefined : beside_(a, tool.el, 1.22)),
	end_: (a) => void leaves(a),
});
computer.player.el.after(tool.el);
const done = new Mug();
done.shape(1); done.grip(1); done.finish(true); done.outline(false);
done.group.visible = true;
cup.add(done.group);
stage.scene.add(tool.mug.group);
/** How far the mug has come out of the screen. */
let cupOut = 0;

const working = new Set<Act>();
/** Close to the window Pine works in while it does, and to what it says before and after. */
function beside_(a: Act, el: HTMLElement, z: number): Focus | undefined {
	if (!a.players[0].ready || !a.pane) return;
	const x = working.has(a) ? el.offsetLeft + el.offsetWidth / 2 : NARROW[0] + NARROW[2] / 2;
	return { pane: a.pane, at: { x, y: 340 }, z: narrow() ? 2 : z };
}
for (const [a, app] of [[browser, web], [computer, tool]] as const) {
	let n = 0;
	const begin = a.begin;
	a.begin = (x, name) => { n = 0; working.delete(a); begin?.(x, name); };
	a.player.onsaid = (said) => {
		if (said.type !== "step") return;
		const turn = a.turn;
		working.add(a);
		const last = ++n === (app === web ? 4 : 5);
		void app.step(n - 1).then(() => { if (turn !== a.turn) return; if (last) working.delete(a); a.player.reel?.stepped(); });
	};
}
/** The mug lifts out of the screen, turns, and stands on the table; then the next one is begun. */
async function leaves(a: Act) {
	const turn = a.turn, move = moving(a);
	await move(1300, (t) => { cupOut = Math.max(0.001, ease(t)); });
	await wait(a, 2600);
	await move(620, (t) => { cupOut = 1 + t; });
	if (turn === a.turn) computer.start();
}
/** Where the mugs are: the one that is made in the 3D app's view, until it has left it, and from then on the finished one. */
function drawCup(id: string, travel: number) {
	const { group } = tool.mug;
	const here = id === "computer" && !still.matches;
	const u = here ? Math.max(cupOut, ease(travel)) : 1;
	group.scale.setScalar(u < 1 ? 1 : 0.0001);
	done.group.scale.setScalar(u >= 1 && !(here && cupOut >= 2) ? 1 : 0.0001);
	// (It is taken off the table to the right when the next one is begun.)
	done.group.position.x = here && cupOut > 1 ? (cupOut - 1) ** 2 * 4 : 0;
	if (u >= 1) return;
	cup.updateWorldMatrix(true, false);
	const to = cup.getWorldPosition(V(0, 0, 0)), size = mix(0.82, 1, u);
	group.position.lerpVectors(on(panes.laptop, 758, 380, 0.3), to, u);
	group.position.y += Math.sin(Math.PI * u) * 0.45;
	group.position.z += Math.sin(Math.PI * u) * 0.6;
	group.scale.setScalar(size);
	group.rotation.set(0.12 * (1 - u), mix(spin, cup.rotation.y + Math.PI * 2 * Math.ceil(spin / Math.PI / 2), u), 0);
}
let spin = 0;

// ---- design --------------------------------------------------------------------------------------------
// What was made on the canvas comes off it, as things that could hang on a wall.

const poster = sheet("/media/poster-1.webp", 1.48, 2.09);
const page_ = sheet("/media/page.webp", 0.86, 1.86, 0.09);
for (const s_ of [poster, page_]) { s_.group.visible = false; stage.scene.add(s_.group); }
const design = plays("design", "display", 2, "design", BIG, {
	k: 1.12,
	focus: (a) => (a.other ? undefined : follow(1.3, 1.8)(a)),
	clear: () => { dismiss(poster.group); dismiss(page_.group); },
	end_: (a) => void hangs(a),
});
async function hangs(a: Act) {
	const turn = a.turn, move = moving(a);
	poster.turn("/media/poster-2.webp");
	const put = (t: number) => {
		const u = ease(clamp(t * 1.15)), v = ease(clamp(t * 1.15 - 0.15));
		for (const s_ of [poster, page_]) { leaving.delete(s_.group); s_.group.visible = t > 0.01; }
		poster.group.position.lerpVectors(on(panes.display, 1130, 400, 0.05), V(0.95, 2.35, 1.9), u);
		poster.group.rotation.set(0, stage.camera.rotation.y * 0.5 + Math.sin(u * Math.PI) * 0.6 - 0.1 + Math.sin(flock.s + clock) * 0.01, 0);
		poster.group.scale.setScalar(0.4 + 0.6 * u);
		page_.group.position.lerpVectors(on(panes.display, 760, 400, 0.05), V(-1.35, 2.2, 2.2), v);
		page_.group.rotation.set(0, stage.camera.rotation.y * 0.5 - Math.sin(v * Math.PI) * 0.6 + 0.16, 0);
		page_.group.scale.setScalar(0.4 + 0.6 * v);
	};
	await move(1200, put);
	await move(2600, () => put(1));
	await move(700, (t) => put(1 - t));
	if (turn === a.turn) design.start();
}

// ---- two machines, one room ----------------------------------------------------------------------------

/** What the other machine does, on its own display: it renders the film of the mug. */
const film = Object.assign(document.createElement("div"), { className: "side-win film on", innerHTML: '<div class="model-bar"><u class="lights"></u><b>mug-loop.mp4</b></div><div class="frames"><img src="/media/mug.webp" alt=""><i></i></div><p><span>Waiting for work</span><b><u></u></b></p>' });
space("display", 3).append(film);
const reelOf = { p: 0 };
function drawFilm() {
	film.style.setProperty("--p", reelOf.p.toFixed(3));
	const say = reelOf.p <= 0 ? "Waiting for work" : reelOf.p >= 1 ? "1,440 frames in 6 minutes" : `Frame ${Math.round(reelOf.p * 1440).toLocaleString("en")} of 1,440`;
	const el = film.querySelector("p span")!;
	if (el.textContent !== say) el.textContent = say;
}
const machines = plays("machines", "laptop", 5, "machines", LAP, {
	k: 1.25,
	focus: (a) => (a.other ? undefined : follow(1.4, 2.4)(a)),
	begin: (a) => { reelOf.p = 0; drawFilm(); a.players[0].gated = false; },
	chapter: (a, name) => { if (name === "agent") (reelOf.p = 0, drawFilm()); if (name === "switch") a.other = undefined; },
});
machines.player.onsaid = (said) => {
	// The message goes over to the other machine, which gets to work, and the answer comes back.
	if (said.type !== "sent" || machines.player.at !== "agent" || still.matches) return;
	const turn = machines.turn;
	reelOf.p = 0.001;
	machines.player.gated = true;
	machines.player.reel?.pause();
	const a = machines, here = () => on(panes.laptop, 700, 420, 0.1), there = () => on(panes.display, 720, 400, 0.1);
	a.other = "machines";
	void spark(a, here, there, 700, 0.9)
		.then(() => moving(a)(1500, (t) => { reelOf.p = Math.max(0.001, t); drawFilm(); }))
		.then(() => spark(a, there, here, 700, 0.9))
		.then(() => { if (turn !== a.turn) return; a.other = undefined; a.player.open(); });
};

let spoke = -9e9;
const room = plays("room", "laptop", 6, "machines", LAP, { k: 1.25, focus: (a) => talks(a), begin: () => { guest.load("room"); } });
const guest = new Player("ana", LAP, "", 1.25);
space("ana", 0).append(guest.el);
{
	const load = room.player.load.bind(room.player);
	room.player.load = (chapter) => load(chapter || "room");
	room.player.onsaid = (said) => {
		if (said.type === "clock") {
			if (guest.ready) (guest.reel?.follow(said.t!), guest.play());
			return;
		}
	};
	guest.onsaid = (said) => { if (said.type === "clock" && performance.now() - spoke > 1500) (spoke = performance.now()), void spark(room, () => on(panes.ana, 520, 300, 0.1), () => on(panes.laptop, 620, 300, 0.1), 560, 0.5); };
}

/** Close to whoever speaks: Ana for a moment after something came from her, else the owner's side while the hand is at work. */
function talks(a: Act): Focus | undefined {
	const p = a.players[0];
	if (!p.ready) return;
	if (performance.now() - spoke < 2200) return { pane: panes.ana, at: { x: 640, y: 420 }, z: narrow() ? 2.2 : 1.32 };
	if (p.hand) return { pane: panes.laptop, at: { x: 560, y: 420 }, z: narrow() ? 2.2 : 1.32 };
	return narrow() ? { pane: panes.laptop, at: { x: 600, y: 420 }, z: 1.6 } : undefined;
}

const mobile = plays("mobile", "phone", 0, "phone", [0, PHONE_BAR, 390, panes.phone.py - PHONE_BAR], { more: "&phone=1" });
const shows = [events, layout, code, browser, computer, design, machines, room, mobile];
// (Behind a window that is gone from the page nothing is left running.)
const drop = room.clear;
room.clear = () => { drop?.(); if (!room.loaded) guest.drop(); };

// The first section's app is a small Pine of its own (app/live.js), which the visitor works.
{
	const el = document.createElement("div");
	el.className = "app-win real live";
	el.style.cssText = `left:${LAP[0]}px;top:${LAP[1]}px;width:${LAP[2]}px;height:${LAP[3]}px`;
	space("laptop", 0).append(el);
	const frame = Object.assign(document.createElement("iframe"), { className: "app", title: "The Pine app, live: click around", src: "/app/live.html#agent=main" });
	addEventListener("message", (e) => {
		if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
		const said = e.data as { live?: string; dy?: number };
		if (said?.live === "ready") (frame.classList.add("on"), el.classList.add("live"));
		else if (said?.live === "scroll" && said.dy) scrollBy({ top: said.dy, behavior: "instant" });
	});
	el.append(frame);
}

// ---- the hand ------------------------------------------------------------------------------------------

/** The hand is one, for all the screens: it can carry a window from one to another. */
let carried: { pane: Pane; x: number; y: number; text?: string } | undefined;
function press() { hand.classList.remove("click"); void hand.offsetWidth; hand.classList.add("click"); }
function drawHand(a: Act | undefined) {
	const p = a?.players[0];
	const at = carried ?? (p?.hand && a?.pane ? { pane: a.pane, x: p.hand.x, y: p.hand.y, text: p.hand.carried } : undefined);
	hand.classList.toggle("on", Boolean(at));
	hand.classList.toggle("finger", a?.id === "mobile");
	if (!at) return;
	const s = stage.at(at.pane, at.x, at.y, true);
	hand.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
	const label = hand.querySelector("span")!;
	if (label.textContent !== (at.text ?? "")) label.textContent = at.text ?? "";
}

// ---- the way through -----------------------------------------------------------------------------------

type Key = { at: number; id: string; shot: Shot };
let keys: Key[] = [];
function measure() {
	stage.resize();
	const top = scrollY;
	for (const a of acts) {
		const r = a.el.getBoundingClientRect();
		a.top = r.top + top;
		a.end = Math.max(a.top, a.top + r.height - stage.h);
	}
	keys = [{ at: 0, id: "hero", shot: shots.hero() }];
	for (const a of acts) {
		const shot = shots[a.id === "hero" ? "use" : a.id];
		if (!shot) continue;
		if (a.id === "hero") keys.push({ at: a.end, id: "hero", shot: shot() });
		else keys.push({ at: a.top, id: a.id, shot: shot() }, { at: a.end, id: a.id, shot: turned(shot()) });
	}
	dirty = true;
}
/** Within a section the camera drifts a little as the page is scrolled: what is looked at has depth. */
function turned(s: Shot): Shot {
	return { ...s, cam: { ...s.cam, yaw: s.cam.yaw * 0.72, pitch: s.cam.pitch + 0.015 } };
}

const pose = (name: string, p: Pose | null | undefined): Pose => p ?? FAR[name] ?? [0, 0, 0];
/** The stage as it is at a place of the page. */
function set(y: number) {
	let i = 0;
	while (i < keys.length - 2 && y >= keys[i + 1].at) i++;
	const a = keys[i], b = keys[i + 1];
	const raw = clamp((y - a.at) / Math.max(1, b.at - a.at));
	const t = a.id === b.id && a.id !== "hero" ? raw : smooth(raw);
	const travel = a.id === b.id ? 0 : Math.sin(Math.PI * t);
	const A = a.shot, B = b.shot;
	for (const [name, g] of Object.entries(things)) {
		const pa = A.at[name], pb = B.at[name];
		g.visible = Boolean(pa || pb);
		if (!g.visible) continue;
		const u = pose(name, pa), v = pose(name, pb);
		g.position.set(mix(u[0], v[0], t), mix(u[1], v[1], t) + travel * 0.18 * (u[0] === v[0] && u[2] === v[2] ? 0 : 1), mix(u[2], v[2], t));
		g.rotation.set(mix(u[4] ?? 0, v[4] ?? 0, t), mix(u[3] ?? 0, v[3] ?? 0, t), 0, "YXZ");
	}
	for (const [name, el] of Object.entries(strips)) {
		const s = mix(A.slide[name] ?? B.slide[name] ?? 0, B.slide[name] ?? A.slide[name] ?? 0, t);
		el.style.transform = `translate3d(${(-s * 100).toFixed(3)}%, 0, 0)`;
	}
	const c = A.cam, d = B.cam;
	const cam: Cam = {
		t: [0, 1, 2].map((k) => mix(c.t[k], d.t[k], t)) as Cam["t"],
		yaw: mix(c.yaw, d.yaw, t) + sway.x, pitch: mix(c.pitch, d.pitch, t) + sway.y,
		// On the way the camera steps back a little, so that what comes in is seen coming.
		w: mix(c.w, d.w, t) * (1 + travel * 0.12), h: mix(c.h, d.h, t) * (1 + travel * 0.12),
		box: [0, 1, 2, 3].map((k) => mix(c.box[k], d.box[k], t)) as Cam["box"],
	};
	const act_ = acts.find((x) => x.id === (raw < 0.5 ? a.id : b.id));
	if (act_?.other && !narrow()) other = shots[act_.other]().cam;
	if (other && wide > 0.001) {
		const o = other, w = wide * (1 - travel);
		cam.t = [0, 1, 2].map((k) => mix(cam.t[k], o.t[k], w)) as Cam["t"];
		cam.yaw = mix(cam.yaw, o.yaw, w);
		cam.pitch = mix(cam.pitch, o.pitch, w);
		cam.w = mix(cam.w, o.w, w);
		cam.h = mix(cam.h, o.h, w);
	}
	stage.look(cam);
	return { cam, still: 1 - travel, id: raw < 0.5 ? a.id : b.id };
}

let other: Cam | undefined;
const sway = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener("pointermove", (e) => {
	if (e.pointerType !== "mouse" || still.matches) return;
	sway.tx = -(e.clientX / innerWidth - 0.5) * 0.05;
	sway.ty = (e.clientY / innerHeight - 0.5) * 0.03;
}, { passive: true });

let dirty = true;
let y = scrollY;
const near = { z: 0, x: 0, y: 0 };
let last = performance.now();
let opened = still.matches ? 1 : 0;
let before = "";
let wide = 0;

function tick(now: number) {
	requestAnimationFrame(tick);
	const ms = Math.min(64, now - last);
	last = now;
	const r = root.getBoundingClientRect();
	if (r.bottom < 0 || r.top > innerHeight) return;

	y = still.matches ? scrollY : damp(y, scrollY, ms, 90);
	if (Math.abs(y - scrollY) < 0.3) y = scrollY;
	sway.x = damp(sway.x, sway.tx, ms, 260);
	sway.y = damp(sway.y, sway.ty, ms, 260);
	const at = set(y);
	const a = acts.find((x) => x.id === at.id);
	wide = damp(wide, a?.other ? 1 : 0, ms, 320);

	// The lid opens when the page does.
	if (opened < 1) opened = Math.min(1, opened + ms / 1500);
	mac.open(0.5 + 1.42 * smooth(opened));

	// What is near is loaded; what is looked at plays; what is far away is gone.
	for (const s of shows) {
		const far = Math.max(0, s.top - y - stage.h, y - s.end - stage.h) / stage.h;
		if (!s.loaded && far < 0.6) (s.loaded = true, s.start());
		else if (s.loaded && far > 2.2) (s.loaded = false, s.turn++, s.moves = [], s.other = undefined, s.clear?.(), s.player.drop());
		const on = s.loaded && s === a && at.still > 0.55;
		if (on !== s.on) {
			s.on = on;
			if (!on && (s.moves.length || s.other)) (s.again = true, s.turn++, s.moves = [], s.other = undefined, s.clear?.());
			if (on && s.again) (s.again = false, s.go(s.player.at || s.names[0]));
			if (on && may(s)) s.player.play();
			else s.player.pause();
		}
		if (!s.loaded) continue;
		if (s.on && !s.stopped) for (const m of [...s.moves]) {
			m.t = Math.min(m.ms, m.t + ms);
			m.step(m.ms ? m.t / m.ms : 1);
			if (m.t >= m.ms) (s.moves.splice(s.moves.indexOf(m), 1), m.done());
		}
		s.frame?.(s, ms);
	}

	// A close shot follows the hand at work.
	const f = a?.on && !still.matches ? a.focus?.(a) : undefined;
	const k = clamp((at.still - 0.5) * 2);
	const zoom = f ? Math.log(f.z) * k : 0;
	near.z = damp(near.z, zoom, ms, 420);
	if (f) {
		const p = stage.at(f.pane, f.at.x, f.at.y);
		if (near.z < 0.004) (near.x = p.x, near.y = p.y);
		near.x = damp(near.x, p.x, ms, 380);
		near.y = damp(near.y, p.y, ms, 380);
	}
	const z = Math.exp(near.z), pull = clamp((z - 1) / 0.5) * 0.8;
	const mid = { x: at.cam.box[0] * stage.w, y: at.cam.box[1] * stage.h };
	for (const g of leaving) { g.scale.multiplyScalar(Math.exp(-ms / 70)); if (g.scale.x < 0.03) (g.visible = false, leaving.delete(g)); }
	spin += ms * 0.0006;
	const cupTravel = a?.id === "computer" ? 1 - at.still : 0;
	if (things.cup.visible) drawCup(at.id, cupTravel);
	else tool.mug.group.scale.setScalar(0.0001);
	const to = { x: mix(near.x, mid.x, pull), y: mix(near.y, mid.y, pull) };
	// However near it is, the device stays beside the text.
	if (!narrow() && z > 1.002 && a?.pane && a.id !== "room") {
		const left = Math.min(stage.at(a.pane, 0, 0).x, stage.at(a.pane, 0, a.pane.py).x);
		const text = Math.max(0, (stage.w - 1200) / 2, 32) + 372 + 40;
		to.x += Math.max(0, Math.min(left, text) - (to.x + (left - near.x) * z));
	}
	stage.near(z, near, to);

	const state = `${stage.camera.projectionMatrix.elements.map((n) => n.toFixed(4))}|${stage.camera.matrixWorld.elements.map((n) => n.toFixed(4))}|${opened}`;
	const moving = state !== before;
	before = state;
	stage.render(moving);
	drawHand(a);
	dirty = false;
}

measure();
addEventListener("resize", measure);
document.fonts?.ready.then(measure);
new ResizeObserver(measure).observe(document.body);
requestAnimationFrame(tick);

void dirty;
if (import.meta.env.DEV) Object.assign(window, { stage, acts, things, tool });
