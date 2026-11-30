# The rebrand to Overlord, phase 1: notes for the ledger

Run 4395 built phase 1 of `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`: sections 2 and 3, the phase 1
rows of 4.1, and section 7's measurements. That is the in-app brand: the default character, the one wordmark arm, the
lockup, the app's name and title, and the names "The Overlord" and "the Throne Room" in the console's words. It is one
pull request, in `pwa`, `ui` and `shared`, plus one reader in the server (below). This note says:

- what the build made, and where it departed from the brief, each by a slug;
- what was measured in the built page (section 7);
- the mutation rows, and what is known to be left.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger.

This piece adds no dependence on the coding harness: everything it changes is the console's own page, stylesheet and one
server reader.

## What the build made

| Design rule | Where it lives now |
|---|---|
| The default character is the Dark Lord; a stored choice is never overwritten (2.3) | `shared/face.ts#DEFAULT_CHARACTER`; the server's one reader, `CoordStore.faceSettings` in `server/src/coord/store.ts`, reads the seeded row nobody chose (`updatedAt` 0) as the default |
| One wordmark arm, `> Overlord_` (2.1) | `ui/src/primitives/wordmark.tsx`: the `ccrc` and lower-case arms and the `mark` prop are gone; `typed` is the only switch |
| Typing 1.2 s in eight steps once, a 1 s hard-cut blink after it, still under reduced motion (2.1) | `ui/src/primitives/wordmark.css`, unchanged in its timings |
| Typing and blink only on the sign-in and splash screens (2.1) | `pwa/src/components/LoginScreen.tsx` and `pwa/src/face/SplashScreen.tsx` pass `typed`; no bar does |
| The lockup L1: the character left of the word at 1.6 times the type size, centred on the capitals (2.2) | A new primitive, `ui/src/primitives/lockup.tsx` and `lockup.css`, with three sizes: `bar` (20 px type, 32 px character), `title` (the sign-in screen: 40 px from 384 px wide) and `hero` (the splash: 40 px from 384 px, 80 px from 720 px); 20 px below 384 px everywhere. The gap between the two is 0.4 times the type size, the prompt's own (the design leaves it to the build) |
| In the bars the lockup's character is the `FaceMark` already there (2.2) | Refined's `AppBar` and `PhoneHeader` and the shared `FleetHead` draw `<Lockup face={<FaceMark />} />`; Instrument's `TopBar` puts the face just before its nav (below) |
| The app's name, short name, description and title (4.1) | `pwa/vite.config.ts` (manifest: "Overlord", "Overlord", "The ultimate tool for an agentic solo developer."), `pwa/index.html` (`<title>`, the description meta and the home-screen title on iOS), and the two titles the console sets itself (Settings and a Docs tab end "· Overlord"); `start_url`, `scope` and the icons unchanged |
| "The Overlord" wherever the session is named; "the Throne Room" wherever a screen says the place (3) | The console's words modules and three `shared` word lists the console shows (the Shadow lanes card, the readiness pushes and items, the chat's server lines); the place's title is "Throne Room" (its route title, so its doors, its page heading and "Go to Throne Room"); Settings' section is "The Overlord" |
| Pins and censuses that read the old names move in the same change (8) | Every one moved; none deleted (the list is in the pull request) |

## Departures, each by slug

- **`server-face-reader`**: the brief named `pwa`, `ui` and `shared`; the design's 2.3 names the server's stored-choice read as
  one of the two readers to check. Checking it showed the migration seeds `face_settings` with `(1, 'orb', 0)`, so a changed
  constant alone would have reached nobody: the seeded row would still read the Orb. The reader now reads that never-chosen
  row (`updatedAt` 0) as the default. No route, gate row or migration changed, and a stored choice of the Orb reads the Orb
  (a test pins both).
- **`routes-titles-by-packet`**: `pwa/src/lib/routes.ts` was held by the Kit programme's run 4383 (#3848). Its two title strings
  changed only after the coordinator forwarded the holder's yes (mail of 2026-11-29); nothing else in that file changed.
- **`go-to-keeps-the-word-overlord`**: "Go to Throne Room" no longer contains "overlord", so the palette would not find the
  place by the word people know it by. Its command carries the search word "Overlord" (`GO_TO_TERMS`,
  `pwa/src/command/commands.ts`); the palette still ranks it first for "overlord", before Settings › The Overlord.
