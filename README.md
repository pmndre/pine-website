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
| `site/src/style.css` | The type, the sections, the frames of the app's windows, the photos |
| `site/src/main.ts` | Puts the app's windows in, lays them on the screens in the photos, draws the pointer, keeps the lists beside them in step, picks the download |
| `site/src/apps.ts` | The shop in the browser and the 3D app that Pine works in |
| `scripts/renders/` | The three photos: the models, the table, the light |
| `site/public/app/reel.js` | The player: what the app's page has instead of a daemon, in the recorded windows |
| `site/public/app/live.js` | The live pine: what the app's page has instead of a daemon in the window visitors click through, at the top of the page |
| `site/public/app/live/` | The pictures in the live window: the checkout before and after the fix |
| `site/public/app/live-base.json`, `live-more.json` | What a real pine answered for settings, models, sources, the manual and the views, which live.js answers with (made by `scripts/live-base.mjs`) |
| `site/public/app/view-clock.js` | The recording's clock for the frame the app's view panel runs a view in |
| `site/public/media/` | The product video. The page does not show it now |
| `site/public/review/` | The phone app's video for Apple's review: keep its address |
| `site/public/_headers` | CORS for the app's scripts: the view's frame is sandboxed, so it loads them cross-origin |
| `app/` | The Pine app's page and the recordings it plays (made by the capture) |
| `scripts/capture.mjs` | The capture |

## The windows of the app

They are the Pine app itself. `app/index.html` is the page of pine's `desktop/`, as pine builds it,
and each window on the site is that page in a frame, laid on the screen of a device. Nothing in it is redrawn or restyled: the colours, the controls, the code pane and the
terminal are the app's own.

What the page does not have here is a daemon. The app talks to the outside through one object,
`window.pine` (the bridge of `desktop/electron/preload.ts`), and `reel.js` is that object: it answers
every call with what a real daemon answered when the session was recorded, sends the daemon's events
as they came then, and does again what the owner did then: it types into the app's input and clicks
the app's buttons. So an answer streams in, a dialog asks, a diff opens, because the app does that.

```bash
npm run capture                # every story
npm run capture -- layout code   # some of them: layout, code, swarm, browser, computer, design, events, machines, phone
```

starts the real app (from a pine checkout beside this one, `../pine`, with `desktop/` installed) on a
pine home of its own with pine's scripted model, plays the stories, and writes down everything that
crosses the bridge. It writes `app/stories/<name>.json`, the pictures the daemon served into
`app/media/`, and the app's page with the files it loads into `app/`. It needs a Mac and poppler's
`pdftoppm`, and takes a few minutes. The app's window opens behind your windows. Its folders lie
under /Users/Shared while it runs. Run it again when the app changes, then build.

| Story | What happens in it |
|---|---|
| `events` | Eight parts, one for each source on the page: an event arrives in a conversation, and the agent answers |
| `layout` | The favourites rail, a zone in the side bar, two splits, and a tab let go outside the window |
| `code` | One conversation: a worktree, its diff, a goal with its steps, the merge |
| `swarm` | `/swarm` on the shop: 12 sub-agents translate it into 12 languages, and one that did none of it checks the answer. It plays after `code` in the same window |
| `browser` | The agent buys a mug in the shop. The capture records only Pine's side: the shop is `site/src/apps.ts`, which does each step when the story reaches it |
| `computer` | The agent models the mug in a 3D app, with the same division of work |
| `design` | A page for phones and a poster on the canvas; the owner pins a note to the headline and the agent makes it bigger. The files are in `scripts/design/` |
| `machines` | An agent on a paired machine, the window switched over to that machine, and a conversation shared with a guest who brings an agent |
| `ana` | The guest's own window during the shared conversation. Recorded together with `machines`, and it keeps to that story's clock |
| `phone` | The checkout fails, the agent asks, and a tap on the phone answers |

