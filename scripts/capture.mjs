// Records what the site's windows play. They are the Pine app itself: its own page (pine's desktop/,
// as built) runs in the site, and instead of a daemon it has a recording of one (site/public/app/reel.js).
// This script makes the recordings: it starts the real app on a pine home of its own, with the scripted
// model server of pine's tests, does what an owner would do (types, clicks) and lets things happen (a
// letter is scanned, a pull request opens), and writes down everything that crosses the app's bridge:
// each call of the page with the daemon's answer, each event, what the terminal printed, and what was
// typed and clicked.
//
//   node scripts/capture.mjs [layout] [code] [events] ... [--no-build] [path to a pine checkout, default ../pine]
//     -> app/index.html, app/assets/   the app's page, as pine's desktop/ builds it
//        app/stories/<name>.json       the recordings
//        app/media/                    pictures the daemon served while they were made
//
// It needs a Mac, poppler's pdftoppm, and the pine checkout with desktop/ installed (`npm install` there).
// The app's window opens behind your windows and takes no focus. The home and the folders the app shows
// lie under /Users/Shared while it runs (.pine, .pine-studio, .pine-ana, dev, Documents, Downloads) and are removed at the end.
// Nothing in it is real: the project, the letters, the people and what the agents say are made up.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const site = path.resolve(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const SECTIONS = ["hero", "layout", "code", "design", "canvas", "events", "browser", "computer", "machines", "room", "phone", "swarm"];
const wanted = argv.filter((a) => SECTIONS.includes(a));
const sections = wanted.length ? wanted : SECTIONS;
const pine = path.resolve(argv.find((a) => !a.startsWith("-") && !SECTIONS.includes(a)) ?? path.join(site, "..", "pine"));
const desktop = path.join(pine, "desktop");
const { _electron: electron } = await import(path.join(pine, "node_modules", "playwright-core", "index.mjs"));
const { startMock, textOf } = await import(path.join(pine, "baseline", "tests", "mock.mjs"));

const checkoutVersion = JSON.parse(fs.readFileSync(path.join(pine, "package.json"), "utf8")).version;
/** The newest release's version: its tag on main (a preview's tag says -next). */
const released = execFileSync("git", ["-C", pine, "tag", "--list", "v*", "--sort=-v:refname"], { encoding: "utf8" }).split("\n").find((t) => /^v\d+\.\d+\.\d+$/.test(t))?.slice(1) ?? checkoutVersion;
const out = path.join(site, "app");
const debug = path.join(site, ".capture");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const write = (file, content) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };

// ---- the made-up world ----------------------------------------------------------------------------

// Under /Users/Shared, which the app shows as ~. A folder that is there already is somebody's, and the
// script stops rather than touch it.
const BASE = "/Users/Shared";
const made = [".pine", ".pine-studio", ".pine-ana", "dev", "Documents", "Downloads"].map((n) => path.join(BASE, n));
for (const p of made) if (fs.existsSync(p)) throw new Error(`${p} exists already. This script makes and removes it; move it away first.`);
/** The pines a story runs beside the one in the window. */
const others = [];
const sweep = () => { for (const p of made) fs.rmSync(p, { recursive: true, force: true }); };
process.on("exit", () => { for (const child of others) child.kill(); sweep(); });
const home = path.join(BASE, ".pine");
const shop = path.join(BASE, "dev", "shop");
const scans = path.join(BASE, "Documents", "scans");
const photos = path.join(BASE, "dev", "launch");
const downloads = path.join(BASE, "Downloads");

const gitIn = (dir, ...args) => execFileSync("git", ["-C", dir, "-c", "user.name=pine", "-c", "user.email=pine@example.invalid", "-c", "commit.gpgsign=false", ...args], { stdio: "ignore" });
const git = (...args) => gitIn(shop, ...args);

