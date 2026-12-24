// The mug of the shop: Pine models it in the 3D app on the page, and it stands beside the laptop in the renders.

import {
	BufferAttribute, CanvasTexture, CatmullRomCurve3, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
	RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from "three";

/** Its outline, from the middle of the foot up the outside, over the rim and down the inside: as a cylinder, and as the mug. */
const N = 40;
function profile(mug: boolean): Vector2[] {
	const out: Vector2[] = [];
	const wall = (h: number) => (mug ? 0.36 + 0.115 * Math.sin(Math.PI * Math.min(1, Math.max(0, 0.08 + h * 0.86)) ** 0.72) * (1 - h * 0.42) - 0.028 * (1 - Math.min(1, h * 9)) : 0.4);
	const inner = mug ? 0.035 : 0.4;
	for (let i = 0; i < N; i++) {
		const t = i / (N - 1);
		if (t < 0.1) out.push(new Vector2((t / 0.1) * wall(0) * 0.96, 0));
		else if (t < 0.52) { const h = (t - 0.1) / 0.42; out.push(new Vector2(wall(h), 0.012 + h * 0.79)); }
		else if (t < 0.58) { const a = ((t - 0.52) / 0.06) * Math.PI; out.push(new Vector2(wall(1) - (inner / 2) * (1 - Math.cos(a)), 0.802 + Math.sin(a) * (mug ? 0.016 : 0))); }
		else if (t < 0.92) { const h = 1 - (t - 0.58) / 0.34; out.push(new Vector2(Math.max(0, mug ? wall(h) - inner : wall(1) * h), mug ? 0.05 + h * 0.75 : 0.802)); }
		else out.push(new Vector2((1 - (t - 0.92) / 0.08) * (mug ? wall(0) - inner : 0), mug ? 0.05 : 0.802));
	}
	return out;
}

/** The glaze: warm white with iron in it, and at the foot the clay it is made of (the handle has no foot). */
function glaze(foot: boolean): CanvasTexture {
	const c = document.createElement("canvas");
	c.width = 1024;
	c.height = 1024;
	const g = c.getContext("2d")!;
	g.fillStyle = "#dcd8cd";
	g.fillRect(0, 0, 1024, 1024);
	let seed = 11;
	const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
	for (let i = 0; i < 2200; i++) {
		const r = rnd() ** 5 * 3.4 + 0.5;
		g.fillStyle = `rgb(${70 + rnd() * 60} ${52 + rnd() * 40} ${34 + rnd() * 26} / ${0.18 + rnd() * 0.6})`;
		g.beginPath();
		g.ellipse(rnd() * 1024, rnd() * 1024, r * 0.62, r, 0, 0, 7);
		g.fill();
	}
	// (v runs along the outline: its first part is the foot.)
	g.fillStyle = "#9c6a47";
	if (foot) g.fillRect(0, 1024 * (1 - 0.135), 1024, 1024);
	const t = new CanvasTexture(c);
	t.colorSpace = SRGBColorSpace;
	t.wrapS = RepeatWrapping;
	t.anisotropy = 8;
	return t;
}

export class Mug {
	readonly group = new Group();
	private body: Mesh<LatheGeometry>;
	private wire: Mesh<LatheGeometry>;
	private handle: Mesh<TubeGeometry>;
	private grey = new MeshPhysicalMaterial({ color: "#a4a8b2", roughness: 0.75 });
	private skin = new MeshPhysicalMaterial({ map: glaze(true), roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 });
	private plain = new MeshPhysicalMaterial({ map: glaze(false), roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 });
	private lines = new MeshBasicMaterial({ color: "#ff9d3c", wireframe: true, transparent: true, opacity: 0.7 });
	private shapes: Array<{ g: LatheGeometry; a: Float32Array; b: Float32Array }>;
	constructor() {
		const make = (seg: number) => {
			const g = new LatheGeometry(profile(false), seg), b = new LatheGeometry(profile(true), seg);
			return { g, a: g.attributes.position.array.slice() as Float32Array, b: b.attributes.position.array as Float32Array };
		};
		this.shapes = [make(64), make(20)];
		this.body = new Mesh(this.shapes[0].g, this.grey);
		this.wire = new Mesh(this.shapes[1].g, this.lines);
		this.wire.scale.setScalar(1.004);
		const curve = new CatmullRomCurve3([[0.38, 0.62, 0], [0.56, 0.665, 0], [0.7, 0.55, 0], [0.7, 0.38, 0], [0.56, 0.255, 0], [0.4, 0.24, 0]].map(([x, y, z]) => new Vector3(x, y, z)));
		this.handle = new Mesh(new TubeGeometry(curve, 48, 0.042, 14), this.grey);
		this.handle.scale.z = 1.25;
		const inside = new Group();
		inside.add(this.body, this.wire, this.handle);
		inside.position.y = -0.4;
		this.group.add(inside);
		this.reset();
	}
	reset() { this.shape(0); this.grip(0); this.finish(false); this.outline(true); this.group.visible = false; }
	/** 0 is the cylinder, 1 the mug. */
	shape(t: number) {
		for (const { g, a, b } of this.shapes) {
			const p = g.attributes.position as BufferAttribute;
			for (let i = 0; i < a.length; i++) p.array[i] = a[i] + (b[i] - a[i]) * t;
			p.needsUpdate = true;
			g.computeVertexNormals();
			// (The outline goes round and meets itself: there it has one normal, or the light shows a seam.)
			const n = g.attributes.normal as BufferAttribute, last = n.count - N, v = new Vector3(), w = new Vector3();
			for (let i = 0; i < N; i++) { v.fromBufferAttribute(n, i).add(w.fromBufferAttribute(n, last + i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); n.setXYZ(last + i, v.x, v.y, v.z); }
		}
	}
	grip(t: number) { this.handle.visible = t > 0; this.handle.geometry.setDrawRange(0, Math.floor((this.handle.geometry.index!.count * t) / 6) * 6); }
	finish(on: boolean) { this.body.material = on ? this.skin : this.grey; this.handle.material = on ? this.plain : this.grey; }
	outline(on: boolean) { this.wire.visible = on; }
}
