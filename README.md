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
| `site/src/style.css` | The type, the sections, the frames of the app's windows, the machines |
| `site/src/main.ts` | Puts the app's windows in, lays them on the screens of the machines, draws the pointer, keeps the lists beside them in step, picks the download |
| `site/src/says.ts` | The line over each window that says what happens in it |
| `site/src/apps.ts` | The shop in the browser and the 3D app that Pine works in |
| `scripts/renders/` | The pictures of the machines, and the clip of the mug being modelled |
| `site/public/app/reel.js` | The player: what the app's page has instead of a daemon, in the recorded windows |
| `site/public/app/live.js` | The live pine: what the app's page has instead of a daemon in the window visitors click through ("Try it yourself" under the first window) |
| `site/public/app/live/` | The pictures in the live window: the checkout before and after the fix |
| `site/public/app/live-base.json`, `live-more.json` | What a real pine answered for settings, models, sources, the manual and the views, which live.js answers with (made by `scripts/live-base.mjs`) |
| `site/public/app/view-clock.js` | The recording's clock for the frame the app's view panel runs a view in |
| `site/public/media/` | The product video. The page does not show it now |
| `site/public/review/` | The phone app's video for Apple's review: keep its address |
| `site/public/_headers` | CORS for the app's scripts: the view's frame is sandboxed, so it loads them cross-origin |
| `app/` | The Pine app's page and the recordings it plays (made by the capture) |
| `scripts/capture.mjs` | The capture |
| `scripts/design/` | What the agents in the recordings show: photos, the pages they design, and charts (`charts.mjs` draws them) |

## The windows of the app

They are the Pine app itself. `app/index.html` is the page of pine's `desktop/`, as pine builds it,
and each window on the site is that page in a frame. Nothing in it is redrawn or restyled: the colours, the controls, the code pane and the
terminal are the app's own.

What the page does not have here is a daemon. The app talks to the outside through one object,
`window.pine` (the bridge of `desktop/electron/preload.ts`), and `reel.js` is that object: it answers
every call with what a real daemon answered when the session was recorded, sends the daemon's events
as they came then, and does again what the owner did then: it types into the app's input and clicks
the app's buttons. So an answer streams in, a dialog asks, a diff opens, because the app does that.

```bash
npm run capture                # every story
npm run capture -- layout code   # some of them: hero, events, layout, code, swarm, browser, computer, design, canvas, machines, room, phone
```

starts the real app (from a pine checkout beside this one, `../pine`, with `desktop/` installed) on a
pine home of its own with pine's scripted model, plays the stories, and writes down everything that
crosses the bridge. It writes `app/stories/<name>.json`, the pictures the daemon served into
`app/media/`, and the app's page with the files it loads into `app/`. It needs a Mac and poppler's
`pdftoppm`, and takes a few minutes. The app's window opens behind your windows. Its folders lie
under /Users/Shared while it runs. Run it again when the app changes, then build.

| Story | What happens in it |
|---|---|
| `hero` | The top of the page: a customer's mug arrived broken, then a build fails. The agent does the work, and the owner says yes |
| `events` | Eight parts, one for each source on the page: an event arrives in a conversation, and the agent deals with it and shows what came of it |
| `layout` | Three agents on the favourites rail, the side bar's view and agent pickers, a zone, two splits, and a tab let go outside the window |
| `code` | One conversation: a worktree, its diff, a goal with its steps, the merge |
| `swarm` | `/swarm` on the shop: 12 sub-agents translate it into 12 languages, and one that did none of it checks the answer. It plays after `code` in the same window |
| `browser` | The agent tests the shop's checkout: it buys a mug with a coupon. The capture records only Pine's side: the shop is `site/src/apps.ts`, which does each step when the story reaches it |
| `computer` | The agent models the mug in a 3D app, with the same division of work. The green border and the pill are copies of the ones Pine draws around the screen (`.steer` in `site/src/style.css`) |
| `design` | A page for phones and a poster on the canvas; the owner pins a note to the headline and the agent makes it bigger. The files are in `scripts/design/` |
| `machines` | The laptop is paired with another machine by a link, the window switches over to it, and its agent runs the tests |
| `studio` | The other machine's own window at that time. Recorded together with `machines`, and it keeps to that story's clock |
| `room` | A conversation shared with a guest who brings an agent. Both people and both agents work on one page |
| `ana` | The guest's own window at that time, recorded together with `room` |
| `phone` | The checkout fails, the agent asks, and a tap on the phone answers. The locked phone before it is the page's own (`.lock`) |

