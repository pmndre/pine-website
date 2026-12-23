// The stage: one picture that stays behind the page's text from the first section to the last. three.js draws the
// devices on a canvas with a clear ground; the running apps are ordinary elements *under* that canvas, laid with a
// matrix exactly where a device's screen is. The screen's own mesh draws nothing but a hole (devices.ts), so an app
// shows through it, stays sharp and live, and whatever stands in front of the screen covers it as it should.

import {
	ACESFilmicToneMapping, AmbientLight, BoxGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Group, HalfFloatType, Matrix4, Mesh,
	MeshBasicMaterial, MeshDepthMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene,
	ShaderMaterial, ShapeGeometry, Shape, Vector3, WebGLRenderer, WebGLRenderTarget, type Object3D,
} from "three";
import { HOLE, outline, type Screen } from "./devices";

export type Cam = {
	/** What the camera looks at, and from where: turned about it, and from above, in radians. */
	t: [number, number, number]; yaw: number; pitch: number;
	/** What has to fit into the picture: a width and a height, in the scene's units. */
	w: number; h: number;
	/** Where in the window that fits: its middle and its size, as shares of the window. */
	box: [number, number, number, number];
};

const FOV = 24;
const TAN = 2 * Math.tan((FOV * Math.PI) / 360);

/** Something flat in the scene that shows a part of the page: an element of px wide points. */
export type Pane = { mesh: Mesh; el: HTMLElement; px: number; py: number; w: number; h: number; on: boolean };

/** A light's reflection in metal is most of what metal looks like: white panels in a grey room, seen by the devices alone. */
function softboxes(): Scene {
	const s = new Scene();
	s.background = new Color("#8d9099");
	const panel = (w: number, h: number, x: number, y: number, z: number, power: number, tint = "#ffffff") => {
		const m = new Mesh(new BoxGeometry(w, h, 0.1), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) }));
		m.position.set(x, y, z);
		m.lookAt(0, 0, 0);
		s.add(m);
	};
	panel(9, 5, 0, 9, 1, 7);
	panel(3, 9, -10, 2, 3, 5);
	panel(2, 9, 10, 3, 1, 6);
	panel(12, 1, 0, 3, 10, 3);
	panel(14, 5, 0, -8, 0, 0.5);
	panel(4, 4, 6, 4, -9, 4, "#dffaf2");
	return s;
}

/** The soft shadow of everything on the ground: the scene's depth as seen from below, blurred. */
class Ground {
	readonly mesh: Mesh;
	private cam: OrthographicCamera;
	private a: WebGLRenderTarget;
	private b: WebGLRenderTarget;
	private depth: MeshDepthMaterial;
	private blur: ShaderMaterial;
	private quad: Mesh;
	private flat = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0, 1);
	constructor(private size: number, res = 512) {
		this.a = new WebGLRenderTarget(res, res, { type: HalfFloatType });
		this.b = new WebGLRenderTarget(res, res, { type: HalfFloatType });
		const s = size / 2;
		this.cam = new OrthographicCamera(-s, s, s, -s, 0, 2.6);
		this.cam.rotation.x = Math.PI / 2;
		this.depth = new MeshDepthMaterial({ side: DoubleSide });
		// What is near the ground is dark, and what is high above it leaves nothing.
		this.depth.onBeforeCompile = (sh) => {
			sh.fragmentShader = sh.fragmentShader.replace("gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );", "gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 1.6 ) );");
		};
		this.blur = new ShaderMaterial({
			uniforms: { map: { value: null }, by: { value: [0, 0] } },
			vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4( position.xy * 2.0, 0.0, 1.0 ); }",
			fragmentShader: `uniform sampler2D map; uniform vec2 by; varying vec2 v;
				void main() { float s = 0.0, n = 0.0; for ( float i = -12.0; i <= 12.0; i ++ ) { float w = exp( -i * i / 60.0 ); s += texture2D( map, v + by * i ).a * w; n += w; } gl_FragColor = vec4( 0.0, 0.0, 0.0, s / n ); }`,
			depthTest: false,
			depthWrite: false,
		});
		this.quad = new Mesh(new PlaneGeometry(1, 1), this.blur);
		this.quad.frustumCulled = false;
		this.mesh = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: this.a.texture, transparent: true, opacity: 0.42, depthWrite: false, color: "#0a0c14" }));
		this.mesh.rotation.x = -Math.PI / 2;
		// (Seen from below, the picture is the ground's upside down.)
		this.mesh.scale.y = -1;
		(this.mesh.material as MeshBasicMaterial).side = DoubleSide;
		this.mesh.renderOrder = -2;
	}
	render(gl: WebGLRenderer, scene: Scene, skip: Object3D[]) {
		const was = skip.map((o) => o.visible);
		for (const o of skip) o.visible = false;
		this.mesh.visible = false;
		const bg = scene.background;
		scene.background = null;
		scene.overrideMaterial = this.depth;
		gl.setRenderTarget(this.a);
		gl.setClearColor(0x000000, 0);
		gl.clear();
		gl.render(scene, this.cam);
		scene.overrideMaterial = null;
		for (const spread of [0.0052, 0.0021]) {
			for (const [from, to, x, y] of [[this.a, this.b, spread, 0], [this.b, this.a, 0, spread]] as const) {
				this.blur.uniforms.map.value = from.texture;
				this.blur.uniforms.by.value = [x, y];
				gl.setRenderTarget(to);
				gl.render(this.quad, this.flat);
			}
		}
		gl.setRenderTarget(null);
		scene.background = bg;
		this.mesh.visible = true;
		skip.forEach((o, i) => (o.visible = was[i]));
	}
}

