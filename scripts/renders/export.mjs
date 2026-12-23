// node scripts/renders/export.mjs : the clip of the mug being modelled, which the 3D app on the page shows.
// Writes site/public/media/mug-model.mp4 (needs ffmpeg).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "vite";

const here = import.meta.dirname, out = path.join(here, "out"), root = path.join(here, "..", "..");
const pine = path.resolve(process.env.PINE ?? path.join(root, "..", "pine"))  // (PINE: where the checkout of pine is);
const { chromium } = createRequire(path.join(pine, "package.json"))("playwright-core");
fs.mkdirSync(out, { recursive: true });
const made = await build({ root: here, configFile: false, publicDir: false, logLevel: "warn", build: { write: false, minify: false, lib: { entry: path.join(here, "export.ts"), formats: ["iife"], name: "x" } } });
const code = [made].flat()[0].output[0].code;
const browser = await chromium.launch({ args: ["--use-angle=metal"] });
const page = await browser.newPage();
page.on("pageerror", (e) => { console.error(e); process.exitCode = 1; });
await page.addScriptTag({ content: code });
// (The clip begins with the empty view, before there is a cylinder.)
const W = 480, H = 560, FPS = 30, LONG = 4.9, EMPTY = 0.2, frames = path.join(out, "frames");
fs.rmSync(frames, { recursive: true, force: true });
fs.mkdirSync(frames);
await page.evaluate(([w, h]) => { window.frame = window.viewer(w, h); }, [W, H]);
for (let i = 0; i < LONG * FPS; i++) fs.writeFileSync(path.join(frames, `${String(i).padStart(4, "0")}.jpg`), Buffer.from(await page.evaluate((t) => window.frame(t), i / FPS - EMPTY), "base64"));
await browser.close();
// (A key frame every sixth: the page jumps to the start of a part.)
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(frames, "%04d.jpg"), "-c:v", "libx264", "-crf", "24", "-preset", "slow", "-g", "6", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", path.join(root, "site", "public", "media", "mug-model.mp4")]);
fs.rmSync(frames, { recursive: true });
