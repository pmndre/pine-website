// What happens in the world, as things: a letter, a doorbell, a build that turns red. Each comes to the laptop, does
// what it does, and goes into the screen, where an agent takes over. Rounded, matt and light, with one colour each.

import {
	CanvasTexture, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
	PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, TextureLoader, TorusGeometry, TubeGeometry, Vector3, type Texture,
} from "three";
import { outline, slab } from "./devices";

const clay = (color: string, roughness = 0.55) => new MeshPhysicalMaterial({ color, roughness, clearcoat: 0.25, clearcoatRoughness: 0.5 });
const WHITE = "#f3f3f1", MINT = "#25b892", RED = "#e5484d", INK = "#1b1d26";
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
/** A little past where it goes, and back. */
const spring = (t: number) => { t = clamp(t); return 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2; };
/** The part of 0..1 that lies between two moments. */
const part = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

/** A face with something written or drawn on it. */
function face(w: number, h: number, r: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, k = 420): Mesh & { redraw(): void } {
	const c = document.createElement("canvas");
	c.width = Math.round(w * k);
	c.height = Math.round(h * k);
	const g = c.getContext("2d")!;
	const map = new CanvasTexture(c);
	map.colorSpace = SRGBColorSpace;
	map.anisotropy = 8;
	const redraw = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.scale(k / 100, k / 100); draw(g, w * 100, h * 100); map.needsUpdate = true; };
	redraw();
	void document.fonts?.load("600 20px Archivo").then(redraw, () => {});
	const geo = new ShapeGeometry(outline(new Shape(), w, h, r), 10);
	fitted(geo, w, h);
	return Object.assign(new Mesh(geo, new MeshBasicMaterial({ map, transparent: true, toneMapped: false })), { redraw });
}
/** (A shape's points are its own texture's places: here they are made shares of its size.) */
function fitted(geo: ShapeGeometry, w: number, h: number) {
	const uv = geo.attributes.uv;
	for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / h + 0.5);
}
const text = (g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = INK, weight = 600, align: CanvasTextAlign = "left") => {
	g.font = `${weight} ${size}px Archivo, Helvetica, Arial, sans-serif`;
	g.fillStyle = color;
	g.textAlign = align;
	g.textBaseline = "alphabetic";
	g.fillText(s, x, y);
};

export type Prop = {
	group: Group;
	/** What it does, from 0 (it has arrived) to 1 (it goes into the screen); `s` is the time in seconds, for what never stops. */
	act(t: number, s: number): void;
	/** How long it takes to do it. */
	ms: number;
};

function mail(): Prop {
	const group = new Group();
	const paper = clay(WHITE), inner = clay("#dedfe3");
	const body = new Mesh(slab(1.24, 0.82, 0.05, 0.05, 0.014), paper);
	const flap = new Group();
	const tri = new Shape();
	tri.moveTo(-0.6, 0); tri.lineTo(0.6, 0); tri.lineTo(0.05, -0.47); tri.quadraticCurveTo(0, -0.5, -0.05, -0.47); tri.lineTo(-0.6, 0);
	const lid = new Mesh(new ShapeGeometry(tri), new MeshPhysicalMaterial({ color: "#e4e5e8", roughness: 0.55, side: 2 }));
	flap.add(lid);
	flap.position.set(0, 0.39, 0.032);
	const seal = new Mesh(new CylinderGeometry(0.075, 0.075, 0.03, 32), clay(MINT, 0.35));
	seal.rotation.x = Math.PI / 2;
	seal.position.set(0, -0.43, 0.008);
	flap.add(seal);
	const letter = new Group();
	const sheet = new Mesh(slab(1.08, 0.74, 0.012, 0.03, 0.003), inner);
	const words = face(1.06, 0.72, 0.03, (g, w) => {
		g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, 100);
		text(g, "Lena Brandt", 8, 16, 7.5, "#5d6271", 520);
		text(g, "My mug arrived", 8, 31, 12.5);
		text(g, "broken", 8, 45, 12.5);
		g.fillStyle = "#d9dbe1";
		for (const [y, l] of [[54, 86], [61, 78]]) { g.beginPath(); g.roundRect(8, y, l, 3, 1.5); g.fill(); }
	});
	words.position.z = 0.009;
	letter.add(sheet, words);
	group.add(letter, body, flap);
	return { group, ms: 1150, act(t) {
		flap.rotation.x = -ease(part(t, 0.05, 0.35)) * 3.3;
		const up = spring(part(t, 0.28, 0.72));
		letter.position.set(0, -0.02 + up * 0.52, -0.004 + up * 0.045);
		letter.visible = t > 0.2;
	} };
}

