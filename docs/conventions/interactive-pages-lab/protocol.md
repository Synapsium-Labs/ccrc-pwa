# The interactive-pages lab: protocol

This folder holds the small pages that measure what a page can do in the console's scripted frame, and the note that says how each
row of the lab is run and where its result goes. The design is `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md`
(§1.3 for what was measured on desktop Chromium, §10 for the lab rows); the plan is
`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`.

Every page here is plain: opened from disk or from any web server it runs the same, and inside the console it runs after you tap Run
scripts. Each prints its own results in one table, one row per probe, written as the page saw it, never as a verdict. The last row
says `done` once every probe has settled; a probe that never answers is written as "no answer within N s" and the page still
reaches done.

## The pages

- [walls.html](walls.html): the walls table and the peer-connection rows (IP-L1). It contacts one public host, the STUN host
  `stun.l.google.com` on port 19302, named by that DNS name; its one network fetch asks the same host over `https`.
- [libraries.html](libraries.html): a three.js scene, a Chart.js bar chart and a Mermaid flowchart (IP-L2).
- [model.html](model.html), with [model.glb](model.glb): three.js loads the small textured model beside it (IP-L2).
- [two-devices.html](two-devices.html): five tick boxes kept with the page's memory (IP-L3).
- [busy-loop.html](busy-loop.html): a page that keeps its own thread busy for 2.5 seconds (IP-L5).
- [flood-strings.html](flood-strings.html) and [flood-objects.html](flood-objects.html): the design's two floods on the console's
  port (IP-L5).

IP-L4's page, the heavy worst-case page (about 7 MiB with its assets), is not here. It is never committed to `main`: it lives only on
a local branch that the AP-R run makes and never pushes.

A session can run the desktop Chromium column itself: `pwa/browser/docs-lab-pages.browser.test.ts`, under `CCRC_MEASURE=1`, opens each
page above in the built console, taps Run scripts, and prints what each table showed. Nothing in CI runs it, because the walls page
contacts a public host and the flood pages are floods.

## The rows

A difference between engines is never a pass. It becomes a gap recorded for that engine.

### IP-L1: the walls, the peer connection, `webrtc 'block'` and the name lookup

What it measures: design §1.3's walls table in WebKit and Firefox; the peer-connection rows; `webrtc 'block'` in every delivery (none,
a nested frame's `csp` attribute, the page's own meta, and both); and the name lookup, shown by a server-reflexive candidate from a
STUN host named by its DNS name. A reflexive candidate that comes back shows that a packet left the frame, reached the host the page
named and was answered, and so that the name was looked up. It does not show that page-chosen data rode in the connection checks or in
the name looked up, which the design measured in Chromium (§1.3); the row records that as not shown.

Needs the operator's phone: yes (WebKit); Firefox on a desktop.

The act: "On your phone, open the walls lab page in the console (Docs, Conventions, interactive-pages-lab, walls), tap Run scripts, wait
until its table says done (the page contacts the public STUN host stun.l.google.com on port 19302, which it names, and its one
fetch asks the same host at https://stun.l.google.com/: the console's walls refuse that fetch, and opened outside the console your
device makes both contacts), and send a screenshot of the table. Then do the same in Firefox on a desktop."

### IP-L2: three drawings and a model

What it measures: a three.js scene page, a Chart.js page and a Mermaid page on the phone, online and then with the page still open
offline; a model page. Narrowed with the design's Offline row: a page is read from the console's server, so it is never opened offline;
the cache rule itself is proved by LIB.4's browser case. Stop then Run scripts redraws from the page already held, with no new page
read. The three drawings are on [libraries.html](libraries.html), the model on [model.html](model.html).

Needs the operator's phone: yes.

The act: "On your phone, open the libraries page and the model page while online and tap Run scripts on each, and say which of the
three drawings and the model appeared. Then, with each page still open, turn on flight mode, tap Stop scripts, tap Run scripts, and say
what appears."

### IP-L3: a save on one device, then the other

What it measures: a save on the desktop, then the phone; a clear on one while the other is open.

Needs the operator's phone: yes, with a desktop.

The act: "On your desktop, open the two-devices lab page, tap Run scripts and tick two boxes. Open it on your phone, tap Run scripts, and
say whether they are ticked. Then, on the phone, press the console's Clear under the page, tick one box on the desktop, and say what
the desktop's bar says."

Clear here is the console's Clear under the page, which forgets what the page keeps on every device; only that clear gives the case
this row measures, a save from a device that was open across a clear. The page's own button, Untick all, saves `undefined`, which
removes its one key: a save like any other, not a clear.

### IP-L4: the worst-case page's time

What it measures: the worst-case page's render time on the phone, by the page's own clock, uncalibrated in WebKit; after a LIB.8 miss,
the largest page the cap admits. Its page is not in this folder: it lives only on the local branch `lab-interactive-pages-worst-case`,
which AP-R makes, and which is never pushed.

Needs the operator's phone: yes.

The act: "On your phone, open the worst-case page on the lab branch (the item gives the link, `?ref=lab-interactive-pages-worst-case`),
tap Run scripts, and wait until it says its memory is full; tap Reload, tap Run scripts again, and send the time it shows. Then press
Clear under the page."

### IP-L5: a busy loop and two floods

What it measures: on the phone, a busy-loop page and §1.3's two flood pages, with the port worker. What counts is whether the console's
own buttons still answered while each page ran. On a desktop the case above prints `LAB-GAP`, the longest pause of a 20 ms timer on the
console's main thread.

