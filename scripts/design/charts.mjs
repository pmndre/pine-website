// The charts that the agents of the event stories answer with: node scripts/design/charts.mjs [folder of pine]
import path from "node:path";
const { chromium } = await import(path.resolve(process.argv[2] ?? "../pine", "node_modules", "playwright-core", "index.mjs"));
const W = 640, H = 236, L = 50, R = 84, T = 22, B = 34;
function chart({ points, min, max, ticks, labels, mark, end, color = "#7ef0cd", unit, step }) {
	const x = (i) => L + ((W - L - R) * i) / (points.length - 1), y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
	const line = points.map((v, i) => (i === 0 ? `M${x(0)} ${y(v)}` : step ? `H${x(i)}V${y(v)}` : `L${x(i)} ${y(v)}`)).join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="-apple-system,system-ui" font-size="13" fill="#9a9a9a">
	<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
	<rect width="${W}" height="${H}" rx="12" fill="#1b1b1b"/>
	${ticks.map((v) => `<path d="M${L} ${y(v)}H${W - R}" stroke="#2e2e2e"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${unit(v)}</text>`).join("")}
	${labels.map(([i, t]) => `<text x="${x(i)}" y="${H - 12}" text-anchor="${i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}">${t}</text>`).join("")}
	<path d="${line}V${y(min)}H${x(0)}Z" fill="url(#g)"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
	${mark ? `<path d="M${L} ${y(mark[0])}H${W - R}" stroke="#e8e8e8" stroke-width="1.5" stroke-dasharray="4 5"/><text x="${W - R + 10}" y="${y(mark[0]) + 4}" fill="#e8e8e8">${mark[1]}</text>` : ""}
	<circle cx="${x(points.length - 1)}" cy="${y(points.at(-1))}" r="4.500" fill="${color}"/><text x="${W - R + 10}" y="${y(points.at(-1)) + 5}" fill="${color}" font-size="15" font-weight="600">${end}</text></svg>`;
}
const CHARTS = {
	price: chart({ points: [569, 569, 569, 559, 559, 559, 549, 549, 549, 549, 549, 479], min: 440, max: 590, ticks: [450, 500, 550], labels: [[0, "September"], [5, "October"], [11, "today"]], mark: [500, "your limit"], end: "€479", unit: (v) => `€${v}`, step: true }),
	errors: chart({ points: [0, 0, 1, 0, 0, 38, 44, 41, 46, 43, 3, 0, 0, 0], min: 0, max: 50, ticks: [0, 25, 50], labels: [[0, "13:50"], [5, "deploy"], [10, "rolled back"], [13, ""]], end: "0 errors", unit: (v) => v }),
	solar: chart({ points: [31, 30, 34, 42, 53, 66, 78, 88, 96, 100], min: 0, max: 105, ticks: [0, 50, 100], labels: [[0, "6:00"], [5, "10:00"], [9, "now"]], end: "100%", unit: (v) => `${v}%` }),
	heat: chart({ points: [38.1, 38.4, 39.2, 40.6, 41.8, 42.3, 42.1, 42.4], min: 34, max: 44, ticks: [35, 40], labels: [[0, "last hour"], [7, "now"]], end: "42.4 °C", unit: (v) => `${v}°` }),
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
for (const [name, svg] of Object.entries(CHARTS)) {
	await page.setContent(`<style>*{margin:0}svg{display:block}</style>${svg}`);
	await page.screenshot({ path: path.join(import.meta.dirname, `chart-${name}.png`), omitBackground: true });
}
await browser.close();