function slack(): Prop {
	const group = new Group();
	const s = outline(new Shape(), 1.6, 0.74, 0.16);
	void s;
	const bubble = new Mesh(slab(1.6, 0.74, 0.1, 0.18, 0.03), clay(WHITE));
	const tail = new Mesh(new CylinderGeometry(0.001, 0.13, 0.24, 3), clay(WHITE));
	tail.position.set(-0.52, -0.42, 0);
	tail.rotation.set(0, 0, Math.PI);
	tail.scale.z = 0.36;
	const say = face(1.52, 0.66, 0.14, (g) => {
		g.fillStyle = "#7c5cff"; g.beginPath(); g.roundRect(9, 13, 24, 24, 7); g.fill();
		text(g, "M", 21, 30, 14, "#fff", 640, "center");
		text(g, "Maya", 41, 22, 10);
		text(g, "#deploys", 69, 22, 9, "#7a7f8d", 480);
		text(g, "checkout is down since", 41, 37, 10.5, INK, 480);
		text(g, "the last deploy??", 41, 51, 10.5, INK, 480);
	});
	say.position.z = 0.053;
	const dot = new Mesh(new SphereGeometry(0.1, 32, 20), clay(RED, 0.35));
	dot.position.set(0.76, 0.34, 0.06);
	group.add(bubble, tail, say, dot);
	return { group, ms: 950, act(t) {
		dot.scale.setScalar(Math.max(0.001, spring(part(t, 0.15, 0.45))));
		group.rotation.z = Math.sin(part(t, 0.15, 0.7) * Math.PI * 4) * 0.05 * (1 - t);
	} };
}

function pull(): Prop {
	const group = new Group();
	const base = new Mesh(slab(1.3, 1.1, 0.08, 0.16, 0.025), clay(INK, 0.5));
	const line = (pts: number[][], color: string) => {
		const m = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts.map(([x, y]) => new Vector3(x, y, 0.09))), 60, 0.032, 14), clay(color, 0.35));
		return m;
	};
	const trunk = line([[-0.3, -0.38], [-0.3, 0], [-0.3, 0.38]], "#e8e9ee");
	const branch = line([[-0.3, -0.24], [-0.02, -0.16], [0.26, 0.02], [0.3, 0.2], [0.3, 0.3]], MINT);
	const node = (x: number, y: number, c: string) => { const m = new Mesh(new SphereGeometry(0.085, 32, 20), clay(c, 0.3)); m.position.set(x, y, 0.1); return m; };
	const tip = node(0.3, 0.32, MINT);
	group.add(base, trunk, branch, node(-0.3, 0.38, "#e8e9ee"), node(-0.3, -0.38, "#e8e9ee"), tip);
	const count = branch.geometry.index!.count;
	return { group, ms: 1000, act(t) {
		branch.geometry.setDrawRange(0, Math.floor((count * ease(part(t, 0.05, 0.6))) / 6) * 6);
		tip.scale.setScalar(Math.max(0.001, spring(part(t, 0.5, 0.85))));
	} };
}

function build(): Prop {
	const group = new Group();
	const base = new Mesh(slab(1.74, 0.62, 0.1, 0.31, 0.03), clay(WHITE));
	group.add(base);
	const grey = "#cfd2d9";
	const lamps = [-0.56, 0, 0.56].map((x) => {
		const m = new Mesh(new CylinderGeometry(0.19, 0.19, 0.07, 48), clay(grey, 0.35));
		m.rotation.x = Math.PI / 2;
		m.position.set(x, 0, 0.06);
		group.add(m);
		return m;
	});
	const sign = (x: number, draw: (g: CanvasRenderingContext2D) => void) => {
		const f = face(0.3, 0.3, 0.01, (g) => { g.strokeStyle = "#fff"; g.lineWidth = 3.6; g.lineCap = g.lineJoin = "round"; g.beginPath(); draw(g); g.stroke(); });
		f.position.set(x, 0, 0.098);
		group.add(f);
		return f;
	};
	const tick = (g: CanvasRenderingContext2D) => { g.moveTo(8.5, 15.5); g.lineTo(13, 20); g.lineTo(21.5, 10.5); };
	const cross = (g: CanvasRenderingContext2D) => { g.moveTo(10, 10); g.lineTo(20, 20); g.moveTo(20, 10); g.lineTo(10, 20); };
	const signs = [sign(-0.56, tick), sign(0, tick), sign(0.56, cross)];
	return { group, ms: 1150, act(t) {
		[0.08, 0.32, 0.58].forEach((at, i) => {
			const on = t > at;
			(lamps[i].material as MeshPhysicalMaterial).color.set(on ? (i === 2 ? RED : MINT) : grey);
			signs[i].visible = on;
			lamps[i].scale.setScalar(0.92 + 0.08 * spring(part(t, at, at + 0.2)));
		});
		group.position.x += Math.sin(part(t, 0.58, 0.95) * Math.PI * 8) * 0.03 * (t < 0.95 ? 1 : 0);
	} };
}