Needs the operator's phone: yes.

The act: "On your phone, open each of the three lab pages busy-loop, flood-strings and flood-objects, tap Run scripts, and say whether
the console's own buttons still answered while each ran."

## The results

A difference between engines is a gap recorded for that engine, never a pass. Each cell says what that browser showed, with its version
and the date. The Chromium column is filled from the measured run of the browser case above; the other two are filled by the AP-R run
from what the operator sends.

The Chromium column: measured 2026-12-08 (the run started 08:14 UTC), Chrome 153 (Playwright's `chromium-1243` full desktop build,
headless, WebGL through SwiftShader), by the browser case above in the built console, on a desktop-class Linux box. Each cell is what
the page's table showed. The case was run four times that day by the worker (started at 08:14 UTC, in the 10:30s, in the 12:20s and
at 14:34 UTC) and once more by the review (on the same box, the box's load 12 to 13 at its start), on a box shared with other work.
The rows of IP-L1 to IP-L4 read the same in every run (only a `blob:` address's random id differs). The IP-L5 rows do not: the
console's longest pause and the page's per-call times are one box's readings, they vary several-fold between runs, and each cell gives
the range over the runs that recorded it, naming which.

| Probe group | Desktop Chromium | WebKit on the phone | Firefox on a desktop |
|---|---|---|---|
| IP-L1, the walls rows | As design §1.3's table, but for one row. Work: 2D canvas draw, read back and `toDataURL`; WebGL; WebGL2; `OffscreenCanvas`; `navigator.gpu` present; inline module; `import()` of a `data:` module; classic and module workers from `data:`. Refused, each with its `securitypolicyviolation`: a worker and `import()` from `blob:`; `eval`; `new Function`; WebAssembly compile; `fetch` of `data:` and of `blob:`; `fetch` to the network; `document.cookie` (`SecurityError`). `localStorage` and `sessionStorage` work: the console's own faces answer them (since M2b; §1.3's bare frame threw). **Differs from §1.3:** an import map entry naming a `data:` module, imported by name, was refused (`TypeError`): the console refuses a page's import map whole when an entry names anything but a file beside the page, a listed address or an `https` address, so the name was never mapped. §1.3 measured a bare frame, without the console's build | | |
| IP-L1, peer connection (a): in the page itself, no directive | A server-reflexive candidate came back (2 host, 1 reflexive): a packet reached `stun.l.google.com`, so the name was looked up. Page-chosen data in the checks or the name: not shown | | |
| IP-L1, peer connection (b): nested frame with the `csp` attribute | The same: a reflexive candidate came back; `webrtc 'block'` did not hold | | |
| IP-L1, peer connection (c): the page's own meta | The same: a reflexive candidate came back, with two policy metas in the document; `webrtc 'block'` did not hold | | |
| IP-L1, peer connection (d): nested frame with the `csp` attribute after the meta, both | The same: a reflexive candidate came back; `webrtc 'block'` did not hold | | |
| IP-L2, the three drawings, online | All three drawn: the three.js scene (4 287 pixels of 30 000 drawn), the Chart.js chart (21 377 of 60 000), the Mermaid flowchart (4 nodes) | | |
| IP-L2, the model, online | Loaded by `GLTFLoader` from `model.glb` beside the page: 1 mesh, its embedded 8 by 8 texture arrived, 6 663 pixels of 30 000 drawn | | |
| IP-L2, the three drawings and the model, offline (Stop then Run scripts) | Not run: a phone act | | |
| IP-L3, a save on one device, a clear on the other | One device only: the page had the console's memory, read nothing at the start, and a tick was saved and answered ok. The two-device acts are the phone's | | |
| IP-L4, the worst-case page's time | Not run here: its page is AP-R's | | |
| IP-L5, the busy loop | The page ran its loop for 2 500 ms; the console's 20 ms timer paused at most 39 to 196 ms over five runs (94, 196, 122, 91 ms in the worker's four, 39 ms in the review's). One box's readings, varying about fivefold between runs | | |
| IP-L5, the flood of strings | Ten 200 MiB strings posted on the port, each call 212 to 1 230 ms in the page over the two runs that recorded it (720 to 1 230 ms at 08:14, 212 to 371 ms in the review's); the console's timer paused at most 34 to 291 ms over five runs (101, 92, 291, 118 ms in the worker's four, 34 ms in the review's). One box's readings, varying severalfold between runs | | |
| IP-L5, the flood of objects | Four arrays of 5 000 000 objects posted, each call 1 983 to 8 480 ms in the page over the two runs that recorded it (6 403 to 8 480 ms at 08:14, 1 983 to 2 150 ms in the review's); the console's timer paused at most 36 to 192 ms over five runs (111, 192, 189, 178 ms in the worker's four, 36 ms in the review's). One box's readings, varying severalfold between runs | | |

**Whose refusal the import map row is.** The walls page's "import map entry to a `data:` module" row is refused by the
console's build, not by the browser: the console leaves out a page's import map whole when an entry names a `data:` address,
before the page reaches any engine (pinned by "loader: an import map naming data: is refused" in
`pwa/test/mockup-loader.test.ts`). So it is expected to show refused in WebKit and in Firefox too. Record what it shows; a
refusal there is not an engine gap. Opened outside the console, the same row works.