const CHECKOUT = `import { cart } from "./cart.ts";
import { stripe } from "./pay/stripe.ts";

export function Checkout() {
  const total = cart.sum();
  return (
    <Pay total={total}>
      <Card onPay={() => stripe.charge(total * 100)} />
    </Pay>
  );
}
`;
const APPLE = `/** Apple Pay, where the browser has a wallet. */
export const applePay = {
  available() {
    return typeof window !== "undefined" && "ApplePaySession" in window;
  },
  async charge(cents: number) {
    return { ok: cents > 0, id: \`ap_\${cents}\` };
  },
};
`;
const CHECKOUT_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Checkout · shop</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,system-ui,sans-serif;background:#f4f3ef;color:#191919}
header{display:flex;justify-content:space-between;padding:20px 40px;border-bottom:1px solid #e2e0d9;font-weight:700;letter-spacing:-.01em}
main{display:grid;grid-template-columns:1.2fr 1fr;gap:40px;max-width:980px;margin:40px auto;padding:0 40px}
h1{font-size:32px;letter-spacing:-.03em;margin:0 0 24px}.row{display:flex;justify-content:space-between;padding:14px 0;border-bottom:1px solid #e2e0d9}
.total{font-weight:700;font-size:18px;border:0}.pay{background:#fff;border-radius:14px;padding:24px;box-shadow:0 1px 2px #0001,0 8px 24px #0000000d}
.apple{display:block;width:100%;height:48px;border:0;border-radius:10px;background:#000;color:#fff;font-size:17px;font-weight:600}
.or{text-align:center;color:#8a877f;margin:16px 0;font-size:13px}label{display:block;font-size:12px;color:#6b6861;margin:12px 0 6px}
.f{height:42px;border:1px solid #d9d6ce;border-radius:8px;background:#fbfaf7}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.card{margin-top:20px;width:100%;height:48px;border:0;border-radius:10px;background:#1f7a55;color:#fff;font-size:16px;font-weight:600}
</style></head><body><header><span>shop</span><span>Cart (3)</span></header><main><section><h1>Checkout</h1>
<div class="row"><span>Mug, stoneware × 2</span><span>€24.00</span></div><div class="row"><span>Tea, sencha 100 g</span><span>€9.50</span></div>
<div class="row"><span>Shipping</span><span>€4.90</span></div><div class="row total"><span>Total</span><span>€38.40</span></div></section>
<section class="pay"><button class="apple"> Pay</button><div class="or">or pay with a card</div><label>Card number</label><div class="f"></div>
<div class="two"><div><label>Expires</label><div class="f"></div></div><div><label>CVC</label><div class="f"></div></div></div>
<button class="card">Pay €38.40</button></section></main></body></html>`;
const APPLE_TEST = 'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { applePay } from "../src/pay/apple.ts";\n\ntest("Apple Pay is off without a wallet", () => assert.equal(applePay.available(), false));\ntest("Apple Pay charges", async () => assert.equal((await applePay.charge(2400)).ok, true));\n';
const COUPON_TEST = 'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { cart } from "../src/cart.ts";\n\ntest("a coupon takes its share off", () => {\n  cart.add({ sku: "mug", price: 12, qty: 2 });\n  cart.coupon = 0.1;\n  assert.equal(cart.sum(), 21.6);\n});\n';
/** The heat pump's manual, as small as a PDF can be and still be one. */
const PROTOCOL_PDF = (() => {
	const text = "BT 72 720 Td /F1 18 Tf (Heat pump WP 9 - Modbus TCP register map) Tj ET";
	const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
	let pdf = "%PDF-1.4\n";
	const at = objs.map((o, i) => { const here = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return here; });
	const xref = pdf.length;
	pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return pdf;
})();
const LEASE = "Hausverwaltung Nord\nLease renewal, Lindenstraße 12, 3rd floor left\n\nFrom 1 January 2027 the rent is EUR 1,060.90 a month (now EUR 1,030.00, +3%).\nNotice period: three months, as before.\nPlease sign and return by 15 December 2026.\n";

/** The folders as they are before anything happened: made anew for each recording. */
function world() {
	sweep();
	fs.mkdirSync(scans, { recursive: true });
	fs.mkdirSync(downloads, { recursive: true });
	fs.mkdirSync(photos, { recursive: true });
	write(path.join(shop, "package.json"), '{\n  "name": "shop",\n  "type": "module",\n  "scripts": { "test": "node --test" }\n}\n');
	write(path.join(shop, "README.md"), "# shop\n\nThe little shop: a cart, a checkout, payments.\n");
	write(path.join(shop, "src", "cart.ts"), 'export type Item = { sku: string; price: number; qty: number };\n\nexport const cart = {\n  items: [] as Item[],\n  add(item: Item) {\n    this.items.push(item);\n  },\n  sum() {\n    return this.items.reduce((s, i) => s + i.price * i.qty, 0);\n  },\n};\n');
	write(path.join(shop, "src", "pay", "stripe.ts"), 'export const stripe = {\n  async charge(cents: number) {\n    return { ok: cents > 0, id: `ch_${cents}` };\n  },\n};\n');
	write(path.join(shop, "src", "routes.ts"), 'export const routes = {\n  "/": "home",\n  "/cart": "cart",\n};\n');
	write(path.join(shop, "test", "cart.test.ts"), 'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { cart } from "../src/cart.ts";\n\ntest("the cart sums its items", () => {\n  cart.add({ sku: "mug", price: 12, qty: 2 });\n  assert.equal(cart.sum(), 24);\n});\n');
	git("init", "-q", "-b", "main");
	git("add", ".");
	git("commit", "-q", "-m", "a cart");
	write(path.join(BASE, "Documents", "protocol.pdf"), PROTOCOL_PDF);
	// The owner's shell in the app's terminal, with a prompt that names nobody, and the made-up world's programs first.
	write(path.join(home, "zsh", ".zshrc"), `PROMPT='%1~ %# '\nunsetopt PROMPT_SP\nexport PATH="${path.join(home, "bin")}:$PATH"\n`);
	// gh, as far as the story needs it: it asks for a secret as GitHub's own does, shows none of it, and says what
	// that one says. It sets nothing anywhere: the repository is as made up as the shop.
	write(path.join(home, "bin", "gh"), `#!/bin/bash
if [ "$1 $2" != "secret set" ]; then echo "gh: only 'secret set' is here" >&2; exit 1; fi
printf '? Paste your secret: '
while IFS= read -r -s -n1 key; do [ -z "$key" ] && break; printf '*'; done
printf '\\n'
sleep 0.7
printf '\\033[32m✓\\033[0m Set Actions secret %s for %s\\n' "$3" "$5"
`);
	fs.chmodSync(path.join(home, "bin", "gh"), 0o755);
}

// ---- the events the sources report ---------------------------------------------------------------
// Three come from sources that really run (a folder, a webhook, a web page); the others are what each
// type reports, in its own words (its topic and its fields, as src/sources/<type>.ts emits them),
// handed to the bus as that source would. Each wakes one agent in a conversation named after the source.

const EVENTS = [
	{ key: "shop-mail", type: "mail", about: "the shop's mail", agent: "postie", event: "mail", payload: { from: "lena.brandt@mail.example", fromName: "Lena Brandt", to: ["hello@shop.example"], subject: "My mug arrived broken", date: "2026-11-19T08:12:00Z", text: "Hello,\n\nthe mug from order 1042 arrived today, and its handle is broken. Can you send me a new one?\n\nKind regards\nLena Brandt", attachments: ["broken-mug.jpg"] },
		said: [{ tools: [{ name: "bash", args: { command: ": shop order 1042" } }] }, { tools: [{ name: "bash", args: { command: ": mail draft --to lena.brandt@mail.example" } }] }, { text: "**Lena's mug arrived with a broken handle.**\n\n![The picture in her mail](broken-mug.jpg)\n\nIt's order 1042. A new mug is in tomorrow's parcels, and this is my answer:\n\n> Dear Lena, I'm sorry about your mug. A new one arrives on Saturday.\n\nShall I send it?" }] },
	{ key: "slack", type: "slack", about: "#deploys", agent: "ops", event: "message", payload: { text: "checkout throws 500s since the last deploy?? @pine", user: "U04A1MAYA", userName: "maya", channel: "C01DEPLOY", channelName: "deploys", kind: "channel", ts: "1763542921.000200", why: "mention", mention: "me" },
		said: [{ tools: [{ name: "bash", args: { command: `git -C ${shop} log --oneline -3` } }] }, { tools: [{ name: "bash", args: { command: ": shop deploy --rollback" } }] }, { text: "**The checkout works again.** The last deploy had no Stripe key, so every payment failed. I took it back.\n\n![Errors per minute](chart-errors.png)\n\nI answered in #deploys:\n\n> @maya I took the deploy back, and payments go through again." }] },
	{ key: "telegram", type: "telegram", about: "your phone", agent: "main", event: "message", talks: true, payload: { text: "what did the fridge end up costing?", name: "Robin", username: "robin", chatId: 4242, messageId: 118 },
		said: [{ text: "**€479.** The price dropped on Tuesday morning, and you bought it the same day." }] },
	{ key: "discord", type: "discord", about: "the shop's server", agent: "reviewer", event: "message", payload: { text: "the checkout button does nothing in Firefox since 2.3 😕", user: "381920114", userName: "kiki", channel: "99210", channelName: "bugs", guild: "shop community" },
		said: [{ tools: [{ name: "read", args: { path: path.join(shop, "src", "checkout.tsx") } }] }, { text: "kiki reports in **#bugs**: the checkout button does nothing in Firefox since 2.3. The button only calls `stripe.charge`; the browser's console will say more. I wrote it up as an issue for you to look at." }] },
	{ key: "matrix", type: "matrix", about: "the family's rooms", agent: "postie", event: "message", payload: { text: "Who brings the cake on Sunday? 🎂", user: "@mum:matrix.example", room: "!fam:matrix.example", roomName: "Family", kind: "room", id: "$9f2b" },
		said: [{ text: "Mum asks in **Family** who brings the cake on Sunday. Nobody has answered yet." }] },
	{ key: "github", type: "webhook", about: "pull requests of example/shop", agent: "reviewer", event: "pull_request", payload: { title: "#42 Add coupon codes", author: "ana", repository: "example/shop", files: 3 },
		said: [{ tools: [{ name: "bash", args: { command: ": gh pr diff 42" } }] }, { tools: [{ name: "read", args: { path: path.join(shop, "src", "cart.ts") } }] }, { tools: [{ name: "bash", args: { command: ": gh pr review 42 --comment" } }] }, { text: "**One mistake in #42.** A €5 coupon comes off every item in the cart, and not once.\n\n```diff\n- items.reduce((s, i) => s + i.price * i.qty - coupon, 0)\n+ items.reduce((s, i) => s + i.price * i.qty, 0) - coupon\n```\n\nI left this fix on the pull request for Ana. The rest reads well." }] },
	{ key: "downloads", real: "folder", agent: "postie" },
	{ key: "feed", type: "feed", about: "releases of vite", agent: "scout", event: "entry", payload: { feed: "vite releases", title: "vite@8.4.0", link: "https://github.com/vitejs/vite/releases/tag/v8.4.0", id: "tag:github.com,2008:Repository/v8.4.0", published: "2026-11-19T07:40:00Z", author: "vitebot" },
		said: [{ text: "**Vite 8.4.0** is out. Nothing in its notes touches what the shop uses, and it fixes the CSS order bug from October. Safe to update." }] },
	{ key: "calendar", type: "calendar", about: "your calendar", agent: "main", event: "changed", payload: { calendar: "Personal", uid: "a91f-dentist", summary: "Dentist, Dr. Weiss", start: "2026-11-27T09:30:00+01:00", end: "2026-11-27T10:15:00+01:00", location: "Lindenstraße 40", was: { summary: "Dentist, Dr. Weiss", start: "2026-11-25T10:00:00+01:00" } },
		said: [{ text: "The dentist moved to **Thursday 27 Nov, 9:30**. That morning the heating is serviced at home, 9–11. One of them has to move." }] },
	{ key: "fridge", real: "http", agent: "scout" },
	{ key: "mqtt", type: "mqtt", about: "the house's sensors", agent: "watchdog", event: "message", payload: { topic: "home/washer/power", value: "0.4" },
		said: [{ text: "The washing machine is done: it draws **0.4 W**, down from 2 kW an hour ago. Hang it up." }] },
	{ key: "solar", type: "modbus", about: "the solar inverter", agent: "watchdog", event: "changed", payload: { name: "house battery", value: 100, previous: 96 },
		said: [{ tools: [{ name: "bash", args: { command: ": home start dishwasher" } }] }, { tools: [{ name: "bash", args: { command: ": home charge car" } }] }, { text: "**The house battery is full**, and the sun is still up.\n\n![The battery today](chart-solar.png)\n\nI started the dishwasher, and the car is charging." }] },
	{ key: "serial", type: "serial", about: "the soil sensor", agent: "watchdog", event: "line", payload: { port: "/dev/tty.usbmodem1101", line: "soil 212", value: "212", previous: "388" },
		said: [{ text: "The basil's soil fell from 388 to **212**. Water it today." }] },
	{ key: "syslog", type: "syslog", about: "the router's log", agent: "ops", event: "line", payload: { host: "router", app: "sshd", severity: "warning", facility: "auth", message: "Failed password for root from 203.0.113.7 port 52211 ssh2", from: "192.168.1.1" },
		said: [{ text: "Somebody is trying **root passwords** on the router, from 203.0.113.7. The router still takes passwords; turn that off:\n\n```bash\nssh admin@192.168.1.1 'uci set dropbear.@dropbear[0].PasswordAuth=off; uci commit'\n```" }] },
	{ key: "front-door", type: "mqtt", about: "the camera at the front door", agent: "watchdog", event: "message", payload: { topic: "cameras/front-door", value: "person" },
		said: [{ tools: [{ name: "bash", args: { command: ": camera snapshot front-door" } }] }, { tools: [{ name: "bash", args: { command: ": home open parcel-box" } }] }, { text: "**A courier is at the front door**, and nobody is home.\n\n![The front door](front-door.jpg)\n\nI opened the parcel box. The parcel is inside, and the box is locked again." }] },
	{ key: "smtp", type: "smtp", about: "mail from the devices", agent: "ops", event: "mail", payload: { from: "nas@home.lan", to: ["pine@home.lan"], subject: "[nas] SMART warning: disk 2", text: "Disk 2 (WD Red 4 TB): 24 reallocated sectors (was 0)." },
		said: [{ text: "Disk 2 of the NAS is starting to fail: **24 reallocated sectors**, none yesterday. The pool survives one disk. Order a new one this week." }] },
	{ key: "ftp", type: "ftp", about: "the office scanner", agent: "postie", event: "upload", payload: { file: "tax-office-2026-11-19.pdf", path: path.join(home, "data", "sources", "ftp", "tax-office-2026-11-19.pdf"), size: 182344, from: "192.168.1.23" },
		said: [{ text: "The tax office confirms your return for 2025: **€1,184.20** come back, paid by early December. Nothing to do." }] },
	{ key: "builds", type: "stream", about: "the CI's builds", agent: "ops", event: "message", payload: { value: "build 812 failed: main, step test" },
		said: [{ tools: [{ name: "read", args: { path: path.join(shop, "test", "cart.test.ts") } }] }, { tools: [{ name: "bash", args: { command: ": npm test" } }] }, { tools: [{ name: "bash", args: { command: ": git push" } }] }, { text: "**Build 813 passed.** Build 812 failed because a coupon from one test was still in the cart in the next. I pushed this fix:\n\n```diff\n+ afterEach(() => cart.clear());\n\n  test(\"the cart sums its items\", () => {\n```" }] },
	{ key: "command", type: "command", about: "df -h /", agent: "ops", event: "changed", payload: { command: "df -h /", code: 0, added: ["/dev/disk3s1  460Gi  419Gi   41Gi  91%  /"], removed: ["/dev/disk3s1  460Gi  401Gi   59Gi  88%  /"] },
		said: [{ text: "The disk is **91 %** full, 18 GB more than yesterday. Most of it is new simulator runtimes in ~/Library/Developer." }] },
	{ key: "presence", type: "presence", about: "phones on the network", agent: "watchdog", event: "arrived", payload: { name: "Robin's iPhone", address: "192.168.1.31", service: "_apple-mobdev2._tcp", awayFor: 32400 },
		said: [{ text: "**Robin is home**, after 9 hours. The heating has been on since 17:30." }] },
	{ key: "system", type: "system", about: "this Mac", agent: "main", event: "woke", payload: null,
		said: [{ text: "Welcome back. While the Mac slept: the washing finished, **#42** waits for your review, and the Fridge 3000 is down to €479." }] },
	{ key: "yours", agent: "main", yours: true },
];
// What the page lists, in its order.
const LISTED = ["shop-mail", "slack", "github", "downloads", "fridge", "front-door", "solar", "yours"];
EVENTS.splice(0, EVENTS.length, ...LISTED.map((key) => EVENTS.find((e) => e.key === key)));
// The shop's own check, which rings on the phone (phone()).
const UPTIME = { key: "uptime", type: "webhook", about: "the shop's uptime check", agent: "main", event: "down", payload: { check: "checkout", status: "failing", since: "14:09", failed: 12 } };
// One agent hears of all of it. (A window with one agent in it is what most owners have, and what is easy to read.)
for (const e of EVENTS) e.agent = "main";

// ---- the model: pine's scripted one, told which script a message means ------------------------------

const JUDGE = /You check whether an AI agent has finished/;
let judged = 0;
const mock = await startMock({
	strip: /<pine-note>[\s\S]*?<\/pine-note>\s*/g,
	promptTokens: (body) => 14000 + 900 * (body.messages?.length ?? 0),
	withoutTools: ({ system, user }) => (JUDGE.test(system) ? (++judged === 1 ? "CONTINUE: the coupon test fails, the coupon is not in yet" : "MET: all 4 tests pass, the coupon one too") : /Shared room/.test(system + user) ? "NO_REPLY" : `SUMMARY-OK chars=${user.length}`),
});
const s = mock.state.scripts;
const ART = path.join(import.meta.dirname, "design");
const art = (name) => fs.readFileSync(path.join(ART, name), "utf8");
s.make = [
	{ tools: [{ name: "create_agent", args: { id: "mrbanks", description: "Keeps the bills", color: "#d4a017", instructions: "You are mrbanks. You keep your owner's bills: what is to be paid, to whom and by when.\nKeep the open ones in TODO.md, one line each.\n" } }] },
	{ text: "**mrbanks** is there. It is in the sidebar; tell it what to watch." },
];
s.teach = [
	{ tools: [{ name: "add_source", args: { name: "scans", type: "folder", description: "the scanner's folder", options: { dir: scans }, note: "A letter was scanned: say what it is, the payment details, and add it to TODO.md." } }] },
	{ tools: [{ name: "edit", args: { path: "AGENTS.md", edits: [] } }] },
	{ text: "Watching `~/Documents/scans`. The job is in my `AGENTS.md`, so I know it whenever I wake." },
];
s.bill = [
	{ tools: [{ name: "bash", args: { command: `mkdir -p pages && pdftoppm -r 40 -png ${scans}/water-bill.pdf pages/water-bill` } }], delayMs: 400 },
	{ tools: [{ name: "read", args: { path: "pages/water-bill-1.png" } }, { name: "read", args: { path: "pages/water-bill-2.png" } }], delayMs: 400 },
	// The pause before this one is where the chapter turns (see hero()).
	{ tools: [{ name: "edit", args: { path: "TODO.md", edits: [{ oldText: "- [ ] Dentist: €86.40 by 4 Dec · ref R-2026-0912\n", newText: "- [ ] Dentist: €86.40 by 4 Dec · ref R-2026-0912\n- [ ] Water, Stadtwerke Musterstadt: €219.41 by 26 Nov · ref WA-2026-104233\n      IBAN DE89 3704 0044 0532 0130 00\n" }] } }], delayMs: 3500 },
	{ text: "A **water bill**, 2 pages.\n\n| To pay | |\n|---|---|\n| Payee | Stadtwerke Musterstadt GmbH |\n| IBAN | DE89 3704 0044 0532 0130 00 |\n| BIC | COBADEFFXXX |\n| Amount | **€219.41** |\n| Due | 26 Nov 2026 |\n| Reference | WA-2026-104233 |\n\nThe prepayment goes up to **€49.00** a month from 15 Dec. Added to `TODO.md`.", chunkDelayMs: 35 },
];
s.checkout = [
	{ tools: [{ name: "read", args: { path: "src/cart.ts" } }] },
	{ tools: [{ name: "write", args: { path: "src/checkout.tsx", content: CHECKOUT } }] },
	{ tools: [{ name: "edit", args: { path: "src/routes.ts", edits: [{ oldText: '  "/cart": "cart",\n', newText: '  "/cart": "cart",\n  "/checkout": "checkout",\n' }] } }] },
	{ tools: [{ name: "bash", args: { command: "npm test" } }] },
	{ text: "The checkout page is in `src/checkout.tsx`, at `/checkout`. It charges the cart's total through Stripe, and the tests pass." },
];
s.applepay = [
	{ tools: [{ name: "write", args: { path: "src/pay/apple.ts", content: APPLE } }] },
	{ tools: [{ name: "edit", args: { path: "src/checkout.tsx", edits: [{ oldText: 'import { stripe } from "./pay/stripe.ts";\n', newText: 'import { stripe } from "./pay/stripe.ts";\nimport { applePay } from "./pay/apple.ts";\n' }, { oldText: "    <Pay total={total}>\n", newText: "    <Pay total={total}>\n      {applePay.available() && <ApplePay onPay={() => applePay.charge(total * 100)} />}\n" }] } }] },
	{ tools: [{ name: "write", args: { path: "test/apple.test.ts", content: APPLE_TEST } }] },
	{ tools: [{ name: "bash", args: { command: "npm test 2>&1 | tail -8" } }] },
	{ tools: [{ name: "bash", args: { command: "git add -A && git commit -qm 'Apple Pay' && git log --oneline -2" } }] },
	{ text: "Apple Pay is in, behind a check for the wallet, with two tests of its own. All 3 tests pass, and it is committed on its branch." },
];
// A command that takes a secret is the owner's to run: the agent hands it over, hears how it went, and goes on.
s.secret = [{ text: "The deploy reads the key from the repository's secrets. The key is yours and I should not see it, so run this, and paste the key when it asks:\n\n```bash\ngh secret set STRIPE_KEY --repo example/shop\n```\n\nI go on when it is set." }];
s.ran = [
	{ tools: [{ name: "edit", args: { path: "README.md", edits: [{ oldText: "The little shop: a cart, a checkout, payments.\n", newText: "The little shop: a cart, a checkout, payments.\n\nThe deploy reads `STRIPE_KEY` from the repository's secrets.\n" }] } }] },
	{ text: "`STRIPE_KEY` is set for example/shop, and I never saw it. The deploy can charge now; I noted in the README where the key comes from." },
];
const steps = (...st) => ({ tools: [{ name: "todo", args: { items: [["Write a test for the coupon", st[0]], ["Take the coupon off the total", st[1]], ["Run all the tests", st[2]]].map(([text, status]) => ({ text, status })) } }] });
s.goal1 = [
	steps("in_progress", "pending", "pending"),
	{ tools: [{ name: "write", args: { path: "test/coupon.test.ts", content: COUPON_TEST } }] },
	steps("done", "in_progress", "pending"),
	{ tools: [{ name: "bash", args: { command: "npm test 2>&1 | tail -4" } }] },
	{ text: "The coupon's test is there, and fails as it should: the cart has no coupon yet. That comes next." },
];
s.goal2 = [
	// The pause before this one is where the chapter turns (see code()).
	{ tools: [{ name: "edit", args: { path: "src/cart.ts", edits: [{ oldText: "  sum() {\n    return this.items.reduce((s, i) => s + i.price * i.qty, 0);\n", newText: "  coupon: 0,\n  sum() {\n    const total = this.items.reduce((s, i) => s + i.price * i.qty, 0);\n    return total * (1 - this.coupon);\n" }] } }], delayMs: 3500 },
	steps("done", "done", "in_progress"),
	{ tools: [{ name: "bash", args: { command: "npm test 2>&1 | tail -4" } }] },
	steps("done", "done", "done"),
	{ tools: [{ name: "bash", args: { command: "git add -A && git commit -qm Coupons && git log --oneline -3" } }] },
	{ text: "All 4 tests pass, the coupon's too: 10% off €24.00 is €21.60. It is committed." },
];
// Pine at work in the owner's own browser, and in another app of the computer. What it does there the site draws
// (site/src/apps.ts), a step for each of these calls; here each is a call that does nothing, and the recording
// names it as the tool it stands for (see finish()).
s.browser = [
	{ tools: [{ name: "bash", args: { command: ": browser browser_navigate shop.example" } }] },
	{ tools: [{ name: "bash", args: { command: ": browser browser_click Add to cart" } }] },
	{ tools: [{ name: "bash", args: { command: ": browser browser_type SPRING10" } }] },
	{ tools: [{ name: "bash", args: { command: ": browser browser_click Pay now" } }] },
	{ text: "**The checkout works.** SPRING10 took €24.00 down to €21.60, and the payment went through.\n\nIt was a test order, so I cancelled it." },
];
s.model = [
	{ tools: [{ name: "bash", args: { command: ": computer app_open Blender" } }] },
	{ tools: [{ name: "bash", args: { command: ": computer app_menu Add a cylinder" } }] },
	{ tools: [{ name: "bash", args: { command: ": computer app_drag Shape the body" } }] },
	{ tools: [{ name: "bash", args: { command: ": computer app_menu Add the handle" } }] },
	{ tools: [{ name: "bash", args: { command: ": computer app_click Glaze it" } }] },
	{ text: "**The mug is modelled**: 8 cm wide, with a handle for three fingers and bare clay at the foot. It is saved as `mug.blend`." },
];
s.price = [{ text: "**The Fridge 3000 is down to €479.** That is under the €500 you set.\n\n![The price since September](chart-price.png)\n\nThe shop has four left. Shall I order one?" }];
s.lease = [
	{ tools: [{ name: "read", args: { path: path.join(downloads, "lease-renewal.txt") } }] },
	{ tools: [{ name: "bash", args: { command: `mkdir -p ${path.join(BASE, "Documents", "Lease")} && mv ${path.join(downloads, "lease-renewal.txt")} ${path.join(BASE, "Documents", "Lease", "2027-lease-renewal.txt")}` } }] },
	{ tools: [{ name: "write", args: { path: "TODO.md", content: "- [ ] Review & sign 2027 lease renewal (€1,060.90/mo, +3%) — due 15 Dec\n" } }] },
	{ text: "**Filed and logged.** Moved to `~/Documents/Lease/2027-lease-renewal.txt` and added a reminder to `TODO.md`.\n\nRent increases 3% to **€1,060.90/mo** from January (3-month notice). Sign and return by **15 December**." },
];
s.yours = [
	{ tools: [{ name: "read", args: { path: path.join(BASE, "Documents", "protocol.pdf") } }] },
	{ tools: [{ name: "bash", args: { command: ": pine add_source heat-pump" } }], delayMs: 1200 },
	{ text: "**Your heat pump is a source now.** I read it once a minute.\n\n![The water's temperature](chart-heat.png)\n\nWhat should I wake up for: a fault, or water that gets too cold?" },
];
// The top of the page: the owner's yes, to the mail and to the mended test.
s.mailSent = [{ tools: [{ name: "bash", args: { command: ": mail send --to lena.brandt@mail.example" } }] }, { text: "**Sent.** Lena knows, and her new mug is packed." }];
s.pushed = [{ tools: [{ name: "bash", args: { command: ": git push" } }] }, { tools: [{ name: "bash", args: { command: ": ci wait 813" } }], delayMs: 1100 }, { text: "**Build 813 passed.** The fix is in main." }];
for (const e of EVENTS) if (e.said) s[`ev_${e.key}`] = s[`ev_${e.key.replaceAll("-", "_")}`] = e.said;
// The launch of a mug: two artboards on the canvas, and the owner's note pinned on one of them.
const LAUNCH = path.join(home, "agents", "main", "designs", "launch");
s.launch = [
	{ tools: [{ name: "write", args: { path: path.join(LAUNCH, "phone.html"), content: art("phone.html") } }] },
	{ tools: [{ name: "write", args: { path: path.join(LAUNCH, "poster.html"), content: art("poster.html") } }] },
	{ tools: [{ name: "design", args: { action: "open", scope: "agent", workspace: "launch", files: ["phone.html", "poster.html"] } }] },
	{ text: "Both are on the canvas: the product page for phones, and an A4 poster. Click anything to change it, or pin a note and I will." },
];
s.launchNote = [
	{ tools: [{ name: "edit", args: { path: path.join(LAUNCH, "poster.html"), edits: [
		{ oldText: "font-size: 56px; font-weight: 600; letter-spacing: -0.03em; line-height: 1;", newText: "font-size: 252px; font-weight: 700; letter-spacing: -0.06em; line-height: 0.8;" },
		{ oldText: "left: 48px; top: 48px;", newText: "left: 34px; top: 56px;" },
		{ oldText: ">Stoneware</h1>", newText: ">Stone<br>ware</h1>" },
	] } }], delayMs: 900 },
	{ text: "The headline runs over two lines now and fills the width." },
];
// The interactive Canvas playground: a collaborative whiteboard with multiple humans (You, Ana, Leo) and agents (main, designer).
s.canvasCreate = [
	{
		tools: [{
			name: "canvas",
			args: {
				action: "create",
				id: "launch-board",
				title: "Launch board",
				html: art("whiteboard.html"),
				state: {
					title: "Stoneware Mug · Launch Flow",
					boxes: [
						{ id: "store", x: 0.21, y: 0.42, title: "Storefront", sub: "Product page & gallery", accent: "#2563eb", by: "main" },
					],
					notes: [],
					arrows: [],
					strokes: [],
				},
				open: true,
			},
		}],
	},
	{ text: "The launch whiteboard is open on Canvas. Draw directly, add notes, or ask the agents to sketch with you." },
];
s.canvasFlow = [
	{
		tools: [{
			name: "canvas",
			args: {
				action: "patch_state",
				id: "launch-board",
				ops: [
					{ op: "push", path: ["boxes"], value: { id: "checkout", x: 0.50, y: 0.42, from: [0.36, 0.24], title: "Checkout", sub: "Stripe + SPRING10", accent: "#10b981", by: "main", action: "Placing Checkout" } },
					{ op: "push", path: ["arrows"], value: { id: "a1", from: [0.31, 0.42], to: [0.40, 0.42], color: "#64748b", lift: 14, by: "main" } },
				],
			},
		}],
		delayMs: 350,
	},
	{
		tools: [{
			name: "canvas",
			args: {
				action: "patch_state",
				id: "launch-board",
				ops: [
					{ op: "push", path: ["boxes"], value: { id: "email", x: 0.79, y: 0.42, from: [0.64, 0.24], title: "Order email", sub: "Receipt & tracking", accent: "#8b5cf6", by: "main", action: "Placing Order email" } },
					{ op: "push", path: ["arrows"], value: { id: "a2", from: [0.60, 0.42], to: [0.69, 0.42], color: "#64748b", lift: 14, by: "main" } },
				],
			},
		}],
		delayMs: 1150,
	},
	{ text: "Mapped **Storefront → Checkout → Order email** on the board with connecting arrows." },
];
s.canvasDesign = [
	{
		tools: [{
			name: "canvas",
			args: {
				action: "patch_state",
				id: "launch-board",
				ops: [
					{
						op: "push",
						path: ["strokes"],
						value: {
							id: "st-ring",
							by: "designer",
							action: "Circling hero",
							dur: 920,
							color: "#f59e0b",
							width: 3,
							pts: [
								[0.115, 0.36], [0.16, 0.315], [0.22, 0.305], [0.285, 0.33],
								[0.315, 0.40], [0.30, 0.48], [0.23, 0.525], [0.145, 0.505],
								[0.105, 0.43], [0.12, 0.365],
							],
						},
					},
				],
			},
		}],
		delayMs: 380,
	},
	{
		tools: [{
			name: "canvas",
			args: {
				action: "patch_state",
				id: "launch-board",
				ops: [
					{ op: "push", path: ["notes"], value: { id: "n-design", x: 0.50, y: 0.74, from: [0.36, 0.86], text: "Warm stone glaze + clean serif", bg: "#ffe4e6", dot: "#f59e0b", rot: 1.4, by: "designer", action: "Adding palette note" } },
				],
			},
		}],
		delayMs: 1150,
	},
	{ text: "Circled the storefront card and added the visual palette note." },
];
// The swarm: the shop's words in twelve languages, a sub-agent for each, side by side on one board.
const EN = { "cart.title": "Your cart", "cart.empty": "Your cart is empty.", "cart.add": "Add to cart", "cart.count": "{count} items", "cart.total": "Total", "checkout.title": "Checkout", "checkout.pay": "Pay now", "checkout.coupon": "Coupon code", "checkout.thanks": "Thank you for your order!" };
const LANGUAGES = [
	["de", "German", ["Dein Warenkorb", "Dein Warenkorb ist leer.", "In den Warenkorb", "{count} Artikel", "Summe", "Kasse", "Jetzt bezahlen", "Gutscheincode", "Danke für deine Bestellung!"]],
	["fr", "French", ["Ton panier", "Ton panier est vide.", "Ajouter au panier", "{count} articles", "Total", "Paiement", "Payer maintenant", "Code promo", "Merci pour ta commande !"]],
	["es", "Spanish", ["Tu carrito", "Tu carrito está vacío.", "Añadir al carrito", "{count} artículos", "Total", "Pago", "Pagar ahora", "Código de descuento", "¡Gracias por tu pedido!"]],
	["it", "Italian", ["Il tuo carrello", "Il tuo carrello è vuoto.", "Aggiungi al carrello", "{count} articoli", "Totale", "Cassa", "Paga ora", "Codice sconto", "Grazie per il tuo ordine!"]],
	["nl", "Dutch", ["Je winkelwagen", "Je winkelwagen is leeg.", "In winkelwagen", "{count} artikelen", "Totaal", "Afrekenen", "Nu betalen", "Kortingscode", "Bedankt voor je bestelling!"]],
	["pl", "Polish", ["Twój koszyk", "Twój koszyk jest pusty.", "Dodaj do koszyka", "Produkty: {count}", "Suma", "Kasa", "Zapłać teraz", "Kod rabatowy", "Dziękujemy za zamówienie!"]],
	["pt", "Portuguese", ["O seu carrinho", "O seu carrinho está vazio.", "Adicionar ao carrinho", "{count} artigos", "Total", "Finalizar compra", "Pagar agora", "Código de desconto", "Obrigado pela sua encomenda!"]],
	["sv", "Swedish", ["Din varukorg", "Din varukorg är tom.", "Lägg i varukorgen", "{count} varor", "Totalt", "Kassa", "Betala nu", "Rabattkod", "Tack för din beställning!"]],
	["cs", "Czech", ["Váš košík", "Váš košík je prázdný.", "Přidat do košíku", "Položky: {count}", "Celkem", "Pokladna", "Zaplatit", "Slevový kód", "Děkujeme za objednávku!"]],
	["tr", "Turkish", ["Sepetiniz", "Sepetiniz boş.", "Sepete ekle", "{count} ürün", "Toplam", "Ödeme", "Şimdi öde", "İndirim kodu", "Siparişiniz için teşekkürler!"]],
	["ja", "Japanese", ["カート", "カートは空です。", "カートに入れる", "{count}点", "合計", "ご購入手続き", "今すぐ支払う", "クーポンコード", "ご注文ありがとうございます！"]],
	["ko", "Korean", ["장바구니", "장바구니가 비어 있습니다.", "장바구니에 담기", "상품 {count}개", "합계", "결제", "지금 결제", "쿠폰 코드", "주문해 주셔서 감사합니다!"]],
];
const SWARM_JOB = "translate the shop into 12 languages: a file locales/<code>.json for each, from locales/en.json";
const taskOf = ([code, name]) => `Translate locales/en.json into ${name} (${code}): write locales/${code}.json.`;
s.lead = [
	{ tools: [{ name: "read", args: { path: "locales/en.json" } }] },
	{ tools: [{ name: "subagent", args: { tasks: LANGUAGES.map(taskOf), note: "The keys stay as they are, in the order of en.json; only the values are translated. {count} stays exactly as it is, where the language puts the number. Talk to the customer the way shops in that language do: informal in German, French, Spanish, Italian, Dutch and Swedish, polite in the others. UTF-8, two spaces of indent." } }] },
	{ text: `The shop speaks **13 languages** now. Each file has the 9 keys of \`en.json\`, in its order, and \`{count}\` in every one.\n\n| Language | File |\n|---|---|\n${LANGUAGES.map(([code, name]) => `| ${name} | \`locales/${code}.json\` |`).join("\n")}`, chunkDelayMs: 25 },
];
// Each sub-agent takes its own time, so that they finish one by one and not all at once.
const SLOW = { de: 5200, fr: 6400, es: 4600, it: 7800, nl: 5800, pl: 8600, pt: 6900, sv: 4300, cs: 9400, tr: 7300, ja: 10200, ko: 8100 };
for (const [code, name, words] of LANGUAGES) {
	const json = `{\n${Object.keys(EN).map((k, i) => `  ${JSON.stringify(k)}: ${JSON.stringify(words[i])}`).join(",\n")}\n}\n`;
	s[`tr_${code}`] = [
		{ tools: [{ name: "read", args: { path: "locales/en.json" } }], delayMs: 500 + (SLOW[code] % 7) * 120 },
		{ tools: [{ name: "write", args: { path: `locales/${code}.json`, content: json } }], delayMs: SLOW[code] },
		{ text: `${name}: \`locales/${code}.json\`, 9 keys, \`{count}\` kept.`, chunkDelayMs: 40 },
	];
}
s.swarmCheck = [
	{ tools: [{ name: "bash", args: { command: `node -e 'const fs=require("fs"),read=(f)=>JSON.parse(fs.readFileSync("locales/"+f,"utf8")),en=Object.keys(read("en.json")).join();for(const f of fs.readdirSync("locales").sort()){const t=read(f);console.log(f.padEnd(8),Object.keys(t).join()===en?"same keys":"KEYS DIFFER",t["cart.count"].includes("{count}")?"{count}":"NO {count}")}'` } }] },
	{ text: "All 12 files are there, each with the 9 keys of `en.json` in its order, and `{count}` in every one. The table names each of them once.\n\nPASS" },
];
// The pace of the model: a short moment before each tool call, and words that come as words do.
for (const script of Object.values(s)) for (const step of script) {
	if (step.tools) step.delayMs ??= 700;
	if (step.text) (step.delayMs ??= 500), (step.chunkDelayMs ??= 60);
}