- **`phone-door-short-word`**: the built page showed the phone bar's door cut to "Throne R…" at 390 px. The place carries the
  short word "Throne" (`OVERLORD_PLACE.short`, `pwa/src/lib/places.ts`), as Waiting on you carries "Waiting".
- **`instrument-face-outside-the-nav`**: Instrument's wordmark is inside the home door inside the doors-only nav, and the face
  cannot go in either (a button's children reach no assistive tech, and the nav holds doors only). So the face stands just
  before the nav, and its margin takes back the bar's gap and the door's padding so the two sit 8 px apart, the lockup's gap
  at 20 px type. The home door's accessible name is "Overlord, Home".
- **`wordmark-size-by-property`**: primitive stylesheets live in `@layer components`, which a Tailwind utility outranks, so the
  lockup cannot set the word's size by a rule. The wordmark's font size reads `--wordmark-size`, falling back to `--fs-xl`, and
  the lockup sets that property.
- **`fleet-head-wordmark-rules-retired`**: the fleet head's own `.wordmark` and `.wordmark::before` rules (`❯ ccrc`) left with
  that arm, and with them their two entries in the contrast gate's grandfathered set.
- **`lockup-face-out-of-flow`**: with the character in flow, the lockup's baseline was the picture's bottom edge, which lifted
  it 6.5 px in the fleet head (a row aligned on the text baseline; measured at 500 px, where the head must not grow). The
  character now stands out of flow in the lockup's own left padding (1.6 + 0.4 type sizes), the box at least the character's
  height with the word centred in it, so the word is the only in-flow item and the lockup's baseline is always the word's.
  The face stays first in the DOM, as it is drawn.
- **`fleet-head-lockup-whole-pixels`**: on the text baseline the fleet head's lockup fell on a half pixel (18.5 px at 768), and
  centred on its row it fell on one where the row wraps (27.5 px at 390). It now stands at the row's top, set down by half
  of what a 44 px door is taller than the 32 px character, so it is centred on the doors and on whole pixels at every width.
  Its word no longer shares a baseline with the count line across the head; the character on whole pixels is the design's.
- **`instrument-phone-head-fits-wider`**: `> Overlord_` is 60 px wider than `❯ ccrc`, so the Instrument phone head's right
  group now fits beside the lockup from 500 px (measured), not 438; the browser case moved to 500 and 438 became a wrapped
  case.

## Kept as they are, and why

- The readiness item title "An account is held out of the Overlord's list" (`shared/overlord-readiness.ts`): the console finds
  the Clear button by that title's prefix, and items already open on a box keep the old title.
- Absence wordings ("No Overlord is bound", "This server has no Overlord", "An Overlord is already running") and adjectival
  ones ("the old Overlord session", "Overlord bodies"): they name no one session.
- Vocabulary descriptions in `shared/` that nothing renders, and text only a model or a session reads.
- The server's own sentences that name the session (a log line and two refusal details the resume sheet shows), the
  service worker's notification title "ccrc", the passkey's relying-party name "ccrc", and the console's sentences that name
  the product as an actor ("ccrc closes them"): outside phase 1's rows. They are candidates for phase 2.

## Section 7, measured in the built page

Measured by a capture rig that serves the production build (`vite build`) from loopback and drives Chrome through the
repository's browser tooling with fixture answers for `/api` and `/ws` only; no live server and nothing from a fleet account.
The images are in the run's clips folder, named in the wave-done mail, and none is committed.

**Typing and blink** (the same on the sign-in screen and the splash, both skins):

| What | Measured |
|---|---|
| Typing animation | `wordmark-type`, 1200 ms, 1 iteration, `forwards`, keyframes `steps(8)` |
| Frames | 8 steps of 150 ms: the word is 0, 1, … 7 characters wide in turn, and whole (8 ch) at 1200 ms, when the blink starts |
| Blink | `wordmark-cursor`, 1000 ms a period, 1200 ms delay, infinite, `steps(1)`: opacity 1, then 0 at 500 ms, then 1 |
| Reduced motion | no animation runs; the word is whole (192 px of 192 at 40 px type) and the cursor's opacity is 1 |
| The bars | no wordmark animation, in either skin, at 390 and 1280 |

**Screen fit**: 64 shots (sign-in, splash, the app bar, the Throne Room; 320, 390, 768 and 1280 px; both skins; light and
dark). No page scrolls sideways and no wordmark wraps in any of them. The Throne Room's phone door read "Throne R…" at 390
in the first capture; it says "Throne" now (`phone-door-short-word`).

**Alignment** (52 measurements, every place the lockup is drawn at every width; device pixel ratio 1; centre minus midline,
positive when the character sits lower; the midline from the rendered baseline and the cap height of `H`):

| Where | Type | Character | Character's top and left on whole pixels | Centre minus midline |
|---|---|---|---|---|
| Every bar (28 shots), and the sign-in and splash screens at 320 | 20 px | 32 px | yes, all | 0.19 px |
| Sign-in at 390 to 1280, splash at 390 | 40 px | 64 px | yes, all | 0.38 px |
| Splash at 768 and 1280 | 80 px | 128 px | yes, all | 0.75 px |

The character is 1.6 times the type size in every row. Snapped to a whole pixel, every centre is on the midline at 20 and
40 px. The lockup centres the word in the character's box: Geist Mono at line height 1 has its capitals' midline at the
box's middle by its metrics (ascent 1005, descent 295, cap height 710 per 1000), so no offset is typed. The rendered cap
height of `H` is 719, and Chrome snaps the text baseline to a whole pixel, which is the sub-pixel remainder above; it grows
with the type, to 0.75 px at 80 px.

**The light theme's eye** (design, Waiting on you): the Dark Lord's eyes are the crown's amber in both themes, not the ink, so
the inversion found on the Orb does not reach it. The proposed white eye was shot by a runtime style in the capture only (no
art changed): on the Dark Lord it is a white slot on a pale visor, fainter than the amber.

## Mutation rows

Each guard was measured red with its change reverted, then green again.

| Mutation | What went red |
|---|---|
| The server reader drops `updatedAt === 0` (the seeded row reads its own word) | `face-route`: a new database reads the default; an unknown word changes nothing |
| `DEFAULT_CHARACTER` back to `orb` | `face-route` (the default is the Dark Lord); `face-mark` (two names of the face); `overlord-face-part` (the place's face) |
| The prompt drawn as `❯` | `wordmark` (the arm's parts; the old arms are gone); `lockup` (the arm in the box) |
| The typing in `steps(4)` | `wordmark`: eight steps in 1.2 s |
| The character 1.5 times the type | `lockup`: 1.6 times the type size |
| The character back in flow (`position: static`) | `lockup`: out of flow, so the baseline is the word's |
| The Throne Room's short word removed | `places`: the phone bar's short word |
| The "Go to" search word removed | `command-registry`: "overlord" still finds the place first |
| The sign-in lockup not typed | `auth-login`: the screen's lockup, typed |
| The home door named `ccrc, Home` | `instrument-shell`: the door's name, and label in name |

Each was put back and the same files ran green.

## What ran

- `pwa`: the whole suite, once after the build (719 files; the first run had 2 failures, both in `fleet-characterization`,
  whose base picture read `❯ccrc`; the picture's mark moved, with a note, and it is green), then the changed files again
  after each later change; `tsc --noEmit`.
- `ui`: `npm test` (its `tsc --noEmit` over the stories too).
- `server`: `face-route`, the two readiness suites, every test that reads a changed `shared` or `store.ts` file as text, and
  `single-definition`, `anchors`, `citations` and `topology-clean` (105 files). Two files timed out under load
  (`coord-store`, `run-binding-bind-records`) and were green alone.
- The browser files changed or that read the wordmark, alone, through the fleet test wrapper: `refined-phone`,
  `instrument-bar`, `instrument-desk`, `phone-bar`, `home-root`, `docs-own-tab`, `docs-review`, `label-cards`,
  `overlord-chat`.

## Left for later

- The phase 2 candidates in "Kept as they are" above.
- If the operator wants the 80 px splash's capitals exactly on the character's centre in Chrome, a 1 px lift of the
  character at that size does it; it is not built, because the remainder depends on the browser's baseline rounding.