function price(): Prop {
	const group = new Group();
	const tag = new Shape();
	tag.moveTo(-0.72, 0); tag.lineTo(-0.46, 0.33); tag.lineTo(0.62, 0.33); tag.quadraticCurveTo(0.72, 0.33, 0.72, 0.23); tag.lineTo(0.72, -0.23); tag.quadraticCurveTo(0.72, -0.33, 0.62, -0.33); tag.lineTo(-0.46, -0.33); tag.closePath();
	void tag;
	const body = new Mesh(slab(1.5, 0.76, 0.07, 0.14, 0.025), clay("#ffd24a", 0.45));
	const eye = new Mesh(new TorusGeometry(0.06, 0.02, 14, 32), new MeshStandardMaterial({ color: "#caa02a", metalness: 0.8, roughness: 0.3 }));
	eye.position.set(-0.6, 0, 0.04);
	const string = new Mesh(new TubeGeometry(new CatmullRomCurve3([[-0.6, 0, 0.05], [-0.8, 0.14, 0.06], [-0.92, 0.42, 0], [-0.76, 0.6, -0.05], [-0.62, 0.36, -0.06], [-0.6, 0, -0.03]].map(([x, y, z]) => new Vector3(x, y, z))), 60, 0.011, 8), clay("#8d6a14"));
	let value = 549;
	const label = face(1.06, 0.62, 0.02, (g) => {
		text(g, `€${Math.round(value)}`, 53, 45, 38, INK, 680, "center");
	});
	label.position.set(0.14, 0, 0.037);
	group.add(body, eye, string, label);
	let was = -1;
	return { group, ms: 1050, act(t) {
		value = 549 - 70 * ease(part(t, 0.2, 0.75));
		if (Math.round(value) !== was) (was = Math.round(value), label.redraw());
		group.rotation.x = Math.sin(part(t, 0.2, 0.75) * Math.PI) * 0.5;
	} };
}

/** The picture of whoever is at the door, and the bell that took it. */
function door(): Prop {
	const group = new Group();
	const bell = new Group();
	const body = new Mesh(slab(0.46, 1.16, 0.16, 0.2, 0.04), clay(INK, 0.45));
	const lens = new Mesh(new SphereGeometry(0.13, 40, 24), new MeshPhysicalMaterial({ color: "#0a1020", roughness: 0.08, clearcoat: 1 }));
	lens.position.set(0, 0.32, 0.05);
	const ring = new Mesh(new TorusGeometry(0.135, 0.02, 16, 56), new MeshBasicMaterial({ color: MINT }));
	ring.position.set(0, -0.28, 0.085);
	const button = new Mesh(new CylinderGeometry(0.115, 0.115, 0.04, 40), clay("#30333f", 0.4));
	button.rotation.x = Math.PI / 2;
	button.position.set(0, -0.28, 0.08);
	bell.add(body, lens, ring, button);
	const shot = new Group();
	const back = new Mesh(slab(1.24, 0.96, 0.04, 0.08, 0.012), clay(WHITE));
	const map: Texture = new TextureLoader().load("/media/door.webp");
	map.colorSpace = SRGBColorSpace;
	const geo = new ShapeGeometry(outline(new Shape(), 1.18, 0.9, 0.06), 10);
	fitted(geo, 1.18, 0.9);
	const picture = new Mesh(geo, new MeshBasicMaterial({ map, toneMapped: false }));
	picture.position.z = 0.022;
	shot.add(back, picture);
	group.add(shot, bell);
	return { group, ms: 1250, act(t) {
		const press = Math.sin(part(t, 0.05, 0.25) * Math.PI);
		button.position.z = 0.08 - press * 0.02;
		(ring.material as MeshBasicMaterial).color.set(t > 0.1 ? "#7ef0cd" : "#2a7f6a");
		ring.scale.setScalar(1 + press * 0.12);
		const out = spring(part(t, 0.25, 0.6));
		bell.position.x = -out * 0.42;
		shot.position.set(out * 0.5, 0.02, -0.1 + out * 0.04);
		shot.scale.setScalar(0.3 + 0.7 * out);
		shot.visible = t > 0.22;
	} };
}