/** Which script a request is for, by what its last message says. The message itself stays as it came. */
s.post = [{ text: "Here is the launch post:\n\n![The photo for it](mug.jpg)\n\n> **The stoneware mug is here.**\n> Thrown by hand, glazed inside, bare clay at the foot. It holds 300 ml, and no two are alike.\n> In the shop from 4 January, €24.\n\nShort enough for every channel. Say the word and I schedule it for 9:00." }];
s.faster = [{ text: "They load in **0.4 s** now, down from 2.1. Every photo is an AVIF in three sizes, and the phone takes the small one." }];
s.shoot = [{ text: "The shoot takes half a day:\n\n| | |\n|---|---|\n| 9:00 | Window light, mug on stone |\n| 10:30 | Hands, steam, first coffee |\n| 12:00 | The whole shelf |\n\nBring the grey backdrop. It is overcast on **Friday**, which suits it." }];
s.poster = [{ text: "The poster is ready: the mug on stone, one word over it, and the date at the foot." }];
s.lena = [{ text: "Lena has her answer. A new mug goes out with **tomorrow's parcels**, and she keeps the old one." }];
s.week = [{ text: "31 questions this week. Most asked if the mug goes **in the dishwasher**. It does, and the shop should say so." }];
s.working = [{ text: "Done.", delayMs: 120_000 }];
s.quiet = [{ text: "NO_REPLY" }];
s.disk = [{ text: "**1.2 TB** of 4 TB. The renders of last month take 310 GB of it." }];
s.train = [{ text: "Trained on 2,400 photos in 41 minutes. It tells the glazes apart in **97%** of them now." }];
s.backup = [{ text: "The library is backed up: 18,200 photos, 212 GB, and every file was compared." }];
s.mugpage = [{ text: "The mug has its page: one photo, two lines, one button. It is at `/mug`." }];
s.tests = [{ tools: [{ name: "bash", args: { command: "./test-all.sh" } }], delayMs: 500 }, { text: "All **214 tests** pass, in half the time your laptop needs." }];
// The hero: the build's agent mends the test, and the diff grows beside it.
s.heroBuild = [
	{ tools: [{ name: "read", args: { path: path.join(shop, "test", "cart.test.ts") } }], delayMs: 900 },
	{ tools: [{ name: "edit", args: { path: path.join(shop, "test", "cart.test.ts"), edits: [{ oldText: 'import { test } from "node:test";\nimport { cart } from "../src/cart.ts";\n', newText: 'import { afterEach, test } from "node:test";\nimport { cart } from "../src/cart.ts";\n\nafterEach(() => {\n  cart.items.length = 0;\n  cart.coupon = 0;\n});\n' }] } }], delayMs: 1000 },
	{ tools: [{ name: "bash", args: { command: "npm test", cwd: shop } }], delayMs: 1000 },
	{ text: "Build **812** failed because a coupon from one test was still in the cart in the next.\n\nThe cart is emptied after each test now, and all five pass. Shall I push it?" },
];
// The shared room: two people and their agents on one page.
const PAGE = path.join(home, "agents", "main", "designs", "mug-page");
s.pageBuild = [
	{ tools: [{ name: "write", args: { path: path.join(PAGE, "page.html"), content: art("mug-page.html") } }] },
	{ tools: [{ name: "design", args: { action: "open", scope: "agent", workspace: "mug-page", files: ["page.html"] } }] },
	{ text: "The mug has its page: one photo, two lines, one button." },
];
s.pageWash = [
	{ tools: [{ name: "edit", args: { path: path.join(PAGE, "page.html"), edits: [{ oldText: "<!-- line -->", newText: '<p class="wash">Dishwasher safe</p>' }] } }], delayMs: 500 },
	{ text: "Done. It says *Dishwasher safe* right above the button." },
];
s.pagePhoto = [
	{ tools: [{ name: "edit", args: { path: path.join(PAGE, "page.html"), edits: [{ oldText: "height: 330px;", newText: "height: 470px;" }] } }], delayMs: 500 },
	{ text: "The photo is taller now. You see the whole mug." },
];
s.roomAna = [{ text: "Seven of the last ten asked if it goes **in the dishwasher**. It does." }];
s.alarm = [{ tools: [{ name: "question", args: { question: "The checkout fails since the 14:02 deploy. Roll it back?", options: ["Roll back", "Leave it"] } }] }, { text: "Twelve checks in a row failed. Nobody can pay at the moment." }];
s.rolled = [{ tools: [{ name: "bash", args: { command: "./deploy.sh rollback" } }], delayMs: 400 }, { text: "Rolled back to the build of 11:30. The checkout works again, and no order was lost." }];
const MEANS = [
	// In a shared room the agent that is spoken to answers. The others hear it too, and have nothing to say.
	[/make the photo bigger$/, "pagePhoto"], [/put that above the button$/, "pageWash"],
	[/^\[Shared room[^\n]*you \(designer\) were directly|add visual notes and highlight/i, "canvasDesign"],
	[/Map the checkout and email flow/i, "canvasFlow"],
	[/open a whiteboard canvas/i, "canvasCreate"],
	[/^\[Shared room[^\n]*you \(support\) were directly/, "roomAna"], [/^\[Shared room/, "quiet"],
	[/^how much disk is left/, "disk"], [/^train the model/, "train"], [/^back up the photo/, "backup"], [/^build the mug page/, "mugpage"], [/^make a page for the mug/, "pageBuild"], [/^run all the tests/, "tests"],
	[/^keep working:/, "working"],
	[/^write the launch post/, "post"], [/^plan the photo shoot/, "shoot"], [/^make the poster/, "poster"], [/^answer Lena/, "lena"], [/^what did customers ask/, "week"], [/^make the images load faster/, "faster"],
	[/"uptime" \(/, "alarm"],
	[/^Check the answer below before the one who asked for it relies on it/, "swarmCheck"],
	[/^translate the shop into 12 languages/, "lead"],
	...LANGUAGES.map(([code, name]) => [new RegExp(`^Translate locales/en\\.json into ${name} \\(${code}\\)`), `tr_${code}`]),
	[/^new agent: mrbanks/, "make"], [/^watch ~\/Documents\/scans/, "teach"], [/water-bill\.pdf/, "bill"],
	[/^design the launch of the mug/, "launch"], [/much bigger, over two lines/, "launchNote"],
	[/^build the checkout page/, "checkout"], [/^add Apple Pay/, "applepay"], [/^the deploy needs my Stripe key/, "secret"], [/ran a command from your answer/, "ran"], [/^test our checkout/, "browser"], [/^model our mug in Blender/, "model"],
	// The goal's first round is asked in other words than the rounds after it.
	[/set this as the goal of this conversation/, "goal1"], [/set a goal for this conversation/, "goal2"],
	[/fridge-3000/, "price"], [/lease-renewal/, "lease"], [/this is the protocol of our heat pump/, "yours"],
	[/Roll back/, "rolled"], [/^yes, send it/, "mailSent"], [/^push it/, "pushed"],
	...EVENTS.filter((e) => e.said).map((e) => [new RegExp(`"${e.key}" \\(|^${e.payload?.text?.slice(0, 20).replace(/[?.*+()[\]]/g, "\\$&")}`), `ev_${e.key}`]),
];

// The shop's page, for the browser, and the page of a shop whose price drops, for the http source.
const fridge = { price: "549.00" };
const pages = http.createServer((req, res) => {
	if (req.url?.startsWith("/fridge-3000")) return res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>Fridge 3000</title><h1>Fridge 3000</h1><p>Price: ${fridge.price} €</p>`);
	res.writeHead(200, { "content-type": "text/html" }).end(CHECKOUT_PAGE);
});
await new Promise((r) => pages.listen(0, "127.0.0.1", r));
const pagePort = pages.address().port;

const freePort = () => new Promise((r) => { const t = http.createServer().listen(0, "127.0.0.1", () => { const p = t.address().port; t.close(() => r(p)); }); });
const asked = [];
const proxy = http.createServer((req, res) => {
	const chunks = [];
	req.on("data", (c) => chunks.push(c));
	req.on("end", () => {
		let body = Buffer.concat(chunks);
		try {
			const json = JSON.parse(body.toString("utf8"));
			// pi hands pictures a tool read back as a message of their own; the scripted model would take it for the owner's next.
			const pictures = (json.messages ?? []).filter((m) => m.role === "user" && /^Attached image\(s\) from tool result/.test(textOf(m.content)));
			if (pictures.length) { json.messages = json.messages.filter((m) => !pictures.includes(m)); body = Buffer.from(JSON.stringify(json)); }
			const last = [...(json.messages ?? [])].reverse().find((m) => m.role === "user");
			// Only a request that offers tools is a turn of an agent's: the others are pine's own (the judge).
			if (last && json.tools?.length) {
				const said = textOf(last.content).replace(/<pine-note>[\s\S]*?<\/pine-note>\s*/g, "").replace(/^\s*\[task from peer [^\]]*\]\s*/, "").trim();
				asked.push(said.slice(0, 200));
				if (process.env.ASKED) console.log("  asked:", JSON.stringify(said.slice(0, 160)), "…", JSON.stringify(said.slice(-300)));
				const ref = (story === "hero" && /"builds" \(/.test(said) ? [null, "heroBuild"] : undefined)?.[1] ?? MEANS.find(([re]) => re.test(said))?.[1];
				if (ref) {
					if (typeof last.content === "string") last.content += ` @@REF:${ref.replaceAll("-", "_")}@@`;
					else last.content.push({ type: "text", text: ` @@REF:${ref.replaceAll("-", "_")}@@` });
					body = Buffer.from(JSON.stringify(json));
				}
			}
		} catch {}
		const to = new URL(mock.baseUrl);
		const fwd = http.request({ host: to.hostname, port: to.port, path: req.url, method: req.method, headers: { ...req.headers, host: to.host, "content-length": body.length } }, (back) => {
			res.writeHead(back.statusCode ?? 502, back.headers);
			back.pipe(res);
		});
		fwd.on("error", () => res.destroy());
		fwd.end(body);
	});
});
await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
const modelUrl = `http://127.0.0.1:${proxy.address().port}${new URL(mock.baseUrl).pathname}`;

// ---- pine's home -------------------------------------------------------------------------------------

/** What a subscription of `agent` to source `key` amounts to (SourceHost.route in pine's src/sources.ts), for a source the script reports for. */
const routeOf = (e) => {
	const what = `${e.type}: ${e.about}`;
	// (The arrangement story shows the list of them: there each goes by its short name.)
	const base = { name: story === "layout" ? e.key : `sub:${e.agent}:${e.key}:${e.key}`, on: [`source/${e.key}/#`], key: "subscription", agent: e.agent, session: e.key, label: `${e.key}: {{topic}}`, trust: "owner" };
	if (e.talks) return { ...base, prompt: "{{payload.text}}", label: `${e.key}: {{payload.name}}`, preface: `[Your owner wrote this to you through "${e.key}" (${what}). Your answer is sent back there, so write it for that reader.]` };
	return { ...base, whole: true, preface: `[You are subscribed to the event source "${e.key}" (${what}), and it has just reported the event below. Act on it as your instructions say. If nothing needs doing, say so in one line.]`, taint: `an event from the source "${e.key}"` };
};
/** The arrangement story has more than one agent: pinning and picking them is what it shows. */
const CREW = [["designer", "Photos, posters, pages", "#e5a373", "DS"], ["support", "Answers the shop's mail", "#e05a4f", "⚡"]];
let apiPort = 0;
async function pineHome() {
	apiPort = await freePort();
	write(path.join(home, "models.json"), JSON.stringify({ providers: { local: { name: "Local", baseUrl: modelUrl, api: "openai-completions", apiKey: "sk-none", models: [{ id: "qwen3-coder", name: "qwen3-coder", contextWindow: 128000, maxTokens: 4096, input: ["text", "image"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }] } } }));
	write(path.join(home, "pine.json"), JSON.stringify({
		http: { host: "127.0.0.1", port: apiPort }, main: "main", defaults: { model: "local/qwen3-coder", mode: "auto" }, security: { askAccess: false }, peers: { visible: false },
		// The swarm is watched in the overview: every agent, and what it works on.
		ui: { view: "overview" },
		// The swarm's dozen sub-agents at once, and the agents that events wake meanwhile.
		limits: { maxConcurrentRuns: 24, maxSubagents: 12 }, mcp: { browser: { pine: "browser" } },
		sources: {
			github: { type: "webhook", open: true, description: "pull requests of example/shop" },
			downloads: { type: "folder", dir: downloads, description: "files dropped in Downloads" },
			fridge: { type: "http", url: `http://127.0.0.1:${pagePort}/fridge-3000`, match: "Price: ([0-9.,]+)", every: "1s", description: "the price of the Fridge 3000" },
		},
		routes: [...EVENTS.filter((e) => e.payload !== undefined), UPTIME].map(routeOf),
	}, null, 2));
	for (const [id, description, color, initials] of [["main", "Your main agent"], ...(story === "layout" ? CREW : [])]) {
		write(path.join(home, "agents", id, "agent.json"), JSON.stringify({ description, ...(color ? { color } : {}), ...(initials ? { initials } : {}) }));
		write(path.join(home, "agents", id, "workspace", "AGENTS.md"), `${description}.\n`);
	}
	// What the agent shows in its answers: pictures that came with an event, and charts (scripts/design/charts.mjs).
	for (const [from, as] of [["broken.jpg", "broken-mug.jpg"], ["door.jpg", "front-door.jpg"], ["mug.jpg"], ...["price", "errors", "solar", "heat"].map((n) => [`chart-${n}.png`])]) fs.copyFileSync(path.join(ART, from), path.join(home, "agents", "main", "workspace", as ?? from));
	fs.copyFileSync(path.join(ART, "mug.jpg"), path.join(photos, "mug.jpg"));
	write(path.join(home, "desktop-data", "prefs.json"), JSON.stringify({ theme: "dark", notify: false, updates: false, bounds: { width: 1280, height: 800 } }));
}

// ---- the app, and what is written down of it ---------------------------------------------------------

let app, page;
/** Everything that happened, with its time: what crossed the bridge (from the main process), and what the owner did. */
let R = [];
/** Pictures the daemon served: the address the page asked for, without what only makes it new -> the file, or the files over time. */
let media = {};
let story = "";
let pictureCount = 0;
const used = new Set();

/** In the main process: every answer to the page and everything sent to it is noted, with its time. */
async function listen() {
	await app.evaluate(({ ipcMain, BrowserWindow }) => {
		const rec = (globalThis.__rec = []);
		const handlers = ipcMain._invokeHandlers;
		if (!handlers?.size) throw new Error("this Electron keeps its handlers elsewhere");
		for (const [channel, fn] of [...handlers]) {
			if (!channel.startsWith("pine:")) continue;
			ipcMain.removeHandler(channel);
			ipcMain.handle(channel, async (e, ...a) => {
				const at = Date.now();
				// (A tab that is let go outside the window is torn off; the window it goes to is the site's to draw.)
				let r = channel === "pine:tab-drag-end" ? a[0]?.outside === true : await fn(e, ...a);
				// (Other pines that run on this computer, or near it, are none of the story's.)
				if (channel === "pine:local-daemons") r = [];
				if (channel === "pine:call" && String(a[1]).startsWith("/peers") && r?.data) {
					if (Array.isArray(r.data.nearby)) r = { ...r, data: { ...r.data, nearby: [] } };
					if (String(a[1]).startsWith("/peers/nearby")) r = { ...r, data: { ...r.data, peers: [] } };
				}
				rec.push({ k: "invoke", ch: channel, at, t: Date.now(), a, r });
				return r;
			});
		}
		const contents = BrowserWindow.getAllWindows()[0].webContents;
		const send = contents.send.bind(contents);
		contents.send = (channel, ...a) => {
			if (String(channel).startsWith("pine:")) rec.push({ k: "send", ch: channel, t: Date.now(), a });
			return send(channel, ...a);
		};
	});
}
const drain = async () => void R.push(...(await app.evaluate(() => globalThis.__rec.splice(0))));
/** Until nothing has crossed the bridge for a while. */
async function quiet(ms = 450, most = 12_000) {
	const from = Date.now();
	let last = from, n = -1;
	for (;;) {
		await drain();
		if (R.length !== n) (n = R.length), (last = Date.now());
		if (Date.now() - last >= ms || Date.now() - from > most) return void (await pictures());
		await sleep(110);
	}
}

/** What an act is done to: the first thing on the page that fits and can be seen. (reel.js finds it the same way.) */
const FIND = (spec) => {
	const re = spec.text ? new RegExp(spec.text) : null;
	const list = [...document.querySelectorAll(spec.sel)].filter((el) => {
		const r = el.getBoundingClientRect();
		return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && (!re || re.test((el.textContent ?? "").trim()));
	});
	return list[spec.last ? list.length - 1 : (spec.nth ?? 0)] ?? null;
};
const note = (k, a) => void R.push({ k, t: Date.now(), a });
async function click(spec, more = {}) {
	const el = (await page.waitForFunction(FIND, spec, { timeout: 30_000 })).asElement();
	if (process.env.TRACE) console.log("  click", JSON.stringify(spec), "->", await el.evaluate((e) => `${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}" at ${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)}`));
	note("act", { do: "click", ...spec, ...more });
	await (more.twice ? el.dblclick() : el.click());
	await sleep(350);
}
const COMPOSER = { sel: "[data-slot=composer] textarea" };
/** A click at a place in what is found (shares of its width and height), on whatever lies on top there. */
async function clickAt(spec, at) {
	const box = await (await page.waitForFunction(FIND, spec, { timeout: 30_000 })).asElement().boundingBox();
	note("act", { do: "click", ...spec, at });
	await page.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1]);
	await sleep(350);
}
/** The edge between the conversation and the panel beside it moves: `steps` of 100 pixels to the left. */
async function widen(steps, told = true) {
	if (told) note("act", { do: "widen", steps });
	const edge = page.locator("[data-slot=dock-edge]").last();
	for (let i = 0; i < steps; i++) await edge.press("Shift+ArrowLeft");
	await sleep(300);
}
/** The owner writes a message and sends it. */
async function tell(text) {
	await page.waitForFunction(FIND, COMPOSER, { timeout: 30_000 });
	note("act", { do: "type", ...COMPOSER, value: text });
	await page.fill(COMPOSER.sel, text);
	await sleep(120);
	note("act", { do: "key", key: "Enter" });
	await page.keyboard.press("Enter");
}
/** Something a menu of the app does (its menu bar is not in the window). */
async function menu(command, { wide = 0 } = {}) {
	note("act", { do: "menu", command, ...(wide ? { wide } : {}) });
	await app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows()[0].webContents.send("pine:menu", c), command);
	await sleep(300);
	if (wide) await widen(wide, false);
}
const api = (method, url, body) => page.evaluate(([m, u, b]) => window.pine.call(m, u, b), [method, url, body]);
const said = (re, timeout = 60_000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector("[data-slot=message-scroller-content]")?.textContent ?? ""), re.source, { timeout });
const sees = (selector, timeout = 30_000) => page.waitForSelector(selector, { timeout });
/** The owner's yes in pine's question. */
const ALLOW = { sel: "[data-slot=dialog-content] button, [data-slot=alert-dialog-content] button, [data-slot=composer-dock] button", text: "^(Allow|Create|Yes|Add)" };
/** Pine asks for less than it used to (an agent in auto makes an agent or adds a source without asking): the yes is given where it is asked for. */
async function allow() {
	const asks = await page.waitForFunction(FIND, ALLOW, { timeout: 2500 }).catch(() => null);
	if (asks) await click(ALLOW);
}
/** What is held is carried to a place in something, or out of the window: by the same events the browser sends (reel.js, drag()). */
async function drag(spec, to) {
	await page.waitForFunction(FIND, spec, { timeout: 30_000 });
	note("act", { do: "drag", ...spec, to });
	const missed = await page.evaluate(async ({ spec, to, find }) => {
		const FIND = new Function(`return (${find})`)();
		const rest = (ms) => new Promise((r) => setTimeout(r, ms));
		const el = FIND(spec);
		const data = new DataTransfer();
		const send = (on, type, at) => on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data, clientX: at.x, clientY: at.y, screenX: at.x, screenY: at.y }));
		const box = el.getBoundingClientRect();
		send(el, "dragstart", { x: box.x + 30, y: box.y + box.height / 2 });
		await rest(250);
		let end = { x: -200, y: -200 };
		data.dropEffect = "none";
		if (!to.out) {
			const target = FIND(to);
			if (!target) return JSON.stringify(to);
			const b = target.getBoundingClientRect(), at = to.at ?? [0.5, 0.5];
			end = { x: b.x + b.width * at[0], y: b.y + b.height * at[1] };
			const on = document.elementFromPoint(end.x, end.y) ?? target;
			send(on, "dragenter", end);
			send(on, "dragover", end);
			await rest(150);
			send(on, "dragover", end);
			await rest(100);
			send(on, "drop", end);
		}
		send(el, "dragend", end);
	}, { spec, to, find: FIND.toString() });
	if (missed) throw new Error(`nothing to drop on: ${missed}`);
	await sleep(500);
}
/** The hand leaves the window. */
const rest = () => note("act", { do: "rest" });
/** What the page says over the window from here on: a caption by its name (site/src/says.ts). */
const say = (id) => note("mark", { say: id });
/** What is on the screen stays for a while. */
const hold = (ms) => note("mark", { hold: ms });
/** With SHOTS=<folder>, a picture of the window at each checkpoint and wherever a story asks for one. */
let shots = 0;
const shot = async (name) => void (process.env.SHOTS && (await page.screenshot({ path: path.join(process.env.SHOTS, `${story}-${String(++shots).padStart(2, "0")}-${name}.png`) })));
/** A part of the story ends here: what plays from a checkpoint plays up to this. */
const end = () => note("mark", { end: true });

