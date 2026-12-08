# Interactive pages, closeout E: the libraries and planner carries (task note for the ledger)

Run 5483, wave 115 of the native Docs reader programme (ticket `close-e2-pages-libraries-carries`). It carries what the
reviews of waves LIB-1, LIB-2, TW and AP left on the listed libraries, the planner and the authors' page: seven points,
each answered below with whether it still held on `main`, what was done, the commit and the measured red count. Plan
`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` (waves LIB-1, LIB-2, TW and AP), design
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.2, §3.3 and §9. Base: `main` at `470d585bd1`.

Each red count below was measured on this branch by deleting or mutating the guard the case covers, running the file alone
through the fleet test wrapper, and restoring the guard (the file then green again).

## The points

| # | Finding | Holds on `main`? | Outcome | Commit | Red without it |
|---|---|---|---|---|---|
| 1 | LIB-1 review 1, F4: an inline module whose text holds `<!--` and imports a listed address dropped that address from the script-text census, so Load external stopped offering its host | yes | fixed: `load.ts#inlineScript` strips only the census rows still unread | `c529e54d5e` | 1 of 74 (`mockup-load`, the case "an inline module holding <!-- that imports a listed address") |
| 1 | LIB-1 review 1, F5: a listed file that failed could still be fetched from the CDN once the reader confirmed that host for another file | yes | fixed by the coordinator's ruling (call 4372), below | `ecd44018d9` | 13 of the 15 new cases red on `main`'s code; mutants below |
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

## Point 1, F5: a listed file that failed is never fetched

The coordinator ruled option (b) (call 4372): a listed reference that failed, for either reason (its digest or its load),
is not fetched, whatever hosts the reader has confirmed. Neither its script address nor its entry in the frame's map may
reach the frame. Deviation **D-9496** records it in the plan.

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
- **The cap.** Each null entry is charged against the frame's cap like any entry the build writes. If the cap cannot
  hold it, the cut takes it, and the row reads `skipped: over-budget`. `census.ts#loaderUnfit` now reads that row as a
  cut, as it does a listed row, so the page is not framed with scripts run. Red without that term: 1 of 58
  (`mockup-census`, the case "loaderUnfit: a listed or listed-failed script or module the cut kept out answers page").

The address's text can still be read in the frame: it may be a key of the map or the text at an import site. Nothing
resolves to it. That is how this note reads the ruling's "neither its script address nor its entry in the frame's map
reaches the frame".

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

The cases are the describe block "a listed file that failed is never fetched, though its host is confirmed (F5)" in
`mockup-load.test.ts`. Each form runs for `load` and for `digest`: classic `src`, module `src`, a static import, a literal
dynamic import, an addon through the prefix, a dynamic import of that addon by its bare name, the page map's entry, a
module sibling, a classic sibling, and the cut.

On `main`'s code, 13 of the 15 cases were red. The two that passed are the page-map cases, since `main` already dropped
that entry. Mutants, each measured in `mockup-load`:

| Mutant | Cases red |
|---|---|
| the `src` element not emptied | 5 |
| no null entry written | 10 |
| the bare name ignored (the entry keyed by the address) | 2 |

**The browser.** The browser file has two new rows. The first loads a page whose Chart.js and three.js files fail, with
the CDN host confirmed. The unlisted plugin loads, proving the host is open, and no listed address is in the frame's own
Resource Timing list. The second row is a control with both libraries loading.

Measured while building them: the context's request counter can miss a request the sandboxed frame makes while it loads.
A script the page named in its markup was downloaded (5,027 bytes) and the counter did not see it. So these rows read the
frame's own list instead. The file's header now says so about its older rows, whose proof was already their drawn output
(point 2).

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
- **D-9496** is defined in the plan's "Deviations found" (point 1, F5). **D-9497** was issued and is unused: point 5
  needed no deviation, so it is written nowhere.

## What a person sees

- A page that uses three.js, Chart.js or D3 from the CDN, when the console could not load or check its own copy: the
  library does not run, and the list under the page says it could not be loaded. Choosing Load external for the CDN, to
  get some other file, no longer pulls in the library unchecked behind their back.
- A page that loads a three.js addon with `await import('three/addons/…')` now gets the console's copy. Before, it failed
  unless the person chose Load external.
- An inline module that happens to contain `<!--` no longer hides its CDN host from Load external.
- The notices file credits the code D3 borrowed from another author.
- The authors' page tells a page author that an `https:` address with no host is refused.
