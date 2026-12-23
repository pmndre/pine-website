// The devices of the renders, made here from rounded boxes: a laptop and a phone. One unit is ten centimetres.
// export.mjs writes them into models Blender can read, and scene.py puts them on the table.

import {
	BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, 
	Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** The outline of a rectangle with round corners, its middle at the origin. */
export function outline<T extends Path>(path: T, w: number, h: number, r: number): T {
	const x = w / 2, y = h / 2;
	path.moveTo(-x + r, -y);
	path.lineTo(x - r, -y);
	path.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
	path.lineTo(x, y - r);
	path.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
	path.lineTo(-x + r, y);
	path.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
	path.lineTo(-x, -y + r);
	path.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
	return path;
}

/** A slab: w x h with round corners, d thick, its edges broken by a bevel. It lies in x and y, and its middle is at the origin. */
export function slab(w: number, h: number, d: number, r: number, bevel = 0.02, holes: Path[] = [], curve = 10): BufferGeometry {
	const b = Math.min(bevel, d / 2 - 0.0005);
	const shape = outline(new Shape(), w - 2 * b, h - 2 * b, Math.max(0.001, r - b));
	shape.holes.push(...holes);
	const g = new ExtrudeGeometry(shape, { depth: d - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: curve });
	g.translate(0, 0, -(d - 2 * b) / 2);
	return toCreasedNormals(g, 0.7);
}

const metal = (color: string, roughness = 0.38) => new MeshStandardMaterial({ color, metalness: 0.92, roughness });
const plain = (color: string, roughness = 0.6) => new MeshStandardMaterial({ color, metalness: 0, roughness });

const BLACK = new MeshPhysicalMaterial({ color: "#050608", roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.12 });
const KEY = plain("#0d0e12", 0.62);
const RUBBER = plain("#0a0b0e", 0.9);

/** Blender gives the screens a picture of their own (scene.py), found by this name. */
export const HOLE = Object.assign(new MeshStandardMaterial({ color: 0x000000 }), { name: "Screen" });

export type Screen = { mesh: Mesh; w: number; h: number };

function screen(w: number, h: number, r: number): Screen {
	const mesh = new Mesh(new ShapeGeometry(outline(new Shape(), w, h, r), 10), HOLE);
	mesh.name = "screen";
	mesh.renderOrder = -1;
	return { mesh, w, h };
}

/** The letters on the keys: one drawing for the whole board. */
function legends(rows: Array<Array<{ x: number; w: number; t: string }>>, w: number, h: number, pitch: number): CanvasTexture {
	const c = document.createElement("canvas");
	const k = 640;
	c.width = w * k;
	c.height = h * k;
	const g = c.getContext("2d")!;
	g.fillStyle = "#d7d9e2";
	g.textAlign = "center";
	g.textBaseline = "middle";
	rows.forEach((row, i) => {
		for (const key of row) {
			g.font = `500 ${key.t.length > 1 ? 26 : 46}px Archivo, Helvetica, Arial, sans-serif`;
			g.fillText(key.t, (key.x + w / 2) * k, (i + 0.5) * pitch * k);
		}
	});
	const t = new CanvasTexture(c);
	t.colorSpace = SRGBColorSpace;
	t.anisotropy = 8;
	return t;
}

const ROWS = [
	[["esc", 1.5], ..."F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12".split(" ").map((t) => [t, 1]), ["", 1]],
	[..."` 1 2 3 4 5 6 7 8 9 0 - =".split(" ").map((t) => [t, 1]), ["delete", 1.5]],
	[["tab", 1.5], ..."Q W E R T Y U I O P [ ] \\".split(" ").map((t) => [t, 1])],
	[["caps", 1.75], ..."A S D F G H J K L ; '".split(" ").map((t) => [t, 1]), ["return", 1.75]],
	[["shift", 2.25], ..."Z X C V B N M , . /".split(" ").map((t) => [t, 1]), ["shift", 2.25]],
	[["fn", 1], ["ctrl", 1], ["opt", 1], ["cmd", 1.25], ["", 5], ["cmd", 1.25], ["opt", 1], ["", 1], ["", 1], ["", 1]],
] as Array<Array<[string, number]>>;

export type Laptop = { group: Group; screen: Screen; lid: Group; open(angle: number): void };

/** A laptop, 36 by 25 centimetres. Its lid turns about the back edge: 0 is shut, 1.92 a little more than upright. */
export function laptop(color = "#3a3c44"): Laptop {
	const W = 3.56, D = 2.48, H = 0.115;
	const group = new Group();
	const shell = metal(color);

	// The lower half: a shell with a well for the keys.
	const wellW = 2.86, wellD = 1.16, wellZ = -0.42;
	const base = new Mesh(slab(W, D, H, 0.13, 0.03), shell);
	base.rotation.x = -Math.PI / 2;
	base.position.y = H / 2 + 0.02;
	group.add(base);
	const top = H + 0.02;
	const well = new Mesh(slab(wellW, wellD, 0.012, 0.05, 0.004), RUBBER);
	well.rotation.x = -Math.PI / 2;
	well.position.set(0, top - 0.004, wellZ);
	group.add(well);

	const pitch = (wellD - 0.03) / ROWS.length;
	const unit = (wellW - 0.03) / 14.5;
	const placed = ROWS.map((row) => {
		let x = -(wellW - 0.03) / 2;
		const total = row.reduce((s, [, w]) => s + w, 0), k = 14.5 / total;
		return row.map(([t, w]) => { const wide = w * k * unit, key = { t, w: wide, x: x + wide / 2 }; x += wide; return key; });
	});
	// Keys of one width share a shape.
	const byWidth = new Map<string, Array<{ x: number; z: number }>>();
	placed.forEach((row, i) => { for (const key of row) { const k = key.w.toFixed(4); byWidth.set(k, [...(byWidth.get(k) ?? []), { x: key.x, z: wellZ - wellD / 2 + 0.015 + (i + 0.5) * pitch }]); } });
	for (const [w, keys] of byWidth) {
		const g = slab(Number(w) - 0.026, pitch - 0.026, 0.022, 0.024, 0.006, [], 4);
		g.rotateX(-Math.PI / 2);
		for (const k of keys) { const mesh = new Mesh(g, KEY); mesh.position.set(k.x, top + 0.008, k.z); group.add(mesh); }
	}
	const letters = new Mesh(new PlaneGeometry(wellW - 0.03, wellD - 0.03), new MeshBasicMaterial({ map: legends(placed, wellW - 0.03, wellD - 0.03, pitch), transparent: true, opacity: 0.8, depthWrite: false }));
	letters.rotation.x = -Math.PI / 2;
	letters.position.set(0, top + 0.0205, wellZ);
	group.add(letters);

	// The trackpad: the same metal, and a thin gap around it.
	const gap = new Mesh(new ShapeGeometry(outline(new Shape(), 1.6, 0.98, 0.06), 8), plain("#15161a", 0.9));
	gap.rotation.x = -Math.PI / 2;
	gap.position.set(0, top + 0.0012, 0.72);
	const pad = new Mesh(new ShapeGeometry(outline(new Shape(), 1.588, 0.968, 0.055), 8), metal(color, 0.3));
	pad.rotation.x = -Math.PI / 2;
	pad.position.set(0, top + 0.0024, 0.72);
	group.add(gap, pad);
	// The dent the lid is lifted at.
	const dent = new Mesh(slab(0.5, 0.03, 0.03, 0.014, 0.006), plain("#121317", 0.8));
	dent.position.set(0, top - 0.012, D / 2 - 0.006);
	group.add(dent);
	for (const x of [-1.45, 1.45]) for (const z of [-0.95, 0.95]) {
		const foot = new Mesh(new CylinderGeometry(0.1, 0.1, 0.02, 24), RUBBER);
		foot.position.set(x, 0.01, z);
		group.add(foot);
	}

	// The lid. In its own space it lies in x and y, its lower edge on the hinge, and the screen looks along +z.
	const lid = new Group();
	lid.position.set(0, top + 0.012, -D / 2 + 0.05);
	const LH = 2.4;
	const back = new Mesh(slab(W, LH, 0.05, 0.13, 0.018), shell);
	back.position.set(0, LH / 2, -0.027);
	const face = new Mesh(slab(W - 0.02, LH - 0.02, 0.008, 0.12, 0.002, []), BLACK);
	// The screen is 16 by 10, with the camera over it.
	const sw = 3.4, sh = 2.125;
	const s = screen(sw, sh, 0.05);
	face.position.set(0, LH / 2, 0);
	s.mesh.position.set(0, LH - 0.09 - sh / 2, 0.0052);
	const lens = new Mesh(new CylinderGeometry(0.012, 0.012, 0.002, 20), new MeshStandardMaterial({ color: "#1c2a3e", roughness: 0.1 }));
	lens.rotation.x = Math.PI / 2;
	lens.position.set(0, LH - 0.045, 0.0068);
	lid.add(back, face, s.mesh, lens);
	const hinge = new Mesh(new CylinderGeometry(0.03, 0.03, 2.9, 20), RUBBER);
	hinge.rotation.z = Math.PI / 2;
	hinge.position.copy(lid.position).setY(top - 0.004);
	group.add(lid, hinge);
	const open = (a: number) => { lid.rotation.x = Math.PI / 2 - a; s.mesh.visible = a > 0.06; };
	open(1.92);
	return { group, screen: s, lid, open };
}

export type Device = { group: Group; screen: Screen };

/** A phone. It stands on its lower edge, and its middle is at the origin. */
export function phone(color = "#4a4c55"): Device {
	const W = 0.72, H = 1.5, T = 0.08;
	const group = new Group();
	const frame = new Mesh(slab(W, H, T, 0.13, 0.016, [], 18), metal(color, 0.3));
	const face = new Mesh(slab(W - 0.016, H - 0.016, 0.006, 0.122, 0.002, [], 18), BLACK);
	face.position.z = T / 2;
	const s = screen(0.672, 1.4555, 0.1);
	s.mesh.position.z = T / 2 + 0.0042;
	const eye_ = new Mesh(new CylinderGeometry(0.02, 0.02, 0.002, 28), new MeshBasicMaterial({ color: "#000" }));
	eye_.rotation.x = Math.PI / 2;
	eye_.position.set(0, H / 2 - 0.072, T / 2 + 0.0052);
	group.add(frame, face, s.mesh, eye_);
	for (const [x, y, h] of [[-1, 0.36, 0.1], [-1, 0.2, 0.17], [-1, 0, 0.17], [1, 0.16, 0.26]]) {
		const button = new Mesh(new BoxGeometry(0.012, h, 0.03), frame.material);
		button.position.set((x * W) / 2 + x * 0.003, y, 0);
		group.add(button);
	}
	const bump = new Mesh(slab(0.32, 0.34, 0.03, 0.09, 0.01), frame.material);
	bump.position.set(-0.15, 0.52, -T / 2 - 0.01);
	group.add(bump);
	for (const [x, y] of [[-0.22, 0.6], [-0.22, 0.44], [-0.08, 0.52]]) {
		const eye = new Mesh(new CylinderGeometry(0.06, 0.06, 0.03, 28), BLACK);
		eye.rotation.x = Math.PI / 2;
		eye.position.set(x, y, -T / 2 - 0.03);
		group.add(eye);
	}
	return { group, screen: s };
}