/**
 * A place the story can be started from. The app that starts there asks the daemon for everything, as a
 * window that was just opened does, so everything the page ever asked is asked again here and the answers
 * of this moment are in the recording. `setup` is what brings a window that was just opened to what the
 * window in the recording shows by now (which view of the side panel, which file).
 */
async function checkpoint(name, setup = [], { busy = false } = {}) {
	// (While a swarm works nothing is ever quiet: such a checkpoint is taken as things are.)
	if (!busy) await quiet();
	const asked = new Set(R.filter((e) => e.k === "invoke" && e.ch === "pine:call" && e.a[0] === "GET").map((e) => e.a[1]));
	// A conversation the app has just started itself has nothing to ask for, so it never asked for what a window
	// that finds the conversation there asks for: that is what it asked of the agent's first one.
	const sessions = new Set([...asked].map((u) => /^\/agents\/([^/]+)\/.*[?&]session=([a-z0-9_-]+)\b/i.exec(u)).filter(Boolean).map((m) => `${m[1]} ${m[2]}`));
	for (const pair of sessions) {
		const [agent, session] = pair.split(" ");
		if (session === "main") continue;
		for (const what of ["open", "folder", "worktree", "goal", "swarm", "todos", "thinking", "mode", "model", "programs", "boards", "design", "nudge", "bookmarks"]) asked.add(`/agents/${agent}/${what}?session=${session}`);
		asked.add(`/tasks?agent=${agent}&session=${session}&limit=40`);
		for (const u of [...asked]) if (/[?&]session=main\b/.test(u) && (u.startsWith(`/agents/${agent}/`) || u.includes(`agent=${agent}&`))) asked.add(u.replace("session=main", `session=${session}`));
	}
	const urls = [...asked];
	await page.evaluate(async (list) => { await Promise.all(list.map((u) => window.pine.call("GET", u).catch(() => undefined))); }, urls);
	await drain();
	await shot(name);
	note("mark", { checkpoint: name, ...(setup.length ? { setup } : {}) });
	console.log(`  checkpoint ${name} (${urls.length} addresses asked again)`);
}

