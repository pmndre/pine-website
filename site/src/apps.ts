// The two windows beside Pine that Pine works in: the owner's browser, on the shop's page, and a 3D app. They are
// drawn here, with as many steps as the recording has calls (scripts/capture.mjs, s.browser and s.model): the
// recording stops at each call until its step is done.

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
			// (offsets, not boxes: the window lies in a photo, turned and scaled.)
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
		<div class="web-tabs">${LIGHTS}<span class="tab mine">Inbox</span><em>pine</em><span class="tab new">shop</span></div>
		<div class="web-bar"><i></i><i></i><i></i><p><span data-url></span></p></div>
		<div class="web-page"><ul class="inbox"><li><b>Lena Brandt</b><span>Thank you for the new mug!</span></li><li><b>Clay &amp; Co.</b><span>Your order has shipped</span></li><li><b>Maya</b><span>Photos from Saturday</span></li><li><b>Town market</b><span>Your stall in January</span></li><li><b>Ana</b><span>Lunch on Friday?</span></li><li><b>The bank</b><span>Your statement is ready</span></li></ul><div class="shop">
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
		this.$("[data-url]").textContent = "mail.example";
		this.$("[data-count]").textContent = "0";
		this.$("[data-code]").textContent = "";
		this.$("[data-total]").textContent = "€24.00";
	}
	/** The owner's browser stands open, with what the owner has in it. */
	open() { this.el.classList.add("on"); }
	async step(n: number) {
		if (n === 0) {
			this.el.classList.add("on");
			await this.tween(320, () => {});
			this.el.classList.add("held");
			await this.tween(420, () => {});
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

// ---- the 3D app --------------------------------------------------------------------------------------

export class Modeller {
	readonly el = html(`<div class="side-win model">
		<div class="model-bar">${LIGHTS}<b>mug.blend</b><span>Layout</span><span>Modeling</span><span>Shading</span></div>
		<div class="model-menu"><span>Object Mode</span><span data-menu>Add</span><span>Object</span><ul data-list><li>Plane</li><li>Cube</li><li data-cyl>Cylinder</li><li data-torus>Handle</li></ul></div>
		<div class="model-view"><video muted playsinline preload="auto" tabindex="-1"></video><p>User Perspective<br>(1) Collection | <span data-name>Mug</span></p></div>
		<div class="model-side"><h6>Material</h6><div class="ball" data-ball></div><ul><li><span>Base Color</span><i></i></li><li><span>Roughness</span><em style="--v:.42"></em></li><li><span>Coat</span><em style="--v:.5"></em></li><li><span>Speckle</span><em style="--v:.7"></em></li></ul></div>
	</div>`);
	private agent: Agent;
	private $ = (s: string) => this.el.querySelector<HTMLElement>(s)!;
	private at = 0;
	private loaded = false;
	constructor(private tween: Tween) {
		this.agent = new Agent(this.el, tween);
		this.view.addEventListener("loadeddata", () => this.go(this.at));
		this.reset();
	}
	/** (The clip is fetched whole: a host may not serve parts of a file, and then a video cannot jump.) */
	async load() {
		if (this.loaded) return;
		this.loaded = true;
		try { this.view.src = URL.createObjectURL(await (await fetch("/media/mug-model.mp4")).blob()); } catch { this.loaded = false; }
	}
	private go(t: number) { this.at = t; if (this.view.readyState) this.view.currentTime = t; }
	reset() {
		this.el.className = "side-win model";
		this.agent.show(false);
		this.agent.put(360, 560);
		this.go(0);
	}
	/** The work done, for a page that stands still. */
	finished() { this.el.classList.add("on", "glazed"); this.go(4.8); }
	private get view() { return this.el.querySelector("video")!; }
	/** The clip (scripts/renders/export.ts) from one second to another, as fast as the hand is. It begins with 0.2 s of the empty view. */
	private async clip(from: number, to: number, along?: (t: number) => void) {
		await this.tween((to - from) * 1000, (t) => { this.go(0.2 + from + (to - from) * t); along?.(t); });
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
		const { agent } = this;
		if (n === 0) {
			this.el.classList.add("on");
			await this.tween(460, () => {});
			agent.show(true);
		} else if (n === 1) {
			await this.menu("[data-cyl]");
			this.go(0.25);
			await this.tween(280, () => {});
		} else if (n === 2) {
			await agent.to([330, 380], 380);
			agent.press();
			const x = agent.x, y = agent.y;
			await this.clip(0.1, 1.2, (t) => { const e = ease(t); agent.put(x + Math.sin(e * 5) * 34, y - e * 120); });
		} else if (n === 3) {
			await this.menu("[data-torus]");
			await this.clip(1.3, 1.95);
		} else {
			await agent.to(this.$("[data-ball]"), 460);
			agent.press();
			this.el.classList.add("glazed");
			agent.show(false);
			await this.clip(2.04, 4.6);
		}
	}
}
