// Takes the swarm of the recording app/stories/swarm.json (main translates the shop into 12 languages, with
// sub-agents on a board) into site/public/app/live-swarm.json, for the live window's swarm agent: its events in order,
// with their time from the start, and what pine answered for the swarm and the boards while it ran.
//
//   node scripts/live-swarm.mjs
//
// The agent becomes swarm, its conversation "shop" becomes swarm's "main", and the tasks are numbered from 500 on,
// past the live window's own (live.js numbers the swarm's first task 501).
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const story = JSON.parse(fs.readFileSync(path.join(ROOT, "app", "stories", "swarm.json"), "utf8"));
const FROM = 500;

const sends = story.tl.filter((e) => e[1] === "send" && e[2] === "pine:events");
const start = sends[0][0];
const mine = (ev) => ev.topic === "pine/board" || ev.payload?.agent === "main";

const ids = (o) => {
	for (const k of ["task", "root", "parent"]) if (typeof o?.[k] === "number") o[k] += FROM;
	return o;
};
const rename = (text) => text
	.replaceAll("/Users/Shared/dev/shop", "/Users/you/dev/shop")
	.replaceAll("/Users/Shared/.pine", "/Users/you/.pine")
	.replaceAll('"agent":"main"', '"agent":"swarm"')
	.replaceAll("agent/main/", "agent/swarm/")
	.replaceAll("agent:main", "agent:swarm")
	.replaceAll('"session":"shop"', '"session":"main"')
	.replaceAll('"by":"main"', '"by":"swarm"')
	.replaceAll("main leads it", "swarm leads it");

const events = [];
for (const [t, , , args] of sends)
	for (const ev of args[0].filter(mine)) {
		const e = JSON.parse(rename(JSON.stringify(ev)));
		ids(e.payload);
		events.push([t - start, e]);
	}

// What pine answered while it ran: a list of [time from the start, answer], the first one from before it.
const answers = (key) => {
	const list = story.calls[key] ?? [];
	return list.map(([t, n]) => {
		const a = JSON.parse(rename(JSON.stringify(story.pool[n])));
		const fix = (b) => {
			if (!b || typeof b !== "object") return;
			if (Array.isArray(b.runs)) b.runs = b.runs.map((r) => r + FROM);
			if (typeof b.run === "number") b.run += FROM;
			if (typeof b.task === "number" && b.objective) b.task += FROM;
			for (const v of Object.values(b)) if (v && typeof v === "object") fix(v);
		};
		fix(a.data);
		return [Math.max(-1, t - start), a];
	});
};

const done = events.find(([, e]) => e.topic === "agent/swarm/done" && e.payload.task === FROM + 1)[1].payload;
const began = events.find(([, e]) => e.topic === "agent/swarm/started" && e.payload.task === FROM + 1)[1].payload;
const out = {
	prompt: began.prompt,
	answer: done.text,
	stats: done.stats,
	events,
	boards: answers("GET /boards"),
	board: answers("GET /agents/main/boards?session=shop"),
	swarm: answers("GET /agents/main/swarm?session=shop"),
};
const file = path.join(ROOT, "site", "public", "app", "live-swarm.json");
fs.writeFileSync(file, JSON.stringify(out));
console.log(`live-swarm.json: ${events.length} events, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