const pictureKey = (url) => url.replace(/^pine-media:\/\/[^/]*/, "").replace(/([?&])n=\d+&?/, "$1").replace(/[?&]$/, "");
async function fetched(url) {
	return app.evaluate(async ({ net }, u) => {
		const r = await net.fetch(u);
		if (!r.ok) return undefined;
		return { type: r.headers.get("content-type") ?? "image/png", b64: Buffer.from(await r.arrayBuffer()).toString("base64") };
	}, url).catch(() => undefined);
}
const keep = (data) => {
	const ext = /jpe?g/.test(data.type) ? "jpg" : /webp/.test(data.type) ? "webp" : "png";
	const file = `media/${story}-${++pictureCount}.${ext}`;
	write(path.join(out, file), Buffer.from(data.b64, "base64"));
	return file;
};
/** The pictures the page shows from the daemon are kept as files. */
async function pictures() {
	const srcs = await page.evaluate(() => [...new Set([...document.querySelectorAll("img")].map((i) => i.getAttribute("src") ?? "").filter((x) => x.startsWith("pine-media:")))]);
	for (const src of srcs) {
		if (media[pictureKey(src)]) continue;
		const data = await fetched(src);
		if (data) media[pictureKey(src)] = keep(data);
		else console.log("  a picture was not kept:", src);
	}
}
/** The page of a conversation's browser, as the daemon draws it now. */
async function browserFrame(agent, session, tries = 40) {
	const url = `pine-media://daemon/agents/${agent}/browser/frame?session=${encodeURIComponent(session)}&n=1`;
	for (let i = 0; i < tries; i++) {
		const data = await fetched(url);
		if (data && data.b64.length > 4000) return void (media[pictureKey(url)] ??= []).push([Date.now(), keep(data)]);
		await sleep(400);
	}
	console.log("  no picture of the browser");
}

/** The app, on the pine of a home. */
const sides = [];
const opened = (home) => electron.launch({
	executablePath: path.join(desktop, "node_modules", "electron", "dist", "Electron.app", "Contents", "MacOS", "Electron"),
	colorScheme: "dark",
	args: [desktop],
	env: {
		...process.env, PINE_HOME: home, PINE_DESKTOP_DATA: path.join(home, "desktop-data"), PINE_SKIP_DOWNLOADS: "1", PINE_DESKTOP_DEV_URL: "", PINE_DESKTOP_RELEASES: "", PINE_DESKTOP_BACKGROUND: "1",
		// The terminal's shell reads its startup files from here (world() writes them): a prompt that names nobody.
		SHELL: "/bin/zsh", ZDOTDIR: path.join(home, "zsh"), PINE_DESKTOP_STILL_RUNNING_MS: "60000",
		GIT_AUTHOR_NAME: "pine", GIT_AUTHOR_EMAIL: "pine@example.invalid", GIT_COMMITTER_NAME: "pine", GIT_COMMITTER_EMAIL: "pine@example.invalid",
	},
});
async function start(name) {
	story = name;
	R = [];
	media = {};
	pictureCount = 0;
	judged = 0;
	fridge.price = "549.00";
	world();
	await pineHome();
	for (const f of fs.existsSync(path.join(out, "media")) ? fs.readdirSync(path.join(out, "media")) : []) if (f.startsWith(`${name}-`)) fs.rmSync(path.join(out, "media", f));
	app = await opened(home);

	page = await app.firstWindow();
	page.on("pageerror", (e) => console.log("  error in the page:", String(e.message)));
	// Which of the app's files the page loads: only those go to the site.
	page.on("request", (r) => { if (/\/assets\//.test(r.url())) used.add(path.basename(new URL(r.url()).pathname)); });
	await sees("[data-slot=composer] textarea", 90_000);
	const notNow = page.locator("[data-slot=dialog-footer]").getByRole("button", { name: "Not now" });
	if (await notNow.isVisible({ timeout: 2000 }).catch(() => false)) await notNow.click();
	// What pine tells or asks at a start (its own browser, the extension for yours, new views) is answered here,
	// "not now", so that none of it comes up in the middle of a story.
	for (const n of (await api("GET", "/notices"))?.data?.notices ?? []) await api("POST", `/notices/${encodeURIComponent(n.id)}`, { answer: n.kind === "news" ? "seen" : "later" });
	// From here on everything is written down; the page is loaded anew so that its start is in it too.
	await listen();
	await page.reload();
	await sees("[data-slot=composer] textarea", 60_000);
	await page.evaluate(() => performance.setResourceTimingBufferSize(4000));
	await quiet(600);
}

const CALLS = new Map();
/** The recording, as the page that plays it reads it (see site/public/app/reel.js). */
function finish({ feed = false } = {}) {
	R.sort((a, b) => (a.at ?? a.t) - (b.at ?? b.t));
	const first = R.find((e) => e.k === "mark" && e.a.checkpoint);
	if (!first) throw new Error(`${story}: no checkpoint`);
	const rel = (t) => Math.round(t - first.t);
	const pool = [];
	const index = new Map();
	const calls = {};
	const tabs = [];
	const invoke = {};
	const tl = [];
	let state;
	const SHORT = /^GET \/tasks\?limit=1000$/;
	for (const e of R) {
		if (e.k === "invoke" && e.ch === "pine:call") {
			const [method, url, body] = e.a;
			const key = `${method} ${url}`;
			if (key === "POST /ui/tabs") { tabs.push([rel(e.at), { tabs: body.tabs, active: body.active, code: body.code === true }]); continue; }
			if (key === "GET /ui/tabs") { if (e.r?.ok) tabs.push([rel(e.at), e.r.data]); continue; }
			let r = e.r;
			// What was said lately, in every conversation: the page only names conversations by it, and that takes its first words.
			if (SHORT.test(key) && r?.ok && Array.isArray(r.data)) r = { ...r, data: r.data.map((t) => ({ ...t, prompt: String(t.prompt ?? "").slice(0, 100), result: t.result ? String(t.result).slice(0, 100) : t.result })) };
			const text = JSON.stringify(r);
			if (!index.has(text)) (index.set(text, pool.length), pool.push(r));
			(calls[key] ??= []).push([rel(e.at), index.get(text)]);
		} else if (e.k === "invoke" && e.ch === "pine:state") {
			// The page that plays a story has no window of the app's to keep a layout for: it is told its tabs as the web
			// client is, by /ui/tabs (below), and lays itself out as a page of its own does.
			const { windowLayout, chromeLayout, ...rest } = e.r ?? {};
			state = rest;
		} else if (e.k === "invoke" && e.ch === "pine:window-layout") {
			// The app's window says what tabs it has here (it no longer tells pine's /ui/tabs itself): they are the tabs of that moment.
			const l = e.a[0];
			if (l?.tabs) tabs.push([rel(e.at), { tabs: l.tabs, active: l.active ?? 0, code: l.code === true }]);
		} else if (e.k === "invoke") { if (["pine:term-open", "pine:term-run", "pine:pick-folder"].includes(e.ch)) (invoke[e.ch] ??= []).push([rel(e.at), e.r]); }
		else if (e.k === "send") { if (["pine:events", "pine:term-data", "pine:term-exit", "pine:term-run", "pine:init-line"].includes(e.ch) || (["machines", "studio"].includes(story) && e.ch === "pine:service")) tl.push([rel(e.t), "send", e.ch, e.a]); }
		else tl.push([rel(e.t), e.k, e.a]);
	}
	tabs.sort((a, b) => a[0] - b[0]);
	// A conversation that was only just opened is no kept tab until something is said in it: a story that starts in
	// such a one has its tab from the start, or what is said there would be said in the agent's first conversation.
	const opened = tabs.findLast((e) => e[0] <= 0), then = tabs.find((e) => e[0] > 0);
	if (opened && then && then[1].tabs.length > opened[1].tabs.length) tabs.splice(tabs.indexOf(then), 0, [0, { ...then[1], code: opened[1].code }]);
	const data = { name: story, epoch: first.t, state, tl: tl.filter((e) => e[0] >= 0), calls, pool, tabs, invoke, media: Object.fromEntries(Object.entries(media).map(([k, v]) => [k, Array.isArray(v) ? v.map(([t, f]) => [rel(t), f]) : v])) };
	// For a log that never ends: what the sources reported and what the agents did about it, in the order it came.
	if (feed) {
		data.feed = R.filter((e) => e.k === "send" && e.ch === "pine:events").flatMap((e) => e.a[0]).filter((ev) => !/\/(delta|thinking|message)$/.test(ev.topic) && !/^(pine|approval)\//.test(ev.topic));
	}
	// A call that does nothing here (": ...") is written down as what it stands for: another tool's
	// (": computer app_open Blender"), or a command without the colon.
	const STANDS = /^: (browser|computer|pine) (\w+) (.+)$/, plain = (x) => (typeof x === "string" ? x.replace(/^: /, "") : x);
	(function walk(o) {
		if (!o || typeof o !== "object") return;
		for (const key of ["tool", "name"]) {
			if (o[key] !== "bash") continue;
			const said = o.subject ?? o.args?.command ?? o.input?.command ?? "";
			if (!said.startsWith(": ")) continue;
			const m = STANDS.exec(said);
			if (m) o[key] = m[2];
			for (const args of ["args", "input"]) if (o[args]) o[args] = m ? { on: m[3] } : { ...o[args], command: plain(o[args].command) };
			if (o.subject) o.subject = m ? m[3] : plain(o.subject);
			CALLS.set(`${o.task}:${o.call}`, o[key]);
		}
		if (o.phase === "end" && CALLS.has(`${o.task}:${o.call}`)) Object.assign(o, { tool: CALLS.get(`${o.task}:${o.call}`), ...(o.preview !== undefined ? { preview: "done" } : {}) });
		Object.values(o).forEach(walk);
	})(data);
	let text = JSON.stringify(data);
	// Nothing of the person who made the recording is in it.
	const me = os.userInfo();
	for (const [what, as] of [[me.homedir, "/Users/you"], [os.hostname(), "mac"], [os.hostname().replace(/\.local$/, ""), "mac"]]) if (what && what.length > 2) text = text.replaceAll(what, as);
	// The invites of the recording are used up; they are not in it all the same.
	text = text.replace(/#share=[\w.-]+/g, "#share=made-up").replace(/pine:\/\/peer#[\w.:/%-]+/g, "pine://peer#studio.k7Qm2xW9vT4nR8");
	// (What a message is told about its files is for the agent: the window that sent it shows the files themselves.)
	text = text.replace(/("kind":"prompt"[^{}]*?)\\n\\n\[files attached by your owner, [^\]]*\]/g, "$1");
	// (A computer that is paired by a link is named by chance until its owner names it.)
	text = text.replace(/\bpeer-[a-z0-9]{6}\b/g, "studio");
	text = text.replace(/http:\/\/127\.0\.0\.1:\d+\/fridge-3000/g, "https://kitchens.example/fridge-3000");
	// (A room is named after its conversation, and after the computer it is on.)
	text = named(story, text);
	// A checkout's package.json keeps a version pine never bumps (releases take theirs from the commits):
	// the windows say the version of pine's latest release instead.
	text = text.replace(/"version":"(\d+\.\d+\.\d+(?:-next\.\d+)?)"/g, (m, v) => (v === checkoutVersion || v.includes("-next") ? `"version":${JSON.stringify(released)}` : m));
	// (The user's name alone may be a word like any other: it counts where it stands for the user, before an @.)
	const mine = [`${me.username}@`, ...["user.name", "user.email"].map((k) => { try { return execFileSync("git", ["config", "--global", k], { encoding: "utf8" }).trim(); } catch { return ""; } })].filter((x) => x && x.length > 2);
	for (const x of mine) if (text.includes(x)) throw new Error(`${story}: the recording names you (${JSON.stringify(x)}), here: …${text.slice(Math.max(0, text.indexOf(x) - 160), text.indexOf(x) + 80)}…`);
	write(path.join(out, "stories", `${story}.json`), text);
	const marks = tl.filter((e) => e[1] === "mark" && e[2].checkpoint).map((e) => e[2].checkpoint);
	console.log(`${story}: ${Math.round(text.length / 1024)} KB · ${tl.length} entries · ${Object.keys(calls).length} addresses · ${pool.length} answers · ${Object.keys(media).length} pictures · from ${marks.join(", ")}`);
}

async function stop() {
	for (const child of others.splice(0)) child.kill();
	for (const name of await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name)).catch(() => [])) used.add(path.basename(new URL(name).pathname));
	await app.close().catch(() => {});
	await sleep(1500);
}
/** The two people of the shared room are Robin, whose room it is, and Ana. A Mac calls its owner by the
 *  computer's name, with a number that changes while it runs: none of that is in a story. */
function named(story, text) {
	const shared = ["ana", "room", "canvas"].includes(story);
	text = text.replace(/\b[\w-]*mac-?book[\w-]*-\d+/gi, (m) => (!shared ? "mac" : m === m.toLowerCase() ? "robin" : "Robin"));
	if (!shared) return text;
	text = text.replace(/"(who|ownerName|displayName|device|speakerName)":"mac"/g, '"$1":"Robin"')
		.replace(/\bmac's agent/g, "Robin's agent").replace(/(humans: |Guest |Room |\n- )mac\b/g, "$1Robin").replace(/\. mac sent/g, ". Robin sent");
	if (story === "ana") text = text.replace(/"title":"(smugpages|make a page for the mug)"/g, '"title":"The mug page"').replace(/"hostName":"[^"]*"/g, '"hostName":"Robin"').replace(/"displayName":"[^"]*"/g, '"displayName":"Ana"');
	// (The agent that joins the room is the one Ana brings.)
	return text.replace(/\{[^{}]*"kind":"remote-agent"[^{}]*\}/g, (m) => m.replace(/"hostName":"[^"]*"/, '"hostName":"Ana"'));
}
/** What the window shows when something does not come: a picture, and what is on the page. */
async function failed(e) {
	fs.mkdirSync(debug, { recursive: true });
	await page?.screenshot({ path: path.join(debug, `${story}-failed.png`) }).catch(() => {});
	const html = await page?.evaluate(() => document.body.innerHTML).catch(() => "");
	write(path.join(debug, `${story}-failed.html`), html ?? "");
	console.error(e);
	console.error("the model was asked:", asked.slice(-6));
	process.exitCode = 1;
}

// ---- the stories -------------------------------------------------------------------------------------

/** Something said to the agent behind the window, in a conversation of its own (`session`), and answered. */
async function seeded(session, prompt, folder, agent = "main") {
	if (folder) await api("POST", `/agents/${agent}/folder`, { session, folder });
	const r = await api("POST", `/agents/${agent}/prompt`, { prompt, session, wait: true, via: "app" });
	if (r.status && r.status >= 400) throw new Error(`prompt: ${JSON.stringify(r)}`);
}

/** The window is arranged: the rail, a zone in the side bar, a split, a tab that becomes a window. */
async function layout() {
	const ROW = (session) => ({ sel: `[data-slot=sidebar] [draggable=true][data-session=${session}], [data-sidebar] [draggable=true][data-session=${session}]` });
	const TAB = (session) => ({ sel: `[role=tab][data-session=${session}]` });
	const SIDE = { sel: "[data-slot=sidebar-trigger], [data-sidebar=trigger]" };
	const TILE = (name) => ({ sel: `[data-slot=favorites-rail] button[aria-label^="${name}"], aside button[aria-label^="${name}"]` });
	const ZONE = { sel: "[data-section^='zone:']" };
	const TO = (session, at, more = {}) => ({ ...TAB(session), to: { sel: "[data-slot=drop-zones]", at, ...more } });
	const LENS = { sel: "[data-slot=lens-bar]" }, AGENTS = { sel: "[data-slot=agent-picker]" };
	await seeded("sweekasks", "what did customers ask this week?", undefined, "support");
	await seeded("slenamail", "answer Lena, her mug arrived broken", undefined, "support");
	await seeded("sfasterim", "make the images load faster", shop);
	await seeded("sphotosho", "plan the photo shoot", photos, "designer");
	await seeded("sposterxx", "make the poster for the launch", photos, "designer");
	await seeded("slaunchpo", "write the launch post", photos);
	await seeded("scheckout", "build the checkout page", shop);
	// Real worktrees + uncommitted diffs so the sidebar shows branch, worktree icon, and +N -M stats.
	git("add", ".");
	try { git("commit", "-q", "-m", "checkout"); } catch {}
	const wt1 = (await api("POST", "/agents/main/worktree", { session: "scheckout", folder: shop }))?.data;
	if (wt1?.path) {
		write(path.join(wt1.path, "src", "express-pay.ts"), Array.from({ length: 42 }, (_, i) => `export const step${i} = ${i};`).join("\n") + "\n");
		write(path.join(wt1.path, "src", "cart.ts"), "// updated cart totals\nexport const cart = { items: [], coupon: 0, shipping: 0 };\n");
	}
	const wt2 = (await api("POST", "/agents/main/worktree", { session: "sfasterim", folder: shop }))?.data;
	if (wt2?.path) {
		write(path.join(wt2.path, "src", "images.ts"), Array.from({ length: 28 }, (_, i) => `export const size${i} = ${i * 64};`).join("\n") + "\n");
	}
	// One warm amber SHOP zone at top; support, main, and designer stay ungrouped below so dragging into New zone is a clean ~150px upward move.
	const zShop = (await api("POST", "/zones", { action: "add", name: "SHOP", onlyHere: true, items: [{ agent: "main", session: "scheckout" }, { agent: "main", session: "sfasterim" }] }))?.data?.zone;
	const NEW_ZONE = { sel: `[data-slot=zones-stack] > [data-section^='zone:']${zShop ? `:not([data-section='zone:${zShop.id}'])` : ""}` };
	const prevSide = (await api("GET", "/ui/sidebar")).data?.sidebar ?? {};
	await api("POST", "/ui/sidebar", {
		...prevSide,
		colored: {
			...(prevSide.colored ?? {}),
			...(zShop ? { [`zone:${zShop.id}`]: "#e5a94c" } : {}),
		},
		favorites: [
			{ id: "f-main", kind: "agent", agent: "main" },
			{ id: "f-support", kind: "agent", agent: "support" },
			{ id: "f-designer", kind: "agent", agent: "designer" },
			{ id: "f-shop", kind: "folder", folder: shop, code: "SH", color: "#38c7a6" },
			{ id: "f-auto", kind: "view", label: "Automations", icon: "zap", lens: "automations" },
		],
	});
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false, sidebar: true }), [
		{ agent: "main", session: "scheckout" },
		{ agent: "designer", session: "sposterxx" },
	]);
	await page.reload();
	await sees("[role=tab][data-session=scheckout]", 60_000);
	// Kick off two live working turns so pulsing gray dots appear and sposterxx sits above sphotosho.
	await api("POST", "/agents/designer/prompt", { prompt: "keep working: export print-ready CMYK poster", session: "sposterxx", wait: false, via: "app" });
	await api("POST", "/agents/support/prompt", { prompt: "keep working: sync weekly support digest", session: "sweekasks", wait: false, via: "app" });
	await quiet(600);

	// The rail: an agent, another one, a folder, a view. Each click changes what the side bar lists.
	await checkpoint("rail");
	// Finish short background turns right as the rail opens so green finished dots & count badges light up live without adding wait time.
	await api("POST", "/agents/support/prompt", { prompt: "answer Lena, her mug arrived broken", session: "slenamail", wait: false, via: "app" });
	await api("POST", "/agents/main/prompt", { prompt: "make the images load faster", session: "sfasterim", wait: false, via: "app" });
	say("rail"); hold(200);
	await click(SIDE);
	await quiet(); await shot("rail-on"); hold(750);
	say("rail-agent");
	await click(TILE("designer"));
	await quiet(); await shot("rail-designer"); hold(750);
	say("rail-other");
	await click(TILE("support"));
	await quiet(); hold(700);
	say("rail-view");
	await click(TILE("Automations"));
	await quiet(); await shot("rail-automations"); hold(950);

	// The side bar's own two pickers: what it lists, and whose.
	await checkpoint("sidebar", [{ do: "click", ...SIDE }, { do: "click", ...TILE("Automations") }]);
	say("side-view");
	await click(LENS);
	await quiet(500); await shot("lens"); hold(750);
	await click({ sel: "[role=menuitemradio]", text: "^Conversations" });
	await quiet(); hold(200);
	// (The menu stays open when something is picked in it.)
	note("act", { do: "key", key: "Escape" });
	await page.keyboard.press("Escape");
	await quiet(500); hold(450);
	say("side-agent");
	await click(AGENTS);
	await quiet(500); await shot("agents"); hold(750);
	await click({ sel: "[data-slot=agent-option][data-agent=designer]" });
	await quiet(); await shot("picked"); hold(850);
	await click(AGENTS);
	await quiet(500);
	await click({ sel: "[data-slot=agent-option]", text: "^All agents" });
	await quiet(); hold(700);

	// A zone of the side bar, made by dropping a conversation, named, and given one of another agent's.
	await checkpoint("zone", [{ do: "click", ...SIDE }]);
	say("zone"); hold(350);
	await drag(ROW("slenamail"), { sel: "[data-section=new-zone]" });
	await quiet(); hold(500);
	say("zone-name");
	await click({ sel: `${NEW_ZONE.sel} [data-slot=sidebar-group-label]` }, { twice: true });
	const NAME = { sel: "[data-field=rename-zone]" };
	await page.waitForFunction(FIND, NAME, { timeout: 30_000 });
	// (The player answers with what was true nearest in time: what comes next is kept well apart from what was.)
	await sleep(2000);
	note("act", { do: "type", ...NAME, value: "Launch week", quiet: true });
	await page.fill(NAME.sel, "Launch week");
	note("act", { do: "key", key: "Enter" });
	await page.keyboard.press("Enter");
	await quiet(); hold(500);
	say("zone-more");
	await sleep(2500);
	await drag(ROW("sphotosho"), NEW_ZONE);
	await quiet(); await shot("zone-two"); hold(1100);

	// Two more conversations beside the first, each let go at an edge.
	await checkpoint("split", [{ do: "click", ...SIDE }]);
	say("split");
	await click(ROW("slaunchpo"));
	await quiet(); hold(250);
	await drag(TAB("slaunchpo"), TO("slaunchpo", [0.94, 0.5]).to);
	await quiet(); await shot("split-right"); hold(650);
	say("split-more");
	await click(ROW("sphotosho"));
	await quiet(); hold(250);
	await drag(TAB("sphotosho"), TO("sphotosho", [0.5, 0.9], { last: true }).to);
	await quiet(); await shot("split-down"); hold(1000);

	// A tab let go outside the window has a window of its own.
	// Reset cleanly to two side-by-side panes (scheckout + slaunchpo) before window tear-off so the main pane stays steady.
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false, sidebar: true }), [
		{ agent: "main", session: "scheckout" },
		{ agent: "designer", session: "sposterxx" },
		{ agent: "main", session: "slaunchpo" },
	]);
	await page.reload();
	await sees("[role=tab][data-session=slaunchpo]", 60_000);
	await quiet();
	await click(TAB("slaunchpo"));
	await quiet();
	await drag(TAB("slaunchpo"), TO("slaunchpo", [0.94, 0.5]).to);
	await quiet();
	await checkpoint("window", [{ do: "click", ...SIDE }, { do: "click", ...ROW("slaunchpo") }, { do: "drag", ...TO("slaunchpo", [0.94, 0.5]) }]);
	say("window"); hold(300);
	await drag(TAB("slaunchpo"), { out: true });
	rest();
	await quiet(); await shot("torn"); hold(500);
	end();
}