There is one agent in these recordings, `main`. That is on purpose: a window with one agent is easy to read. `machines`
starts two more pines on throwaway homes (`.pine-studio`, `.pine-ana`) and pairs them for real, so it needs the
internet: they find each other through pine's meeting service.

To record from another pine checkout (a branch in a worktree of its own), name its folder:
`npm run capture -- code ../pine-next`.

The player keeps the story moving: the capture waits for the app to be quiet before each step, and the player
does not play that wait. Between two things the app does it waits at most 0.6 s, before the hand moves at most
0.2 s, and before a checkpoint not at all. What should stay on the screen to be read is a `hold` in the
capture, and only holds are waited for in full.

`SHOTS=<folder>` saves a picture of the real app at every checkpoint, and `ASKED=1` prints what the scripted model was asked.
Look at the pictures first when a recording is off.

A story has checkpoints, places it can be started from: the chapters beside a window, and each
source of the events. To watch one alone, with the player's own pointer:

```
http://localhost:5173/app/index.html#story=code&at=changes
```

On the page a window is an element with `data-reel="<story>"`, and the buttons of its section name the
checkpoints (`data-show`, more than one where a button stands for parts that follow each other). `data-apart`:
its parts are shown one by one, in any order; a window without buttons names them itself (`data-at`).
`data-native`: drawn at its own size, and it can be scrolled. `data-phone`: a phone, without the Mac's window
buttons. `data-fixed`: on a narrow screen it always shows the same part (`--xs`, `--ws` wide) and does not follow
the pointer. `data-then`: another story that follows in the same window; its checkpoints are named
`story:checkpoint` in `data-show`. `data-torn`: the conversation that gets a window of its own when its tab is let go
outside (the player loads it with `only=<session>`); after a moment the pointer takes it back. `data-beside`: the browser
and the 3D app stand next to it. `data-guest`: the second laptop belongs to it. A button with `data-hold` pauses it.

## The photos

Computer use, the shared room and the phone are three stills from Blender's Cycles. Only their screens move: each is
the running app, laid on the glass by a matrix (`GLASS` in `main.ts` has the corners).

```bash
node scripts/renders/export.mjs                 # the models, and the clip of the mug being modelled
blender -b --factory-startup -P scripts/renders/scene.py -- desk 320 100   # or room, phone
```

`scene.py` writes `scripts/renders/out/<name>.png` and the corners of its screens as `<name>.json`. When the camera
or a device has moved, copy the corners to `GLASS`, and save the picture as `site/public/media/<name>.webp` with a
half-size copy, `<name>-s.webp`. The devices are our own models, so there is no licence to look after.

What the player could not find in a recording it says in the console (`[reel] …`).

## The live window

The window at the top shows the app too, but it plays no recording. `app/live.html` is the app's page
with `live.js` in place of the player (vite.config.js makes it from `app/index.html`), and `live.js` acts as a
small pine of its own. It has two agents, main and coder, and each conversation is a list of turns: the owner's
message or an event, the tool calls, the answer. Coder's diff is open beside its conversation. Anything a visitor
writes gets an answer saying this pine has no model.

The rest of what the app asks for (settings, models, sources, skills, the manual) comes from
`live-base.json` and `live-more.json`, taken from a real pine:

```bash
pine init /tmp/pinehome --offline       # then a port and a token under "http" in its pine.json
pine start --home /tmp/pinehome         # make the agents of live.js and a few sources in it
node scripts/live-base.mjs http://127.0.0.1:<port> <token> /tmp/pinehome
```

The conversations, the agents' colors and the files in their folders are in `live.js` (`WORLD`, `WORKSPACE`).
`app/live.html#agent=coder` opens the window on one agent.

A tool call can show a picture (`image` in a turn's work, a name in `PICTURES`), and so can a file in an
agent's folder (its value in `WORKSPACE`). The pictures are in `site/public/app/live/`.

Font: Archivo (variable, width 62–125), OFL.
