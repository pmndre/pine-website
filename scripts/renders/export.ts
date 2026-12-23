// Runs in a page (export.mjs): the frames of the mug being modelled.
import { AmbientLight, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { Mug } from "./mug";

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
Object.assign(window, { viewer });