// Two more pines beside the one in the window: the owner's other machine, and a friend's. Each is a daemon of its
// own on a home of its own, and they find each other as real ones do, by an invite.
const TOKEN = "made-up";
/** Ana likes it light: her window is told from the owner's at a glance. */
const LIGHT = "github-light";
/** A pine of its own: its home, its agent, and a way to ask it things. */
async function another(dir, agent, description, more = {}) {
	const port = await freePort();
	const at = path.join(BASE, dir);
	fs.mkdirSync(at, { recursive: true });
	fs.copyFileSync(path.join(home, "models.json"), path.join(at, "models.json"));
	write(path.join(at, "pine.json"), JSON.stringify({ http: { host: "127.0.0.1", port, token: TOKEN }, main: agent, defaults: { model: "local/qwen3-coder", mode: "auto" }, security: { askAccess: false }, peers: { visible: false }, ...more }, null, 2));
	write(path.join(at, "agents", agent, "agent.json"), JSON.stringify({ description }));
	write(path.join(at, "agents", agent, "workspace", "AGENTS.md"), `${description}\n`);
	const child = spawn(process.execPath, [path.join(pine, "bin", "pine.js"), "start", "--home", at], { cwd: at, stdio: ["ignore", fs.openSync(path.join(at, "out.log"), "a"), fs.openSync(path.join(at, "out.log"), "a")], env: { ...process.env, PINE_HOME: at, PINE_SKIP_DOWNLOADS: "1" } });
	others.push(child);
	const ask = async (method, url, body) => {
		const r = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
		const text = await r.text();
		if (!r.ok) throw new Error(`${dir} ${method} ${url}: ${r.status} ${text.slice(0, 300)}`);
		return text ? JSON.parse(text) : undefined;
	};
	await until(() => ask("GET", "/agents").then(() => true, () => false), `${dir} to start`, 60_000);
	return ask;
}
const must = async (method, url, body) => {
	const r = await api(method, url, body);
	if (!r?.ok) throw new Error(`${method} ${url}: ${JSON.stringify(r).slice(0, 400)}`);
	return r.data;
};

/** Who is recorded: the window in front, or a second one beside it (its story follows this one's clock). */
async function beside(name, dir) {
	const main = { app, page, R, media };
	const side = { app: await opened(path.join(BASE, dir)), R: [], media: {} };
	side.page = await side.app.firstWindow();
	const as = async (what) => { ({ app, page, R, media } = side); try { return await what(); } finally { ({ app, page, R, media } = main); } };
	await as(async () => {
		await sees("[data-slot=composer] textarea", 90_000);
		for (const n of (await api("GET", "/notices"))?.data?.notices ?? []) await api("POST", `/notices/${encodeURIComponent(n.id)}`, { answer: n.kind === "news" ? "seen" : "later" });
		await listen();
		await page.reload();
		await sees("[data-slot=composer] textarea", 60_000);
		await quiet(600);
	});
	sides.push({ name, ...side, main });
	return as;
}

/** The owner's other machine: paired by a link, the window switched over to it, and its agent given something to do. Its own window shows it too. */
async function machines() {
	const there = path.join(BASE, ".pine-studio");
	const studio = await another(".pine-studio", "builder", "Builds and tests.");
	write(path.join(there, "agents", "builder", "workspace", "test-all.sh"), "#!/bin/bash\nsleep 1.4\necho \"214 passed\"\n");
	fs.chmodSync(path.join(there, "agents", "builder", "workspace", "test-all.sh"), 0o755);
	write(path.join(there, "desktop-data", "prefs.json"), JSON.stringify({ theme: "dark", notify: false, updates: false, bounds: { width: 1080, height: 720 } }));
	await studio("POST", "/agents/builder/prompt", { prompt: "how much disk is left?", session: "sdiskleft", wait: true, via: "app" });
	await studio("POST", "/agents/builder/prompt", { prompt: "train the model on the new photos", session: "strainmod", wait: true, via: "app" });
	await studio("POST", "/agents/builder/prompt", { prompt: "back up the photo library", session: "sbackupph", wait: true, via: "app" });
	await seeded("sfasterim", "make the images load faster", shop);
	await seeded("slaunchpo", "write the launch post", photos);
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false, sidebar: true }), [{ agent: "main", session: "slaunchpo" }]);
	await page.reload();
	await sees("[role=tab][data-session=slaunchpo]", 60_000);
	await quiet();
	const WHERE = { sel: "[data-slot=service-status]" };
	const ROW = { sel: "[data-slot=sidebar] [data-session=sbackupph], [data-sidebar] [data-session=sbackupph]" };
	const STUDIO = { sel: "[role=menuitem], [role=menuitemradio]", text: "^(studio|peer-)" };
	const on = await beside("studio", ".pine-studio");
	const THERE = [{ do: "click", ...ROW }];
	await on(async () => {
		await click(ROW);
		await quiet(900);
		await checkpoint("pair", THERE);
	});
	const { invite } = await studio("POST", "/peers/invite", { name: "laptop", trust: "owner", agents: ["*"], approval: "auto", files: true });
	const link = invite.link ?? invite.url ?? invite;
	// (It has just started: it takes a moment until it can be found.)
	await sleep(9000);

	await checkpoint("pair");
	say("pair"); hold(200);
	await click(WHERE);
	await quiet(); await shot("menu"); hold(350);
	await click({ sel: "[role=menuitem]", text: "^Pair" });
	await quiet(); await shot("settings"); hold(350);
	const ADD = { sel: "[data-action=pair]" };
	await click(ADD);
	await quiet(500); await shot("add");
	const KIND = await page.waitForFunction(FIND, { sel: "[role=menuitem]", text: "computer|Computer" }, { timeout: 1500 }).catch(() => null);
	// (Where phones cannot be paired, as in the player, there is nothing to choose.)
	if (KIND) { await click({ sel: "[role=menuitem]", text: "computer|Computer" }, { maybe: true }); await quiet(500); }
	const LINK = { sel: "[data-slot=dialog-content] input" };
	await page.waitForFunction(FIND, LINK, { timeout: 30_000 });
	hold(180);
	note("act", { do: "type", ...LINK, value: link });
	await page.fill(LINK.sel, link);
	await shot("link"); hold(220);
	await click({ sel: "[data-slot=dialog-content] button", text: "^Connect$" });
	rest();
	await page.waitForFunction(() => !document.querySelector("[data-slot=dialog-content]"), undefined, { timeout: 60_000 });
	await page.waitForFunction(() => /Online|online|Connected/.test(document.querySelector("main")?.textContent ?? document.body.textContent), undefined, { timeout: 30_000 }).catch(() => {});
	await quiet(900); await shot("paired");
	say("pair-done"); hold(1000);

	const BACK = { sel: "[role=tab][data-active] [data-action=close]" };
	await click(BACK);
	await quiet(); await shot("back");
	await checkpoint("switch");
	await on(() => checkpoint("switch", THERE));
	say("switch"); hold(200);
	await click(WHERE);
	await quiet(); await shot("where"); hold(450);
	await click(STUDIO);
	await page.waitForFunction(FIND, ROW, { timeout: 60_000 });
	await quiet(900);
	say("switch-done"); await shot("switched"); hold(400);
	await click(ROW);
	rest();
	await quiet(900); hold(850);

	await checkpoint("there", [{ do: "click", ...ROW }]);
	await on(() => checkpoint("there", THERE));
	say("there"); hold(150);
	await tell("run all the tests");
	rest();
	await said(/214 tests/);
	await quiet(900); await shot("tested");
	say("there-done"); hold(1300);
	end();
	await on(async () => { await quiet(900); await shot("studio-tested"); });
	await page.evaluate(() => window.pine.use());
	await sleep(500);
}

