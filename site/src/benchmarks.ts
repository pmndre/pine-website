// Hugging Face Harness Leaderboard (Qwen4-35B-A3B, 195 accumulated coding tasks).
// Peer numbers come from hlb-cells.csv (v0.1.20); update PINE below once the local sweep finishes.

export interface HarnessPoint {
	key: string;
	name: string;
	score: number; // % pass rate across all 195 tasks
	cost: number; // USD per task
	tokensM: number; // million tokens per task
	pine?: boolean;
	notable?: boolean;
}

export const PINE: HarnessPoint = {
	key: "pine",
	name: "Pine",
	score: 65.17,
	cost: 0.0356,
	tokensM: 7.36,
	pine: true,
	notable: true,
};

export const PEERS: HarnessPoint[] = [
	{ key: "claude-code", name: "Claude Code", score: 61.85, cost: 0.0527, tokensM: 11.86, notable: true },
	{ key: "openhands-sdk", name: "OpenHands", score: 61.53, cost: 0.035, tokensM: 7.6, notable: true },
	{ key: "deepseek-harness", name: "DeepSeek", score: 60.09, cost: 0.0507, tokensM: 11.52, notable: true },
	{ key: "grok-build", name: "Grok Build", score: 59.94, cost: 0.0538, tokensM: 12.67, notable: true },
	{ key: "qwen-code", name: "Qwen Code", score: 59.62, cost: 0.0427, tokensM: 8.54, notable: true },
	{ key: "zcode", name: "ZCode", score: 59.24, cost: 0.0418, tokensM: 9.48 },
	{ key: "kimi-code", name: "Kimi Code", score: 59.22, cost: 0.0322, tokensM: 7.29, notable: true },
	{ key: "fx", name: "fx", score: 58.91, cost: 0.0341, tokensM: 7.7 },
	{ key: "goose", name: "goose", score: 58.54, cost: 0.0232, tokensM: 4.98, notable: true },
	{ key: "openclaw", name: "OpenClaw", score: 58.4, cost: 0.0298, tokensM: 6.57, notable: true },
	{ key: "hermes", name: "Hermes Agent", score: 58.32, cost: 0.045, tokensM: 9.91 },
	{ key: "mini-swe-agent", name: "mini-swe-agent", score: 58.3, cost: 0.0215, tokensM: 4.79 },
	{ key: "bionic", name: "Bionic", score: 57.95, cost: 0.0278, tokensM: 6.19 },
	{ key: "antigravity", name: "Antigravity CLI", score: 57.38, cost: 0.046, tokensM: 10.86 },
	{ key: "copilot-cli", name: "Copilot CLI", score: 57.25, cost: 0.0284, tokensM: 6.39 },
	{ key: "cline", name: "Cline", score: 57.21, cost: 0.0264, tokensM: 5.93 },
	{ key: "oh-my-pi", name: "oh-my-pi", score: 57.05, cost: 0.0502, tokensM: 11.38 },
	{ key: "opencode", name: "OpenCode", score: 57.0, cost: 0.0433, tokensM: 9.74, notable: true },
	{ key: "oppi", name: "Oppi", score: 56.88, cost: 0.0264, tokensM: 5.96 },
	{ key: "codex", name: "Codex", score: 56.71, cost: 0.0466, tokensM: 11.26, notable: true },
	{ key: "reasonix", name: "Reasonix", score: 56.03, cost: 0.0683, tokensM: 16.12 },
	{ key: "pi", name: "Pi", score: 53.6, cost: 0.0194, tokensM: 4.28, notable: true },
	{ key: "crush", name: "Crush", score: 51.3, cost: 0.0301, tokensM: 6.7 },
	{ key: "minimax-code", name: "MiniMax Code", score: 50.27, cost: 0.0296, tokensM: 6.2 },
	{ key: "mistral-vibe", name: "Mistral Vibe", score: 48.11, cost: 0.0329, tokensM: 6.64 },
];

