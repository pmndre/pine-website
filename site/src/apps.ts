// The two windows beside Pine that Pine works in: the owner's browser, on the shop's page, and a 3D app. They are
// drawn here, with as many steps as the recording has calls (scripts/capture.mjs, s.browser and s.model): the
// recording stops at each call until its step is done.

import {
	BufferAttribute, CanvasTexture, CatmullRomCurve3, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
	RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from "three";

export type Tween = (ms: number, step: (t: number) => void) => Promise<void>;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const html = (s: string) => { const d = document.createElement("div"); d.innerHTML = s.trim(); return d.firstElementChild as HTMLElement; };

/** Pine's own pointer in a window: mint, and with its name. */
class Agent {
	el = html('<i class="agent"><svg viewBox="0 0 24 24"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.6 3-1.3-2.8-6.5H18L5 2.5Z"/></svg><b></b><span>Pine</span></i>');
	x = 0;
	y = 0;
	constructor(readonly win: HTMLElement, readonly tween: Tween) { win.append(this.el); }
	put(x: number, y: number) { this.x = x; this.y = y; this.el.style.transform = `translate(${x}px, ${y}px)`; }
	show(on: boolean) { this.el.classList.toggle("on", on); }
	async to(target: HTMLElement | [number, number], ms = 520) {
		let x: number, y: number;
		if (Array.isArray(target)) [x, y] = target;
		else {
			// (offsets, not boxes: the window lies in a picture that is turned and scaled.)
			x = target.offsetWidth * 0.5; y = target.offsetHeight * 0.55;
			for (let e: HTMLElement | null = target; e && e !== this.win; e = e.offsetParent as HTMLElement | null) { x += e.offsetLeft; y += e.offsetTop; }
		}
		const fx = this.x, fy = this.y, lift = Math.min(60, Math.hypot(x - fx, y - fy) * 0.18);
		await this.tween(ms, (t) => { const e = ease(t); this.put(fx + (x - fx) * e, fy + (y - fy) * e - Math.sin(Math.PI * e) * lift); });
	}
	press() { this.el.classList.remove("click"); void this.el.offsetWidth; this.el.classList.add("click"); }
}

const LIGHTS = '<u class="lights"></u>';

export class Browser {
	readonly el = html(`<div class="side-win web">
		<div class="web-tabs">${LIGHTS}<span class="tab">Inbox</span><em>pine</em><span class="tab on">shop</span></div>
		<div class="web-bar"><i></i><i></i><i></i><p><span data-url></span></p></div>
		<div class="web-page"><div class="shop">
			<header><b>shop</b><span>Cart (<i data-count>0</i>)</span></header>
			<div class="item"><img src="/media/mug.webp" alt=""><div><h4>Stoneware mug</h4><p>Thrown by hand, glazed inside, bare clay at the foot. Holds 300 ml.</p><strong>€24.00</strong><button type="button" data-add tabindex="-1">Add to cart</button></div></div>
			<aside><h5>Your cart</h5><div class="row"><img src="/media/mug.webp" alt=""><span>Stoneware mug</span><b>€24.00</b></div><label>Coupon<span data-code></span></label><div class="total"><span>Total</span><b data-total>€24.00</b></div><button type="button" data-pay tabindex="-1">Pay now</button>
				<div class="paid"><svg viewBox="0 0 48 48"><path d="M13 25l8 8 15-17"/></svg><b>Thank you!</b><span>Order 1043 is on its way.</span></div></aside>
		</div></div>
	</div>`);
	private agent: Agent;
	private $ = (s: string) => this.el.querySelector<HTMLElement>(s)!;
	constructor(private tween: Tween) { this.agent = new Agent(this.el, tween); this.reset(); }
	reset() {
		this.el.className = "side-win web";
		this.agent.show(false);
		this.agent.put(520, 560);
		this.$("[data-url]").textContent = "";
		this.$("[data-count]").textContent = "0";
		this.$("[data-code]").textContent = "";
		this.$("[data-total]").textContent = "€24.00";
	}
	async step(n: number) {
		if (n === 0) {
			this.el.classList.add("on");
			await this.tween(320, () => {});
			this.el.classList.add("held");
			const url = "shop.example";
			await this.tween(420, (t) => { this.$("[data-url]").textContent = url.slice(0, Math.ceil(t * url.length)); });
			this.el.classList.add("loaded");
			await this.tween(420, () => {});
			this.agent.show(true);
		} else if (n === 1) {
			await this.agent.to(this.$("[data-add]"));
			this.agent.press();
			this.$("[data-count]").textContent = "1";
			this.el.classList.add("cart");
			await this.tween(520, () => {});
		} else if (n === 2) {
			await this.agent.to(this.$("[data-code]"));
			this.agent.press();
			const code = "SPRING10";
			await this.tween(560, (t) => { this.$("[data-code]").textContent = code.slice(0, Math.ceil(t * code.length)); });
			this.el.classList.add("cheaper");
			await this.tween(480, (t) => { this.$("[data-total]").textContent = `€${(24 - 2.4 * ease(t)).toFixed(2)}`; });
			await this.tween(260, () => {});
		} else {
			await this.agent.to(this.$("[data-pay]"));
			this.agent.press();
			await this.tween(240, () => {});
			this.el.classList.add("done");
			this.agent.show(false);
			await this.tween(520, () => {});
		}
	}
}

// ---- the mug -------------------------------------------------------------------------------------------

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

/** The glaze: warm white with iron in it, and at the foot the clay it is made of. */
function glaze(): CanvasTexture {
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
	g.fillRect(0, 1024 * (1 - 0.135), 1024, 1024);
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
	private skin = new MeshPhysicalMaterial({ map: glaze(), roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 });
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
		const curve = new CatmullRomCurve3([[0.38, 0.62, 0], [0.56, 0.665, 0], [0.7, 0.55, 0], [0.7, 0.38, 0], [0.58, 0.24, 0], [0.43, 0.22, 0]].map(([x, y, z]) => new Vector3(x, y, z)));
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
		}
	}
	grip(t: number) { this.handle.visible = t > 0; this.handle.geometry.setDrawRange(0, Math.floor((this.handle.geometry.index!.count * t) / 6) * 6); }
	finish(on: boolean) { this.body.material = this.handle.material = on ? this.skin : this.grey; }
	outline(on: boolean) { this.wire.visible = on; }
}

