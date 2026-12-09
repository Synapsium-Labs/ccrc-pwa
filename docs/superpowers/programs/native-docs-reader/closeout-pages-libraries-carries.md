# Interactive pages, closeout E: the libraries and planner carries (task note for the ledger)

Wave 115 of the native Docs reader programme (ticket `close-e2-pages-libraries-carries`). It carries what the
reviews of waves LIB-1, LIB-2, TW and AP left on the listed libraries, the planner and the authors' page: seven points,
each answered below with whether it still held on `main`, what was done, the commit and the measured red count. Plan
`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` (waves LIB-1, LIB-2, TW and AP), design
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.2, §3.3 and §9. Base: `main` at `470d585bd1`.

Each red count below was measured on this branch by deleting or mutating the guard the case covers, running the file alone
through the fleet test wrapper, and restoring the guard (the file then green again).

## The points

| # | Finding | Holds on `main`? | Outcome | Commit | Red without it |
|---|---|---|---|---|---|
| 1 | LIB-1 review 1, F4: an inline module whose text holds `<!--` and imports a listed address dropped that address from the script-text census, so Load external stopped offering its host | yes | fixed: `load.ts#inlineScript` strips from the census only the listed addresses it read (a row whose `unread` is unset), so a demoted import keeps its address there | `c529e54d5e` | 1 of 74 (`mockup-load`, the case "an inline module holding <!-- that imports a listed address") |
| 1 | LIB-1 review 1, F5: a listed file that failed could still be fetched from the CDN once the reader confirmed that host for another file | yes | fixed by the coordinator's rulings (calls 4372 and 4452), below | `ecd44018d9`, `b6c0d2abf7` | 13 of the first 15 cases red on `main`'s code; fix round 1's forms 14 red before their fixes; mutants below |
| 1 | LIB-1 review 1, F10: no case for the page's own map giving a listed library's name to another file | yes | fixed: a case | `c529e54d5e` | 1 of 75 |
| 1 | LIB-1 review 1, F11: no case for an origin without a digest API, nor for a digest written in upper-case hex | yes | fixed: two cases | `c529e54d5e` | 1 each |
| 1 | LIB-1 review 1, F13: no case for the import map's integrity count, nor for the CDN host set | yes | fixed: a case each | `c529e54d5e`, `1ac5e9ad4a` | 1 of 55 (`mockup-loader`); 1 of 12 (`mockup-libraries`, a third host in `CDN_ADDRESS`) |
| 1 | LIB-1 review 1, the never-check: the export's fall-through arm took any verdict kind quietly | yes | fixed: the arm names the kinds that may reach it | `c529e54d5e` | a made-up verdict kind is a type error in `exportMockup.ts` |
| 2 | LIB-1 review 2, F2: the browser rows said no request leaves the frame | yes | fixed: the header and the row title say what the counter sees | `1ac5e9ad4a` | wording only |
| 2 | LIB-1 review 2, F3: the D3 notice lacked the quickselect holder | yes | fixed: the line, and a guard that reads every holder and year in the installed build's comments | `1ac5e9ad4a` | 1 of 13 |
| 3 | LIB-1 review 3, F1: the sibling script's own row was not asserted to read skipped over-budget | yes | fixed: the assertion | `c529e54d5e` | 1 of 77 (the cut's arm mutated) |
| 4 | LIB-2 review 1, F5: `frameCap.ts`'s comments overstated what the cap-terms case measures | yes | fixed: comments only | `512c6bdc45` | comments |
| 4 | LIB-2 review 1, F6: a garbled comment in the worst-case page's generator | yes | fixed: comment only; the two pages and 64 images hash the same before and after | `512c6bdc45` | comments |
| 5 | a literal dynamic `import()` of a bare name through the page's prefix key | yes | fixed: written into the frame's map | `ecd44018d9` | 1 of 59 (`mockup-plan`); 2 (`mockup-load`) and 1 (the browser row) with the bare name ignored |
| 6 | TW review 1: the full-screen term of the scripted-page line had no case | yes | fixed: a case | `44a5f736eb` | 1 of 192 |
| 6 | TW review 1: a scripted page whose build fails shows no Stop scripts | no | already true: `MockupView.tsx` keeps Stop scripts under its `scriptedTooLarge` term | none | 1 (that term deleted: "a seed that takes the page over the cap … with Stop scripts still offered") |
| 7 | AP review 3, M-4: the authors' page did not say an `https:` address with no host is refused | yes | fixed: the line, and a case that reads both spellings and holds the map reader to refusing them | `19f9b865d7` | 1 of 14 |