const ALL: HarnessPoint[] = [PINE, ...PEERS];

function niceStep(range: number, ticks: number): number {
	const rough = range / ticks;
	const pow = 10 ** Math.floor(Math.log10(rough));
	const frac = rough / pow;
	return (frac <= 1.2 ? 1 : frac <= 2.5 ? 2 : frac <= 5.5 ? 5 : 10) * pow;
}

function niceBounds(minVal: number, maxVal: number, ticks: number) {
	const span = Math.max(1e-6, maxVal - minVal);
	const step = niceStep(span, ticks);
	const min = Math.floor((minVal - span * 0.08) / step) * step;
	const max = Math.ceil((maxVal + span * 0.1) / step) * step;
	const values: number[] = [];
	for (let v = min; v <= max + step * 0.001; v += step) values.push(Number(v.toFixed(6)));
	return { min, max, values };
}

function frontier(points: HarnessPoint[]): HarnessPoint[] {
	const sorted = [...points].sort((a, b) => a.cost - b.cost || b.score - a.score);
	const out: HarnessPoint[] = [];
	let best = -Infinity;
	for (const p of sorted) {
		if (p.score > best + 1e-6) {
			out.push(p);
			best = p.score;
		}
	}
	return out;
}

interface Box { x: number; y: number; w: number; h: number }
function overlaps(a: Box, b: Box, pad = 3): boolean {
	return !(a.x + a.w + pad < b.x || b.x + b.w + pad < a.x || a.y + a.h + pad < b.y || b.y + b.h + pad < a.y);
}

const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, text?: string): SVGElementTagNameMap[K] {
	const el = document.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
	if (text !== undefined) el.textContent = text;
	return el;
}