export class Modeller {
	readonly mug = new Mug();
	readonly el = html(`<div class="side-win model">
		<div class="model-bar">${LIGHTS}<b>mug.blend</b><span>Layout</span><span>Modeling</span><span>Shading</span></div>
		<div class="model-menu"><span>Object Mode</span><span data-menu>Add</span><span>Object</span><ul data-list><li>Plane</li><li>Cube</li><li data-cyl>Cylinder</li><li data-torus>Handle</li></ul></div>
		<div class="model-view"><svg viewBox="0 0 400 300" preserveAspectRatio="none">${Array.from({ length: 17 }, (_, i) => `<path d="M${200 + (i - 8) * 14} 118L${200 + (i - 8) * 92} 300"/>`).join("")}${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${118 + (i * i * 182) / 64}H400"/>`).join("")}<path class="x" d="M0 178H400"/><path class="y" d="M200 118V300"/></svg><p>User Perspective<br>(1) Collection | <span data-name>Mug</span></p></div>
		<div class="model-side"><h6>Material</h6><div class="ball" data-ball></div><ul><li><span>Base Color</span><i></i></li><li><span>Roughness</span><em style="--v:.42"></em></li><li><span>Coat</span><em style="--v:.5"></em></li><li><span>Speckle</span><em style="--v:.7"></em></li></ul></div>
	</div>`);
	private agent: Agent;
	private $ = (s: string) => this.el.querySelector<HTMLElement>(s)!;
	constructor(private tween: Tween) { this.agent = new Agent(this.el, tween); this.reset(); }
	reset() {
		this.el.className = "side-win model";
		this.agent.show(false);
		this.agent.put(360, 560);
		this.mug.reset();
	}
	private async menu(item: string) {
		await this.agent.to(this.$("[data-menu]"), 420);
		this.agent.press();
		this.el.classList.add("menu");
		await this.tween(140, () => {});
		await this.agent.to(this.$(item), 320);
		this.agent.press();
		await this.tween(140, () => {});
		this.el.classList.remove("menu");
	}
	async step(n: number) {
		const { mug, agent } = this;
		if (n === 0) {
			this.el.classList.add("on");
			await this.tween(460, () => {});
			agent.show(true);
		} else if (n === 1) {
			await this.menu("[data-cyl]");
			mug.group.visible = true;
			await this.tween(280, () => {});
		} else if (n === 2) {
			await agent.to([330, 380], 380);
			agent.press();
			const x = agent.x, y = agent.y;
			await this.tween(1100, (t) => { const e = ease(t); mug.shape(e); agent.put(x + Math.sin(e * 5) * 34, y - e * 120); });
		} else if (n === 3) {
			await this.menu("[data-torus]");
			await this.tween(620, (t) => mug.grip(ease(t)));
		} else {
			await agent.to(this.$("[data-ball]"), 460);
			agent.press();
			this.el.classList.add("glazed");
			mug.finish(true);
			mug.outline(false);
			await this.tween(420, () => {});
			agent.show(false);
		}
	}
}
