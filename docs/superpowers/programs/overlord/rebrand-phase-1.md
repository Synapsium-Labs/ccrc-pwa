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
| The default character is the Dark Lord; a stored choice is never overwritten (2.3) | `shared/face.ts#DEFAULT_CHARACTER`; the server's one reader, `CoordStore.faceSettings` in `server/src/coord/store.ts`, reads the seeded row nobody chose (`updatedAt` 0) as the default; the console's device copy (`pwa/src/lib/character.ts`) holds a real choice only, under a versioned key (`device-copy-real-choice-only`) |
| One wordmark arm, `> Overlord_` (2.1) | `ui/src/primitives/wordmark.tsx`: the `ccrc` and lower-case arms and the `mark` prop are gone; `typed` is the only switch |
| Typing 1.2 s in eight steps once, a 1 s hard-cut blink after it, still under reduced motion (2.1) | `ui/src/primitives/wordmark.css`, unchanged in its timings |
| Typing and blink only on the sign-in and splash screens (2.1) | `pwa/src/components/LoginScreen.tsx` and `pwa/src/face/SplashScreen.tsx` pass `typed`; no bar does |
| The lockup L1: the character left of the word at 1.6 times the type size, centred on the capitals (2.2) | A new primitive, `ui/src/primitives/lockup.tsx` and `lockup.css`, with three sizes: `bar` (20 px type, 32 px character), `title` (the sign-in screen: 40 px from 384 px wide) and `hero` (the splash: 40 px from 384 px, 80 px from 720 px); 20 px below 384 px everywhere. The gap between the two is 0.4 times the type size, the prompt's own (the design leaves it to the build) |
| In the bars the lockup's character is the `FaceMark` already there (2.2) | Refined's `AppBar` and `PhoneHeader` and the shared `FleetHead` draw `<Lockup face={<FaceMark />} />`; Instrument's `TopBar` puts the face just before its nav (below) |
| The app's name, short name, description and title (4.1) | `pwa/vite.config.ts` (manifest: "Overlord", "Overlord", "The ultimate tool for an agentic solo developer."), `pwa/index.html` (`<title>`, the description meta and the home-screen title on iOS), and the two titles the console sets itself (Settings and a Docs tab end "· Overlord"); `start_url`, `scope` and the icons unchanged |
| "The Overlord" wherever the session is named; "the Throne Room" wherever a screen says the place (3) | The console's words modules and three `shared` word lists the console shows (the Shadow lanes card, the readiness pushes and items, the chat's server lines); the place's title is "Throne Room" (its route title, so its doors, its page heading and "Go to Throne Room"); Settings' section is "The Overlord" |
| Pins and censuses that read the old names move in the same change (8) | Every one moved; none deleted (the list is in the pull request's body) |
| Every bar is still (2.1) | Pinned in `refined-shell` (the app bar at 1280, the phone header at 390) and `instrument-shell` (the top bar at 1280, the list head at 899): no wordmark in the shell carries the typing or the cursor |
| The installed app stays the same app (2.4) | `pwa/test/pwa-manifest.test.ts` pins the manifest's name, short name, `start_url`, `scope`, its four icons (and that each file ships), and that it has no `id` |
| The character's centre on the whole pixel nearest the capitals' midline, at every size (2.2) | `lockup.css` lifts the splash's character 1 px at 80 px (`splash-lift-at-80`); the Bar, Title and Hero stories' play tests measure 20, 40 and 80 px in a real browser |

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
- **`device-copy-real-choice-only`** (fix round 1, review 4400 F1): the console keeps a copy of the choice in the browser for
  the first paint and offline, and the build before the rebrand wrote every server answer into it, the Orb for someone who
  never chose. That copy cannot tell such a person from one who chose the Orb, and the sign-in screen of an armed box cannot
  read the choice (the face read is session-gated), so a device that ran the older build would have drawn the Orb there and
  offline. Now an answer whose `updatedAt` is 0 removes the copy instead of writing it, a choice made on the device or an
  answer with a real time writes it, and the key is versioned (`ccrc-character-v2`); boot removes the older key unread.
  Three places decide whether the copy is written, and each is pinned (fix round 2, review 4408 F1): an answer, the boot
  seed (a copy is a real choice; none is not) and the settle after a refused or failed request (it keeps what was
  confirmed). The old key is retired, not merely renamed: a check in the storage-key census reds when any module writes it
  (review 4408 F4). THE COST, accepted by the coordinator (its ruling on review 4408 F3): a person who chose the Orb, on a
  device that ran the older build, sees the Dark Lord on every surface that draws the character (the first signed-in
  paint, the standalone splash, Settings' selected card, every offline boot, and an Orb re-chosen offline whose write
  fails) until the first successful read on that device writes the new copy. Their stored choice on the server is never
  touched. On an online, signed-in device that is one short flash at one boot, because the boot read writes the copy.
- **`splash-lift-at-80`** (fix round 1, review 4400 F5): at 80 px the character's centre sat 0.75 px below the capitals'
  midline in Chromium, nearer the pixel above than its own. `lockup.css` lifts the splash's character 1 px at that size
  only; 20 and 40 px are 0.19 and 0.38 px off, already on their nearest whole pixel, and stay as they were.
- **`instrument-phone-head-fits-wider`**: `> Overlord_` is 60 px wider than `❯ ccrc`, so the Instrument phone head's right
  group now fits beside the lockup from 500 px (measured), not 438; the browser case moved to 500 and 438 became a wrapped
  case.
- **`refined-bar-compact-lockup`** (fix round 3, the merge queue): the lockup is 168 px wide at 20 px type, about 50 px
  wider than `❯ ccrc` and the face beside it, and with main's Flows tab (#3904) the Refined desk bar's line cut New session
  at 900 to 1000 px and, with the Overlord's tabs, at 1200 to about 1250 px (`refined-bar.browser.test.ts`, 15 of 29 red in
  the queue). Fast pull-request runs skip the browser tests, so neither pull request saw it. Where the line has no room,
  the bar now draws the lockup compact: the character alone, 32 px, with the word kept for a screen reader, so the mark's
  name is still "Overlord" (coordinator's direction). It is a rule of the bar (`refined.css`), not of the primitive, and it
  sits at the low edge of the bar's own width steps: below 960 px, from 1000 to 1023 px, and from 1200 to 1279 px only
  while the bar holds eight tabs. The full lockup stays everywhere else. The fit was measured with the test's widest badges
  (the thresholds and the slack are in the stylesheet's comment); Instrument's top bar holds no lockup and has at least
  104 px free at every desk width, so it is unchanged.

## Kept as they are, and why

- The readiness item title "An account is held out of the Overlord's list" (`shared/overlord-readiness.ts`): the console finds
  the Clear button by that title's prefix, and items already open on a box keep the old title.
- Absence wordings ("No Overlord is bound", "This server has no Overlord", "An Overlord is already running") and adjectival
  ones ("the old Overlord session", "Overlord bodies"): they name no one session.
- Vocabulary descriptions in `shared/` that nothing renders, and text only a model or a session reads.
- The server's own sentences that name the session (a log line and two refusal details the resume sheet shows), the
  service worker's notification title "ccrc", the passkey's relying-party name "ccrc", and the console's sentences that name
  the product ("ccrc closes them", "ccrc could not draw this screen"): outside phase 1's rows. The server's sentences that
  name the session, the service worker's notification title and the passkey's relying-party name belong to phase 2. By the
  coordinator's ruling on review 4400 F2, the console's sentences that name the product belong to phase 2 (prose) and those
  that name a command (`ccrc doctor`, `ccrc update`) to phase 3 (commands); the coordinator writes that into the design.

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
| Splash at 768 and 1280 | 80 px | 128 px | yes, all | 0.75 px before fix round 1; −0.25 px after it |

The character is 1.6 times the type size in every row. The lockup centres the word in the character's box: Geist Mono at
line height 1 has its capitals' midline at the box's middle by its metrics (ascent 1005, descent 295, cap height 710 per
1000), so no offset is typed. The rendered cap height of `H` is about 719 per 1000 (718.75, the figure the measured
offsets follow from), and Chrome snaps the text baseline to a whole pixel,
which is the sub-pixel remainder above; it grows with the type, to 0.75 px at 80 px, which is nearer the pixel above. Fix
round 1 lifts the splash's character 1 px at 80 px (`splash-lift-at-80`), so at every size the centre is on the whole pixel
nearest the midline: 0.19, 0.38 and −0.25 px.

**How the midline is measured** (fix round 1, review 4400 F5). In the built page, Chromium at device pixel ratio 1: the
baseline is the top of a zero-size inline-block probe placed at the end of the word; the cap height is the canvas's
`actualBoundingBoxAscent` of `H` (a flat capital; `O` overshoots) in the word's own weight and family, measured at 1000 px
and scaled to the word's size, because a canvas answers glyph bounds in whole pixels at small sizes; the midline is the
baseline less half the cap height; the character's centre is its bounding box's top plus half its height. The re-measure
after the lift (48 shots, an Orb copy seeded as below) read 0.19 px at 20 px in 24 places, 0.38 px at 40 px in 16, and
−0.25 px at 80 px in 8. The stories' play tests use the same probe, and read 0.188, 0.375 and −0.25 px; without the lift
Hero's reads 0.75 px and its play test fails ("expected 0.75 to be less than or equal to 0.5").

**Fresh shots after fix round 1** (a separate clips directory, named in the wave-done): sign-in, splash and the app bar at
320, 390, 768 and 1280 px, both skins, light and dark, on a device seeded as the review describes: the older build's copy
under the old key says the Orb, the server's row is the never-chosen one, and on the sign-in screen the face read is refused
401. Every sign-in, splash and bar shot draws the Dark Lord; no page scrolls sideways and no wordmark wraps.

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
| Fix round 1: the device copy's key unversioned and no key retired (the older build's behaviour) | `auth-login`: the sign-in screen draws the Orb ("The Orb in its neutral state…" against `/^The Dark Lord/`); `character-choice`: the older build's copy is drawn |
| Fix round 1: the copy written for a never-chosen answer | `character-choice`: an `updatedAt` 0 answer leaves a copy |
| Fix round 1: the copy never written for a real choice | `character-choice`: six cases, among them the real choice painted from the copy offline and a choice made here written to the copy |
| Fix round 1: `typed` on Refined's app bar lockup | `refined-shell`: every bar is still, at 1280 |
| Fix round 1: `typed` on Refined's phone header lockup | `refined-shell`: every bar is still, at 390 |
| Fix round 1: `typed` on Instrument's top bar wordmark | `instrument-shell`: every bar is still, at 1280 |
| Fix round 1: `typed` on the fleet head's lockup | `instrument-shell`: every bar is still, at 899 |
| Fix round 1: the manifest's `start_url` changed | `pwa-manifest`: the app starts at the root |
| Fix round 1: no lift at 80 px | `lockup`: the lift is in the 80 px step; the Hero story's play test, run in Chromium against the built Storybook ("expected 0.75 to be less than or equal to 0.5") |
| Fix round 2: the boot seed counts no copy as a choice (`confirmedChosen = true` at boot) | `character-choice`: boot with no copy and a refused read, and with a failed read, writes no copy (both red) |
| Fix round 2: the settle after a write always writes the copy (`show(confirmed, true)` in `endWrite`) | `character-choice`: someone who never chose presses a character and the write is refused, and no copy stays |
| Fix round 2: a failed read removes the copy | `character-choice`: a copy of a real choice survives a failed read, key and all |
| Fix round 2: `show` also writes the retired key | `w7-storage-keys`: no owner wrote a retired key; the character store's every writing path writes the new key only |
| Fix round 2: `setCharacter` also writes the retired key | `w7-storage-keys`: the same two cases |
| Fix round 2: another module spells the retired key | `w7-storage-keys`: no source file spells a retired key but the retirement list |
| Fix round 2: the lift moved out of the 720 px step | `lockup`: the 80 px step lifts the character by one pixel, and only that |
| Fix round 2: a 2 px lift | `lockup`: the same case (`-2px` against `-1px`) |
| Fix round 2: the lift by `translate` | `lockup`: the same case (`translate` against `inset-block-start`) |
| Fix round 3: no compact lockup (the branch as it entered the queue) | `refined-bar` browser file: 15 of 29 red, New session cut at 900, 930 and 1000 px, and with the Overlord's tabs at 900, 1000 and 1200 px |
| Fix round 3: no compact band from 1000 to 1023 px | `refined-bar` browser file: 5 red, every one at 1000 px |
| Fix round 3: no compact band for eight tabs from 1200 px | `refined-bar` browser file: 1 red, the Overlord's tabs at 1200 px |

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
- Fix round 1, each alone through the fleet test wrapper: every changed test file (`character-choice`, `w7-storage-keys`,
  `auth-login`, `refined-shell`, `instrument-shell`, `lockup`, `pwa-manifest`), and `character`, `face-splash`, `face-route`,
  the literal census and the single-definition guards; the nine browser files above; the `pwa` and `ui` type checks. The
  lockup stories' play tests ran in Chromium against a Storybook built from the tree (the story runner's own browser build is
  not installed on the box, so each story was opened in the browser leg's Chromium and Storybook's play outcome read).