export function initBenchmarks(): void {
	const root = document.querySelector<HTMLElement>("[data-bench]");
	if (!root) return;

	// Keep headline numbers in sync with PINE
	const runnerUp = [...PEERS].sort((a, b) => b.score - a.score)[0];
	const costSaved = Math.round((1 - PINE.cost / runnerUp.cost) * 100);
	const tokSaved = Math.round((1 - PINE.tokensM / runnerUp.tokensM) * 100);
	const set = (sel: string, val: string) => { const el = root.querySelector(sel); if (el) el.textContent = val; };
	set("[data-stat='score']", `${PINE.score.toFixed(1)}%`);
	set("[data-stat='score-meta']", `#1 of ${ALL.length} harnesses (+${(PINE.score - runnerUp.score).toFixed(1)} pts)`);
	set("[data-stat='cost']", `$${PINE.cost.toFixed(3)}`);
	set("[data-stat='cost-meta']", `${costSaved}% less than #2 ${runnerUp.name}`);
	set("[data-stat='tokens']", `${PINE.tokensM.toFixed(1)}M`);
	set("[data-stat='tokens-meta']", `${tokSaved}% fewer than #2 ${runnerUp.name}`);

	const viewTabs = [...root.querySelectorAll<HTMLButtonElement>("[data-bench-view]")];
	const paneList = root.querySelector<HTMLElement>("[data-bench-pane='list']")!;
	const panePlot = root.querySelector<HTMLElement>("[data-bench-pane='plot']")!;
	const listEl = root.querySelector<HTMLElement>("[data-bench-list]")!;
	const moreBtn = root.querySelector<HTMLButtonElement>("[data-bench-more]")!;
	const svg = root.querySelector<SVGSVGElement>("[data-bench-svg]")!;
	const plotBox = root.querySelector<HTMLElement>("[data-bench-plot]")!;
	const tip = root.querySelector<HTMLElement>("[data-bench-tip]")!;
	let view: "list" | "plot" = "list";
	let showAll = false;
	let pinned: string | null = null;

	const renderList = () => {
		const sorted = [...ALL].sort((a, b) => b.score - a.score);
		const maxScore = sorted[0].score;
		const visible = showAll ? sorted : sorted.slice(0, 10);
		listEl.innerHTML = visible
			.map((p, i) => {
				const pct = (p.score / maxScore) * 100;
				return (
					`<li class="${p.pine ? "is-pine" : ""}">` +
					`<span class="bench-rk">${i + 1}</span>` +
					`<span class="bench-name">${p.name}</span>` +
					`<span class="bench-track"><span class="bench-fill${p.pine ? " is-pine" : ""}" style="width:${pct.toFixed(1)}%"></span></span>` +
					`<span class="bench-val">${p.score.toFixed(1)}%</span>` +
					`<span class="bench-cost bench-cost-col">$${p.cost.toFixed(3)}</span>` +
					`</li>`
				);
			})
			.join("");
		moreBtn.textContent = showAll ? "Show top 10" : `Show all ${ALL.length} harnesses`;
	};

	const hideTip = () => {
		tip.classList.remove("on");
		tip.setAttribute("aria-hidden", "true");
	};

	const showTip = (p: HarnessPoint, ax: number, ay: number, viewW: number, viewH: number) => {
		tip.innerHTML =
			`<b>${p.name}</b>` +
			`<dl>` +
			`<dt>Pass rate</dt><dd>${p.score.toFixed(1)}%</dd>` +
			`<dt>Cost / task</dt><dd>$${p.cost.toFixed(4)}</dd>` +
			`<dt>Tokens / task</dt><dd>${p.tokensM.toFixed(2)}M</dd>` +
			`</dl>`;
		tip.classList.add("on");
		tip.setAttribute("aria-hidden", "false");

		const box = plotBox.getBoundingClientRect();
		const tw = tip.offsetWidth || 196;
		const th = tip.offsetHeight || 110;
		const px = (ax / viewW) * box.width;
		const py = (ay / viewH) * box.height;
		const left = px + 18 + tw > box.width - 8 ? Math.max(8, px - tw - 16) : px + 18;
		const top = Math.max(8, Math.min(box.height - th - 8, py - th * 0.5));
		tip.style.left = `${left}px`;
		tip.style.top = `${top}px`;
	};

	const render = () => {
		hideTip();
		pinned = null;
		const compact = plotBox.clientWidth > 0 && plotBox.clientWidth < 640;
		const W = compact ? 560 : 1120;
		const H = compact ? 370 : 450;
		const pad = compact ? { l: 48, r: 26, t: 30, b: 46 } : { l: 64, r: 34, t: 32, b: 48 };
		const pw = W - pad.l - pad.r;
		const ph = H - pad.t - pad.b;
		svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

		const xb = niceBounds(Math.min(...ALL.map((p) => p.cost)), Math.max(...ALL.map((p) => p.cost)), compact ? 4 : 5);
		const yb = niceBounds(Math.min(...ALL.map((p) => p.score)), Math.max(...ALL.map((p) => p.score)), compact ? 4 : 5);
		const sx = (v: number) => pad.l + ((v - xb.min) / (xb.max - xb.min)) * pw;
		const sy = (v: number) => pad.t + ph - ((v - yb.min) / (yb.max - yb.min)) * ph;

		svg.replaceChildren();

		// Grid & axes
		const grid = svgEl("g", { class: "bench-grid" });
		for (const xv of xb.values) {
			const x = sx(xv);
			grid.append(svgEl("line", { x1: x, y1: pad.t, x2: x, y2: pad.t + ph, class: "bench-gridline" }));
			grid.append(svgEl("text", { x, y: pad.t + ph + 20, "text-anchor": "middle", class: "bench-tick" }, `$${xv.toFixed(2)}`));
		}
		for (const yv of yb.values) {
			const y = sy(yv);
			grid.append(svgEl("line", { x1: pad.l, y1: y, x2: pad.l + pw, y2: y, class: "bench-gridline" }));
			grid.append(svgEl("text", { x: pad.l - 10, y: y + 4, "text-anchor": "end", class: "bench-tick" }, `${Math.round(yv)}%`));
		}
		grid.append(svgEl("line", { x1: pad.l, y1: pad.t + ph, x2: pad.l + pw, y2: pad.t + ph, class: "bench-axis" }));
		grid.append(svgEl("line", { x1: pad.l, y1: pad.t, x2: pad.l, y2: pad.t + ph, class: "bench-axis" }));
		grid.append(svgEl("text", { x: pad.l, y: 15, class: "bench-axis-label" }, "Pass rate (%)"));
		grid.append(svgEl("text", { x: pad.l + pw, y: H - 4, "text-anchor": "end", class: "bench-axis-label" }, "Cost per task (USD)"));
		if (!compact) grid.append(svgEl("text", { x: pad.l + pw, y: 15, "text-anchor": "end", class: "bench-cue" }, "Higher accuracy, lower cost ↖"));
		svg.append(grid);

		// Frontier staircase
		const front = frontier(ALL);
		const frontKeys = new Set(front.map((p) => p.key));
		if (front.length > 0) {
			let d = `M ${sx(front[0].cost).toFixed(1)} ${sy(front[0].score).toFixed(1)}`;
			for (let i = 1; i < front.length; i++) {
				d += ` L ${sx(front[i].cost).toFixed(1)} ${sy(front[i - 1].score).toFixed(1)}`;
				d += ` L ${sx(front[i].cost).toFixed(1)} ${sy(front[i].score).toFixed(1)}`;
			}
			d += ` L ${(pad.l + pw).toFixed(1)} ${sy(front[front.length - 1].score).toFixed(1)}`;
			svg.append(svgEl("path", { d, class: "bench-frontier" }));
		}

		const dotBoxes = ALL.map((p) => {
			const cx = sx(p.cost);
			const cy = sy(p.score);
			const r = p.pine ? 11 : 5.5;
			return { key: p.key, box: { x: cx - r, y: cy - r, w: r * 2, h: r * 2 } };
		});

		// Dots
		const dots = svgEl("g", { class: "bench-dots" });
		const ordered = [...PEERS].sort((a, b) => Number(Boolean(a.notable)) - Number(Boolean(b.notable)));
		for (const p of [...ordered, PINE]) {
			const cx = sx(p.cost);
			const cy = sy(p.score);
			const cls = p.pine ? "bench-dot is-pine" : `bench-dot${p.notable || frontKeys.has(p.key) ? " is-notable" : ""}`;
			const g = svgEl("g", {
				class: cls,
				tabindex: "0",
				role: "button",
				"aria-label": `${p.name}: ${p.score.toFixed(1)}% pass rate, $${p.cost.toFixed(4)} per task`,
			});
			if (p.pine) {
				g.append(svgEl("circle", { cx, cy, r: 15, class: "bench-halo" }));
				g.append(svgEl("circle", { cx, cy, r: 7, class: "bench-mark" }));
			} else {
				g.append(svgEl("circle", { cx, cy, r: 12, class: "bench-hit" }));
				g.append(svgEl("circle", { cx, cy, r: p.notable || frontKeys.has(p.key) ? 5 : 4.2, class: "bench-mark" }));
			}
			const open = () => showTip(p, cx, cy, W, H);
			g.addEventListener("mouseenter", open);
			g.addEventListener("focus", open);
			g.addEventListener("mouseleave", () => { if (pinned !== p.key) hideTip(); });
			g.addEventListener("blur", () => { if (pinned !== p.key) hideTip(); });
			g.addEventListener("click", (e) => {
				e.stopPropagation();
				pinned = pinned === p.key ? null : p.key;
				if (pinned) open(); else hideTip();
			});
			dots.append(g);
		}
		svg.append(dots);

		// Collision-free direct labels
		const labels = svgEl("g", { class: "bench-labels", "aria-hidden": "true" });
		const placed: Box[] = [];
		const place = (selfKey: string, cx: number, cy: number, text: string, cls: string, w: number, h: number, tries: [number, number, "start" | "middle" | "end"][]) => {
			for (const [dx, dy, anchor] of tries) {
				const lx = cx + dx;
				const ly = cy + dy;
				const bx = anchor === "start" ? lx : anchor === "end" ? lx - w : lx - w / 2;
				const box: Box = { x: bx, y: ly - h + 3, w, h };
				if (box.x < pad.l + 2 || box.x + box.w > pad.l + pw - 2 || box.y < pad.t + 2 || box.y + box.h > pad.t + ph - 2) continue;
				if (placed.some((o) => overlaps(box, o, 3))) continue;
				if (dotBoxes.some((d) => d.key !== selfKey && overlaps(box, d.box, 2))) continue;
				placed.push(box);
				labels.append(svgEl("text", { x: lx, y: ly, "text-anchor": anchor, class: cls }, text));
				return;
			}
		};

		const pineText = compact ? `Pine ${PINE.score.toFixed(1)}%` : `Pine  ${PINE.score.toFixed(1)}% · $${PINE.cost.toFixed(3)}`;
		place(PINE.key, sx(PINE.cost), sy(PINE.score), pineText, "bench-lbl is-pine", pineText.length * 7.4, 16, [
			[15, -10, "start"],
			[16, 5, "start"],
			[0, -17, "middle"],
			[-15, -10, "end"],
		]);

		const notableKeys = compact
			? ["claude-code", "openhands-sdk", "deepseek-harness", "goose", "codex", "pi"]
			: ["claude-code", "openhands-sdk", "deepseek-harness", "grok-build", "qwen-code", "kimi-code", "goose", "opencode", "codex", "openclaw", "pi"];
		for (const k of notableKeys) {
			const p = PEERS.find((x) => x.key === k);
			if (!p) continue;
			place(p.key, sx(p.cost), sy(p.score), p.name, "bench-lbl", p.name.length * 6.8, 14, [
				[10, 4, "start"],
				[0, -10, "middle"],
				[0, 17, "middle"],
				[-10, 4, "end"],
				[10, -8, "start"],
				[-10, -8, "end"],
				[10, 15, "start"],
				[-10, 15, "end"],
			]);
		}
		svg.append(labels);
	};

	const setView = (next: "list" | "plot") => {
		view = next;
		for (const b of viewTabs) {
			const on = b.dataset.benchView === view;
			b.setAttribute("aria-selected", String(on));
			b.tabIndex = on ? 0 : -1;
		}
		paneList.hidden = view !== "list";
		panePlot.hidden = view !== "plot";
		if (view === "plot") render();
	};

	for (const [i, btn] of viewTabs.entries()) {
		btn.addEventListener("click", () => setView(btn.dataset.benchView as "list" | "plot"));
		btn.addEventListener("keydown", (e) => {
			const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
			if (!by) return;
			e.preventDefault();
			const target = viewTabs[(i + by + viewTabs.length) % viewTabs.length];
			setView(target.dataset.benchView as "list" | "plot");
			target.focus();
		});
	}

	moreBtn.addEventListener("click", () => {
		showAll = !showAll;
		renderList();
	});

	plotBox.addEventListener("click", () => {
		pinned = null;
		hideTip();
	});
	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && pinned) {
			pinned = null;
			hideTip();
		}
	});

	let wasCompact = false;
	new ResizeObserver(() => {
		if (view !== "plot") return;
		const nowCompact = plotBox.clientWidth > 0 && plotBox.clientWidth < 640;
		if (nowCompact !== wasCompact) {
			wasCompact = nowCompact;
			render();
		}
	}).observe(plotBox);

	renderList();
	setView("list");
}