Two notes on the table:

- **Point 4, F6.** The brief names the generator `write-worst-case-page.mjs`. The garbled comment is in
  `pwa/browser/worst-case-page.mjs`, which that script imports, so the fix is there. Neither page's bytes changed: the page
  measured on a phone keeps its hash, `a02c6eb1c216f86f169d816b0ec8b9658df9a372479f584db54652ba5e92e7d6`.
- **Point 6, Stop scripts.** The term was on `main` before this wave. The case that holds it already existed.

## Point 1, F5: a listed file that failed is named by no script or link, and every import the planner read of it is nulled

The coordinator ruled option (b) (call 4372), and sharpened it after review 5527 (call 4452) and review 5546 (call 4477).
Once a listed file has failed on a page (its digest or its load), whatever hosts the reader has confirmed, the built page
holds:

- **(a)** no `script` element, HTML or SVG, and no `link` element of any `rel`, that names that file. A `link`'s `href`
  and an SVG `script`'s `href` or `xlink:href` are resolved as a browser resolves them, with the `#fragment` dropped
  (`load.ts#resolvedFileOf`). An HTML `script`'s `src` is matched by its exact text, as the planner reads it.
- **(b)** for module imports, a null entry for every specifier the planner read for that address, and for every bare
  name the page's prefix keys resolve to it.

A census row reads `listed-failed` exactly when the block removed or nulled its reference. A row whose element stays
reads `external`, and Export answers for it as `main` does. Deviation **D-9496** records it in the plan.

**The limits**, each outside the rule:

- **Other carriers.** A reference that cannot run or preload the file keeps its element, and a confirmed host gets that
  request: an image, an SVG image, a font, CSS that is not a `link`, a fetch.
- **Unread scripts.** An import in a script the planner does not read (one whose text holds the HTML comment marker, or
  one past the scan's bound) is left as written, like a computed form. So an import there of the address itself, or of a
  bare name of a file that failed only as another listed file's import, still resolves to the address.
- **Exact text.** A `script` `src`, an import specifier or a map value is matched by its exact text. So another spelling of
  the address (an upper-case host, `:443`, a dot segment, a fragment) is an ordinary external reference.
- **Run time.** What a page's own script builds at run time (a script element it creates, a `data:` worker that imports
  the address, a cloned `<template>` script, a computed `import()` address) is not a reference the planner reads, and a
  host the reader confirmed is open to it, as design T13 says.

Why this is enough: every file on the list is a script, a confirmed host serves any other file anyway, and the design
matches the exact address.

What the build writes now, for a listed file that failed:

- **An element naming the address by `src`**, classic or module, is written with no `src`, no `integrity`, no
  `crossorigin` and no text. It stays where it was, so the page's script order is unchanged, and it runs nothing.
- **An import of the address**, static or a literal dynamic `import()`, in the page, a module file or a classic file,
  keeps its text. The frame's import map gets an entry for that specifier whose value is `null`. The browser answers an
  import of a specifier mapped to null as an error and fetches nothing.
- **An addon the page imports through its own prefix key** (`three/addons/…`) is blocked by the bare name the page wrote,
  because an exact key wins over the page's prefix key. Another addon through the same prefix still resolves through the
  page's prefix, and so stays the reader's to confirm. The new field `MockupRef.bare` carries that name.
- **The page map's own entry** for the address is dropped, as it was on `main`.
- **Every other bare spelling through the page's prefix** (fix round 1, review 5527's F4 a). A prefix key of the page's
  map that resolves to the failed file's own library and version gets a null entry for each spelling of the file below
  it, whether or not the planner read an import of it. So a bare name through the prefix is blocked in a module script whose
  text holds `<!--` too. The page's prefix entry itself stands. `load.ts#buildMockupSrcdoc`'s `prefixedNames` names them,
  and each is charged as the other null entries are.