/** The shadow of a window that floats: a dark rectangle with soft edges. */
function haze(): CanvasTexture {
	const c = document.createElement("canvas");
	c.width = c.height = 256;
	const g = c.getContext("2d")!;
	g.filter = "blur(18px)";
	g.fillStyle = "#04050a";
	g.fillRect(46, 46, 164, 164);
	return new CanvasTexture(c);
}

export class Stage {
	readonly scene = new Scene();
	readonly camera = new PerspectiveCamera(FOV, 1, 0.5, 80);
	readonly world = new Group();
	readonly panes: Pane[] = [];
	private gl?: WebGLRenderer;
	private ground = new Ground(16);
	private hazeMap = haze();
	private skip: Object3D[] = [];
	private base = new Matrix4();
	private lens = new Matrix4();
	private m = new Matrix4();
	private v = new Vector3();
	w = 1;
	h = 1;

	constructor(readonly canvas: HTMLCanvasElement, readonly under: HTMLElement) {
		try {
			const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
			gl.toneMapping = ACESFilmicToneMapping;
			gl.toneMappingExposure = 1.05;
			gl.setClearColor(0x000000, 0);
			this.scene.environment = new PMREMGenerator(gl).fromScene(softboxes(), 0.02).texture;
			this.scene.environmentIntensity = 0.85;
			this.gl = gl;
		} catch {
			// Without WebGL the apps are still laid out as they are; only the devices around them are missing.
			under.classList.add("plain");
		}
		const sun = new DirectionalLight("#ffffff", 1.4);
		sun.position.set(-4, 9, 6);
		this.scene.add(this.world, sun, new AmbientLight("#ffffff", 0.35), this.ground.mesh);
		this.resize();
	}

	resize() {
		this.w = this.canvas.clientWidth || innerWidth;
		this.h = this.canvas.clientHeight || innerHeight;
		if (!this.gl) return;
		this.gl.setPixelRatio(Math.min(devicePixelRatio, this.w < 720 ? 2.5 : 2));
		this.gl.setSize(this.w, this.h, false);
	}

	/** A part of the page, shown on a device's screen: px points wide. */
	show(s: Screen, px: number, name: string): Pane {
		const el = this.under.appendChild(Object.assign(document.createElement("div"), { className: `pane ${name}` }));
		const py = Math.round((px * s.h) / s.w);
		el.style.width = `${px}px`;
		el.style.height = `${py}px`;
		const pane = { mesh: s.mesh, el, px, py, w: s.w, h: s.h, on: true };
		this.panes.push(pane);
		this.skip.push(s.mesh);
		return pane;
	}

	/** A window that belongs to no device: it floats, with a shadow behind it. `scale` is the size of a point in the scene. */
	float(px: number, py: number, scale: number, name: string, radius = 10): Pane & { group: Group; haze: Mesh } {
		const w = px * scale, h = py * scale;
		const mesh = new Mesh(new ShapeGeometry(outline(new Shape(), w, h, radius * scale), 8), HOLE);
		const shade = new Mesh(new PlaneGeometry(w * 1.56, h * 1.56), new MeshBasicMaterial({ map: this.hazeMap, transparent: true, opacity: 0.5, depthWrite: false }));
		shade.position.set(0, -h * 0.05, -0.02);
		shade.renderOrder = 2;
		mesh.renderOrder = 3;
		const group = new Group();
		group.add(shade, mesh);
		this.scene.add(group);
		const pane = this.show({ mesh, w, h }, px, name);
		pane.el.classList.add("floating");
		this.skip.push(shade);
		return Object.assign(pane, { group, haze: shade });
	}

