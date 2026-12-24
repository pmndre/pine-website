// The view's frame keeps the time of the recording, as the app's page around it does (reel.js gives that
// page the recording's clock). The view says how long ago something started by its own Date: without this
// it would measure the recording's times against today's.
//
// The page tells the frame what time it is there, a few times a second, and the frame's Date is that time
// from then on. Nothing else is said, and the frame answers nothing: the view itself is the app's own.
(() => {
	const RealDate = Date;
	let base = RealDate.now(), at = RealDate.now(), synced = false;
	const now = () => Math.round(base + (RealDate.now() - at));
	class ReelDate extends RealDate {
		constructor(...a) { if (a.length) super(...a); else super(now()); }
		static now() { return now(); }
	}
	window.Date = ReelDate;
	addEventListener("message", (e) => {
		if (e.source !== window.parent || typeof e.data?.reelNow !== "number") return;
		const cur = now(), target = Math.round(e.data.reelNow);
		// Sync on first message, whenever the recording jumps ahead, or on a large seek (>5 s).
		// Never pull Date.now() slightly backward between ticks: overview.ts computes
		// dt = Math.min(100, now - before) without clamping >= 0, so a negative dt makes
		// 1 - exp(-dt / tau) go negative and shakes the camera and cards uncontrollably.
		if (!synced || target > cur || cur - target > 5000) {
			synced = true;
			base = target;
			at = RealDate.now();
		}
	});

	// A page that is not laid out yet has no size, and a view that draws then into a canvas of its size draws from one
	// that has none, which a browser takes for a mistake and the view for its end. Nothing is what there is to draw.
	const drawImage = CanvasRenderingContext2D.prototype.drawImage;
	CanvasRenderingContext2D.prototype.drawImage = function (image, ...rest) {
		if (image?.width === 0 || image?.height === 0) return;
		return drawImage.call(this, image, ...rest);
	};
})();