- **An SVG `script`'s `href` or `xlink:href`** naming the address is removed (fix round 1, F1; its fragment dropped, fix
  round 2, F2). The element and its text stay. Removing the attribute was chosen over reading it as a script reference: it
  keeps the census as it was and adds nothing to the frame.
- **A `link` of any `rel`** naming the address is removed (fix round 1, F2, for a link that is not a stylesheet; fix round
  2, F1 and F2, for every link, the fragment dropped): `stylesheet` alone or with `preload` or `modulepreload`, in any case
  and spacing, and `modulepreload`, `preload` or `prefetch` alone. The census still lists a non-stylesheet link as an
  unsupported element, as before. A stylesheet link keeps its census row, marked as the link's (`MockupRef.link`), and that
  row reads `listed-failed`, because its element is gone.
- **A reference naming the address as the other kind** (fix round 1, F3): a classic file imported as a module, a
  module `<script src>` of a classic file, or a classic `<script src>` of a module file, matched by exact text, and a
  stylesheet link, resolved as above. It stays `external` while nothing failed, since Chart.js's and D3's UMD builds also
  run as modules. Once the loader has read that file and it did not check, `startMockupLoad`'s result marks the row
  `listed-failed` with the file, so the build blocks it as above, and Load external does not offer it for that row. Fix
  round 2 (F3) gated the arm to these: an image or an SVG image naming the address keeps its element and its row stays
  `external`, so Export answers "it is on another site" for it, as on `main`. Round 1 had made such rows `listed-failed`.
- **A file that failed as another listed file's import** (for example three.js's core file, imported by its module
  build) is removed from an SVG `script` and a `link` too, through the loader's record of every listed file it read that
  did not check (`MockupAssetResult.failedListed`).
- **The cap.** Each null entry is charged against the frame's cap like any entry the build writes. If the cap cannot
  hold it, the cut takes it, and the row reads `skipped: over-budget`. `census.ts#loaderUnfit` now reads that row as a
  cut, as it does a listed row, so the page is not framed with scripts run. Red without that term: 1 of 58
  (`mockup-census`, the case "loaderUnfit: a listed or listed-failed script or module the cut kept out answers page").

The address's text can still be read in the frame: it may be a key of the map or the text at an import site. No `src`,
`link`, SVG `script` or import the planner read resolves to it. That is how this note reads the ruling's "neither its script address nor its
entry in the frame's map reaches the frame".

What is unchanged:

- the content policy and the sandbox attributes;
- the `listed-failed` census sentences, word for word;
- Load external, which offers hosts, never files (`census.ts#originsOf`). So it never names the failed file, and
  confirming the host loads the unlisted file and not the failed one.

Two existing assertions changed with the ruling:

- the "wrong digest" case: the failed element is now emptied, not kept with its `integrity`;
- the Mermaid digest case: the map now holds the one null entry for the address the page wrote, where it was empty.

The "classic script written inline" case now also checks that `crossorigin` is gone. That applies to every inline
classic write.

Stated, not changed (review 5527):

- **A page's own copy (F10).** A page whose own import map sends the listed address to its own copy (for example
  `"https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js": "./vendor/three.module.js"`) and imports that
  address loses the import while the listed file has failed, because the build's null entry takes that key. On `main` the
  import fell through to the page's own copy and ran. Nothing reaches the CDN either way; it is a known effect of the
  block, also stated in D-9496.
- **A null over the page's own exact key (review 5546, F4).** A known gap in the failed state: the null the build writes
  for a bare name through the page's prefix is written even when the page's own map holds an exact key for that name, or a
  longer prefix key sends it elsewhere, so that import of the page's own file fails while the listed file has failed.
  Nothing reaches the CDN. It is stated in D-9496 too, and the fix is the follow-up `x5-fu-pages-libs-prefix-null-over-own-key`.
- **The notices guard's holder word (review 5546, F8 c).** The widened holder word cannot read a holder whose first word
  is one or two capitals. Nothing in today's notices file is lost by it, so it is left as it is.
