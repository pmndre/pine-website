// A window of the Pine app on one of the stage's screens. The app is Pine's own page (app/index.html, as pine
// builds it) in a frame, and plays a recording (app/reel.js, scripts/capture.mjs): a message is typed, the agent
// answers, a diff opens. The frame says where the hand is, which chapter plays and when a story is over; what
// follows from that on the stage is scenes.ts's business.

export const still = matchMedia("(prefers-reduced-motion: reduce)");

type Reel = { play(): void; pause(): void; seek(name: string): Promise<void>; slot(): Spot | undefined; dock(over?: boolean): Promise<void>; stepped(): void; follow(t: number): void };
export type Said = { reel: string; type: "ready" | "chapter" | "end" | "pointer" | "view" | "torn" | "fresh" | "step" | "clock" | "sent"; t?: number; carried?: string; name?: string; ms?: number; x?: number; y?: number; down?: boolean; off?: boolean };
export type Spot = { x: number; y: number };
export type Box = [x: number, y: number, w: number, h: number];

export class Player {
	readonly el: HTMLElement;
	/** Where the hand is, in the points of the screen the window is on. */
	hand: (Spot & { carried?: string }) | undefined;
	/** Where the conversation is, across. */
	talk: number;
	/** The chapter that plays, as the page names it ("story:chapter" for a story that is not the window's first). */
	at = "";
	ready = false;
	over = false;
	onchapter?: (name: string, ms: number) => void;
	onend?: () => void;
	onpress?: () => void;
	onsaid?: (said: Said) => void;
	private frame?: HTMLIFrameElement;
	private story: string;
	/** Something has to happen first, outside the window: until then the app stands still. */
	gated = false;
	/** Whether a story goes on where it says that a part of it begins in a new window. */
	goesOn = false;
	private playing = false;
	private turn = 0;

	constructor(readonly home: string, readonly box: Box, private more = "", readonly k = 1) {
		this.story = home;
		this.talk = box[0] + box[2] / 2;
		this.el = Object.assign(document.createElement("div"), { className: "app-win" });
		this.el.style.cssText = `left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px`;
		// (The app is laid out for a smaller window and drawn larger, so that it can be read from here.)
		this.el.style.setProperty("--k", String(k));
		addEventListener("message", (e) => {
			const said = e.data as Said;
			if (e.origin !== location.origin || !this.frame || e.source !== this.frame.contentWindow || said?.reel !== this.story) return;
			this.hear(said);
		});
	}

	get reel() { return (this.frame?.contentWindow as (Window & { reel?: Reel }) | null | undefined)?.reel; }
	get loaded() { return Boolean(this.frame); }
	private full(chapter: string) { return this.story === this.home ? chapter : `${this.story}:${chapter}`; }

	/** The app, loaded anew at a chapter. The window that was there stays until the new one has drawn itself. */
	load(chapter?: string) {
		const [name, of] = (chapter ?? "").split(":").reverse();
		this.story = of ?? this.home;
		this.at = chapter ?? "";
		this.ready = this.over = false;
		this.hand = undefined;
		this.turn++;
		const next = Object.assign(document.createElement("iframe"), { className: "app", title: "The Pine app", tabIndex: -1, inert: true, src: `/app/#story=${this.story}${name ? `&at=${name}` : ""}${this.more}` });
		next.setAttribute("aria-hidden", "true");
		this.frame = next;
		this.el.append(next);
	}
	/** Take the app away: a window far from what is looked at costs nothing. */
	drop() {
		this.turn++;
		this.frame = undefined;
		this.ready = false;
		this.hand = undefined;
		this.el.replaceChildren();
		this.el.classList.remove("live");
	}
	play() {
		this.playing = true;
		if (this.ready && !this.gated) this.reel?.play();
	}
	open() { this.gated = false; if (this.playing) this.play(); }
	pause() {
		this.playing = false;
		this.reel?.pause();
	}
	/** Another chapter in the app as it is, which is told that its pine started again. */
	seek(chapter: string) {
		if (!this.ready) return this.load(chapter);
		this.at = chapter;
		this.over = false;
		void this.reel?.seek(chapter);
		if (this.playing) this.play();
	}

	private hear(said: Said) {
		this.onsaid?.(said);
		if (said.type === "ready") {
			this.ready = true;
			this.el.classList.add("live");
			this.frame!.classList.add("on");
			const was = this.turn;
			for (const f of this.el.querySelectorAll("iframe")) if (f !== this.frame) setTimeout(() => f.remove(), 500);
			if (this.playing) this.play();
			if (was !== this.turn) return;
		} else if (said.type === "chapter" && said.name) {
			this.at = this.full(said.name);
			this.onchapter?.(this.at, said.ms ?? 0);
		} else if (said.type === "fresh" && said.name && this.goesOn && !still.matches) this.load(this.full(said.name));
		else if (said.type === "end" || said.type === "fresh") {
			this.over = true;
			this.onend?.();
		} else if (said.type === "view" && said.x !== undefined) this.talk = this.box[0] + said.x * this.k;
		else if (said.type === "pointer") {
			this.hand = said.off ? undefined : { x: this.box[0] + (said.x ?? 0) * this.k, y: this.box[1] + (said.y ?? 0) * this.k, carried: said.carried };
			if (said.down) this.onpress?.();
		}
	}
}