	/** What casts no shadow on the ground. */
	noShadow(...o: Object3D[]) { this.skip.push(...o); }

	/** The camera, set so that what has to fit is in its place in the window. */
	look(c: Cam) {
		const aspect = this.w / this.h;
		const dist = Math.max(c.w / (c.box[2] * aspect), c.h / c.box[3]) / TAN;
		const { camera } = this;
		camera.aspect = aspect;
		camera.near = Math.max(0.1, dist * 0.1);
		camera.far = dist * 6;
		camera.position.set(c.t[0] + Math.sin(c.yaw) * Math.cos(c.pitch) * dist, c.t[1] + Math.sin(c.pitch) * dist, c.t[2] + Math.cos(c.yaw) * Math.cos(c.pitch) * dist);
		camera.lookAt(c.t[0], c.t[1], c.t[2]);
		camera.updateMatrixWorld();
		camera.updateProjectionMatrix();
		// The middle of the picture goes to the box's middle, as with a lens that is shifted: nothing leans by it.
		this.lens.makeTranslation(c.box[0] * 2 - 1, 1 - c.box[1] * 2, 0);
		this.base.multiplyMatrices(this.lens, camera.projectionMatrix);
		camera.projectionMatrix.copy(this.base);
		camera.projectionMatrixInverse.copy(this.base).invert();
	}

	/** Where a point of a pane is in the window, in points: as it is drawn, or as the camera stands before any `near`. */
	at(pane: Pane, x: number, y: number, drawn = false): { x: number; y: number } {
		pane.mesh.updateWorldMatrix(true, false);
		this.v.set((x / pane.px - 0.5) * pane.w, (0.5 - y / pane.py) * pane.h, 0).applyMatrix4(pane.mesh.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse).applyMatrix4(drawn ? this.camera.projectionMatrix : this.base);
		return { x: (this.v.x * 0.5 + 0.5) * this.w, y: (0.5 - this.v.y * 0.5) * this.h };
	}

	/** Go near: the picture grows `z` times about a point of the window, which moves to another one. */
	near(z: number, from: { x: number; y: number }, to: { x: number; y: number }) {
		const nx = (p: number) => (p / this.w) * 2 - 1, ny = (p: number) => 1 - (p / this.h) * 2;
		this.lens.set(z, 0, 0, nx(to.x) - z * nx(from.x), 0, z, 0, ny(to.y) - z * ny(from.y), 0, 0, 1, 0, 0, 0, 0, 1);
		this.camera.projectionMatrix.multiplyMatrices(this.lens, this.base);
		this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
	}

	/** Lay the apps under their screens, and draw the devices. */
	render(moving: boolean) {
		this.scene.updateMatrixWorld();
		const view = this.m.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
		const { w: vw, h: vh } = this;
		const one = new Matrix4();
		for (const p of this.panes) {
			let shown = p.on;
			for (let o: Object3D | null = p.mesh; shown && o; o = o.parent) shown = o.visible;
			const css = p.el.style;
			if (shown) {
				one.multiplyMatrices(view, p.mesh.matrixWorld);
				const e = one.elements, sx = p.w / p.px, sy = -p.h / p.py;
				// Of the matrix the plane's own two axes and its corner are left; the window's points take the place of -1 to 1.
				const col = (x: number, y: number, w: number) => [((x + w) / 2) * vw, ((w - y) / 2) * vh, 0, w];
				const cx = col(e[0] * sx, e[1] * sx, e[3] * sx), cy = col(e[4] * sy, e[5] * sy, e[7] * sy);
				const ox = -p.w / 2, oy = p.h / 2;
				const co = col(e[12] + e[0] * ox + e[4] * oy, e[13] + e[1] * ox + e[5] * oy, e[15] + e[3] * ox + e[7] * oy);
				const k = 1 / co[3];
				if (co[3] <= 0) shown = false;
				else {
					css.transform = `matrix3d(${[...cx, ...cy, 0, 0, co[3], 0, ...co].map((n) => (n * k).toFixed(7)).join()})`;
					css.zIndex = String(1000 - Math.round(co[3] * 10));
				}
			}
			css.visibility = shown ? "visible" : "hidden";
			css.willChange = moving ? "transform" : "auto";
		}
		if (!this.gl) return;
		this.ground.render(this.gl, this.scene, this.skip);
		this.gl.render(this.scene, this.camera);
	}
}