- **The census word past the cut (F11).** `listedUse` asks whether the cut has come before it writes a block, so a
  failed row past the cut reads `skipped: over-budget`, not its `listed-failed` sentence. Moving the block ahead of that
  check is not one reorder that changes no charge: past the cut nothing more may be charged, and a failed row left
  `listed-failed` with no block written would make `census.ts#loaderUnfit` answer null, so the page would be framed with
  scripts run and that reference standing. It stays as it is: the row's word is the cap's, and the page is not framed
  with scripts run.

The cases are the describe block "a listed file that failed: no script or link names it and every import the planner read
of it is nulled, though its host is confirmed (F5)" (its title before the fix rounds: "a listed file that failed is never
fetched, …") in
`mockup-load.test.ts`. As first built it held 17 cases. Eight forms each run for `load` and for `digest`: classic `src`,
module `src`, a static import, a literal dynamic import, an addon through the prefix, a dynamic import of that addon by its
bare name, the page map's entry, and a module sibling with a classic sibling. The cut is one case more, for `load` only.
Fifteen of the 17 were run on `main`'s code before the fix, and 13 were red. The two that passed are the page-map cases,
since `main` already dropped that entry. The two cases of the dynamic import by the bare name were written after point 5's
fix and were not run on `main`'s code.

Fix round 1 added 19 cases to the block: each new form for `load` and for `digest`, and four controls where nothing
failed (the SVG control runs once per attribute). The reds before each fix:
- the SVG `script` attribute: red 2 before its fix;
- the preload links: red 2;
- the other kind, three cases: red 6;
- the bare spellings through the prefix: red 2;
- the file that failed as an import: red 2.
The module `src` case now also holds that the emptied element survives with empty text. After round 1 the block had 36
cases and `mockup-load` had 116.

Fix round 2 added 11 cases, each form for `load` and for `digest`, with a control where nothing failed. The reds before
each fix, on round 1's code:
- "a link whose rel list holds stylesheet, alone or with a preload, …" (three link shapes in each case): red 2;
- "a modulepreload link naming a failed listed address with #x is removed": red 2;
- "an SVG <script> naming a failed listed address with #x by href or xlink:href loses that attribute": red 2;
- "an <img> and an SVG <image> naming a failed listed address keep their elements and rows external; Export answers
  external": red 2. On round 1's code the rows read `listed-failed`, so Export answered "the page did not show it"
  (`exportMockup.ts`'s `missingWhy`, its last arm).
The three controls were green before and after. The block now has 47 cases; `mockup-load` has 127.

Mutants, each measured in `mockup-load` alone on fix round 2's code, out of 127:

| Mutant | Cases red |
|---|---|
| the `src` element not emptied | 11 |
| no null entry written for an import | 12 |
| the bare name ignored (the entry keyed by the address) | 2 |
| the SVG attribute and the links not removed | 12 |
| the other-kind arm removed | 8 |
| the prefix spellings not written | 2 |
| the loader's record of failed imports not read | 2 (measured in round 1 as the case's red before its fix) |
| a stylesheet link not collected for removal (fix round 2, F1) | 2 |
| a stylesheet link's row not marked as the link's (F1) | 2 |
| the fragment kept (F2) | 4 |
| the other-kind arm not gated by kind (F3) | 2 |

The bare-name row reds only the two dynamic-import cases. The prefix spellings also null the bare name a static import
went through, so that mutant does not reach the static cases.

**The browser.** The browser file has two new rows. The first loads a page whose Chart.js and three.js files fail, with
the CDN host confirmed. Its proof is the written page and the drawn output: the built page holds no `src` naming the failed
address and maps the address to null, and in the frame the classic library is absent, the static import does not run and
the dynamic import fails. As supporting evidence, the route records the late unlisted plugin's request, so the host is
open, and neither the route's record nor the frame's own Resource Timing list names a listed address. The second row is a
control with both libraries loading.