There is one agent in these recordings, `main`. That is on purpose: a window with one agent is easy to read. `machines`
and `room` each start a second pine on a throwaway home (`.pine-studio`, `.pine-ana`) and connect to it for real, so they need the
internet: the pines find each other through pine's meeting service.

To record from another pine checkout (a branch in a worktree of its own), name its folder:
`npm run capture -- code ../pine-next`.

The player keeps the story moving: the capture waits for the app to be quiet before each step, and the player
does not play that wait. Between two things the app does it waits at most 0.9 s, before the hand moves at most
0.2 s, and before a checkpoint not at all. What should stay on the screen to be read is a `hold` in the
capture, which is waited for in full.

A `say("name")` in the capture changes the line over the window to that name's text in `says.ts`. A name that ends in
`-done` also brings in the card with the outcome (`data-for="<checkpoint>:done"`). Everything that changes the window at once,
such as a panel that opens or a tab that is dropped, goes through `turn()` in `reel.js`: a still copy of the window fades while its parts move to their new places. (Don't use the browser's view transitions there. Chromium's page crashes when one meets a closing menu.) The player answers
each call with what was recorded nearest in time, so leave two seconds or so between two changes of the same thing in a story.

A call of the agent's that starts with `: ` does nothing and is only shown: `: mail send` appears as `mail send`, and
`: browser browser_click Pay now` as the tool `browser_click`.

`SHOTS=<folder>` saves a picture of the real app at every checkpoint, and `ASKED=1` prints what the scripted model was asked.
Look at the pictures first when a recording is off. What the player could not find in a recording it says in the console (`[reel] …`).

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
and the 3D app stand next to it. `data-guest`: the
story that plays in the second window, the element with `data-seat` in the same section, and `data-late`: the part in which that window only opens
once somebody has joined. A button with `data-hold` pauses it.

## The machines

Computer use, pairing and mobile each show a still from Blender's Cycles with nothing in it but a machine and its shadow.
The background is transparent, so the machine stands on the page itself. Only the screens move: each is the running app,
laid on the glass by a matrix (`GLASS` in `main.ts` has the corners).

```bash
blender -b --factory-startup -P scripts/renders/scene.py -- laptop 256 100   # or pair, phone
node scripts/renders/export.mjs                                              # the clip of the mug being modelled
```

`scene.py` reads `scripts/renders/out/machines.blend`, which isn't in the repository: a scene with the two models below.
It writes `out/<name>.png` and the corners of its screens as `out/<name>.json`. When the camera or a machine has moved,
copy the corners to `GLASS`, and save the picture as `site/public/media/<name>.webp` with a smaller copy, `<name>-s.webp`.

The models are licensed under CC BY 4.0, so the credit in the page's footer has to stay:

- [MacBook Pro M3 16 inch 2024](https://sketchfab.com/3d-models/macbook-pro-m3-16-inch-2024-8e34fc2b303144f78490007d91ff57c4) by jackbaeten, recolored
- [Apple iPhone 16 White 2024](https://sketchfab.com/3d-models/apple-iphone-16-white-2024-daae5f2229924e489599678196ff2379) by UnknownOrigin, recolored

## The live window

"Try it yourself" under the first window opens the app too, but it plays no recording. `app/live.html` is the app's page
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
