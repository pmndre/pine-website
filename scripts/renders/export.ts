// Runs in a page (export.mjs): the models as files, and the frames of the mug being modelled.
import { AmbientLight, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { laptop, phone } from "./devices";
import { Mug } from "./mug";

const b64 = (b: ArrayBuffer) => { let s = ""; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const glb = async (g: Group) => b64((await new GLTFExporter().parseAsync(g, { binary: true })) as ArrayBuffer);
const finished = () => { const m = new Mug(); m.shape(1); m.grip(1); m.finish(true); m.outline(false); m.group.visible = true; const wire = m.group.children[0].children[1]; wire.removeFromParent(); return m.group; };

/** The 3D app's view, w x h at twice its size, at a moment of the work: the parts are named in site/src/apps.ts (Modeller). */
function viewer(w: number, h: number) {
	const gl = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
	gl.setPixelRatio(2);
	gl.setSize(w, h);
	const scene = new Scene(), cam = new PerspectiveCamera(24, w / h, 0.1, 50), mug = new Mug();
	cam.position.set(0, 1.05, 4.6);
	cam.lookAt(0, -0.02, 0);
	const key = new DirectionalLight("#fff", 2.6), rim = new DirectionalLight("#cfe0ff", 1.2);
	key.position.set(-2, 3, 3);
	rim.position.set(3, 1, -2);
	scene.add(new HemisphereLight("#ffffff", "#50545f", 1.5), new AmbientLight("#fff", 0.25), key, rim, mug.group);
	const out = Object.assign(document.createElement("canvas"), { width: w * 2, height: h * 2 }), g = out.getContext("2d")!;
	const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), part = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
	return (t: number) => {
		mug.group.visible = t >= 0;
		mug.shape(ease(part(t, 0.1, 1.2)));
		mug.grip(ease(part(t, 1.3, 1.95)));
		mug.finish(t > 2);
		mug.outline(t <= 2);
		mug.group.rotation.y = -0.5 + 0.35 * ease(part(t, 0.1, 1.95)) + Math.PI * 2 * ease(part(t, 2, 4.6));
		gl.render(scene, cam);
		const bg = g.createLinearGradient(0, 0, 0, h * 2);
		bg.addColorStop(0, "#41444d");
		bg.addColorStop(1, "#34363e");
		g.fillStyle = bg;
		g.fillRect(0, 0, w * 2, h * 2);
		// The floor's lines, from the same camera.
		const W = w * 2, H = h * 2, line = (a: number[], b: number[], c: string) => {
			const [p, q] = [a, b].map(([x, z]) => { const v = cam.position.clone().set(x, -0.4, z).project(cam); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; });
			g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
		};
		for (let i = -12; i <= 12; i++) { const c = "rgb(255 255 255 / 0.07)"; if (i) { line([i / 2, -6], [i / 2, 3.2], c); if (i / 2 < 3.2) line([-6, i / 2], [6, i / 2], c); } }
		line([-6, 0], [6, 0], "rgb(168 67 79 / 0.8)");
		line([0, -6], [0, 3.2], "rgb(95 140 58 / 0.8)");
		g.drawImage(gl.domElement, 0, 0);
		return out.toDataURL("image/jpeg", 0.96).split(",")[1];
	};
}
Object.assign(window, { models: async () => ({ dark: await glb(laptop("#34363d").group), light: await glb(laptop("#c9cbd1").group), phone: await glb(phone().group), mug: await glb(finished()) }), viewer });