Measured while building them: the context's request counter can miss a request the sandboxed frame makes while it loads.
A script the page named in its markup was downloaded (5,027 bytes) and the counter did not see it. Whether Chrome lists a
request the route aborted is not shown, so neither record proves what was fetched. The file's header now says so about
its older rows too, whose proof was already their drawn output (point 2).

## Fix round 1 (review 5527)

The review read the tip `914e38949d` and answered "can land: no". Every finding was the same on `main`; what was new is
that this note and D-9496 worded the rule more widely than the planner delivered. The coordinator's call 4452 sharpened the
rule as above. Each finding:

| Finding | Outcome | Commit |
|---|---|---|
| F1: an SVG `script`'s `href` or `xlink:href` | fixed: the attribute is removed (above); red 2 | `b6c0d2abf7` |
| F2: a `link` that is not a stylesheet | fixed: the element is removed; red 2 | `b6c0d2abf7` |
| F3: a listed address named as the other kind | fixed: `listed-failed` once the file failed, so blocked and not offered; red 6. The comment in `plan.ts#derive` that said a browser would fail it either way is corrected | `b6c0d2abf7` |
| F4 (a): a bare spelling through the page's prefix that the planner did not read | fixed: a null entry for every spelling of the failed file under each matching prefix key; red 2 | `b6c0d2abf7` |
| F4 (b): a computed `import()` address | the stated limit (above, and in D-9496) | none |
| F5: the run-time limit | stated in this note and in D-9496; the wider sentences here reworded to the rule; the authors' page makes no such claim and is unchanged | this note's fix-round commit |
| F6: the browser row's claims | the title and header now claim what the written page and the drawn output prove; the route's record and the frame's Resource Timing list are worded as supporting evidence; the route still aborts | `b6c0d2abf7` |
| F7: the unused number named | the note names one used number | this note's fix-round commit |
| F8: the two counts | 17 cases, and 12 red for the null entry (above) | this note's fix-round commit |
| F9: D-9496's "unchecked" | "not checked by the console" | this note's fix-round commit |
| F10: a page's own copy of a listed address | stated (above, and in D-9496) | this note's fix-round commit |
| F11: the census word past the cut | left, with the reason (above) | none |
| F12: tests | the emptied module element is held to survive with empty text; the Mermaid digest case's title says one null entry is written; the host group is one copy that the file and the directory patterns both read, and the host guard, renamed for what it guards, holds both (red 1 of 14 with a host added) | `b6c0d2abf7` |
| F13 (a) | the comment and this note say the census strip covers the rows that were read | `b6c0d2abf7`, this note's fix-round commit |
| F13 (b) | this note says the cut runs for `load` only | this note's fix-round commit |
| F13 (c) | "What a person sees" says it holds for the four listed addons, through a prefix to the listed version | this note's fix-round commit |
| F13 (d) | the browser file's header and counter comments say what the route sees and misses | `b6c0d2abf7` |
| F13 (e) | the notices guard reads the three holder forms it missed (`Observable, Inc.`, and `Mark Harrower` and `The Pennsylvania State University` in one holder list); red 1 of 14 with the narrower pattern | `b6c0d2abf7` |
| F13 (f) | "What a person sees" is reworded to the rule and its limit | this note's fix-round commit |

## Fix round 2 (review 5546)

The review read the tip `158a3bac17` and answered "can land: no": round 1's four forms were closed and nothing changed
where nothing failed, but two corners of the same shape stayed open, and some sentences were wider than the code. The
coordinator's call 4477 sharpened the rule to its (a) and (b) above, with the limits. Each finding:

| Finding | Outcome |
|---|---|
| F1: a `link` whose `rel` list holds `stylesheet` kept its `href` | fixed: every `link` naming the file is removed whatever its `rel`; a stylesheet link's row reads `listed-failed`; red 2 |
| F2: a `#fragment` on a `link` or an SVG `script` address | fixed: dropped before the address is recognised (`resolvedFileOf`); red 4 |
| F3: the other-kind arm took any kind | fixed: gated to a script or module reference and a stylesheet link; an image and an SVG image stay `external` with their elements, and Export answers as `main` does; red 2. The two comments in `exportMockup.ts#missingWhy` now say that `listed-failed` arrives there only as a stylesheet link |
| F4: a generated null over the page's own exact key | not changed here: a known gap, stated above and in D-9496; the follow-up is `x5-fu-pages-libs-prefix-null-over-own-key` |
| F5: sentences wider than the code | this note, D-9496, the describe block's title and comments in `mockup-load.test.ts`, the `MockupLoaderWrite.blocked` and `apply` comments in `load.ts` and `MockupAssetResult.failedListed` in `ports.ts` are brought to the rule; "in any form" is gone; "unchecked" is gone from "What a person sees" |
| F6: an import in a script the planner does not read | no code: the comment at `prefixedNames`'s loop, this note and D-9496 state the limit |
| F7: another spelling of the address | no code beyond F2: one sentence of the limit here and in D-9496 |
| F8 (a) | the browser describe title claims what its row proves: no `src` names the file and its imports are mapped to null |
| F8 (b) | the host guard's title names five other CDN hosts, another path at jsDelivr and a suffix trap |
| F8 (c) | left, stated above |
| F8 (d) | the census strip's comment in `load.ts` says why each read listed address is dropped: it has a row of its own |
| F8 (e) | this note's first line no longer names the run |

Nothing changed where nothing failed. The controls show it: "control: the same stylesheet links with nothing failed
stay as written, their rows external", "control: the same link and SVG <script>s with #x and nothing failed stay as
written", "control: the same image page with nothing failed: rows external, elements kept, Export answers external", and
round 1's five controls, all green before and after.

## Point 5: the bare dynamic import through a prefix

The planner could do this within its present rules, so it is written in, not left to the authors' page.

- `modules.ts#scriptRefs` now plans a listed reference for a literal dynamic `import()` of a bare name when two things
  hold: a prefix key of the page's map takes that name to an `https:` address, and that address is listed. The reference
  is marked `dynamic`, with `bare` set to the name as written.
- The build keys the frame's map entry by that name, whose value is the console's copy. The argument is never rewritten,
  and the page's prefix stays for every other name.
- These plan no row, as before:
  - a name that is an exact page entry, which the page's own reference loads;
  - an unlisted addon through the prefix, which the frame's policy decides.

The cases:

- `mockup-plan`: "prefix form: a literal dynamic import of a bare name through the prefix plans the addon listed …" and
  its two neighbours;
- `mockup-load`: "a literal dynamic import of a bare name through the prefix: the map gets an entry keyed by the name …",
  the classic sibling's case, and the cut's;
- the browser: "a dynamic import() of an addon by its bare name through the map's prefix resolves to the console's copy",
  which builds OrbitControls with no CDN origin given.

This closes the open item of `lib1-libraries.md`, so no deviation was needed: the plan's prefix rule ("An import the page
makes through it is resolved as the browser resolves it") already covers it.

## For the ledger

- `lib1-libraries.md`'s "Open item for a later wave" is closed by this wave: its first paragraph by point 5, its second
  (the quickselect holder) by point 2. That merged note is not edited.
- **D-9496** is defined in the plan's "Deviations found" (point 1, F5). It is the one number this wave used; point 5
  needed no deviation.

## What a person sees

- A page that uses three.js, Chart.js or D3 from the CDN, when the console could not load or check its own copy: the
  library does not run, and the list under the page says it could not be loaded. Choosing Load external for the CDN, to
  get some other file, no longer lets a `script` or `link` the page names, or an import the console read, fetch the
  library from the CDN. An image or a font naming it, an import in a script the console does not read, another spelling of
  the address, or a script the page itself builds while it runs can still reach that host, as they can reach any host the
  person confirmed.
- A page that loads one of the four listed three.js addons with `await import('three/addons/…')`, through its map's
  prefix to the listed three.js version, now gets the console's copy. Before, it failed unless the person chose Load
  external.
- A page whose own map sends a listed address to the page's own copy of the file loses that import while the console's
  copy has failed. Before, it ran the page's copy.
- An inline module that happens to contain `<!--` no longer hides its CDN host from Load external.
- The notices file credits the code D3 borrowed from another author.
- The authors' page tells a page author that an `https:` address with no host is refused.