/** A conversation shared with a friend: two people and their agents work on one page. */
async function room() {
	const INSPECTOR = { sel: "[data-slot=design-panel] button[aria-label*=nspector]" };
	const ana = await another(".pine-ana", "support", "Answers Ana's customers.", { ui: { theme: LIGHT } });
	write(path.join(BASE, ".pine-ana", "desktop-data", "prefs.json"), JSON.stringify({ theme: "light", notify: false, updates: false, bounds: { width: 1080, height: 720 } }));
	fs.mkdirSync(PAGE, { recursive: true });
	fs.copyFileSync(path.join(ART, "mug.jpg"), path.join(PAGE, "mug.jpg"));
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false, sidebar: false }), [{ agent: "main", session: "smugpages" }]);
	await page.reload();
	await sees("[role=tab][data-session=smugpages]", 60_000);
	await quiet();
	await tell("make a page for the mug");
	await said(/one button/);
	await sees("[data-slot=design-panel]", 60_000);
	const open = [...new Set(R.filter((e) => e.k === "invoke" && e.ch === "pine:call" && /^\/agents\/main\/design\?session=s/.test(e.a[1] ?? "")).map((e) => e.a[1]))];
	for (const u of open) await api("GET", u);
	await widen(1);
	// (The canvas has the panel to itself: the page they work on is what this is about.)
	await click(INSPECTOR);
	await quiet(900);
	const as = await beside("ana", ".pine-ana");
	const ROOM = { sel: "[data-live-share] button" };
	const ENTER = [{ do: "click", sel: "[data-slot=sidebar-trigger]", narrow: true }, { do: "click", ...ROOM }];
	// (The link goes nowhere near the clipboard of whoever makes the recording.)
	await page.evaluate(() => { navigator.clipboard.writeText = async () => {}; });

	await checkpoint("share", [{ do: "menu", command: "code-design" }, { do: "widen", steps: 1 }, { do: "click", ...INSPECTOR }]);
	hold(100);
	say("share"); hold(200);
	await click({ sel: "[data-action=share-live]" });
	await quiet(); await shot("share"); hold(350);
	await click({ sel: "[data-slot=popover-content] button", text: "Copy chat link" });
	rest();
	await quiet(); await shot("shared");
	const { link } = R.findLast((e) => e.k === "invoke" && e.a?.[1] === "/shares/invite").r.data;
	hold(200);
	await page.keyboard.press("Escape");
	note("act", { do: "key", key: "Escape" });
	// (The page shows how the link comes to Ana.)
	say("share-sent"); hold(1400);
	const joined = await ana("POST", "/shares/remote/redeem", { link, displayName: "Ana" });
	await quiet();
	await as(async () => {
		await quiet(900); await shot("ana-before");
		await page.waitForFunction(FIND, ROOM, { timeout: 30_000 });
		await click(ROOM);
		await quiet(900);
		// (A room is not among the tabs a window keeps: one that starts here opens it.)
		await checkpoint("share", ENTER);
	});
	say("share-join");
	await quiet(); await shot("joined"); hold(450);
	const ANA_COMPOSER = { sel: "[data-slot=live-share-tab] textarea" };
	const anaTell = async (text) => {
		const ms = Math.min(2000, 950 + Math.min(text.length, 28) * 26);
		await as(async () => {
			await page.waitForFunction(FIND, ANA_COMPOSER, { timeout: 30_000 });
			note("act", { do: "type", ...ANA_COMPOSER, value: text });
			await page.fill(ANA_COMPOSER.sel, text);
		});
		// Hold Robin's timeline while Ana's cursor moves to her composer and types.
		hold(ms);
		await sleep(250);
		await as(async () => {
			note("act", { do: "key", key: "Enter" });
			await page.keyboard.press("Enter");
			rest();
		});
	};
	await anaTell("Lovely! What do customers ask about it? I'll ask my agent.");
	await quiet(900); hold(650);
	await checkpoint("agents", [{ do: "menu", command: "code-design" }, { do: "widen", steps: 1 }, { do: "click", ...INSPECTOR }]);
	await as(() => checkpoint("agents", ENTER));
	say("room-ask"); hold(150);
	await anaTell("@support what do customers ask?");
	await said(/in the dishwasher/);
	await quiet(900); await shot("support"); hold(900);
	say("room-tell");
	await tell("@main put that above the button");
	rest();
	await said(/right above the button/);
	await quiet(900); await shot("wash"); hold(950);
	say("room-more");
	await anaTell("Love it. Can the photo be bigger?");
	await quiet(700); hold(500);
	await tell("@main make the photo bigger");
	rest();
	await said(/photo is taller/);
	await quiet(900); await shot("photo"); say("room-done"); hold(1400);
	end();
}

/** The top of the page, in two turns: a customer writes, and a build fails. Each time an agent is at work before anybody asks, and the owner only says yes. */
async function hero() {
	const PANEL = "[data-slot=code-panel]";
	await seeded("scheckout", "build the checkout page", shop);
	git("add", ".");
	git("commit", "-q", "-m", "checkout");
	await seeded("slaunchpo", "write the launch post", photos);
	await seeded("sfasterim", "make the images load faster", shop);
	git("add", ".");
	try { git("commit", "-q", "-m", "images"); } catch {}
	await api("POST", "/agents/main/folder", { session: "builds", folder: shop });
	const open = async (session) => {
		await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false, sidebar: true }), [{ agent: "main", session }]);
		await page.reload();
		await sees("[data-slot=tab][data-active] >> text=main", 60_000);
		await quiet();
	};
	const happens = async (key) => {
		const e = EVENTS.find((x) => x.key === key);
		const r = await api("POST", "/events", { topic: `source/${key}/${e.event}`, payload: e.payload, trust: "untrusted" });
		if (r.status && r.status >= 400) throw new Error(`event ${key}: ${JSON.stringify(r)}`);
	};

	await open("shop-mail");
	await checkpoint("now-mail");
	say("mail"); hold(150);
	await happens("shop-mail");
	await sleep(1500);
	say("mail-work");
	await said(/Shall I send it/);
	await quiet(700); await shot("mail"); hold(1200);
	say("mail-yes");
	await tell("yes, send it");
	rest();
	await said(/Lena knows/);
	await quiet(700); await shot("mail-sent");
	say("mail-done"); hold(1400);

	note("mark", { fresh: "now-builds" });
	await open("builds");
	await checkpoint("now-builds");
	say("build"); hold(150);
	await happens("builds");
	await sleep(1500);
	say("build-work");
	await said(/Shall I push it/);
	await quiet(700); hold(800);
	say("build-diff");
	await menu("code-changes", { wide: 1 });
	await sees(`${PANEL} [role=option]`);
	await quiet(); hold(250);
	await click({ sel: `${PANEL} [role=option]`, text: "cart\\.test" });
	rest();
	await quiet(900); await shot("builds"); hold(1000);
	await tell("push it");
	rest();
	await said(/fix is in main/);
	await quiet(700); await shot("pushed");
	say("build-done"); hold(1400);
	end();
}

async function code() {
	const PANEL = "[data-slot=code-panel]";
	const TAB = (name) => ({ sel: `${PANEL} [role=tab]`, text: `^${name}` });
	await seeded("scheckout", "build the checkout page", shop);
	git("add", ".");
	git("commit", "-q", "-m", "checkout");
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false, sidebar: false }), [{ agent: "main", session: "scheckout" }]);
	await page.reload();
	await sees("[role=tab][data-session=scheckout]", 60_000);
	await quiet();
	const BASE_OF = { sel: `${PANEL} [data-slot=toggle-group-item]`, text: "^Since base" };
	const OPEN = [{ do: "menu", command: "code-changes" }, { do: "click", ...BASE_OF }];

	// A worktree of its own for the conversation, and Apple Pay in it, committed on its branch.
	await checkpoint("worktree");
	say("tree"); hold(200);
	await click({ sel: "[data-control=checkout]" });
	await quiet();
	hold(350);
	await click({ sel: "[data-action=make-worktree]" });
	await sees("[data-control=checkout][data-mode=worktree]");
	await quiet();
	hold(300);
	await tell("add Apple Pay");
	say("tree-work");
	rest();
	await said(/committed on its branch/);
	await quiet(); await shot("applepay");
	hold(700);

	// What the branch changed, file by file, beside the conversation.
	await checkpoint("changes");
	say("diff");
	await menu("code-changes", { wide: 1 });
	await sees(`${PANEL} [data-slot=toggle-group-item]`);
	await quiet(); hold(200);
	await click(BASE_OF);
	await quiet(); hold(220);
	await click({ sel: `${PANEL} [role=option]`, text: "checkout\\.tsx" });
	rest();
	await quiet(); await shot("diff");
	hold(1200);

	// A goal: the agent keeps a list of steps and goes on, round after round, until the goal is reached.
	await checkpoint("steps", [...OPEN, { do: "widen", steps: 1 }]);
	say("goal");
	// (The list of files again: it grows as the agent works.)
	await click({ sel: `${PANEL} [data-action=back]` });
	await quiet();
	await tell("/goal the coupon works, and all tests pass");
	rest();
	await said(/That comes next/, 90_000);
	// The second round starts with a pause of the model (s.goal2): the chapter turns in it.
	await page.waitForFunction(() => /round 2/.test(document.querySelector("[data-slot=message-scroller-content]")?.textContent ?? ""), undefined, { timeout: 60_000 }).catch(() => console.log("  no line for the second round"));
	await checkpoint("goal", [...OPEN, { do: "widen", steps: 1 }]);
	say("goal-again");
	await page.waitForFunction(() => /goal · met/.test(document.querySelector("[data-slot=message-scroller-content]")?.textContent ?? ""), undefined, { timeout: 90_000 });
	await quiet(); await shot("met");
	say("goal-met"); hold(1200);

	// The branch goes back into main, from the menu under the conversation.
	await checkpoint("merge", [...OPEN, { do: "widen", steps: 1 }]);
	say("merge"); hold(200);
	await click({ sel: "[data-control=checkout]" });
	await sees("[data-action=worktree-merge]");
	await quiet(); await shot("menu");
	hold(450);
	await click({ sel: "[data-action=worktree-merge]" });
	rest();
	await quiet(900); await shot("merged");
	say("merge-done"); hold(1200);
	end();
}

/** What rings on the phone: the shop's checkout fails, the agent asks what to do, and a tap answers it. */
async function phone() {
	await seeded("smugpages", "build the mug page", shop);
	write(path.join(shop, "deploy.sh"), "#!/bin/bash\nsleep 0.8\necho 'live again: the build of 11:30'\n");
	fs.chmodSync(path.join(shop, "deploy.sh"), 0o755);
	await must("POST", "/agents/main/folder", { session: UPTIME.key, folder: shop });
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false }), [{ agent: "main", session: UPTIME.key }]);
	await page.reload();
	await sees("[data-slot=tab][data-active] >> text=main", 60_000);
	await quiet();

	await must("POST", "/events", { topic: `source/${UPTIME.key}/${UPTIME.event}`, payload: UPTIME.payload, trust: "untrusted" });
	const ANSWER = { sel: "[data-slot=questionnaire-choice]", text: "Roll back" };
	await page.waitForFunction(FIND, ANSWER, { timeout: 60_000 });
	await quiet(900); await shot("question");
	// (The page around shows the locked phone first, and the message on it.)
	await checkpoint("alarm");
	say("ask"); hold(750);
	await click(ANSWER);
	hold(220);
	await click({ sel: "[data-slot=composer-dock] button, [data-slot=questionnaire] button, button", text: "^Send$" });
	rest();
	await said(/no order was lost/);
	await quiet(900); await shot("answered");
	say("ask-done"); hold(1600);
	end();
}

/** The canvas: the agent draws two artboards, the owner pins a note on the poster's headline, and the agent changes it. */
async function design() {
	const PANEL = "[data-slot=code-panel]";
	fs.mkdirSync(LAUNCH, { recursive: true });
	fs.copyFileSync(path.join(ART, "mug.jpg"), path.join(LAUNCH, "mug.jpg"));
	await menu("new");
	await sleep(500);
	// (The player starts this story without the side bar: reel.js.)
	const VIEW = [];
	await quiet();

	await checkpoint("draw", VIEW);
	say("draw"); hold(150);
	await tell("design the launch of the mug: a page for phones, and a poster");
	say("draw-work");
	rest();
	await sees("[data-slot=design-panel]", 60_000);
	// (What opened the canvas was an event; a player that asks at that moment is to hear that it is open.)
	const open = [...new Set(R.filter((e) => e.k === "invoke" && e.ch === "pine:call" && /^\/agents\/main\/design\?session=s/.test(e.a[1] ?? "")).map((e) => e.a[1]))];
	for (const u of open) await api("GET", u);
	// (The canvas opens by itself; a player, which has no window that is looked at, is told to open it.)
	note("act", { do: "menu", command: "code-design", wide: 3 });
	await widen(3, false);
	await said(/pin a note and I will/);
	await quiet(900);
	hold(1100);

	await checkpoint("pin", [...VIEW, { do: "menu", command: "code-design" }, { do: "widen", steps: 3 }]);
	say("pin"); hold(150);
	await click({ sel: `${PANEL} [aria-label=Annotate]` });
	await clickAt({ sel: "[data-frame-file='poster.html']" }, [0.2, 0.068]);
	const NOTE = { sel: "textarea[aria-label='Pin note']" };
	await page.waitForFunction(FIND, NOTE, { timeout: 30_000 });
	note("act", { do: "type", ...NOTE, value: "much bigger, over two lines" });
	await page.fill(NOTE.sel, "much bigger, over two lines");
	await click({ sel: `${PANEL} button`, text: "Pin & send" });
	say("pin-work");
	rest();
	await said(/fills the width/);
	await quiet(900); await shot("pinned");
	say("pin-done"); hold(1500);
	end();
}