function battery(): Prop {
	const group = new Group();
	const shell = new Mesh(slab(0.8, 1.2, 0.2, 0.15, 0.04), clay(WHITE));
	const well = new Mesh(slab(0.62, 0.92, 0.02, 0.09, 0.005), clay("#22252f", 0.7));
	well.position.set(0, -0.06, 0.1);
	const cap = new Mesh(slab(0.3, 0.1, 0.12, 0.03, 0.01), clay("#c9ccd4"));
	cap.position.y = 0.64;
	const fill = new Mesh(slab(0.56, 0.86, 0.03, 0.07, 0.008), new MeshPhysicalMaterial({ color: MINT, emissive: "#0f8f6e", emissiveIntensity: 0.5, roughness: 0.3 }));
	let pct = 88, was = 0;
	const label = face(0.6, 0.3, 0.01, (g) => text(g, `${Math.round(pct)}%`, 30, 21, 19, "#fff", 660, "center"));
	label.position.set(0, -0.06, 0.135);
	group.add(shell, well, cap, fill, label);
	return { group, ms: 1050, act(t) {
		const l = 0.62 + 0.38 * ease(part(t, 0.1, 0.75));
		pct = l * 100;
		if (Math.round(pct) !== was) (was = Math.round(pct), label.redraw());
		fill.scale.y = l;
		fill.position.set(0, -0.06 - 0.43 * (1 - l), 0.114);
		(fill.material as MeshPhysicalMaterial).emissiveIntensity = 0.4 + 0.8 * Math.sin(part(t, 0.7, 1) * Math.PI);
	} };
}

function pump(): Prop {
	const group = new Group();
	const body = new Mesh(slab(1.36, 0.92, 0.4, 0.09, 0.03), clay(WHITE));
	const well = new Mesh(new CylinderGeometry(0.36, 0.36, 0.02, 56), clay("#23262f", 0.7));
	well.rotation.x = Math.PI / 2;
	well.position.set(-0.24, 0, 0.2);
	const fan = new Group();
	for (let i = 0; i < 5; i++) {
		const blade = new Mesh(slab(0.3, 0.12, 0.012, 0.055, 0.004), clay("#8a8f9d", 0.4));
		blade.position.x = 0.17;
		blade.rotation.x = 0.5;
		const arm = new Group();
		arm.rotation.z = (i / 5) * Math.PI * 2;
		arm.add(blade);
		fan.add(arm);
	}
	fan.position.set(-0.24, 0, 0.225);
	const guard = [0.36, 0.25, 0.14].map((r) => { const m = new Mesh(new TorusGeometry(r, 0.009, 8, 56), clay("#5a5f6d")); m.position.set(-0.24, 0, 0.25); return m; });
	const label = face(0.4, 0.34, 0.03, (g) => { g.fillStyle = "#1b1d26"; g.beginPath(); g.roundRect(0, 0, 40, 34, 5); g.fill(); text(g, "35°", 20, 23, 17, "#7ef0cd", 600, "center"); });
	label.position.set(0.42, 0.18, 0.203);
	group.add(body, well, fan, ...guard, label);
	return { group, ms: 900, act(_t, s) { fan.rotation.z = -s * 9; } };
}

/** By the names the sections of the page have for them. */
export const props = (): Record<string, Prop> => ({ "ev-mail": mail(), "ev-slack": slack(), "ev-github": pull(), "ev-stream": build(), "ev-fridge": price(), "ev-onvif": door(), "ev-modbus": battery(), "ev-yours": pump() });

/** A sheet of paper that hangs in the air, with a picture on it: what was designed on the screen. */
export function sheet(url: string, w: number, h: number, r = 0.02): { group: Group; turn(next: string): void } {
	const group = new Group();
	const load = (u: string) => { const t = new TextureLoader().load(u); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; };
	const geo = new PlaneGeometry(w - 0.004, h - 0.004);
	const front = new Mesh(geo, new MeshBasicMaterial({ map: load(url), toneMapped: false }));
	const paper = new Mesh(slab(w, h, 0.02, r, 0.004), clay("#ffffff", 0.6));
	front.position.z = 0.0105;
	group.add(paper, front);
	return { group, turn(next) { (front.material as MeshBasicMaterial).map = load(next); } };
}

/** One of the swarm: a small card with the language it works on, which turns green when it is done. */
export function bee(code: string): { group: Group; done(on: boolean): void } {
	const group = new Group();
	const mat = clay("#262935", 0.5);
	const body = new Mesh(slab(0.62, 0.42, 0.07, 0.1, 0.02), mat);
	let on = false;
	const label = face(0.58, 0.38, 0.08, (g) => {
		text(g, code, 23, 25.5, 17, on ? "#06281f" : "#e8e9ee", 640, "center");
		g.strokeStyle = on ? "#06281f" : "#6b7183"; g.lineWidth = 2.4; g.lineCap = g.lineJoin = "round"; g.beginPath();
		if (on) { g.moveTo(39, 19.5); g.lineTo(42.5, 23); g.lineTo(48.5, 15.5); } else g.arc(44, 19, 4, 0, 5);
		g.stroke();
	});
	label.position.z = 0.0365;
	group.add(body, label);
	return { group, done(v) { if (on === v) return; on = v; mat.color.set(v ? "#7ef0cd" : "#262935"); label.redraw(); } };
}
