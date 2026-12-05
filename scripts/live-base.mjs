// Takes what a real pine daemon answers into site/public/app/live-base.json: the settings, themes, views,
// models, sources, skills and the rest that the live window (site/public/app/live.js) answers with. The
// conversations, the agents' work and what moves are live.js's own; this is the part of a pine that only
// has to be right, and is best taken from a pine.
//
//   node scripts/live-base.mjs http://127.0.0.1:7599 <token> <the daemon's home> [<folder shown as ~>]
//
// Run a pine for it on a home of its own (pine init <dir> --offline, a port and a token in its pine.json,
// pine start --home <dir>) with the agents of live.js made (pine agent add, or POST /agents) and a few
// sources added. Paths under the home are written as ~/.pine, those under the last folder as ~.
import fs from "node:fs";
import path from "node:path";

const [base, token, home, tilde = path.dirname(home)] = process.argv.slice(2);
if (!base || !token || !home) throw new Error("node scripts/live-base.mjs <address> <token> <home> [<folder shown as ~>]");
const DIR = path.join(import.meta.dirname, "..", "site", "public", "app");
// The big ones, which the window asks for only when the owner opens them (the manual, the views' code), go into a file of their own.
const LATER = /^GET \/(manual\/chapter|views\/)/;
const ME = "/Users/you";
const get = async (url) => {
	const r = await fetch(base + url, { headers: { authorization: `Bearer ${token}` } });
	const data = await r.json().catch(() => null);
	return { ok: r.ok, status: r.status, data };
};

const STATIC = ["/acp", "/acp/available", "/agents", "/approvals", "/boards", "/chrome", "/decisions", "/extensions", "/extensions/pi", "/git/status", "/manual", "/mcp", "/mcp/states", "/models", "/models/local", "/models/providers", "/models/servers", "/notices", "/overview", "/routes", "/schedules", "/search", "/settings", "/shared", "/skills", "/skills/folders", "/skills/unread", "/sources", "/sources/types", "/status", "/storage", "/storage/trash", "/themes", "/views", "/work", "/home/tree?path="];
const PER_AGENT = ["/detail", "/sessions", "/groups", "/sources?session=main", "/folders", "/model?session=main"];

const out = {};
for (const url of STATIC) out[`GET ${url}`] = await get(url);
const agents = out["GET /agents"].data.map((a) => a.id);
for (const a of agents) for (const u of PER_AGENT) out[`GET /agents/${a}${u}`] = await get(`/agents/${a}${u}`);
for (const v of out["GET /views"].data.views) out[`GET /views/${v.id}`] = await get(`/views/${v.id}`);
const chapters = out["GET /manual"].data ?? [];
for (const c of chapters) out[`GET /manual/chapter?id=${encodeURIComponent(c.id)}`] = await get(`/manual/chapter?id=${encodeURIComponent(c.id)}`);

const real = (p) => fs.realpathSync(p);
const clean = (text) => {
	for (const [from, to] of [[real(home), `${ME}/.pine`], [home, `${ME}/.pine`], [real(tilde), ME], [tilde, ME]]) text = text.split(from).join(to);
	return text;
};
// What the app's main process says of itself (pine:state: the look, the prefs) is not the daemon's: it is kept from the file as it was.
const before = (() => { try { return JSON.parse(fs.readFileSync(path.join(DIR, "live-base.json"), "utf8")); } catch { return {}; } })();
if (before.state) out.state = before.state;
for (const [name, keep] of [["live-base.json", (k) => !LATER.test(k)], ["live-more.json", (k) => LATER.test(k)]]) {
	const text = clean(JSON.stringify(Object.fromEntries(Object.entries(out).filter(([k]) => keep(k)))));
	fs.writeFileSync(path.join(DIR, name), text);
	console.log(`${name}: ${(text.length / 1024).toFixed(0)} KB`);
}