/** The interactive Canvas playground: collaborative whiteboard with multiple human users (You, Ana, Leo) and agents (main, designer). */
async function canvas() {
	const ana = await another(".pine-ana", "designer", "Visual designer & launch partner.");
	const leo = await another(".pine-studio", "helper", "Product teammate.");
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false, sidebar: false }), [{ agent: "main", session: "sboard001" }]);
	await page.reload();
	await sees("[role=tab][data-session=sboard001]", 60_000);
	await quiet();

	// Share the conversation with Ana and Leo so their real cursors, state patches, and Ana's designer agent all collaborate live.
	const invAna = (await api("POST", "/shares/invite", { agent: "main", session: "sboard001", role: "chat" }))?.data;
	const invLeo = (await api("POST", "/shares/invite", { agent: "main", session: "sboard001", role: "chat" }))?.data;
	const anaShare = await ana("POST", "/shares/remote/redeem", { link: invAna.link, displayName: "Ana" });
	const leoShare = await leo("POST", "/shares/remote/redeem", { link: invLeo.link, displayName: "Leo" });
	const anaId = anaShare.id;
	const leoId = leoShare.id;
	await quiet(600);

	const VIEW = [];
	const clickInCanvas = async (innerSel) => {
		const iframe = page.locator("[data-slot=canvas] iframe").first();
		const target = page.frameLocator("[data-slot=canvas] iframe").first().locator(innerSel).first();
		await target.waitFor({ state: "visible", timeout: 30_000 });
		const fbox = await iframe.boundingBox();
		const tbox = await target.boundingBox();
		const rx = Number(((tbox.x + tbox.width / 2 - fbox.x) / fbox.width).toFixed(4));
		const ry = Number(((tbox.y + tbox.height / 2 - fbox.y) / fbox.height).toFixed(4));
		note("act", { do: "click", sel: "[data-slot=canvas] iframe", at: [rx, ry] });
		await page.mouse.click(tbox.x + tbox.width / 2, tbox.y + tbox.height / 2);
		await sleep(350);
	};
	const strokeInCanvas = async (pts) => {
		const iframe = page.locator("[data-slot=canvas] iframe").first();
		await iframe.waitFor({ state: "visible", timeout: 30_000 });
		const fbox = await iframe.boundingBox();
		note("act", { do: "stroke", sel: "[data-slot=canvas] iframe", pts });
		const toPx = ([rx, ry]) => [fbox.x + fbox.width * rx, fbox.y + fbox.height * ry];
		const [x0, y0] = toPx(pts[0]);
		await page.mouse.move(x0, y0);
		await page.mouse.down();
		for (let i = 1; i < pts.length; i++) {
			const [xi, yi] = toPx(pts[i]);
			await page.mouse.move(xi, yi, { steps: 4 });
			await sleep(60);
		}
		await page.mouse.up();
		await sleep(250);
	};
	const moveGuest = async (who, shareId, pts, label, stepMs = 220) => {
		for (const [x, y] of pts) {
			await who("POST", "/shares/remote/cursor", { id: shareId, surface: "canvas", targetId: "launch-board", x, y, visible: true, label });
			await sleep(stepMs);
		}
	};

	await checkpoint("build", VIEW);
	say("canvas-build"); hold(150);
	await tell("open a whiteboard canvas for our stoneware mug launch");
	say("canvas-ready");
	rest();
	await sees("[data-slot=canvas] iframe", 60_000);
	await sleep(600);
	const openList = [...new Set(R.filter((e) => e.k === "invoke" && e.ch === "pine:call" && /^\/agents\/main\/canvas(\/doc)?\?session=s/.test(e.a[1] ?? "")).map((e) => e.a[1]))];
	for (const u of openList) await api("GET", u);
	note("act", { do: "menu", command: "code-canvas", wide: 3 });
	await widen(3, false);
	await said(/sketch with you/);
	await sleep(300);

	// Owner sketches an underline beneath Storefront while Ana smoothly drags in the first sticky note.
	await Promise.all([
		strokeInCanvas([[0.13, 0.51], [0.18, 0.525], [0.24, 0.515], [0.29, 0.505]]),
		(async () => {
			await sleep(240);
			await ana("POST", "/shares/remote/canvas/patch", {
				shareId: anaId,
				id: "launch-board",
				ops: [{ op: "push", path: ["notes"], value: { id: "n-ana", x: 0.22, y: 0.74, from: [0.10, 0.88], text: "Hero mug photos ready ✓", bg: "#fef3c7", dot: "#ec4899", rot: -1.8, by: "Ana", action: "Adding sticky" } }],
			});
		})(),
	]);
	rest();
	await sleep(1100);
	await quiet(700); await shot("canvas-built");
	hold(900);

	// Refresh canvas GET snapshots at this exact moment so seeking straight to `play` loads the current board state.
	for (const u of openList) await api("GET", u);
	await checkpoint("play", [...VIEW, { do: "menu", command: "code-canvas" }, { do: "widen", steps: 3 }]);
	say("canvas-play"); hold(150);
	await clickInCanvas("[data-ask]");
	say("canvas-agent");
	rest();

	// Simultaneously: main maps the flow, Ana's designer agent circles Storefront & adds palette note, Ana sketches a freehand arrow, and Leo drags in a press-kit note + check stroke.
	await Promise.all([
		said(/connecting arrows/),
		(async () => {
			await sleep(300);
			await ana("POST", "/shares/remote/run-local", { id: anaId, agent: "designer", text: "add visual notes and highlight the storefront on the board", wait: false });
		})(),
		(async () => {
			await sleep(550);
			await ana("POST", "/shares/remote/canvas/patch", {
				shareId: anaId,
				id: "launch-board",
				ops: [
					{
						op: "push",
						path: ["strokes"],
						value: {
							id: "st-ana-arrow",
							by: "Ana",
							action: "Drawing arrow",
							dur: 820,
							color: "#ec4899",
							width: 2.8,
							pts: [[0.30, 0.71], [0.35, 0.66], [0.40, 0.61], [0.44, 0.56], [0.468, 0.522]],
						},
					},
					{
						op: "push",
						path: ["strokes"],
						value: {
							id: "st-ana-head",
							by: "Ana",
							action: "Drawing arrow",
							dur: 320,
							color: "#ec4899",
							width: 2.8,
							pts: [[0.442, 0.534], [0.468, 0.522], [0.462, 0.554]],
						},
					},
				],
			});
		})(),
		(async () => {
			await sleep(850);
			await leo("POST", "/shares/remote/canvas/patch", {
				shareId: leoId,
				id: "launch-board",
				ops: [
					{ op: "push", path: ["notes"], value: { id: "n-leo", x: 0.78, y: 0.74, from: [0.92, 0.88], text: "Ship press kit Friday 9am", bg: "#dbeafe", dot: "#0ea5e9", rot: -1.3, by: "Leo", action: "Adding sticky" } },
				],
			});
			await sleep(900);
			await leo("POST", "/shares/remote/canvas/patch", {
				shareId: leoId,
				id: "launch-board",
				ops: [{
					op: "push",
					path: ["strokes"],
					value: {
						id: "st-leo-check",
						by: "Leo",
						action: "Checking off",
						dur: 560,
						color: "#0ea5e9",
						width: 3,
						pts: [[0.858, 0.36], [0.878, 0.388], [0.892, 0.398], [0.912, 0.362], [0.932, 0.322]],
					},
				}],
			});
		})(),
	]);

	await said(/visual palette note/, 30_000);
	await sleep(1800);
	await quiet(700); await shot("canvas-done");
	say("canvas-done"); hold(1600);
	end();
}

/** Every source wakes an agent, each in a conversation of its own, whose tab is open when it happens. */
async function events() {
	for (const [agent, source] of [["main", "fridge"], ["main", "downloads"]]) {
		const r = await api("POST", `/agents/${agent}/subscribe`, { source, session: source, throttle: "1s" });
		if (r.status && r.status >= 400) throw new Error(`subscribe ${source}: ${JSON.stringify(r)}`);
	}
	await sleep(2500);
	for (const e of EVENTS) {
		const session = e.yours ? "heatpump" : e.key;
		// The window as it is before the event: the conversation the event belongs to, in front, with nothing in it yet.
		// (The window keeps its tabs itself: they are handed to it as the page hands them over, and it is loaded anew.)
		await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false }), [{ agent: e.agent, session }]);
		await page.reload();
		await sees(`[data-slot=tab][data-active] >> text=${e.agent}`, 60_000);
		await checkpoint(`ev-${e.key}`);
		hold(80);
		if (e.yours) {
			// The owner hands over a device's protocol, as a file.
			note("act", { do: "attach", sel: "input[type=file]", name: "protocol.pdf", type: "application/pdf", content: PROTOCOL_PDF });
			await page.locator("input[type=file]").first().setInputFiles(path.join(BASE, "Documents", "protocol.pdf"));
			await sleep(800); hold(350);
			await tell("this is the protocol of our heat pump. can you make an event source for it?");
			await said(/too cold/);
		} else {
			if (e.real === "http") fridge.price = "479.00";
			else if (e.real === "folder") write(path.join(downloads, "lease-renewal.txt"), LEASE);
			else {
				const r = await api("POST", "/events", { topic: `source/${e.key}/${e.event}`, payload: e.payload, trust: e.talks ? "owner" : "untrusted" });
				if (r.status && r.status >= 400) throw new Error(`event ${e.key}: ${JSON.stringify(r)}`);
			}
			const last = (s[e.real ? { http: "price", folder: "lease" }[e.real] : `ev_${e.key}`] ?? []).at(-1)?.text ?? "";
			// The first words of the answer; what follows them is waited for below, until nothing comes any more.
			await said(new RegExp(last.replace(/\*\*|`/g, "").slice(0, 24).replace(/[?.*+()[\]|$^]/g, "\\$&")));
		}
		await quiet(); await shot(e.key);
		say("done"); hold(1600);
		end();
		console.log(`  ${e.key}`);
	}
}

/** Pine at work somewhere else on the computer: a narrow window beside the browser, or beside another app. */
async function away(name, session, prompt, answer) {
	await page.evaluate((tabs) => window.pine.windowLayout({ tabs, active: 0, code: false }), [{ agent: "main", session }]);
	await page.reload();
	await sees("[data-slot=tab][data-active] >> text=main", 60_000);
	await quiet();
	await checkpoint(name);
	say(name); hold(150);
	await tell(prompt);
	rest();
	await said(answer);
	await quiet(900); await shot("done");
	say(`${name}-done`); hold(1400);
	end();
}
const browser = () => away("browse", "checkout", "test our checkout, with the coupon SPRING10", /so I cancelled it/);
const computer = () => away("model", "mug", "model our mug in Blender", /saved as mug\.blend/);

/** Until `test` is true, or say what was waited for. */
async function until(test, what, ms = 60_000) {
	const from = Date.now();
	while (!(await test())) {
		if (Date.now() - from > ms) throw new Error(`waited ${ms / 1000}s for ${what}`);
		await sleep(100);
	}
}

/** A swarm: the job is handed out to a dozen sub-agents on one board, the view shows all of pine at work, and the answer is checked. */
async function swarm() {
	const locales = path.join(shop, "locales");
	write(path.join(locales, "en.json"), `${JSON.stringify(EN, null, 2)}\n`);
	git("add", ".");
	git("commit", "-q", "-m", "the shop's words");
	const wsLocales = path.join(home, "agents", "main", "workspace", "locales");
	const done = () => LANGUAGES.filter(([code]) => fs.existsSync(path.join(locales, `${code}.json`)) || fs.existsSync(path.join(wsLocales, `${code}.json`))).length;

	// The shop's folder, opened for a conversation of the main agent.
	await menu(`folder:${shop}`);
	if (await sees("[data-slot=dialog-title] >> text=Which agent works in", 1500).catch(() => null)) await page.keyboard.press("Enter");
	await sees("[data-slot=tab][data-active] >> text=/shop|new conversa/");
	// The window is the conversation and the overview, which stays open throughout: the side bar is folded
	// away for the overview's room. A window that starts at a chapter is made so too (each checkpoint's setup).
	// (The player puts the side bar away itself: reel.js.)
	const VIEW_TAB = { sel: "[role=tab]", text: "^Views" };
	const VIEW_SPLIT = { do: "drag", ...VIEW_TAB, to: { sel: "[data-slot=drop-zones]", at: [0.94, 0.5] } };
	const VIEW = [{ do: "menu", command: "view" }, VIEW_SPLIT, { do: "widen", steps: 2 }];
	await menu("view");
	await sleep(300);
	await drag(VIEW_TAB, VIEW_SPLIT.to);
	await widen(2);
	await sees("[data-slot=view]", 30_000);
	await quiet();

	await checkpoint("swarm", VIEW);
	say("swarm"); hold(150);
	await tell(`/swarm ${SWARM_JOB}`);
	rest();
	// The lead looks, then hands the job out: the sub-agents start.
	await until(() => asked.some((a) => a.startsWith("Translate locales/en.json into")), "the sub-agents to start");
	await sleep(600);

	await checkpoint("overview", VIEW, { busy: true });
	say("swarm-work");
	await sleep(1800);

	// The board fills: each task done in turn.
	await checkpoint("board", VIEW, { busy: true });
	await until(() => done() === LANGUAGES.length, "every language's file", 90_000);

	// The answer, and pine's check of it by a sub-agent that did none of the work.
	await checkpoint("check", VIEW, { busy: true });
	await said(/speaks 13 languages/, 90_000);
	say("swarm-check");
	await said(/answer was checked/, 90_000);
	await quiet();
	say("swarm-done"); hold(1400);
	end();
}

const STORIES = { hero, layout, code, design, canvas, events, browser, computer, machines, room, phone, swarm };
for (const name of sections) {
	console.log(`recording ${name}`);
	try {
		await start(name);
		await STORIES[name]();
		await drain();
		finish();
		// (Of a story with a second window in it, that one's recording is a story too.)
		for (const w of sides.splice(0)) {
			({ app, page, R, media } = w);
			await quiet(300); await shot(`${w.name}-end`);
			story = w.name;
			finish();
			for (const f of await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name)).catch(() => [])) used.add(path.basename(new URL(f).pathname));
			await app.close().catch(() => {});
			({ app, page, R, media } = w.main);
		}
	} catch (e) {
		await failed(e);
		for (const w of sides.splice(0)) await w.app.close().catch(() => {});
	} finally {
		await stop();
	}
	if (process.exitCode) break;
}

// The page of the app: its index.html with the player in front of it, and of its files those a recording loaded.
if (!process.exitCode) {
	const dist = path.join(desktop, "dist");
	const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
	const names = [...html.matchAll(/\.\/assets\/([^"]+)/g)].map((m) => m[1]);
	const listFile = path.join(out, "assets.json");
	const lists = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, "utf8")) : {};
	const all = new Set(fs.readdirSync(path.join(dist, "assets")));
	// (A file of an earlier build of the app is not one of this build's.)
	for (const name of sections) lists[name] = [...used].filter((f) => all.has(f)).sort();
	// A story recorded before this build loaded its files under that build's names. The page that plays it is
	// this build's, which loads the same files under new names: the file of the same name before its hash.
	const stem = (f) => f.replace(/-[\w-]{8}(\.\w+)$/, "$1");
	for (const name of Object.keys(lists)) lists[name] = [...new Set(lists[name].map((f) => (all.has(f) ? f : ([...all].find((g) => stem(g) === stem(f)) ?? f))))].sort();
	const wantedFiles = new Set([...names, ...Object.values(lists).flat().filter((f) => all.has(f))]);
	fs.rmSync(path.join(out, "assets"), { recursive: true, force: true });
	fs.mkdirSync(path.join(out, "assets"), { recursive: true });
	for (const f of wantedFiles) fs.copyFileSync(path.join(dist, "assets", f), path.join(out, "assets", f));
	// The page of the view's frame (the app's view panel runs a view in it), with its script among the files above.
	// It keeps the recording's time as the page around it does (view-clock.js, beside reel.js).
	write(path.join(out, "view.html"), fs.readFileSync(path.join(dist, "view.html"), "utf8").replace(/(\s*)<script type="module"/, '$1<script src="./view-clock.js"></script>$1<script type="module"'));
	// The page of an artboard's frame (the design pane draws each in one), with its script.
	const artboard = fs.readFileSync(path.join(dist, "design.html"), "utf8");
	write(path.join(out, "design.html"), artboard);
	for (const m of artboard.matchAll(/\.\/assets\/([^"]+)/g)) fs.copyFileSync(path.join(dist, "assets", m[1]), path.join(out, "assets", m[1]));
	write(listFile, JSON.stringify(lists, null, "\t"));
	write(path.join(out, "index.html"), html.replace(/<title>.*?<\/title>/, '<title>Pine</title>\n\t\t<meta name="robots" content="noindex" />').replace(/(\s*)<script type="module"/, '$1<script src="./reel.js"></script>$1<script type="module"'));
	console.log(`the app's page: ${wantedFiles.size} of ${all.size} files`);
}
await mock.close?.().catch(() => {});
proxy.close();
pages.close();
