# pine-website

The website of [pine](https://github.com/pmndre/pine), served at pine.pmnd.re by Cloudflare Pages.

The sources are in `site/` and built with Vite into the top of the repository (`index.html`,
`privacy/`, `assets/`, `fonts/`, `app/reel.js`), which Pages serves as it is: the Pages project has no build
step of its own. So the built files are committed. Build before you commit:

```bash
npm install
npm run dev      # the sources, http://localhost:5173
npm run build    # the site, into the top of the repository
```

| | |
|---|---|
| `site/index.html` | The page |
| `site/privacy/index.html` | The privacy text of pine's browser extension, at `/privacy/`: the Chrome Web Store listing names it. Keep it true to `extension/PRIVACY.md` in pine |
| `site/src/style.css` | The type, the sections, the frames of the app's windows |
| `site/src/main.ts` | Puts the app's windows in, draws the pointer, keeps the lists beside them in step, picks the download |
| `site/public/app/reel.js` | The player: what the app's page has instead of a daemon, in the recorded windows |
| `site/public/app/live.js` | The live pine: what the app's page has instead of a daemon in the window visitors click through, at the top of the page |
| `site/public/app/live-swarm.json` | The `swarm` recording, made coder's: what its second turn plays (made by `scripts/live-swarm.mjs`) |
| `site/public/app/live/` | The pictures in the live window: the water bill's two pages and the garden camera's frame |
| `site/public/app/live-base.json`, `live-more.json` | What a real pine answered for settings, models, sources, the manual and the views, which live.js answers with (made by `scripts/live-base.mjs`) |
| `site/public/app/view-clock.js` | The recording's clock for the frame the app's view panel runs a view in |
| `site/public/media/` | The product video. The page does not show it now |
| `site/public/review/` | The phone app's video for Apple's review: keep its address |
| `site/public/_headers` | CORS for the app's scripts: the view's frame is sandboxed, so it loads them cross-origin |
| `app/` | The Pine app's page and the recordings it plays (made by the capture) |
| `scripts/capture.mjs` | The capture |

## The windows of the app

They are the Pine app itself. `app/index.html` is the page of pine's `desktop/`, as pine builds it,
and each window on the site is that page in a frame of the window's size (`--w` × `--h` on its element), scaled to its
place. Nothing in it is redrawn or restyled: the colours, the controls, the code pane and the
terminal are the app's own.

What the page does not have here is a daemon. The app talks to the outside through one object,
`window.pine` (the bridge of `desktop/electron/preload.ts`), and `reel.js` is that object: it answers
every call with what a real daemon answered when the session was recorded, sends the daemon's events
as they came then, and does again what the owner did then: it types into the app's input and clicks
the app's buttons. So an answer streams in, a dialog asks, a diff opens, because the app does that.

```bash
npm run capture                # every story
npm run capture -- hero code   # some of them: hero, code, design, events, log, swarm
```

starts the real app (from a pine checkout beside this one, `../pine`, with `desktop/` installed) on a
pine home of its own with pine's scripted model, plays the stories, and writes down everything that
crosses the bridge. It writes `app/stories/<name>.json`, the pictures the daemon served into
`app/media/`, and the app's page with the files it loads into `app/`. It needs a Mac and poppler's
`pdftoppm`, and takes a few minutes. The app's window opens behind your windows. Its folders lie
under /Users/Shared while it runs. Run it again when the app changes, then build.

| Story | What happens in it |
|---|---|
| `hero` | The main agent makes an agent for the bills; the owner tells it what to watch; a letter is scanned; it is on the list |
| `events` | 22 parts, one for each source: an event arrives in a conversation, and its agent answers |
| `log` | The event log, which goes on without end |
| `code` | One conversation in a folder: a worktree, a diff, the terminal, a goal with its steps, the browser |
| `design` | A page for phones and a poster on the canvas; the owner pins a note to the headline and the agent makes it bigger. The files are in `scripts/design/` |
| `swarm` | `/swarm` on the shop: main hands a translation into 12 languages to 12 sub-agents at once on one board, the overview shows them and three other agents that events wake meanwhile, and a sub-agent that did none of it checks the answer |

To record from another pine checkout (a branch in a worktree of its own), name its folder:
`npm run capture -- hero ../pine-next`.

The player keeps the story moving: the capture waits for the app to be quiet before each step, and the player
does not play that wait. Between two things the app does it waits at most 0.6 s, before the hand moves at most
0.2 s, and before a checkpoint not at all. What should stay on the screen to be read is a `hold` in the
capture, and only holds are waited for in full.

A story has checkpoints, places it can be started from: the chapters beside a window, and each
source of the events. To watch one alone, with the player's own pointer:

```
http://localhost:5173/app/index.html#story=code&at=diff
```

On the page a window is an element with `data-reel="<story>"`, and the buttons of its section name the
checkpoints (`data-show`, more than one where a button stands for parts that follow each other). `data-apart`:
its parts are shown one by one, in any order; a window without buttons names them itself (`data-at`).
`data-native`: drawn at its own size, and it can be scrolled. `data-phone`: a phone, without the Mac's window
buttons. `data-fixed`: on a narrow screen it always shows the same part (`--xs`, `--ws` wide) and does not follow
the pointer. A button with `data-hold` pauses it.

What the player could not find in a recording it says in the console (`[reel] …`).

## The live window

The second section, Try it, shows the app too, but it plays no recording. `app/live.html` is the app's page
with `live.js` in place of the player (vite.config.js makes it from `app/index.html`), and `live.js` acts as a
small pine of its own. Its six agents (main, coder, payments, work, watchdog and scout) are made up, and each
conversation is a list of turns: the owner's message or an event, the tool calls, the answer. The first time
a visitor opens a conversation, live.js sends its turns as the daemon's events, so the app draws the work as
it streams in. Then it opens the blocks of tool calls, and the side panel shows the agent's diff or a file
from its folder. Anything a visitor writes gets an answer saying this pine has no model.

The rest of what the app asks for (settings, models, sources, skills, the manual) comes from
`live-base.json` and `live-more.json`, taken from a real pine:

```bash
pine init /tmp/pinehome --offline       # then a port and a token under "http" in its pine.json
pine start --home /tmp/pinehome         # make the agents of live.js and a few sources in it
node scripts/live-base.mjs http://127.0.0.1:<port> <token> /tmp/pinehome
```

The conversations, the agents' colors and the files in their folders are in `live.js` (`WORLD`,
`WORKSPACE`). Clicking an agent in the list beside the window sends `postMessage({ live: "show", agent })`,
and the window posts back which agent is in front. `app/live.html#agent=work` opens the window on one agent.

A tool call can show a picture (`image` in a turn's work, a name in `PICTURES`), and so can a file in an
agent's folder (its value in `WORKSPACE`). The pictures are in `site/public/app/live/`.

Coder's second turn is a `/swarm`. It plays no turn of `live.js` but the `swarm` recording, which
`scripts/live-swarm.mjs` turns into coder's: its events at their times, and what pine answered for the
swarm and the boards meanwhile. When the board is up, the side panel closes and the view panel opens on the
overview, pulled wide enough for the boards. Another agent in front brings the side panel back.

```bash
node scripts/live-swarm.mjs             # after npm run capture -- swarm
```

The page plays only the `events` recording, and the live window the `swarm` one. The capture still makes
`hero`, `code` and `log`, but no window uses them.

## The grid

Every panel has the same width, and every row inside it is a `.g` with the same columns: 12 from
1024 px, 6 from 640 px, 4 below. An element's columns are set inline: `--c` (12), `--cm` (6) and
`--cs` (4), for example `style="--c: 4 / 8; --cm: 1 / -1"`. Vertical sizes are multiples of 8 px.
`.guides` draws the columns with the same grid, so a line is always on an edge.

Fonts: Archivo (variable, width 62–125) and JetBrains Mono, both OFL.