- Fix round 2, each alone through the fleet test wrapper: the changed test files (`character-choice`, `w7-storage-keys`,
  `lockup`, `auth-login`), and `face-splash` and the literal census; the `pwa` and `ui` type checks.
- Fix round 3, each alone through the fleet test wrapper: the `refined-bar`, `refined-phone` and `instrument-bar` browser
  files; `lockup`, `wordmark`, `face-splash`, `fleet-characterization` and the literal census; and the tests that read
  `refined.css` as text (`skin-boundary`, `skin-axis-census`, `contrast`, `fleet-css`, `header`, `refined-shell`,
  `refined-session`, `inspector`, `design-system-boundary`, `control-census`).

## Known limits

- The rendered 20, 40 and 80 px measurements (the lockup stories' play tests) run in CI's `storybook-a11y` job, which is
  advisory: not a required check, and skipped in the merge queue. The merge is gated by the stylesheet's reading in the
  `lockup` test. Measured in Chromium at device pixel ratio 1, 40 px has 0.125 px of margin against the half-pixel bound
  (0.375 of 0.5). A runner Chromium update (its baseline rounding), a Geist Mono update (its cap height or vertical
  metrics), or `document.fonts.ready` resolving before the 800 weight has loaded could move it past the bound.
- The lift at 80 px is calibrated in Chromium; another browser's baseline rounding, or a device pixel ratio above 1, may
  leave a different remainder.
- The "every bar is still" cases look for the typing and cursor classes; a motion added by another class or rule would not
  red them. The manifest pin reads `vite.config.ts` as text, not the built manifest. The auth-login case runs
  `initCharacter` itself, so the boot in `main.tsx` calling it is not pinned there.

## Left for later

- The phase 2 and phase 3 candidates in "Kept as they are" above.
