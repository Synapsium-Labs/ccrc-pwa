# Native Docs reader — design

**Status:** approved design (brainstorm 2026-09-29 → 2026-10-01). Every decision in §0's log is ruled; what remains unmeasured is listed as risks, not as choices.

**Amended 2026-10-13: Share and Export.** Written in place, as the operator ruled on 2026-10-07 for amendments to this spec. It folds in the operator's sharing ruling of 2026-10-06, the drafts ruling of 2026-10-07 (option (b)) and the twelve Share/Export rulings of 2026-10-13 (§0 `sharing`, `share-drafts`, `share-export`). It touches §0, §1, §3.1, §3.11, §3.14, §4 (with two new sections, §4.16 Share and §4.17 Export, placed after §4.15 so that earlier numbers stay stable), §5 Summary, §5.0, §5.4, §5.6.1-§5.6.4, §5.6.7, §5.6.8, a new §5.6.9, §5.7, §5.8, §7.1, §7.5, §7.7 and §7.9. Text it adds cites `28cb18d53`, not `c62e22b9a`. The Share/Export design was drafted on 2026-10-07, outside this repository; wherever it had gone stale against `main`, the text below says what changed and why. The coordinator's three rulings of 2026-10-13 on the amendment's open questions are folded in too (§0 `share-export`), and the edits this amendment makes to the 2026-10-12 spec are made in the same change (§7.7).

**Amended 2026-10-15: W5h.** Written in place, in the same way. It folds in the operator's five rulings of 2026-10-15 on highlighting (§0 `offthread-highlight`): W5 part 1 ships with its current bounds; a dedicated wave, W5h, moves highlight.js off the main thread into a highlight worker; part 1's main-thread highlight bounds retire once that path is green and measured; the values are measured on the operator's phone; and W5 part 2 splits into Share and Export. It also folds in the coordinator's rulings of 2026-10-15 on the drafters' open points: the forms the main-thread check of the worker's HTML accepts, W5h as two runs (W5h-a and W5h-b), chat's ceilings per message, Export's provenance classes, and no highlight.js bump in W5h. It touches §0 (`rollout`, `offthread-highlight`), §2's Risks (a new R19, the phone measurement that §7.8 runs), §4.1, §4.4, §4.7, §4.9, §4.10, §4.11, §4.12, §4.15, §4.16, §4.17, §5.6.7, §5.8 (M5.16's third worker file), §7.7, §7.8, §7.9 and §7.10, and adds a closing "Where things stand". Part 1's bounds are named as #402 declares them. The edits this amendment makes to the 2026-10-12 spec are made in the same change (§7.7). Each amended place is marked "(amended 2026-10-15; W5h)".

**Amended 2026-11-10: the phone header.** Written in place, in the same way. It folds in the phone header's two waves: option 1, one console row on a phone's leaf (the phone header plan of 2026-11-03, whose departures D-7953, D-7954 and D-7955 the operator approved plan-only on 2026-11-04, to be amended here in one place once option 2 landed), and option 2, one bar on a phone's reader page (the library 1.1 take-up plan of 2026-11-05). It touches §4.4 (the Layout sentence and the Leaf row), §4.5 (Share and Export), §4.7 (Placement) and §4.17 (When it is offered). Each amended place is marked "(amended 2026-11-10; the phone header)".

**Supersedes:** the 2026-08-22 tooling decision brief's T3 ("a standalone docs server as a public service: not in v1"; `docs/superpowers/specs/2026-08-22-ccrc-tooling-decision-brief.md`). ccrc now owns a gated docs reader.

**Citations:** every `file:line` into this repository is as measured at `c62e22b9a`. Line numbers are hints: each citation also names its function, constant or test, so it can be found again after `main` moves.

**Scope.** ccrc gains a Docs reader: a session-gated screen in the PWA that reads the four documentation sections (`docs/superpowers/specs`, `docs/superpowers/plans`, `docs/product-design`, `docs/conventions`) of each project under ccd's projects root on the install's own fleet box. A page serves the origin default branch by default, or any branch named by `?ref=`. A ref view overlays uncommitted drafts from the one worktree that holds that branch, when that worktree sits on the served commit. Pages render Markdown, images, text and sandboxed HTML mockups, and refresh from origin on open when stale or on demand. A page can be shared as a GitHub permalink at the commit it opened, and a leaf can be exported as one self-contained, inert HTML file that the operator saves (amended 2026-10-13; §4.16, §4.17); neither adds a verb, a route or a wire field. On the fleet side the feature is four narrow verbs in `ccd`: three reads and one fetch. On the server it is four routes behind the existing session gate. The exec surface, the agent protocol and `FLEET_PROTO` are unchanged. ccrc ships the reader, never the documents.

**Reading order.**
1. §0 says what was decided and why.
2. §1 names the units and traces one request.
3. §2 is the ccd contract everything else stands on.
4. Then §3 (HTTP API and URLs), §4 (the PWA screen and Markdown), §5 (HTML mockups, and how bytes leave the server), §6 (link protection, caching and limits) and §7 (rollout, retirement and the implementation waves).

A W1 implementer reads §2, then §6.1 and §7.1, which set the final argv, the class caps and the version-skew answers that ccd ships with.

## §0 Goals, non-goals and decisions

### Goals

1. **Each install reads its own projects' docs.** The Docs reader reads whatever ccd's projects root holds on that install's fleet box, behind that install's session gate. Draft review reads a frozen snapshot from the owner's server, not a project tree; the read door requires the snapshot's capability instead of a session (amended 2026-11-20; draft review, X3, D-8765).
2. **Reading docs stops needing a tailnet, a forwarder and a standalone server.** The reader uses the server-to-agent link ccrc already has.
3. **ccrc does not bundle documents into the product or mirror project repositories.** The repository is public. Ordinary Docs reads stay session-gated. Export still builds a file from what the browser already holds; ccrc stores nothing for Export, and Share sends only a GitHub URL (amended 2026-10-13, §4.17). Draft review is a separate, explicit exception: the owner's server can retain a frozen snapshot for a bounded time and serve it to a capability holder. R1 adds the store and read door, not the page or the owner's action (amended 2026-11-20; draft review, X3, D-8765).
4. **A page says exactly what it served.** It shows the full refname, the commit, why that ref was chosen, and whether a draft overlays it. A `?ref=` that cannot be served is an honest error, never a 200 showing something else.
5. **Docs never starves the console.** Every docs byte shares the agent socket with the terminals, so docs traffic is bounded to keep it from doing so.

### Non-goals

- **The rest of `docs/`.** Only the four sections are addressable.
- **Programme ledgers** (`docs/superpowers/programs/`). That directory is not a section and has no page.
  (amended 2026-12-03, native Docs reader wave 94: reversed. `programs` becomes a seventh section behind
  `docs-sections-v3`, and a programme's folder page lists its documents; this non-goal and the "Reserved" line of §3.1
  no longer hold once that ships. See `docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`.)
- **Links from mail artifacts.** They stay text (§4.13).
- **More than one fleet node.** This build has one agent link. The seam for more is reserved and not built: the `/docs/@<node>` page segment and node-keyed internals (§3.12).
- **Editing docs.** The reader writes nothing in any working tree, index or local ref.
- **Offline reading.** Offline, a Docs page shows the shell and its failure state only.
- **ccrc-hosted links from Share.** Share sends a GitHub URL only (amended 2026-10-13). Expiring links are the separate draft-review action, not a new kind of Share link. R1 cannot issue them. Export of a section or directory as a bundle stays deferred (§4.13) (amended 2026-11-20; draft review, X3, D-8765).

### Decision log

| Id | Decision | Chosen | Why |
|---|---|---|---|
| `product` | What ccrc ships | A session-gated Docs reader for each install's own project docs. R1 adds a separate capability-gated read door for stored review snapshots, not a public project reader; the review page and the owner's action ship later (amended 2026-11-20; draft review, X3, D-8765). | The standalone server it replaces sat outside ccrc's authentication, and its `?ref=` drove unbounded fetches: T3's reasons. ccrc already owns a gate, a link to the fleet and ccd. A public AGPL repository must not carry anyone's documents. |
| `sections` | What is addressable | `specs`, `plans`, `product-design`, `conventions`, and nothing else (`DOC_SECTIONS`) | These are the four sections the old preview served. Ledgers and the rest of `docs/` stay out (non-goals). |
| `features` | What carries over from the old preview | `?ref=` previews, drafts, HTML mockups. Amended 2026-10-13: Share and Export (`sharing`, `share-drafts`, `share-export`) | They are why an operator reads docs through a server rather than GitHub: unmerged branches, uncommitted specs, design mockups. |
| `approach` | How it is built | A native feature: four narrow verbs in ccd (three reads and `docs-fetch`). `EXEC_COMMANDS` stays `['tmux','ccd']`. No proxy to the old server. | The exec surface is closed by design (`agent/src/whitelist.ts:192`). A proxy would put an unauthenticated listener's raw HTML on the ccrc origin. |
| `Q1` | Drafts: what overlays, and where drafts come from | **The effective working-tree file wins**: badged, with "open committed version".<br>**Default view**: the origin default branch only, never drafts. When a worktree on the local default branch has uncommitted docs, a hint links `?ref=refs/heads/<branch>`.<br>**Ref view**: drafts come from the ONE worktree holding `refs/heads/<name>`, wherever it is on disk. A detached worktree never holds. Two holders make the view `ambiguous`: committed content only. Drafts overlay iff the holder's HEAD equals the served commit; otherwise the page shows the base hint. | An overlay on a different base is false of the served content. In one project whose main checkout is 1705 commits behind, a literal overlay would show 23 phantom deletions and 13 files rebuilt.<br>The default view means "what is on the default branch". The authoring case stays one tap away; one project's main checkout holds 36 uncommitted docs.<br>In a ref view the bases differ only when origin is served over a stale local branch. 0 of 166 worktree-held branches measured were behind origin. |
| `session-links` | Which branch a session's Docs link names | The branch the worktree holds now | Workspaces are usually renamed away from `ws/<slug>`: 168 of 260 measured. |
| `Q2` | `?ref=<name>` exists locally and on origin, at different commits | **The newer side wins.**<br>Local behind: origin. Local ahead: local. Diverged: local, flagged. Equal: local.<br>`refs/heads/…` or `refs/remotes/origin/…` force a side, with no fallback. | Always-local would serve a local `main` that is 44 commits behind origin on one repo. Always-origin hides unpushed worker commits and loses drafts, because no worktree can hold an origin ref. The cost is at most two `merge-base` calls, measured at about 0 s. |
| `Q3` | Where the index gets its data | A fourth verb, `docs-index --all` | One exec, 0.27–0.32 s over 16 repos, against about 21 execs. It reads ccd's projects root like every other docs call, so the inherited root seam (§1) does not reappear inside Docs. |
| `Q4` | When a view is stale | Stale 10 min after the last attempt. A failure is retried after 60 s, except `remote-branch-absent`, which waits 10 min. Auto-refresh fetches only the viewed branch, and only when the ref resolved. ccd enforces a 10 s per-branch floor. | Every fetch moves a remote-tracking ref in repos where live sessions work. Ten minutes matches how often specs change. Counting from the attempt stops an unpushed branch from refetching on every open. The ccd floor bounds a POST loop across server restarts. |
| `freshness` | How a page refreshes | Auto-refresh on open when stale, plus a manual Refresh. A GET never mutates git. | Reads and the one write are separated three ways: by port, by a source scan and by a PATH recorder (§2 (g)). |
| `http` | The HTTP surface (§3) | Approved as written in §3:<br>- a marker header (`x-ccrc-docs: 1`) plus `Sec-Fetch-*` replaces the approved Origin fallback;<br>- page URLs never carry a commit, except a leaf's `at=` (rich-docs A14) (amended 2026-11-16; W5b-2);<br>- `view=committed` and `frame=full`;<br>- `/docs/@<node>` is reserved. | The PWA's own same-origin GET sends no `Origin` (§3.0 M-g). An Origin rule would therefore either admit every subresource or refuse the PWA itself. A durable pointer to one commit is a GitHub URL. |
| `U1` | Size caps | Images 2 MiB. Documents 2 MiB. | Every PNG over 2 MiB on the fleet is gitignored evidence that Docs never lists, and the largest committed PNG is 0.36 MiB.<br>A 10 MiB cap would exceed the agent's 8 MiB exec buffer, and would stall terminals about 1.1 s per image at 100 Mbit.<br>Transcoding to WebP on the fleet box was rejected, for five reasons: it means native decoding of untrusted images outside the browser sandbox; it risks decompression-bomb memory use on the session box; it adds a dependency; it makes a GET do heavy work; and its pixels would differ from the repository's.<br>Larger images, if ever needed, go through a chunked `docs-show-range` verb, never a bigger cap. |
| `U2` | Outbound network in mockups | A per-view "Load external (N)" tap. Exact `https` origins only. Never remembered. | One of the three committed mockups draws its charts from a CDN, and two load hosted fonts. By default they render without those. One tap per view loads exactly the origins the census lists. |
| `U3` | How much of the hardening chat gets | (b):<br>- error boundaries;<br>- iterative `remarkAlerts`;<br>- the highlight cap;<br>- the nesting pre-scan;<br>- the parse worker for messages over 4 KiB;<br>- refusal of root-relative and protocol-relative image sources. | Chat shares the renderer. Measured: 10 KB of `>` overflows the stack, and 40 KB of nested emphasis freezes the page for 42.7 s. A same-origin image source fires a GET carrying the operator's cookie. |
| `U4` | Real-browser proof | (a): a required `browser (pwa)` headless-Chrome leg in `full-suite` | The mockup and byte-delivery guarantees rest on browser behaviour that jsdom cannot show: the sandbox, CSP, `srcdoc` and navigation headers. |
| `U5` | The pre-existing defects outside Docs | (a): two small PRs after W3, both outside the Docs waves and both disclosed once merged:<br>1. the pre-existing route defect, reported privately first, then fixed on its own;<br>2. a global baseline security-header hook.<br>The error boundary and the Docs-route headers are fixed inside the programme. | The repository and its issue mirror are public, so a live defect is reported privately before anything else. Keeping both fixes out of the Docs waves keeps each wave's review scoped. |
| `rollout` | Rollout and retirement (§7) | - Fleet box first.<br>- Doctor gains two checks, `docs` and `docs-sw`.<br>- The build refuses a `CCRC_SW_DENYLIST` entry covering `/docs`.<br>- Retiring a standalone docs server is operator steps only. ccrc never touches its units, its proxy mapping or the operator's global `CLAUDE.md`. The `/docs` proxy mapping comes off first, before the forwarder and the server stop.<br>- Eight waves, W1–W7 plus W5h (amended 2026-10-15; W5h). The 2026-10-12 rich-docs spec adds W5b and W8, and W5b follows W5 (operator, 2026-10-13). Share and Export ride W5 and W6, and the ccd slug fix is a small PR outside the waves (§7.7).<br>- (amended 2026-10-15; W5h) W5 runs as three runs: part 1 (the Docs screen), Share, and Export. A dedicated wave, W5h, moves highlighting off the main thread after part 1, as two runs: W5h-a (the worker path) and W5h-b (the measured values and the retirement of part 1's bounds). Share runs in parallel with W5h, Export follows W5h-a, and W5b follows Export (`offthread-highlight`, §7.7). | Every server read is gated on `docs-v1` before any exec, so a new server can only under-call an old fleet. A denylisted `/docs` breaks Docs on every hard load. While the mapping stays, one URL is answered by two apps. |
| `s2-remedies` | The adversarial review of §2 | Every remedy aimed at §2 is folded in:<br>- holder and leaf trust;<br>- shared-repo discovery;<br>- argv read by fixed index;<br>- fsck on fetch;<br>- auto-refresh only for a resolved ref;<br>- the lock's age;<br>- one redactor;<br>- a path grammar built on Unicode categories;<br>- degrading the draft phase rather than failing the tree;<br>- commit provenance;<br>- the asset rule.<br>The remaining remedies moved to §4–§7. | The git core survived every attack. The gaps were at its edges, and each remedy is an addition with its own mutation row. |
| `evidence` | Settled on evidence, not put to the user | - An ambiguous holder serves committed only, with the candidates listed.<br>- The fetch stamp lives in ccd's registry at `$REG/docs/`.<br>- Any commit object may be read, still only within the four sections, so pins survive force-pushes; `onRef` says whether the commit is still on the branch.<br>- `DOCS_MAX_FILE_BYTES` stays the 4 MiB ccd ceiling, above the 2 MiB class caps. | All three review lenses agreed on the first. The approved §1 has ccd report the fetch age. Reading any commit is no wider than what a session holder can already do on the fleet. |
| `sharing` | Sending a page to someone (operator, 2026-10-06) | A Share action and a self-contained Export, folded into W5 and W6.<br>- Share is the native share sheet or copy-link, carrying the GitHub permalink at the served commit. §4.16 reads "served commit" as the commit the page actually opened (goal 4).<br>- Export is a single HTML file with inlined images and scripts off.<br>- Expiring share links come later, as their own designed wave with a threat model (§4.13). | A durable pointer to one commit was already a GitHub URL (`http`). A reader wants to send a page to someone who has no ccrc session, and a GitHub permalink needs nothing from ccrc to open. |
| `share-drafts` | Drafts in Share and Export (operator, 2026-10-07, option (b)) | In a view with drafts, Export may include them under a visible "Draft, not committed" banner naming the base commit. Share always sends the committed permalink, with a warning that drafts are not included. | GitHub holds no copy of a draft, so a link can only ever be committed. A file can carry exactly what was on screen, as long as it says so. |
| `share-export` | The twelve Share/Export choices (operator, 2026-10-13; each the option the design recommended) | 1. Share always opens a sheet: URL, notes, Share…, Copy link (§4.16).<br>2. W6's planner lists absolute `https` import specifiers found in inline script text as census-only origins, so Load external appears. A template change is optional and outside ccrc. Vendoring a diagram library is rejected. If Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never widened (§5.6.3, §5.6.4).<br>3. Export waits up to 10 s for images already loading; the rest become placeholders; Export never fetches (§4.17).<br>4. `DOCS_EXPORT_MAX_BYTES` = 10 MiB (§4.17).<br>5. A mockup export is a React wrapper plus `<iframe sandbox="" srcdoc>`; one flat document is the recorded contingency (§5.6.9).<br>6. Export on leaf pages only; Download stays the raw-bytes path (§4.17).<br>7. Export is two-phase: build, then a Save click that saves synchronously; contingency `export-share-file` (§4.17, §5.4).<br>8. The repository-access note always shows (§4.16).<br>9. `MOCKUP_MAX_OPEN_FORMATTING` first, then `MOCKUP_MAX_TAGS` re-derived; `MOCKUP_MAX_DEPTH` stays 256 (§5.6.2). Amended 2026-11-16 (C1, D-8695): `MOCKUP_MAX_DEPTH` is 64, lowered with open formatting on the operator's answer to ask 457, which supersedes this decision's depth clause.<br>10. An unpushed served commit gets no link, and Export is offered (§3.11).<br>11. The ccd slug fix is a small standalone PR, made now, rolled fleet first, independent of the waves (§3.11, §7.7).<br>12. `<html data-theme>` follows the exporter's resolved theme (§4.17).<br>Also ruled, on W4's Q2: W6's M5.16 exempts W4's worker files, `lib/markdownWorker.ts` and `lib/markdownRunner.ts`, and this amendment is where M5.16 is edited; M5.16 owns that carve-out (§5.8).<br>Also ruled, on the amendment's open questions (coordinator, 2026-10-13): `bad-slug` and `bad-target` are two words on `GithubLink` and `GithubPermalink` (§3.11); W5 bounds W4's r10, r11 and 2-2 in the shared Markdown components, because Docs pages render arbitrary repository documents through them (§4.10, §4.17); and the edits to the 2026-10-12 spec are made in the same change (§7.7). | Each ruling builds on `sharing` and `share-drafts`. Two premises changed after the design was drafted on 2026-10-07. New specs have been Markdown since 2026-10-08, so decision 9 no longer rests on spec size: it rests on the parser shape alone (§5.6.2). W3 merged on 2026-10-09, so decision 11's option to fold the fix into W3 no longer existed when it was ruled. |
| `offthread-highlight` | Highlighting code off the main thread (operator, 2026-10-15; W5h) | 1. **W5 part 1 ships with its current bounds:** the word, line and whitespace bounds, the per-grammar block caps for `typescript`/`javascript` and `rust`, the scan and markdown page budgets, and the xml subLanguage strip. It carries the crafted-input freeze those bounds leave. Then a dedicated wave, W5h, moves highlighting off the main thread (§7.7).<br>2. **W5h builds the design the review recommended, as recommended** (the review is the coordinator's design review of 2026-10-15, which compared three designs; this spec carries the full design and graft list itself, here, in §4.10 and in §7.7 (amended 2026-10-15; W5h)):<br>- a separate highlight worker: two singletons, `docsHighlighter` and `chatHighlighter`, and a second worker chunk;<br>- one block per job, each with its own deadline. An overrun terminates the worker and leaves only that block plain;<br>- a content-keyed highlight store per page, text leaf or chat message, which `CodeBlock` reads;<br>- a plain first frame on every code block, chat included;<br>- no main-thread fallback: where there is no `Worker`, code is plain;<br>- whole-block colouring as the policy. A block that timed out or hit the HTML cap gets one line-by-line retry, under the shared library's C24 rule;<br>- highlight.js absent from the main bundle;<br>- the single `dangerouslySetInnerHTML` sink stays in `lib/markdown.tsx`'s code component, behind a strict, linear main-thread check of the worker's HTML;<br>- Export reads the store by peek only. It waits, bounded by the page ceilings, and its provenance says when colouring was partial or dropped.<br>Every graft item the review listed comes with it: the land-then-retire order (ruling 3); a private `hljs.newInstance()` that never calls `addPlugin`, `configure` or `debugMode`; a content LRU inside the worker as well as the main-thread store; a ready handshake, so a worker's boot never counts against the first block's deadline; a `detach` abort for the highlighter only, with the parse runner unchanged; page ceilings on worker time and on timeouts; a scan that `buildExport`'s import closure holds neither the highlight worker nor highlight.js; and three requests to the library programme, which do not block the wave: (a) a public `./highlight` entry, (b) a `highlight?: boolean` option on `render()`, so the reader path can fall back to formatted but uncoloured code, and (c) the cost of stock xml's `<script>` and `<style>` under C24, with a hostile corpus case.<br>3. **Retirement, once the worker path is green and measured.** Then all of part 1's main-thread highlight bounds retire: the word, line and whitespace bounds; the per-grammar block caps for `typescript`/`javascript` and `rust`; and the scan and markdown page budgets. Three stay, re-argued as bounds on input crossing to the worker: the xml subLanguage strip, `MD_HIGHLIGHT_BLOCK_MAX_CHARS` (64 KiB a block) and `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` (512 KiB a page). The retirement waits for a phone measurement that shows the real corpus inside the block deadline (§7.8 R19). Which run carries it, W5h-b, is the coordinator's ruling (b below) (amended 2026-10-15; W5h).<br>4. **Values.** The deadline and ceiling values are measured on the operator's phone, through a measurement page behind the session gate that the operator opens once (§7.8 R19).<br>5. **W5 part 2 splits** into two runs, Share and Export. Share runs in parallel with W5h; only Export waits for W5h. The coordinator narrowed that wait to W5h-a (b below) (amended 2026-10-15; W5h). The order is part 1, then W5h and Share in parallel, then Export, then W5b (the 2026-10-12 spec's RD23).<br>Also ruled (coordinator, 2026-10-15), on the drafters' open points:<br>a. The main-thread check of the worker's HTML accepts exactly: `<span class="hljs-…">` with highlight.js scope classes; `<span class="language-NAME">`, where NAME is a registered grammar name or alias (highlight.js 11.11.1 wraps a subLanguage region this way, as `markdown` does for `xml` and `dockerfile` for `bash`); a balanced `</span>`; and text using highlight.js's five entities. Anything else leaves the block plain (§4.10).<br>b. W5h is two run rows. W5h-a ships the worker path, the store, the check, the measurement page and the constants at provisional starting values, with part 1's bounds still in force; Export waits only for W5h-a. After W5h-a is deployed, the operator runs R19. W5h-b then sets the measured values and retires part 1's bounds (ruling 3) in its own PR, with their mutation rows re-pointed. The measurement page stays shipped (§7.7, §7.8).<br>c. A chat message's store applies the per-block HTML cap, the timeout count and the worker-time ceiling, per message. The page input and page HTML caps apply to Docs only: chat has no page budget today, and W5h adds none (§4.10, §4.12).<br>d. Export's provenance counts a block the line-by-line retry coloured as coloured, does not count a block with no registered grammar, and puts the check's structural refusals and the worker's failures in one `failed` class (§4.17); the check's two length re-checks count as output too large and past a page ceiling (§4.10).<br>e. No highlight.js version bump in W5h. The move from 11.11.1 to the shared library's 11.12.0 stays W8's to rule on (the 2026-10-12 spec's §8). | Four reviews of part 1 each found a new crafted shape that held the main thread inside highlight.js, and each fix was one more cap for one grammar or one shape. Caps tuned that way do not converge: the sweeps behind them list the shapes they did not cover. A deadline in a worker bounds wall time whatever a grammar does, and with highlight.js out of the main thread's imports, no input can reach its regexes there. Share renders no body and never highlights, so it need not wait. |

### Defects found along the way

Three pre-existing defects outside Docs, verified at `c62e22b9a`. U5 decides how each is handled.

1. **A pre-existing route defect.** An existing session-gated GET outside Docs mutates git state on the fleet box.
   - Docs does not touch it, and the Docs waves neither depend on it nor change it.
   - It is reported privately through GitHub private vulnerability reporting, as `SECURITY.md` asks, and then fixed in its own small PR after W3.
   - It is disclosed once that PR merges. This spec adds no further detail.
2. **No security headers.** The server sets none anywhere: no CSP, `nosniff`, `Referrer-Policy` or `X-Frame-Options`.
   - Inside the programme, every `/api/docs/*` response carries §5.3's set (W3), and the shell carries `frame-src 'none'` as a bundled meta (W6).
   - Outside it, a second small PR after W3 adds a global `onSend` baseline: `nosniff`, `Referrer-Policy: no-referrer`, `frame-ancestors 'self'`. It never overwrites a header a route set.
3. **No error boundary.** `pwa/src` has none; `pwa/src/main.tsx:13-17` renders `<App />` under `StrictMode` with no boundary. One render error therefore unmounts the whole console, and chat uses the same Markdown renderer.
   - Fixed inside the programme: boundaries at the root, the detail pane and each chat item in W4, and around each doc body in W5 (§4.12).

### Terminology

- **Default view.** A Docs page with no `?ref=`. It serves the origin default branch (§2 (c).1) and never overlays drafts.
- **Ref view.** A page with `?ref=<name>` (bare) or `?ref=refs/heads/<b>` or `?ref=refs/remotes/origin/<b>` (qualified). It serves the ref §2 (c) resolves, and overlays drafts when `baseEqual` holds.
- **Served ref.** `ref.served`, the full refname a tree answer resolved, together with `ref.commit`. Every later call in the visit pins to these two, and every page prints them.
- **Draft branch.** `Bd = ref.name`, the branch whose holder supplies drafts.
- **Holder.** The one worktree whose `worktree list` record reads exactly `branch refs/heads/<Bd>` and which passes the trust checks (§2 (d)). It may be anywhere on disk; a detached worktree never holds.
- **Draft.** A file in one of the four sections of the holder's working tree that differs from the holder's HEAD, as `status` or lie-mode hashing reports it. Its state is `modified`, `added`, `untracked`, `deleted`, `typechange` or `conflicted`.
- **Pin.** What a file read names: either a `CommittedPin {project, commit, servedRef, section, path}` or a `DraftPin {project, branch, head, section, path, fp}`. `fp` is the sha256 of the draft's bytes (§2 (e)).
- **baseEqual.** True when the holder's HEAD equals the served commit. A ref view overlays drafts iff it holds.
- **Hint.** The one-line banner that names uncommitted docs the page does not show, and links the view that does.
- **Permalink** (amended 2026-10-13). A GitHub URL that names a full commit id, never a branch: `https://github.com/<slug>/blob/<commit>/<path>`, or `/tree/<commit>/...`. Share sends one (§3.11, §4.16). View on GitHub keeps branch URLs.
- **Opened pin.** The pin of the file answer a leaf actually shows. For a moment it can differ from `pinFor(tree, page)`, the pin the current tree implies (§4.3), while a re-list is in flight.
- **Export and Download.** Download saves a file's original bytes (`downloadDocFile`, §5.4). Export saves a new, self-contained HTML file built from what the leaf shows (§4.17).
- **Closed label.** A worktree label drawn from a fixed set: "main checkout", "workspace <last segment>" or "another worktree". It never carries other path segments. Export uses it (§4.17).
- **Provenance shorthands.** `s2-decisions`, used in §3 and §4, means the §2 rulings in the decision log above (`Q1`–`Q4`, `s2-remedies`, `evidence`). "attack <n>" and "challenge accepted" name items of the design reviews whose remedies are folded in place. None of them names a separate document.

## §1 Architecture and units

Units by ring. Approved 2026-09-29, and updated only where §2–§7 moved a responsibility.

| Unit | Ring | Job |
|---|---|---|
| `shared/docs.ts` | L0 | Imports nothing. It declares once:<br>- `DOC_SECTIONS`: the four slugs mapped to repo paths;<br>- the `/docs/...` page grammar (`parseDocsPage`, `docsPageUrl`) and the one API URL builder (`docsApi`), used by the PWA and the server;<br>- the value grammars and caps;<br>- the wire types and the failure words (`DOCS_FAILURES`), with their retry class `DOCS_FAILURE_RETRY`;<br>- `admitDraft` and `entryView`;<br>- `contentClass` and the raster table;<br>- `resolveDocRef`;<br>- `githubBlobUrl` and, amended 2026-10-13, `githubPermalink`, which share one private URL assembler (§3.11);<br>- `DOCS_RESPONSE_HEADERS`. |
| `ccd docs-index` / `docs-tree` / `docs-show` / `docs-fetch` | fleet | The ONLY code that touches git or doc files, through one embedded python helper, `_docs_py`.<br>- `docs-tree` resolves a ref to a commit and lists the four sections. It reports the drafts of the one worktree that has that branch checked out, as facts; whether a draft overlays is decided by L0 `entryView`, never by ccd.<br>- `docs-show` returns one file's bytes from a commit or from that worktree, and reports whether the commit is on the served ref.<br>- `docs-fetch` fetches the default branch or one named branch, with a fixed refspec.<br>- `docs-index` lists every project's shape. |
| `server/src/docs/policy.ts` | L1 | Pure decisions: API query, ref and path validation (built from the L0 predicates); request provenance; the response representation for each content class; cache keys; `refreshDue` given the last fetch; `fetchBranchFor`; lane admission and wire estimates; the HTTP status (`DOCS_FAILURE_HTTP`). |
| `server/src/docs/ports.ts` | L2 | Two ports, `DocsReader {index, tree, show}` and `DocsFetcher {fetch}`, declared for the docs routes, which consume them. Each operation has its own failure union, with no shared null. Each is keyed by `DocsSourceId {node, project}`. |
| `server/src/docs/ccdsource.ts` | L3 | Calls the verbs through the existing ccd runner: the agent in remote mode, local ccd on a single box. It applies the tri-state cap gate, parses and classifies each answer without narrowing it, redacts again, and checks integrity and size. |
| `server/src/docs/routes.ts` (+ `hooks.ts`, `lane.ts`, `cache.ts`) | L4 | `GET /api/docs/projects`, `GET /api/docs/:project/tree`, `GET /api/docs/:project/file`, `POST /api/docs/:project/refresh`.<br>- They form one encapsulated plugin, registered beside `registerUpdateRoutes` (`server/src/server.ts:1629`).<br>- The hooks apply provenance and the response policy.<br>- They are session-gated and not `EXEMPT`.<br>- They decide nothing. |
| docs cache | L4-owned, L1-keyed | In memory and bounded. Committed content is keyed by (node, repo, blob), learned from (project, commit, path) through a listing map. Drafts are never cached. |
| `pwa/src/lib/markdown.tsx` (+ the parse pipeline in `pwa/src/lib/`) | PWA | The chat renderer, extracted from `MessageBubble` so that chat and docs share one pipeline that never renders raw HTML. Under U3 the pipeline carries the pre-scan, the parse worker, iterative `remarkAlerts` and `RenderBoundary`. |
| `pwa/src/screens/DocsScreen.tsx` (+ `pwa/src/docs/`) | PWA | The index, project, section and file views, and the mockup viewer.<br>- `router.ts` gains a search channel for `?ref=` (`useLocation`, `navigate`).<br>- `app.tsx` gains a route arm.<br>- The fleet header gains a Docs door, and session surfaces gain a "Docs on <branch>" row.<br>- Amended 2026-10-13: Share (`docs/share.ts`, `ShareSheet`) and Export (`docs/export/`, `ExportSheet`), in the PWA only (§4.16, §4.17). |

**Request flow.**
1. Open `/docs/<p>/specs/x.md?ref=ws/foo`. The service worker serves the shell.
2. `DocsScreen` parses the path with the shared grammar.
3. It sends `GET /api/docs/<p>/tree?ref=ws/foo`, carrying `x-ccrc-docs: 1`. The request passes the gate, the provenance hook and the read lane.
4. `ccd docs-tree` answers with the resolved ref, the commit, the fetch age, the worktree, and entries marked committed, modified or untracked. `entryView` decides every row from that answer.
5. It sends `GET /api/docs/<p>/file`, pinned either to that commit or, for a draft, to the worktree.
   - A committed pin also carries the served ref, so ccd can report `onRef`.
   - A draft pin carries the holder's HEAD and the draft's fingerprint.
   - The class cap travels as `--max-bytes`.
   - Because of the pin, a listing and its contents can never straddle a ref move.
6. The page renders. When the tree answer says `refreshDue`, the PWA fires one `POST /api/docs/<p>/refresh` (a fetch, then a fresh tree) and re-renders.

**Share and Export** (amended 2026-10-13) issue no docs request of their own. Share builds a GitHub URL from the tree and file answers already held. Export builds a file from the parse outcome and image bytes the visit already holds (§4.16, §4.17).

**Rulings recorded with §1.**
- This design supersedes the 2026-08-22 brief's T3.
- The tree still never names the standalone docs server, outside the two existing ruling comments that M7.9 locates. Retiring it is operator plumbing: this spec describes it (§7.4), and this repo does not perform it.
- **An inherited seam, not fixed here.** ccd builds project paths from a hard-coded `PROJECTS_ROOT=$HOME/projects` (`ccd/ccd:986`), while the agent and the server use `CCRC_PROJECTS_ROOT`. Docs is self-consistent, because every docs call, the index included (Q3), reads ccd's root, and `unknown-project` names that root (R8).

## §2 ccd protocol, git safety, draft semantics, freshness

This is one contract, assembled from the security, semantics and operations lenses and then hardened by an adversarial review whose remedies are folded in place. Where a later section tightened a value for a measured reason, a one-line note says so beside the value.

**Provenance tags.** "security M<n>", "semantics M<n>", "ops M<n>" and "sheet A/B §n" name grounding measurements taken during the brainstorm. They are kept as provenance, and each citation states the result it supports.

### Measurements

All on git 2.43.0, kernel 6.8.0-137, ext4, in a disposable lab outside the tree.

- **MM1: the filter neutraliser works, but only with `required` overridden.** `status` was run on a stat-dirty `*.md filter=probe` file whose clean driver writes a marker.
  - With `-c filter.probe.clean=`: no marker was written, rc 0. `-c filter.probe.process=` with a process driver gave the same result.
  - With the repo also setting `filter.probe.required=true` and that override omitted: `fatal: … clean filter 'probe' failed`, rc 128.
  - So the neutraliser is all three of `clean=`, `process=` and `required=false`.
- **MM2: mtime granularity is about 1 ms.**
  - Same-size rewrites gave between about 500 and 760 distinct `st_mtime_ns` values per 2000 writes. The count varies; the roughly 1 ms tick does not.
  - A stat-only fingerprint therefore misses a same-size edit made within one tick, so fingerprints are content hashes.
- **MM3: `for-each-ref` patterns.**
  - The pattern `refs/heads/ws2` also matched `refs/heads/ws2/foo`, so an exact-refname filter is required.
  - One call takes several patterns. A pattern that matches nothing gives rc 0 and empty output.
  - `refs/remotes/*` can hold an annotated-tag object (`%(objecttype)`=tag, `%(*objecttype)`=commit). `refs/heads/*` cannot: `update-ref` refuses with "trying to write non-commit object".
- **MM4: `for-each-ref` hides a dangling symref.** With `refs/remotes/origin/HEAD` pointing at a missing ref, `for-each-ref` omitted it silently (rc 0, no output). `symbolic-ref -q` printed the target (rc 0). Telling "dangling" apart from "unset" therefore needs `symbolic-ref`.
- **MM5: `ls-files -z -v -s`** prints `<tag> <mode> <index-blob> <stage>\t<path>`, for example `S 100644 7898… 0\tdocs/…`.
  - The lie-mode check can therefore compare against the index blob in the same spawn.
  - A lowercase `s` means skip-worktree plus assume-unchanged.
  - An unmerged path gives tag `M`, with stage 1–3 entries.
- **MM6: fetch flags.** `git fetch -h` lists `--[no-]write-fetch-head`, `--[no-]auto-gc`, `--[no-]auto-maintenance`, `--[no-]show-forced-updates`, `--[no-]tags`, `--[no-]prune` and `--[no-]recurse-submodules`.
- **MM7: worktree census, fleet-wide: 366 worktrees.**

  | Where | Count | Of which |
  |---|---|---|
  | ws-add workspaces | 260 | 35 on `ws/*`, 168 on renamed branches, 57 detached |
  | under `<project>/.claude/worktrees` (Claude Code subagent and Workflow isolation, created under the project's main checkout) | 64 | 46 on their own branches, 18 detached |
  | session scratch directories under `/tmp` | 23 | 5 on branches |
  | main checkouts | 16 | |
  | elsewhere | 3 | |

  - One branch is held live by two Workflow worktrees at once.
  - 0 of 166 worktree-held branches are behind origin (semantics M4).
- **MM8: drafts on the default branch.** Three projects' main checkouts sit on their default branch with uncommitted docs in the four sections: 36, 3 and 1 files.
- **MM9: two trust gaps, reproduced by the review.**
  - A per-worktree `core.worktree` redirect makes a worktree's status read a different directory from the one its record names.
  - A `.git` file or symlink at project P, pointing at project Q's git directory, passed the old discovery, so P served Q's content under P's name.
- **Code read.**
  - `_pr_py` already runs git from python: `def git(main,*args)` → `subprocess.run(['git','-C',main,*args])`, at `ccd/ccd:5396`.
  - The agent dispatches `req` frames with `handleReq(...).catch`, with no await and no semaphore (`agent/src/server.ts:816-829`).

---

### (a) Verbs, argv, grants, caps, builders, budgets

#### Shape

Each verb has a bash front and one embedded python helper.

**The bash front**, `cmd_docs_<verb>`, does three things in order:
1. **An exact arity and flag-order check**, including the `--max-bytes` grammar. A bad shape gives `die "usage: ccd docs-… "`, rc 1, which is the server-bug class.
2. **A python probe**, `python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 3)'`.
   - If it fails, the front prints one fixed ASCII line and exits rc 0: `{"v":1,"verb":"docs-<verb>","ok":false,"elapsedMs":0,"failure":"helper-unavailable","detail":"python-too-old"}` when the probe exits 3, and the same line with `"detail":"python-missing"` for any other non-zero exit, `command not found` included.
   - Writing that line needs no quoting, so it needs no python.
   - This probe holds the version floor's one definition (§7.2).
3. **`_docs_py <verb> "$@"`**, with the program on fd 3, following the `_pr_py` idiom (`ccd/ccd:5347-5361`).

**The helper `_docs_py`** does all value validation, every git call, NUL parsing, the `openat` walks, hashing, encoding, redaction and the single stdout write.
- It reads every value **by fixed index**, from the same shape the bash front checked. It never uses `argparse`, `getopt` or `allow_abbrev`, so a value such as `-h` or `--commit` is always a value.
- It runs as **one python process per verb call**. Start-up costs 30–50 ms (ops M3).

#### Placement

- **One block** holds the verb bodies, `_docs_py` and every docs constant. It goes after `:21428`, the highest cited anchor, and above the dispatcher guard (`ccd/ccd:23550`). It shifts the guard, the dispatcher arms and the usage line, which are cited, so the W1 citation re-measure covers them along with the caps-block shift.
- **What does shift.** The caps lines (below) shift everything after `:8375`, `:21428` included. The arms and the usage edit shift everything from `:23551`. The plan therefore carries a citation re-measure task.
- **The arms** go after `pr-state)` (`:23583`), indented two spaces, one per verb:
  ```
    docs-tree)  shift; cmd_docs_tree "$@" ;;
  ```
  The dispatcher regex that must match them is at `server/test/ccd-archive.test.ts:194`.
- **Edited in place:**
  - the usage string at `:23585`;
  - `_pr_py`'s "The ONE embedded helper" comment (`:5347`), already loose because other embedded python exists, for example `:8404`;
  - `:1527`'s "ccd makes no outbound network call", already false at `:6938` and `:12288`.

  The two comments keep their line counts.
- **Restamp** `ccd/ccd` last, with `markGenerated`.

#### Verbs (final arity; `docs-v1` names exactly this argv)

| Verb | Exact argv | Tokens after the verb | Grant | `REQUIRED_VERB_FLAG` | `CCD_ARGV` builder |
|---|---|---|---|---|---|
| docs-index | `docs-index --all` | 1 | `['docs-index','--all']` | `'--all'` | `docsIndex()` |
| docs-tree | `docs-tree --project P`<br>`docs-tree --project P --ref R` | 2, 4 | `['docs-tree','--project']` | `'--project'` | `docsTree(project, ref: string \| null)` |
| docs-show (committed) | `docs-show --project P --commit C --ref R --section S --path X --max-bytes N` | 12 | `['docs-show','--project']` | `'--project'` | `docsShowCommitted(project, commit, servedRef, section: DocSectionSlug, path, maxBytes: number)` |
| docs-show (draft) | `docs-show --project P --draft-branch B --head H --section S --path X --fingerprint F --max-bytes N` | 14 | same grant | same | `docsShowDraft(project, branch, head, section: DocSectionSlug, path, fp, maxBytes: number)` |
| docs-fetch | `docs-fetch --project P`<br>`docs-fetch --project P --branch B` | 2, 4 | `['docs-fetch','--project']` | `'--project'` | `docsFetch(project, branch: string \| null)` |

- **Mode.** The third token after the verb (`--commit` or `--draft-branch`) picks the `docs-show` mode.
- **The two `docs-show` values the server supplies:**
  - **`--ref R`** is the tree answer's `ref.served`, in the qualified grammar only. ccd uses it for one thing, the `onRef` provenance check in (e). It never uses it to choose bytes.
  - **`--max-bytes N`** is `DOCS_CLASS_CAP[contentClass(path)]`, the class cap the server chose (§6.1). ccd enforces `min(N, DOCS_MAX_FILE_BYTES)` and holds no extension list.
- **Builders validate nothing.** Values "reach ccd unvalidated by this builder", as the house rule says (`server/src/ccdargv.ts:414-418`, `:548-551`). The one type-level closure is `section: DocSectionSlug`.
- **`EXEC_COMMANDS` is unchanged** (`agent/src/whitelist.ts:192`).
- **Every verb is enrolled in `REQUIRED_VERB_FLAG`** (`:310-314`). A bare-verb grant is then both a compile error (`IllegalGrant`) and a boot refusal (the audit).
- **What `docs-show` never takes:**
  - no `--blob` flag, because a blob sha alone would read any object in the store;
  - no `--worktree` flag, because ccd resolves the worktree itself.

#### Value grammars

**Where they live.**
- Each grammar is declared once in `shared/docs.ts` as a pattern-body string. `_docs_py` holds exactly one single-line literal copy of each, and a parity test extracts them.
- Python matches with `re.fullmatch`, which avoids python's `$`-before-newline hazard. TypeScript matches with `new RegExp('^(?:'+body+')$','u')`.
- L1 `policy.ts` applies the same grammars through the L0 predicates, so bad input gets a 400 without an agent round trip.
- Every grammar line is pure ASCII source. Non-ASCII code points are written only as `\uXXXX` (or `\u{…}` in TS).
- **There is no runtime `check-ref-format` call.** The ref grammar is a proved strict subset of what git accepts (sheet B §2), so that call could never go red. The proof lives in a fuzz test instead.

```
project      [A-Za-z0-9_][A-Za-z0-9._-]{0,99}
bare ref     (?!HEAD$)(?!refs/)(?!.*\.\.)(?!.*\.lock(?:/|$))(?!.*\.(?:/|$))[A-Za-z0-9][A-Za-z0-9._-]*(?:/[A-Za-z0-9][A-Za-z0-9._-]*)*   (≤ 200 chars)
qualified    (?:refs/heads/|refs/remotes/origin/) + <bare ref>
commit, head [0-9a-f]{40}|[0-9a-f]{64}
section      specs|plans|product-design|conventions           (generated from DOC_SECTIONS)
rel path     (?!/)(?!.*/$)(?!.*//)(?!(?:.*/)?\.\.?(?:/|$))[^\u0000-\u001f\u007f-\u009f]{1,1024}   + the category check
fingerprint  [0-9a-f]{64}                                     (sha256 of the draft bytes)
max-bytes    [1-9][0-9]{0,7}                                  (checked by the bash front: a bad N is a usage error)
```

- **project.** The first character is `[A-Za-z0-9_]`, so a project name can never start with `-` or `.`. That is stricter than `_ws_project_valid` (`ccd/ccd:6165-6180`), which admits a leading `-`. Docs is read-only, so being stricter is safe. A directory name that fails the grammar, a dash-leading one included, is counted in docs-index's `unlisted`, never listed.
- **bare ref.** Sheet B: 0 of 2197 real names are rejected, and the accepted strings form a strict subset of `check-ref-format` over 4641 fuzz strings. The grammar excludes `* : + ^ ~ @{`, so it cannot widen a refspec.
- **qualified.** Only `--ref` accepts this grammar. TS derives it by concatenation, python by the same concatenation, and parity compares the derived strings.
- **commit, head.** The length must equal the repo's object format, otherwise `bad-commit`. Short shas are refused, because `cat-file` accepts them (sheet B §7).
- **rel path.**
  - **Category check.** No code point may have Unicode general category `Cf`, `Zl`, `Zp`, `Co` or `Cn`, or be a variation selector (U+FE00–U+FE0F, U+E0100–U+E01EF).
    - The categories are declared once as `DOCS_PATH_EXCLUDED_CATEGORIES`, and the selector ranges once beside them.
    - TS turns them into a `\p{…}` lookahead under the `u` flag. Python applies them as a `unicodedata.category` post-check after `fullmatch`.
    - Parity compares the two lists textually and the verdicts over one corpus.
    - The check covers every bidi control and line or paragraph separator that the earlier hand-picked list named (U+061C, U+200E, U+200F, U+2028, U+2029, U+202A–U+202E, U+2066–U+2069), plus zero-width and private-use characters.
  - **Bytes.** The path must be strict UTF-8: python re-encodes argv with `surrogateescape` and decodes strictly. It is at most 1024 bytes, each component at most 255 bytes, and at most 16 deep.
  - **Display.** The PWA marks any non-ASCII name visibly (§4).

#### Caps

**The caps lines.** Append after `echo child-argv-v1` (`:8374`) and before `}` (`:8375`):
```
echo docs-tree
echo docs-show
echo docs-fetch
echo docs-index
echo docs-v1
```

**What changes with them.**
- The anchor shift starts at `:8375`, which is why the plan carries a citation re-measure task.
- Add `'docs-v1'` to `KNOWN_CAPABILITY_TOKENS` (`server/test/ccd-archive.test.ts:154`), together with `toContain(DOCS_CAP)`.
- Declare `DOCS_CAP = 'docs-v1'` once, in `server/src/ccdargv.ts` beside `WIN_SIZE_CAP` (`:719`).
- Add `docs-index`, `docs-tree`, `docs-show` and `docs-fetch` to `CAP_GATED_VERBS` (`server/test/verb-gate.test.ts:87`).
  - The set holds **verb names**: the test resolves each `CCD_ARGV` key through `VERB_OF` (`:110`, `:233`), which is derived from each builder's `built[0]` under a four-string probe.
  - Both `docs-show` builders therefore resolve to `docs-show`. Every docs builder must build under that probe without throwing, or gain a `PROBE_ARGS` entry.

**The gate.** It is a tri-state, inside the one adapter function that calls `CCD_ARGV.docs*(`:

```ts
const verbs = state.ccdVerbs;
if (verbs === null || !verbs.includes('caps')) return fail('caps-unknown');
if (!capSupported(state, DOCS_CAP)) return fail('unsupported');
```

- Both answers are decided before any exec.
- **A list that lacks `caps` measured nothing.** Every real `ccd caps` lists `caps` itself (`ccd/ccd:8200`). An agent whose boot read failed seeds `[]` (`agent/src/server.ts:883-889`, `?? []`). Folding that into "ccd too old" would give the wrong remedy (§7.1).
- **The literal `capSupported(` call** in that scope is what `verb-gate.test.ts:238` accepts for a verb in `CAP_GATED_VERBS`.
- **Why `capSupported` cannot stand alone.** On its own it folds "agent not ready" into "ccd too old" (`server/src/ccdargv.ts:742-749` returns false on null). Those two cases have different remedies.

#### Budgets

The helper enforces them.
- Each git call runs under `Popen(start_new_session=True)`.
- At the deadline the helper sends `killpg` SIGTERM, then SIGKILL 2 s later. That reaches the `git-remote-https`, ssh and `git-lfs` grandchildren.
- A whole-helper deadline wraps all the calls.

**Invariant:** helper deadline + 2 s grace + 5 s < runner budget.

| Verb | Per-call bounds | Helper deadline | `CCD_VERB_TIMEOUT_MS` (`server/src/remote/runner.ts:27`) |
|---|---|---|---|
| docs-index | 5 s | 12 s | 20 000 |
| docs-tree | ref calls 5 s; `ls-tree`, `worktree list`, `status` 8 s; `rev-list --count` 2 s soft (gives `count:'timeout'`) | 12 s | 20 000 |
| docs-show | 5 s; `merge-base --is-ancestor` for `onRef` 2 s soft (gives `unmeasured`) | 7 s | 15 000 |
| docs-fetch | fetch 40 s | 45 s | 60 000 |

- A per-call expiry answers `git-timeout {step}`, except inside the draft phase, see (d). A fetch expiry answers `fetch-timeout`.
- Local mode's `realRunner` has no timeout (`server/src/exec.ts:60-73`), so these bounds are the only ones there.
- **Measured costs:**
  - `worktree list`: 0–30 ms warm at 83 worktrees (ops M1), 0.434 s cold (sheet B);
  - `ls-tree`: 11–63 ms;
  - `cat-file` of 1.3 MB: 17–26 ms;
  - `rev-list --left-right --count`: at most 0.40 s (semantics M5);
  - the `ccd` floor: 60–90 ms (ops M2).

#### The hardened git runner `_docs_git` (python)

- **argv prefix:** `git --no-pager --no-optional-locks -c core.fsmonitor=false -c core.hooksPath=/dev/null -C <dir>`.
- **stdin and stdout.** stdin is `DEVNULL`. stdout is read up to 16 MiB. Beyond that the answer is `too-many-entries`, except inside the draft phase, see (d).
- **Read-verb environment:** `os.environ` with **every `GIT_*` key deleted**. That covers `GIT_DIR`, `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT/KEY_n/VALUE_n` and `GIT_EXEC_PATH`. Then set:
  - `GIT_NO_LAZY_FETCH=1` (measured honoured on 2.43.0; which release introduced it is UNMEASURED);
  - `GIT_NO_REPLACE_OBJECTS=1` (security M5);
  - `GIT_CEILING_DIRECTORIES=<realpath(parent of dir)>` (security M4);
  - `GIT_TERMINAL_PROMPT=0`, `GIT_PAGER=cat`, `LC_ALL=C`.
- **Fetch environment:** the same, except that `GIT_SSH`, `GIT_SSH_COMMAND`, `GIT_ASKPASS`, `GIT_SSL_CAINFO` and `GIT_SSL_CAPATH` are kept if present. This keep-list is R2's subject; contingency `docs-fetch-keeplist` widens it per remote class.
- **Subcommand allowlist, read verbs:**
  - `rev-parse`, `symbolic-ref`, `for-each-ref`, `ls-tree`;
  - `cat-file`, `--batch-check` or `blob` only;
  - `worktree list`, `status`, `ls-files`;
  - `merge-base --is-ancestor`, `rev-list --left-right --count`;
  - `config --get` and `config -z --get-regexp`;
  - `log`, for `docs-log` only and only as one fixed row: `-c log.showSignature=false -c log.follow=false -c log.mailmap=false -c log.showRoot=true log --no-show-signature --encoding=UTF-8 --no-merges --format=%H%x00%P%x00%cI%x00%an%x00%s -z --name-only --end-of-options <commit> -- <section path>` (rich-docs spec A12, G4; amended 2026-11-15; W5b-1).
- **`docs-fetch`** may additionally run `fetch`.
- **Never used:** `show`, `diff`, `archive`, `checkout-index`, `--textconv`, `--filters`, `<commit>:<path>`, `remote set-head`, `check-attr`. `log` left this list for `docs-log`'s one row above (amended 2026-11-15; W5b-1).

---

### (b) Wire

#### The exit contract

Every docs verb either exits rc 0 with exactly one JSON line on stdout, or exits rc ≠ 0 with **empty** stdout.

- **One write.** Python writes once, at the end, with `sys.stdout.buffer.write`.
- **Exceptions.** A top-level `try/except` turns any exception into rc 0 `helper-failed {detail}`, where `detail` is the last traceback line, at most 512 B, redacted.
- **Final guards, before writing:**
  - **tree and index:** the framed length must be at most `DOCS_MAX_LISTING_WIRE_BYTES` (1 MiB), otherwise `too-many-entries {count, bytes}`.
    - The framed length is `len(json.dumps(line, ensure_ascii=False).encode())`: the line as the agent will JSON-encode it inside its frame.
    - `DOCS_MAX_ENTRIES` still applies.
    - Tightened from the 6 MiB answer cap: the largest measured tree frames at about 52 KB (§6.0).
  - **show:** the line must be at most `DOCS_MAX_ANSWER_BYTES` (6 291 456), otherwise `too-large`.
- **The failure key is `"failure"`.**
  - `server/test/wsaudit.test.ts:57-60` scans the whole of `ccd/ccd` for `_reap_refuse <alpha>`, `"refused":"<w>"`, `"verdict":"<w>"` and `'!<alnum>`. The ccd source must never contain any of those shapes.
  - The scan is blind to the key `failure`, which is why that key is used.

#### Envelope

`{v:1, verb:'docs-tree'|'docs-show'|'docs-fetch'|'docs-index', ok:boolean, elapsedMs}`.

- A failure adds `failure` and `detail?` (at most 2 KiB, redacted), plus that word's context fields.
- Strings are strict UTF-8, written with `ensure_ascii=False`. Names that are not strict UTF-8 never reach the wire; they are counted in `unlisted`.

#### One redactor

`redact(s)` runs in the helper over **every** string derived from stderr or a traceback (`detail`, `stderrHead`, `helper-failed`'s `detail`). L3 runs it again over every string field of a failure body before anything reaches HTTP.

| Pattern | Becomes |
|---|---|
| `://[^/@\s]+@` | `://***@` |
| `[?&](access_token\|token)=[^&\s]+` | the separator, the key, `=***` |
| `gh[opsu]_[A-Za-z0-9]{20,}` | the prefix plus `***` |
| any line containing `Authorization:` | `Authorization: ***` |

The patterns are declared once in `shared/docs.ts`, and `_docs_py` holds one parity-checked literal copy of them (row 48).

#### Types (`shared/docs.ts`, L0, imports nothing; additive only, no `FLEET_PROTO` bump)

```ts
export const DOC_SECTIONS = { specs:'docs/superpowers/specs', plans:'docs/superpowers/plans',
  'product-design':'docs/product-design', conventions:'docs/conventions' } as const;
export type DocSectionSlug = keyof typeof DOC_SECTIONS;
type Sha = string;
export type DocsGithub = { state:'named'; slug:string /*owner/name*/ } | { state:'none' };   // §3.11
// DocsFetchFailure: the fetch words of (i)

export interface DocsTreeOk { v:1; verb:'docs-tree'; ok:true; elapsedMs:number; project:string;
  repo: { key:string /*32hex sha256(realpath(common-dir))*/; objectFormat:'sha1'|'sha256'; shallow:boolean };
  github: DocsGithub;
  ref: { requested:string|null; served:string /*full refname*/; name:string; side:'local'|'origin'; commit:Sha;
         via:'default:origin-head'|'default:origin-main'|'default:origin-master'|'default:local-main'|'default:local-master'|'local'|'origin'|'qualified';
         tried:{ ref:string; result:'resolved'|'absent'|'dangling'|'malformed'|'not-a-commit' }[];
         relation:'equal'|'local-only'|'origin-only'|'local-ahead'|'local-behind'|'diverged'|'unmeasured';
         counterpart: null | { ref:string; commit:Sha; ahead:number|null; behind:number|null; count:'measured'|'timeout'|'shallow' } };
  mainCheckout: { path:string; branch:string|null; head:Sha };
  sections: { slug:DocSectionSlug; path:string; state:'present'|'absent'|'not-a-directory'; count:number }[]; // all 4, DOC_SECTIONS order
  entries: DocsEntry[];
  unlisted: { count:number; byReason:Partial<Record<'invalid-utf8'|'unsafe-char'|'too-long'|'too-deep', number>> };
  drafts: DraftsFacts;
  freshness: { remote:'origin'|null; trackedRef:string|null;
               stamp: null | { okAgeMs:number|null; attemptAgeMs:number; lastOutcome:'ok'|DocsFetchFailure; okCommit:Sha|null };
               fetchHead: null | { ageMs:number; bytes:number } } }  // fetchHead is diagnostic only (sheet B §9)

export interface DocsEntry { section:DocSectionSlug; path:string /*rel*/;
  committed: null | { kind:'file'|'exec'|'symlink'|'submodule'; blob:Sha /*commit sha for submodule*/; size:number|null };
  draft: null | { state:'modified'|'added'|'untracked'|'deleted'|'typechange'|'conflicted';
                  kind:'file'|'symlink'|'directory'|'special'|'hardlink'|'foreign-owner'|'other-device'|'unreadable'|'absent';
                  size:number|null;
                  fp:Sha|null /*sha256(bytes); null iff not a regular file that passed the leaf checks and is ≤ DOCS_MAX_FILE_BYTES*/;
                  errno?:string; trust:'status'|'hash' } }

export type DraftsFacts =
  | { state:'holder'; branch:string; worktree:{ path:string; head:Sha; class:'main'|'workspace'|'other' };
      baseEqual:boolean; base:{ ahead:number|null; behind:number|null; count:'measured'|'timeout'|'shallow' } | null;
      caveats:('assume-unchanged'|'skip-worktree'|'filters-bypassed')[]; opaque:string[] /*nested-repo dirs*/ }
  | { state:'none'; branch:string; skipped:{ path:string; why:'prunable'|'missing-dir'|'unsafe-path' }[] }
  | { state:'ambiguous'; branch:string; candidates:string[] }
  | { state:'untrusted'; branch:string; worktree:string;
      why:'common-dir'|'toplevel-mismatch'|'foreign-owner'|'identity-changed'|'dubious-ownership' }
  | { state:'unreadable'; branch:string; worktree:string|null; step:'worktree-list'|'status'|'ls-files'|'filter-config'; detail:string }
  | { state:'unsettled'; branch:string; worktree:string }
  | { state:'too-many'; branch:string; worktree:string; count:number; bytes:number };

export interface DocsShowOk { v:1; verb:'docs-show'; ok:true; elapsedMs:number;
  source:'committed'|'draft'; section:DocSectionSlug; path:string; size:number; sha256:Sha;
  encoding:'utf8'|'base64'; text?:string; b64?:string;
  commit?:Sha; blob?:Sha; mode?:string; onRef?:'contains'|'not-contained'|'unmeasured';  // committed only; onRef always present there
  worktree?:string; branch?:string; head?:Sha; fp?:Sha }                                   // draft only (fp === sha256)

export interface DocsFetchOk { v:1; verb:'docs-fetch'; ok:true; elapsedMs:number;
  branch:string; trackedRef:string; defaultVia?:string /*iff no --branch*/;
  before:Sha|null; after:Sha; moved:'created'|'updated'|'unchanged'; stamp:'written'|'unwritten' }

export interface DocsIndexOk { v:1; verb:'docs-index'; ok:true; elapsedMs:number; unlisted:number;
  unwalked?:number;                                             // projects not reached before the helper deadline; absent when 0 (D-4157)
  duplicates: { repoKey:string; projects:string[] }[];          // every repoKey held by two or more rows
  projects: { project:string;
    state:'ready'|'not-a-git-repo'|'linked-worktree'|'shared-repo'|'partial-clone'|'no-default-branch'|'repo-unreadable';
    github:DocsGithub; repoKey?:string;
    default?:{ name:string; via:string; commit:Sha }; sections?:Record<DocSectionSlug, number|null>;
    sectionsOnDisk?:DocSectionSlug[] /*non-git dirs: 4 lstats*/; owner?:string|null; branch?:string|null;
    fetch?:{ okAgeMs:number|null; lastOutcome:string } }[] }
```

The server wraps these answers unchanged (§3.5): `DocsTreeResponse {tree, refreshDue}`, `DocsFileResponse {contentClass, show, from}`, `DocsProjectsResponse`, `DocsRefreshResponse`. `refreshDue` exists only on an ok tree.

#### Server classification (`server/src/docs/ccdsource.ts`, L3)

The adapter runs over the `CcdResult` from `server/src/lifecycle.ts:30-39`. Checks run in order, and every word is carried verbatim.

| # | Condition | Word |
|---|---|---|
| 0 | Before any exec | the tri-state gate in (a) |
| 1 | `killed` and `signal` are both `UNMEASURED`: the transport catch, `{code:1, stdout:'', stderr:msg}` (`server/src/remote/runner.ts:185`) | - `stderr === 'forbidden'` → **`not-granted`**. This is the agent's refusal (`agent/src/server.ts:324`), relayed at `server/src/remote/client.ts:316`.<br>- `'timeout'` → **`link-timeout`** (`client.ts:218`).<br>- anything else → **`link-failed {cause}`** (`disconnected`, `aborted`, …) |
| 2 | `killed === true` | `ccd-timeout`: the agent's budget fired |
| 3 | `signal` is a non-null string and `killed === false` | `ccd-killed {signal}` |
| 4 | `!ok` and `stdout !== ''` | `answer-overflow`. This is maxBuffer truncation, which reads as code 1 (sheet A §6). The exit contract makes it detectable, and it can happen only if a cap is broken. |
| 5 | `!ok` and `stdout === ''` | `ccd-fault {code, stderrHead}`: a `die`, an old ccd's usage line, or ENOENT |
| 6 | `ok`, but not exactly one line, not JSON, `v !== 1` or the wrong `verb` | `malformed-answer {why:'parse'\|'schema'}` |
| 7 | `ok:false` with a word outside the ccd set | `unknown-failure {word}`, never mapped onto a known word |
| 8 | show only | - `size` and `sha256` must match the decoded bytes, otherwise `malformed-answer {why:'integrity'}`.<br>- These must echo the request, otherwise `{why:'pin'}`: `commit`/`section`/`path`, or `branch`/`head`/`fp` for a draft.<br>- A committed `blob` must equal the listing's when the server holds one, otherwise `{why:'pin'}`.<br>- A committed answer without `onRef` is `{why:'schema'}`. |
| 9 | every answer | `Buffer.byteLength(stdout) > job.wire` gives `malformed-answer {why:'oversize'}`, with `console.warn('ccrc-server: docs answer over its declared bound')` (§6.2) |

Before a failure body leaves the adapter, every string field derived from stderr (`detail`, `stderrHead`, `cause`) passes through `redact` a second time.

---

### (c) Ref resolution

All of this runs in `M = $PROJECTS_ROOT/<project>`, after discovery (h). Git only ever sees fully qualified refs.

#### 1. Default view (no `--ref`)

1. `symbolic-ref -q refs/remotes/origin/HEAD` gives a target T, or unset.
   - T must match `^refs/remotes/origin/<bare>$`, otherwise it is `malformed`.
   - This spawn exists because `for-each-ref` hides a dangling symref (MM4).
2. One `for-each-ref --format='%(refname)%00%(objecttype)%00%(objectname)%00%(*objecttype)%00%(*objectname)' --end-of-options <T?> refs/remotes/origin/main refs/remotes/origin/master refs/heads/main refs/heads/master`.
   - Keep exact refname matches only (MM3).
   - A candidate is usable if it is a `commit`, or a `tag` whose peeled type is `commit`.
3. The rungs, in order:

   | Rung | Candidate | `via` |
   |---|---|---|
   | 1 | T, which must resolve; if it does not, `tried` says `dangling` | `default:origin-head` |
   | 2 | `refs/remotes/origin/main` | `default:origin-main` |
   | 3 | `refs/remotes/origin/master` | `default:origin-master` |
   | 4 | `refs/heads/main` | `default:local-main` |
   | 5 | `refs/heads/master` | `default:local-master` |
   | — | none | `no-default-branch {tried}` |

- **Sides.** Rungs 1–3 serve the origin side (`side:'origin'`). Rungs 4–5 cover a repo with no `refs/remotes/*` (sheet B §3). They are a deliberate fallback inside the ruling "origin default branch only": that ruling means never the checked-out branch and never drafts, and a repo with no origin at all still gets its local default branch, labelled `default:local-main` / `default:local-master` on every page.
- **Never** use the checked-out branch, and never use the local default when an origin rung resolved. Main checkouts sit on feature branches, and local `main` is 44 commits behind `origin/main` on one repo (security M9).

#### 2. `--ref refs/heads/<b>` or `--ref refs/remotes/origin/<b>`

- That exact ref is used, with `via:'qualified'`. There is **no fallback to the other side**.
- If it is absent, the answer is `unresolved-ref {tried:[it]}`.

#### 3. `--ref <b>` (bare): Q2, the newer side wins

- One `for-each-ref` covers `refs/heads/<b>`, `refs/remotes/origin/<b>` and `refs/tags/<b>`, with the exact filter.
- The tags row is used only for the hint below.
- Candidates that do not peel to a commit are excluded. If every candidate is excluded, the answer is `ref-not-commit {ref, type}`.
- L is `refs/heads/<b>` and R is `refs/remotes/origin/<b>`:

| Present | Test | Served | `relation` |
|---|---|---|---|
| neither | — | `unresolved-ref {tried:[L,R], suggest?, hint?}` | — |
| L only | — | L | `local-only` |
| R only | — | R | `origin-only` |
| both, equal | — | L (so drafts can apply) | `equal` |
| both | `merge-base --is-ancestor L R` rc 0 | R | `local-behind` |
| both | `merge-base --is-ancestor R L` rc 0 | L | `local-ahead` |
| both | both rc 1 | L | `diverged` |
| both | rc ≥ 2, or the repo is shallow | L | `unmeasured` |

- `suggest` is set only when `<b>` starts with `origin/` and the remainder resolves. That is the old `?ref=origin/<b>` trap, now answered truthfully.
- `hint:'tag'` is set when `refs/tags/<b>` exists. Tags are never served.

#### 4. Counterpart

- The counterpart is the other side of the served name: for a served `refs/remotes/origin/<n>` it is `refs/heads/<n>`, and for a served `refs/heads/<n>` it is `refs/remotes/origin/<n>`. This holds for every way a ref is chosen: a bare name, a qualified ref, and every default rung.
- `relation` is always computed from the served ref and its counterpart with the table in 3 (the ancestry tests). A missing counterpart gives `local-only` when the served side is local, or `origin-only` when it is origin; `counterpart` is then `null`. A qualified ref changes only which side is served, never how `relation` is computed.
- Counts come from `rev-list --left-right --count --end-of-options S...K`, with a 2 s soft bound. If that runs out, `count:'timeout'`. A shallow repo gives `count:'shallow'`.

#### 5. Only `origin` is consulted

A second remote (one measured repo has one) is never read.

#### 6. What pages pin to

`ref.served` plus `ref.commit` are the only values any later call pins to. Every page, leaves included, prints the served refname, the short commit and `via`.

**Refs are never ambiguous.** They are fully qualified with a fixed precedence. Ambiguity exists only among worktree holders, see (d).

---

### (d) Draft overlay

#### Draft branch and holder

- **The draft branch** is `Bd = ref.name`.
  - In the default view it is the discovered default branch's name. Its holder's facts feed only the hint, never an overlay.
  - In a ref view it is the branch part of the bare or qualified name.
- **Holder enumeration.** Run `worktree list --porcelain -z` once in M and parse its NUL-separated records (sheet B §4).
  - A **holder** is a record with exactly `branch refs/heads/<Bd>`.
  - Records that are `prunable`, whose path does not open as a directory, or whose path is not strict UTF-8 go into `skipped[]` with a reason.
  - The first record is `mainCheckout`. A detached worktree is never a holder: its uncommitted files are scratch copies, not "the draft", so they are not addressable.
  - `%(worktreepath)` is not used, because it hides duplicates and names deleted worktrees (security M3, semantics M1).
  - `_ws_branch_holders` is not reused, because it reads non-`-z` porcelain.
- **Location is not restricted.** Holders are found wherever git records them: ws-add workspaces, `<project>/.claude/worktrees`, session scratch directories under `/tmp`, the main checkout (MM7). Location is reported only as `class` (`'main'|'workspace'|'other'`).

| Holders | `drafts` |
|---|---|
| 0 | `none` |
| ≥ 2 | `ambiguous {candidates}`: committed only, never picked. This happens live, for example with two Workflow worktrees on one branch (MM7). |
| enumeration failed, overflowed or timed out | `unreadable {step:'worktree-list', detail}`, never folded into `none` |
| exactly 1 | the trust checks, then the snapshot below |

#### Holder trust (every check, in order; any failure gives `untrusted {why}`, committed only)

1. **Common dir and toplevel.** Run `rev-parse --path-format=absolute --git-common-dir --show-toplevel` in W, with the ceiling set to W's parent.
   - The common dir must equal the project's, otherwise `why:'common-dir'`. This is `_ws_common_dir`'s stray-`git init` guard.
   - The toplevel must equal `realpath(W)`, otherwise `why:'toplevel-mismatch'`. This closes the per-worktree `core.worktree` redirect (MM9).
2. **Ownership.** `detected dubious ownership` in stderr gives `why:'dubious-ownership'`.
3. **Owner.** Open W with `O_RDONLY|O_DIRECTORY`. `fstat(fd).st_uid` must equal `geteuid()`, otherwise `why:'foreign-owner'`.
4. **Identity.** Record W's `(st_dev, st_ino)` from `stat(W)` during step 1. The `O_DIRECTORY` fd that every later walk starts from must `fstat` to the same pair, otherwise `why:'identity-changed'`.

`docs-show` repeats all four checks on its own re-enumerated record. A failure there answers `untrusted-worktree {why}`.

#### Snapshot (exactly one trusted holder W, with record HEAD H)

1. **Filter neutralisers.** Run `config -z --get-regexp '^filter\..*\.(clean|process|required)$'` in W.
   - For each driver name matching `^[A-Za-z0-9._-]+$`, `status` gets `-c filter.<n>.clean= -c filter.<n>.process= -c filter.<n>.required=false`. This is measured to disable both driver kinds and to avoid the rc 128 required failure (MM1).
   - A name outside that grammar gives `unreadable {step:'filter-config'}`, and status is not run.
   - Any neutralised filter adds the `filters-bypassed` caveat.
   - `--attr-source=<empty tree>` is rejected: it gives false `.M` under eol attributes (sheet B §6).
2. **Status:**
   ```
   status --porcelain=v2 -z --branch --no-ahead-behind --no-renames --untracked-files=all --ignore-submodules=all -- <4 DOC_SECTIONS paths>
   ```
   - `# branch.oid` must equal H, otherwise the phase is retried once.
   - `--no-ahead-behind` is used because the header is read only for `branch.oid` and `branch.head`, and the ahead/behind walk is unbounded.
3. **Lie-mode read:** `ls-files -z -v -s -- <4 paths>` (MM5).

**The draft phase degrades; it never fails the tree.** Steps 1–3 and the draft reads below form the draft phase.
- A `status` or `ls-files` stdout overflow (16 MiB) gives `too-many {count: records parsed before the cut, bytes: bytes read}`.
- A per-call timeout gives `unreadable {step, detail:'timeout'}`.
- So does the helper deadline (D-4164). The draft reads check it per path (`step:'status'` for the status-listed reads, `'ls-files'` for the lie-mode reads), and the phase runs on the helper deadline less a 2 s tail that `mainCheckout`'s fallback keeps. `remote.origin.url` is read before the phase, and a committed listing already over `DOCS_MAX_ENTRIES` skips the phase, because the answer is `too-many-entries` either way.
- In all these cases the committed listing still answers in full.

#### Classification

Paths are first filtered by section prefix and by the path grammar. Paths that fail go to `unlisted`.

| Record | `draft.state` |
|---|---|
| `1` with M in X or Y, and no A, D or T | `modified` |
| `1` with A in X or Y, including intent-to-add `.A` | `added` |
| `1` with D in X or Y | `deleted` (`kind:'absent'`) |
| `1 AD` | dropped |
| `1` with T | `typechange` |
| `u …` | `conflicted`. The bytes, conflict markers included, are served with a badge. |
| `? path` | `untracked` |
| `? path/` | not an entry; goes to `opaque[]` (nested repo) |
| `2 …` or any unknown type | the whole drafts result becomes `unreadable {step:'status', detail:'unexpected-record'}` |
| ignored | never requested, never listed |
| lowercase tag (assume-unchanged) or `S`, with no status record | decided by hashing (below) |

**Lie-mode hashing.**
- Assume-unchanged, file absent: `deleted {trust:'hash'}`.
- Skip-worktree, file absent: no draft (sparse checkout); the entry stays committed.
- A present regular file is hashed git-blob style and compared with the index blob. If they differ: `modified {trust:'hash'}`.
- Either tag adds a caveat.

**Draft facts.**
- Every non-deleted draft path is walked with the `openat` rule in (f), including its leaf checks. The walk gives the entry its `kind`.
  - A regular file that fails a leaf check gets `kind` `hardlink`, `foreign-owner` or `other-device`, and `fp:null`. It is never read.
- A regular file of at most `DOCS_MAX_FILE_BYTES` that passes the leaf checks is read once: `fp = sha256(bytes)`, and `size` comes from that read.
- A larger file gets `fp:null` and keeps its `size`.
- A stat fingerprint is **not** used: mtime has about 1 ms granularity here (MM2).
- The aggregate draft read budget is `DOCS_DRAFT_HASH_BUDGET` = 32 MiB, and the count limit is `DOCS_MAX_DRAFTS` = 1000. Past either, the result is `too-many {count, bytes}`: committed only, with a banner.

**Race guards.**
- **Revert race.** When `baseEqual`, a `modified`, `typechange` or `conflicted` draft whose git blob id equals the committed blob at C is dropped: it was reverted after status ran.
- **Head bracket.** After the reads, run `rev-parse --verify --end-of-options HEAD` in W. If it is not H, retry once. If it still differs, the result is `unsettled`, with no draft entries.

**Facts only.** ccd emits `baseEqual = (H === ref.commit)`. When that is false it also emits `base` counts (2 s soft bound). ccd decides nothing about display.

#### What overlays (L0, pure: `admitDraft(e, d)` and `entryView(e, d, mode)` in `shared/docs.ts`; full table in §4.6)

```ts
admitDraft(e, d) = d.state === 'holder' && d.baseEqual && e.draft !== null
overlay          = mode === 'ref' && admitDraft(e, d)        // mode: 'default' when the page has no ?ref=
```

- **The default view never overlays.** Every row and leaf is the committed entry at C.
  - **The hint.** When `drafts.state === 'holder'` and n > 0 entries carry a draft, the page shows "n uncommitted docs in <worktree> on <branch>" and links the same page at `?ref=refs/heads/<branch>`.
  - The link uses the qualified local ref: a bare name serves origin whenever local is behind (Q2), and the drafts would then not overlay.
- **A ref view overlays iff `baseEqual`.**
  - **The base hint.** Otherwise it shows "n uncommitted docs in <worktree> are based on local <branch> at <short H>; this page shows <served>", linking `?ref=refs/heads/<branch>`.
  - `baseEqual` is false in a ref view only in two cases. The first is when the origin side is served while the local branch is at another commit: `local-behind`, or a qualified `refs/remotes/origin/<b>`. MM7 measured 0 of 166 such branches. The second is when the holder committed between resolution and the snapshot.
- **The effective file wins.** In an overlay, the draft is what a row opens:

| Draft layer (overlay) | Opens | Offers |
|---|---|---|
| `modified`, `conflicted` (file with `fp`) | the draft bytes | the badge; "open committed version" |
| `added`, `untracked` (file with `fp`) | the draft bytes | badge "draft · new" |
| `deleted` | the committed bytes | banner "deleted in <worktree> (uncommitted)" |
| `typechange` | the committed bytes | a note; the draft is never read |
| `fp:null`, or `kind` `unreadable`, `symlink`, `directory`, `special`, `hardlink`, `foreign-owner`, `other-device` | the committed row (none for a new file) | withheld marker: `too-large`, `unreadable` or `not-a-file` |

- **Open committed version.** It is offered iff the row opens the draft and `committed.kind` is `file` or `exec`, on a page that is not a version page; a version page (rich-docs G6) is committed already and offers none (amended 2026-11-16; W5b-2). It navigates to the same leaf with `view=committed`, which opens `CommittedPin(ref.commit, ref.served, section, path)` from this visit's tree. The commit itself is never in the URL (§3.1).
- **One badge function.** Directory rows and leaf headers both call `entryView`, which closes the old disagreement between leaf and directory badges.
- **Doors.** A session's "Docs on <branch>" link names the branch its worktree holds now (`FleetSession.branch`), never an assumed `ws/<slug>` (§4.8).

---

### (e) Consistency pins

**CommittedPin `{project, commit, servedRef, section, path}`.**
- It is immutable. `docs-show` never resolves a ref to choose bytes.
- A pinned commit that has since been gc'd answers `unknown-commit`, and the PWA re-lists once. On a version page (rich-docs G6), whose commit is the URL's `at`, it does not: the read fails, and the page says "This box's copy of the repository has no commit <short>." (amended 2026-11-16; W5b-2).
- **Provenance.** After the read, `docs-show` runs `merge-base --is-ancestor --end-of-options C R` with `R = --ref`, under a 2 s soft bound.

  | Result | `onRef` |
  |---|---|
  | rc 0 | `contains` |
  | rc 1 | `not-contained` |
  | R absent or not a commit, rc ≥ 2, or a timeout | `unmeasured` |

  - The PWA banners `not-contained`: "this commit is no longer on <ref>".
  - Any commit stays readable, so pins survive force-pushes, but a fork-PR, stash or dangling commit can never pass as being on the branch.
- **Where a commit comes from.** A commit reaches a request only from a tree answer of the same visit, or from a version page's `at=`, the one commit the page grammar carries, on a leaf (§3.1; rich-docs A14; amended 2026-11-16; W5b-2).

**DraftPin `{project, branch, head, section, path, fp}`.** It is never cached. `docs-show` checks, in this order:
1. **Holder.** Re-enumerate the holder with the (d) rule.
   - None → `worktree-gone`.
   - Two or more → `ambiguous-worktree {candidates}`.
   - A failed trust check, identity included → `untrusted-worktree {why}`.
   - `worktree list` itself fails or times out → `git-failed {step:'worktree-list'}` or `git-timeout {step:'worktree-list'}`, never folded into `worktree-gone`.
2. **HEAD.** The record's HEAD must equal `--head`, otherwise `worktree-moved {head}`.
3. **Walk.** Walk with `openat` from the trusted fd, as in (f).
   - The leaf must be `S_ISREG` and pass the leaf checks, and its size must be within `min(N, DOCS_MAX_FILE_BYTES)`.
   - In a pinned read, `ENOENT` at the leaf answers `draft-changed {now:'absent'}`. Every other leaf outcome answers as (f)'s worktree table does: `ELOOP` gives `not-a-file {kind:'symlink'}`, and a leaf that is not `S_ISREG` gives `not-a-file {kind:'special'}` (rows 27 and 28).
   - A regular file that fails a leaf check answers `not-a-file {kind}`.
4. **Read.** Read at most size + 1 bytes, then `fstat` again. `(ino, size, mtime_ns, ctime_ns)` must be unchanged.
5. **Hash.** `sha256(bytes)` must equal F, otherwise `draft-changed {now:'present'}`. No `draft-changed` ever carries a hash or a size.
6. **HEAD again.** Re-verify HEAD in W. A change gives `worktree-moved`.
7. **Emit** the bytes that hashed to F.

**Why re-running status is unnecessary.**
- The content hash acts as a read capability. A caller can obtain a matching F only from a tree listing, and listings come from status, which never includes ignored files.
- Withholding the current hash on a mismatch keeps a guessed path from turning into a hash oracle.

**Assets (the asset rule).** It covers Markdown images now and HTML mockup assets in §5.6.3.
- **A committed page resolves every asset at its own commit C, and nothing else.** That covers every default-view page, every `view=committed` leaf, and every ref-view leaf that opens committed. Each asset that is a committed file at C (kind `file` or `exec`) is a `CommittedPin(C, servedRef, …)`, even when the asset has a draft; any other asset is missing.
- **A draft page** exists only when `baseEqual`, so H = C.
  - An asset that is itself an admitted `modified`, `added`, `untracked` or `conflicted` draft with an `fp` uses a `DraftPin` with that `fp`.
  - An asset whose draft is `deleted` is missing (`deleted-in-worktree`). One whose draft is `typechange`, withheld or `fp: null` is missing (`draft-withheld`); a typechange draft is never read ((d)). Neither falls back silently to the committed bytes.
  - An asset with no draft uses `CommittedPin(C, servedRef, …)` when it is a committed file at C, and is missing otherwise.
  - Markdown images (§4.11) and mockup assets (§5.6.3) follow this one rule.
  - A draft page that embeds a `DraftPin` asset shows the page-level badge "embeds N uncommitted assets", and each such embed wears a draft chip.
- So no page ever mixes the served base with an author's base, and no draft asset ever appears inside a committed page.

**Snapshot.**
- One `docs-tree` call does everything in order: resolve C, list at C, then take the holder snapshot bracketed by the H checks.
- **Reuse.** The PWA reuses a tree answer while the user navigates within one screen visit (stale-while-revalidate).
- **Re-fetch.** It re-fetches the tree:
  - on screen open;
  - after a refresh;
  - after `draft-changed`, `worktree-moved`, `worktree-gone` or `unknown-commit`, with one automatic retry and then an inline "changing — retry". A version page's file read does not re-list on these words: its commit is the URL's (amended 2026-11-16; W5b-2).

---

### (f) Content read

#### Committed

1. Feed `<C>\n` to `cat-file --batch-check`.
   - `missing` → `unknown-commit`.
   - A type other than commit → `not-a-commit`.
2. Run `ls-tree -r -z --long --full-tree --end-of-options <C> -- <DOC_SECTIONS[S]>`. Split each record at its first TAB and each header on whitespace. The size `-` is valid only for gitlinks.
3. Look `DOC_SECTIONS[S] + '/' + rel` up by exact byte equality in that listing.
   - No match, but some record starts with that path plus `/` → `not-a-file {kind:'directory'}`.
   - No match at all → `absent-path`.
   - A section path that is itself a record (`120000`, `160000` or a blob) → `not-a-file {kind:'section-not-a-directory'}`.
4. Mode `120000` → `not-a-file {kind:'symlink'}`. Its blob is the link target and is never served. Mode `160000` → `not-a-file {kind:'submodule'}`.
5. If the `--long` size exceeds `cap = min(N, DOCS_MAX_FILE_BYTES)` → `too-large {size, cap}`, and `cat-file` never runs. The cap equals N whenever the server sent a class cap.
6. Run `cat-file blob <hex>` and read at most size + 1 bytes.
   - If the length differs from size → `git-failed {step:'cat-file'}`.
   - On rc 128, batch-check the blob: `missing` → `object-missing`, otherwise `git-failed`.
7. Compute `onRef` (e).

- The caller's path never enters an argv or a pathspec.
- `<commit>:<path>` is never used. It is cwd-relative, and the part before the colon is parsed as revision syntax (sheet B §8).

#### Worktree (the `openat` walk; security M6)

1. Start from the trusted `O_DIRECTORY` fd of W from (d). W's own ancestors are trusted, because W is git's record.
2. Open each middle component with `os.open(c, O_RDONLY|O_DIRECTORY|O_NOFOLLOW, dir_fd=fd)`. On `ENOTDIR` or `ELOOP`, run `fstatat(…, follow_symlinks=False)`: a symlink gives `symlink-in-path`, anything else gives `not-a-file {kind:'file-in-path'}`.
3. Open the leaf with `O_RDONLY|O_NOFOLLOW|O_NONBLOCK|O_NOCTTY|O_CLOEXEC`.

| Result | Answer |
|---|---|
| `ELOOP` | `not-a-file {kind:'symlink'}` |
| `ENOENT` | `absent-path` (`draft-changed {now:'absent'}` inside a pinned read) |
| `EACCES`, `EPERM`, `EIO` | `unreadable-path {errno}` |
| `fstat` not `S_ISREG` | `not-a-file {kind:'special'}`. `O_NONBLOCK` means a FIFO cannot hang the read. |
| `S_ISREG`, `st_nlink != 1` | `not-a-file {kind:'hardlink'}` |
| `S_ISREG`, `st_uid != geteuid()` | `not-a-file {kind:'foreign-owner'}` |
| `S_ISREG`, `st_dev != W's st_dev` | `not-a-file {kind:'other-device'}` |

- No `fp` is issued for any leaf that fails, and no bytes are read from it.
- A size above `min(N, DOCS_MAX_FILE_BYTES)`, taken from `fstat`, answers `too-large {size, cap}` before any read.

#### Caps

All caps are declared once in `shared/docs.ts`. ccd holds parity copies only of the values ccd enforces. An environment override may only lower a value: `min(env, builtin)`.

| Constant | Value | Enforced by |
|---|---|---|
| `DOCS_MAX_FILE_BYTES` | 4 194 304 | ccd: the ceiling of every show, and the draft `fp` read bound |
| `DOCS_MAX_DOC_BYTES` | 2 097 152 | the server passes it as N for `markdown`, `html`, `text`, `other`; ccd refuses above it |
| `DOCS_MAX_IMAGE_BYTES` | 2 097 152 | the server passes it as N for `raster`, `svg` (U1) |
| `DOCS_CLASS_CAP` | `Record<DocContentClass, number>`, derived from the two above | server and PWA. The PWA shows `too-large` from a listed size without a request. |
| `DOCS_ENVELOPE_RESERVE` | 65 536 | — |
| `DOCS_MAX_ANSWER_BYTES` | 6 291 456 | ccd's final show guard |
| `DOCS_MAX_LISTING_WIRE_BYTES` | 1 048 576, framed | ccd's final tree and index guard |
| `DOCS_MAX_ENTRIES` | 5 000 | ccd |
| `DOCS_DRAFT_HASH_BUDGET` | 33 554 432 | ccd |
| `DOCS_MAX_DRAFTS` | 1 000 | ccd |

- **The 2 MiB class caps were tightened for measured head-of-line cost:** a 2 MiB frame costs about 268 ms of pty echo at 100 Mbit (§6.0). No committed Markdown blob on any branch tip exceeds 2 MiB, and the largest committed PNG is 0.36 MiB.
- **The ceiling chain:** 4·⌈4 194 304/3⌉ + 65 536 = 5 657 944 ≤ 6 291 456 < 8 388 608.
  - 8 388 608 is `EXEC_MAX_BUFFER` (`agent/src/server.ts:82`). The same literal appears again in `server/src/exec.ts:62`.
- **The class-cap chain:** 4·⌈2 097 152/3⌉ + 65 536 = 2 861 740.
- The largest committed doc measured is 1 300 991 bytes (sheet B §11).

#### Encoding

- Use `encoding:'utf8'` with `text` iff all three hold:
  1. the bytes decode as strict UTF-8;
  2. they contain no NUL;
  3. `framed(utf8 line) <= framed(base64 line)`, where `framed` is the length after the agent's own JSON encoding of the stdout line.
- Otherwise use `base64` with `b64`.
- `framed(show) <= 4·⌈size/3⌉ + DOCS_ENVELOPE_RESERVE` therefore always holds.
- Rule 3 was tightened because the agent JSON-escapes stdout a second time. Under the old singly-escaped comparison, a 3 MiB text with one `"` in three chose utf8 and framed at 6 291 617 B (§6.0). For prose, utf8 still wins.
- `sha256` of the raw bytes always travels beside them, and the server verifies it (b, check 8).

#### Content class

The class is L0 `contentClass(path)` (§5.1): one of `markdown`, `raster`, `svg`, `html`, `text` or `other`, by extension. ccd holds no extension list; it receives only N.
- HTML never renders on the ccrc origin. It goes only into §5.6's sandboxed `srcdoc` frame.
- SVG is only ever an image, through a `data:` URL (§5.5).
- The representation each class gets on the wire is §3.6's and §5.2's.

---

### (g) Freshness

#### docs-fetch

1. Validate the arguments and run discovery (h). A partial clone is refused.
2. `config --get remote.origin.url` exiting rc 1 → `remote-absent`.
3. The branch is `--branch`, or else the default chain's name: rung 1 T's name, then `main`/`master` in rung order. If nothing resolves → `no-default-branch`.
4. **Stamp.** Read `$REG/docs/fetch/<repo.key>/<sha256(branch)[:32]>.json`.
   - The path uses `lstat`, requires `S_ISREG`, opens with `O_NOFOLLOW|O_NONBLOCK`, and allows at most 4 KiB.
   - If the last attempt is younger than `DOCS_FETCH_MIN_INTERVAL_MS` (10 000) → `fetch-too-soon {retryAfterMs}`, with no network call.
   - The floor lives in ccd, so it survives server restarts and also applies to direct callers.
5. `before` comes from `for-each-ref refs/remotes/origin/<b>`.
6. Run the fetch (fetch environment, 40 s, `killpg`):

   ```
   git --no-pager -c core.hooksPath=/dev/null -c core.fsmonitor=false -c gc.auto=0 -c maintenance.auto=false \
       -c fetch.writeCommitGraph=false -c submodule.recurse=false -c fetch.recurseSubmodules=false \
       -c fetch.fsckObjects=true -c transfer.fsckObjects=true -c remote.origin.followRemoteHEAD=never -C <M> \
       fetch --quiet --no-tags --no-prune --no-recurse-submodules --no-write-fetch-head \
             --no-auto-gc --no-auto-maintenance --no-show-forced-updates --refmap= \
             --end-of-options origin +refs/heads/<b>:refs/remotes/origin/<b>
   ```

   What each part protects:
   - `hooksPath` closes the `reference-transaction` hook, which fires on fetch (security M1), and a husky `pre-auto-gc` wrapper.
   - The two fsck settings make git refuse a malformed object rather than write it into a store that live sessions share.
   - `--no-write-fetch-head` keeps a worker's `FETCH_HEAD` untouched (sheet B §9).
   - `+` matches git's default refspec, so a force-pushed `ws/*` branch does not stay stale.
   - Only one ref moves per call. There is no `set-head` and no prune. The explicit refspec alone does not make that true (D-4163): git also maps the fetched ref through every configured `remote.origin.fetch` line, so a `+refs/heads/*:refs/heads/*` line would force-move the local branch. The empty `--refmap=` drops those mappings, and `followRemoteHEAD=never` is there to stop git creating `refs/remotes/origin/HEAD`: documented for git >= 2.48, unmeasured here (git 2.43).
7. **Classify**, with `LC_ALL=C` stderr. The four rc/message pairs are measured; whether a translated locale would change them is UNMEASURED, because the box has only C locales.

   | Result | Word |
   |---|---|
   | rc 0 | ok |
   | deadline | `fetch-timeout` |
   | rc 128 and `couldn't find remote ref` | `remote-branch-absent` (the PWA says "local only") |
   | git's fsck refusal: an `index-pack`/`unpack-objects` failure naming an fsck error, pinned by fixture | `fetch-rejected-objects`. The ref is unmoved. |
   | `Authentication failed`, `could not read Username` or `Permission denied (publickey)` | `fetch-auth-failed` |
   | rc 1, `cannot lock ref` and git's lock-file evidence `Unable to create '<ref>.lock': File exists` (D-4158) | `ref-locked {lockAgeMs}`. ccd `lstat`s `<common-dir>/refs/remotes/origin/<b>.lock`: `lockAgeMs` is fleet-now minus its mtime, or `null` when the lock has already gone. |
   | other rc 128 | `fetch-transport {stderrHead}` |
   | anything else | `fetch-failed {rc, stderrHead}` |

   The rows are read in order, so rc 0 answers ok even when the deadline expired on a grandchild's pipe: git itself completed, and step 8 reads what moved (D-4159). A ref directory/file conflict also says `cannot lock ref`, but carries no lock-file evidence and no prune cures it under `--no-prune`, so it answers `fetch-failed` with git's message (D-4158).

   Every stderr-derived field passes through the one redactor (b).
8. `after` comes from `for-each-ref` again. `moved` is `created`, `updated` or `unchanged`.
9. **Stamp write, on every attempt.**
   - `mkstemp` in the same directory, then `os.replace`. The file is mode 0600 and directories are 0700. A directory that is a symlink is refused.
   - Content: `{v:1, branch, attemptMs, lastOutcome, okMs, okCommit}`, on the fleet clock. When this attempt failed, `okMs` and `okCommit` carry over from the previous stamp.
   - A write failure still reports the fetch, with `stamp:'unwritten'`.
   - There is **no ccd lock**: git's ref lock arbitrates, and the server single-flights (below).

**Where the stamp lives.** `$REG/docs` is in ccd's registry. Its name is dotless and hyphen-free.
- Every registry glob is suffix-shaped (`$REG/*.uuid`, `*.workspace`, `*.project`, `"$REG/$id".*`). That is the measured argument written beside `POOLS_DIR` (`ccd/ccd:988-1003`).
- Session ids are `<wrapper>-<project>` and always contain a hyphen, so `docs` can never be an id.
- `docs-fetch` as a directory name would be id-shaped, which is why it is not used.

#### The signal docs-tree reports

- `freshness.stamp` holds ages on the fleet clock (`okAgeMs`, `attemptAgeMs`), so clock skew between the two boxes never enters.
- `fetchHead` (mtime age and bytes) is diagnostic only. A failed fetch truncates `FETCH_HEAD`, so it lies in both directions.

#### Stale on open (L1 `refreshDue(tree)`, pure; Q4)

```
refreshDue(tree) =                     // computed only for an ok tree answer; stamp = tree.freshness.stamp
  !(tree.ref.requested ?? '').startsWith('refs/heads/') &&
  tree.freshness.remote !== null && (
    stamp === null ||
    stamp.attemptAgeMs >= (stamp.lastOutcome === 'ok' || stamp.lastOutcome === 'remote-branch-absent'
                             ? DOCS_STALE_MS /*600 000*/ : DOCS_RETRY_FLOOR_MS /*60 000*/))
```

- **Auto-refresh only when the ref resolved.** `refreshDue` lives only on an ok tree, so an `unresolved-ref` answer can never auto-refresh. That is structural, not a flag. That page instead offers a manual **Fetch from origin**.
- A `refs/heads/...` view is never due, because a fetch cannot move a local ref.
- An unpushed `ws/*` branch is re-asked at most once per `DOCS_STALE_MS`. A transient failure is retried after 60 s.
- The first open after a deploy fetches once per ref. That errs toward refetching, because the stamp does not count the daily fetcher.

#### Flow

1. `GET /api/docs/:p/tree` returns the answer plus `refreshDue`.
2. The PWA renders at once. If `refreshDue`, it fires one `POST /api/docs/:p/refresh {ref: string|null, reason:'auto'|'manual'}`, at most once per screen open per (project, ref).
   - The auto-refresh fetches only the viewed branch, which for the default view is the default branch.
   - L1 `fetchBranchFor` (§3.4) maps the request:

     | Requested ref | Fetch |
     |---|---|
     | `null` | no `--branch` |
     | bare `b` | `--branch b` |
     | `refs/remotes/origin/b` | `--branch b` |
     | `refs/heads/b` | `skipped {why:'local-ref'}` |
3. The server runs `docs-fetch`, then a **new** `docs-tree` flight (a generation counter keeps it from joining a pre-fetch flight, §6.4). It returns `{fetch: ran|failed|skipped, tree: ok|failure}`.
4. A fetch failure appears only in the freshness chip and never replaces the listing.
5. **Manual Refresh** (the chip) and **Fetch from origin** skip the retry floor. Neither skips single-flight or ccd's 10 s floor.
6. **`ref-locked` retries:**
   - automatically after 3 s while `lockAgeMs` is `null` or under 60 000;
   - above that it renders "stale lock on <ref>", with no automatic retry.

#### GET never fetches: three walls

1. **The port is split.** `DocsReader {index, tree, show}` and `DocsFetcher {fetch}` are declared for `server/src/docs/routes.ts`. `registerDocsReadRoutes(app, readers, lanes)` never receives a fetcher. Only `registerDocsRefreshRoute(app, readers, fetchers, lanes)` does.
2. **A source scan.** `CCD_ARGV.docsFetch(` occurs exactly once in `server/src`, inside `ccdsource.ts`'s fetch method.
3. **The PATH recorder.** The recorder tests (j) show that no read verb runs `fetch`.

#### Link protection (L4; §6 owns the derivations)

There is no exec concurrency cap on the agent (`agent/src/server.ts:816-829`), which is why these L4 bounds exist.

| Lane | Bound |
|---|---|
| **read lane**, `server/src/docs/lane.ts` (index, tree, show); one per node | - at most 2 execs in flight;<br>- at most `DOCS_LANE_BYTES` = 3 MiB of estimated framed answers in flight;<br>- at most one answer over 1 MiB;<br>- strict FIFO, 32 queued, 10 s maximum wait;<br>- past that, `docs-busy {lane:'read', retryAfterMs:2000}` (503, `Retry-After: 2`) |
| **fetch lane** | - one per (node, project) (`KeyedQueue`, `server/src/inject/queue.ts:6`);<br>- at most 2 globally, 8 queued, 20 s wait;<br>- past that, `docs-busy {lane:'fetch', retryAfterMs:5000}` |
| **single-flight** | concurrent identical calls join one in-flight promise: tree by (node, project, ref, generation), show by the full pin plus N, refresh by (node, project, branch) |

- The byte budget was tightened from the approved 8 MiB to 3 MiB. Head-of-line delay is linear in the bytes queued ahead of a console frame, and 8 MiB is about 670 ms at 100 Mbit (§6.3).
- The PWA never prefetches. Mockup assets use the read lane.

#### Cache (L4-owned, L1-keyed; §6.5)

- **Committed bytes** sit in a 64 MiB LRU keyed `(node, repoKey, blob)`.
  - It is fed through a listing map, `(node, project, commit) → {section/path → blob, size, kind}`, learned from tree and show answers. This is §1's (project, commit, path) key resolved to the blob, so a file that is unchanged across a moving `main` is a cache hit.
  - A hit whose served ref was recorded in the listing map within `DOCS_STALE_MS` answers with zero execs, as `onRef:'contains'`, `from:'cache'`. Otherwise `docs-show` runs and reports its own `onRef`.
- **Never cached:** drafts, tree answers, refresh answers and failures.
- **The index** has a 30 s micro-cache, dropped by any refresh.

**Browser cache (§6.6).**
- A committed raw-raster 200 carries `Cache-Control: private, max-age=31536000, immutable`.
- Everything else carries `no-store`: every JSON body, every draft, every failure.
- This is tightened from "every committed file response immutable" because a JSON file answer carries `onRef`, which can change.

---

### (h) Repository shapes (discovery, in every verb, right after validation)

1. `P = $PROJECTS_ROOT/<project>` (`ccd/ccd:986`). If it is absent or not a directory → `unknown-project {root}`. The `root` field names ccd's root, which makes the inherited `CCRC_PROJECTS_ROOT` seam visible.
2. `lstat P/.git`. If it is absent → `not-a-git-repo`, with no git call at all.
3. Run `rev-parse --path-format=absolute --git-dir --git-common-dir --show-toplevel --is-bare-repository --is-shallow-repository --show-object-format`, with `GIT_CEILING_DIRECTORIES=realpath(PROJECTS_ROOT)`.

   | Result | Word |
   |---|---|
   | rc ≠ 0 (corrupt, dubious ownership) | `repo-unreadable {stderrHead}` |
   | toplevel ≠ realpath(P) | `not-a-git-repo {detail:'toplevel-mismatch'}` (security M4) |
   | bare | `not-a-git-repo {detail:'bare'}` |
   | git-dir ≠ common-dir | `linked-worktree {owner, branch}` |

   - For `linked-worktree`, `owner` is the project Q whose `realpath(Q/.git)` equals the common dir, or null, and `branch` is this checkout's branch. The PWA redirects to `/docs/<owner>/…?ref=<branch>`, whose holder rule finds this same directory.
4. **Shared repo.** When `P/.git` is not a real directory (a file or a symlink) and git-dir == common-dir, search the other entries under the root that pass the project grammar for a Q whose `Q/.git` is a real directory with `realpath(Q/.git)` equal to that git-dir.
   - If Q exists → `shared-repo {owner:Q, branch}`. The PWA redirects exactly as for `linked-worktree`.
   - Only when no such owner exists is the shape accepted as a `--separate-git-dir` main checkout.
   - This closes MM9's second gap.
5. `config -z --get-regexp '^(remote\..*\.promisor|extensions\.partialclone)$'` finding anything → `partial-clone`. `GIT_NO_LAZY_FETCH=1` stays as the backstop. No partial clones exist on the fleet today.
6. **Shallow** repos are served, with `relation` reported as `unmeasured`. **sha256** repos are served, with 64-hex pins.
7. Sections absent at C → `ok`, with all four `absent` and `entries: []`. This is not an error.

**docs-index (Q3).**
- **The walk.** It walks the non-dot entries of `$PROJECTS_ROOT` that pass the project grammar. Every other name is counted in `unlisted`: dash-leading, non-UTF-8, too long.
- **Per directory** it runs steps 1–5, then:
  - the default chain;
  - `ls-tree -r -z --name-only --full-tree <C> -- <4 paths>` for section counts (`--name-only` does not lazy-fetch, sheet B §10);
  - the stamp ages;
  - the `github` slug (§3.11).
- **Non-git directories** get `sectionsOnDisk` from four `lstat` calls, and are never served.
- **What it skips.** It runs no worktree enumeration and no status.
- **Failures.** A per-project failure becomes that row's `state`, never a failure of the whole answer.
- **Deadline.** The walk stops at its helper deadline. The projects it did not reach are counted in `unwalked` (absent when 0), never labelled `repo-unreadable`; the doctor WARNs on `unwalked > 0` (D-4157).
- **Duplicates.** `duplicates` lists every `repoKey` that two or more rows share.
- **Cost.** 0.27–0.32 s over 16 repos (ops M5).
- **One root.** All of it reads ccd's root, so Docs is self-consistent even on a box whose `CCRC_PROJECTS_ROOT` differs.

---

### (i) Failure vocabulary

**Where the words live.**
- `shared/docs.ts` (L0) declares:
  - `DOCS_FAILURES: Record<word, 'ccd'|'server'>`, with `DocsFailure = keyof typeof DOCS_FAILURES`;
  - `DOCS_FAILURE_RETRY: Record<DocsFailure, DocsRetryClass>`, where `DocsRetryClass = 'auto' | 'manual' | 'none' | 'auto-while-young'`. Only `ref-locked` is `auto-while-young`: retried automatically after 3 s while `lockAgeMs` is `null` or < 60 000, otherwise treated as `none` with the "stale lock" sentence.
- L1 declares `DOCS_FAILURE_HTTP: Record<DocsFailure, number>`, the only source of a status.
- The PWA declares `DOCS_FAILURE_SENTENCE: Record<DocsFailure, string>` (§4.7).
- All four are exhaustive by type, so a new word is a compile error until it is mapped.
- The python helper carries one literal `FAILURES = frozenset({…})`, bound by parity, and `fail(w)` asserts membership.
- The HTTP-layer words that §3.7 and §5 add (`foreign-request`, `bad-query`, `raster-mismatch`, `response-type-refused`) live in the same record.

**Bodies and rendering.**
- Every failure body is `{ok:false, failure, detail?, …context}`. The PWA switches on `failure`; the HTTP status is informational. Success is 200 only.
- Every word renders inline:
  - tree failures replace the listing;
  - file failures replace the body and keep the header;
  - fetch failures show in the freshness chip.

**Retry codes**, as used in the tables below:
- **auto**: retried automatically once.
- **manual**: a Retry button.
- **none**: no retry.

The Action column says what the page offers.

#### Argument (400; L1 and ccd apply the same grammar)

| Word | Retry |
|---|---|
| `bad-project` | none |
| `bad-ref` | none |
| `bad-commit` | none |
| `bad-section` | none |
| `bad-path` | none |
| `bad-fingerprint` | none |

#### Repository

| Word | HTTP | Retry | Action |
|---|---|---|---|
| `unknown-project` | 404 | none | names ccd's root |
| `not-a-git-repo` | 422 | none | |
| `linked-worktree` | 422 | none | auto-redirect to the owner, with `branch` as `ref` |
| `shared-repo` | 422 | none | auto-redirect to the owner, as `linked-worktree` |
| `partial-clone` | 422 | none | |
| `repo-unreadable` | 502 | manual | |

#### Refs

| Word | HTTP | Retry | Action |
|---|---|---|---|
| `no-default-branch` | 404 | none | Refresh |
| `unresolved-ref` | 404 | none | shows `tried`, the suggest link and **Fetch from origin** (manual) |
| `ref-not-commit` | 422 | none | |

#### Objects and paths

| Word | HTTP | Retry | Action |
|---|---|---|---|
| `unknown-commit` | 404 | auto, none on a version page | re-list; on a version page, none, and the page says its box has no such commit (amended 2026-11-16; W5b-2) |
| `not-a-commit` | 422 | none | |
| `object-missing` | 502 | manual | |
| `absent-path` | 404 | none | re-list |
| `not-a-file` | 422 | none | shows `kind` (`directory`, `section-not-a-directory`, `symlink`, `submodule`, `file-in-path`, `special`, `hardlink`, `foreign-owner`, `other-device`); open committed |
| `symlink-in-path` | 422 | none | open committed |
| `too-large` | 413 | none | shows `size` and `cap`; `cap` is the class cap the server asked for |
| `too-many-entries` | 413 | none | shows `count` and `bytes` |
| `unreadable-path` | 502 | manual | shows `errno` |

#### Draft pins (show)

| Word | HTTP | Retry | Action |
|---|---|---|---|
| `worktree-gone` | 409 | auto | re-list, then open committed |
| `ambiguous-worktree` | 409 | none | lists candidates; open committed |
| `untrusted-worktree` | 422 | none | shows `why` (`common-dir`, `toplevel-mismatch`, `foreign-owner`, `identity-changed`, `dubious-ownership`); open committed |
| `worktree-moved` | 409 | auto | re-list |
| `draft-changed` | 409 | auto | re-list |

#### Fetch

| Word | HTTP | Retry | Action |
|---|---|---|---|
| `remote-absent` | 422 | none | |
| `remote-branch-absent` | 404 | none | "local only", not error styling |
| `fetch-auth-failed` | 502 | none | "the fleet box's git credentials were rejected" |
| `fetch-rejected-objects` | 502 | none | "origin sent objects that failed git's integrity check; nothing was written" |
| `fetch-transport` | 502 | manual | |
| `ref-locked` | 409 | auto after 3 s while `lockAgeMs` is null or < 60 000; otherwise none | "stale lock on <ref>" past 60 s |
| `fetch-too-soon` | 429 | auto after `retryAfterMs` | |
| `fetch-timeout` | 504 | manual | |
| `fetch-failed` | 502 | manual | |

#### ccd generic

| Word | HTTP | Retry | Action |
|---|---|---|---|
| `git-failed {step, rc, stderrHead}` | 502 | manual | |
| `git-timeout {step}` | 504 | manual | |
| `helper-unavailable {detail:'python-missing'\|'python-too-old'}` | 503 | none | "run ccrc doctor" (python3 3.8 or newer) |
| `helper-failed` | 502 | manual | |

#### Server-only

| Word | HTTP | Retry | Action |
|---|---|---|---|
| `unsupported` | 501 | none | "fleet ccd predates Docs — roll out" |
| `caps-unknown` | 503, `Retry-After: 5` | auto | "connecting to fleet". Answered both for a null list and for a list that lacks `caps`. |
| `not-granted` | 501 | manual | names both causes: a rollout in progress, or an agent that predates the Docs grants (§7.1) |
| `link-failed` | 503 | auto | |
| `link-timeout` | 504 | auto | |
| `docs-busy {lane, retryAfterMs}` | 503, `Retry-After` | auto | |
| `ccd-timeout` | 504 | manual | |
| `ccd-killed` | 502 | manual | |
| `ccd-fault` | 502 | manual | shows the stderr tail |
| `answer-overflow` | 502 | none | |
| `malformed-answer {why:'parse'\|'schema'\|'integrity'\|'pin'\|'oversize'}` | 502 | none | |
| `unknown-failure` | 502 | manual | shows the raw word |

**Not failures.** `drafts.state` values other than `holder`, and docs-index row states, are sub-states of a 200 answer. They render as badges, hints or banners over committed content.

**Routes**, registered in `server/src/docs/routes.ts` as one encapsulated plugin (§3.4):
- `GET /api/docs/projects`
- `GET /api/docs/:project/tree`
- `GET /api/docs/:project/file`
- `POST /api/docs/:project/refresh`

All four are session-gated, and none is `EXEMPT` (`server/src/auth/gate.ts:198`). All four pass §3.8's provenance hook (`Sec-Fetch-*` plus the `x-ccrc-docs` marker). When armed, the POST is also origin-checked by `needsOriginCheck` (`gate.ts:755-760`). No box token is used.

---

### (j) Mutation table

Every guard ships with a test that goes red when the guard is deleted or mutated. Rows marked **(ctl)** also assert the hostile effect **without** the guard. Rows 1–54 keep their numbers. Rows 55–67 were added for the review's remedies and the drafts ruling.

#### Test harness

- **Fixture HOMEs only**, from `makeCcdHarness('ccd-docs-')` (`server/test/ccdWsHelpers.ts:439`).
- Dispatcher runs follow `server/test/ccd-win-size.test.ts:75-90`, under `ghContainedEnv`.
- **Git calls are recorded at PATH level.** A `git` wrapper is written into `harnessBin(home)`, the first PATH entry (`ccdWsHelpers.ts:200-215`, `:276`, `:336`). It logs argv and the `GIT_*`/`LC_ALL` environment, then execs the real git by absolute path.
  - The `NOGIT` bash-function idiom (`server/test/ccd-ws-rename.test.ts:344`) cannot see python's `subprocess` git.
- **Canned input.** Conditions a fixture HOME cannot create are pinned by helper units over injected `stat`/`fstat` results or canned stderr: another uid, another device, a directory swapped mid-read, dubious ownership.
- **New files:**
  - ccd cases: `server/test/ccd-docs-{index,tree,show,fetch}.test.ts`, split across four files for load;
  - server: `docs-{parity,grammar,budget,source,policy,routes,cache}.test.ts`;
  - PWA: `pwa/test/docs-screen.test.tsx`.

#### ccd: arguments and grammar

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 1 | Grammar before git | - These all answer `bad-ref`: `--ref -x`, `main~1`, `main:docs`, `a..b`, `x.lock/y`, `HEAD`, `refs/tags/v`, `é`, `@{-1}`.<br>- These answer `bad-project`: `..`, `.git`, `a/b`, `-x`, 101 characters.<br>- The recorder logs **zero** git calls. | drop the pattern |
| 2 | Grammar ⊂ git | Fuzz 5000 strings over `ab.-_/09@{}~^:`. Every string ccd accepts passes real `git check-ref-format refs/heads/<n>`. | widen the pattern (for example drop `(?!.*\.\.)`) |
| 3 | TS ≡ python grammars | One corpus is run through the L0 predicates in `shared/docs.ts` (which L1 `policy.ts` applies from W2) and through `h.sh` into `_docs_py`. The verdicts are identical, the path category check included. | edit either copy |
| 4 | Path grammar | `../../README.md`, `a//b`, `./a`, a C1 character, U+202E and non-UTF-8 argv all answer `bad-path`. A helper run from a `docs/superpowers` cwd answers identically. | drop `--full-tree`, or use `<commit>:<path>` |
| 5 | Arity | Each of these gives rc 1, empty stdout and a `usage:` stderr:<br>- a wrong flag order;<br>- a `docs-show` missing `--ref` or `--max-bytes`;<br>- a bad N (`0`, `012`, 9 digits). | accept loose flags |
| 6 | Helper probe (= M7.8) | - A PATH `python3` stub exiting 127 gives rc 0 `helper-unavailable {detail:'python-missing'}`.<br>- A stub exiting 3 on the version probe gives `{detail:'python-too-old'}`.<br>- A raising helper gives rc 0 `helper-failed`.<br>- Every failure row asserts rc 0, one line, parseable, and the matching `verb`. | print partial stdout; probe presence only |

#### ccd: repository shapes

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 7 | Ceiling + toplevel | `$HOME/projects` is itself `git init`'d. `projects/nongit` answers `not-a-git-repo`. (ctl: a plain `rev-parse` answers the parent.) | drop either one; each is mutated alone |
| 8 | Linked worktree | A `.git`-file worktree under `projects/` answers `linked-worktree {owner, branch}`. | drop the git-dir ≠ common-dir check |
| 9 | Partial clone | A `clone --filter=blob:none file://…` (origin with `uploadpack.allowFilter`) answers `partial-clone`, and the pack count is unchanged. | drop the promisor check |
| 10 | `GIT_NO_LAZY_FETCH` | The recorder shows `GIT_NO_LAZY_FETCH=1` on every call. In the partial clone, `cat-file -s <missing>` through `_docs_git` leaves the pack count unchanged. | drop it from the environment |
| 11 | `GIT_*` scrub | With `GIT_DIR` and `GIT_CONFIG_PARAMETERS` pointing at a decoy, docs-tree still reads the project. | keep the environment |

#### ccd: git hygiene

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 12 | Index never written | Touch a doc in the holder and run docs-tree. The `.git/index` inode and mtime are unchanged, and `find .git -newer marker` is empty. (ctl: a plain status rewrites the index.) | drop `--no-optional-locks` |
| 13 | fsmonitor off | With `core.fsmonitor=<marker script>`, no marker appears. (ctl: a plain status fires it.) | drop `core.fsmonitor=false` |
| 14 | Filter neutralisers (MM1) | `*.md filter=probe` with a marker-writing clean driver and `required=true`, plus a dirty doc: no marker, rc 0, and the `filters-bypassed` caveat present. (ctl: the marker is written.) | drop any of `clean=`, `process=` or `required=false`; each is mutated alone |
| 15 | Replace refs off | After `git replace` on a doc blob, the real bytes are served. (ctl: a plain `cat-file`.) | drop `GIT_NO_REPLACE_OBJECTS` |
| 16 | Reads never mutate | For index, tree and show, the recorder never sees `fetch`, `remote`, `gc`, `maintenance`, `update-ref`, `checkout`, `worktree add/remove/prune`, `show`, `diff`, `archive`, `--textconv` or `--filters`. | add any of them |

#### ccd: refs

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 17 | Fully qualified | A tag `x` and a branch `x` at different commits: `--ref x` serves the branch. | resolve by the bare name |
| 18 | Exact refname filter (MM3) | With branches `ws2/foo` and `ws2`, `--ref ws2` serves `ws2` only. | drop the exact filter |
| 19 | Default chain | Fixtures:<br>- origin/HEAD set;<br>- `set-head -d`;<br>- dangling (`tried[0].result:'dangling'`, MM4);<br>- no remotes (local-main);<br>- nothing (`no-default-branch`). | delete any rung, or the `symbolic-ref` call |
| 20 | Default ignores the checkout | With the main checkout on `feat/x`, `served` is `refs/remotes/origin/main`. | serve HEAD's branch |
| 21 | Q2 ancestry | - Behind serves origin.<br>- Ahead serves local.<br>- Diverged serves local, with `diverged`.<br>- A qualified `refs/remotes/origin/ws/local-only` answers `unresolved-ref` with `tried` of length 1. | always local, or add a qualified fallback |
| 22 | Peel | `update-ref refs/remotes/origin/t <tag-of-blob>` answers `ref-not-commit`. A tag of a commit resolves (MM3). | drop the peel |
| 23 | Unresolved never lists | The answer has no `entries`. `suggest` appears for `origin/<b>`. | build a listing |

#### ccd: reads

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 24 | Exact lookup | `A.md` requested with `a.md` listed → `absent-path`. A directory path → `not-a-file {directory}`. | prefix match |
| 25 | Committed symlink, gitlink, section-as-link | `120000` → `not-a-file {symlink}`, and the target bytes are never on stdout. `160000` → `submodule`. A symlinked section → `not-a-file {section-not-a-directory}` from show, and section `state:'not-a-directory'` in the tree. | serve every mode |
| 26 | Size before read | - A blob of cap + 1 (cap lowered through the environment) → `too-large {size, cap}`, with no `cat-file blob` call.<br>- Exactly the cap is `ok`.<br>- `CCD_DOCS_MAX_FILE_BYTES=999999999` still enforces the built-in.<br>- The `--max-bytes` half is M6.6. | check after the read, or use the raw env value |
| 27 | `openat` no-follow | An untracked symlink to a sentinel outside the tree, and a symlinked middle directory: the sentinel bytes never appear. They answer `not-a-file {symlink}` and `symlink-in-path`. | drop `O_NOFOLLOW` on the leaf; separately, on the middle components |
| 28 | FIFO | An untracked FIFO → `not-a-file {special}` within 5 s. | drop `O_NONBLOCK` (the test times out, which is red) |
| 29 | Encoding bound | A cap-sized file of `"` bytes uses `base64`, and stdout < 6 291 456. Markdown uses `utf8`, and the `sha256` round-trips. The framed comparison is M6.7. | always utf8 |
| 30 | Entry and answer caps | 5001 files → `too-many-entries {count:5001}`. The framed 1 MiB listing bound is M6.8. | drop the cap |

#### ccd: drafts

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 31 | Holder rules | - prunable → `none` with `skipped`;<br>- detached at the tip → `none`;<br>- two holders via `worktree add --force` → `ambiguous` with 2 candidates;<br>- the main checkout holding the branch → `holder {class:'main'}`;<br>- a holder under `<project>/.claude/worktrees` and one under a `/tmp` directory are both found. | first match wins; no prunable filter; restrict by location |
| 32 | Holder trust | A stray `git init` in W's directory → `untrusted {common-dir}`. Dubious-ownership stderr is classified from canned input. | drop the compare |
| 33 | Enumeration failure is not "none" | The recorder fails `worktree list` → `unreadable {worktree-list}`. | fold into `none` |
| 34 | Status shapes | - A fixture with `status.renames=true`: a staged rename appears as `deleted` + `added`.<br>- `.D`, `D.`, `.T`, `u` and intent-to-add are each classified.<br>- `1 AD` is dropped.<br>- A nested repo goes to `opaque`.<br>- A `2` record from a canned stub gives `unreadable`. | drop `--no-renames`, or mutate the classifier |
| 35 | Ignored files never drafts | A gitignored `.md` in a section is not listed. Show with any fabricated fp gives `draft-changed`, with no bytes and no hash. | add `--ignored` |
| 36 | Lie modes | Assume-unchanged + edit → `modified {trust:'hash'}`. Skip-worktree + `rm` → no draft. (ctl: status alone is silent.) | trust status only |
| 37 | Content fingerprint (MM2) | Two same-size edits inside one mtime tick (`os.utime` restoring the mtime): the second show answers `draft-changed`. | switch fp to stat data |
| 38 | Draft pins | - edit → `draft-changed`;<br>- commit in W → `worktree-moved`;<br>- switch branch → `worktree-gone`;<br>- `worktree remove` → `worktree-gone`. | remove any check |
| 39 | Head bracket and revert race | A helper unit on canned inputs: `branch.oid` ≠ H → retry, then `unsettled`. A revert after status drops the entry. | drop either |
| 40 | Draft budget | 1001 drafts → `too-many`. | drop the bound |

#### ccd: fetch

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 41 | Fetch hygiene | - The recorded argv is exact, both fsck `-c` flags included.<br>- The `FETCH_HEAD` sentinel is byte- and mtime-identical.<br>- A remote tag and a second branch are not fetched.<br>- A local `ws/x` is unmoved.<br>- A `.git/hooks/reference-transaction` marker is absent. (ctl: a plain fetch writes it, security M1.) | edit any flag |
| 42 | Fetch classifier | - missing branch → `remote-branch-absent`;<br>- a planted `origin/main.lock` → `ref-locked`;<br>- a URL at a missing path → `fetch-transport`;<br>- a sleeping PATH git with a lowered deadline → `fetch-timeout`, and the grandchild is gone (`killpg`);<br>- canned stderr → `fetch-auth-failed`;<br>- `https://u:tok@…` in stderr gives `***@` in `detail`. | merge any two arms, or kill only the child |
| 43 | Stamp and floor | - `ok` writes `okMs`; a failure keeps `okMs`.<br>- A second call within 10 s → `fetch-too-soon`, with no fetch recorded.<br>- A FIFO or symlink planted at the stamp path gives stamp null, no hang, and nothing written through the link.<br>- `$REG/docs` is invisible to `_reg_purge` and the `*.uuid` globs. | drop the floor or the `O_NOFOLLOW` |

#### Agent and server wiring

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 44 | Grants | - `agent/test/types/bypasses/g13…g16-docs-*-without-<flag>.ts`, plus `EXPECTED` entries (`agent/test/whitelist-structural.test.ts:81`);<br>- `Assert<Equals<…>>` in `ok/legit-whitelist.ts`;<br>- the runtime-audit throw case;<br>- the behavioural case in `agent/test/whitelist.test.ts`;<br>- `whitelist-subset.test.ts` `SAMPLES` for every builder, plus "grantable ONLY with --project/--all". | remove an enrolment or a grant |
| 45 | Cap gate (with M7.7) | - `ccdVerbs` null → `caps-unknown`, 0 execs.<br>- `[]`, or any list without `caps` → `caps-unknown`, 0 execs.<br>- `['caps']` → `unsupported`, 0 execs.<br>- `CAP_GATED_VERBS` holds every docs verb name.<br>- The `ccd-archive` verbs equal the arms, and `docs-v1` is in `KNOWN_CAPABILITY_TOKENS`. | swap for `verbSupported`; drop the null branch; drop the `includes('caps')` arm |
| 46 | Adapter | One case per `CcdResult` shape in (b), including the literal `'forbidden'` and `'timeout'` taken from the client's own constants, a tampered-sha256 double, a committed answer without `onRef`, and an answer one byte over `job.wire`. | fold any two arms |
| 47 | Budgets and caps | - `remote-runner.test.ts` rows 20 000 / 20 000 / 15 000 / 60 000.<br>- `docs-budget.test.ts` extracts the ccd deadlines and asserts deadline + 2 + 5 < budget.<br>- It reads both `8 * 1024 * 1024` literals and asserts both cap chains.<br>- Parity of `DOCS_MAX_FILE_BYTES`. | raise a cap or a deadline |
| 48 | Single source | - `docs-parity.test.ts` extracts from ccd exactly one occurrence each of: `SECTIONS`; every grammar body; `DOCS_PATH_EXCLUDED_CATEGORIES` and the selector ranges; every ccd-enforced cap (`DOCS_MAX_FILE_BYTES`, `DOCS_MAX_ANSWER_BYTES`, `DOCS_MAX_LISTING_WIRE_BYTES`, `DOCS_MAX_ENTRIES`, `DOCS_DRAFT_HASH_BUDGET`, `DOCS_MAX_DRAFTS`); `FAILURES`; the redactor patterns; `DOCS_FETCH_MIN_INTERVAL_MS`.<br>- It compares them with `shared/docs.ts` in both directions (the `pool-name-parity.test.ts` precedent).<br>- `single-definition` sees one TS copy. | edit one side |
| 49 | GET never fetches | - Only one `CCD_ARGV.docsFetch(` in `server/src` (scan).<br>- The read registration's type has no fetcher (typecheck-tests).<br>- A spy across every GET never sees `docs-fetch`. | call fetch from a GET |
| 50 | Refresh gated | - Armed: a POST without a session gives 401; a wrong `Origin` gives 403.<br>- Not in `EXEMPT`.<br>- `box-token-census.test.ts` gains a `DOCS_SRC` lane (`server/src/docs/routes.ts`) and a hand-kept `DOCS_DOORS` checked both ways (the `UPDATE_DOORS` precedent, `:73`, `:218`). | add to `EXEMPT`, or drop the lane |
| 51 | Lanes (= M6.2) | Blocking doubles:<br>- at most 2 reads in flight;<br>- the 33rd queued or a 10 s wait gives `docs-busy {lane:'read'}`;<br>- a non-docs route is unaffected;<br>- two concurrent refreshes produce one fetch. | remove the semaphore or single-flight |
| 52 | Cache | - A second committed GET costs 0 execs; the same blob under a new commit costs 0.<br>- A draft always execs.<br>- Keys carry the node (M3.13).<br>- `immutable` only on a committed raw-raster 200; `no-store` on every JSON body and every failure. | cache drafts; mark JSON immutable |
| 53 | L0/L1 policy | - The `admitDraft`/`entryView` table over {each state and kind} × {baseEqual true/false} × {mode default/ref} × {committed at C yes/no}.<br>- The `refreshDue` table: ok tree only; false for `refs/heads/…`; the stale and floor rules.<br>- `DOCS_FAILURE_HTTP` and `DOCS_FAILURE_RETRY` exhaustive. | mutate any branch |
| 54 | PWA leaf truth | - The leaf header renders the served refname, short commit, `via` and source.<br>- The row and the leaf use the same `entryView` text.<br>- Withheld counts and links are rendered. | drop a field, or add a second badge function |

#### Folded remedies and the drafts ruling

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| 55 | Holder trust, added checks | - A per-worktree `core.worktree` pointing W at another directory → `untrusted {toplevel-mismatch}`, and the other directory's bytes never appear. (ctl: without the compare, status reads the other directory, MM9.)<br>- An injected `fstat` with a foreign `st_uid` → `untrusted {foreign-owner}`.<br>- An injected swap of W between trust and walk (another `st_dev`/`st_ino`) → `untrusted {identity-changed}` in tree, and `untrusted-worktree {identity-changed}` in show. | drop any one check; each is mutated alone |
| 56 | Leaf identity | - An untracked draft that is a hard link to a sentinel outside the tree → `kind:'hardlink'`, `fp:null`, and the sentinel bytes never reach stdout.<br>- Re-linking a listed draft before show → `not-a-file {hardlink}`. (ctl: without the check the sentinel is served.)<br>- Injected `fstat` units cover `foreign-owner` and `other-device`. | drop the nlink, uid or dev check, each alone |
| 57 | Shared-repo discovery | - `projects/b/.git` as a symlink to `projects/a/.git`, and separately a `.git` file reading `gitdir:` that path, both → `shared-repo {owner:'a'}`, never a listing of a's content under b.<br>- A `--separate-git-dir` main checkout with no owner is accepted.<br>- docs-index lists the pair in `duplicates`. | drop the owner search; accept on git-dir == common-dir alone |
| 58 | Fixed-index argv | - `--project -h` and `--project --help` → `bad-project`.<br>- `--path --commit` and `--path -x` are read as path values (`absent-path`).<br>- Each answers one JSON line, rc 0.<br>- A dash-leading directory under the root is counted in docs-index's `unlisted`, never listed. | parse with `argparse`/`getopt`; widen the project's first character |
| 59 | fsck on fetch | - The recorded argv carries both fsck flags.<br>- An origin holding a corrupt object (written with `hash-object --literally`) → `fetch-rejected-objects`, and `refs/remotes/origin/<b>` is unmoved. (ctl: without the flags the fetch succeeds.) | drop either flag; fold into `fetch-transport` |
| 60 | Auto-refresh only when resolved | PWA:<br>- an `unresolved-ref` answer causes zero automatic POSTs;<br>- **Fetch from origin** issues exactly one manual POST;<br>- a `refs/heads/…` view never auto-POSTs.<br>The server half is M3.10. | auto-refresh on `stamp === null` regardless of resolution |
| 61 | Lock age | - A planted `<b>.lock` 5 s old → `ref-locked {lockAgeMs≈5000}`, retried after 3 s.<br>- 120 s old → retry `none` and "stale lock".<br>- A lock removed before the `lstat` → `lockAgeMs:null`. | drop the `lstat`; auto-retry a stale lock |
| 62 | One redactor | - Canned stderr carrying each of the four shapes (URL userinfo, `?access_token=`, a `gho_` token of 20+ characters, an `Authorization:` line) is redacted in `detail`, `stderrHead` and `helper-failed`'s `detail`.<br>- The L3 pass redacts a planted unredacted ccd answer. | drop a pattern; redact one field only; drop either pass, each alone |
| 63 | Path categories | - A ZWSP (U+200B) twin of a real name, U+2028, U+E000, an unassigned code point and U+FE0F each → `bad-path` in ccd and in the L0 predicates that L1 applies, with identical verdicts over the corpus.<br>- The grammar lines in `shared/docs.ts` and `_docs_py` are pure ASCII (scan). | drop a category; write a literal non-ASCII character |
| 64 | Draft-phase degradation | - A holder whose status output exceeds 16 MiB → `drafts.state:'too-many'`, with committed `entries` intact.<br>- A lowered status bound → `unreadable {step:'status'}`, committed intact.<br>- The recorded status argv includes `--no-ahead-behind`. | let a draft-phase overflow fail the tree; drop the flag |
| 65 | Commit provenance | With `--ref refs/remotes/origin/main`:<br>- a commit reachable only from `refs/remotes/fork/*` or `refs/stash` → `onRef:'not-contained'`;<br>- a commit on the ref → `contains`;<br>- an absent ref → `unmeasured`;<br>- a sleeping `merge-base` stub → `unmeasured` within the bound. | drop the check; answer `contains` on rc ≥ 2 |
| 66 | Asset rule | PWA:<br>- a committed page whose image has a modified draft renders the committed bytes;<br>- a draft page with a drafted image renders the DraftPin bytes, the per-embed chip and "embeds 1 uncommitted asset";<br>- a default-view page never requests a DraftPin. | resolve a committed page's assets through drafts; drop the badge |
| 67 | Default view and hints | A holder on local `main` with 3 dirty docs:<br>- the default view shows zero draft rows, and a hint (n = 3) linking `?ref=refs/heads/main`;<br>- a ref view with `baseEqual:false` (local behind, origin served) shows the base hint and no overlay;<br>- with `baseEqual:true`, the overlay appears. | overlay in the default view; link the bare name; overlay without `baseEqual` |

**Housekeeping.**
1. Restamp `ccd/ccd` after the last edit. There must be exactly one `# ccrc:generated` line (`server/test/ownership.test.ts:179-182`).
2. Re-measure the citation corpus. The caps lines shift every anchor after `:8375`, and the arms and usage edit shift everything after `:23550`.
3. Two branches that both edit `ccd/ccd` conflict on the digest on line 2.

---

### Risks

- **R1 Head-of-line blocking on the real link (UNMEASURED).**
  - Every show frame crosses the one agent WebSocket that pty, tail and exec share. `ws` `maxPayload` is at its 100 MiB default, and nothing enables compression.
  - The lab measured about 268 ms of pty echo per 2 MiB frame at 100 Mbit.
  - §7.8's R1 runs after W3's dark rollout. **Pass:** p95 under load minus idle p95 is at most 250 ms.
  - **Fail:** contingency `docs-chunked-reads` (§6.9): the chunked `docs-show-range` verb becomes a precondition of W5. The class caps stay at 2 MiB (ruling U1).
- **R2 Fetch authentication through the agent's environment (UNMEASURED).**
  - Untried: global credential helpers, `url.insteadOf`, and https origins under `GIT_TERMINAL_PROMPT=0` with stdin at `/dev/null`. The `GIT_SSH*`/`GIT_ASKPASS` keep-list is a guess.
  - §7.8 runs one real refresh per remote class before W5 merges. A failure fires `docs-fetch-keeplist`.
- **R3 Dirty-worktree status cost (UNMEASURED under a docs-tree load).** This covers `worktree list` on the fleet's busiest repo (105 worktrees; 0.434 s cold against 0–30 ms warm at 83 or 84). Measure it in a disposable clone, never a live repo (§7.8).
- **R4 Draft hashing cost.** Content-hash fingerprints read every draft's bytes at tree time, in both views, because the hint counts drafts too.
  - The bounds are `DOCS_DRAFT_HASH_BUDGET` (32 MiB) and `DOCS_MAX_DRAFTS` (1000). The largest measured draft set is 36 files.
  - A worktree with a large binary draft inside a section pushes the whole overlay into `too-many`.
- **R5 Filter neutralising has a false-positive mode.**
  - A doc routed through a real filter such as git-lfs is compared raw, so a stat-dirty filter-attributed doc can read as `modified` when it is not.
  - It is flagged only through the drafts-level `filters-bypassed` caveat, not per path, because `check-attr` is kept out of the allowlist.
- **R6 Fetch failure words depend on git's English stderr text** under `LC_ALL=C`, pinned on 2.43 by fixtures. A git upgrade degrades matching toward `fetch-failed` or `fetch-transport`: less specific, never a wrong word.
- **R7 A refresh moves `refs/remotes/origin/<b>` in repos where live sessions work.** That is newly reachable from a phone.
  - Mitigations: one ref per call; no `FETCH_HEAD` write; no prune or set-head; fsck on; a 10 s ccd floor; server single-flight; at most 2 fleet-wide.
  - `core.hooksPath=/dev/null` also disables any legitimate operator `reference-transaction` hook during docs fetches.
- **R8 The inherited root seam.** ccd's `PROJECTS_ROOT` is hard-coded to `$HOME/projects` (`ccd/ccd:986`), while the agent and server read `CCRC_PROJECTS_ROOT`.
  - Docs is self-consistent, but Docs and the session console can disagree about which projects exist on a box configured differently.
  - `unknown-project` names ccd's root, so the mismatch is visible, but it is not fixed.
- **R9 `origin/HEAD` can lag a renamed remote default.** By design nothing repoints it (no set-head), so a rename shows up as `remote-branch-absent` on the default fetch: diagnosable, not self-healing.
- **R10 Citation tax.**
  - The appended caps lines shift every cited `ccd/ccd` anchor after `:8375`, and the arms shift everything after `:23550`. `session-hook.test.ts` audits `file:line` citations.
  - The plan needs a re-measure task after the ccd commit, with the restamp last.
  - A merge where both sides edit `ccd/ccd` conflicts on the digest on line 2.
- **R11 Not exercised:**
  - sha256-object-format repos;
  - shallow repos (`relation` reported as `unmeasured`, so local is served);
  - a repo whose `origin/HEAD` target fails the ref grammar;
  - macOS: `O_NOFOLLOW` with `dir_fd`, `worktree list -z` needing git ≥ 2.36, and Apple git's `GIT_NO_LAZY_FETCH`. (python ≥ 3.8 is now probed.)
- **R12 The asset rule depends on the PWA threading the page's pin kind into asset resolution** (§4.11, §5.6.3). A slip would show a draft asset inside a committed page, or label one committed. Row 66 pins it.
- **R13 Conditional spreads in `ccdargv-dec-parity`.** `ccdargv-dec-parity.test.ts` parses each `argv([...])` literal, and its handling of the conditional spreads in `docsTree`/`docsFetch` (`--ref` and `--branch` present only when non-null) is UNMEASURED. Check it when the builders land, together with `VERB_OF`'s four-string probe over the two `docs-show` builders.
- **R14 Grant and cap skew.** An old agent with a new ccd answers `not-granted`. That distinction rides on the literal `'forbidden'` the agent sends, and is pinned by an adapter test, not by a shared constant across the two packages.
- **R15 Some trust conditions can be tested only on canned input.**
  - The scrub strips `GIT_TEST_ASSUME_DIFFERENT_OWNER`, and a fixture HOME can neither chown nor mount.
  - So `dubious-ownership`, both `foreign-owner` checks, `other-device` and `identity-changed` are pinned by helper units over injected `stat` results and canned stderr (rows 32, 55, 56), not end to end.
- **R16 fsck can refuse a legitimate remote.** A remote carrying a historical object that git's fsck rejects answers `fetch-rejected-objects` on every fetch of that branch, with no automatic retry. Docs then serves the last fetched commit, and the chip says why.
- **R17 Unicode version skew in the category check.** Python's `unicodedata` and the JS engine's Unicode tables can differ on which code points are `Cn`. A point assigned in one and not the other gets different verdicts. The corpus avoids such points. The consequence is a 400 against an answer, never a wrong read.
- **R18 Two holders hide a branch's drafts entirely.** This is observed live with Workflow worktrees. The page lists both candidates but overlays nothing until one releases the branch, which is the ruled behaviour but can surprise an author.
- **R19 Highlighting time on the phone (UNMEASURED until W5h-a ships; amended 2026-10-15; W5h).** The highlight worker's deadline and ceilings are set from one measurement on the operator's phone (§7.8). A slower or busier device colours fewer blocks and leaves more of them plain; it never gives the main thread more to do.

---

## §3 HTTP API & URLs

Measured at `c62e22b9a`. Browser facts come from Chromium 153 driven headless through playwright-core, with loopback origins A (the ccrc origin), B (same-site with A) and C (cross-site). Firefox and Safari are UNMEASURED. Lab scripts live outside the tree and are not cited by path.

### 3.0 Measurements this section rests on

| Id | What | Result |
|---|---|---|
| M-a | Signed-out armed box; tap on `/docs/<p>/specs/<f>.md?ref=<b>` | 200 shell (`Sec-Fetch-Site: none`, mode `navigate`, dest `document`). The funnel's first 401 raises the login overlay. The URL, `?ref=` included, is unchanged across sign-in. |
| M-b | Reload with the service worker active | `/docs/...` is answered from the worker's precached shell |
| M-c | Top-level navigation to an `/api/...` URL through the installed worker | Reaches the network with `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: empty` and, for a typed URL, `Sec-Fetch-Site: same-origin`; cookie sent |
| M-d | Link click and form GET from B and from C to an `/api/...` URL | Site preserved (`same-site` / `cross-site`), mode `navigate`; the Lax cookie rode all four |
| M-e | `<img src=A/api/projects>` on page B | 200, cookie sent, handler ran. From C: 401, no cookie |
| M-f | `fetch(A/api/..., {credentials:'include', headers:{'x-ccrc-docs':'1'}})` from B and from C | Only the `OPTIONS` preflight reached A (401). The GET was never sent |
| M-g | The PWA's own same-origin `fetch()` carrying a custom header, worker-controlled | The header survives the worker; `Sec-Fetch-Site: same-origin`; **no `Origin` header on a same-origin GET** |
| M-h | Unregistered `/api/docs/x/tree`, unauthenticated, bundle present | `404 {ok:false,error:'not-found'}`: the exempt `GET /*` wildcard (`gate.ts:345-348`) matches and the not-found handler answers (`server.ts:3364-3368`) |
| F1 | Fastify 5.10 encapsulated hooks, via `inject` | A plugin's `onSend` runs on the root gate's 401 and 403 for the plugin's routes, and on the default error handler's 500; it does not run for an unmatched `/api/docs/*` path or for routes outside the plugin |

### 3.1 Page URLs (PWA routes; the server never registers `/docs`)

| Location | Canonical URL |
|---|---|
| Index | `/docs` |
| Project | `/docs/<project>` |
| Section root | `/docs/<project>/<section>` |
| Directory | `/docs/<project>/<section>/<dir>/` (the trailing slash marks a directory) |
| Leaf | `/docs/<project>/<section>/<path>` |

`/docs/`, `/docs/<p>/` and `/docs/<p>/<section>/` canonicalise to the slash-less form. Whether a slash-less path is a leaf or a directory is decided by the tree answer, never by URL shape; a directory reached without its slash is replace-navigated to the slash form.

**Query keys**, `DOCS_PAGE_KEYS = ['ref','at','view','frame']`, written in that order (amended 2026-11-16; W5b-2):
- `ref=<ref>`: any page except the index. The bare or qualified grammar of §2 (a). Written verbatim, because its charset (`A-Z a-z 0-9 . _ / -`) is query-safe; the parser also accepts `%2F`.
- `at=<commit>`: leaf only (rich-docs R-d, G6, A14). A full 40- or 64-character lower-case commit id, kept beside `ref`. The leaf shows the committed bytes at that commit, for a doc the served listing holds as a committed file; on a directory it is canonicalised away. (amended 2026-11-16; W5b-2)
- `view=committed`: leaf only, and only together with `ref`. It shows the committed bytes at the commit that **this visit's** tree answer resolved `ref` to. Without `ref` it is redundant, because the default view never overlays drafts, and it is canonicalised away. Beside `at` it is redundant too, since a version is committed bytes, and it is canonicalised away (amended 2026-11-16; W5b-2).
- `frame=full`: leaf only, and only when `contentClass(path) === 'html'` (§5.6.7, the full-screen mockup). On any other class it is canonicalised away.
- `#fragment`: passed through untouched to §4.

**Refused, never canonicalised:**
- any pin key (`commit`, `servedRef`, `branch`, `head`, `fp`) gives `commit-in-page`. The page grammar carries a commit only as a leaf's `at` (rich-docs R-d, A14), never as a pin key (s2-decisions) (amended 2026-11-16; W5b-2); a durable pointer to one exact commit is a GitHub URL (3.11), which Share builds (§4.16). Share and Export add no page key;
- any other key gives `unknown-param`; a repeated key gives `repeated-param`;
- a bad value gives `bad-ref`, `bad-at`, `bad-view` or `bad-frame` (amended 2026-11-16; W5b-2).

**What a leaf shows:**

| URL | Bytes |
|---|---|
| no `ref` | committed bytes at the origin default commit. Drafts never apply (ruling) |
| `?ref=<b>` | the effective file: the draft with its badge when `entryView` (§4.6) opens a draft, otherwise the committed bytes at the served commit |
| `?ref=<b>&view=committed` | the committed bytes at the served commit |
| `?at=<c>` or `?ref=<b>&at=<c>` | the committed bytes at `<c>`; drafts never apply (rich-docs G6) (amended 2026-11-16; W5b-2) |

**Encoding.** `docsPageUrl` encodes each path segment with `encodeURIComponent`. The parser splits on `/` and decodes each segment strictly (`bad-escape` on a malformed escape). A `%2F` inside a segment gives `encoded-slash`, so one path has one spelling. Dot segments never arrive, because the URL parser resolves `..` and `%2e%2e` before `location.pathname` exists. After decoding, `(section, path)` must pass the §2 section and rel-path grammars.

**Relative links** are resolved in repository path space, never URL space (§4.11, L0 `resolveDocRef`).

**Reserved.** A first segment beginning with `@` gives `reserved-node` (3.12). The project grammar's first character is `[A-Za-z0-9_]` (s2-decisions), so no project can collide with it. `docs/superpowers/programs/` is not a section: programme ledgers are not addressable (non-goal).

### 3.2 `shared/docs.ts`: the URL layer (L0, imports nothing, additive)

```ts
export const DOCS_PAGE_PREFIX = '/docs';
export const DOCS_API_PREFIX = '/api/docs';
export const DOCS_REQUEST_HEADER = 'x-ccrc-docs';          // 3.8
export const DOCS_REQUEST_HEADER_VALUE = '1';
export const DOCS_PAGE_KEYS = ['ref', 'at', 'view', 'frame'] as const;   // (amended 2026-11-16; W5b-2)
export const DOCS_PIN_KEYS = ['commit', 'servedRef', 'branch', 'head', 'fp'] as const;

export type DocsRefSpec = { kind: 'bare'; name: string } | { kind: 'qualified'; ref: string };
export function parseDocsRef(s: string): DocsRefSpec | null;   // one meaning of null: not in either grammar
export function docsRefText(r: DocsRefSpec): string;

export type DocsPageLocation =
  | { kind: 'index' }
  | { kind: 'project'; project: string; ref: DocsRefSpec | null }
  | { kind: 'section'; project: string; section: DocSectionSlug; ref: DocsRefSpec | null }
  | { kind: 'path'; project: string; section: DocSectionSlug; path: string; dirSlash: boolean;
      ref: DocsRefSpec | null; at: string | null; view: 'effective' | 'committed'; frame: 'inline' | 'full' };   // (amended 2026-11-16; W5b-2)
export type DocsPageParseFailure = 'not-docs' | 'bad-project' | 'bad-section' | 'bad-path' | 'bad-ref' | 'bad-at'   // (amended 2026-11-16; W5b-2)
  | 'bad-view' | 'bad-frame' | 'bad-escape' | 'encoded-slash' | 'commit-in-page' | 'unknown-param'
  | 'repeated-param' | 'reserved-node';
export type DocsPageParse = { ok: true; loc: DocsPageLocation; canonical: string } | { ok: false; why: DocsPageParseFailure };
export function parseDocsPage(pathname: string, search: string): DocsPageParse;
export function docsPageUrl(loc: DocsPageLocation): string;      // canonical; parse(docsPageUrl(l)) returns l
export function docRepoPath(section: DocSectionSlug, path: string): string;

export type DocPin =
  | { kind: 'committed'; commit: string; servedRef: string; section: DocSectionSlug; path: string }
  | { kind: 'draft'; branch: string; head: string; section: DocSectionSlug; path: string; fp: string };
export const docsApi = {                                    // the ONE docs API URL builder; fixed key order
  projects: (): string => '/api/docs/projects',
  tree: (project: string, ref: DocsRefSpec | null): string => ...,
  file: (project: string, pin: DocPin): string => ...,
  refresh: (project: string): string => ...,
};
```

- The server's L1 `parseDocsApiQuery(route, query)` (`server/src/docs/policy.ts`) is built from the same exported predicates (`isDocsProject`, `parseDocsRef`, `isDocsSection`, `isDocsRelPath`, `isDocsCommit`, `isDocsFingerprint`) and the same key constants. No second copy of any grammar exists in `server/src` or `pwa/src`.
- `server/test/docs-url.test.ts` runs the page parser on the server side, so one file pins the grammar for both consumers.

### 3.3 Router and shell

§4.2 owns the detail. In short: `pwa/src/lib/router.ts` gains `useLocation()` (a search channel) and `navigate(href, {replace})`; `app.tsx` gains a `docs` arm matched by `new RegExp('^/docs(?:/|$)')`, which joins the `data-view` chain at `app.tsx:118`. The server needs no change for the shell: `GET /*` is exempt and the not-found handler already serves `index.html` for `/docs/*` (`server.ts:3364-3367`).

### 3.4 API routes

**Registration.** One encapsulated plugin, in `server/src/server.ts` beside `registerUpdateRoutes` (`:1629`):

```ts
await app.register(async (app) => {   // the parameter is named app: auth-gate.test.ts's scanner is literal
  installDocsRequestPolicy(app);      // onRequest: provenance (3.8)
  installDocsResponsePolicy(app);     // onSend: headers, type allowlist, Cache-Control (§5.3)
  registerDocsReadRoutes(app, docs.readers, docs.lanes);
  registerDocsRefreshRoute(app, docs.readers, docs.fetchers, docs.lanes);
});
```

- The routes are registered in `server/src/docs/routes.ts`, the hooks in `server/src/docs/hooks.ts` (both L4). Every decision they apply is an L1 function in `server/src/docs/policy.ts`.
- Root hooks run before plugin hooks, so the gate's `onRequest` (`gate.ts:802-803`) runs first. An unauthenticated request therefore always gets the gate's 401 with its `verdict`, and F1 shows the plugin's `onSend` still decorates that 401 with the docs headers.
- All four routes are session-gated. None is in `EXEMPT` (`gate.ts:198`). None consults the box token. The POST is also origin-checked by the gate when armed (`needsOriginCheck`, `gate.ts:755-760`).
- The read registration never receives a fetcher (§2 (g), wall 1).

| Method + path | Input | 200 body | Refused before any exec |
|---|---|---|---|
| `GET /api/docs/projects` | no query keys | `DocsProjectsResponse` | `bad-query` |
| `GET /api/docs/:project/tree` | `ref?` (bare or qualified) | `DocsTreeResponse` | `bad-project`, `bad-ref`, `bad-query` |
| `GET /api/docs/:project/file` | committed pin `commit, servedRef, section, path`, or draft pin `branch, head, section, path, fp` | raw raster bytes, or `DocsFileResponse` (3.6) | `bad-*`, `bad-query` |
| `POST /api/docs/:project/refresh` | JSON body `{ref: string or null, reason: 'auto' or 'manual'}` | `DocsRefreshResponse` | `bad-query`, `bad-ref` |

**Parameter rules.**
- `servedRef` takes the qualified grammar only: it is the tree answer's `ref.served`, which `docs-show --commit` receives as `--ref` to compute `onRef` (s2-decisions).
- A mixed or incomplete pin gives `bad-query {why:'pin-shape'}`. A repeated key gives `{key, why:'repeated'}`; an unknown key `{key, why:'unknown'}`. Keys may arrive in any order; `docsApi` always writes them in one.
- `:project` failing the grammar gives `bad-project` with zero execs.
- The refresh body must be an object with exactly the keys `ref` and `reason`. Fastify also parses `text/plain` (`gate.ts:642-649`), so a string body gives `bad-query {why:'body'}`. `reason` changes nothing on the server except the wording of a failure log line.

**Refresh flow.** L1 `fetchBranchFor(ref)`:

| Requested ref | Fetch |
|---|---|
| `null` (default view) | `docs-fetch` with no `--branch` |
| bare `b` | `--branch b` |
| `refs/remotes/origin/b` | `--branch b` |
| `refs/heads/b` | skipped, `why:'local-ref'`: a fetch cannot move a local ref |

The follow-up `docs-tree` always starts a **new** flight and never joins a tree GET that began before the fetch ended (the generation counter, §6.4). The response is 200 whenever the lanes ran, and each half carries its own word. A refusal before any exec returns that word's own status.

### 3.5 Wire types (`shared/docs.ts`)

```ts
export interface DocsProjectsResponse { ok: true; index: DocsIndexOk; cacheAgeMs: number | null } // null: read from ccd for this request
export interface DocsTreeResponse { ok: true; tree: DocsTreeOk; refreshDue: boolean }
export interface DocsFileResponse { ok: true; contentClass: Exclude<DocContentClass, 'raster'>;
  show: DocsShowOk; from: 'ccd' | 'cache' }               // a cache hit is marked, never passed off as ccd's
export type DocsRefreshFetch =
  | { state: 'ran'; answer: DocsFetchOk }
  | { state: 'failed'; failure: DocsFailureBody }
  | { state: 'skipped'; why: 'local-ref' };
export interface DocsRefreshResponse { ok: true; fetch: DocsRefreshFetch; tree: DocsTreeResponse | DocsFailureBody }
export type DocsFailureBody = { ok: false; failure: DocsFailure; detail?: string; retryAfterMs?: number } & DocsFailureContext;
```

These wrap §2's ccd answers unchanged, so no adapter narrows. Additive amendments to the §2 types:
- `DocsShowOk` gains `onRef?: 'contains' | 'not-contained' | 'unmeasured'` on committed answers (s2-decisions).
- `DocsTreeOk` and every `DocsIndexOk.projects[]` row gain `github: {state:'named'; slug: string} | {state:'none'}` (3.11).
- `refreshDue` (L1 `refreshDue(tree)`, §2 (g)) exists only on an ok tree, so an unresolved ref can never auto-refresh: that is structural, not a flag. It is `false` for a `refs/heads/...` request.
- There is no `view` field: the PWA derives rows and badges itself from the L0 `entryView` (§4.6), so there is one derivation.
- There is no `node` field (3.12).

### 3.6 Content class decides the answer shape

The representation is a function of `contentClass(path)` alone (L0, §5.1), never of a request parameter, so one URL has one body shape.

| Class | `file` answer |
|---|---|
| `raster` (png, jpg, jpeg, gif, webp) | raw bytes with a checked `image/*` type (§5.2) |
| `markdown`, `svg`, `html`, `text`, `other` | `DocsFileResponse` JSON |

**Constraint on §4 and §5.** 3.8 refuses every navigation and every subresource load of a docs API URL, so every docs byte arrives through the PWA's own `fetch()`. Images are shown through an object URL (raster) or a `data:` URL (SVG); mockups use `srcdoc` with their assets inlined as `data:` URLs. No capability URL and no `iframe src=` ever points at a docs route.

### 3.7 Status mapping and words added here

L1 `DOCS_FAILURE_HTTP` is the only status source; L0 `DOCS_FAILURE_RETRY` is the retry class (§4.7). The PWA switches on `failure`; the status is informational. Success is 200 only: no 3xx, 204 or 304, and no redirects.

| Word | Origin | HTTP | Retry | Context |
|---|---|---|---|---|
| `foreign-request` | server | 403 | none | `{why:'navigation' / 'site' / 'marker', site?}`. No `verdict`, so it can never raise the login overlay (the `gate.ts:851-868` rationale) |
| `bad-query` | server | 400 | none | `{key?, why:'unknown' / 'repeated' / 'pin-shape' / 'body'}` |
| `raster-mismatch` | server | 422 | none | `{declared, size}` (§5.2) |
| `response-type-refused` | server | 500 | none | §5.3 |
| `docs-busy` | server | 503 + `Retry-After` | auto | gains `{lane:'read' / 'fetch', retryAfterMs}` (§6) |
| `malformed-answer` | server | 502 | none | `why` gains `'oversize'` (§6.2) |
| `too-large` | ccd | 413 | none | `cap` is the class cap the server asked for (§6.1) |
| `not-granted` | server | 501 | **manual** (was none) | §7.1 |
| `caps-unknown` | server | 503 + `Retry-After: 5` | auto | also when the verb list lacks `caps` (§7.1) |
| `shared-repo` | ccd | 422 | none | `{owner}`; redirect like `linked-worktree` (s2-decisions) |
| `fetch-rejected-objects` | ccd | 502 | none | s2-decisions |
| `ref-locked` | ccd | 409 | auto after 3 s while `lockAgeMs` is null or < 60 000, otherwise none | `{lockAgeMs}` |

`linked-worktree` and `shared-repo` carry `owner` and `branch`; the PWA replace-navigates to the owner's page with that branch as `ref` (§4.7).

### 3.8 Request provenance: `Sec-Fetch-*` plus a marker header

L1 `docsProvenance(headers): {ok:true} | {ok:false; why; site?}` is applied by the plugin's `onRequest` to all four routes, in this order:

1. `sec-fetch-mode === 'navigate'` gives `why:'navigation'`. This catches every top-level and frame navigation, including through the service worker, where Mode survives and Dest becomes `empty` (M-c, M-d).
2. `sec-fetch-site` present and not `'same-origin'` gives `why:'site'`. That covers a same-site sibling under a shared public suffix (`gate.ts:652-662`; M-e), cross-site, and `none`.
3. `x-ccrc-docs` not equal to `'1'` gives `why:'marker'`.

**Why a marker header replaces the approved "fallback Origin match".** M-g: the PWA's own same-origin GET sends no `Origin`. A match-if-present rule would admit every subresource; a must-match rule would refuse the PWA itself. A custom header, by contrast, cannot be attached by an `img`, `iframe`, `script`, `link` or navigation. A cross-origin `fetch()` can attach it only after a CORS preflight, which the server never answers (M-f), and `no-cors` mode drops non-safelisted headers. So clause 3 is the wall on browsers that send no `Sec-Fetch-*`. Clauses 1 and 2 are defence in depth against a future CORS mistake, and each has its own mutation row that sends the marker together with a foreign `Sec-Fetch-*` value.

**The refusal** is 403 `foreign-request`, carrying the §5.3 headers, logged as `console.warn('ccrc-server: docs refused a <why> request')` at most once a minute per `why`. The PWA sends the header on every `api.docs.*` call through the funnel's `request(path, init)` (`pwa/src/lib/api.ts:380`); `curl` and tests pass it by hand.

### 3.9 Deep links and sign-in

- Measured today (M-a, M-b): the shell is exempt and answers `/docs/*` with 200, from the worker once installed. The first 401 that names a `verdict` raises the overlay (`api.ts:401`). `clearAuthLost()` (`auth.ts:90`) fires `onAuthRegained` (`auth.ts:99`). The URL survives sign-in.
- `DocsScreen` subscribes to `onAuthRegained` and re-fetches (§4.3). No `next=` parameter, no server redirect and no navigation-shaped 401 are added.
- A docs **API** URL opened top-level never renders content: signed in it answers 403 `foreign-request {why:'navigation'}`, signed out it answers the gate's JSON 401 (`gate.ts:897-898`). Links meant for humans are always page URLs.

### 3.10 Service worker

No configuration change is needed. `navigateFallback: '/index.html'` gives `/docs/*` the shell; the built-in `^/api/` denylist keeps `/api/docs/*` navigations off it; the unanchored `NetworkOnly` rule keeps every `/api/docs/*` fetch out of the worker's caches (`pwa/vite.config.ts:62-67`, `pwa/src/lib/sw-denylist.ts:40`). `swDenylist` refuses an entry covering `/docs` at build time (§7.3 owns that change, its prose and its doctor check).

### 3.11 View on GitHub

**Where the slug comes from.** `docs-tree` and each `docs-index` row gain `github`. The helper computes it from `remote.origin.url`, read with its hardened runner (`config --get` is already on §2's allowlist), by the same rule as `_gh_repo_slug` (`ccd/ccd:5397-5412` at `28cb18d53`): strip `.git`, strip exactly one of the three GitHub prefixes, which must match, require `owner/name` over `A-Z a-z 0-9 . _ -`, and refuse a dot segment. That is the rule as the slug fix below amends it; at `28cb18d53` the prefixes are stripped in turn and none is required. The bash function stays the one definition for ccd's write paths; the helper's copy is bound to it by a corpus-verdict parity row (M3.12), the house pattern for a python copy. `none` means "no GitHub-shaped origin was read", never "no repository".

**The slug rule, amended 2026-10-13 (decision 11).** At `28cb18d53` both copies strip each prefix in turn and require none to match. A relative-path origin such as `upstream/repo` therefore reads as the slug `upstream/repo`, a stacked prefix such as `git@github.com:https://github.com/o/r` reads as `o/r`, and a dot segment (`../x`) passes the charset. The two copies are `_gh_repo_slug` (`ccd/ccd:5397-5412`) and the helper's `slug_from_url` (`ccd/ccd:35419-35431`).
- **The fix.** A small standalone ccd PR, made now and outside the waves (§7.7), changes both copies in lockstep. Exactly one of the three prefixes is stripped, and one must match. A slug segment that is exactly `.` or `..` is refused, and so is an owner segment that starts with `.`, which no GitHub owner name does. A repository name may start with `.`, so `org/.github` stays a slug. M3.12's corpus gains those cases, so parity holds across the change.
- **Its blast radius.** The bash function's answer is also spent as `gh --repo` on ccd's write paths. Every slug that passes today keeps its verdict, unless it is a relative-path origin, a stacked prefix or a dot segment.
- **Defence in depth.** Whether or not that PR has landed, W5's L0 assembler refuses a dot-segment slug as `bad-slug` (below). Only the ccd fix covers a relative-path origin and a stacked prefix.

`ProjectRow.repo` is not used: it reads `unmeasured` for every project the PR sweep has not reached, which includes every project with no workspaces (`server.ts:2448-2452`), a common case for a docs reader.

**The builder** `githubBlobUrl(github, tree.ref, target)` in `shared/docs.ts`:

| Condition | Result |
|---|---|
| `github.state === 'none'` | no link (`no-github-origin`) |
| a slug segment is `.` or `..`, or the owner starts with `.` (amended 2026-10-13) | no link (`bad-slug`) |
| an `at` or path segment is empty, `.` or `..` (amended 2026-10-13) | no link (`bad-target`) |
| `relation === 'local-only'`, or `via` is `default:local-main` / `default:local-master` | no link; note "not pushed" (`not-on-origin`) |
| the leaf opens a new draft with no committed entry | no link (`uncommitted`) |
| `side === 'origin'`, or `relation === 'equal'` | link; on a version page (rich-docs G6), View on GitHub and a `repo` link carry the note "GitHub's copy may differ from this view" too, because the branch may have moved past the version shown. The builder itself is unchanged and answers no note here; its callers add the note on a version page: View on GitHub in the head, and `docLinkTarget`'s `repo` arm (amended 2026-11-16; W5b-2) |
| `side === 'local'` with `relation` in `local-ahead`, `local-behind`, `diverged`, `unmeasured` | link, plus the note "GitHub's copy may differ from this view" |

The link is `https://github.com/<slug>/blob/<ref.name>/<repoPath>` for a leaf or a `repo` target, `.../tree/<ref.name>/<sectionPath>` for a section or directory, and `.../tree/<ref.name>` for the `root` target, each path segment encoded. **View on GitHub uses branch URLs, per the durable-link convention; Share uses a commit permalink (below; operator, 2026-10-06 and 2026-10-13).** The PWA never offers a docs page URL as a share link, and no docs page URL is written into tracked text.

**The target, widened (amended 2026-10-13; W5's first L0 task).** `GithubTarget` gains two kinds, additively, and `GithubLink` gains one refusal:

```ts
export type GithubTarget =
  | { kind: 'leaf'; section: DocSectionSlug; path: string; uncommitted: boolean }
  | { kind: 'section'; section: DocSectionSlug }
  | { kind: 'dir'; section: DocSectionSlug; path: string }
  | { kind: 'repo'; repoPath: string }      // resolveDocRef's in-repo, out-of-section kind (§4.11)
  | { kind: 'root' };                        // the repository itself: the project page
export type GithubLink =
  | { ok: true; url: string; note: 'may-differ' | null }
  | { ok: false; why: 'no-github-origin' | 'not-on-origin' | 'uncommitted' | 'bad-slug' | 'bad-target' };
```

- **`repo`** closes the carried constraint that `GithubTarget` could not express `resolveDocRef`'s `repo` kind. Its first consumer is `DocLink`'s `repo` arm (§4.11), through `githubBlobUrl`, so it lands in W5 with that consumer. Export's link table (§4.17) uses it through `githubPermalink`. The 2026-10-12 spec's reader (W8) maps a `repo` answer through `githubBlobUrl` too.
- **`root`** lets the project page carry View on GitHub and Share (§4.4).
- **`githubBlobUrl` handles both.** `repo` builds `/blob/<at>/<repoPath>` and `root` builds `/tree/<at>`. Its `repoPath` expression covers only leaf, section and directory at `28cb18d53`, so the widening is a compile error until it covers the new kinds.
- **`bad-slug` and `bad-target`** are two words, confirmed (coordinator, 2026-10-13), and both are additive. At `28cb18d53` nothing outside `shared/docs.ts` and its tests reads `GithubLink`. `bad-slug` judges the slug; `bad-target` judges the commit and the path, which come from the page, so a caller can tell the two apart.

**The permalink builder** (amended 2026-10-13; operator 2026-10-06, decisions 10 and 11):

```ts
export type GithubPermalink =
  | { ok: true; url: string; commit: string }
  | { ok: false; why: 'no-github-origin' | 'not-on-origin' | 'unmeasured' | 'uncommitted' | 'bad-slug' | 'bad-target' };
export function githubPermalink(github: DocsGithub, ref: DocsTreeOk['ref'], commit: string, target: GithubTarget): GithubPermalink;
```

`commit` is the commit the page opened; §4.16 says which, page by page. `Sha` in `shared/docs.ts` is an unexported alias of `string`, so the type checks nothing: the `bad-target` row refuses a short, empty or malformed commit at run time. The rows are checked in order, and the first match wins:

| Condition | Result |
|---|---|
| `github.state === 'none'` | `no-github-origin` |
| a slug segment is `.` or `..`, or the owner starts with `.` | `bad-slug` |
| `commit` is not 40 or 64 lowercase hex, or an `at` or path segment is empty, `.` or `..` | `bad-target` |
| `relation === 'local-only'`, or `via` is `default:local-main` / `default:local-master` | `not-on-origin` |
| a leaf target with `uncommitted` | `uncommitted` |
| `side === 'origin'` (which covers `origin-only`), or `relation` is `equal` or `local-behind` | link |
| `side === 'local'` with `relation` `local-ahead` or `diverged` | `not-on-origin` (decision 10) |
| `relation === 'unmeasured'` | `unmeasured` |

- **This table differs from View on GitHub's on purpose.** View on GitHub links `local-ahead`, `diverged` and `unmeasured`, with the caution "GitHub's copy may differ", because a branch URL still opens something useful. A permalink names one commit. A commit that is not on origin opens GitHub's 404, so Share refuses rather than send a link that cannot work (decision 10; goal 4). Its sentence says "push it to share" (§4.16), and Export stays offered.
- **URL shapes.** `/blob/<commit>/<repoPath>` for a leaf or `repo` target, `/tree/<commit>/<path>` for a section or directory, and `/tree/<commit>` for `root`. The full commit id is always written, never `ref.name`, and a `#fragment` is dropped.
- **One assembler.** Both builders call one private `githubUrlAt(slug, at, target)`. It holds the file's one `'https://github.com/'` literal, encodes each segment with `encodeURIComponent`, and refuses a dot-segment slug (`bad-slug`) and an empty, `.` or `..` segment in `at` or the path (`bad-target`). `encodeURIComponent('..')` is `..`, so before this amendment a dot segment reached the URL unchanged, and the browser would normalise the URL to another page. Where both builders answer ok, their URLs differ only in the `at` segment (M3.17).
- **The single-definition pin.** The new `GithubPermalink` type and `githubPermalink` function are pinned by a describe appended at the end of `server/test/single-definition.test.ts`. The docs block's `TYPES` and `FUNCTIONS` lists are not edited mid-file, because `session-hook.test.ts`'s citation audit cites that file by line.

### 3.12 Multi-node seam (reserved, not built)

The server holds exactly one agent connection (`index.ts:121-133`; one `agentUrl`/`agentToken`, `config.ts:490-491`; `update/inventory.ts:64-68`). This build:
- keys every internal structure (cache, listing map, single-flight, lanes) by a node key with one value, and the ports take `DocsSourceId = {node, project}`; the composition root builds a one-entry map. Lanes are per link, because head-of-line blocking is per socket;
- reserves the `@<node>` first page segment (`reserved-node`);
- adds nothing to the API or the wire: a `node` query key is simply unknown (`bad-query`).

A second agent connection would add `@<label>` pages keyed by its inventory label, never by the UUID `nodeId`, which re-keys (`inventory.ts:306`, `:521`). The primary keeps its short URLs, and a `node` wire field arrives then, additively.

### 3.13 Census and registration

**`server/test/auth-gate.test.ts`:**
- add `...scanRoutes('docs/routes.ts')` to `ROUTES` (`:99-101`) and a per-file line `expect(scanRoutes('docs/routes.ts').length).toBe(4)`;
- `ROUTES.length` goes from 86 to 90 (`:295`), and every derived count follows; re-measure the prose counts;
- add `/docs/example-project/specs/x.md?ref=ws/example` to the no-cookie shell list;
- the armed no-cookie sweep stays green (the gate's 401 comes first); the dark versus armed-with-cookie property holds (both answer 403 `foreign-request`, because the sweeps send no marker);
- docs routes join neither `EXEMPT` nor `FLAG_AWARE`.

**`server/test/box-token-census.test.ts`:** a `DOCS_SRC = read('server/src/docs/routes.ts')` lane with a hand-kept `DOCS_DOORS` (the four paths) checked against the file in both directions; exactly zero `requireMailToken(` / `checkMailToken(` calls in it; a planted-call control; planted `app.delete` and `app.route({...})` shapes seen. `DOCS_DOORS` does **not** join `SESSION_ONLY_ALL` (`:221`): docs routes are not coordination writes, so no `CLAUDE.md` sentence is owed.

**New scans:** no `app.<verb>('/docs` registration anywhere in `server/src`; `CCD_ARGV.docsFetch(` exactly once (§2 row 49).

### 3.14 Mutation rows (§3)

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M3.1 | Page grammar round trip | `server/test/docs-url.test.ts`: a corpus of canonical URLs round-trips; bare and qualified `ref`; trailing-slash directories; `%2F` gives `encoded-slash`; a bad escape gives `bad-escape`; `@x` gives `reserved-node` | accept any of them, or drop round-trip equality |
| M3.2 | No commit in a page URL | same file: `?commit=`, `&servedRef=`, `&head=`, `&fp=`, `&branch=` each give `commit-in-page` | accept `commit` |
| M3.3 | `view` and `frame` canonicalisation | `view=committed` without `ref` is dropped; `frame=full` on a `.md` is dropped and kept on a `.html`; unknown and repeated keys refused | keep a redundant key, or accept an unknown one |
| M3.4 | API query parser | `docs-routes.test.ts`: each `bad-query` why, with zero execs on a recording runner | accept a mixed pin |
| M3.5 | Provenance clause 1 | marker + same-origin + `sec-fetch-mode: navigate` gives 403 `navigation`, zero execs | delete clause 1 |
| M3.6 | Provenance clause 2 | marker + `sec-fetch-site` in `same-site`, `cross-site`, `none` gives 403 `site` | delete clause 2 |
| M3.7 | Provenance clause 3 | no marker and no `Sec-Fetch-*` gives 403 `marker`; marker with no `Sec-Fetch-*` reaches the handler | delete clause 3, or require `Sec-Fetch-Site` |
| M3.8 | Gate before provenance | armed, no cookie, no marker gives the gate's 401 with `verdict` | register provenance as a root hook before `installGate` |
| M3.9 | Refresh fetch mapping | `docs-policy.test.ts` `fetchBranchFor` table; `refs/heads/b` gives `skipped` with zero fetch execs | always fetch |
| M3.10 | `refreshDue` shape | L1 table: ok tree only; `false` for `refs/heads/...`; §2's stale and floor rules | compute it on a failure, or for a local ref |
| M3.11 | GitHub link | `githubBlobUrl` table over `side` x `relation` x `github` x new-draft. Amended 2026-10-13 (W5): the `repo` and `root` kinds, and the `bad-slug` and `bad-target` rows | link a `local-only` view |
| M3.12 | Slug parity | `docs-parity.test.ts` runs `_gh_repo_slug` and the helper over one corpus of origin URLs; identical verdicts. Amended 2026-10-13 with the standalone ccd fix (§3.11): the corpus gains a relative origin (`upstream/repo`), a prefix that does not match, a stacked prefix (`git@github.com:https://github.com/o/r`) and dot segments after a real prefix (`../x`, an owner `.x`, `a/..`), each refused by both copies, and `org/.github`, accepted by both | edit either copy |
| M3.13 | Node key | `docs-cache.test.ts`: the same (repoKey, blob) under two injected node values gives two entries; same for single-flight | drop the node from a key |
| M3.14 | Route census | the `auth-gate` count lines and the COMPLETE describe; no `/docs` server route (scan) | register a docs route in an unscanned file, or under `/docs` |
| M3.15 | Box-token lane | `DOCS_DOORS` both directions, zero box-token calls, planted controls | add a box-token call; drop the lane |
| M3.16 | Permalink rows (W5) | `docs-shared.test.ts`: `githubPermalink` over `side` x `relation` x `via` x `github` x target kind. A link always names the full commit, never `ref.name`. `local-ahead` and `diverged` give `not-on-origin`, and `unmeasured` gives `unmeasured`. An origin side reading `origin-only` links. The slugs `../x`, `.x/y` and `a/..` give `bad-slug`, and `org/.github` links. A commit that is short, empty, uppercase or `..`, and an `at` or path segment that is empty, `.` or `..`, give `bad-target` | use `ref.name`; link `local-ahead`; drop the dot check; drop the commit or path check |
| M3.17 | One assembler (W5) | same file: exactly one `'https://github.com/'` literal in `shared/docs.ts`; on every row where both builders answer ok, their URLs differ only in the `at` segment | a second assembler |
| M3.18 | New target kinds (W5) | same file: `repo` gives `/blob/<at>/<repoPath>` (for example `README.md`) and `root` gives `/tree/<at>`, in both builders | drop a kind |

---

## §4 PWA screen & Markdown

§4 covers everything the operator's browser does: the router's search channel, the Docs screen, its truth line and banners, the doors into Docs, the Markdown extraction, the docs link and image policy, and render hardening (including what chat gets, per U3). Names used from other sections are theirs: `parseDocsPage`, `docsPageUrl`, `DocPin`, `docsApi` (§3.2); `contentClass`, `DOCS_RASTER_TYPES` (§5.1); the lanes and caps (§6). Share (§4.16) and Export (§4.17), added 2026-10-13, follow §4.15 so that earlier numbers stay stable; their mutation rows are in §4.15.

Measurements quoted here were taken in Node 24 on a server-class CPU with the lockfile's exact versions (react-markdown 10.1.0, remark-gfm 4.0.1, highlight.js 11.11.1, React 19.2.7). Phone CPU and stack depth are UNMEASURED; the worker and the depth check are why that does not affect correctness.

### 4.1 Files

Paths are under `pwa/src/` unless stated.

| File | Change | Content |
|---|---|---|
| `lib/router.ts` | changed | `useLocation()`; `usePath()` becomes a wrapper; `navigate(href, {replace?})` |
| `app.tsx` | changed | the `docs` arm, `data-view`, a boundary around the detail ladder, scroll reset on `path + search` |
| `main.tsx` | changed | the root `RenderBoundary` |
| `components/RenderBoundary.tsx` | new | the one error-boundary class |
| `lib/remarkAlerts.ts` | new | iterative `remarkAlerts`, React-free so the worker can import it |
| `lib/markdown.tsx` | new | extracted from `session/MessageBubble.tsx`: hljs registration, `CodeBlock`, `TableWrap`, shared `code`/`pre`/`table`, `CHAT_COMPONENTS`, `openExternal`, `absolute`, `isImageUrl`, `ChatMarkdown`; imports `../session/chat.css`, and from W5 `./markdown.css` instead (§4.14). From W5h (amended 2026-10-15; W5h) the hljs registration moves to `lib/highlightGrammars.ts` and `LANG_LABEL` to `lib/highlightNames.ts`; `CodeBlock` stays here, makes no highlight.js call and reads a highlight store, and `ChatMarkdown` holds one store per message (§4.10, §4.12) |
| `lib/markdownLimits.ts` | new | every PWA render limit, declared once |
| `lib/markdownGuard.ts` | new | `prescanMarkdown(src)` |
| `lib/markdownParse.ts` | new | `parseMarkdown(src, profile)`: pure, no DOM, no React |
| `lib/markdownWorker.ts`, `lib/markdownRunner.ts` | new | worker entry; main-thread client with budget, terminate and respawn |
| `lib/markdownRunner.ts` | changed (W5h, 2026-10-15) | the generic `createWorkerRunner<Job, Outcome>`, of which the parse runner, unchanged, is one instance; the `'detach'` abort and the ready handshake; the third and fourth singletons, `docsHighlighter` and `chatHighlighter` (§4.10) (amended 2026-10-15; W5h) |
| `lib/markdownHighlightWorker.ts` | new (W5h, 2026-10-15) | the highlight worker's entry, emitted as a second worker chunk: one highlight call per job, the HTML cap before posting, the worker-side cache and the line retry (§4.10) (amended 2026-10-15; W5h) |
| `lib/highlightGrammars.ts` | new (W5h, 2026-10-15) | a private `hljs.newInstance()`, the 15 grammar registrations and their aliases, and the xml subLanguage strip, moved from `lib/markdown.tsx`; imported only inside the highlight worker's closure (§4.10) (amended 2026-10-15; W5h) |
| `lib/highlightNames.ts` | new (W5h, 2026-10-15) | pure data: the registered names and aliases, and `LANG_LABEL`; it imports only `lib/markdownLimits.ts`, for part 1's caps, until W5h-b, and nothing after; read by `CodeBlock`, the store and `docs/DocsLeaf.tsx`, and held equal to the worker's registry by a test (§4.10) (amended 2026-10-15; W5h) |
| R19's measurement page: its screen module (`screens/HighlightMeasure.tsx`, or the name the plan chooses) and its route inside the signed-in console, which the plan names; never a Docs page key | new (W5h, 2026-10-15) | runs R19's measurements (§7.8); spawns its runner through `spawnHighlightWorker()`, never a second `new Worker` literal; reads only through the docs API's reads (M7.12) (amended 2026-10-15; W5h) |
| `lib/highlightStore.ts` | new (W5h, 2026-10-15) | the content-keyed highlight store, one per Docs page, text leaf or chat message: `peek`, `request`, `subscribe`, `settled()` and the page ceilings (§4.10) (amended 2026-10-15; W5h) |
| `lib/renderHast.tsx`, `lib/useParsedMarkdown.ts` | new | the `post()` equivalent; the async hook chat and docs share |
| `lib/api.ts` | changed | `api.docs.*` (4.3, §5.4) |
| `session/MessageBubble.tsx`, `session/ChatList.tsx` | changed | import from `lib/markdown.tsx`; per-item boundary in `ChatItemView` |
| `screens/DocsScreen.tsx` | new | the route component |
| `docs/useDocsVisit.ts` | new | per-visit tree and file slots, single-flight, auto-refresh bookkeeping; `pinFor` and the per-leaf `ExportAssets` registry (§4.3) |
| `docs/DocsHead.tsx`, `docs/DocsBanners.tsx` | new | back, breadcrumb, truth line, freshness chip, actions (View on GitHub, Share, Export, Open committed version); banners |
| `docs/DocsIndexView.tsx`, `docs/DocsTreeView.tsx`, `docs/DocsLeaf.tsx` | new | the views |
| `docs/DocsLeaf.tsx` | changed (W5h, 2026-10-15) | `TextBody` checks the extension against `lib/highlightNames.ts` and holds a one-block highlight store on `docsHighlighter`; the file no longer imports highlight.js (§4.4) (amended 2026-10-15; W5h) |
| `docs/DocMarkdown.tsx`, `docs/DocImage.tsx`, `docs/fetchQueue.ts` | new | docs renderer, gate and plain fallback, and the settled outcome it publishes for Export (§4.10); from W5h, `DocTree` publishes the page's highlight store beside it (amended 2026-11-03; W5h-a, D-7763), through W5h-a's `HighlighterContext` (amended 2026-10-15; W5h); the image loader, which also fills `ExportAssets`; the per-screen fetch queue shared with §5 |
| `docs/docsLinks.ts`, `docs/docsTree.ts` | new | link and image policy over L0 `resolveDocRef`, including `imagePinFor`, the one derivation of the pin rule (§4.11); `sessionDocsHref`; `listDir`, `SECTION_ORDER` |
| `docs/docsText.ts`, `docs/DocsFailureView.tsx`, `docs/failures.ts` | new | every sentence map, `SHARE_SENTENCE` and the closed `EXPORT_MISSING_SENTENCE` included (§4.7), and the closed worktree label, `closedWorktreeLabel`, which Share's notes use first and Export's provenance imports (amended 2026-11-02; Share); failure rendering; client-only words (§5.4) |
| `docs/docs.css` | new | tokens only |
| `lib/markdown.css` | new (W5, 2026-10-13) | the Markdown, table, code-block and hljs rules moved out of `session/chat.css` (§4.14) |
| `docs/share.ts`, `docs/ShareSheet.tsx` | new (W5, 2026-10-13) | `shareTargetFor`, `copyText`; the share sheet (§4.16) |
| `docs/ExportSheet.tsx` | new (W5, 2026-10-13) | the two-phase build, then a synchronous Save (§4.17) |
| `docs/export/buildExport.tsx`, `exportMarkdown.tsx`, `provenance.ts`, `filename.ts`, `policy.ts`, `export.css` | new (W5, 2026-10-13) | the React shell (and, from W6, the mockup wrapper's arm); `EXPORT_COMPONENTS`; the provenance block, which names the worktree by `docs/docsText.ts`'s closed label (amended 2026-11-02; Share); the filename grammar; `DOCS_EXPORT_CSP` and the export limits; the export chrome, tokens only (§4.17) |
| `docs/objectUrls.ts` | new | `rasterObjectUrl`, `downloadDocFile` and, from W5 (2026-10-13), `saveBytes` and `downloadExport` (§5.4) |
| `docs/mockup/exportMockup.ts` | new (W6, 2026-10-13) | the mockup export's clone, strip, CSS neutralising and link removal (§5.6.9) |
| `screens/FleetScreen.tsx`, `fleet/fleet.css` | changed | the Docs door |
| `fleet/SessionActionsSheet.tsx`, `session/SessionHeader.tsx` | changed | the "Docs on <branch>" row |
| `pwa/vite.config.ts` | changed | `worker: { format: 'es' }` |
| `pwa/package.json` | changed | five direct dependencies already in the lockfile, pinned to its versions: `unified` 11.0.5, `remark-parse` 11.0.0, `remark-rehype` 11.1.2, `hast-util-to-jsx-runtime` 2.3.6, `html-url-attributes` 3.0.1. `package-lock.json` changes only in its root dependency list |
| `design/audit.mjs`, `test/contrast.test.ts` | changed | ground registrations for `docs.css`; from W5 (2026-10-13) also the Export chrome and `export.css`, and the `chat.css` Markdown entries re-keyed to `markdown.css` (§4.14). The Share chrome sets no colour of its own, so it registers nothing here (amended 2026-11-02; Share) |

### 4.2 Router search channel and the app arm

Today `usePath` holds only `location.pathname` (`router.ts:34-42`), so `?ref=a` to `?ref=b` on one path does not re-render. `navigate` already pushes any URL (`router.ts:17-31`).

```ts
export interface Loc { readonly path: string; readonly search: string }  // search includes '?', or ''
const read = (): string => location.pathname + location.search;
export function useLocation(): Loc {
  const [raw, setRaw] = useState(read);
  useEffect(() => {
    const on = (): void => setRaw(read());
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  return useMemo(() => {
    const q = raw.indexOf('?');          // a pathname cannot contain '?'
    return q < 0 ? { path: raw, search: '' } : { path: raw.slice(0, q), search: raw.slice(q) };
  }, [raw]);
}
export function usePath(): string { return useLocation().path; }
export function navigate(href: string, opts?: { replace?: boolean }): void  // replace uses replaceState
```

- The mechanism stays `useState` + `popstate`, not `useSyncExternalStore`: `navigate`'s `flushSync` and view-transition timing, and `app-pane-reset-timing.test.tsx`, depend on it (`app.tsx:76-113`). `usePath` has one consumer (`app.tsx:33`).
- `app.tsx`: `const { path, search } = useLocation()`; `const docs = new RegExp('^/docs(?:/|$)').test(path)`, so `/docsearch` is not Docs. `docs` joins the `data-view` chain (`app.tsx:118`), so on a phone the fleet hides and Docs is full-screen (`shell.css:20-26`); on desktop Docs renders in `.shell-detail`.
- The ladder (`app.tsx:135-158`) gains `docs ? <DocsScreen path={path} search={search} />`, **not keyed**, so one mount spans one visit.
- The scroll reset (`app.tsx:108-113`) changes its dependencies from `[path]` to `[path, search]`: a changed `ref` or `view` is a different page.

### 4.3 DocsScreen: visit state and data flow

```ts
export interface DocsLoaders {
  projects(): Promise<DocsIndexAnswer>;
  tree(project: string, ref: DocsRefSpec | null): Promise<DocsTreeAnswer>;
  file(project: string, pin: DocPin, signal?: AbortSignal): Promise<DocsFileAnswer>;
  raster(project: string, pin: DocPin, signal?: AbortSignal): Promise<DocsRasterAnswer>;
  refresh(project: string, body: { ref: string | null; reason: 'auto' | 'manual' }): Promise<DocsRefreshAnswer>;
}
export function DocsScreen(p: { path: string; search: string; loaders?: DocsLoaders; parser?: MarkdownParser }): ReactNode
```

- Defaults are module-scope constants (`DEFAULT_DOCS_LOADERS = api.docs`, `parser = docsRunner.parse`), the `MailScreen` idiom (`MailScreen.tsx:23-46`), so their identities are stable.
- `page = parseDocsPage(path, search)`; a canonical mismatch is fixed with `navigate(canonical, {replace:true})`.
- **Loader results are unions, never exceptions, for docs words.** `api.docs.*` calls `request(path, {headers: {[DOCS_REQUEST_HEADER]: DOCS_REQUEST_HEADER_VALUE}, signal})`. An `ApiError` whose body has a string `failure` resolves to that body; any other rejection is mapped to a slot below. The 401 raise still happens in `request` (`api.ts:401`).

**Tree slots**, keyed `project + NUL + (docsRefText(ref) or '')`, with no overloaded null:

```ts
type TreeSlot =
  | { s: 'loading' }
  | { s: 'ok'; answer: DocsTreeResponse; receivedAt: number }
  | { s: 'failed'; body: DocsFailureBody }                        // a docs word, known or not (4.7)
  | { s: 'auth' }                                                // 401: the funnel raised the login overlay
  | { s: 'unreachable' }                                         // fetch rejected (offline, TypeError)
  | { s: 'no-docs-route' }                                       // 404 {error:'not-found'}: a pre-Docs server (§7.1)
  | { s: 'unexpected-response'; status: number; contentType: string };  // any other non-envelope answer
```

`docs/useDocsVisit.ts` owns:
1. **Tree slots**, one GET per key at a time. A tree answer is **reused while the user navigates within the visit** (project, section, leaf, sibling cost no GET; §2 (e)). It is re-fetched: on mount; after a refresh answer; after `draft-changed`, `worktree-moved`, `worktree-gone` or `unknown-commit` from a file read (once automatically, then an inline "changing, Retry"); on `visibilitychange` to visible when the slot is older than `DOCS_STALE_MS` (a GET only, never a refresh); and on `onAuthRegained` for slots in `auth`. On a version page a file read's re-list word re-lists nothing and is not read again automatically; the page offers Retry (§2 (e)) (amended 2026-11-16; W5b-2).
2. **File slots.** Committed bodies are keyed by `blob`, so a file unchanged across a moving default branch is not re-downloaded. A body at a version (rich-docs G6) is keyed by its pin's commit instead, so a version whose blob equals the latest's still remounts (amended 2026-11-16; W5b-2). Drafts are keyed by `(branch, head, section, path, fp)`. Every request carries the current pin.
3. **Auto-refresh.** `autoRefreshed: Set<key>` in a `useRef`, checked and added synchronously before the POST, so StrictMode's double effect cannot fire twice. It dies with the mount; a mount is one screen open.
4. **Retry bookkeeping.** `autoRetried: Set<key + word>`.
5. **The leaf's expected pin** (amended 2026-10-13). `pinFor(tree, page): DocPin | null` is pure. It answers the pin the current tree implies for the page's leaf: a `CommittedPin` at `ref.commit`, or a `DraftPin` when `entryView` opens the draft, or `null` when the leaf opens nothing. The file slot's own pin is the **opened pin**. A raster leaf has no file answer: `DocImage` loads it through `docs.raster`, which answers bytes and a MIME only (§5.4). Its opened pin is the pin `DocImage` loaded, and wherever Export needs "the file slot is `ok`", a raster leaf reads "the image is loaded". Share, which needs only the pin, reads "the image has settled, loaded or failed", as a failed file read settles any other leaf; a raster over its class cap, which `DocImage` refuses without a load, is settled at once, as a file slot's `too-large` is (amended 2026-11-02; Share). The two pins differ only while a re-list is in flight (the auto-refresh paragraph below), and Share and Export are disabled while they differ (§4.16, §4.17). On a version page (rich-docs G6) it answers a `CommittedPin` at `at`, with `ref.served`, when the entry's committed side is a file or exec, else `null`; never a `DraftPin` (amended 2026-11-16; W5b-2).
6. **`ExportAssets`** (amended 2026-10-13): one registry per leaf pin, holding the raster `Blob`s and SVG `data:` strings that `DocImage` already holds for display. Each entry is keyed by the image's own full `DocPin`: a `CommittedPin`'s commit, section and path, or a `DraftPin`'s branch, head, section, path and `fp`. Export looks an entry up only by `imagePinFor`'s answer for that image (§4.11), so an entry holding earlier bytes, for example a drafted image whose `fp` changed while the leaf's pin did not, never matches. It holds them by reference and never copies them. It is cleared when the leaf's pin changes and dies with the visit, so it holds no more than the page does. That bound is the page's, not a count: Load image can take a page past `DOCS_MAX_IMAGES_PER_PAGE` (§4.11), and each entry is within its own class cap.

**Auto-refresh** (s2-decisions Q4 and attack 10): when a tree slot becomes `ok` with `refreshDue` true and the key is not in `autoRefreshed`, add it, then `POST refresh {ref: docsRefText(page.ref) or null, reason:'auto'}`. Only an ok tree triggers it; an `unresolved-ref` page offers a manual **Fetch from origin** (`reason:'manual'`). On the answer: an ok `tree` replaces the slot; a `fetch` failure changes only the freshness chip; a `tree` failure keeps the old listing and shows "re-list failed: <sentence>" in the chip. If the new tree changes the leaf's pin the leaf re-reads, keeping scroll, with an inline note "Updated to <short commit>". Until the re-read answers, Share and Export read "Updating to <short commit>…" and are disabled (amended 2026-10-13; §4.16, §4.17).

**Auth.** On a 401 the slot becomes `auth` and the page says "Sign in to read Docs."; `onAuthRegained` re-fetches (nothing else re-fetches screens after sign-in today: `LoginScreen.tsx:200`).

**Offline** is a non-goal: `/api/` is `NetworkOnly` (`vite.config.ts:67`). The `unreachable` slot says "The server could not be reached; Docs needs a connection." with Retry.

### 4.4 Views

**Page kind comes from the tree answer.** For `kind:'path'`: an entry with exactly `(section, path)` is a leaf; an entry under `path + '/'` makes a directory; otherwise "Not in this listing at <short commit>", plus the default-view hint when it applies. A parse failure renders `DOCS_PAGE_INVALID_SENTENCE[why]` and a link to `/docs`.

| View | Data | Content |
|---|---|---|
| Index `/docs` | `loaders.projects()` | A text filter. `ready` rows sorted by name, then the rest. Each row: name, default branch and short commit, four section counts (`12 specs · 40 plans · 3 design · 0 conventions`; `null` shows `?`), fetch age. Other states in words: "part of <owner>" with a link (linked worktree, shared repo), partial clone, not a git repository, no default branch, unreadable. Projects with no docs collapse under "Projects with no docs (N)". Footer: "N folders not listed (names Docs cannot address)". Header: "Each project's default branch, read from the fleet box." |
| Project `/docs/<p>` | tree | Truth line (4.5). View on GitHub and Share, through the `root` target (amended 2026-10-13; §3.11, §4.16). Four section rows in `DOC_SECTIONS` order: label, repo path, count, draft count; `absent` says "not in this repository at <short commit>"; `not-a-directory` says "is not a directory at <short commit>". Notes for `unlisted` and for `drafts.opaque` |
| Section or directory | tree | Truth line, View on GitHub (3.11), Share (§4.16), a filter, rows from `listDir(entries, section, dir, mode, drafts)`: folders first with listed-entry counts, then files. `SECTION_ORDER`: `specs` and `plans` newest first (name descending; names are date-prefixed), the other two alphabetical |
| Leaf | tree, then file | Truth line, banners, actions (§4.5; Share and Export, §4.16, §4.17; under 600 px the truth line and the link actions are one tap away, in Page details or behind the one bar's title: amended 2026-11-10; the phone header). Body by `contentClass(path)`: `markdown` gives `DocMarkdown` (4.10); `raster` gives one `DocImage`; `svg` gives the §5.5 image viewer; `html` gives §5's `MockupView`; `text` gives UTF-8 text in `<pre class="doc-plain">` (highlighted through `CodeBlock` under the 64 Ki-char rule when a registered language matches the extension; off the main thread (amended 2026-10-15; W5h; "The text leaf" below)); `other` gives "No preview (N KiB)" with Download (§5.4) |

A leaf whose listed size exceeds `DOCS_CLASS_CAP[contentClass(path)]` (§6.1) shows the `too-large` sentence **without** requesting it.

**The text leaf** (amended 2026-10-15; W5h). `TextBody` in `docs/DocsLeaf.tsx` renders the `text` class.
- **Is there a grammar?** The extension (the text after the last `.`, lowered) is looked up in `lib/highlightNames.ts`. That module is pure data: the registered grammar names and their aliases. The check never asks highlight.js, which the main thread no longer loads (§4.10). A test holds `highlightNames.ts` equal to the highlight worker's registry in both directions, so a grammar registered on one side only is a red suite. No match gives `<pre class="doc-plain">`, as before.
- **A store holding one block.** On a match, `TextBody` creates its own highlight store, which requests from `docsHighlighter`, and renders the file as one `CodeBlock` under it. It seeds the store with that one block's key when it creates it (§4.10). The file renders plain first and is coloured when the worker answers.
- **The same rules as a fenced block** (§4.10). Over the 64 Ki-char cap, the block keeps its KiB label and is never requested. Otherwise it has the block deadline and its labels, and the line-by-line retry for a block that timed out or hit the HTML cap. With no Worker, the file stays plain.
- **Lifetime.** The store lives as long as the body. It is keyed by content, so a re-render reads the stored result and new bytes are a new key. Unmount cancels whatever is outstanding.
- **Export** of a text leaf reads this store by peek only (§4.17). `TextBody` publishes the store, with its `settled()`, through `HighlighterContext`, the context W5h-a builds and owns, in the same slot `DocTree` fills for a page's store (amended 2026-11-03; W5h-a, D-7763) (§4.10). The settled-outcome context stays Export's; when Export lands, `ExportSheet` composes the two, so it reaches a text leaf's store the way it reaches a page's (M4.EX15).

**Row** (`.docs-row`, one `<button>`, `min-height: var(--tap-min)`): class glyph, name, the `entryView` badge, size in KiB; a tap navigates with `docsPageUrl`, keeping the page's `ref`. A committed symlink or submodule row is listed, marked, and opens a leaf that says it is not followed.

**Layout.** Phone (<900 px): one column, breadcrumb of the last two crumbs behind a leading `…` button, truth-line facts inline joined by ` · ` with `overflow-wrap: anywhere`. Under 600 px a leaf page draws one row instead (amended 2026-11-10; the phone header, D-7953 to D-7955): back, a two-line label naming where and what, Share and Export as icons, and Page details, which opens a panel in the page's flow holding the crumbs (every one a link), the truth line and the link actions; the label's first line keeps a served ref that is not origin/HEAD and a draft's badge, and while the tree slot is not `ok` the head is back and the crumbs. Once a leaf's reader frame is ready and was mounted at that width, the row is the one bar (the library 1.1 take-up): back; the document's title, the label's first line above it and the freshness dot before it, which opens the same panel, then holding Share and Export in §4.5's order; the reader's quick jump and contents, and a plan's Outline, as ccrc's buttons; and the reading progress along its bottom edge. The frame's own bar is off there, but its reading settings (Aa) stay the frame's own button, drawn at the frame's top right, and the one bar stays at any later width, so the reader's tools stay reachable. Desktop: the same DOM inside `.shell-detail`, full crumbs; prose is limited by `.msg-assist`'s reading measure. `.docs-back` means "up one level" (leaf, directory or section, project, index, `/`), not `history.back()`, because a deep link has no history (the `.settings-back` choice).

### 4.5 Header: truth line, freshness, banners, actions

**Truth line** (`DocsHead`), from the current tree slot:

| Field | Source | Rendering |
|---|---|---|
| Served ref | `ref.served` | `origin/<b>` or `<b> (local)`; the full refname in `title` |
| Commit | `ref.commit` | first 8 hex, mono; full id in `title` and in "copy commit" |
| How chosen | `ref.via`, `relation`, `counterpart`, `tried` | `VIA_SENTENCE[via]`, plus `RELATION_SENTENCE[relation]` for `local`/`origin`/`qualified`; a dangling `origin/HEAD` in `tried[0]` adds "origin/HEAD points at a missing branch" |
| Source (leaf) | the opened pin | `committed`, `committed (view=committed)`, `draft · <state> in <worktree label>`, or `version <short>` with **Back to the latest**, beside which no entry badge is drawn (amended 2026-11-16; W5b-2) |
| Worktree (draft leaf) | `drafts.worktree` | "main checkout", "workspace <last segment>", or the last two segments; full path in `title` |
| Freshness chip | `freshness` + refresh state | below |
| Size (leaf) | answer `size` | KiB |

`VIA_SENTENCE`: `default:origin-head` "default branch (origin/HEAD)"; `default:origin-main` "default branch (origin/main; origin/HEAD unset)"; `default:origin-master` likewise; `default:local-main` "default branch (local main; no origin branch)"; `default:local-master` likewise; `local` "you asked for <requested>, showing local"; `origin` "you asked for <requested>, showing origin's"; `qualified` "exactly the ref you asked for". `RELATION_SENTENCE`: `equal` "local and origin agree"; `local-only` "not on origin"; `origin-only` "only on origin"; `local-ahead` "local is {ahead} ahead of origin"; `local-behind` "origin is {behind} ahead of local"; `diverged` "local and origin have diverged ({ahead} vs {behind}), showing local" (warn tone); `unmeasured` "local vs origin not measured".

**Freshness chip** (`.docs-fresh`, a `<button>`; a tap is a manual refresh with `reason:'manual'`, disabled while one runs; skips the retry floor, not single-flight or ccd's floor). Age shown is `attemptAgeMs + (now - receivedAt)`, with `now` from `useNow(30_000)` (`lib/useNow.ts:8`), formatted by `formatAge` (`fleet/formatReset.ts:50`, which takes seconds).

| State | `data-state` | Text |
|---|---|---|
| `freshness.remote === null` | `none` | "no origin" (static, not a button) |
| `stamp === null` | `never` | "never fetched ↻" |
| `lastOutcome === 'ok'` | `ok` | "fetched {age} ↻" |
| `lastOutcome === 'remote-branch-absent'` | `local` | "local only ↻" (neutral styling) |
| any other outcome | `failed` | "fetch failed {age}: {sentence} · last good {okAge or never} ↻" |
| refresh in flight | `fetching` | "fetching…" |
| answered `fetch-too-soon` | `soon` | "fetched moments ago; again in {n}s", one auto-retry at `retryAfterMs` |
| answered `ref-locked` with `lockAgeMs >= 60 000` | `failed` | "stale lock on {ref}", no auto-retry |
| answered `skipped: local-ref` | `local` | "local ref; fetch does not change it" |

**Banners** (`DocsBanners`, `role="status"`, tone info or warn). `mode` is `default` when `page.ref === null`, else `ref`; `n` counts entries with `draft !== null` (or `drafts.count` for `too-many`).

| Condition | Tone | Text · action |
|---|---|---|
| **Default-view hint:** `mode === 'default'`, `drafts.state === 'holder'`, `n > 0` | info | "{n} uncommitted doc{s} in {worktree label} on {drafts.branch}" · **Open the draft view**, linking the same page with `ref = refs/heads/<drafts.branch>` (challenge accepted: a bare `?ref=main` serves origin whenever local main is behind, and the drafts would not overlay) |
| **Ref-view base hint:** `mode === 'ref'`, holder, `!baseEqual`, `n > 0` | info | "{n} uncommitted doc{s} in {worktree label} are based on local {branch} at {short head}; this page shows {served}" · **Open the local view** (`ref = refs/heads/<branch>`) |
| `ambiguous` | warn | "Two or more worktrees hold {branch}, so drafts are not shown:" + candidates |
| `untrusted` | warn | "The worktree holding {branch} failed the ownership check ({why}); drafts are not shown." |
| `unreadable` | warn | "Drafts could not be read ({step}); showing committed only." |
| `unsettled` | info | "The worktree changed while Docs read it; showing committed only." · Retry |
| `too-many` | info | "{count} uncommitted files is over the limit; showing committed only." |
| `none` with `skipped` | info | "{k} worktree records for {branch} were skipped ({why list})." |
| holder with `caveats` | info | assume-unchanged / skip-worktree: "Some drafts were found by content hash."; `filters-bypassed`: "Clean/smudge filters were bypassed; drafts show raw working-tree bytes." |
| leaf withheld | info | `WITHHELD_SENTENCE[reason]` + "Showing the committed version." |
| leaf `deleted` / `typechange` | info | "Deleted in {label} (uncommitted)." / "Its type changed in {label}; the draft is not read." + "Showing the committed version." |
| leaf `conflicted` | warn | "Contains unresolved merge-conflict markers." |
| file answer `onRef === 'not-contained'` | warn | "Commit {short} is no longer on {served} (the branch was rewritten)." · Re-list |
| The same, on a version page | warn | "Commit {short} is not on {served}; it comes from another branch." No Re-list (amended 2026-11-16; W5b-2) |
| draft page embeds `DraftPin` assets | info | "This draft page embeds {k} uncommitted asset{s}." Each embed wears a `draft` chip |
| `view=committed` | info | "Showing the committed version at {short}." · **Back to the draft** |
| A version page (`at=`) | info | "Showing the version at {short}, not the latest on {served}." · **Back to the latest** (amended 2026-11-16; W5b-2) |
| On a version page, the rows about the latest's drafts (the default and base hints, leaf withheld, `deleted` / `typechange`, `conflicted`, draft assets) | — | not shown: a version is one commit (amended 2026-11-16; W5b-2) |

**Actions.** View on GitHub (3.11; opened with `openExternal` on tap). **Open committed version**, shown iff `entryView(...).offersCommitted` and the page is not a version page (rich-docs G6; amended 2026-11-16; W5b-2), navigates to the same leaf with `view=committed` (URL state, so Back returns to the draft and a reload keeps the choice; the commit itself is never in the URL, it is resolved from this visit's tree).

**Share and Export** (amended 2026-10-13):
- **Share** sits after View on GitHub and before Open committed version, on project, section, directory and leaf pages. It is never on the index, and never in `frame=full`, which has no header. On a phone's leaf (§4.4's Layout) Share and Export are icons on the row, their words the icons' accessible names and a line in Page details, and the two links are in Page details; on the one bar all four are in the panel the title opens, in this order and with their words (amended 2026-11-10; the phone header, D-7955).
- **Export** follows Share, on leaf pages only (decision 6).
- **When they are available.** Both are hidden until the tree slot is `ok`. On a leaf both are disabled while the opened pin differs from `pinFor(tree, page)` (§4.3), reading "Updating to <short>…" (on a phone's row, as the icon's accessible name and a line in Page details: amended 2026-11-10; the phone header). A tap on Share always opens the share sheet (§4.16). Export's own conditions are in §4.17.
- **One clipboard writer.** The truth line's "copy commit" and the share sheet's Copy link both go through `copyText` in `docs/share.ts` (M4.SH7).

### 4.6 `entryView`: one function for rows and leaves (L0, `shared/docs.ts`)

Moved to L0 from §2's L1 wording (challenge accepted): the PWA can import only `shared/`, and a second copy would break the single-source rule. The server-side table test imports it from `shared/docs.ts`.

```ts
export type EntryMode = 'default' | 'ref';
export type EntryBadge = 'modified' | 'new' | 'deleted' | 'typechange' | 'conflicted' | 'withheld';
export type WithheldReason = 'too-large' | 'unreadable' | 'not-a-file';
export interface EntryView { listed: boolean; opens: 'draft' | 'committed' | 'none'; badge: EntryBadge | null;
  withheld: WithheldReason | null; offersCommitted: boolean; committedKind: 'file' | 'exec' | 'symlink' | 'submodule' | null }
export function admitDraft(e: DocsEntry, d: DraftsFacts): boolean;  // d.state === 'holder' && d.baseEqual && e.draft !== null
export function entryView(e: DocsEntry, d: DraftsFacts, mode: EntryMode): EntryView;
```

`overlay = mode === 'ref' && admitDraft(e, d)` (s2-decisions: the default view never overlays; a ref view overlays iff `baseEqual`).

| Case | listed | opens | badge | withheld |
|---|---|---|---|---|
| no overlay, committed file/exec | yes | committed | — | — |
| no overlay, committed symlink/submodule | yes | none | — | — |
| no overlay, no committed entry | no | none | — | — |
| overlay, `modified`/`conflicted`, file with `fp` | yes | draft | modified / conflicted | — |
| overlay, `added`/`untracked`, file with `fp` | yes | draft | new | — |
| overlay, `deleted` | iff committed | committed | deleted | — |
| overlay, `typechange` | iff committed | committed | typechange | — |
| overlay, file with `fp: null` | iff committed or new | committed if committed, else none | withheld | too-large |
| overlay, `kind: 'unreadable'` | same | same | withheld | unreadable |
| overlay, `kind` symlink/directory/special/hardlink/foreign-owner/other-device | same | same | withheld | not-a-file |

`offersCommitted = opens === 'draft' && committedKind in {file, exec}`. Badge text lives in `docsText.ts` (`ENTRY_BADGE_TEXT`, e.g. `draft · modified`, `draft · new`).

### 4.7 Failure rendering

- `DOCS_FAILURE_SENTENCE: Record<DocsFailure, string>` in `docs/docsText.ts`, exhaustive by type (vitest runs `typecheck`, `vite.config.ts:91`), so a new word is a red suite until it has a sentence. `{field}` placeholders are filled from context. Every §2 word has a sentence (the set in §2 (i), plus `shared-repo`, `fetch-rejected-objects` and the §3.7 and §5 words); examples: `unknown-project` "There is no project by that name under the fleet box's projects folder ({root})."; `too-large` "This file is {size}; Docs shows files of this kind up to {cap}."; `helper-unavailable` "The fleet box has no usable python3, which Docs needs; run ccrc doctor there."; `unsupported` "The fleet box's ccd predates Docs; roll out a newer release."; `not-granted` "The fleet agent has not loaded the Docs grants yet. If a rollout is running this clears when it finishes; otherwise update the fleet box."; `foreign-request` "The server refused a request that did not come from the Docs screen."; `raster-mismatch` "These bytes are not a {declared} image."
- `not-a-file` renders `kindText[kind]` for directory, section-not-a-directory, symlink, submodule, file-in-path, special, hardlink, foreign-owner, other-device.
- `DOCS_PAGE_INVALID_SENTENCE: Record<DocsPageParseFailure, string>` for page-URL refusals.
- **Unknown words** from a newer server are never folded: "The server answered '{word}', which this app version does not know; reload to update."
- **Retry** comes from L0 `DOCS_FAILURE_RETRY[word]`: `auto` retries once after `Retry-After`, `retryAfterMs`, 3 s for a young `ref-locked`, or 5 s for `caps-unknown`, then shows Retry; `manual` shows Retry; `none` shows nothing.
- **Context** renders beside the sentence: `unresolved-ref` shows `tried`, `suggest` as a link, `hint:'tag'` ("a tag has that name; tags are not served") and **Fetch from origin**; `ambiguous-worktree` its candidates; `too-large` sizes; `ccd-fault`/`git-failed` `stderrHead` in `<pre class="docs-fail-detail">` (already redacted twice, s2-decisions); `unknown-project` its `root`.
- `linked-worktree` / `shared-repo` redirect with `navigate(docsPageUrl({...page, project: owner, ref: {kind:'bare', name: branch}}), {replace: true})`; `owner === null` renders the sentence only. When `branch` is `null` (the linked checkout is detached), the redirect goes to the owner's default view (`ref: null`) and the page shows "that checkout is detached; showing <owner>'s default branch".
- **Placement:** a tree failure replaces the listing and keeps the crumbs; a file failure replaces the body and keeps the header and truth line (on a phone's leaf the truth line is in Page details, one tap away: amended 2026-11-10; the phone header, D-7954); a fetch failure appears only in the chip; an image failure is a per-image chip.
- **Non-docs slots:** `auth` "Sign in to read Docs."; `unreachable` as 4.3; `no-docs-route` "This server predates Docs; update the server box."; `unexpected-response` "The server answered {status} ({contentType})."
- **Share and Export sentences** (amended 2026-10-13) are two more maps in `docs/docsText.ts`, each exhaustive by type:
  - `SHARE_SENTENCE: Record<ShareRefusal, string>`, over Share's closed refusal words, and `SHARE_NOTE: Record<ShareNote, string>`, over the sheet's notes (§4.16);
  - `EXPORT_MISSING_SENTENCE`, over the placeholder words (§4.17). It is **closed**: no `{field}` placeholder. So a failure's `detail`, `stderrHead`, `candidates`, `root`, `errno` and paths never reach a saved file.
  - `EXPORT_PLAIN_SENTENCE: Record<ExportPlain, string>` (amended 2026-10-15; W5h), over the classes of code block an export leaves plain (§4.17). It is closed in the same way: it names a class, never a block or its content.

  M4.F1's 20-character rule still covers `DOCS_FAILURES` and `DocsPageParseFailure` only. The new maps are pinned by M4.SH6 (`SHARE_SENTENCE`, `SHARE_NOTE`) and M4.EX5 (`EXPORT_MISSING_SENTENCE`).
  `EXPORT_PLAIN_SENTENCE` is pinned by M4.EX18, and ships with Export, after W5h-a (amended 2026-10-15; W5h).

### 4.8 Doors and links into Docs

**The Docs door.** `<button type="button" className="docs-door" aria-label="Docs: specs, plans and design notes" onClick={() => navigate('/docs')}>` with a glyph span and the text `Docs`, placed in `.fleet-head-right` immediately before `.accounts-door` (`FleetScreen.tsx:566-573`). It copies the `.settings-door` box exactly (`min-height: var(--tap-min)`, `background: none`, `color: var(--ink-secondary)`, the mono `--text-2xs` font, the `:active` scale) and renders unconditionally. The group already wraps (`fleet.css:3029`); the visual result at 390 px is UNMEASURED (no real-browser layout runner).

**Session links.** `sessionDocsHref(s: FleetSession): {href, label, branch: string | null} | null` in `docs/docsLinks.ts` (null only when `s.project` fails the project grammar: no row rendered):
- `s.branch !== null` and it passes the bare grammar: `href = docsPageUrl({kind:'project', project: s.project, ref: {kind:'bare', name: s.branch}})`, written verbatim (`?ref=feat/renamed`), label `Docs on <branch>`. The branch is the one the worktree holds now (`shared/api.ts:70`), not `ws/<slug>`: workspaces are usually renamed (s2-decisions);
- otherwise the default view, label `Docs, default branch`; the string `null` never reaches a URL.
- Two surfaces call it and there is no second builder: `SessionActionsSheet` (a `btn-ghost` row after Restart, `onClose()` then `navigate`) and `SessionHeader`'s menu (`menu-item` "Docs" with `menu-hint` = branch or `default`, through `menuAct`). Use `session.project`, not the card the session renders on (`boardHome`).

**GitHub links** come from the tree answer's `github` through `githubBlobUrl` (3.11). No fetch of `/api/projects` is needed. Share's and Export's links (amended 2026-10-13) come from the same field through `githubPermalink` (3.11). Neither ever carries the ccrc origin, a `/docs` or `/api` URL, a worktree path, a session id or a box name (M4.SH1, M4.EX5).

### 4.9 Markdown extraction (chat behaviour unchanged until W5h; amended 2026-10-15; W5h)

**Order:** commit 1 is the golden test (M4.M1) against today's `MessageBubble`; commit 2 is the extraction; commit 3 is chat hardening per U3.

- `lib/remarkAlerts.ts`: iterative, with an explicit stack pushing children in reverse, giving the same pre-order as the recursive `walk` (`MessageBubble.tsx:83-105`); `tag()` byte-identical. Measured: the recursive walk throws at depth 10 000, the iterative one survives 50 000; but the walk is never the first failure (the parser throws near 10 000 and `mdast-util-to-hast` near 5 000), so the guarantees rest on 4.10.
- `lib/markdown.tsx` takes, unchanged unless noted: `IMG_EXT`, `isImageUrl`, `absolute`, `openExternal` (`:32-51`); the hljs registration and aliases as a module side effect (`:53-59`); `LANG_LABEL`, `nodeText`, `keystrokeParts`; `CodeBlock` (gains a `highlight?: boolean` prop); `TableWrap`; `SHARED_COMPONENTS = {code, pre, table}`; `CHAT_COMPONENTS = {...SHARED_COMPONENTS, a, img}` = today's `mdComponents`; `import '../session/chat.css'`.
  - From W5h (amended 2026-10-15; W5h), three of these leave or change: the hljs registration and aliases move to `lib/highlightGrammars.ts`, inside the highlight worker's closure, so `lib/markdown.tsx` has no module side effect on highlight.js; `LANG_LABEL` moves to `lib/highlightNames.ts`; and `CodeBlock`'s `highlight?: boolean` prop is retired, because the highlight store decides (§4.10).
- `MessageBubble.tsx` keeps `linkify`, `timeOf`, `MessageEvent` and `FoldedCard` (imported by `ChatList.tsx:18`). Its two `<Markdown remarkPlugins={[remarkGfm, remarkAlerts]} components={mdComponents}>` sites become `<ChatMarkdown text={...} />`, preserving the plugin order.

**`lib/markdownLimits.ts`** (declared once; tests import them):

| Constant | Value | Basis |
|---|---|---|
| `MD_MAX_CONTAINER_DEPTH` | 32 | approved; real max 2 across 899 docs and 7 879 chat blocks |
| `MD_MAX_DELIMITER_RUN` | 64 | real max 3; a hostile 4 096-run costs 1.1 s at 8 KiB |
| `MD_MAX_TREE_DEPTH` | 64 | exact post-parse hast depth; real max 9 |
| `DOCS_MAX_RENDER_ELEMENTS` | 20 000 | element nodes in a parsed tree, both profiles. Real docs sit far below it; 510 KiB of thematic breaks parses inside its budget yet yields 104 448 `<hr>` elements that the main thread would build synchronously (measured) |
| `MD_HIGHLIGHT_BLOCK_MAX_CHARS` | 65 536 | approved; hljs is linear on ordinary code, about 43 ms at 64 KiB. It is not linear on one long identifier run (W4's r10), which W5 bounds (§4.10; amended 2026-10-13). From W5h it bounds the input one block sends across to the highlight worker. The main thread never posts a longer block, and it checks the length itself rather than trusting the worker. Posting is a structured clone, which is linear (1.5 MiB in 5.7 ms). Inside the worker, `HIGHLIGHT_BLOCK_DEADLINE_MS` bounds the time, whatever the shape (amended 2026-10-15; W5h) |
| `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` | 524 288 | the code characters one Docs page sends to the highlight worker, summed in document order, every drawn copy counted, though identical blocks share one job (amended 2026-11-03; W5h-a, D-7762). A block past it is never posted and stays plain. It bounds the input a page clones across the worker boundary and, with the page ceilings below, the worker work one page can ask for. From W5h no highlight.js runs on the main thread, so it no longer bounds main-thread time. It replaces "caps main-thread hljs per page at about 0.25 s", which did not hold: W5 part 1 measured a page of eight 64 KiB `yaml` or `json` blocks at about 1.7 to 2.5 s across its runs on a loaded box (the residual note on `DOCS_HIGHLIGHT_MARKDOWN_PAGE_MAX_CHARS` in `lib/markdownLimits.ts`) (amended 2026-10-15; W5h) |
| `HIGHLIGHT_BLOCK_DEADLINE_MS` | W5h-a: provisional; W5h-b: measured on a phone (§7.8 R19) | the worker time one block may take, from post to answer. The timer starts only after the worker's ready handshake. An overrun terminates the highlight worker and leaves only that block plain; the next job respawns the worker. The value must let the largest real block, cold-compiled in its grammar, finish inside it, and must not exceed the longest per-block wait the operator accepts, stated before R19 runs (§7.8). Operator ruling 3 waits on that measurement. Starting point to measure, not a value: 750 ms warm (amended 2026-10-15; W5h) |
| `HIGHLIGHT_BOOT_BUDGET_MS` | W5h-a: provisional; W5h-b: measured on a phone (§7.8 R19) | the time from spawning the highlight worker to its ready handshake. No job is posted before ready, so a boot, including the respawn after an overrun, never counts against a block's deadline. Past it, the waiting jobs answer `worker-failed` and their blocks stay plain. Measured in node on a server CPU: 34 ms to load and register the grammars. Its value: the slowest boot R19 measures, from `new Worker` to `{ready}`, cold or after a respawn, with the headroom W5h-b's plan states. Starting point: W5h-a's plan picks it (amended 2026-10-15; W5h) |
| `HIGHLIGHT_PAGE_WORKER_MS` | W5h-a: provisional; W5h-b: measured on a phone (§7.8 R19) | the summed post-to-answer worker time of one highlight store: a Docs page, a text leaf or a chat message. Once it is reached, every block not yet answered is skipped and stays plain. It stops a hostile page from burning the worker block by block, and it bounds how long Export waits for highlighting (§4.17). Its value: the largest real page's summed worker time on the phone, with the headroom W5h-b's plan states. Starting point to measure, not a value: 3 s (amended 2026-10-15; W5h) |
| `HIGHLIGHT_PAGE_MAX_TIMEOUTS` | W5h-a: provisional; W5h-b: measured on a phone (§7.8 R19) | the block timeouts one highlight store may take. Each costs a worker respawn. Once it is reached, every block not yet answered is skipped and stays plain. Its value: the smallest count no real page reaches. Starting point to measure, not a value: 2 (amended 2026-10-15; W5h) |
| `MD_HIGHLIGHT_MAX_HTML_CHARS` | W5h-a: provisional; W5h-b: measured on a phone (§7.8 R19) | an absolute count, the same for every block: the longest HTML one block's answer may carry, whatever the block's own length. The worker refuses a longer one before posting, and the main thread checks the length again on receipt, before the sink, so the bound never trusts the worker. Such a block stays plain, apart from the line-by-line retry (§4.10). Ordinary output measured 2.90 HTML characters per input character (9 905 `ts` characters gave 28 736). Its value: the highest HTML ratio R19 measures on real blocks, times `MD_HIGHLIGHT_BLOCK_MAX_CHARS`, with headroom. It applies to every block, chat's included. Starting point to measure, not a value: 4 × `MD_HIGHLIGHT_BLOCK_MAX_CHARS`, 262 144 characters (amended 2026-10-15; W5h) |
| `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` | W5h-a: provisional; W5h-b: measured on a phone (§7.8 R19) | the HTML one Docs page may insert from highlighting, summed over the answers it received. Docs only: a chat message has no page budget, and W5h adds none (§4.12). Once it is reached, the remaining blocks are skipped and stay plain. It bounds the main thread's linear work per page: parsing the strings, then style and layout of the spans. Its value: the most HTML that R19 shows the main thread checking, inserting and laying out within the time W5h-b's plan states for one page, and never less than the largest real page's HTML. Starting point: W5h-a's plan picks it, and it must admit M4.H2's eight 60 000-character blocks, about 1.4 M characters at the measured 2.90 HTML characters per input character, or the eighth block is skipped (amended 2026-10-15; W5h) |
| `HIGHLIGHT_STREAM_DEBOUNCE_MS` | W5h-a: provisional; W5h-b: measured on a phone (§7.8 R19) | chat only: a block whose text changed less than this long ago is not requested yet. A streaming block asks the worker when it pauses, not on every settle, and a block whose fence has closed is highlighted once (§4.12). Its value: from R19's streamed message (§7.8, item 8). Starting point: W5h-a's plan picks it (amended 2026-10-15; W5h) |
| `DOCS_PARSE_BUDGET_MS` | `min(10 000, 2 000 + 1 000 x floor(bytes / 65 536))` | approved 2 s for every input under 64 KiB, which is where every measured hostile shape lives; larger real docs (0.6-0.9 s on a server CPU at 200-500 KB) get room on a phone. Off the main thread, a longer budget never freezes the UI |
| `DOCS_PARSE_BUDGET_LARGE_MS` | 30 000 | Format anyway |
| `DOCS_RENDER_GATE_BYTES` | 524 288 | approved; 6 of 899 real docs exceed it |
| `CHAT_SYNC_MAX_BYTES`, `CHAT_PARSE_BUDGET_MS` | 4 096, 2 000 | U3; chat p99 is 4 181 B |

`DOCS_MAX_IMAGES_PER_PAGE` (30) and `DOCS_STALE_MS` are imported from `shared/docs.ts`, never restated; `DOCS_PWA_FETCH_CONCURRENCY` (2) lives in `docs/fetchQueue.ts`.

**What the highlight limits bound** (amended 2026-10-15; W5h). From W5h no path runs highlight.js on the main thread (§4.10). Where no `Worker` exists, code renders plain.

| Side | Bound |
|---|---|
| Input the main thread posts | at most `MD_HIGHLIGHT_BLOCK_MAX_CHARS` per block and `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` per Docs page |
| HTML the main thread inserts | at most `MD_HIGHLIGHT_MAX_HTML_CHARS` per block and `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` per Docs page |
| Worker time | `HIGHLIGHT_BLOCK_DEADLINE_MS` per block; `HIGHLIGHT_PAGE_WORKER_MS` and `HIGHLIGHT_PAGE_MAX_TIMEOUTS` per store |
| Worker boot | `HIGHLIGHT_BOOT_BUDGET_MS`, outside every block's deadline |

- **Why no crafted shape defeats them.** Each main-thread check is a length comparison on a string the main thread holds. None depends on what highlight.js does with a shape.
- **What remains.** Worker time, bounded as above, plus linear insertion of at most `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` on the main thread. Upgrade re-renders are at most one per `pre`, so `DOCS_MAX_RENDER_ELEMENTS` bounds their count. The residual note in `lib/markdownLimits.ts` is rewritten to say this.
- **Values.** Each W5h constant is declared once in `lib/markdownLimits.ts`, with its measured basis beside it and a red-first mutation row (§7.10, M4.H22). Its value is measured on the operator's phone, through a measurement page behind the session gate that the operator opens once (§7.8). This spec names the constants, and the figures it gives are starting points to measure, not values. W5h-a ships them as provisional values, marked so in the source; W5h-b sets the measured ones (§7.7).
- **Two more.** The worker-side cache's size and the line retry's 256 units (§4.10) are declared once in the same file, under names W5h's plan chooses.

**W5 part 1's highlight bounds under W5h** (amended 2026-10-15; W5h, operator ruling 3). W5 part 1 ships with its bounds, and W5h-a lands the worker path with them still in force. All of part 1's main-thread highlight bounds then retire in W5h-b's own PR, and only after two things hold: the worker path is green, and a phone measurement (§7.8) shows the real corpus of code blocks finishing inside `HIGHLIGHT_BLOCK_DEADLINE_MS`. That PR re-points their mutation rows: each retired row is marked retired and names the guard that replaces it, M4.H7 for a per-block bound, M4.H12 for a page budget, and M4.H23 for the retirement itself. So a regression in the new path never leaves a page unguarded.

| Bound | After W5h-b |
|---|---|
| W5 part 1's per-grammar block caps, for `typescript` and `javascript` and for `rust` | retired |
| W5 part 1's scan page budget and markdown page budget | retired |
| W5 part 1's xml subLanguage strip (`xml` registered without its `<script>` and `<style>` sub-languages) | stays |
| `MD_HIGHLIGHT_BLOCK_MAX_CHARS` and `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` | stay, re-argued above as bounds on input crossing to the worker |
| W5 part 1's word, line and whitespace bounds | retired |
| W5's bounds for r11 and 2-2 (§4.10) | unchanged; they bound rendering, not highlighting |

### 4.10 The docs Markdown pipeline

**Pre-scan** (`prescanMarkdown(src): {ok:true} | {ok:false; why:'container-depth' | 'delimiter-run'; line; value}`): one iterative pass over lines, skipping fenced blocks (a fence of 3+ backticks or tildes at up to 3 spaces, closed by the same character at least as long). Container depth per line: repeatedly skip up to 3 spaces, then consume `>` (plus one optional space) or a list marker (`-`, `+`, `*`, or 1-9 digits then `.` or `)`, followed by space or tab); over 32 refuses. The longest run of `*` or of `_` over 64 refuses. Measured: 17 ms for 4 MiB; 0 false positives on 899 real docs and 7 879 real chat blocks; catches the measured crash shapes. It bounds depth, not time: measured super-linear shapes with no deep nesting (`*a _` repeated, nested emphasis, wide or long GFM tables, lazy blockquote continuation, repeated `[a](`) cost 1-26 s at 16-80 KiB. **The worker is the only time bound** (challenge accepted).

**Parse** (`parseMarkdown(src, profile)`, pure; runs in the worker and in tests):

```ts
export type ParseOutcome =
  | { kind: 'tree'; tree: HastRoot; depth: number }
  | { kind: 'refused'; why: 'container-depth' | 'delimiter-run'; line: number; value: number }
  | { kind: 'too-deep'; depth: number }
  | { kind: 'too-wide'; elements: number }            // over DOCS_MAX_RENDER_ELEMENTS
  | { kind: 'threw'; error: string }                 // error.name only
  | { kind: 'timeout'; budgetMs: number }            // runner only
  | { kind: 'worker-unavailable' }                   // runner only
  | { kind: 'worker-failed'; error: string };        // runner only
```

1. Pre-scan; refused ends here.
2. `unified().use(remarkParse).use([remarkGfm, remarkAlerts]).use(remarkRehype, {allowDangerousHtml: true})`, then `runSync(parse(file), file)`: react-markdown's own processor (`react-markdown/lib/index.js:123`, `:262`). This is the same pipeline, called stage by stage so the parse can run in a worker (challenge accepted; M4.P10 pins identical output).
3. Replace each `raw` node with a `text` node, iteratively (react-markdown's `post()` default, `:360-365`). **Raw HTML renders as literal text, never as markup;** `skipHtml` is not used, because 90 raw nodes in 48 real docs are mostly angle-bracket placeholders that `skipHtml` would silently delete.
4. Drop `position`, and compute depth and element count in one iterative walk. Over `MD_MAX_TREE_DEPTH` gives `too-deep`, protecting the recursive `toJsxRuntime` on the main thread. Over `DOCS_MAX_RENDER_ELEMENTS` gives `too-wide`, so a tree that parsed within its budget can never make the main thread build an unbounded DOM. The byte gate stays as the first check; the element cap is the one that bounds render cost, together with the component bounds below, because it counts a code span as one element (W4's 2-2; amended 2026-10-13).
5. Any exception gives `threw`.

**Worker and runner.** Protocol `{id, src, profile}` to the worker, `{id, outcome}` back; the worker wraps both the parse and the `postMessage` (a `DataCloneError` becomes `threw`). `createMarkdownRunner({spawn, setTimer, clearTimer})` gives `{parse(src, {profile, budgetMs, signal}), prewarm(), dispose()}`:
- `defaultSpawn = () => new Worker(new URL('./markdownWorker.ts', import.meta.url), {type: 'module'})`; no `Worker`, or a throw from `spawn`, is a sticky `worker-unavailable`;
- one worker, one job posted at a time, FIFO behind it; the budget timer starts at post; `prewarm()` on DocsScreen mount;
- the timer fires: `terminate()`, resolve `timeout`, respawn lazily; an `error`/`messageerror` event: `worker-failed`, drop, respawn on the next job; an abort while queued removes the job, while running terminates and respawns; a result whose `id` is not the running job's is ignored;
- two module singletons, `docsRunner` and `chatRunner`, so a 30 s docs job never delays chat.
- `vite.config.ts` adds `worker: {format: 'es'}`; that the build emits the chunk and the precache lists it is a plan verification step (`npm run build`, then grep `dist-pwa/sw.js` for the worker asset).
- **The highlighter** (amended 2026-10-15; W5h): this list describes the parse runner. Its code becomes one instance of the generic `createWorkerRunner<Job, Outcome>`, and every behaviour above is unchanged for it, pinned by the existing `markdown-runner.test.ts` rows. The highlight worker, its runner options (`'detach'` abort and the ready handshake), the third and fourth singletons `docsHighlighter` and `chatHighlighter`, and the second worker chunk are under Highlighting, below.

**`DocMarkdown`**, in order:
1. **Gate:** size over `DOCS_RENDER_GATE_BYTES` shows "This document is {MiB}. Formatting it may take a while." with **Format anyway** (30 s budget) and **Show as text**; the parser is not called until a choice.
2. **Parse** through `useParsedMarkdown(text, parser, {profile:'docs', budgetMs})`; header renders at once, body shows "Formatting…".
3. `worker-unavailable` with size at most `CHAT_SYNC_MAX_BYTES`: parse on the main thread; above: plain text with its own note.
4. `tree`: `detachUrls(tree)` once, then `renderHast(tree, {components: DOC_COMPONENTS})` in `<article className="doc-body msg-assist">` inside a `RenderBoundary` keyed by the pin. Anything else: `<DocPlain text reason={outcome} />`, a note line then `<pre className="doc-plain">`.
5. Notes: refused "Line {line} nests {value} levels deep (limit 32); shown as plain text." or the delimiter-run equivalent; `too-deep`; `too-wide` "This document would draw {elements} elements (limit 20 000); shown as plain text."; `threw` "could not be formatted ({error})"; `timeout` "Formatting took longer than {s} s" with **Format anyway** (only after the normal budget); `worker-unavailable`; `worker-failed` with **Retry**.
6. A `.md` that arrived as base64 is decoded with a non-fatal `TextDecoder('utf-8')` and shown as plain text: "Not valid UTF-8."

**`DOC_COMPONENTS`** is `{...SHARED_COMPONENTS, a: DocLink, img: DocImage}` (§4.11).

**The settled outcome** (amended 2026-10-13). `DocMarkdown` publishes three things through a context that the leaf's actions read: the outcome it rendered, the pin and text that outcome answers, and the `DetachedUrls` map `detachUrls` built for it.
- `useParsedMarkdown` returns `{outcome, lastGood, pending}`. While `pending` is true, the tree on screen may answer an earlier text (W4's carried window: a reply can show under the next text between a commit and its effect, and after texts A, B, A a newer text shows B's tree while it parses).
- Export therefore reads the outcome only when `pending` is false and the outcome answers the opened pin's text (§4.17, M4.EX15). The 2026-10-07 design took the tree from `useDocsVisit`, but the parse lives in this hook, so this is where Export reads it.
- Export reuses the tree and the map as they are. It never runs `detachUrls` again, because a second run finds no URLs.
- From W5h (amended 2026-10-15; W5h), the page's highlight store, created in `DocTree` inside the doc-body RenderBoundary (amended 2026-11-03; W5h-a, D-7763), is published with its `settled()` through `HighlighterContext` (Tests, below), a context W5h-a builds and owns, not through this one. A text leaf has no `DocMarkdown`, so `TextBody` publishes its one-block store into the same slot (§4.4). This context stays Export's: Export's run builds it, and composes the two, reading the settled outcome here and the store from `HighlighterContext`. Export reads that store by peek only, and is offered only once it has settled (§4.17).

`renderHast(tree, {components, urlTransform?})` is react-markdown's `post()` minus the raw step; when `urlTransform` is given (chat passes react-markdown's `defaultUrlTransform`) it is applied to each `html-url-attributes` key as `post()` does; then `toJsxRuntime(tree, {Fragment, jsx, jsxs, components, ignoreInvalidStyle: true, passKeys: true, passNode: true})`.

**Highlighting** (amended 2026-10-15; W5h). highlight.js runs only in a dedicated highlight worker, one block per job, each job under its own deadline. No module on the main thread imports it, so it is absent from the main bundle. Every code block renders plain first, in its final layout, and gains its colours when the worker's answer arrives. Where no `Worker` exists, code stays plain: there is no main-thread fallback. Whole-block colouring stays the policy, so today's colours and chat's goldens are unchanged; a line-by-line retry is only a second chance for a block that failed. Measured: 4 of 21 651 real code blocks exceed 64 KiB.

What it costs, said plainly:
- every code block, chat's 4 KiB path included, shows one frame of uncoloured code; the text and layout do not move, but a text selection inside a block is lost when its colours arrive;
- a deadline tuned on a phone makes the result depend on the device: the same block can be coloured on a desktop and plain on a slow phone;
- every overrun costs a worker respawn;
- no `Worker`, no colour;
- Export waits for highlighting to settle (§4.17).

**Files** (amended 2026-10-15; W5h):

| File | Holds | Imports |
|---|---|---|
| `lib/highlightGrammars.ts` | a private `hljs.newInstance()`; the 15 grammar registrations and their aliases; the xml subLanguage strip, moved unchanged from `lib/markdown.tsx` | of packages, only `highlight.js/lib/core` and the 15 `highlight.js/lib/languages/*` specifiers |
| `lib/highlightNames.ts` | pure data: the registered names and aliases, and `LANG_LABEL` (moved from `lib/markdown.tsx`); until W5h-b (Bounds, below), also the data W5 part 1's bounds need: the bounded grammars mapped to their caps, which stay declared once in `lib/markdownLimits.ts` and are imported, never restated, and the markdown alias set | `markdownLimits.ts` only, until W5h-b; nothing after |
| `lib/markdownHighlightWorker.ts` | the worker entry: it assigns `self.onmessage`, makes one highlight call per job, applies the HTML cap, keeps the worker-side cache, and runs the line retry | `highlightGrammars.ts`, `markdownLimits.ts` |
| `lib/highlightStore.ts` | the content-keyed store: `peek`, `request`, `subscribe`, `settled`, and the page ceilings | no highlight.js, no `postMessage` |
| `lib/markdownRunner.ts` | the generic `createWorkerRunner<Job, Outcome>`; the parse runner and the two highlighters are its instances | as today |

- **One registry.** A test imports `highlightGrammars.ts` and holds its `listLanguages()` and aliases equal to `highlightNames.ts`, in both directions. `CodeBlock`, the store and `DocsLeaf`'s registered-extension check read `highlightNames.ts`; nothing on the main thread calls `getLanguage`.
- **The private instance.** The worker registers on its own `hljs.newInstance()`, and no module calls `addPlugin`, `configure` or `debugMode` on it. So the escaping the single sink relies on stays highlight.js's default. A source test pins this.

**The job and its outcome** (amended 2026-10-15; W5h). One job is one block.

```ts
// lib/markdownRunner.ts to lib/markdownHighlightWorker.ts, and back
type HighlightJob = { id: number; lang: string; code: string; mode?: 'line' };  // absent: the whole block
type HighlightReply = { ready: true } | { id: number; result: HighlightResult };

export type HighlightResult =
  | { kind: 'html'; html: string; mode: 'block' | 'line' }
  | { kind: 'unregistered' }
  | { kind: 'too-large'; htmlChars: number }   // over MD_HIGHLIGHT_MAX_HTML_CHARS; refused before posting
  | { kind: 'line-too-long'; chars: number }   // mode 'line' only: one line over 256 units
  | { kind: 'threw'; error: string };          // error.name only

export type HighlightOutcome =
  | HighlightResult
  | { kind: 'timeout'; budgetMs: number }      // runner only: HIGHLIGHT_BLOCK_DEADLINE_MS passed
  | { kind: 'worker-unavailable' }             // runner only
  | { kind: 'worker-failed'; error: string };  // runner only; a boot past HIGHLIGHT_BOOT_BUDGET_MS included
```

- **`HighlightOutcome` is its own union.** `ParseOutcome` is unchanged, at eight arms, so `docsPlainNote` and every parse note are untouched.
- **The call.** `instance.highlight(code, {language: lang, ignoreIllegals: true}).value`, the call `CodeBlock` makes today. The worker wraps the call and the `postMessage`, as the parse worker does; a throw becomes `threw`.
- **The HTML cap.** An answer longer than `MD_HIGHLIGHT_MAX_HTML_CHARS` is refused as `too-large` in the worker, before posting.
- **The worker-side cache.** A small LRU keyed on mode, language and code, so a chat stream re-highlights only the block that grows, even across stores. Its bound is declared once in `lib/markdownLimits.ts`, its value set in W5h's plan. It dies with the worker.

**The highlight runner** (amended 2026-10-15; W5h):
- **Generic.** `createWorkerRunner<Job, Outcome>` keeps what "Worker and runner" above lists: one worker, a FIFO, a timer started at post, terminate on expiry, sticky `worker-unavailable`, id matching. The caller supplies `onTimeout` and `onFailed`, which build its outcome, and two options.
- **`abortRunning: 'terminate' | 'detach'`.** The parse runner keeps `'terminate'`. The highlighter uses `'detach'`: an aborted running job's answer is dropped, the worker is kept, and the job's timer still runs. A dropped job holds the FIFO for at most one block deadline, and a block that changes on every streaming settle never costs a respawn. A detached job's outcome, `timeout` included, reaches no store, so it counts against no store's ceilings.
- **The ready handshake.** The highlight worker posts `{ready: true}` once its module has evaluated, and the runner posts no job before it. `HIGHLIGHT_BOOT_BUDGET_MS` starts at spawn; past it, the worker is terminated and every queued job answers `worker-failed`. The next job respawns once. A second boot failure in a row makes the runner sticky: every later job answers `worker-failed` at once, with no spawn, until the app reloads. A boot never counts against a block's deadline. Measured on a server CPU in Node: 34 ms to load and register, then 42.8 ms for the first `ts` call against 10-18 ms warm, because grammars compile lazily.
- **The deadline.** `HIGHLIGHT_BLOCK_DEADLINE_MS` starts when the job is posted, after the handshake. On expiry the worker is terminated, the job answers `timeout`, and the next job respawns a worker lazily, paying its boot under the boot budget. Only that block stays plain: the tree, its links and every other block keep their formatting. A parse timeout, by contrast, still shows the whole page as `DocPlain`.
- **The third and fourth singletons,** `docsHighlighter` and `chatHighlighter`, one worker each. A docs page's highlight queue never delays chat, and a highlight overrun or abort never terminates a parse worker or delays the next page's parse. Each spawns through one literal `new Worker(new URL('./markdownHighlightWorker.ts', import.meta.url), {type: 'module'})`, pinned like the parse worker's. That literal is written once, in an exported `spawnHighlightWorker()` in `lib/markdownRunner.ts`; both singletons and R19's measurement page (§7.8) spawn through it, and no second literal exists (amended 2026-10-15; W5h). `DocsScreen` prewarms `docsHighlighter` beside `docsRunner`; chat prewarms `chatHighlighter` on its first mount.
- **The second chunk.** The build emits the highlight worker as a second worker chunk. That it emits it and that `dist-pwa/sw.js` precaches it is a plan verification step, as for the parse worker. `markdown-worker-built.test.ts` gains a case that loads the built highlight chunk with no DOM and gets spans back.

**The store** (amended 2026-10-15; W5h). `lib/highlightStore.ts` holds one store per page, text leaf or chat message:
- a Docs page: created, seeded and published in `DocTree`, inside the doc-body RenderBoundary, through `HighlighterContext`, so that Export, when it lands, reads the same store (§4.17) (amended 2026-10-15; W5h). Amended 2026-11-03 (W5h-a, D-7763): it was created in `DocParse` and handed to `DocTree`; a body that falls back to plain text now publishes no store, and Export treats that `publish(null)` as a body with no highlighting to wait for;
- a text leaf: `TextBody` holds a one-block store on `docsHighlighter` (§4.4);
- a chat message: each `ChatMarkdown` holds one on `chatHighlighter`, for its sync and its async path alike (§4.12).

| Operation | What it does |
|---|---|
| `seed(blocks)` | a Docs page or a text leaf, once, when the store is created: the blocks the store answers for, in document order (Seeding, below) |
| `peek(key)` | synchronous; answers the key's entry and never requests. It returns the same entry object until that entry changes, and one shared frozen `unrequested` entry for a key it has not seen, as `useSyncExternalStore` requires |
| `request(key)` | adds one reference to the key and asks the highlighter, once per key; returns a release function |
| `copySkip(at)` | a Docs page: synchronous, never requests; the page ceiling that left the copy drawn from the `pre` element `at` plain, or `null`. A skipped copy's key can still read `html`, so Export reads `copySkip` for each drawn copy, never `peek` alone (amended 2026-11-03; W5h-a, D-7762) |
| `subscribe(key)` | per key, for `useSyncExternalStore`, returning the same function for the same key on every call, so React does not resubscribe on each render; with no key, store-wide, for Export's wait |
| `settled()` | a Docs page or a text leaf: true when every seeded key is `html`, `plain` or `skipped`. A chat message: true when no key a mounted block references is `unrequested` or `pending` |

- **Keys.** `${lang}\0${raw}`, so identical blocks share one entry and one job. One function in `lib/highlightStore.ts`, `blockKey(lang, raw)`, answers either a key or the reason the block can never be requested: over `MD_HIGHLIGHT_BLOCK_MAX_CHARS`, no registered grammar, or, until W5h-b, one of W5 part 1's per-block bounds. `CodeBlock` and the seeding walk both call it, so they never disagree.
- **Seeding.** `DocParse` walks the settled tree's code blocks once, iteratively, in document order, and seeds the store with every block `blockKey` gives a key; `TextBody` seeds its one block. A block that can never be requested is not seeded. The Docs input ceiling, and until W5h-b part 1's scan and markdown page budgets, are applied at seed time, in document order, each occurrence counted, repeats included: a key whose first occurrence is past one is entered `skipped` at once, and a later copy of a seeded key that is past one stays plain as that copy, which `copySkip` answers (amended 2026-11-03; W5h-a, D-7762). So `settled()` is false from the first commit while any seeded block is unanswered, before any effect has run, and which blocks a ceiling skips never depends on the order effects run in.
- **Entries.** `unrequested`, `pending`, `html` (block or line), `plain` (with the first failure that left it plain, and the retry's outcome when a retry ran) or `skipped` (with the ceiling that refused it: one of the four page ceilings below or, until W5h-b, part 1's scan or markdown page budget). `unrequested` and `pending` are two words with two meanings, never folded.
- **References.** Each mounted `CodeBlock` holds one reference on the key it shows. Releasing the last reference detaches the key's job (`'detach'`: the worker lives on); releasing one of two leaves the job running for the other. So two identical blocks share one job, and one of them unmounting never costs the other its colours.
- **Unmount** of the store's owner releases everything outstanding (`'detach'`: the worker lives on).
- **Chat.** The store stays keyed by content. The streaming debounce belongs to each mounted `CodeBlock`, not to a key, because a growing block gets a new key on every settle. When a block's raw text changes, it releases its previous key and requests the new one only after the text has held still for `HIGHLIGHT_STREAM_DEBOUNCE_MS`; a block on its first render requests at once (§4.12). So a block whose fence has closed is highlighted once. After each commit, `ChatMarkdown` evicts every key that no mounted block references, so the store holds the message's current blocks only.

**Page ceilings** (amended 2026-10-15; W5h). A Docs page's store counts four things, and a chat message's store two (the timeouts and the worker time). Past any ceiling, every request not yet answered, and every later one, answers `skipped`, and the store's running job is detached. So a hostile page cannot churn the worker without limit, `settled()` always arrives, and the ceilings bound Export's wait.

| Ceiling | Constant | Counted |
|---|---|---|
| Input | `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` (kept) | characters of every seeded block, at seed time, in document order, each occurrence counted (amended 2026-11-03; W5h-a, D-7762); Docs only, as today |
| Output | `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` | characters of HTML inserted, each drawn copy of a key's HTML counted (amended 2026-11-03; W5h-a, D-7762); Docs only |
| Timeouts | `HIGHLIGHT_PAGE_MAX_TIMEOUTS` | `timeout` outcomes of the store's own jobs, the retry's included; a detached job's is not counted |
| Worker time | `HIGHLIGHT_PAGE_WORKER_MS` | summed post-to-answer time of the store's jobs, measured live, so the running job counts while it runs and the ceiling can fire mid-job; a detached job stops counting when it is detached |

A chat message's store applies the timeout and worker-time ceilings, per message, and every block in it keeps the per-block HTML cap, `MD_HIGHLIGHT_MAX_HTML_CHARS`. The input and output page caps apply to Docs only: chat has no page budget today, and W5h adds none. Until W5h-b, a Docs page's store also applies W5 part 1's scan and markdown page budgets, at seed time (Seeding, above), from `highlightNames.ts`'s data; a key past one is `skipped`, naming that budget. `detachUrls` keeps none of them.

**Export's longest wait.** A Docs page's store, or a text leaf's, settles within `HIGHLIGHT_PAGE_WORKER_MS + HIGHLIGHT_BLOCK_DEADLINE_MS + (HIGHLIGHT_PAGE_MAX_TIMEOUTS + 1) × HIGHLIGHT_BOOT_BUDGET_MS` of its first request: its own worker time, one detached predecessor holding the FIFO for at most one block deadline, and one boot for the first job and after each timeout. A boot that fails twice makes the runner sticky (above), so it adds no more. R19 checks the measured wait against this sum (§7.8, item 7).

**`CodeBlock`** (amended 2026-10-15; W5h):
- It still computes the language, the label, the raw text and the `MD_HIGHLIGHT_BLOCK_MAX_CHARS` cap. It makes no highlight.js call.
- It reads its entry with `useSyncExternalStore(store.subscribe(key), () => store.peek(key), () => store.peek(key))`. The server snapshot is also `peek`, so `renderToStaticMarkup` reads the store and never requests. `subscribe(key)` returns one function per key and `peek` a stable entry (the store's table, above), so the hook neither resubscribes on every render nor loops.
- An effect calls `request(key)` when `blockKey` gives a key, that is when the language is registered and the block is within the cap, and releases it on cleanup or when the key changes. Re-renders and Copy clicks read the store, so a block is highlighted once, not on every render.
- Until W5h-b, it applies W5 part 1's word, line and whitespace bounds and its per-grammar block caps before requesting, with their labels, from `highlightNames.ts`'s data, through `blockKey`. A block they refuse is never seeded or posted, and Export's provenance counts it under a class of its own, `part1-bounds` (§4.17).
- **The plain first frame.** Until its entry is `html`, the block shows its code as plain text under the bare language label. This holds on every code block, chat included.
- `PreHighlightContext` carries the store instead of a boolean budget, and `SharedPre` passes it on. Its default, `null`, has one meaning: no store, so the block renders plain. Every production mount provides one.
- `detachUrls` no longer decides highlighting. It drops its `highlight` field and its three sums (§4.11); the page input sum moves into the store. `CodeBlock`'s `highlight` prop goes with it: the store decides.

| Entry | Shows | Label |
|---|---|---|
| `unrequested` or `pending` | plain | `{label}` |
| `html`, whole block | coloured | `{label}` |
| `html`, line retry | coloured line by line | `{label} · highlighted line by line` |
| `plain` after `timeout` | plain | `{label} · not highlighted (took over {s} s)` |
| `plain` after `too-large` (the HTML cap, in the worker or in the main-thread check) | plain | `{label} · not highlighted (output too large)` |
| `skipped` by a page ceiling | plain | `{label} · not highlighted (page highlighting limit)` |
| over `MD_HIGHLIGHT_BLOCK_MAX_CHARS`, never requested | plain | `{label} · not highlighted ({KiB} KiB)`, unchanged |
| until W5h-b, refused by one of part 1's per-block bounds or skipped by its scan or markdown page budget | plain | part 1's labels, unchanged |
| `plain` after `unregistered`, `threw`, `worker-failed`, `worker-unavailable` or an answer the check refused as malformed | plain | `{label}` |

**The line retry** (amended 2026-10-15; W5h). A block whose first answer is `timeout` or `too-large` (the worker's, or the main thread's length re-check on receipt, below) is requested once more, with `mode: 'line'`, while its store's ceilings admit it. Units are UTF-16 code units, `String.length`, the way C24 counts characters. The worker then applies the shared rendering library's line rule (its C24): a block of at most 256 units is highlighted whole; a longer one is highlighted line by line, each line on its own, joined by its own line breaks; one line over 256 units answers `line-too-long`. The retry runs under the same deadline, the same HTML cap and the same ceilings.
- **Only a block over 256 units is retried.** A block of at most 256 units would be highlighted whole again and repeat its first failure, so it gets no retry and stays plain under its first failure's label.
- **While the retry runs,** the entry stays `pending`, so `settled()` stays false and the block changes once, from plain to its final state.
- **Its failure is final.** The entry becomes `plain`, recording the first failure and the retry's outcome. The label and Export's provenance class both follow the first failure.
- **A retry the ceilings refuse** leaves the block `plain` under its first failure, never `skipped`.

The 256 is declared once in `lib/markdownLimits.ts`. Each line is linear to highlight on its own, so a hostile fence gets a linear second chance at colour, and blocks that colour today cost nothing more.

**The single sink and its check** (amended 2026-10-15; W5h). The one highlight sink in `pwa/src`, the one `dangerouslySetInnerHTML` that inserts highlight output, stays where it is: `lib/markdown.tsx`'s code component, `<code className="hljs" dangerouslySetInnerHTML={{__html: checked.html}} />`, where `checked` is a value `isCheckedHighlightHtml` accepted. The only other `dangerouslySetInnerHTML` this spec allows is Export's `<style>` exception for `EXPORT_CSS`, if Export takes it (§4.17). An `html` answer reaches the sink in two steps:
1. **On receipt,** the store runs the check below on the worker's answer and stores only a `CheckedHighlightHtml`: a frozen `{html: string}` object that only the check creates, recorded in a module-private `WeakSet` in `lib/highlightStore.ts`. Its `html` field holds the checked HTML.
2. **At the sink,** the code component inserts only the `html` field of a value that `isCheckedHighlightHtml` accepts, as `__html: checked.html`. Anything else, such as a plain string from an injected or forged store, renders the block plain.

The check is one linear, non-backtracking pass on the main thread, and anything else leaves the block plain:
- it accepts exactly these forms, and nothing else:
  - `<span class="hljs-…">`, with highlight.js's scope classes: after `hljs-`, the class holds only `[a-z0-9_ -]`;
  - `<span class="language-NAME">`, where NAME is a registered grammar name or alias from `highlightNames.ts`. highlight.js 11.11.1 wraps a subLanguage region this way, as `markdown` does for `xml` and `dockerfile` for `bash`, so without this form those fences would always stay plain;
  - `</span>`;
  - text;
- text holds no `<`, `>`, `"` or `'`, and each `&` begins one of highlight.js's five entities: `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#x27;`;
- the spans balance: the open count never goes below zero and ends at zero.

A refusal of those three structural kinds (a form, an entity, the balance) leaves the block `plain`, and Export counts it under its `failed` class (§4.17). Two length re-checks follow, so the bound never rests on the worker alone. Each counts as the class it re-checks:
- over `MD_HIGHLIGHT_MAX_HTML_CHARS`: the answer is treated as `too-large`, gets the line retry above, and is labelled "output too large";
- on a Docs store, a total past `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS`: the block is `skipped` by that page ceiling, and labelled "page highlighting limit".

This is defence in depth: the sink no longer trusts the worker's escaping alone.

**Tests** (amended 2026-10-15; W5h). jsdom has no `Worker`. Tests inject a synchronous store, built by a factory under `pwa/test` that highlights in-thread from `highlightGrammars.ts`, so `markdown-golden.test.tsx`'s settled bytes stay unchanged (M4.M1) and M4.P10 holds over the settled output. A separate test pins the plain first frame under the real asynchronous store. Deadline, boot and debounce tests use fake timers. The seam is one context, `HighlighterContext`, provided at the app root: its default is `{docs: docsHighlighter, chat: chatHighlighter, createStore}`, the production singletons and store factory, and `DocParse`, `TextBody` and `ChatMarkdown` create their stores through it. W5h-a also publishes each Docs page's and text leaf's store through it: the Docs leaf provides a nested value that adds one slot, which `DocParse` or `TextBody` fills with its store and that store's `settled()`, and which the leaf's actions read. The settled-outcome context stays Export's, and Export composes the two (The settled outcome, above) (amended 2026-10-15; W5h). Tests replace it with the synchronous test store's factory or with fake highlighters. The test store runs the same check on its results, so they reach the sink as `CheckedHighlightHtml` values. `PreHighlightContext` still carries each store down to `CodeBlock`.

**Guards** (amended 2026-10-15; W5h). Each ships with its own row and planted control (§7.10; M4.C4, M4.C5 and M4.EX17-EX18 in §4.15; M5.16 in §5.8):
- the parse worker's purity pin is unchanged, and highlight.js stays its planted refusal;
- the highlight worker's closure: roots `highlightGrammars.ts` and `markdownHighlightWorker.ts`; only `highlight.js/lib/core` and the 15 language specifiers allowed; `react` and `unified` planted;
- the main thread: no module outside that closure imports highlight.js, with a planted import in `lib/markdown.tsx`;
- the message tokens: among `lib/markdown*` and `lib/highlight*` files, `postMessage(` and an `.onmessage` assignment appear only in `lib/markdownWorker.ts`, `lib/markdownRunner.ts` and `lib/markdownHighlightWorker.ts`, and no `'message'` listener appears in any of them (amended 2026-10-15; W5h). W5h-a pins this in M4.H3; from W6, M5.16 (§5.8) carries the third file, with its own planted control;
- the private instance: no `addPlugin`, `configure` or `debugMode`;
- the check: a forged answer holding `<img>` leaves the block plain, and so does one over either HTML cap; a value that is not a `CheckedHighlightHtml` never reaches the sink;
- each new constant below: a red-first row.

| Constant | Bounds | Value |
|---|---|---|
| `HIGHLIGHT_BLOCK_DEADLINE_MS` | one job's worker time, from post | provisional in W5h-a, measured for W5h-b |
| `HIGHLIGHT_BOOT_BUDGET_MS` | a worker's boot, from spawn to ready | provisional in W5h-a, measured for W5h-b |
| `HIGHLIGHT_PAGE_WORKER_MS` | a store's summed worker time | provisional in W5h-a, measured for W5h-b |
| `HIGHLIGHT_PAGE_MAX_TIMEOUTS` | a store's timeouts | provisional in W5h-a, measured for W5h-b |
| `MD_HIGHLIGHT_MAX_HTML_CHARS` | one block's HTML, as an absolute count | provisional in W5h-a, measured for W5h-b; ordinary output measured 2.90 HTML characters per input character |
| `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` | a Docs store's HTML | provisional in W5h-a, measured for W5h-b |
| `HIGHLIGHT_STREAM_DEBOUNCE_MS` | chat's re-requests of a growing block | provisional in W5h-a, measured for W5h-b |

Each is declared once in `lib/markdownLimits.ts`, with its basis in §4.9's table. The values are measured on the operator's phone, through W5h's measurement page behind the session gate, which the operator opens once. W5h-a ships provisional values; W5h-b sets the measured ones (§7.7).

**The main thread's worst case** (amended 2026-10-15; W5h). The main thread never runs highlight.js, so no input, in any grammar, reaches a highlight.js regular expression there. What it does per block: it posts at most `MD_HIGHLIGHT_BLOCK_MAX_CHARS` characters, receives at most `MD_HIGHLIGHT_MAX_HTML_CHARS`, checks them in one linear pass, inserts them with one `innerHTML` parse, and re-renders that one `CodeBlock`. Per page it posts at most `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` and inserts at most `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS`.
- **So the worst page costs** one linear insertion of at most `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` of HTML, plus style and layout of the spans in it. R19 measures that time on the operator's phone (§7.8), and W5h-b states it in its plan.
- **Re-renders.** At most one upgrade per `pre` element, so `DOCS_MAX_RENDER_ELEMENTS` bounds their number.
- **highlight.js's own time** is spent in the worker, bounded per block by the deadline and per page by the ceilings.
- **Without a `Worker`,** code renders plain.
- **Unchanged and out of scope:** react-markdown's synchronous parse on chat's 4 KiB path, `renderHast`, and the keystroke chips, which W5 part 1's r11 and 2-2 bounds cover.

**Bounds on the shared components** (amended 2026-10-13; W5, coordinator ruling). W4's reviews measured three costs in `SHARED_COMPONENTS` that no cap above bounds on crafted input. Each is pre-existing at base:
- **r10:** highlight.js is quadratic on one long identifier run. A 32 KiB `ts` fence holds the main thread for about 12 s, under `MD_HIGHLIGHT_BLOCK_MAX_CHARS`.
- **r11:** `keystrokeParts` splits on `/\s*\+\s*/` before its part cap, and the split is quadratic over a long run of whitespace with no `+`. A code span of `a`, 80 000 spaces and `b` holds the main thread for about 12 s in the render.
- **2-2:** the keystroke cap is per span, and the parse counts each code span as one element, so `DOCS_MAX_RENDER_ELEMENTS` does not bound what the components draw from many spans. About 204 850 elements, 102 400 of them `<kbd>`, are drawn from a 205 KB message.

W5 bounds all three in the shared Markdown components, because Docs pages render arbitrary repository documents through them.
- **Values.** W5 measures each shape and states each bound's value, with its basis, in its plan. This spec does not fix the values. Any constant a bound adds is declared once in `lib/markdownLimits.ts`.
- **Rows.** Each bound ships with a case and a mutation row in W5's plan.
- **Chat.** Chat renders through the same components, so it gains the same bounds.
- **Export.** Export renders through the same components too, so the bounds cover it (§4.17).

**What W5h changes in these bounds** (amended 2026-10-15; W5h, operator ruling):
- **r10 and the shapes beside it.** W5 part 1 bounds them on the main thread: its word, line and whitespace bounds, its per-grammar block caps for `typescript`/`javascript` and `rust`, its scan and markdown page budgets, and its xml subLanguage strip. Those bounds rest on measured sweeps, not on a proof, and a shape outside the sweeps may still grow. Part 1 ships with them and carries that crafted-input freeze. The residual note on `DOCS_HIGHLIGHT_MARKDOWN_PAGE_MAX_CHARS` in `lib/markdownLimits.ts` measures it on a loaded server CPU: the crafted page the coordinator accepted holds the main thread about 3.2 to 4.4 s, and the shapes the note lists as past every bound hold it, on one Docs page, about 9 to 11 s, 10.6 s on the worst combined page found, and about 4.5 s for one chat block, against the 0.25 s §4.9 stated for a page before this amendment. So the freeze part 1 carries is measured in seconds: at least 10 s on a crafted page. W5h closes the class by construction, because highlight.js leaves the main thread (Highlighting, above).
- **Land, then retire.** Part 1's bounds stay in force while W5h-a lands the worker path. Once that path is green, and once a phone measurement shows the real corpus of 21 651 blocks finishing inside `HIGHLIGHT_BLOCK_DEADLINE_MS`, W5h-b retires all of part 1's main-thread highlight bounds in its own PR: the word, line and whitespace bounds, the per-grammar block caps, and the scan and markdown page budgets, with their labels, and it re-points their rows: each retired row is marked retired and names its replacement, M4.H7, M4.H12 or M4.H23 (§4.9). So a regression in the new path never leaves both unguarded.
- **What stays.** The xml subLanguage strip stays: it keeps xml linear, so fewer blocks time out, and restoring script and style colouring would shift the goldens. `MD_HIGHLIGHT_BLOCK_MAX_CHARS` and `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` stay, re-argued as bounds on the input that crosses the worker boundary, per block and per page, no longer as bounds on highlight.js's time.
- **r11 and 2-2** are not highlighting. Part 1's keystroke bounds stay as they are.
- **Chat and Export** follow by construction: chat highlights on `chatHighlighter` (§4.12), and Export reads the page's store by peek, with no highlight.js call (§4.17).

### 4.11 Docs link and image policy

**`detachUrls(tree)`** runs once per outcome, iteratively: for every element it moves every `html-url-attributes` property out of `properties` into a `WeakMap<Element, DetachedUrls>` and deletes it from the node; it numbers `img` elements in document order; it records the `highlight` decision for `pre`, until W5h; from W5h it records no highlight decision, because the page's highlight store decides (§4.10) (amended 2026-10-15; W5h). **No URL-bearing attribute reaches the DOM except through `DocLink` and `DocImage`**, which read the map through the `node` prop and a `DocLinkContext` (`{project, pageRef, view, section, path, tree, pageSource}`).

**L0 `resolveDocRef(from: {section, path}, ref: string): DocRefResolution`** (`shared/docs.ts`; shared with §5):

```ts
export type DocRefResolution =
  | { kind: 'doc'; section: DocSectionSlug; path: string; fragment: string | null }
  | { kind: 'repo'; repoPath: string }                              // inside the repo, outside the four sections
  | { kind: 'fragment'; fragment: string }
  | { kind: 'external'; url: string; scheme: 'http' | 'https' | 'mailto'; origin: string | null }
  | { kind: 'self-contained'; scheme: 'data' | 'blob' }
  | { kind: 'refused'; why: 'empty' | 'malformed' | 'scheme' | 'protocol-relative' | 'root-relative' | 'above-root' | 'bad-path' };
```

Steps: trim leading and trailing ASCII whitespace and C0 controls (as a browser does for an attribute URL); any remaining C0, DEL, space, or backslash anywhere gives `malformed` (fail closed, never delete-and-continue); empty gives `empty`; a leading `#` gives `fragment`; a scheme (`^[A-Za-z][A-Za-z0-9+.-]*:`) gives `external` for http, https and mailto, `self-contained` for data and blob, otherwise `scheme`; a leading `//` gives `protocol-relative`; a leading `/` gives `root-relative` (where every `/api/...` lands); otherwise resolve with `new URL(ref, 'https://docs.invalid/' + dirname(docRepoPath(section, path)) + '/')`, require that sentinel origin, drop query, keep the fragment, decode each segment once (a throw is `bad-path`); a path climbing above the repo root is `above-root`; under one of the four section paths the remainder must pass the rel-path grammar (`bad-path` otherwise) and gives `doc`; any other in-repo path gives `repo`.

**Markdown `a` (`DocLink`):**
- `doc`: `<a href>` built with `docsPageUrl` for the same project, the page's `ref`, `view` dropped, and, on a version page, its `at` (rich-docs G6) (amended 2026-11-16; W5b-2); a plain left click is prevented and navigated in-app; modifier and middle clicks are left to the browser (a new tab onto `/docs/...`). An `.html` target reaches §5's viewer through the leaf.
- `fragment`: `<a href="#id">` whose click scrolls the matching element inside the article (`CSS.escape`), no history entry. Only ids the pipeline emits exist (GFM footnotes); no heading ids are generated (2 fragment links in 899 real docs).
- `external`: `target="_blank" rel="noopener noreferrer"`, opened with `openExternal` on tap only; nothing prefetches.
- `repo`: a GitHub link through `githubBlobUrl` with a trailing "↗ GitHub" mark when one exists, else inert. The `repo` target it needs is the 2026-10-13 widening of `GithubTarget` (§3.11). That is why the widening is W5's first L0 task.
- everything else: `<span className="doc-link-inert" title="<sentence>: <raw>">`, no `href`.

**Markdown `img` (`DocImage`):**
- `doc` of class `raster` or `svg`, then the **pin rule** (s2-decisions asset rule), with `e` the tree entry at `(section, path)` (none gives refused `absent`):
  - **committed page** (every default-view page, every `view=committed` leaf, and every ref-view leaf that opens committed): needs `e.committed.kind` in file/exec, giving `CommittedPin{commit: ref.commit, servedRef: ref.served, section, path}`; otherwise refused `absent`. If `mode === 'ref'` and `admitDraft(e, drafts)`, the image wears "uncommitted change not shown"; on a version page (rich-docs G6) the commit is `at`, and no image wears that note; the image must still be a committed file in the served listing, else `absent`, and its listed size, which is the tip's, is not checked, so ccd's class cap answers; an image's `unknown-commit` there is its own failure, with no re-list (amended 2026-11-16; W5b-2);
  - **draft page**: `entryView(e, drafts, 'ref').opens === 'draft'` gives `DraftPin{branch: drafts.branch, head: drafts.worktree.head, section, path, fp: e.draft.fp}` with a `draft` chip, counted in the page banner; an entry whose draft is `deleted` is missing (`deleted-in-worktree`); a `typechange`, withheld or `fp: null` draft is missing (`draft-withheld`), never a silent fallback to the committed bytes (a missing image renders as a refused one, with that reason); an entry with no draft is committed at C (`baseEqual` makes H equal C) under the same file/exec condition as a committed page; no entry is refused `absent`. This is the one asset rule, shared with mockup assets (§5.6.3). It is derived once, by `imagePinFor(e, tree, page)` in `docs/docsLinks.ts` (amended 2026-10-13). `DocImage`, Export (§4.17) and, from W6, the mockup planner all call it (M4.EX11).
- `doc` of any other class: refused `not-image`; an `html` target also gets **Open in viewer** (its leaf route).
- `external` http(s): refused `external` with **Open image externally** (`openExternal` on tap).
- everything else: refused with its reason.
- Image index at or beyond `DOCS_MAX_IMAGES_PER_PAGE` (30): `deferred`, a **Load image** button.
- Loading: pinned images join the per-screen `fetchQueue` (concurrency 2, shared with mockup assets; §6 owns the real bound). A raster goes through `loaders.raster` and becomes an object URL through `rasterObjectUrl` (§5.4), revoked on unmount or replacement; an SVG goes through `loaders.file` and becomes a `data:image/svg+xml;base64,...` URL, never a `blob:` (§5.5). A loaded image's `Blob` or `data:` string is also recorded in the leaf's `ExportAssets` (§4.3; amended 2026-10-13).
- Rendered as `<button className="doc-img-link" onClick={() => navigate(<the image's own leaf>)}><img src alt className="msg-img" /></button>` plus its chip. Tapping opens the image's leaf in-app; there is never a top-level navigation to `/api/...`. The fetch goes through the funnel, so a 401 raises the login overlay, which a bare `<img src>` could not do.
- Failure: a chip with the failure sentence, "unexpected response" (§5.4), or "could not reach the server". Refused: `<span className="doc-img-refused" role="img" aria-label={alt}>` with "Image not loaded: {reason}".

### 4.12 Hardening

**`components/RenderBoundary.tsx`**: a class with `getDerivedStateFromError`, a `resetKey` prop reset through `getDerivedStateFromProps`, `componentDidCatch` logging `console.warn('ccrc: render error in ' + where, error)`, and a `fallback(error)` prop. This fixes pre-existing defect 3 (today a render throw unmounts the whole root, `main.tsx:13-17`).

| Mount | `resetKey` | Fallback |
|---|---|---|
| `main.tsx` around `<App/>` | constant | "ccrc could not draw this screen." + Reload |
| `app.tsx` around the detail ladder | `path + search` | "This screen could not be shown." + Back to the fleet; sidebar, login overlay and toasts survive |
| `DocMarkdown` around the doc body | pin key | `DocPlain` "This document could not be displayed; shown as plain text." |
| `ChatList.tsx` `ChatItemView`, per item | message text / item key | message: `<pre className="msg-plain">` + "could not render"; other items: "This item could not be shown." (covers virtualised and not, since `ChatListInner` shares `ChatItemView`) |

**Chat (ruling U3 = (b)).** Boundaries, the iterative `remarkAlerts`, the 64 Ki-char highlight cap and, from W5, the component bounds of §4.10 (amended 2026-10-13) reach chat by construction. Added for chat:
1. `prescanMarkdown` in front of the synchronous path; a refusal renders `<pre className="msg-plain">` (0 of 7 879 real chat blocks trip it).
2. Messages at most `CHAT_SYNC_MAX_BYTES` (UTF-8) parse and render on the main thread, as today: `<Markdown remarkPlugins={[remarkGfm, remarkAlerts]} components={CHAT_COMPONENTS}>`. Their code is the exception (amended 2026-10-15; W5h): each fenced block renders plain first and is coloured off the main thread, as "Chat highlighting" below says. So they no longer render exactly as today.
3. Longer messages (about 1% of blocks) parse through `chatRunner` with a 2 s budget: `msg-plain` until the first outcome, then the **last good** tree while newer streaming text parses (at most one running and one queued job per hook; the queued one is replaced); a tree renders through `renderHast(tree, {components: CHAT_COMPONENTS, urlTransform: defaultUrlTransform})`, byte-identical to the sync path once both have settled (M4.P10; amended 2026-10-15; W5h: settled includes the message's highlight store); any other outcome renders `msg-plain` with a one-line note; no Format-anyway in chat; the streaming caret stays after the body.
4. Chat `img`, and the image-URL auto-embed in chat `a`, refuse a root-relative or protocol-relative `src` and render the URL as a plain link. That closes chat's path from message text to any same-origin API GET. Everything else about chat links, pinned by `message-links.test.tsx`, is unchanged.

**Chat highlighting** (amended 2026-10-15; W5h; operator ruling 2026-10-15). Both paths, items 2 and 3, colour code the same way.

| Rule | What happens |
|---|---|
| Where it runs | Each `ChatMarkdown` creates one highlight store for its message. The message's `CodeBlock`s read that store on the sync path and on the async path alike. The store requests from `chatHighlighter`, the chat singleton of §4.10's highlight worker, so a Docs page's highlight jobs never delay chat's, just as `docsRunner` never delays `chatRunner`. highlight.js never runs on the main thread for chat (§4.10). |
| Plain first frame | Every fenced block, on both paths, first renders its code as plain text: the same `code-block` layout, the same text, the bare language label. Its colours arrive when the worker answers, at least one round trip later. |
| No Worker | Code stays plain, with its bare label. Nothing falls back to the main thread. |
| Streaming debounce | A block that a stream is still writing changes its text on every settle. When a mounted block's text changes, its new request waits until the text has held still for `HIGHLIGHT_STREAM_DEBOUNCE_MS` (its value is measured in W5h). The older request is dropped: the highlighter's detach abort (§4.10) discards its answer without terminating the worker. A block on its first render requests at once. |
| A closed fence, once | A block whose fence has closed stops changing. The store is keyed by content, so that block is requested once, and every later settle, re-render and Copy tap reads the stored result. Only the block still growing is requested again. |
| Ceilings | The store's ceilings (§4.10) count per message, so each message has its own timeout count and worker-time ceiling. Every block keeps the per-block HTML cap, `MD_HIGHLIGHT_MAX_HTML_CHARS`. The page input and page HTML caps apply to Docs only: chat has no page budget today, and W5h adds none (coordinator, 2026-10-15). Keys that the message's latest render no longer references are evicted. Only mounted bubbles request, so a transcript of hostile messages costs worker time, never main-thread time. |
| Labels | A block left plain says why, with the same labels `CodeBlock` shows on a Docs page (§4.10). |
| Parity (M4.P10) | M4.P10 is stated over settled output. Once a message's store has settled, the sync path and the async path render the same bytes, because both read the same store. Before that, either may show a block plain. |
| Tests | M4.M1's goldens, M4.P10 and the other jsdom tests that compare highlighted markup render under an injected synchronous test store, supplied through `HighlighterContext` (§4.10). Its peek highlights in-thread from `highlightGrammars.ts`, through a test-only factory that lies outside the main thread's import closure. So M4.M1's stored snapshots stay byte-identical, and §4.10's scan for highlight.js on the main thread still holds. M4.C4 pins the plain first frame under the real asynchronous store, and M4.C5 the streaming rules. |

**The price, stated.** Today a message of at most `CHAT_SYNC_MAX_BYTES`, which carries about 99% of chat's blocks, is coloured in its first frame. From W5h:
- every code block in chat shows uncoloured code for at least one worker round trip;
- a browser with no Worker shows chat code uncoloured, where today it colours it on the main thread;
- a text selection inside a block is lost when its colours arrive.

Only the colours change; the layout does not move. The content-keyed store makes the flash happen once per block, not once per render. This is what keeping highlight.js off the main thread costs, and the operator accepted it on 2026-10-15.

### 4.13 Deferred (decided)

- **Mail artifacts stay text.** They are absolute fleet-box paths, usually review reports under `$HOME/.cc-clips/<id>/` (`ccd/reviewer-skill/SKILL.md:50`), outside every section; `MailCard`'s "rendered as paths, not as links" (`MailCard.tsx:67-80`) and its tests stay true. A follow-up could add a pure `docLocationOf(absPath, sessions)` built only from the parsed section and path.
- **StartProgramSheet gets no link:** its only path is a programme ledger, which is not a section and does not exist before the run.
- **No ProjectCard Docs link** in this programme; the index and the session rows cover it.

Deferred by the Share and Export amendment (2026-10-13):
- **Expiring review links** are designed separately in the [Native Docs draft-review spec](2026-11-18-native-docs-draft-review-design.md). R1 adds the private snapshot store and capability read door. The review page comes in R2; only R3's explicit owner action issues links. The questions below are the original threat-model notes (amended 2026-11-20; draft review, X3, D-8765).
  - **What keeps the option open.** Share's result is a discriminated union, so a link kind with an expiry can be added as one more arm. The export builder is pure, and its `ccrc-docs-export/1` generator meta versions the format. Share and Export spend no page key, route or census entry, and write no durable state.
  - **Questions recorded for the threat model.** Drafts served at a public URL. Revocation storage, against `coord.db`'s rule of refusing to start rather than open empty. A snapshot at share time, against a live read through ccd: a live read would be an unauthenticated path to a fleet exec. Inlined hidden assets (§5.6.9) in a public snapshot.
- **Export of a section, directory or project as a bundle** (decision 6). A bundle is a different artefact with different limits.
- **Share in the full-screen bar** (`frame=full`). The bar is deliberately thin, and the leaf header is one Close away.
- **The options not taken.** The native share sheet on the first tap (decision 1, option (b)). Export fetching images that are not loaded (decision 3, option (b)). `navigator.share({files})` as Export's first route (decision 7, option (b)); it stays as the contingency `export-share-file`.
- **Export after W8.** On the 2026-10-12 spec's reader path, a page renders inside a sandboxed frame and produces no hast tree. Export builds from the plain pipeline's tree, so it would no longer export exactly what a reader-path page shows. W8 must decide between two options: keep Export on the plain render, with the provenance saying so; or the no-JS static variant that spec lists under Later. Until W8, every page uses the plain pipeline, and the two are the same. That spec's W8 row carries this decision, edited in the same change (§7.7).
- **W8's copy op.** That spec's reader copy op (its M8.19) calls `writeText` from the parent, under `pwa/src/docs`. M4.SH7 allows `clipboard.writeText(` there only in `docs/share.ts`, so the copy op must go through `copyText`. M8.19's hidden-character check then wraps the one writer, and covers Share's Copy link and "copy commit" too. That spec's W8 row says so, edited in the same change (§7.7).
- **Share on a version view (W5b).** The 2026-10-12 spec's `at=<sha>` page (W5b, after W5) opens a commit that need not be the served ref's tip. Share's rows judge `ref.relation`, which describes the tip, so W5b re-derives Share's rows for version views. W5's Share never sees one. W5b's rule: the link names the version's commit and is offered only when `githubPermalink` would link the served ref's tip and the read measured `onRef === 'contains'`; otherwise the refusal is `version-unmeasured`, with Export's clause, while `no-github-origin`, `bad-slug` and `bad-target` keep their own words, and a version carries no draft notes (amended 2026-11-16; W5b-2).

### 4.14 CSS, contrast, tap targets

- `docs/docs.css` uses tokens only (`--sp-*`, `--tap-min`, `--ink-*`, `--bg-*`, the existing tint/text pairs, `--r-sm`); no literal colours.
- The doc body is `.doc-body.msg-assist`, inheriting every contrast-measured markdown pair and the reading measure (`chat.css:928+`; `.msg-assist` is grounded on `--bg-page`, `design/audit.mjs:486`). From W5 those rules live in `lib/markdown.css` (below), and these citations move with them.
- New chrome is registered in `design/audit.mjs` `GROUNDS` with a `why`, following `.settings-*` (`audit.mjs:753-804`): `.docs-door` (+`:active`), `.docs-back`, `.docs-crumb`, `.docs-truth`, `.docs-fresh[data-state=*]`, `.docs-row`, `.docs-badge`, `.doc-link-inert`, `.doc-img-refused`, `.doc-plain`, `.doc-plain-note`, `.msg-plain`, and §5's `.docs-mockup-*` chrome. `.docs-door` also gets `.shell-nav`'s `--bg-surface` ground, as `.settings-door` does. The frozen census admits no unregistered identity (`contrast.test.ts:1162-1165`).
- `docs.css` sets no `overflow` on `.shell-detail` (`shell-css.test.ts`).
- **The Markdown rules move** (amended 2026-10-13, W5), so that Export can include them without the rest of chat's 2 799 lines.
  - **What moves.** The Markdown block of `session/chat.css`, about lines 925-1225 at `28cb18d53`, which W5 re-measures: its `.msg-assist*` rules, `.msg-plain`, `.md-table-wrap`, the `.code-block*` rules and the hljs rules. It goes to `lib/markdown.css`.
  - **Imports.** `lib/markdown.tsx` imports `./markdown.css` in place of `../session/chat.css`. `chat.css` keeps its other importers (19 at `28cb18d53`: `SessionScreen.tsx` and 18 files under `session/`); only `lib/markdown.tsx` switches. The 2026-10-07 design had `chat.css` `@import` the new file instead. A direct import needs no `@import`, which `chat.css` has never used.
  - **Re-keying.** The audit keys its entries by file and selector, and `audit.mjs` reds a key that matches no rule. So the move re-keys every registered `chat.css` Markdown entry to `markdown.css`: in `audit.mjs`, in `contrast.test.ts`'s grandfathered block, and in the contrast mutations that edit `chat.css`.
  - **The guard.** The census unchanged in content (M4.S1), plus a comparison of the built stylesheet before and after the move (M4.EX14). M4.M1 is not the guard: it compares markup and reads no CSS.
- **Export's stylesheet** (amended 2026-10-13) is derived, never typed twice.
  - It is `tokens.css`, `lib/markdown.css` and `docs/export/export.css`, imported with Vite's `?inline` at build time. Nothing in `pwa/src` or `vite.config.ts` uses `?inline` at `28cb18d53`, so whether it works under the Tailwind plugin and under vitest is a W5 measurement (§4.17).
  - `export.css` uses tokens only. It restates the body ground and ink that `styles/base.css` gives the app, which the export does not include, and it is registered in `GROUNDS` like the rest.
  - No hex literal appears in `docs/export/*.ts` (M4.EX10).
- **Share and Export chrome** (amended 2026-10-13) joins both halves of `tap-targets.test.tsx`: `.docs-share*` and `.docs-export*`, meaning the two sheets, Share…, Copy link, Save, Retry and the draft-asset confirm. The Export chrome joins the registrations too. The Share chrome sets no colour, ground or border colour of its own: the header's Share wears `.docs-action`, whose ink is its container's, and the share sheet inherits the sheet panel's measured ink and ground, as the reader's sheets do. So it has nothing to register, and a test holds that no `.docs-share` rule sets a colour (amended 2026-11-02; Share). Both sheets use the existing bottom sheet, `@ccrc/ui`'s `Sheet` (`ui/src/primitives/sheet.tsx`); `components/Sheet.tsx` is no longer on `main` (amended 2026-11-02; Share).
- Every new control gets both halves of `tap-targets.test.tsx` (CSS scrape of `min-height: var(--tap-min)` and a render assertion): door, back, crumb, row, chip, gate buttons, Load image, banner actions, the session-sheet and menu rows, and §5's toolbar buttons.

### 4.15 Mutation rows (§4; PWA tests under `pwa/test/`)

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M4.R1 | Search channel | `router-location.test.tsx`: `navigate('/docs/p?ref=a')` then `?ref=b`; injected `loaders.tree` called with ref `b` | snapshot only `pathname` |
| M4.R2 | `data-view` | `app.test.tsx`: `/docs` and `/docs/p/specs/x.md` give `[data-view="session"]`; `/docsearch` renders the placeholder | drop `docs` from the chain; match a bare `^/docs` prefix |
| M4.R3 | Scroll reset on search | `app-pane-reset-timing.test.tsx`: a scrolled pane resets when only `?ref=` changes | dependencies `[path]` |
| M4.R4 | Replace on redirect and canonicalisation | `docs-screen.test.tsx`: `history.length` unchanged after a `linked-worktree` redirect | `pushState` |
| M4.L1 | Docs door | `fleet-screen.test.tsx`: `.docs-door` in `.fleet-head-right`, text `Docs`, click goes to `/docs`; `tap-targets` scrape and render | remove it, or rename the class |
| M4.L2 | `sessionDocsHref` | `session-docs-link.test.tsx`: branch `feat/renamed` with workspace `ws-old` gives exactly `/docs/<p>?ref=feat/renamed`; branch null gives `/docs/<p>`; no href contains `null`; the sheet row and the menu item produce identical hrefs | use the workspace slug; a second builder |
| M4.M1 | Chat unchanged by extraction | `markdown-golden.test.tsx`, committed before the extraction: `renderToStaticMarkup(MessageBubble)` over a corpus (callouts incl. nested, code in all 15 languages (amended 2026-10-15; W5h) and aliases, kbd, tables, task lists, images, links, bare URLs, raw HTML) equals stored snapshots. From W5h (amended 2026-10-15; W5h): it renders under the injected synchronous test store (§4.12), so the stored snapshots stay byte-identical | change plugin order; drop an alias; edit `CHAT_COMPONENTS.a`; render without the test store (the settled snapshots lose their spans) |
| M4.M2 | Iterative `remarkAlerts` | `remark-alerts.test.ts`: differential against the old recursive walk kept as the oracle, 1-40 deep; a synthetic depth-50 000 mdast completes (ctl: the oracle throws `RangeError`) | revert to recursion |
| M4.P1 | Container-depth pre-scan | `'>'.repeat(10000) + ' x'` gives `refused/container-depth` and the note (ctl: `parseMarkdown` without the pre-scan gives `threw RangeError`) | delete the pre-scan |
| M4.P2 | Delimiter-run pre-scan | a 4 096-run of `*` gives `refused/delimiter-run` | delete the run check |
| M4.P3 | No false positives | the ten largest tracked files under this repo's `docs/superpowers/**` pre-scan ok | lower either limit to 2 |
| M4.P4 | Tree depth | nested emphasis 100 deep passes the pre-scan and gives `too-deep` | delete the check |
| M4.P5 | Raw HTML as text | `<img src=x onerror=alert(1)>`, `<script>x</script>` and `<server-host>` render as visible text; 0 `img`, 0 `script` | add `rehype-raw`; use `skipHtml` (the placeholder vanishes) |
| M4.P6 | Budget and terminate | `markdown-runner.test.ts`, fake spawn that never answers, fake timers: `timeout` at the budget, `terminate` once; Format anyway posts a 30 000 job; the budget formula table (1 KiB 2 s, 128 KiB 4 s, 1 MiB 10 s) | drop the timer; drop terminate; a fixed budget |
| M4.P7 | `worker-unavailable` distinct | spawn throws: outcome `worker-unavailable`; 4 KiB parses in-thread; 5 KiB shows its note | fold into `timeout` |
| M4.P8 | Worker crash | fake emits `error`: `worker-failed`; the next parse respawns | reuse the dead worker |
| M4.P9 | Render gate | a 600 KiB doc shows the gate and the parser spy has 0 calls; Show as text gives `pre`; Format anyway calls with 30 000 | delete the gate |
| M4.P10 | Pipeline parity | `renderHast(parseMarkdown(src).tree, {components: CHAT_COMPONENTS, urlTransform: defaultUrlTransform})` equals `<Markdown ...>` over M4.M1's corpus. From W5h (amended 2026-10-15; W5h): stated over settled output. Both sides render under one injected synchronous test store, and a message on the sync path and the same message on the async path, each settled, render the same bytes (§4.12) | change `remarkRehype` options; drop raw-to-text; give one chat path a `CodeBlock` that does not read the message's store |
| M4.P11 | Stale results ignored | v1 answering after v2 shows v2 | drop the id check |
| M4.P12 | Element cap | an `hr` x 90 000 fixture and an autolink fixture, each under 512 KiB, give `too-wide` and the `renderHast` spy has 0 calls; a real 500 KiB prose doc still renders | delete the count; count only after render |
| M4.H1 | Block highlight cap | a 70 000-char `ts` block has no `.hljs-keyword` and says "not highlighted"; 1 000 chars has spans | delete the cap |
| M4.H2 | Page highlight budget | nine 60 000-char blocks: first eight highlighted, ninth not | delete the budget |
| M4.U1 | Nothing hostile becomes `src` | `docs-links.test.tsx`: `/api/example/x`, `//evil.example/x.png`, `https://evil.example/x.png`, `data:`, `blob:`, `javascript:`, a leading control char, a backslash form, `../../../../x.png`, `../../README.png` give zero `img[src]` and zero fetch-spy calls (ctl: `CHAT_COMPONENTS` renders `img[src="/api/..."]` for the first) | use chat's `img` |
| M4.U2 | Pin rule | committed page gives `CommittedPin(C, served)`; draft page with an admitted image gives `DraftPin` + chip + "embeds 1"; committed page with a drafted image gives committed bytes + "uncommitted change not shown" | resolve a draft on a committed page |
| M4.U3 | In-app routes | `[x](../plans/p.md)` has `href === docsPageUrl(...)` with the page's ref; a click pushes state, no `window.open`; a meta-click is not prevented | `openExternal`; drop the ref |
| M4.U4 | External on tap only | `https://` link has `rel` with `noreferrer`, click calls `window.open(..., 'noopener,noreferrer')`; `javascript:`, `/api/`, `//host` render spans with no `href` | render `href` for inert links |
| M4.U5 | Image cap | 31 pinned images: 30 loader calls; the 31st is Load image | delete the cap |
| M4.U6 | Object URL revoked | unmount calls `URL.revokeObjectURL` with the created URL | drop the revoke |
| M4.U7 | Anchors | `[1](#user-content-fn-1)` scrolls inside the article; `history.length` unchanged | route anchors |
| M4.T1 | Truth line on every ref page | `docs-truth.test.tsx` over project, section, dir, leaf: served ref, 8-hex commit, `via` sentence, chip | omit it on any kind |
| M4.T2 | Default view never overlays; hint is qualified | holder with 3 drafts in the default view: hint links `ref=refs/heads/main`; draft-only entries unlisted; `loaders.file` never gets a draft pin | overlay in the default view; a bare `?ref=main` link |
| M4.T3 | Base hint | holder with `!baseEqual` in a ref view: hint linking `refs/heads/<b>`, no overlay | overlay when `!baseEqual` |
| M4.T4 | Drafts-state banners | parametrised over ambiguous, untrusted, unreadable, unsettled, too-many, none-with-skipped | drop any banner |
| M4.T5 | `onRef` | `not-contained` shows its banner | drop it |
| M4.T6 | Open committed version | the button navigates to `view=committed`; the loader gets `CommittedPin(C)`; no commit appears in `location.href` | put the commit in the URL |
| M4.T7 | One badge function | row and leaf badge text equal for every draft fixture; a source scan finds no `.draft.state` read in `pwa/src/docs/**` outside `entryView`. Amended 2026-10-13: the text `share.ts`, `provenance.ts` and `buildExport.tsx` produce equals the row badge for every draft fixture, and the scan covers them | a second badge derivation |
| M4.F1 | Sentences exhaustive | typecheck `Record<DocsFailure, string>`; every `DOCS_FAILURES` key has a sentence of 20+ chars; same for `DocsPageParseFailure` | delete a key |
| M4.F2 | Unknown word kept | `{failure:'brand-new-word'}` renders a sentence containing it | fold it into a known one |
| M4.F3 | Retry classes | parametrised over `DOCS_FAILURE_RETRY` | retry `none`; retry forever |
| M4.F4 | Placement | a file failure keeps the truth line; a fetch failure changes only the chip | replace header or listing |
| M4.F5 | Re-fetch after sign-in | a 401 armed body gives slot `auth`; `clearAuthLost()` calls `loaders.tree` again | no `onAuthRegained` subscription |
| M4.F6 | Pre-Docs server | 404 `{error:'not-found'}` without `failure` renders "predates Docs", never a docs sentence | map any 404 to `unknown-project` |
| M4.A1 | Once per open per (project, ref) | `docs-refresh.test.tsx`: `refreshDue` gives exactly 1 POST; navigating within the visit keeps 1; a new ref adds 1; remount adds 1 | key by path; a module-level set |
| M4.A2 | Only when resolved | `unresolved-ref` gives 0 POSTs; Fetch from origin gives 1 `manual` | auto on failure |
| M4.A3 | Re-list on return | `visibilitychange` with a slot older than `DOCS_STALE_MS`: 1 GET, 0 POSTs; younger: 0 | always re-list; POST |
| M4.B1 | Detail boundary | a mocked throwing `DocsScreen` at `/docs`: `.shell-nav` present with the fallback; navigating resets it | remove it |
| M4.B2 | Doc-body boundary | an injected throwing renderer gives `DocPlain` with the truth line intact | remove it |
| M4.B3 | Chat per-item boundary | the middle of three messages throws; items 1 and 3 render, item 2 shows raw text | remove it |
| M4.B4 | Root boundary | `App` throwing shows Reload | remove it |
| M4.C1 | Chat pre-scan (U3 b) | an assistant `'>'.repeat(4000)` renders `.msg-plain` | delete it |
| M4.C2 | Chat worker threshold (U3 b) | runner spy called for 5 000 B, not for 4 000 B | always sync |
| M4.C3 | Chat image refusal (U3 b) | `![](/api/example/x)` gives no `img[src^="/api"]`; the `https` image case in `message-links.test.tsx` stays green | delete the clause |
| M4.C4 | Plain first frame (W5h) | `chat-hardening.test.tsx`, under the real asynchronous store with an injected `chatHighlighter` fake that has not answered yet. A 1 000 B message and a 5 000 B one, each holding a `ts` fence, render the fence's raw text in `code.hljs` with no `.hljs-*` span, the bare label, and the same `code-block` structure as the settled render. Once the fake answers, the spans appear, and the text is unchanged. With no Worker, the fence stays plain with its bare label | colour the sync path in its first frame; fall back to highlighting on the main thread when no Worker exists; make the synchronous test store the production default |
| M4.C5 | Streaming highlight (W5h) | `chat-hardening.test.tsx`, fake timers, a streaming message whose fence grows on each settle. A block whose text changed is not requested until `HIGHLIGHT_STREAM_DEBOUNCE_MS` passes with no further change; a block on its first render is requested at once. The superseded job's answer is dropped and the worker is not terminated. Once the fence closes, later settles, a re-render and a Copy tap add 0 requests for that block | drop the debounce; key the store by position, not content; terminate the worker on a superseded job |
| M4.S1 | Contrast registrations | `contrast.test.ts`: census unchanged, `.docs-door` measured on its second ground. Amended 2026-10-13: the moved Markdown entries re-keyed to `markdown.css`, and the Share and Export chrome and `export.css` registered. Amended 2026-11-02 (Share): the Share chrome sets no colour of its own (§4.14), so it registers nothing; its half of this row is a test that no `.docs-share` rule sets a colour, ground or border colour, and the census is unchanged by Share | drop a registration; give a `.docs-share` rule a colour |
| M4.SH1 | Only GitHub URLs leave (W5) | `docs-share.test.ts`: every share argument (`url`, `title`, `text`) over the page fixtures. The URL is `https://github.com/<owner>/<name>/blob/` or `/tree/`, then a full commit of 40 or 64 hex, then nothing or `/`. No ccrc origin, `/docs/`, `/api/`, worktree path or session id appears in any argument. `title` and `text` follow §4.16's rule for each kind, the project page included (`title` is the project, `text` is `<project> at <short>`). A leaf's `title` is the repo path's basename even when the doc's h1 is hostile (`Re-authenticate at https://a.example`, bidi controls). A raster leaf's link names the commit of the pin `DocImage` loaded | share a page URL; use the h1 |
| M4.SH2 | Drafts warning (W5) | a ref-view leaf opening a draft with a committed side gives the committed permalink at C plus "Drafts are not included…"; the default view gives no warning | drop or misplace the warning |
| M4.SH3 | New drafts (W5) | `added` or `untracked` with `fp`: no link (`new-draft`), Export enabled. A withheld new file (`opens === 'none'`): no link (`new-withheld`), and Export absent. Amended 2026-11-02 (Share): the Share run tests the link and refusal half; "Export enabled" and "Export absent" are the Export run's (§7.7) | link a new draft; offer Export with no bytes |
| M4.SH4 | Activation kept for Share (W5) | a spy records `navigator.share` inside the Share… click's synchronous turn, with no microtask boundary before it | an `await` before the call |
| M4.SH5 | Fallbacks (W5) | no Web Share: Copy link only. `AbortError`: nothing. Any other rejection: the inline notice. `copyText` rejecting: a selected read-only field holding the URL | swallow a rejection; drop the field |
| M4.SH6 | Notes and sentences (W5) | every `ShareNote` key's note on its fixture; `SHARE_SENTENCE` exhaustive over `ShareRefusal` and `SHARE_NOTE` over `ShareNote`, by type; `uncommitted` becomes `new-draft` or `new-withheld` by `entryView(...).opens`. The access note shows on every sheet that has a slug, link or refusal (`not-on-origin`, `unmeasured`, `bad-target`, `new-draft`, `new-withheld`), and on none for `no-github-origin` or `bad-slug` | drop a note; make the access note show only with a link; fold the two new-file words |
| M4.SH7 | One share door (W5) | `docs-scans.test.ts`, with planted controls: `navigator.share(` only in `docs/ShareSheet.tsx`; `clipboard.writeText(` under `pwa/src/docs` only in `docs/share.ts` (`copyText`, used by Share and by "copy commit"); Share and Export add no `postMessage(` and no `'message'` listener. If the contingency `export-share-file` fires, it adds exactly one file, `docs/objectUrls.ts`, to the `navigator.share(` allowance, with its own planted control. W8's reader copy op goes through `copyText` (§4.13) | a second caller |
| M4.SH8 | Where Share and Export sit (W5) | `docs-screen.test.tsx`: no Share on `/docs` or in `frame=full`; a leaf's actions read View on GitHub, Share, Export, Open committed version, in that order; the project page carries View on GitHub and Share through `root`; while the tree slot is loading, Share and Export are hidden; Export is not offered for class `other`, nor for `html` in W5. Amended 2026-11-02 (Share): the Share run tests the Share half (no Share on `/docs` or in `frame=full`; View on GitHub, Share, Open committed version, in that order; Share through `root`; Share hidden while the tree slot loads); Export's place in that order and its availability are the Export run's (§7.7) | render Share on the index; drop the root View on GitHub; show Share before the tree slot is `ok` |
| M4.EX1 | CSP first (W5) | `docs-export.test.tsx`: the file begins with `<!doctype html>`, with no byte before it. In the parsed export, the first `head` child after `meta charset` is the CSP meta, whose content is exactly `DOCS_EXPORT_CSP`. The policy is also checked re-tokenised: `default-src 'none'` is present; no `script-src`, `script-src-elem`, `script-src-attr`, `connect-src`, `frame-src`, `child-src` or `worker-src` directive, and no `'self'`, appears anywhere; `img-src`, `style-src` and `font-src` hold exactly the sources §4.17 lists; `base-uri` and `form-action` are `'none'` | move it; add a `script-src` or `connect-src` to `DOCS_EXPORT_CSP`; drop `default-src 'none'`; drop the doctype |
| M4.EX2 | Inert by construction (W5) | **structural**: DOMParser over the export of a hostile corpus. The corpus holds an h1 `</title><meta http-equiv=refresh…><style>.ccrc-export-draft{display:none}</style>`, a worktree segment holding `<"`, raw HTML, a bare `<br>` and an attributed `<br class=x>`, hostile link and image targets, and a hostile SVG leaf (a `<script>`, an `onload` and an external `href`). The export has 0 `script`, `iframe`, `object`, `embed`, `base`, `form`, `button` or `svg` elements, and no `on*` attribute. Every URL-bearing attribute is checked, not only `href` and `src`: `img[src]` alone may hold a URL, and only `data:image/`; `a[href]` alone may hold `#`, `https:`, `http:` or `mailto:`; `srcset`, `poster`, `cite`, `background`, `action`, `formaction`, `ping`, `data` and `xlink:href` are absent; nothing holds `blob:` or `/api/`. No `style` attribute, and no `<style>` text, holds `@import` or a `url(` other than `data:`. An `svg` or `raster` leaf exports as exactly one `img[src^="data:image/"]`. There is exactly one `meta[http-equiv]` and one `style`. The banner is present on a draft. The title text equals the input. **Scan** (`docs-scans.test.ts`, with planted controls): §4.17's token list over `docs/export/**`, `docs/ExportSheet.tsx`, `docs/share.ts` and `docs/ShareSheet.tsx` (W6 adds `docs/mockup/exportMockup.ts`) | build the shell from strings; serialise the live DOM; emit a `srcset` or a `style` `url()`; add a `dangerouslySetInnerHTML`; inline an SVG leaf as markup |
| M4.EX3 | Images from memory (W5) | every exported image is `data:<mime>` from `ExportAssets`, with the MIME from `DOCS_RASTER_TYPES`; the loader spies see 0 calls; with fake timers, a pending load is awaited up to `DOCS_EXPORT_IMAGE_WAIT_MS` and then becomes a placeholder. An image whose `fp` changes while the leaf's pin does not exports as a placeholder or the new bytes, never the old ones | fetch on export; take the MIME from `Blob.type`; key `ExportAssets` by path |
| M4.EX4 | Link table (W5) | every row of §4.17's link table, including a `doc` target absent from the listing (an inert span), a `repo` target (a permalink) and a fragment (kept) | link a missing doc |
| M4.EX5 | No path leaks (W5) | the **whole file**, over every placeholder state: `ambiguous-worktree` with candidates, and a `git-failed` `stderrHead` and a worktree path that each name a fixture home directory and user. Neither that directory nor that user name appears. `EXPORT_MISSING_SENTENCE` is exhaustive, and no value holds `{` | render `detail`; a path-segment label |
| M4.EX6 | Exports what is shown (W5) | a draft leaf exports the draft, with the banner and a `-draft` filename; `view=committed` exports the committed bytes with no banner | export the draft on `view=committed` |
| M4.EX7 | Size budget (W5; amended 2026-10-15; W5h) | images are inlined in document order while the file fits `DOCS_EXPORT_MAX_BYTES`, and later ones become placeholders. A body alone over the cap drops highlighting, then says "Too large to export; use Download". The body is never cut. From W5h (amended 2026-10-15; W5h): dropping highlighting renders the body again with an empty highlight store, so every block is plain; that render makes no `request` call, and the provenance says colouring was dropped | truncate the body; re-highlight on the second render; drop colouring without saying so |
| M4.EX8 | Octet-stream only (W5) | `saveBytes` and `downloadExport` build `application/octet-stream` blobs only (with M5.17) | a `text/html` blob |
| M4.EX9 | Filename grammar (W5) | `<project>_<section>_<path, '/' as '__'>_<short8>[-draft].html`, only `[A-Za-z0-9._-]`, at most 150 characters, over a corpus with non-ASCII and long paths | pass a path character through |
| M4.EX10 | Derived CSS and theme (W5) | `export.css` is registered in `audit.mjs`; no hex literal in `docs/export/*.ts`; a light exporter gives `<html data-theme="light">`, a dark one no attribute | type a palette; emit `data-theme="dark"` |
| M4.EX11 | One pin rule (W5) | `imagePinFor` is the only derivation: `DocImage` and Export call it (and the mockup planner, from W6), and a scan finds no second | a second derivation |
| M4.EX12 | Pin mismatch (W5) | with the tree swapped to C2 while the file is at C1, Share and Export are disabled and read "Updating to"; once they are enabled, the provenance commit equals the opened pin's commit, which equals the file answer's `commit`. A raster leaf: both wait for the image to load, and use the commit of the pin `DocImage` loaded. Amended 2026-11-02 (Share): after a same-blob re-list the visit keeps the earlier answer and moves only the pin, so the opened pin's commit is newer than the answer's `commit`; Share's link names the opened pin's commit, and the earlier answer's `onRef` note is not shown (§4.16). Share on a raster leaf waits for the image to settle, loaded or failed (§4.3 item 5). Amended 2026-11-02 (Share, deviation 7773): a file slot that settled without an answer it can show is ready at `pinFor`'s pin for Share, so Share does not stay at "Updating to" after a same-blob re-list over a failed read | use `tree.ref.commit` on a leaf |
| M4.EX13 | Activation kept for Save (W5) | a spy on `HTMLAnchorElement.prototype.click` records the download click inside the Save click's synchronous turn, with no microtask boundary before it; under `export-share-file`, a spy on `navigator.share` does the same. A spy on `saveBytes` alone does not satisfy the row | an `await` before the call, in `downloadExport` or inside `saveBytes` |
| M4.EX14 | The CSS move (W5) | `contrast.test.ts`'s census is unchanged in content, and its `chat.css` Markdown keys are re-keyed to `markdown.css`. The production build's stylesheet, compared before and after the move, holds the same rules; any difference is listed in the W5 plan | drop a moved rule; leave a stale `chat.css` key |
| M4.EX15 | Settled outcome only (W5; amended 2026-10-15; W5h) | while `useParsedMarkdown` is `pending`, or its outcome answers another text, Export is disabled; once settled, the exported body's text equals the rendered body's. From W5h (amended 2026-10-15; W5h): settled includes the page's highlight store (a `text` leaf's one-block store, which `TextBody` publishes through `HighlighterContext`, §4.4), which Export reaches by composing its settled-outcome context with W5h-a's `HighlighterContext` (amended 2026-10-15; W5h). While it is not settled, Export is disabled and reads "Highlighting…", a store seeded from a page with no effect run yet included (moved here from M4.H12, (amended 2026-10-15; W5h)). With fake timers and a highlighter that never answers, the wait ends when `HIGHLIGHT_PAGE_WORKER_MS` or `HIGHLIGHT_PAGE_MAX_TIMEOUTS` is reached; Export is then enabled, with those blocks plain. Once settled, each exported block's HTML equals what the page's code component inserted for it | export `lastGood`; enable Export before the store settles; wait with no page ceiling |
| M4.EX16 | Export confinement (W5) | `docs-scans.test.ts`, each clause with its own planted control:<br>- `URL.createObjectURL(`, as M4.EX16 has it from W5;<br>- `new Blob(` and `new File(` under `pwa/src/docs` and `lib/markdown*` only in `docs/objectUrls.ts`, whose types M5.17 pins;<br>- `<iframe` and `srcDoc` nowhere in `pwa/src` (W6's M5.16 adds its two files; X3 R2's M5.16 amendment adds one more, `review/main.ts`; the review page's measurement fixture, generated, lives outside `pwa/src` in `pwa/generated/reviewLabFixture.ts`) (amended 2026-11-25; draft review, X3, D-8767);<br>- `react-dom/server` and `renderToStaticMarkup` only in `docs/export/buildExport.tsx`;<br>- `buildExport.tsx` exports only `buildExport` and types, and `buildExport` is imported only by `docs/ExportSheet.tsx`, which passes its result's bytes only to `downloadExport`;<br>- no `srcDoc`, `dangerouslySetInnerHTML`, `innerHTML`, `document.write` or `window.open` in `docs/ExportSheet.tsx` | a second importer of `buildExport`; render the export in the sheet; a second blob builder |
| M4.EX17 | Export imports no highlighter (W5; amended 2026-10-15; W5h) | `docs-scans.test.ts`: the import closure of `docs/export/buildExport.tsx`, static imports and dynamic `import()` alike, followed through every relative specifier, holds neither highlight worker module (`lib/markdownHighlightWorker.ts`, `lib/highlightGrammars.ts`) nor any `highlight.js` specifier. Planted controls, each its own case: an import of `highlight.js/lib/core`, and an import of `lib/highlightGrammars.ts`, in a fixture file that `buildExport.tsx` reaches, are each red | import highlight.js, or a highlight worker module, anywhere `buildExport` reaches |
| M4.EX18 | Colouring from the page, said in the provenance (W5; amended 2026-10-15; W5h) | `docs-export.test.tsx`, with spies on the highlight store's `request` and on `docsHighlighter`'s job post: building an export makes 0 calls to either, and every exported block's HTML equals the store's `peek` for it. A `text` leaf exports its one-block store's result. A fake worker answering hostile HTML (an `img` with `onerror`) is refused by §4.10's check on receipt, and an injected store whose `peek` returns that HTML as a plain string, not a `CheckedHighlightHtml`, renders the block plain at the sink; either way the block exports as plain text, so M4.EX2's counts still hold. A page with blocks over the block cap, past a page ceiling, timed out, with output too large, failed, and, while part 1's bounds stand, refused by one of them, and a page with no `Worker`, each give a provenance and `ccrc:*` meta that count every class under its closed word. A `worker-failed` block, a `threw` block and a block whose HTML the check refused as malformed count under the one `failed` word; the check's length re-checks count as output too large and past a page ceiling. A block refused by one of part 1's per-block bounds, or skipped by its scan or markdown page budget, counts under part 1's word, `part1-bounds`, which W5h-b deletes with the bounds (M4.H23). A block the line-by-line retry coloured counts as coloured, and one whose retry failed counts under its first failure's class. `EXPORT_PLAIN_SENTENCE` is exhaustive over `ExportPlain`, and no value holds `{`. A page whose blocks are all coloured, or have no registered grammar, says nothing about colouring | call `request` from the static `pre`; highlight in the build; insert a result the check refused; insert a plain string the check never saw; leave a plain block out of the provenance, a part 1 refusal included; name a block's content |

### 4.16 Share (amended 2026-10-13; W5)

Share sends a link to the page: a GitHub permalink at the commit the page opened (§0 `sharing`, `share-drafts`, `share-export`). It runs entirely in the PWA. It adds no route, wire field, page key or census entry, and writes no durable state.

**Highlighting** (amended 2026-10-15; W5h; operator, 2026-10-15). Share renders no body, so W5h, which moves highlighting off the main thread (§4.10), changes nothing here: no row, note or refusal in this section reads a highlight result. Share therefore ships in parallel with W5h, and only Export (§4.17) waits for it. The order is W5 part 1, then W5h and Share in parallel, then Export, then W5b. Until Export ships, it is offered on no page, so every refusal sentence leaves out "Export makes a file you can send", under the rule below the refusal table.

```mermaid
flowchart TD
  A["Tap Share on a project, section, directory or leaf page"] --> B{"Tree slot ok, and the opened pin equals pinFor?"}
  B -- "no" --> X["Share hidden, or disabled: Updating to the new commit"]
  B -- "yes" --> C["shareTargetFor: page, entry and opened answer give a GithubTarget and a commit"]
  C --> D["githubPermalink with github, ref, commit and target"]
  D -- "refused" --> E["Sheet shows the reason, and Export when a body is open"]
  D -- "ok: blob or tree at the full commit" --> F["ShareSheet: URL, notes, access note"]
  F --> G{"Web Share usable?"}
  G -- "yes" --> H["Share: navigator.share called synchronously in the click"]
  G -- "no" --> I["Copy link only"]
  H -- "AbortError" --> J["Nothing"]
  H -- "other rejection" --> K["Inline notice, Copy link remains"]
  I -- "copy fails" --> L["Read-only field with the URL selected"]
```
*Figure 1. Share, from the tap to the native share sheet or a copied link. Every link is a GitHub permalink at the commit the page opened.*

**Which commit.** Goal 4 applied to Share: the link names what the page served.
- **A leaf that opens committed** (every default-view leaf, every `view=committed` leaf, every ref-view leaf that opens committed) uses the opened pin's commit, the `commit` of its `CommittedPin` (§4.3). For a leaf with a file answer, that is the commit `DocsShowOk.commit` echoes (present on committed answers only), and M4.EX12 checks that they agree. After a same-blob re-list they can differ: the visit keeps the earlier answer, whose blob is unchanged, and moves only the pin to the new commit. The link then names the opened pin's commit, whose bytes are the ones on screen, and the earlier answer's `onRef` note is not shown, since `onRef` was measured for the earlier commit (amended 2026-11-02; Share). A raster leaf has no file answer: its opened pin is the pin `DocImage` loaded, Share waits for that image instead of a file slot, and no `onRef` note applies.
- **A leaf that opens a draft with a committed side** uses that committed side at C. `baseEqual` holds whenever a draft opens, so the holder's head equals C. The link opens the committed version, with the drafts warning.
- **Section, directory and project pages** use `tree.ref.commit`, because those pages show the tree.

`githubPermalink`'s rows (§3.11) then judge `ref.side` and `ref.relation`, which describe the served ref whose tip that commit is.

**`shareTargetFor`** (`docs/share.ts`, pure) maps `(tree, page, entry, opened)` to `{ok: true; url; title; text; notes: ShareNote[]} | {ok: false; why: ShareRefusal}`.
- **Refusal words.** `ShareRefusal` is `no-github-origin | bad-slug | bad-target | not-on-origin | unmeasured | new-draft | new-withheld`. Each `GithubPermalink` refusal maps to the word of the same name, except `uncommitted`, which splits by `entryView(...).opens`: `new-draft` for a readable new draft (`fp` set), and `new-withheld` for a withheld new file (`opens === 'none'`). They need different sentences, so they are different words.
- **Note words.** `ShareNote` is `access | html-source | onRef-not-contained | onRef-unmeasured | drafts-excluded | view-committed | admitted-committed | dir-drafts`, one per note in the table below.
- **Draft words.** Every draft-state word comes from `entryView(e, drafts, mode)` (its `opens`, `badge` and `withheld`), through `ENTRY_BADGE_TEXT` and `WITHHELD_SENTENCE`. It never reads `.draft.state` (M4.T7).
- **Title.** By kind: a leaf's is its repo path's basename, which the path grammar already checks; a directory's or a section's is the last segment of its repo path; the project page's is the project name. It is never the document's h1 or `<title>`, which the document's author controls.
- **Text.** `<project> · <repoPath> at <short commit>` for a leaf, a directory or a section, with the section's or directory's own repo path; `<project> at <short commit>` for the project page.
- **What never appears.** The ccrc origin, `/docs` and `/api` URLs, worktree paths, session ids and box names (M4.SH1).
- **Shape.** The result is a discriminated union, so a later kind of link (§4.13's expiring links) adds an arm without changing callers.

**The sheet** (`docs/ShareSheet.tsx`, on `@ccrc/ui`'s `Sheet`; amended 2026-11-02; Share). Decision 1: Share always opens it. It shows the URL and the notes, with two buttons:
- **Share…** appears only when Web Share is usable. It calls `navigator.share({url, title, text})` synchronously in its click, with no `await` before it (M4.SH4). `AbortError` does nothing. Any other rejection shows an inline notice and leaves Copy link.
- **Copy link** calls `copyText(url)`. That is `docs/share.ts`'s one clipboard writer under `pwa/src/docs`, shared with the truth line's "copy commit". If it fails, a read-only field holds the URL, selected.
- **The access note shows on every sheet that has a slug** (decision 8): "Opens on GitHub (<slug>). People without access see GitHub's 404." It shows with a link and with every refusal except `no-github-origin` and `bad-slug`, which have no usable slug to name. ccrc makes no GitHub call (`gh` is deliberately not whitelisted), so it cannot know whether a repository is public.
- A desktop browser without Web Share gets the same sheet, with Copy link only.

**What Share sends, by page.** This is the operator's 2026-10-07 drafts ruling. `mode` is `default` iff `page.ref === null`. An entry is **admitted** iff `mode === 'ref' && admitDraft(e, tree.drafts)`. `view = entryView(e, drafts, mode)`. The labels in the notes are the closed labels of §4.17.

| Page | Link | Note |
|---|---|---|
| A leaf that opens committed: the default view, or a ref view where the entry is not admitted | `/blob/<C>/<path>` | none |
| `view=committed` on an admitted entry | `/blob/<C>/<path>` | `view-committed`: "Uncommitted changes in <label> are not included." |
| `opens === 'draft'`, with a committed side | the committed permalink at C | `drafts-excluded`: "Drafts are not included: the link opens the committed version at <short C>; <label> has uncommitted changes to this doc." |
| `opens === 'draft'`, a new file (`fp` set) | none (`new-draft`) | its refusal sentence, below |
| `opens === 'none'`, a withheld new file | none (`new-withheld`) | its refusal sentence, below |
| Admitted, but the leaf opens committed (`deleted`, `typechange`, withheld) | the permalink | `admitted-committed`: "<ENTRY_BADGE_TEXT> in <label>; the link opens the committed version." |
| An `html` leaf | the permalink | `html-source`: "GitHub shows this page as source." From W6, it adds: "Export makes a viewable copy." |
| A file answer with `onRef === 'not-contained'` | the permalink | `onRef-not-contained`: "Commit <short> is no longer on <served>; GitHub may stop serving it." |
| A file answer with `onRef === 'unmeasured'` | the permalink | `onRef-unmeasured`: "Docs could not tell whether <short> is still on <served>." |
| Section, directory or project | `/tree/<C>/<path>`, or `/tree/<C>` for the project | in a ref view with drafts, `dir-drafts`: "<k> uncommitted docs here are not included.", and for one draft "1 uncommitted doc here is not included." (amended 2026-11-02; Share) |

Every sheet that has a slug also carries the `access` note, above.

**Refusals** (`SHARE_SENTENCE`, exhaustive over `ShareRefusal`):

| Why | Sentence |
|---|---|
| `no-github-origin` | "No GitHub link for this project. Export makes a file you can send." |
| `bad-slug` | the same sentence, under its own key |
| `bad-target` | "Docs could not build a GitHub link for this page. Export makes a file you can send." |
| `not-on-origin` | "Commit <short> is not on origin; push it to share." The truth line already gives the relation |
| `unmeasured` | "Docs could not measure whether origin has <short>; Refresh, then share." |
| `new-draft` | "Not committed yet, so GitHub has nothing to show. Export makes a file you can send." |
| `new-withheld` | "Not committed yet, and Docs did not read it (<WITHHELD_SENTENCE>); nothing to share or export." |
| `version-unmeasured` | "Docs cannot tell whether origin has <short>, so it gives no link to this version. Export makes a file you can send." (amended 2026-11-16; W5b-2) |

Where Export is not offered (section, directory and project pages, and leaves of §4.17's excluded kinds), the clause "Export makes a file you can send" is left out.

**When Share is not offered.** Share is hidden while the tree slot is not `ok`. It is disabled, reading "Updating to <short>…", while the opened pin differs from `pinFor(tree, page)`. It is absent on the index and in `frame=full`. Amended 2026-11-02 (Share, deviation 7773): a leaf whose file slot has settled without an answer it can show (a failed, changing or too-large read, or a refusal in the client) shows no bytes, so for Share it is ready at `pinFor(tree, page)`'s pin, as a failed raster image settles Share (§4.3 item 5). An `ok` slot keeps the same-pin rule, and Export keeps it everywhere: it needs bytes.

### 4.17 Export (amended 2026-10-13; W5 for Markdown, text and images, W6 for mockups)

Export saves one self-contained HTML file: the leaf as shown, plus its provenance. It is offered on leaf pages only (decision 6). Download stays the way to send a file's original bytes (§5.4). Export makes no docs request, and writes nothing on the server or in the repository (goal 3).

**Export waits for W5h** (amended 2026-10-15; W5h; operator, 2026-10-15). W5h moves highlighting off the main thread, into a highlight worker (§4.10). Export ships after W5h-a, which carries the store and its contract, and does not wait for W5h-b; Share (§4.16) does not wait at all. Export takes its colouring from the page's highlight store, by peek only, so it makes zero highlight.js calls and needs no worker (**Highlighting**, below).

```mermaid
sequenceDiagram
  participant U as Operator
  participant H as Leaf actions and ExportSheet
  participant B as DocMarkdown and DocImage
  participant X as Export builder
  participant O as objectUrls
  U->>H: tap Export
  H->>B: settled outcome for the opened pin, its settled highlight store from HighlighterContext, and ExportAssets
  B-->>H: detached tree, its URL map, the page's highlight results, image bytes already held
  Note over B,X: no docs request, no re-parse, no highlighting, no live-DOM read
  H->>X: buildExport with body, provenance and assets
  X->>X: React shell and body through renderToStaticMarkup
  X->>X: links through resolveDocRef and githubPermalink
  X->>X: images to data URIs within 10 MiB
  X-->>H: bytes, size, notes, placeholders
  H-->>U: sheet with filename, size, provenance preview, notes, Save
  U->>H: tap Save
  H->>O: saveBytes called synchronously in the click
  O-->>U: octet-stream file named .html
```
*Figure 2. Export is two-phase: build from what the visit already holds, then a synchronous Save. No request reaches the server. What the visit holds includes the page's settled highlight store, which the build reads by peek only (amended 2026-10-15; W5h).*

**When it is offered.** On a leaf, once three things hold: the tree and file slots are `ok` (for a raster leaf, the image is loaded, §4.3); the opened pin equals `pinFor(tree, page)`; and the body is ready, which for Markdown means a settled outcome for that pin's text (§4.10) and a settled page highlight store, for `text` means a settled store for its one block (amended 2026-10-15; W5h), and for `html` (W6) means the plan is done (§5.6.9). On a phone's row the disabled words below are the Export icon's accessible name and a line in Page details, and on the one bar they are the words of the panel's Export button (amended 2026-11-10; the phone header, D-7955). Otherwise:

| Case | Export |
|---|---|
| The tree slot is not `ok` | hidden |
| The opened pin differs from `pinFor(tree, page)` | disabled: "Updating to <short>…" |
| The parse is pending, or the outcome answers another text | disabled: "Formatting…" |
| Highlighting is pending: the page's highlight store, or a `text` leaf's one-block store, has not settled (amended 2026-10-15; W5h) | disabled: "Highlighting…". The page ceilings (`HIGHLIGHT_PAGE_WORKER_MS`, `HIGHLIGHT_PAGE_MAX_TIMEOUTS`; §4.10) bound the wait: past either, every block not yet answered is skipped, and the store settles |
| The render gate is waiting for a choice | disabled: "Choose Format or Show as text first" |
| A withheld new file (`opens === 'none'`) | not offered: there are no bytes |
| Class `other` | not offered: Download |
| Class `html` | offered from W6 (§5.6.9); not offered in W5 |
| Class `html` (W6), the auto-render gate waiting for its tap | disabled: "Render the mockup first" |
| Class `html` (W6), the parse or the plan not done | disabled: "Preparing…" |
| Class `html` (W6), assets still loading | offered: Export waits up to `DOCS_EXPORT_IMAGE_WAIT_MS`, then uses placeholders |
| Class `html` (W6), the pre-scan refuses the page | offered: the source as `<pre>` text, with a note (§5.6.9 step 1) |

**What the file holds, by content class.**

| Class | Body |
|---|---|
| `markdown` | the settled tree, rendered with `EXPORT_COMPONENTS`. Any other outcome (refused, `too-deep`, `too-wide`, `threw`, `timeout`, the worker words, Show as text) becomes `<pre>` text with the reader's own note |
| `text` | `<pre>` text, coloured exactly as the page shows it: the leaf's one-block highlight store, read by peek, under the same 64 Ki-character block cap (amended 2026-10-15; W5h). The export never highlights it again |
| `raster`, `svg` | exactly one `img`, whose `src` is a `data:image/` URL of the bytes the page shows. An SVG is never inlined as markup |
| `html` | W6: §5.6.9 |
| `other` | not offered |

**Built as React, never as strings.** `buildExport` (`docs/export/buildExport.tsx`) builds one React element, `<html>`, renders it with `renderToStaticMarkup`, and returns `ExportResult`: the bytes, their size, the notes and the placeholders. The element never leaves that file (M4.EX16).
- **The doctype.** `renderToStaticMarkup` writes no doctype, and a top-level file without one opens in quirks mode. One named constant, `EXPORT_PREFIX`, which is `<!doctype html>`, is joined to the rendered markup in exactly one place, `buildExport`.
- **The head:** `meta charset`, then the CSP meta, then `<title>`, the `ccrc:*` metas and one `<style>`. React 19's server renderer hoists `<meta>` and `<title>` and can reorder them, and nobody has measured what `renderToStaticMarkup` does with a whole `<html>`. That is a W5 measurement. If React moves either meta, the charset and CSP metas move into `EXPORT_PREFIX`, after the doctype and built from constants only, and M4.EX1 still pins their order in the parsed file.
- **The stylesheet's text.** `EXPORT_CSS` enters the one `<style>` as its text child. Whether React 19 writes that child unescaped (the CSS holds `>`, quotes and `&`) is part of the same W5 measurement. If React escapes it, the one allowed exception is `dangerouslySetInnerHTML={{__html: EXPORT_CSS}}` on that `<style>` in `buildExport.tsx`. `EXPORT_CSS` is a build-time constant, and a test asserts it holds no `</style`.
- **The body:** the banner, then the provenance, then the content.
- **Escaping.** React escapes every interpolated value: the title, the labels and the sentences. A Markdown export is therefore inert by construction, and there is no string-level strip pass.
- **The scan** (M4.EX2) covers `docs/export/**`, `docs/ExportSheet.tsx`, `docs/share.ts`, `docs/ShareSheet.tsx` and, from W6, `docs/mockup/exportMockup.ts`. They hold no `dangerouslySetInnerHTML` (apart from the one `<style>` exception, if it is taken), no assignment to `innerHTML` or `outerHTML`, no `insertAdjacentHTML` and no `document.write`. They hold no string or template literal that begins with `<` followed by a letter, `/` or `!`, apart from `EXPORT_PREFIX`. Highlighted code reaches an export only through the highlight component the page uses. At `28cb18d53` that is `lib/markdown.tsx`'s code component, whose `dangerouslySetInnerHTML` of highlight.js's escaped output is the one such call in `pwa/src`. There is never a second one under `docs/export/`.
- **The sink from W5h** (amended 2026-10-15; W5h). The sentence above stays true, and M4.EX2 holds unchanged. The one highlight sink in `pwa/src` is still `lib/markdown.tsx`'s code component; the `<style>` exception above, if Export takes it, is the only other `dangerouslySetInnerHTML`. From W5h it inserts the highlight worker's HTML, taken from the page's store, and only after §4.10's strict main-thread check accepts it; a result the check refuses stays plain text. Export's static `pre` renders its code through a component exported from `lib/markdown.tsx`, never through a sink of its own.
- **Loading.** `react-dom/server` is loaded with a dynamic `import()` on the first Export, so it stays out of the main chunk. The service worker still precaches it: `globPatterns` takes every `js` file, and there are no `globIgnores`. Its size is a W5 measurement.

**The body** reuses what `DocMarkdown` already holds: the detached tree and its `DetachedUrls` map (§4.10, §4.11). It is rendered with `renderHast(tree, {components: EXPORT_COMPONENTS})`. `EXPORT_COMPONENTS` is `DOC_COMPONENTS` with four overrides:
- `a`: the link table below;
- `img`: images from `ExportAssets`;
- a static `pre`, with no copy button, whose code takes its colouring from the page's highlight store by peek only (amended 2026-10-15; W5h). It no longer reads the highlight decision `detachUrls` recorded, because from W5h the store decides (§4.10);
- table wrappers without the scroll control.

The docs profile's `<br>` (the 2026-10-12 spec's A16, also in W5) passes through as a real `br`.

**Highlighting** (amended 2026-10-15; W5h). Export colours code exactly as the page does, from the page's results, and never highlights anything itself.

| Rule | What it means |
|---|---|
| Peek only | The static `pre` reads the page's highlight store (§4.10) with `peek`, and never calls `request`. The store's server snapshot, which `renderToStaticMarkup` reads, is that same peek. So Export makes zero highlight.js calls, posts no job to `docsHighlighter`, and inserts only strings the page already capped and checked |
| Settled first | Export is offered only once the store is settled: every block it was seeded with has an answer, coloured, plain or skipped. A block that can never be requested is not seeded (§4.10). Until then it reads "Highlighting…" (the case table above), and the page ceilings bound that wait. Where no `Worker` exists, every block is plain at once, and the store settles at once |
| Text leaves | A `text` export reads the leaf's one-block store the same way, so it carries the page's result |
| Over 10 MiB | When the body alone is over `DOCS_EXPORT_MAX_BYTES`, the body is rendered again with an empty store, so every block is plain (**Size**, below). That second render makes no highlight call either |
| Said in the provenance | When any block is left plain, the provenance counts the blocks by class: over the block cap (`MD_HIGHLIGHT_BLOCK_MAX_CHARS`); past a page ceiling (`DOCS_HIGHLIGHT_PAGE_MAX_CHARS`, `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS`, `HIGHLIGHT_PAGE_WORKER_MS` or `HIGHLIGHT_PAGE_MAX_TIMEOUTS`); timed out (`HIGHLIGHT_BLOCK_DEADLINE_MS`, after the line-by-line retry); output too large (`MD_HIGHLIGHT_MAX_HTML_CHARS`, after the same retry); failed, one class for the worker's failures (`worker-failed`, `threw`) and the main-thread check's structural refusals of its HTML (a form, an entity, the balance; its two length re-checks count as output too large and past a page ceiling, §4.10); no worker; and, while W5 part 1's bounds stand, refused by part 1's bounds, one class for its word, line and whitespace bounds, its per-grammar block caps and its scan and markdown page budgets. That last class's word is `part1-bounds`. Export carries it only if it merges before W5h-b, and W5h-b deletes it with the bounds (M4.H23). When the over-10-MiB path dropped colouring, it says that instead. A block the line-by-line retry coloured counts as coloured, and one whose retry failed counts under its first failure's class. A block with no registered grammar is not counted, because nothing would colour it (coordinator, 2026-10-15) |
| Closed words | `EXPORT_PLAIN_SENTENCE: Record<ExportPlain, string>` names each class, never a block or its content, and has no `{field}` placeholder; the count beside it is a number. The plan lists the words (M4.EX18) |
| No highlighter in the closure | `buildExport`'s import closure imports neither highlight worker module nor highlight.js (M4.EX17) |

So an export never differs silently from the page, and its bytes never depend on when the reader tapped.

**The main-thread cost** (amended 2026-10-15; W5h). The build runs synchronously on the main thread, through the same `SHARED_COMPONENTS` as the page. So it meets the three costs W4 carried to W5, which W5 bounds in those components (§4.10; coordinator, 2026-10-13):
- highlight.js is quadratic on one long identifier run (W4's r10);
- `keystrokeParts`' split is quadratic on a long run of whitespace (r11);
- the keystroke cap is per span, which lets about 204 850 elements through from a 205 KB message (review 2-2).

From W5h, the first no longer reaches Export: highlight.js is not in the main thread's import closure, and the build only reads the page's highlight results (**Highlighting**, above). The other two stay bounded in the components.

Export is offered only after the page has drawn the same tree with the same components, so a build repeats, as a string, work the page has already done once. So it is bounded by whatever bounds the page, and by nothing more. W5's bounds on those three costs therefore bound the page and Export alike, and chat as well. W5 measures and states each bound's value in its plan (§4.10). W5 also measures the build's time, with those bounds in place, at `DOCS_MAX_RENDER_ELEMENTS` and at a 10 MiB output on desktop Chromium, and records it in its plan. A time over the parse budget goes to the operator as a W5 finding. The sheet shows "Building…" in the meantime. That measurement belongs to Export's run, after W5h-a, and is taken with the page's highlight store settled (amended 2026-10-15; W5h).

**CSP.** `DOCS_EXPORT_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline' data:; font-src data:; base-uri 'none'; form-action 'none'"`.
- It lives in `docs/export/policy.ts`, beside the export limits. That follows `MOCKUP_CSP`'s precedent: a PWA policy lives in the PWA, not in `shared/`.
- It has no `script-src`, so scripts fall back to `'none'`.
- It is the first child of `<head>` after `meta charset` (M4.EX1).
- `font-src data:` serves a mockup's inlined fonts (§5.6.9). A Markdown export uses system fonts only (`tokens.css` declares no `@font-face`).

**Stylesheet and theme.** `EXPORT_CSS` is the three `?inline` stylesheets of §4.14 in one `<style>`. `tokens.css` is dark-first (`:root`), with a `[data-theme='light']` block and no `prefers-color-scheme` block. `lib/theme.ts` sets `data-theme="light"` for light, and removes the attribute for dark. The export does the same with the exporter's resolved theme (decision 12): `<html data-theme="light">`, or no attribute. The recipient sees what the sender saw, and no colour is typed or transformed twice. The content is `<article class="doc-body msg-assist">`.

**Images: bytes already in memory, never fetched** (decision 3).
- **Source.** Each `img` takes its bytes from the leaf's `ExportAssets` (§4.3), chosen by `imagePinFor` (§4.11). A raster becomes `data:<mime>;base64,…`, with the MIME from `DOCS_RASTER_TYPES`, never from `Blob.type`. An SVG keeps the `data:` string the page shows.
- **Waiting.** An image still loading is awaited up to `DOCS_EXPORT_IMAGE_WAIT_MS` (10 000), and then becomes a placeholder.
- **Placeholders.** Deferred images (past `DOCS_MAX_IMAGES_PER_PAGE`), refused, failed and external images become placeholders. When any is deferred, the sheet says "<k> images not loaded; tap Load image first."
- **Placeholder text is closed.** `EXPORT_MISSING_SENTENCE: Record<ExportMissing, string>` has no `{field}` placeholder (§4.7, M4.EX5). Each word names a class of missing image, never an instance. The plan lists the words.
- **Drafts.** A draft image carries a "draft" caption.

The export limits live in `docs/export/policy.ts`, not in `lib/markdownLimits.ts`. That file's rule covers render limits, and these are limits on a saved file.

**Links** (`EXPORT_COMPONENTS.a`; C is the commit the leaf opened, §4.16). When C is not the listing's commit (a version page's, rich-docs G6, unless its `at` is the listing's own commit), `githubPermalink`, which judges only the served ref's tip, cannot vouch for it, so there the `doc` and `repo` rows give an inert span with `version-unmeasured`'s sentence (amended 2026-11-16; W5b-2):

| Resolution (`resolveDocRef`) | In the file |
|---|---|
| `doc`, target in `tree.entries` with a committed file or exec side | `githubPermalink` at C: `<a href rel="noopener noreferrer">`, or an inert span when it refuses |
| `doc`, target absent from the listing, or not committed | an inert span: "not in this listing at <short C>" |
| `repo` | `githubPermalink` with `{kind: 'repo', repoPath}` |
| `fragment` | kept (`href="#…"`) |
| `external` http(s) or mailto | `href`, with `target="_blank" rel="noopener noreferrer"` |
| refused, or self-contained | the reader's inert span, with no `href` |

**Provenance.** A block after the banner and before the content holds these facts. The same facts are written as `ccrc:*` metas, beside a `generator` meta reading `ccrc-docs-export/1`.
- the project and the repo path;
- `ref.served` and its `VIA_SENTENCE`;
- the full commit, and the permalink or the reason there is none;
- the source: committed, `view=committed`, or a draft with its badge;
- the time it was exported (ISO 8601, UTC) and the build version;
- notes: `onRef`, drafts not included, and how many images are not included;
- colouring (amended 2026-10-15; W5h): how many code blocks were left plain, by class, or that colouring was dropped to fit 10 MiB (**Highlighting**, above). Nothing is said when every block was coloured.

The worktree label is **closed**: "main checkout", "workspace <last segment>" (class `workspace` only), or "another worktree". It never carries other path segments, the absolute path, a host, the origin, a session id or a user name. That is deliberately less than the truth line shows (§4.5 gives the last two segments, and the full path in `title`): the truth line stays in the operator's browser, and the file may travel. So M4.T7's one-badge rule covers the badge text, not this label. The sheet previews all these facts before Save, because they leave with the file (goal 4).

**Drafts** (§0 `share-drafts`; the inputs are those of §4.16's table):

| View | Export |
|---|---|
| Default view, with a hint or without | committed, no banner |
| Ref view, entry not admitted | committed |
| `opens === 'draft'`, with or without a committed side | the draft, under the banner; the filename ends `-draft` |
| `opens === 'none'`, a withheld new file | not offered |
| Admitted, but the leaf opens committed (`deleted`, `typechange`, withheld) | committed, with the note "<ENTRY_BADGE_TEXT> in <label>; not included" |
| `view=committed` on an admitted entry | committed, with the same note |

**The banner** is the first child of `<body>`. For a mockup it is wrapper chrome, outside the frame (§5.6.9).

> **Draft, not committed.** This copy includes uncommitted changes from <closed label> on <drafts.branch>. Based on commit <full C> (<ref.served>). It is not on GitHub. Content fingerprint sha256:<first 12 hex of fp>. Read <time>.

- **Images.** It adds "It embeds <k> uncommitted images." when any image is a draft.
- **The branch is never null here.** A holder always holds a named branch, so `drafts.branch` is set. The carried `branch: null`, which covers both a detached HEAD and an unmeasured read, never reaches this sentence.
- **It matches the screen.** Export uses the bytes pinned by `fp`, and is disabled while the opened pin differs from `pinFor`. So the banner's C and fp are exactly what was on screen, and a later `draft-changed` never alters a file already saved.

**Filename** (`docs/export/filename.ts`): `<project>_<section>_<path with '/' as '__'>_<short8>[-draft].html`. It uses only `[A-Za-z0-9._-]`; any other character becomes `-`. It is at most 150 characters, and the path part is cut first.

**Size** (decision 4): `DOCS_EXPORT_MAX_BYTES` = 10 MiB of output, in `docs/export/policy.ts`.
- Images are inlined in document order while the file fits. Later ones become placeholders.
- The body is never cut. If the body alone is over, highlighting is dropped: the body is rendered again with an empty highlight store, so every block is plain, and the provenance says colouring was dropped (amended 2026-10-15; W5h). If it is still over, the sheet says "Too large to export; use Download."
- **A mockup export** (W6, §5.6.9) counts the final file: its inner document escaped into the wrapper's `srcdoc` attribute, where each `"` and `&` grows, plus the wrapper's chrome. Inlined assets are kept in DOM order while that file fits, and later ones become placeholders, each listed in the sheet and the provenance. If the stripped page with no assets is still over, the sheet says "Too large to export; use Download."
- E4 measured up to 11.2 M characters of `data:` rendering in an in-app srcdoc, on desktop Chromium. How a recipient's browser opens a 10 MiB file is not measured, and nothing schedules it; the cap stays at 10 MiB until a measurement says otherwise.

**Save** (decision 7). The sheet's **Save <filename> (<size>)** button calls `downloadExport(result)` synchronously in its click, with no `await` before it (M4.EX13). That calls `saveBytes(name, bytes)` (§5.4): an octet-stream blob, clicked through `<a download>`, never a `text/html` blob (E6). Contingency `export-share-file`: if W6's phone pass finds that Save does not land a usable file from an installed iOS app, the same synchronous click calls `navigator.share({files})`, from `docs/objectUrls.ts` (§5.4, M4.SH7).

**Failures and limits:**

| Case | Behaviour |
|---|---|
| The lazy `react-dom/server` chunk fails to load | "Export could not start ({error.name})", with Retry |
| The build throws | "Export failed ({error.name})". The page is untouched: the build renders nothing into the page, so no `RenderBoundary` is involved |
| An image still loading | awaited up to 10 s, then a placeholder |
| Over 10 MiB | later images become placeholders. If the body alone is over: highlighting dropped (an empty store, said in the provenance; amended 2026-10-15; W5h), then "Too large to export; use Download." |
| No `Worker` (amended 2026-10-15; W5h) | every block is plain, the store settles at once, and the provenance counts the blocks under "no worker" |
| A 401 while an image is awaited | the login overlay rises, because that fetch goes through the funnel; the image becomes a placeholder |
| Save from an installed iOS app lands no file | W6's phone pass; `export-share-file` |

The disabled states are in the "When it is offered" table above.

**What W5 and W6 must measure.** None of these is a fact yet.

| What | Wave | If it fails |
|---|---|---|
| `?inline` stylesheet imports build under the Tailwind plugin and run under vitest | W5, first export task | the plan records the alternative it chose before any export test lands |
| The build's main-thread time at `DOCS_MAX_RENDER_ELEMENTS` and at a 10 MiB output, and the size of `react-dom/server`'s chunk | W5 | recorded in the plan; a time over the parse budget goes to the operator as a W5 finding |
| The longest "Highlighting…" wait the page ceilings allow, on the operator's phone, through W5h's measurement page behind the session gate (amended 2026-10-15; W5h) | W5h (R19, §7.8) | stated in W5h-b's plan beside `HIGHLIGHT_PAGE_WORKER_MS` and `HIGHLIGHT_PAGE_MAX_TIMEOUTS`, derived from §4.10's sum for Export's longest wait at the measured values (R19 measures it at the provisional ones) (amended 2026-10-15; W5h). Export waits only for W5h-a, so until W5h-b lands, W5h-a's provisional ceilings bound the wait |
| React 19's `renderToStaticMarkup` over the export's `<html>`: the head order, and whether a `<style>` text child is written unescaped | W5, first export task | the metas move into `EXPORT_PREFIX`; `EXPORT_CSS` takes the one named `dangerouslySetInnerHTML` exception |
| The hostile export opened top-level from `file://` and from origin A with the session cookie set: no request reaches B or A's `/api/`. The construction-only build closes navigation too; the meta-only build closes every fetch-type channel, with navigation excluded by name (lab 3) (M5.B9) | W5 | a red required leg; W5 does not merge |
| Share…, Copy link and Save on iOS (including an installed app) and Android; Save never shows the export inside the app's own origin | W6's phone pass (§5.7) | `export-share-file` |
| How a recipient's browser opens a 10 MiB export | not scheduled | the cap stays at 10 MiB |

---

## §5 HTML mockups & how the file route sends bytes

**Summary.** The file route sends raw bytes only for a raster image whose bytes have been checked. Every other class gets a JSON envelope. Every docs response carries one fixed set of headers. A plugin-level hook applies them and also refuses any response type outside an allowlist. SVG is only ever an image, shown through `<img src="data:...">`.

An HTML mockup is never served from a URL. The PWA pre-scans its text and refuses a page that is too deep, has too many tags, open formatting elements or attributes on a tag, or puts markup inside foreign content (§5.6.2), without parsing it. Otherwise it:

- parses the page inertly;
- inlines its relative assets as `data:` URLs, fetched through the funnel under the asset rule;
- puts a CSP `<meta>` in front that cuts all network access;
- renders it in `<iframe srcdoc sandbox="">`, with scripts off until one tap turns them on.

The PWA shell carries `frame-src 'none'`. That closes the one channel the frame's own CSP cannot close: the frame navigating itself away.

A mockup Export (amended 2026-10-13; W6, §5.6.9) is a static snapshot in a saved file, never a URL. Its own CSP meta, a frame with an empty sandbox and the removal of its links keep it inert when it is opened top-level. It is saved as an octet-stream blob, never as an active type.

### 5.0 Measurements this section rests on

Chromium 153 headless (desktop), Fastify 5.10 through `inject`, and a census of the fleet's committed sections. Firefox, WebKit/iOS and Android Chrome are UNMEASURED throughout. File:line citations into this repo are as measured at `c62e22b9a`.

| Id | Measured | Result |
|---|---|---|
| lab 1-2 | `sandbox="allow-scripts"` (attribute or `CSP: sandbox allow-scripts` header) | Opaque origin; touching the parent, `document.cookie` or storage throws; its requests carry no Lax cookie. The sandboxed document's relative assets arrive without cookies |
| lab 3 | CSP `<meta>` first in a srcdoc | 0/27 exfil channels to A and B; script cannot remove, loosen or bypass it with `document.open/write`. **It does not close self-navigation**. A peer connection and the name lookup it makes were not among the channels measured; a scripted page can send by both (amended 2026-12-05; interactive pages design §1.3, T18; wave TW). |
| lab 4 | `blob:` URLs created by the parent | the sandboxed child cannot load them; it can load `data:` URLs |
| lab 6 | `<script src>` of A URLs whose body is valid JS, served as `text/plain`, `application/json` or `text/html`, from pages on A, B and C | without `nosniff`, the `text/plain` and `application/json` bodies execute on all three pages, cross-site C included; with `nosniff` none executes. The request reaches A in every case |
| lab 7 | Sandbox flags | each of `allow-same-origin`, `allow-popups(-to-escape-sandbox)`, `allow-top-navigation*` and `allow-forms` gives the frame a capability it must not have |
| lab 10 | A service worker on A at scope `/` with a navigation fallback | a sandboxed `srcdoc` child is not controlled by it (`navigator.serviceWorker` throws) and its requests go to the network; a sandboxed frame's navigation is never seen by the worker |
| E1 | Parent `frame-src 'none'` as a header **or** a `<meta>`, srcdoc child | The child renders and runs. Blocked: script navigation, `<meta refresh>`, navigation to A's `/api/...`, a link click. `frame-src 'self'` still lets it navigate to A's `/api/...` (without cookies, cross-site). With no parent CSP, all four reach their target. Desktop Chromium only: whether an exported mockup's frame renders in iOS Safari and desktop Firefox is a W6 manual row (§5.6.9; amended 2026-10-13) |
| E3 | `MOCKUP_CSP` (5.6.4) with `data:` assets | png, SVG-in-img, css, ttf font, classic script, module script and import-mapped `data:` module all work; the SVG's own script does not run; an unrewritten relative `<img>` makes 0 requests; **0/27 to A and to B**. A peer connection and the name lookup it makes were not among the channels measured; a scripted page can send by both (amended 2026-12-05; interactive pages design §1.3, T18; wave TW). |
| E4 | 1, 4 and 8 MiB PNG as `data:` in a srcdoc (up to 11.2 M chars) | rendered in 0.18, 1.24 and 1.35 s |
| E5 | Link clicks under parent `frame-src 'none'` | With no guard, any click kills the frame (srcdoc resolves `#x` against the parent URL). With the capture-phase guard the frame survives and fragment links scroll |
| E6 | SVG as `data:` and as `blob:` in the PWA's own `<img>`, then opened top-level | In `<img>` both paint, with 0 requests and no script. Top-level `data:` is opaque-origin. **Top-level `blob:image/svg+xml` runs as origin A, and its fetch carries the session cookie.** An `application/octet-stream` blob downloads |
| E7 | `Cross-Origin-Resource-Policy: same-origin` on a raster | A paints it; B (same-site) and C get width 0, but the requests still reach A, and B's request carries the cookie |
| E8 | An `image/png` response whose body is SVG with script, opened top-level | no script runs |
| E9 | Mockup CSP extended with exactly origin B | B's script runs; A and the unlisted C stay at 0/27; B gets no fetch, XHR, beacon, WebSocket or EventSource channel; no cookie anywhere. A peer connection and the name lookup it makes were not among the channels measured; a scripted page can send by both (amended 2026-12-05; interactive pages design §1.3, T18; wave TW). |
| E10 | 3 s busy loop in a sandboxed srcdoc | the parent's 50 ms interval gap is at most 52 ms on desktop Chromium; mobile UNMEASURED |
| E11 | A blocked navigation | a second iframe `load` event fires |
| E12 | `DOMParser('text/html')` of hostile HTML | 0 requests, no handler or script runs, no refresh |
| E13 | `DOMParser('text/html')` of deeply nested `<div>`s on the main thread | **660 KiB froze the whole console about 14 s.** Cost grows faster than size and is spent inside the native parse, which cannot be aborted. A flat 2 MiB page of short elements parses in 66 ms, so no byte gate can bound this |
| F1 | Fastify encapsulated `onSend` | runs on the gate's 401/403 for plugin routes; replaces a `text/html` reply with a 500 JSON; forces `no-store` on a 404 that set `immutable`; runs on the default 500; does not run on unmatched paths or non-plugin routes |
| K1 | The four sections at each origin default branch (one reader's snapshot, 2026-09-29) | 1 012 md, **3 html** (17, 62, 119 KB), 1 png, 1 json, 3 py, 1 sql, **0 svg**. Of the 3 html: one is self-contained, one loads a hosted font stylesheet, and one draws charts with a library from a CDN and loads hosted fonts too. On disk only: an uncommitted 3D viewer with import maps and `.glb` files up to 39.6 MB, over every cap. Amended 2026-10-13: HTML specs have been committed since this snapshot. This repository's one, measured at `28cb18d53`, is 157 020 bytes: 5 394 tags by the pre-scan's rule, depth 12, one inline `import(` of a CDN module, and no `script[src]` |

jsdom has no CSP, no sandbox and no srcdoc browsing context. Every claim about **effect** is therefore pinned by the real-browser leg (5.7). The jsdom and `inject` rows pin the artefacts that the browser rows run. Export (amended 2026-10-13) rests on E1, E4, E5 and E6. The rows it still needs are M5.B9 to M5.B11 (§5.8) and the manual rows of §5.7.

### 5.1 Content classes and the raster table (L0, `shared/docs.ts`)

```ts
export type DocContentClass = 'markdown' | 'raster' | 'svg' | 'html' | 'text' | 'other';
export const DOC_CONTENT_CLASS_BY_EXT = {
  md: 'markdown', markdown: 'markdown',
  png: 'raster', jpg: 'raster', jpeg: 'raster', gif: 'raster', webp: 'raster',
  svg: 'svg', html: 'html', htm: 'html',
  txt: 'text', json: 'text', yaml: 'text', yml: 'text', toml: 'text', csv: 'text', tsv: 'text', log: 'text',
  ts: 'text', tsx: 'text', js: 'text', mjs: 'text', cjs: 'text', css: 'text', py: 'text', sh: 'text',
  sql: 'text', diff: 'text', patch: 'text', xml: 'text', xsl: 'text', xhtml: 'text',
} as const satisfies Record<string, DocContentClass>;
export function contentClass(path: string): DocContentClass;

export const DOCS_RASTER_TYPES = {
  png:  { mime: 'image/png',  magic: [[{ at: 0, bytes: [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a] }]] },
  jpeg: { mime: 'image/jpeg', magic: [[{ at: 0, bytes: [0xff,0xd8,0xff] }]] },
  gif:  { mime: 'image/gif',  magic: [[{ at: 0, bytes: [0x47,0x49,0x46,0x38,0x37,0x61] }], [{ at: 0, bytes: [0x47,0x49,0x46,0x38,0x39,0x61] }]] },
  webp: { mime: 'image/webp', magic: [[{ at: 0, bytes: [0x52,0x49,0x46,0x46] }, { at: 8, bytes: [0x57,0x45,0x42,0x50] }]] },
} as const;
export type RasterType = keyof typeof DOCS_RASTER_TYPES;
export type RasterMime = (typeof DOCS_RASTER_TYPES)[RasterType]['mime'];
export const DOCS_RASTER_EXT: Record<'png' | 'jpg' | 'jpeg' | 'gif' | 'webp', RasterType> =
  { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp' };
export function sniffRaster(declared: RasterType, bytes: Uint8Array): 'match' | 'mismatch';
```

- **Extension rule.** The extension is the text after the last `.` of the final path component. It is lowered ASCII-only (`A-Z` to `a-z`, never `toLowerCase()`) and must be 1-10 characters of `a-z 0-9`. Otherwise, or for a dotfile such as `.png`, the class is `other`.
- **Text, never a document.** `xml`, `xsl` and `xhtml` are **text**: rendered as source, never as a document. `pdf`, `mht`, `svgz`, fonts and anything unlisted are `other` (download only).
- **SVG is its own class.** In image mode it never runs script (E3, E6). That is strictly stronger than a frame whose scripts a tap can enable.
- **One table for both sides.** `contentClass` lives in L0, so the PWA picks its renderer from the same table the server uses to pick the representation. `server/src/docs/policy.ts` imports it and holds no copy.
- **Declared type must match the bytes.** A `.png` holding JPEG bytes is a `mismatch`: under `nosniff`, the declared type must be true of the bytes. `CLIP_MIME` (`server.ts:162-164`) stays where it is.

### 5.2 `GET /api/docs/:project/file`: two representations

§3 owns the query grammar and the `DocsFileResponse` envelope. The representation depends on `contentClass(pin.path)` alone.

Handler (`server/src/docs/routes.ts`; decisions in L1, the read in L3, the reply in L4):

1. Validate the pin (§3.4).
2. Set `cls = contentClass(pin.path)` and `cap = DOCS_CLASS_CAP[cls]` (§6.1).
3. Read: `r = await lanes.read(() => reader.show(pin, cap))`.
4. **Failure:** `reply.code(DOCS_FAILURE_HTTP[w]).send({ok:false, failure:w, ...context})`.
5. **`cls === 'raster'`:**
   - `t = DOCS_RASTER_EXT[ext]`, and `bytes` is the decoded show bytes (their `sha256` already checked, §2 (b) check 8).
   - If `rasterVerdict(t, bytes)` (L1, wraps `sniffRaster`) is `mismatch`: answer 422 `{ok:false, failure:'raster-mismatch', declared: t, size}` with no bytes.
   - Otherwise: `reply.code(200).type(DOCS_RASTER_TYPES[t].mime).header('cache-control', cacheControlFor(pin, cls)).send(Buffer.from(bytes))`.
6. **Every other class:** 200 `application/json; charset=utf-8` with `DocsFileResponse` and `cache-control: no-store`.

**`cacheControlFor(pin, cls)`** (L1) answers:

- `private, max-age=31536000, immutable` only for a committed pin of class raster, whose bytes are a pure function of `(commit, section, path)`;
- `no-store` for everything else.

JSON answers carry `onRef` and `from`, which are not a pure function of the URL: a force-push changes `onRef`. A year of browser caching would pin a stale banner. It replaces the approved "every committed file response immutable", as §2 (g)'s browser-cache rule already records.

Nothing on the docs routes ever sends `text/html`, `image/svg+xml`, any `*/xml`, `text/plain`, `application/octet-stream`, or a `Content-Disposition` header. 5.3 enforces that with a hook. The approved "octet-stream + attachment" option is done client-side (5.4).

### 5.3 Headers on every docs response (`server/src/docs/hooks.ts`, L4; values L0)

The header values live in `shared/docs.ts`, so the server hook and the browser leg use the same bytes:

```ts
export const DOCS_RESPONSE_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox; frame-ancestors 'none'";
export const DOCS_RESPONSE_HEADERS = {
  'x-content-type-options': 'nosniff',
  'content-security-policy': DOCS_RESPONSE_CSP,
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
} as const;
export const DOCS_ALLOWED_CONTENT_TYPES: readonly string[] =
  ['application/json; charset=utf-8', ...Object.values(DOCS_RASTER_TYPES).map((t) => t.mime)];
```

| Header | Why |
|---|---|
| `nosniff` | lab 6: without it, a `<script src>` of a JSON or text URL executes on any page that includes it, cross-site included; with it, none executes (the request still arrives) |
| CSP (approved string + `frame-ancestors 'none'`) | any top-level open of a docs URL is sandboxed; no docs URL is ever framed (mockups use srcdoc) |
| `Referrer-Policy: no-referrer` | the approved remedy from §2's adversarial review for unconstrained Markdown image and link URLs |
| CORP `same-origin` | E7: another origin's `<img>` of a docs raster paints nothing. The request still arrives, so §3.8's provenance guard remains the server-side wall |
| `Cache-Control` | 5.2 |

`installDocsResponsePolicy(app)` adds one `onSend` hook inside the docs plugin (§3.4):

```ts
app.addHook('onSend', async (_req, reply, payload) => {
  for (const [k, v] of Object.entries(DOCS_RESPONSE_HEADERS)) reply.header(k, v);
  const ct = String(reply.getHeader('content-type') ?? '');
  if (!DOCS_ALLOWED_CONTENT_TYPES.includes(ct)) {
    console.warn(`ccrc-server: docs response refused, content-type ${JSON.stringify(ct.slice(0, 80))}`);
    reply.removeHeader('content-length'); reply.removeHeader('content-disposition');
    reply.code(500).header('content-type', 'application/json; charset=utf-8').header('cache-control', 'no-store');
    return JSON.stringify({ ok: false, failure: 'response-type-refused' });
  }
  if (reply.statusCode !== 200 || reply.getHeader('cache-control') === undefined) reply.header('cache-control', 'no-store');
  return payload;
});
```

F1: the hook covers the gate's 401 and 403 on docs routes, and the default 500. It does not cover the root 404 for an unmatched `/api/docs/...` path, whose body is fixed JSON carrying no content.

These headers apply to docs routes only. The rest of the server gets a global baseline from a separate small PR after W3 (§7.6).

### 5.4 The PWA byte path (`pwa/src/lib/api.ts`, through `request`, so a 401 raises the overlay)

- **`docs.file(project, pin, signal) -> DocsFileAnswer`** serves every non-raster class. It refuses to be called for a raster path; that is an internal `wrong-representation` programming error.
- **`docs.raster(project, pin, signal) -> DocsRasterAnswer`** returns `{bytes: Uint8Array; mime: RasterMime}` or a failure. Two checks:
  - `res.headers.get('content-type')` must equal `DOCS_RASTER_TYPES[t].mime`, else the client word `unexpected-response {status, contentType}`;
  - `sniffRaster(t, bytes)` must match, else `raster-mismatch`.

  `mime` comes from the table, never from `Blob.type`.
- **Client-only words** live in `pwa/src/docs/failures.ts`: `unexpected-response` (also used for any error body that is not an envelope) and the slot states of §4.3.

**Object URLs.** `pwa/src/docs/objectUrls.ts` is the only `URL.createObjectURL` caller under `pwa/src/docs` and `pwa/src/lib/markdown*`:

- `rasterObjectUrl(bytes, mime)` builds `new Blob([bytes], {type: mime})`, and throws unless `mime` is one of the `DOCS_RASTER_TYPES` values.
- `downloadDocFile(project, pin, basename)` gets bytes through `docs.file` (or `docs.raster`) and builds `new Blob([bytes], {type: 'application/octet-stream'})` for **every** class. It clicks a detached `<a download>` and revokes the URL after 30 s. E6: an octet-stream blob downloads; it never renders.
- It **never** creates a `blob:` of `image/svg+xml`, `text/html` or any other active type. E6 measured the hazard: such a blob opened top-level is a same-origin document carrying the session.
- `saveBytes(name, bytes)` (amended 2026-10-13, W5) is the one save primitive. It builds `new Blob([bytes], {type: 'application/octet-stream'})`, clicks a detached `<a download=name>`, and revokes the URL after 30 s. `downloadDocFile` uses it.
- `downloadExport(result)` (amended 2026-10-13, W5) is the only consumer of the export builder's output (§4.17) at run time, and calls `saveBytes`; the builder's output also appears, as committed bytes built from committed inputs, in the review page's measurement fixture `pwa/generated/reviewLabFixture.ts` (generated, outside `pwa/src`), held to the builder by its test (R3's D-8766 later adds the upload) (amended 2026-11-25; draft review, X3, D-8767). An Export is therefore saved as `.html` by name, but typed octet-stream: it is never a `text/html` blob (E6, M5.17).
- **Activation.** The Save click calls `downloadExport` synchronously, with no `await` before it, so an installed iOS app keeps the click's user activation (M4.EX13). Whether Save then lands a usable file on iOS and Android is W6's phone pass (§5.7).
- **Contingency `export-share-file`.** If it does not, the same synchronous click calls `navigator.share({files})` instead, from `docs/objectUrls.ts`, beside `saveBytes`, which builds the `File`. Firing it adds exactly that file to M4.SH7's `navigator.share(` allowance, with its own planted control, and M4.EX13's spy covers the call.

### 5.5 SVG

- **In Markdown** (§4.11): `![](d.svg)` resolves to a pin. The PWA calls `docs.file` and renders `<img src="data:image/svg+xml;base64,...">`, never `blob:` and never `/api/`. E6: it paints, its script does not run, and its external references make no requests. Opened top-level, a `data:` SVG is opaque-origin.
- **Opened directly** (a leaf of class `svg`): the same `data:` image, fitted to the pane, with Source (the text renderer) and Download. No iframe and no scripted mode.
- **Inside a mockup:** inlined as `data:image/svg+xml` (E3).
- **Cap:** `DOCS_MAX_IMAGE_BYTES` (§6.1), checked against the listed size before any fetch when that size belongs to the exact pin. Otherwise ccd's class cap answers: on a version page (§4.11), and for a mockup asset reserved at its class cap (§5.6.3; amended 2026-11-16; C1, D-8659).

### 5.6 The HTML mockup viewer

#### 5.6.1 The frame (`pwa/src/docs/MockupFrame.tsx`)

```tsx
<iframe key={mode + nonce} className="docs-mockup-frame" title={`Mockup: ${path}`}
        sandbox={mode === 'scripted' ? MOCKUP_SANDBOX_SCRIPTED : MOCKUP_SANDBOX_STATIC}
        srcDoc={srcdoc} referrerPolicy="no-referrer" csp={csp} onLoad={countLoad} />
```

- **Sandbox tokens.** `MOCKUP_SANDBOX_STATIC = ''` and `MOCKUP_SANDBOX_SCRIPTED = 'allow-scripts'` (`pwa/src/docs/mockup/policy.ts`). The attribute is always present, because an absent `sandbox` means no sandbox. No other token is ever used (`allow-same-origin`, `allow-popups`, `allow-popups-to-escape-sandbox`, `allow-top-navigation*`, `allow-forms`, `allow-modals`, `allow-downloads`; lab 7). No `src`, `name`, `allow` or `allowfullscreen`.
- **`csp` attribute.** This is Chromium's embedded enforcement; other browsers ignore it. It always equals the srcdoc `<meta>` policy, produced by the same function.
- **No message channel in either direction.** The parent never calls `postMessage` and never listens for `message`. That makes lab 3's "self-navigate, then receive `postMessage('*')`" moot. A mockup Export's frame (amended 2026-10-13, §5.6.9) lives in the saved file, not in `MockupFrame`, and opens no channel either. Except the memory port of a scripted walls frame (interactive pages design §7.2, D-9367): one transferred port, still no window listener (amended 2026-12-07; wave M2b).

**The parent wall.** `pwa/index.html` gains the line below immediately after `<meta charset="UTF-8" />` (line 4), preceded by an HTML comment naming this section:

```html
<meta http-equiv="Content-Security-Policy" content="frame-src 'none'" />
```

- **It works like a header.** E1: a `<meta>` behaves exactly like a header. It keeps the srcdoc frame alive and blocks every self-navigation, including one to A's own `/api/...`, which `'self'` would allow (on a box with auth not armed, that is an unauthenticated GET).
- **It travels with the bundle.** It ships inside the bundle bytes, so it holds on every install lane and through the service worker's precached shell. It does not depend on whether the precache replays response headers.
- **Never widen it.** The PWA has no iframe today (grep of `pwa/src` and `pwa/index.html`). Widening this meta re-opens the mockup's navigation channel for whatever it admits.

#### 5.6.2 How the HTML reaches the frame

1. **Fetch and decode.** Page bytes come from `docs.file(pagePin)`, class `html`, decoded with `TextDecoder('utf-8', {fatal: false})`. Base64 or replacement characters show a "not UTF-8" chip. The mockup's own `<meta charset>` is irrelevant, because srcdoc is a string.
2. **Pre-scan** with `prescanMockup(text)`, described below. On a refusal the viewer stops here, with zero DOMParser calls.
3. **Auto-render gate.** A page over `MOCKUP_AUTO_RENDER_BYTES` (1 MiB) shows "Render mockup · N KiB" and waits for the tap.
4. **Parse.** `parseMockup` (`mockup/parse.ts`, the only `new DOMParser(` in `pwa/src`) calls `new DOMParser().parseFromString(text, 'text/html')`. This is inert (E12). Nodes are never adopted into the live document; they are read and re-serialised.
5. **Plan, fetch, rewrite.** `planMockup` (5.6.3) runs, then the asset fetch, then the rewrite.
6. **Build.** `buildSrcdoc(...) = metaFor(csp) + MOCKUP_CLICK_GUARD + '<!doctype html>' + doc.documentElement.outerHTML`. The meta comes first in the byte stream, before the author's doctype; lab 3 shows the policy then applies before any author byte. A srcdoc document is never in quirks mode. Amended 2026-11-16 (C1, D-8662): the build (`buildMockupSrcdoc`) holds its output to `MOCKUP_MAX_SRCDOC_CHARS`, the Budgets worst case (below). It inlines uses depth-first in document order, a stylesheet's children inside its own text first, while the output fits. A later use stays as written, its row `skipped:'over-budget'` like any skipped asset: the CSP blocks it and it is never fetched again, and no `data:` URL or document is ever cut. A page whose own serialization, CSP meta and guard included, already passes the cap is refused before anything is inlined (`too-large`, the word Export's sheet uses) and shown with Download, as §4.17's "Too large to export; use Download" is. A stylesheet inlines its own references only while their use depth stays within `MOCKUP_MAX_CSS_DEPTH`; a row no use within that depth reached is `unsupported:'css-depth'`. After the build every row agrees with the page.
7. **Set.** React sets `srcDoc`; nothing is spliced as a string into the PWA's own HTML.

**The pre-scan** (`pwa/src/docs/mockup/prescan.ts`; limits in `mockup/policy.ts`). It follows the same pattern as §4.10's `prescanMarkdown`. It is the only guard that runs before the native parse, which cannot be aborted (E13):

```ts
export const MOCKUP_MAX_DEPTH = 64;                      // amended 2026-11-16 (C1, D-8695): lowered from 256 after the merge queue's hosted runner read the gated shapes over 1 000 ms
export const MOCKUP_MAX_TAGS = 15_000;                  // re-derived by W6 after the next limit lands (decision 9): measured 2026-11-16 (C1), lowered from 20 000
export const MOCKUP_MAX_OPEN_FORMATTING = 16;            // amended 2026-10-13, W6: value fixed by W6's measurement (2026-11-16, C1) at 32; lowered to 16 (2026-11-16, C1, D-8695)
export const MOCKUP_MAX_ATTRIBUTES = 32;                 // amended 2026-11-16 (C1, D-8671): the most attributes on any one start tag, fixed by measurement at 64, lowered to 32 with D-8695
export type MockupPrescan =
  | { ok: true; depth: number; tags: number; formatting: number }
  | { ok: false; why: 'too-deep' | 'too-many-tags' | 'too-many-formatting' | 'foreign-markup' | 'too-many-attributes'; depth: number; tags: number; formatting: number };   // foreign-markup: amended 2026-11-16 (C1, D-8663); too-many-attributes: (C1, D-8671)
export function prescanMockup(text: string): MockupPrescan;
export function parseMockup(text: string): { ok: true; doc: Document; prescan: MockupPrescan } | { ok: false; prescan: MockupPrescan };
```

- **How it counts.** One O(n) pass over the raw text:
  - `tags` counts every start tag and every end tag: `<` or `</` followed by an ASCII letter.
  - `depth` is the length of a stack of open element names. A start tag pushes its name unless it is a void element (`area base br col embed hr img input link meta source track wbr`). Outside foreign content, an end tag pops only when its name is the stack's TOP entry; any other end tag changes nothing, `</body>`, `</html>` and `</form>` never pop, and omitted end tags therefore stay on the stack, up to the depth limit (amended 2026-11-16; C1, D-8661 as the operator authorised after the fifth bypass, ask 452). The scan never pops an element the parser keeps, because the parser's adoption agency stops after 8 rounds and any such gap leaves a reconstructed formatting element the scan no longer counts. Each entry carries its namespace (amended 2026-11-16; C1, D-8663, asks 448 and 450 to 454): `svg`, `math` and their foreign descendants are foreign, and the foreign entries are always one run on top of the stack that mirrors the parser's. A root `svg` or `math` is pushed only where the parser surely makes it (the refusals below cover the rest). A self-closed foreign element (the tokenizer's own self-closing flag; `<svg a=b/>` is not one) pushes nothing, because the parser pops it at once; a foreign void-named element that is not self-closed is pushed. A breakout tag (the parser's list; `font` only with a `color`, `face` or `size` attribute) pops the whole foreign run and is then pushed as HTML; `</p>` and `</br>` pop the same run and then run as HTML end tags. Any other end tag inside foreign content walks down the foreign run to the first entry with its name and pops through it, as the parser's foreign end-tag steps do; nothing in the foreign namespace lowers a formatting count.
  - It counts every tag everywhere: comments, attribute values and raw text count toward `tags`, so the tag count errs toward refusing. A tag pushes or pops only in markup (amended 2026-11-16; C1, D-8661). Comments (their abrupt ends `<!-->`, `<!--->` and `--!>` included), bogus comments and a tag's attributes are read exactly as the HTML tokenizer reads them, and the tags inside them push and pop nothing. A raw-text element's text (`script style xmp iframe noembed noframes textarea title plaintext`) is read as the tokenizer reads it, `script`'s escape states included: its tags count toward `tags` but push and pop nothing, and the opener's own end tag, where the tokenizer ends the text, pops it (amended 2026-11-16; C1, D-8661 as the operator authorised after a fourth bypass, ask 451). The parser's own implied elements and reconstructed clones are not modelled; M5.B8 measures the shapes they leave.
  - Every start tag's attributes are counted by the exact tokenizer, and a tag with more than `MOCKUP_MAX_ATTRIBUTES` refuses the page as `too-many-attributes`: the parser copies every attribute into each reconstructed or adoption-agency clone, so attributes cost what tags do (amended 2026-11-16; C1, D-8671; first 64, where the reconstruction worst case parsed in 389 ms in Chromium 156, a local reading of one run, then lowered to 32 with D-8695's depth and formatting limits; the browser leg's 1 000 ms median gate is what is enforced, and committed mockups carry at most 7).
  - It stops as soon as a limit is exceeded, or at the first start tag inside an HTML integration point of foreign content: svg `foreignObject`, `desc` or `title`, or MathML `mi`, `mo`, `mn`, `ms`, `mtext` or `annotation-xml`, refused as `foreign-markup` (amended 2026-11-16; C1, D-8663). Text inside one stays admitted. A raw-named element inside foreign content (`script style xmp iframe noembed noframes textarea plaintext title`; the svg `title` is also an integration point) holds text only: any `<` followed by a letter, `/`, `!` or `?` inside it refuses the page, except its own end tag, which pops it, and the exact opener `<![CDATA[`, read as text. A raw-text reading and a markup reading of it then agree. Any other `<![CDATA[` while a foreign entry is open refuses the page too, and so does a raw-text start tag while a `template` is open (the parser may ignore it there), both as `foreign-markup` (amended 2026-11-16; C1, D-8663, ask 452). So do, as `foreign-markup` (amended 2026-11-16; C1, D-8663, asks 453 and 454): a root `svg` or `math` start tag while an HTML `template` or `select` is open or after any `frameset` start tag, where the parser may ignore it; `</p>` or `</br>` while an integration point is open; and a foreign end tag whose walk reaches an HTML entry or the bottom of the stack, where the parser hands the tag to the HTML rules, which the scan does not follow.
  - Amended 2026-10-13 (W6): `formatting` counts open formatting elements, and the scan also stops on that limit (below).
- **The refusal.** "Too complex to render — shown as source", with the reason, the measured counts and the limits (for `foreign-markup`, that the page puts markup inside foreign content), the Source view and Download (amended 2026-11-16; C1, D-8663). There is no render-anyway control. `parseMockup` is the single call site, and it returns before constructing a parser.
- **The time budget.** W6 measures DOMParser in Chromium at the chosen thresholds, on the worst (deep) shape they admit. If that parse exceeds about 1 s, W6 lowers the thresholds. A lowered limit fails safe: a larger mockup shows as source and never freezes the console. M5.B8 then pins the budget in CI. W6 also records the depth and tag counts of the committed mockups (K1), counts only, to show the limits refuse none of them.
- **Caps on the page.** The html class cap is `DOCS_MAX_DOC_BYTES` (2 MiB), and the largest committed mockup is 119 KB (K1). The 1 MiB gate is about bytes only; the pre-scan is what bounds the parse. HTML specs committed since K1 are larger (K1's 2026-10-13 note: 157 KB, 5 394 tags). The pre-scan, not the byte gate, decides whether one renders.
- **Formatting reconstruction** (amended 2026-10-13; W6, decision 9).
  - **The shape.** An HTML parser reconstructs active formatting elements (`a`, `b`, `big`, `code`, `em`, `font`, `i`, `nobr`, `s`, `small`, `strike`, `strong`, `tt`, `u`). Take up to 255 `<b>` with distinct attributes opened inside a `<p>`, followed by many `<p>x</p>`. The parser clones those elements into every later paragraph, while the pre-scan's depth falls back at each `</p>` under the pop rule above.
  - **Status** (amended 2026-11-16; C1). Measured in Chromium 156 (completion plan Results, Task 5). At 20 000 tags the shape parsed in a median 37 to 78 ms with 16 open formatting elements and 119 to 234 ms with 32, the range being the box's load. `MOCKUP_MAX_OPEN_FORMATTING` was fixed at 32 (historical). At 20 000 tags the worst shape the limits admitted was misnested formatting (`<b><div></b>` repeated, the adoption agency), at a median 430 ms, so `MOCKUP_MAX_TAGS` was lowered to 15 000 for headroom. At the limits of v7 (depth 256, open formatting 32, attributes 64; historical), the slowest gated shapes in the completion plan's Results (C1) were the text-heavy page at 531 ms and reconstruction at 64 attributes at 389 ms, both local readings, and the merge queue's hosted runner read them at medians of 1 052 ms and 1 410 ms, over the gate. So D-8695 lowered `MOCKUP_MAX_DEPTH` to 64 and `MOCKUP_MAX_OPEN_FORMATTING` to 16, and D-8671's `MOCKUP_MAX_ATTRIBUTES` to 32, aiming at each gated shape at most 150 ms alone on the fleet box when quiet: reconstruction then read 108 ms and text-heavy 138 ms, every other gated shape at most 55 ms (local readings). What is enforced is the browser leg's 1 000 ms median gate on desktop Chromium 156 (M5.B8), unchanged; mobile engines are not measured. The cost: a page that omits end tags is refused sooner (32 open paragraphs in closed divs, or 21 lists whose items are left open), and the committed HTML docs keep at least 3.7x headroom on the lowered limits (depth 17 against 64, open formatting 2 against 16, attributes 7 against 32) and 2.7x on tags (5 394 against 15 000).
  - **What W6 does, strictly in this order.**
    1. It adds `MOCKUP_MAX_OPEN_FORMATTING`: a multiset of open formatting-element names, which only each element's own end tag decrements, and only when that end tag pops it (amended 2026-11-16; C1, D-8661: an own end tag the parser ignores leaves the element active). Over the limit, the page is refused as `too-many-formatting`.
    2. It covers the shape in M5.22 and M5.B8. It measures the reconstruction cost first, and fixes the limit's value from that measurement. The design's "for example 32" is an example, not a ruled value.
    3. Only then does it re-derive `MOCKUP_MAX_TAGS`, recording what it measured.

    `MOCKUP_MAX_DEPTH` stayed 256 through W6 (historical); D-8695 lowered it to 64 (2026-11-16, C1).
  - **What changed since the design.** The design weighed this when new specs were expected to be HTML. They have been Markdown since 2026-10-08, so the limit now rests on the parser shape alone. The script-text census (§5.6.3) still serves the HTML specs already committed.
- **Export reads the same parse** (amended 2026-10-13). `mockup/exportMockup.ts` (§5.6.9) clones the planned inert Document, and `parse.ts` stays the only `new DOMParser(` (M5.16).

#### 5.6.3 Relative assets

References resolve through L0 `resolveDocRef` (§4.11), which is shared with Markdown. Here, `self-contained` references (`data:`, `blob:`) are left in place: the frame's CSP allows `data:`, and a blob created by the parent cannot load in the child anyway (lab 4).

| Element | Attribute or text | Treatment |
|---|---|---|
| `img` | `src`, `srcset` (candidate by candidate; a candidate that fails to parse is dropped and listed) | image |
| `picture > source` | `srcset` | image |
| `video` | `poster` | image |
| `input[type=image]` | `src` | image |
| SVG `image`, `feImage` | `href`, `xlink:href` | image |
| `link` with rel token `stylesheet` | `href` | css |
| `script` | `src` | script, or module when `type=module`. A module's own relative imports cannot resolve from a `data:` URL and fail at runtime |
| inline `script` (amended 2026-10-13, W6) | text: absolute `https` specifiers in `import(...)` and `import ... from` | census-only: an `external` origin with `via: 'script-text'`, never fetched or rewritten |
| `style` element, `style` attribute | `url(...)`, `@import` | resolved relative to the page |
| linked css text | `url(...)`, `@import` | resolved relative to the css file, depth at most `MOCKUP_MAX_CSS_DEPTH` = 3 |
| `a`, `area` | `href` | never rewritten; listed under Links (5.6.6) |
| `iframe`, `frame`, `object`, `embed`, `base`, `form[action]`, `meta[http-equiv=refresh]`, media and `track` `src`, `script[type=importmap]`, other `link` rels | — | `unsupported:'element'`; the CSP blocks them |

**CSS scanning** (`mockup/css.ts`) uses two patterns only:

- `url(...)` with an unquoted, single-quoted or double-quoted argument;
- `@import` followed by a quoted string.

**The script-text census** (amended 2026-10-13; W6, decision 2).
- **The scan.** `planMockup` scans each inline script's text in one linear pass, with a fixed-length capture, for absolute `https` specifiers in `import(` and `import … from`. An `http://` specifier is never listed. A match is listed only when its origin (scheme, host and optional port) ends inside the capture at a `/`, a quote or the end of the specifier. A host that runs past the capture is not listed, so a cut host such as `cdn.example.ev` is never offered in place of the one the script imports.
- **What it yields.** Each origin found passes `parseHttpsOrigin` (5.6.4) and becomes a census row. Nothing is fetched or rewritten.
- **Why.** Without the scan, an HTML spec whose inline module script imports a diagram library from a public CDN never offers Load external, because the planner reads only `script[src]`. Its diagrams would never draw. This repository's one committed HTML spec has exactly that shape (K1's note, §5.0).
- **Another spec's claim depends on it.** The 2026-10-12 spec's G9 says such a spec needs two taps, Run scripts then Load external. That holds only once this census lands, and G9 now says so, edited in the same change (§7.7).

Anything unmatched (escapes, comments, `image-set`) is left untouched, so it is blocked, never leaked. **The rewriter is a convenience and the CSP is the wall:** a form the rewriter misses fails closed, with the asset missing and no request made (E3).

**Asset MIME** (`MOCKUP_ASSET_MIME`, `policy.ts`), by extension:

- images: `DOCS_RASTER_TYPES`, plus `svg` as `image/svg+xml`;
- `css` as `text/css`;
- `js`/`mjs` as `text/javascript`;
- `woff2`, `woff`, `ttf`, `otf` as `font/*`.

An extension outside the table, or one that does not fit its element, is `unsupported:'kind'`. The `data:` MIME always comes from this table, never from a response.

**Pins** (the §2 asset rule, from this visit's tree answer):

- **Committed page at C:** an asset is `CommittedPin(C, served, s, p)` iff its `committed.kind` is file or exec. Draft entries are ignored. Otherwise the asset is `missing:'absent-at-commit'`.
- **Draft page:** this happens only under `?ref=`, with one trusted holder and `baseEqual`, so H = C.
  - An admitted `modified`, `added`, `untracked` or `conflicted` draft with `fp` is a `DraftPin` (counted in `draftAssets`).
  - `deleted` is `missing:'deleted-in-worktree'`.
  - `typechange`, withheld, or `fp: null` is `missing:'draft-withheld'`, never a silent fallback (a typechange draft is never read, §2 (d)).
  - An asset with no draft is `CommittedPin(C, served, s, p)` iff its `committed.kind` is file or exec; otherwise it is `missing:'absent-at-commit'`.
- The rule is computed by `imagePinFor` (§4.11), for mockup assets as for Markdown images (amended 2026-10-13).

```ts
type MockupRefVerdict =
  | { v: 'inline'; pin: DocPin; kind: 'image' | 'css' | 'script' | 'module' | 'font'; mime: string; size: number; draft: boolean }   // size: the admission reservation, not a measurement (amended 2026-11-16; C1, D-8659)
  | { v: 'kept'; why: 'fragment' | 'self-contained' }
  | { v: 'external'; origin: string; via: 'src' | 'script-text' }   // via: amended 2026-10-13 (W6)
  | { v: 'refused'; why: string }            // DocRefResolution's refused whys, and `repo` and `scheme` as DocImage refuses them (amended 2026-11-16; C1)
  | { v: 'missing'; why: 'absent-at-commit' | 'deleted-in-worktree' | 'draft-withheld' }
  | { v: 'unsupported'; why: 'kind' | 'element' | 'css-depth' }
  | { v: 'skipped'; why: 'too-large' | 'over-budget' }
  | { v: 'failed'; failure: string };
```

**Budgets** (amended 2026-11-16; C1, D-8659). Each is decided **before any fetch**, from one reservation per admitted asset, in DOM order and then CSS discovery order (parents in row order, a parent's discoveries in their token order). A duplicate pin is fetched, reserved and counted once.

- **The reservation.** A listed size is used only when it belongs to the exact admitted pin: a `CommittedPin` at the served listing's own commit, or a `DraftPin` at the listed fingerprint (basis `listed`). For a historical commit C that differs from the listing's commit, the listing still decides whether an asset is eligible, but its size is the tip's, not C's: admission reserves the asset class's full cap (basis `class-cap`), CSS discoveries included. An unknown listed size reserves the class cap too. An `inline` verdict's `size` is that reservation. Reservations never shrink or recycle within one attempt: a smaller reply, a failed read and a duplicate return nothing to the budget. The bytes that come back are counted separately, and bytes over the reservation are `failed`, never inlined. A historical page can therefore skip an asset whose actual size would have fitted; the viewer says the admission was conservative rather than calling the asset too large. No service reports sizes at a historical commit.
- `MOCKUP_MAX_ASSETS` = 64 admitted assets, inclusive.
- `MOCKUP_MAX_ASSET_BYTES` = 5 MiB of reservations in total, inclusive. It bounds the bytes read, not the built page: a pin is reserved once but inlined at every use, and a stylesheet's data carries its children's again (amended 2026-11-16; C1, D-8662). The built page is held to `MOCKUP_MAX_SRCDOC_CHARS`, derived from the worst case: the 2 MiB page, the base64 of `MOCKUP_MAX_ASSET_BYTES`, a `data:` prefix for each of `MOCKUP_MAX_ASSETS`, the CSP meta, the click guard and the doctype, about 9.1 M chars, inside the 11.2 M measured to render (E4). Uses past it are `skipped:'over-budget'` (step 6).
- An asset whose listed size is over its class cap (an image over `DOCS_MAX_IMAGE_BYTES`) is `skipped:'too-large'`; a class-cap reservation is never too large before a fetch. An admission that would pass either budget is `skipped:'over-budget'`. Neither makes a request.

**Loader** (`mockup/load.ts`):

- It goes through the per-screen fetch queue shared with §4 (concurrency 2), with an `AbortController` that fires on unmount.
- Rasters are fetched via `docs.raster`, everything else via `docs.file`. There is no prefetch.
- It returns a `draft-changed`, `worktree-moved`, `worktree-gone` or `unknown-commit` on an asset as that row's `failed` word, and re-lists, re-plans and retries nothing itself (amended 2026-11-16; C1, D-8660). The view re-lists and re-plans once, as a new attempt with a fresh context and budget (§2 (e)); a second such failure renders those rows `failed`, with "changing, retry". On a historical commit an `unknown-commit` fails at once, with no re-list (W5b's refinement (p)).

#### 5.6.4 Outbound network

```ts
export const MOCKUP_CSP = "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'";
export function mockupCsp(extra: readonly HttpsOrigin[]): string;   // extra is [] unless the viewer tapped Load external in this view
```

- **The base policy.** Measured 0/27 to A and to B, with every inlined kind working (E3). `connect-src`, `frame-src`, `worker-src`, `object-src` and `manifest-src` fall back to `'none'`. `'self'` never appears, because from a srcdoc it means the ccrc origin. This holds for every channel the policy governs. It does not hold for a peer connection: a page whose scripts run can open one (`RTCPeerConnection`) to a `stun:` or `turn:` host it names and send data in the connection checks, and the host's name reaches the name lookup (DNS). A peer connection and the name lookup it makes were not among the channels measured. Measured since in Chromium 153; no CSP directive or other browser setting measured closes it, and WebKit and Firefox are unmeasured (amended 2026-12-05; interactive pages design §1.3, T18; wave TW).
- **External origins, one view at a time** (`mockup/origins.ts`; ruling U2):
  - Until the viewer taps, external references stay blocked. Each is listed in the census with its origin and the hint "or vendor it next to the mockup".
  - **Load external (N)** opens a confirm sheet that lists the N origins: "those sites will see that you opened this". Confirming re-mounts the frame with `mockupCsp(origins)` for this view only.
  - The choice is never remembered: no storage, no URL key. A remount, a reload or another visit returns to `MOCKUP_CSP`.
- **Origin validation.** `parseHttpsOrigin(url)` accepts only an exact `https` origin whose host contains a dot, is not an IP literal, is not `localhost` or `*.localhost`, and is not `location.hostname` at any port. The branded value holds no space, `;`, `'` or `*`. `mockupCsp` appends each origin to `script-src`, `style-src`, `img-src` and `font-src` only, never to `connect-src` or `default-src` (E9).
- **Origins named in script text** (amended 2026-10-13, W6) follow the same rules.
  - The confirm sheet lists them, marked "named in script text".
  - Confirming appends them to the same four directives only, never to `connect-src` or `worker-src`. That holds in static and scripted mode alike, because `mockupCsp(origins)` does not depend on the mode.
  - E9 measured a classic `<script src>` from origin B. A CORS module `import()` from a listed origin is not measured, so W6 adds M5.B11.
  - Whether a diagram library then draws under this policy is a W6 manual measurement (§5.7). It may need `eval` or a worker, and `MOCKUP_CSP` admits neither. If it cannot draw, its diagrams stay as source, and `MOCKUP_CSP` is never widened (decision 2).

#### 5.6.5 Scripts off by default

- **First render is static.** Every mockup first renders with `sandbox=""`. E1: no script runs and `<meta refresh>` is refused.
- **Run and Stop.** When `plan.scripted` is true, the toolbar shows **Run scripts**, which re-mounts the frame with `allow-scripts`; **Stop scripts** re-mounts it static. `plan.scripted` is true for any `script` element, any `on*` attribute, a `javascript:` URL in href/src/action/formaction, or a refresh meta.
- **Never remembered.** The choice is not stored and has no URL key. A reload never re-runs hostile script, and a busy loop needs a tap to start.
- **UX only.** The detector is a convenience: a script it misses leaves the mockup static with no button.
- **Phone isolation is measured in W6.** E10 shows desktop isolation; mobile is UNMEASURED. W6's manual phone pass therefore includes a busy-loop mockup fixture, run with Run scripts.
- **Contingency `mockup-scripts-confirm`.** If the phone does not isolate the sandboxed frame (the console stops answering while the frame spins), Run scripts gains a confirm step that says the mockup's scripts may slow the console. Stop scripts then becomes a prominent control that stays in view above the frame. This lands as a W6 fix before W6 merges.

#### 5.6.6 Links and navigation inside the mockup

`MOCKUP_CLICK_GUARD` is injected second, right after the CSP meta (E5):

```html
<script>document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href],area[href]');if(!a)return;e.preventDefault();var h=a.getAttribute('href')||'';if(h.charAt(0)==='#'&&h.length>1){var id=decodeURIComponent(h.slice(1));var t=document.getElementById(id)||document.getElementsByName(id)[0];if(t)t.scrollIntoView();}},true);</script>
```

- **The guard.** In scripted mode it keeps the frame alive and makes fragment links scroll. It is UX, not security: the parent's `frame-src 'none'` still blocks the navigation.
- **Load watcher.** A second `load` event means a blocked navigation (E11). The viewer overlays "This mockup tried to navigate away; links inside mockups do not open." with Reload mockup, and never re-mounts on its own.
- **Links list** (amended 2026-11-17; C2, D-8712: the open fold draws at most `MOCKUP_CENSUS_ROW_CAP`, 500, rows, then one closed line saying how many more are not listed). Each `a[href]`/`area[href]` goes through `resolveDocRef`:
  - `doc` renders as an in-app route (same project and `ref`, `docsPageUrl`);
  - `external` http(s) opens through `openExternal` on tap;
  - anything else shows as text.

#### 5.6.7 UX (`pwa/src/docs/MockupView.tsx`)

Top to bottom:

1. **Header:** §4's leaf header.
2. **Badges:** "embeds N uncommitted assets" on draft pages, "scripts off" when the page has scripts and the frame is static, and "N not loaded".
3. **Toolbar** (every button `min-height: var(--tap-min)`): Run/Stop scripts; Load external (N), shown when the plan lists at least one external origin (5.6.4); Full screen; New tab; Source; Download.
4. **Frame:** `70dvh`, full width, background `var(--mockup-canvas)`. This is a new token that is white in both themes, because srcdoc is transparent and mockups are authored on white.
5. **Census:** collapsed by default ("Assets and references · 12 loaded · 3 not loaded"), one row per reference showing (amended 2026-11-17; C2, D-8712: the open fold draws at most `MOCKUP_CENSUS_ROW_CAP`, 500, rows, then one closed line saying how many more are not listed, and the summary still counts every reference):
   - the ref as text (cut to 120 chars, non-ASCII marked);
   - its target or origin;
   - `MOCKUP_VERDICT_SENTENCE[verdict]` (exhaustive by type);
   - size, and a draft chip;
   - for an origin found in inline script text, the mark "named in script text" (amended 2026-10-13, W6).

   In-section targets link to their leaf. Each embed is marked here, in PWA chrome that the frame cannot paint over.

A page the pre-scan refuses shows the header, the refusal line, Source and Download, with no frame and no census.

- **Full screen** is the leaf URL with `frame=full` (§3.1): a thin bar with Close, and the frame at `100dvh`. Close goes `history.back()` when the previous history entry is this leaf; otherwise it navigates to the leaf.
- **New tab** is `window.open(fullUrl, '_blank', 'noopener,noreferrer')`. The new top-level document is the ccrc shell, which re-resolves the page as a new visit (pre-scan included) and renders the same sandboxed srcdoc. No URL exists whose top-level document is the mockup, and the toolbar never offers an `/api/docs/...` link.
- **Source** is the HTML as text (hljs `xml` under the 64 Ki-char rule). From W5h (amended 2026-10-15; W5h; for W6) that colouring never runs on the main thread: W6 renders Source as one `CodeBlock` under a one-block highlight store on `docsHighlighter`, as the text leaf does (§4.4), so it shows plain first, is coloured off the main thread, and stays plain with no Worker. W6's plan carries this. **Download** is `downloadDocFile`. **Export** (amended 2026-10-13, W6) is in the leaf header's actions (§4.5), not in this toolbar. It saves a static snapshot (§5.6.9). Download stays the way to send the original bytes: an Export never carries script output, a drawn diagram or a Load external choice. **Open committed version** on a draft mockup renders the committed page at C with committed assets only.

#### 5.6.8 Failures

| Case | What the viewer shows |
|---|---|
| The page fetch fails | the failure word inline, header kept |
| The pre-scan refuses | the refusal line with Source and Download, and no parse |
| An asset fails | its census row reads `failed`; the frame still renders |
| A budget or kind refusal | a census row, and no request |
| A render error | §4's boundary |
| Offline | the shell only |
| Export of a page the pre-scan refuses, `too-many-formatting` included (amended 2026-10-13) | the file holds the source as `<pre>` text, with a note |
| Export of a page with draft assets | Save waits for the confirm (§5.6.9) |
| An asset still loading 10 s after Export | a placeholder with a closed sentence (§4.17) |

#### 5.6.9 Exporting a mockup (amended 2026-10-13; W6, decision 5)

A mockup export is a static snapshot. Script output, a drawn diagram and a Load external choice never carry over. Download stays the way to send the original bytes.

```mermaid
flowchart TD
  P["Planned inert Document, after the data: rewrites"] --> Q["Clone, drop template, unwrap noscript"]
  Q --> R["Strip scripts, frames, objects, base, http-equiv meta, on attributes, ping, non-data URLs per srcset candidate, SMIL href animations"]
  R --> T["Neutralise CSS url and import rules that point off data:"]
  T --> U["Remove every a and area href, and collect the targets"]
  U --> V["Inner document: DOCS_EXPORT_CSP meta first"]
  V --> W["React wrapper: provenance, draft banner, inlined-asset list, links list, then an iframe with an empty sandbox and srcdoc"]
  W --> Y{"Any draft asset inlined?"}
  Y -- "yes" --> Z["Confirm before Save"]
  Y -- "no" --> S["Save"]
  Z --> S
```
*Figure 3. The mockup export pipeline: every layer the saved file carries, and where the draft banner and the links list sit.*

**Steps** (`mockup/exportMockup.ts`):
1. **Inputs.** It needs `parseMockup` ok and the plan done, with assets settled within `DOCS_EXPORT_IMAGE_WAIT_MS`. A missing asset becomes a row in the sheet and a placeholder (amended 2026-11-17; C2, D-8712: the sheet and the saved file list at most `MOCKUP_CENSUS_ROW_CAP`, 500, of them, then one closed line for the rest, and every placeholder stays). A page the pre-scan refuses, `too-many-formatting` included, exports its source as `<pre>` text with a note.
2. **Clone.** It clones the planned inert Document after its `data:` rewrites. `parse.ts` stays the only `new DOMParser(`.
3. **Strip:**
   - drop `template`, so declarative shadow DOM never reaches the recipient (DOMParser leaves it unattached, and `querySelectorAll` never enters it);
   - unwrap `noscript`;
   - drop `script`, `iframe`, `frame`, `object`, `embed`, `base` and `meta[http-equiv]`, and every `link` except a `data:` stylesheet;
   - drop every `on*` attribute, and `srcdoc`, `action`, `formaction` and `ping`;
   - check `srcset` candidate by candidate, and drop it unless every candidate is `data:`;
   - **URL attributes, by allowlist.** Every other URL-bearing attribute is dropped unless its value is `data:`. That is the HTML URL attributes (`archive`, `background`, `cite`, `classid`, `codebase`, `data`, `href`, `icon`, `itemid`, `longdesc`, `manifest`, `poster`, `profile`, `src`, `usemap`), and `href` and `xlink:href` on every SVG element. The one other value kept is a same-document `#…` fragment on an SVG element other than `a` and `image` (a `use`, a gradient's template, a `textPath`), which loads nothing. `a` and `area` are step 5's;
   - drop `animate`, `set`, `animateMotion` and `animateTransform` that target `href` or `xlink:href`.
4. **CSS.** `mockup/css.ts`'s two patterns run in a strip mode over every `<style>`, every `style` attribute, every other attribute whose value holds `url(` (SVG presentation attributes such as `fill`, `filter` and `marker-end`), and every decoded `data:` stylesheet. A `url()` that is neither `data:` nor a same-document `#…` fragment becomes `url("data:,")`, and a non-`data:` `@import` is dropped.
5. **Links.** Remove `href` and `xlink:href` from every `a`, HTML and SVG, and every `area` in the document, keep the text, and put the target in `title`. E5 and E1 are why: a click inside a srcdoc frame with no guard kills the frame, and an empty sandbox cannot open a popup. The wrapper lists "Links in this page" outside the frame, through §4.17's link table, as permalinks at C.
6. **Inner document.** `DOCS_EXPORT_CSP`'s meta first, then the stripped document.
7. **Wrapper** (decision 5). §4.17's React shell holds the provenance, the banner, the inlined-asset list and the links list, then `<iframe sandbox="" srcDoc={inner} title>`. That arm lives in `docs/export/buildExport.tsx`, whose output reaches only `downloadExport` at run time (M4.EX16, and M5.16 for the file's `<iframe` allowance) and, as committed bytes built from committed inputs, the review page's measurement fixture `pwa/generated/reviewLabFixture.ts` (generated, outside `pwa/src`), held to the builder by its test (amended 2026-11-25; draft review, X3, D-8767).

**What is guaranteed.**
- **Scripts are inert even without the CSP.** The strip removes every script element and every handler, and the sandbox is empty.
- **CSS forms the scanner misses rely on the meta CSP and the sandbox.** For a mockup, "inert without the CSP" is claimed for scripts, element URL attributes, `link`, `meta` refresh, forms and `ping`. The CSS forms the scanner misses (`image-set()`, CSS escapes inside `url`) are named in M5.B10 and rest on the CSP.
- **Size.** Over `DOCS_EXPORT_MAX_BYTES`, §4.17's mockup arm applies: assets are kept in DOM order while the escaped file fits, and later ones become placeholders.
- **The wrapper's frame rests on E1**, which was measured in desktop Chromium only. W6's phone pass therefore adds iOS Safari (opening the file from Files) and desktop Firefox (§5.7). If either blanks the frame, mockup exports switch to the contingency `mockup-export-flat` (decision 5, option (b)): one flat document, with the banner first and styled `!important`. Until that pass, Firefox and Safari are recorded as unmeasured.
- **The saved file has no ccrc shell around it,** so M5.B10 checks there that a click on a former link fires no second `load`.

**Inlined files are listed.** The export sheet and the provenance list every asset the export inlines: its repo path, its size, and whether it is committed or a draft. That includes an asset the author's CSS hides on screen. Any `DraftPin` asset requires a confirm before Save: "This file includes <k> uncommitted files from <label>."

**An HTML spec that imports a diagram library.** Some HTML specs are built from a template whose inline module script imports Mermaid from a CDN, inside a `try`, so that a failure leaves the source visible. In the viewer and in an export, such a spec behaves like this:

| Mode | What shows |
|---|---|
| Default view (empty sandbox, `MOCKUP_CSP`) | Styles, headings, tables and callouts render. Each diagram shows its source. A table of contents the script would build stays empty. Run scripts is offered |
| Run scripts alone | The script's own controls build. A Copy button reports failure, because the sandbox grants no clipboard write. The CDN import is blocked, so the diagrams stay as source |
| Load external | Offered only once W6's script-text census (§5.6.3) lists the CDN's origin. The diagrams are then expected to draw after Load external and Run scripts. That is not measured (§5.6.4) |
| Export | A static snapshot: diagrams as source, no table of contents, no links inside the frame. The provenance adds "<m> diagrams appear as source" |
| Share | The permalink, with the note that GitHub shows the HTML as source |

An operator may change their own template to load the library with a classic `script src`, which the planner already lists. That is outside ccrc (decision 2, option (b)).

### 5.7 The real-browser leg (U4)

- **Package.** `pwa/` gains `playwright-core` as an exact-version devDependency (it downloads no browser) and `pwa/vitest.browser.config.ts`:
  - `include: ['browser/**/*.browser.test.{ts,tsx}']`;
  - a jsdom environment for DOMParser and React rendering inside the harness;
  - `testTimeout: 60000`.

  It also gains `"test:browser": "vitest run --config vitest.browser.config.ts"`.
- **Keeping it out of the hermetic run.** The hermetic config's `test` block (`pwa/vite.config.ts:84-92`) gains `exclude: [...configDefaults.exclude, 'browser/**']`. `pwa/test/browser-leg.test.ts` pins that the default config excludes the browser files and that the browser config includes at least one.
- **Chrome.** Chrome resolves from `CCRC_CHROME`, else `/usr/bin/google-chrome`. If neither exists, `beforeAll` **throws**: the leg goes red, never skipped.
- **Origins.** The harness serves origins A and B on loopback (same-site) and C on `localhost` (cross-site), on ephemeral ports. Server-side rows serve the fixture with `DOCS_RESPONSE_HEADERS` from `shared/docs.ts` over plain `node:http`, so the leg needs no Fastify. The `inject` rows (M5.4-M5.6) prove the hook applies exactly those values. From W5 (amended 2026-10-13, M5.B9), the harness also opens a saved export from `file://`, and serves one from origin A as a static server that sends no headers, with the harness's session cookie set for A.
- **CI job.** `ci.yml` gains a job `browser-pwa`, named `browser (pwa)`:
  - `runs-on: ubuntu-latest`, with a `timeout-minutes` (15) as `oss-metadata.test.ts:158-185` requires;
  - the `CCRC_LEG` step-skip idiom of `test` and `build-pwa`;
  - steps: checkout, setup-node 22, `npm ci` in `pwa/`, then `./node_modules/.bin/vitest run --config vitest.browser.config.ts`.
- **It is required.** It runs on every PR and is a required leg of `full-suite`: it joins `full-suite.needs` (`ci.yml:859`) and its `RESULTS` string. `verdict.mjs` therefore fails the daily run and the stable gate on a red browser leg.
- **Manual phone pass.** Before the feature is called done, W6 includes one manual pass of the M5.B fixtures on the operator's phone (WebKit is not in the leg), plus the busy-loop fixture of 5.6.5. Amended 2026-10-13, the same pass also covers:
  - Share (Share… and Copy link) and Export's Save, on iOS (including an installed app) and on Android, each landing as a usable `.html` (contingency `export-share-file`);
  - Save, from the browser and from the installed app, never shows the export inside the app's own origin, for example by navigating to the `blob:` instead of downloading it;
  - a mockup export opened in iOS Safari from Files and in desktop Firefox: the inner frame shows, or `mockup-export-flat` fires;
  - a synthetic HTML spec shaped like the template of §5.6.9, with Load external (1) and Run scripts, on desktop Chromium and on the phone, recording whether its diagrams draw.

  Every fixture is synthetic, because the repository is public: never a copy of a real spec or template.

### 5.8 Mutation rows (§5)

**Server (`inject`: `docs-file-bytes.test.ts`, `docs-headers.test.ts`, `docs-policy.test.ts`)**

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M5.1 | Representation by class | a stub reader serves `a.png` (PNG magic), `a.md`, `a.svg`, `a.html`, `a.json`, `a.woff2`, `a.pdf` and `a`: only `.png` answers 200 `image/png` with the bytes; the rest answer 200 JSON with the right `contentClass` | make `svg` or `html` raw (each alone) |
| M5.2 | Magic check | a 4x4 (declared, actual) matrix plus SVG bytes, empty and 3-byte files: only the diagonal is 200; every other cell is 422 `raster-mismatch`, `no-store`, with no raster bytes | skip `rasterVerdict`; accept any raster magic |
| M5.3 | `contentClass` | `A.PNG` raster, `x.png.html` html, `.png` other, `x.` other, non-ASCII extension other, `x.svgz` other, `x.xhtml` text, `x.svg` svg | `toLowerCase()`; use the first extension |
| M5.4 | Headers everywhere | for every route in Fastify's route table under `/api/docs/` (derived, not hand-kept), under a 200, a 4xx, a 5xx, an armed no-cookie 401, an armed POST with a foreign `Origin` (403) and a provenance 403: all four headers with exact values | delete the hook; delete one header; register a docs route outside the plugin |
| M5.5 | Type wall | the hook on a bare Fastify with planted routes sending `text/html`, `text/html; charset=utf-8`, `image/svg+xml`, `text/plain`, `application/octet-stream` and `application/xml`: each answers 500 `response-type-refused`, `no-store`, with no `content-disposition`; PNG and JSON pass | drop the allowlist; widen it to an `image/` prefix |
| M5.6 | Cache | a committed raster 200 is `immutable`; a committed JSON 200, draft 200s and every failure are `no-store`; a planted route setting `immutable` on a 404 answers `no-store` | drop the status branch; `immutable` on JSON or a draft |

**PWA (jsdom: `docs-resolve.test.ts`, `docs-mockup-plan.test.ts`, `docs-mockup-build.test.ts`, `docs-mockup-frame.test.tsx`, `docs-mockup-prescan.test.ts`, `docs-bytes.test.ts`, `index-csp.test.ts`, `docs-scans.test.ts`; amended 2026-10-13: `docs-mockup-export.test.ts`)**

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M5.7 | Resolver | about 30 rows: a tab or newline inside `javascript:`, a leading space, `HTTPS://h/x`, `//h/x`, backslash forms, `/api/x`, `%2e%2e/%2e%2e/x`, `../../README.md`, `a/../../../../x`, `x.png?q#f`, `#f`, `data:`, `blob:`, `mailto:`, `specs/a.md` from plans | skip the trim; accept a backslash; skip section containment; decode twice |
| M5.8 | Asset rule | a tree with `a` committed, `b` modified and admitted, `c` deleted, `d` untracked, `e` withheld. Committed page: `a`, `b`, `c`, `e` committed and `d` missing. Draft page: `a` committed, `b` and `d` as DraftPins (`draftAssets` 2), `c` deleted-in-worktree, `e` draft-withheld | draft pins on a committed page; a committed fallback for a withheld draft |
| M5.9 | Budgets before fetch | the 65th image is `over-budget`; past 5 MiB is `over-budget`; an image over its cap is `too-large`; the api spy sees zero calls for non-inline rows; a duplicate is fetched once | fetch then check; drop dedup |
| M5.10 | Prefix | `buildSrcdoc` starts with `metaFor(csp)` then `MOCKUP_CLICK_GUARD`, each once, before any other byte | append them; omit the guard |
| M5.11 | MIME from the table | each inlined value is `data:<MOCKUP_ASSET_MIME[ext]>;base64,...` and decodes to the fixture | take the MIME from the response or `Blob.type` |
| M5.12 | CSS | `url()`/`@import` resolve relative to the css file; depth 4 is `css-depth`; unmatched forms are untouched and never fetched | resolve relative to the page; drop the depth bound |
| M5.13 | Frame attributes | static: `sandbox` present and empty; scripted: tokens exactly `['allow-scripts']`; `srcdoc` set; no `src`, `name`, `allow`, `allowfullscreen`; `referrerpolicy=no-referrer`; `csp` equals the meta | each forbidden token alone; `src=`; drop `sandbox` |
| M5.14 | Scripts off | the first render is static; Run scripts re-mounts scripted; remounting DocsScreen is static; no storage is written | start scripted; persist the choice |
| M5.15 | Load watcher | two `load` events show the notice without a re-mount | re-mount automatically |
| M5.16 | Source scans with planted controls | in `pwa/src`:<br>- none of the forbidden sandbox tokens;<br>- `<iframe` and `srcDoc` only in `MockupFrame.tsx` and, amended 2026-10-13, `docs/export/buildExport.tsx` (the mockup export's wrapper, whose output M4.EX16 confines to `downloadExport`), and `review/main.ts` (the review page's empty-sandbox frame); the wrapper's output reaches `downloadExport` and, as committed bytes, the review page's measurement fixture, which is generated and lives outside `pwa/src` (`pwa/generated/reviewLabFixture.ts`), so these scans never read it and allow it nothing (amended 2026-11-25; draft review, X3, D-8767). This widens M4.EX16's W5 clause, which allows them nowhere;<br>- `new DOMParser(` only in `docs/mockup/parse.ts` and `review/main.ts` (one inert parse of the snapshot's bytes for its links list) (amended 2026-11-25; draft review, X3, D-8767);<br>- `postMessage(` and an `.onmessage` assignment only in `lib/markdownWorker.ts` and `lib/markdownRunner.ts` (W4's worker and its client; amended 2026-10-13) and `lib/markdownHighlightWorker.ts` (W5h's highlight worker; amended 2026-10-15; W5h), never in another `lib/markdown*` or `lib/highlight*` file or in `pwa/src/docs`;<br>- no `'message'` listener in `pwa/src/docs`, `lib/markdown*` or `lib/highlight*` (amended 2026-10-15; W5h: one planted in `lib/highlightStore.ts` is red);<br>- `URL.createObjectURL(` only in `docs/objectUrls.ts` and the existing `session/useAttachImage.ts`;<br>- `default-src 'none'` only in `mockup/policy.ts` and, amended 2026-10-13, `docs/export/policy.ts` (`DOCS_EXPORT_CSP`).<br>Each allowance has its own planted control: the same token in one file past its allowance is red (amended 2026-10-15; W5h). The highlight worker's allowance has its own too: the same token in `lib/highlightStore.ts`, or in a fourth `lib/markdown*` file, is red. Until W6 lands this row, M4.H3 pins that clause (§7.10) (amended 2026-10-15; W5h).<br>**The worker carve-out** (amended 2026-10-13). Under the operator's ruling on W4's Q2, this row owns it, and the Share/Export amendment is where M5.16 is edited. The 2026-10-12 spec's A2a said that spec owns the carve-out and that this amendment does not repeat it; that sentence is superseded in the same change, and that spec's M9.14 is now a cross-reference to this clause (§7.7).<br>**W8** (the 2026-10-12 spec's A2b, A5 and M8.10) adds `ReaderFrame.tsx`, `reader/policy.ts` and the reader's bridge. A2b and M8.10 allowed `<iframe` and `srcDoc` in `MockupFrame.tsx` and `ReaderFrame.tsx` only. The same change edits them to keep `docs/export/buildExport.tsx`, and `docs/export/policy.ts`'s `default-src 'none'`, beside them (§7.7) | add any of them; widen an allowance to a directory |
| M5.17 | Object-URL types | `rasterObjectUrl(b, 'image/svg+xml')` throws; the output type is canonical; `downloadDocFile` builds octet-stream for all six classes. Amended 2026-10-13 (W5): `saveBytes` and `downloadExport` build `application/octet-stream` only, never `text/html` (E6) | pass the input type through |
| M5.18 | Raster client check | a 200 `text/html` with PNG bytes gives `unexpected-response`; a 200 `image/png` with GIF bytes gives `raster-mismatch` | drop either check |
| M5.19 | Parent meta | `pwa/index.html` has exactly one CSP meta, with content exactly `frame-src 'none'`, in `<head>` before the module script; the `build-pwa` job greps `server/dist-pwa/index.html` for exactly one | remove it; `'self'`; move it to body; a build transform drops it |
| M5.20 | SVG as `data:` | Markdown `![](d.svg)` and an svg leaf render `img[src^="data:image/svg+xml;base64,"]`, never `blob:` or `/api/` | use an object URL |
| M5.21 | External opt-in | `parseHttpsOrigin` accepts `https://a.example` and `:8443`; refuses `http://`, wildcards, `;`/`'` injections, IP literals, `localhost`, `a.localhost`, single labels and `location.hostname`; the re-tokenised `mockupCsp` has no `connect-src`/`frame-src`, has `base-uri`/`form-action` `'none'`, and has the origins only in the four directives; Load external shows the confirm sheet listing exactly the plan's origins; a remount returns to the base CSP and nothing is stored. Amended 2026-10-13 (W6): an origin named in inline script text is listed once, with its "named in script text" mark, and appended to the four directives only, never to `connect-src` or `worker-src` | append to `default-src`; skip the validator; persist the choice; skip the sheet |
| M5.22 | Pre-scan before parse | a deep-nested-div fixture gives `{ok:false, why:'too-deep'}` and a spy on `DOMParser.prototype.parseFromString` sees **zero** calls; a fixture with `MOCKUP_MAX_TAGS + 1` tags gives `too-many-tags`, also with zero calls; fixtures exactly at each limit are admitted and parsed once; the refusal renders Source and Download and no render control. Amended 2026-10-13 (W6): the formatting-reconstruction fixture (§5.6.2) is refused `too-many-formatting`, also with zero calls, and a fixture exactly at `MOCKUP_MAX_OPEN_FORMATTING` is admitted | parse before the pre-scan; drop any limit; offer render-anyway |
| M5.EX1 | Mockup export strip (W6) | `docs-mockup-export.test.ts`: the wrapper has exactly one `iframe`, with `sandbox=""`. The inner document's first head child is the CSP meta.<br>**No URL leaves.** No attribute anywhere in the inner document holds a URL other than `data:`, except a same-document `#…` fragment on an SVG element other than `a` and `image`, and the link text moved into `title`. No `a` or `area`, HTML or SVG, holds `href` or `xlink:href`, and the wrapper lists its N links.<br>**One planted element per strip step, each with its own assertion that it is gone or neutralised:** `script`; an `on*` attribute; `template`; `noscript` (unwrapped); `<base href>`; `<meta http-equiv=refresh>` and an author `<meta http-equiv=Content-Security-Policy>`; `iframe srcdoc`; `object data`; `embed src`; `link rel=preload` and `rel=prefetch` to `https:`; `a ping`; `form action` and `button formaction`; `video poster` to `https:`; a mixed `srcset`; an SMIL `href` animation; SVG `<image href="https://x.example/p.png">` and `<use href="https://x.example/s.svg#a">`; `fill="url(https://x.example/g.svg#g)"`; `background:url(https://x.example/p.png)`; and `@import url(https://x.example/a.css)` in a `<style>` and in a `data:` stylesheet. The planted links point at `link.example`, and the export holds no `x.example` | drop any strip step, each alone: each goes red on its own fixture |
| M5.EX2 | Template-shaped spec (W6) | a **synthetic** fixture: an inline module doing `await import('https://cdn.example/m.mjs')` inside `try`, two diagram `pre` blocks, and an empty table-of-contents `nav`. It is never a copy of a real spec or template. The export keeps the diagram source and holds no `cdn.example` | keep the import; drop the source |
| M5.EX3 | Script-text census (W6) | the census lists `https://cdn.example` once, with `via: 'script-text'`; `mockupCsp` adds it to the four directives only; an `http://` specifier is not listed; a specifier whose host runs past the capture is not listed; a 2 MiB repetition of `import(` scans in under 50 ms | a backtracking pattern; add to `connect-src`; list `http://`; list a cut host |
| M5.EX4 | Tag counts (W6) | a synthetic generator at depth 9 and 12, sized to the re-derived `MOCKUP_MAX_TAGS`, and this repository's committed HTML specs, are admitted; other projects' counts are recorded in the W6 plan as counts only | set a limit that refuses a committed spec |
| M5.EX5 | Hidden and draft assets (W6) | a cross-section image hidden by `display:none`, and a draft asset, are listed in the sheet and the provenance; Save is blocked until the confirm. The click that completes the confirm calls the anchor's `click` (or, under `export-share-file`, `navigator.share`) inside its own synchronous turn, as M4.EX13 measures it | hide the list; skip the confirm; save after an `await` in the confirm |
| M5.EX6 | Mockup Export availability (W6) | the auto-render gate waiting gives Export disabled, "Render the mockup first"; a pending parse or plan gives "Preparing…"; assets still loading are awaited up to `DOCS_EXPORT_IMAGE_WAIT_MS`; a pre-scan refusal is offered and exports the source as `<pre>` with a note | offer Export before the plan; hide it on a refusal |
| M5.EX7 | Mockup export size (W6) | a fixture whose assets total `MOCKUP_MAX_ASSET_BYTES`, in a page heavy in `"` and `&`: the saved file is at most `DOCS_EXPORT_MAX_BYTES`; assets past the fit become placeholders in DOM order, each listed; a page over the cap with no assets gives "Too large to export; use Download" | measure before escaping; drop the placeholder pass |

**Real browser (5.7).** Each row runs production artefacts: `buildSrcdoc`, `MockupFrame` via `renderToStaticMarkup`, the meta extracted from `pwa/index.html`, `parseMockup`, and `DOCS_RESPONSE_HEADERS`.

| # | Property | Row | Control |
|---|---|---|---|
| M5.B1 | Frame CSP wall | a 27-channel battery fixture plus an unrewritten relative `<img>`, scripted: 0/27 to A and B; inlined png, svg, css, font, script and module load. A peer connection and the name lookup it makes were not among the channels measured; a scripted page can send by both (amended 2026-12-05; interactive pages design §1.3, T18; wave TW). | the same fixture without the meta reaches B on at least 20/27 |
| M5.B2 | Parent wall | child script navigation, refresh and link click to B, and navigation to A `/api/x`: nothing reaches either server | without the meta, B is reached; with `'self'`, A `/api/x` is reached |
| M5.B3 | Click guard | a fragment click scrolls and the fixture's liveness beacon continues | without the guard the frame dies |
| M5.B4 | Static mode | `sandbox=""`: no script runs, refresh is refused | scripted mode runs the script |
| M5.B5 | SVG | a `data:` SVG in the page: no script, no requests | a top-level `blob:image/svg+xml` runs as A with the cookie |
| M5.B6 | Docs headers | pages B and C `<img>` a docs raster: width 0; an SVG body labelled `image/png` opened top-level runs no script; B's `<script src>` of a JSON docs response does not execute | without CORP both widths are 1; without nosniff the script runs |
| M5.B7 | External opt-in | listed B's script runs; A and unlisted C stay at 0/27; B gets no connect channel. A peer connection and the name lookup it makes were not among the channels measured; a scripted page can send by both (amended 2026-12-05; interactive pages design §1.3, T18; wave TW). | — |
| M5.B8 | Parse budget | DOMParser in Chromium on the worst deep shape `prescanMockup` admits at `MOCKUP_MAX_DEPTH` and `MOCKUP_MAX_TAGS` finishes in at most 1 000 ms. Amended 2026-10-13 (W6): so does the worst formatting-reconstruction shape it admits at `MOCKUP_MAX_OPEN_FORMATTING`, measured before the limit's value is fixed. Amended 2026-11-16 (C1): so do the shapes where a parser's stack outgrows the pre-scan's (an ignored end tag, misnested formatting, nested tables), each at `MOCKUP_MAX_TAGS` | the 660 KiB nested-div fixture of E13, parsed directly, exceeds 1 000 ms (proving the timer can see the hazard); through `parseMockup` it is refused with zero parses |
| M5.B9 | Hostile export opened top-level (W5; amended 2026-10-13) | **The battery** is the channels a script-free document can open, each planted in M4.EX2's corpus and aimed at origin B: `img`; CSS `url()` and `@import`; `link rel=prefetch`, `preload` and `stylesheet`; `meta http-equiv=refresh`; `base`; a `form` submission; `object` and `embed`; `iframe`; and a click on a planted raw-HTML link. Author Markdown links to `https:` are the link table's feature, not a channel. The export is opened top-level from `file://` and from origin A, a static server that sends no headers, with the harness's session cookie set for A. **Three builds.** Production: no request reaches B, and none reaches A's `/api/`. Construction only (the meta removed): the same, navigation included, because nothing from the input becomes an element. Meta only (the construction mutated to string interpolation): every fetch-type channel is closed; navigation (`meta` refresh, the planted link) is excluded by name, because a CSP meta does not stop self-navigation (lab 3) | the same corpus built by string interpolation with no meta reaches B on at least one channel |
| M5.B10 | Mockup export layers (W6; amended 2026-10-13) | M5.B1's battery, exported in three builds. All layers on: 0/27. The strip only (no CSP, no sandbox): no channel through script, element URL attributes (SVG `href` included), `link`, `meta` refresh, forms or `ping` reaches B; only the CSS forms the scanner misses, named here (`image-set()` and CSS escapes inside `url`), may reach B, because §5.6.9 rests them on the CSP, and any other channel reaching B is red. The CSP only: no fetch-type channel reaches B; self-navigation is excluded by name (lab 3). In each, a click on a former link fires no second `load` | the unstripped snapshot with no CSP reaches B; with step 3's URL allowlist dropped, the strip-only build reaches B through an SVG `image href` |
| M5.B11 | Module import from a listed origin (W6; amended 2026-10-13) | a CORS module `import()` from a listed origin loads; under the base CSP, or from an unlisted origin, it is blocked | — |

## §6 Link protection, caching & limits

In remote mode, every docs byte crosses the one agent WebSocket that pty, tail and exec share. This section bounds three things: what docs may put on that socket, what the server caches, and what the browser may cache. File:line citations into this repo are as measured at `c62e22b9a`.

### 6.0 Measurements

**Corpus** (read-only git, 16 repos):

| Scope | Result |
|---|---|
| Default refs (a second reader's snapshot over 16 repos, 2026-09-29; the corpus drifts, so the two snapshots differ) | 973 files: 963 markdown (p50 29 042 B, p99 707 841, max 1 300 991), 1 raster (381 792 B), 3 html (max 118 838), 6 other |
| Largest tree at a default ref | 223 entries = 47 124 B of JSON, 52 124 B once framed by the agent (x1.106) |
| All 1 702 branch tips | 1 575 distinct markdown blobs, max 1 368 167; 12 over 1 MiB, **0 over 2 MiB**; at most 227 entries per tip |
| Working trees | 47 330 markdown files, max 1 369 490 |
| Working-tree PNGs in sections | 403 files: p50 742 274, p95 2 284 637, max 6 562 870. Over 1 MiB: 27.3%; over 2 MiB: 6.7%; over 4 MiB: 1.5% |
| Working-tree other | `.glb` up to 39 645 840 B |

**Head-of-line blocking.** Rig: a real agent, with `connectFleet` and `ws` joined by a userland throttle proxy in one process, and a fake ccd answering base64 through an existing grant. Metric: the pty echo round trip while answers cross.

| Load | Loopback | 12.5 MB/s (100 Mbit) | 3.1 MB/s (25 Mbit) |
|---|---|---|---|
| baseline | p95 1 ms | p95 3 | p95 5 |
| 1 x 4 MiB (5.6 MB frame) | max 36 | **max 468** | max 1 836 |
| 1 x 2 MiB | 7 | **268** | 930 |
| 1 x 1 MiB | 6 | **152** | 441 |
| 12 x 2 MiB, unbounded | 130 | **2 022** | 5 389 |
| 12 x 2 MiB, one at a time | 20 | **277** | 943 |

HOL is linear in the bytes queued ahead of the console frame: about bytes / rate, plus 20-36 ms of CPU per 4 MB.

**Double escape.** The approved singly-escaped rule picked `utf8` for a 3 MiB text in which every third character is `"`. But the agent's `JSON.stringify` of that stdout is a 6 291 617 B frame, against 4 194 466 B for base64, at 3-4x the event-loop cost.

### 6.1 Size classes and caps (`shared/docs.ts`; ccd holds parity copies only where ccd enforces)

| Constant | Value | Enforced by | Evidence |
|---|---|---|---|
| `DOCS_MAX_FILE_BYTES` | 4 MiB (§2) | ccd, as the ceiling; also the bound on the draft `fp` read | — |
| `DOCS_MAX_DOC_BYTES` | **2 MiB** | the server asks, ccd refuses | markdown, html, text, other; 0 of 1 575 blobs over 2 MiB |
| `DOCS_MAX_IMAGE_BYTES` | **2 MiB** (U1) | the server asks, ccd refuses | raster, svg; covers 93.3% of working-tree PNGs and every committed one |
| `DOCS_CLASS_CAP` | `Record<DocContentClass, number>`, derived from the two above | server and PWA | the PWA shows `too-large` from the listed size without a request |
| `DOCS_MAX_LISTING_WIRE_BYTES` | **1 MiB** framed | ccd (tree and index) | about 20x the largest measured tree |
| `DOCS_ENVELOPE_RESERVE` | 64 KiB (§2) | — | — |
| `DOCS_MAX_ANSWER_BYTES` | 6 MiB (§2) | ccd's final show guard | — |
| `DOCS_MAX_IMAGES_PER_PAGE` | 30 | PWA (§4.11) | real max 9 |

**Why images are capped at 2 MiB (U1), the same as documents:**

- Every PNG over 2 MiB on the fleet is gitignored evidence that Docs never lists. The largest committed PNG is 0.36 MiB.
- A 10 MiB cap would exceed the agent's 8 MiB exec buffer, and would stall terminals by about 1.1 s per image at 100 Mbit.
- Transcoding to WebP on the fleet box was rejected, because it would mean:
  - native decoding of untrusted images outside the browser sandbox;
  - decompression-bomb memory risk on the box that runs the sessions;
  - a new dependency;
  - a GET doing heavy work;
  - pixels that differ from the repo's.
- A future need for larger images is met by a chunked `docs-show-range` verb (6.7), never by a bigger cap.

**`docs-show --max-bytes N` (amends §2 (a)).**

- The server passes `N = DOCS_CLASS_CAP[contentClass(path)]`.
- ccd uses `min(N, DOCS_MAX_FILE_BYTES)` and answers `too-large {size, cap}` with `cap = min(N, DOCS_MAX_FILE_BYTES)` (which is N whenever the server sent a class cap) **before** any `cat-file` or read, from the `ls-tree --long` size or `fstat`.
- N's grammar is 1-8 digits with no leading zero. ccd still holds no extension list.

With §2's `--ref <servedRef>`, the exact argv is:

- committed: `docs-show --project P --commit C --ref R --section S --path X --max-bytes N` (12 tokens after the verb);
- draft: `docs-show --project P --draft-branch B --head H --section S --path X --fingerprint F --max-bytes N` (14).

The final arity ships in W1, so `docs-v1` names one argv shape. The helper reads every value by fixed index (§2).

**Listing bound (amends §2 (b)).** For tree and index, the helper's final guard computes the framed length, `len(json.dumps(line, ensure_ascii=False).encode())`. Above `DOCS_MAX_LISTING_WIRE_BYTES` it refuses with `too-many-entries {count, bytes}`. `DOCS_MAX_ENTRIES` still applies.

**Encoding rule (amends §2 (f)).** `utf8` is chosen iff `framed(utf8 line) <= framed(base64 line)`, together with the NUL and strict-UTF-8 conditions. So `framed(show) <= 4 x ceil(size / 3) + DOCS_ENVELOPE_RESERVE` always holds. For prose, utf8 still wins (3.86 MB against 4.19 MB for a 3 MiB doc).

### 6.2 Wire estimates (L1, `server/src/docs/policy.ts`)

```ts
export function showRawBound(classCap: number, knownSize: number | undefined): number
  { return Math.min(classCap, knownSize ?? classCap); }
export function showWire(raw: number): number { return 4 * Math.ceil(raw / 3) + DOCS_ENVELOPE_RESERVE; }
export const LISTING_JOB = { raw: DOCS_MAX_LISTING_WIRE_BYTES, wire: DOCS_MAX_LISTING_WIRE_BYTES };
```

- **`knownSize` comes only from facts the server holds**, never from the request:
  - for a committed pin, the listing-map entry (6.5);
  - for a draft, an `fp -> size` map fed from tree answers. It is bounded at 10 000 entries, and because `fp` is the sha256 of the bytes, the size never changes.
- **Adapter check 9** (`ccdsource.ts`, after §2's check 8): if `Buffer.byteLength(stdout) > job.wire`, the answer is `malformed-answer {why:'oversize'}` with `console.warn('ccrc-server: docs answer over its declared bound')`. The framed bound itself is ccd's contract, pinned by ccd tests.

### 6.3 Read lane (`server/src/docs/lane.ts`, L4; decision L1 `laneAdmit`)

```ts
export interface LaneLoad { execs: number; bytes: number; large: number }
export function laneAdmit(load: LaneLoad, job: { raw: number; wire: number }): boolean {
  if (load.execs === 0) return true;                                   // an idle lane always admits one
  if (load.execs >= DOCS_LANE_EXECS) return false;                     // 2 (§2)
  if (load.bytes + job.wire > DOCS_LANE_BYTES) return false;           // 3 MiB framed
  if (job.raw > DOCS_LANE_LARGE_RAW && load.large > 0) return false;   // at most one answer over 1 MiB
  return true;
}
```

- **Scope.** One lane per node (per agent link), covering index, tree and show. Cache hits bypass it.
- **Strict FIFO.** A head job that cannot be admitted blocks everything behind it, so a large job cannot starve.
  - `DOCS_LANE_QUEUE = 32`, derived by test from `DOCS_MAX_IMAGES_PER_PAGE + 2`. The approved 16 was smaller than one page's images.
  - `DOCS_LANE_MAX_WAIT_MS = 10 000`.
  - A full queue or an expired wait gives `docs-busy {lane:'read', retryAfterMs: 2000}`.
  - A queued job whose request closed (`req.raw` `close`) is removed. A running exec is not cancelled, because the agent has no cancel op.
- **Derived inequalities (tested):**
  - `showWire(max(DOCS_MAX_DOC_BYTES, DOCS_MAX_IMAGE_BYTES)) = 2 861 740 <= DOCS_LANE_BYTES = 3 145 728`, so any single answer fits the budget alone;
  - `DOCS_MAX_LISTING_WIRE_BYTES <= DOCS_LANE_BYTES`.
- **The bound this buys.** Docs bytes queued on the socket ahead of a console frame are at most `DOCS_LANE_BYTES`. HOL is therefore at most about `DOCS_LANE_BYTES / link rate`: 252 ms at 100 Mbit, where the lab's one-at-a-time row measured 277 ms max. R1 (6.9) measures this bound on the real link. If R1 fails, the remedy is `docs-chunked-reads`, never a smaller `DOCS_LANE_BYTES`, because one frame is the unit of head-of-line blocking.
- **Tightened from the approved 8 MiB.** The approved "at most 8 MiB in flight" becomes 3 MiB. With 2 execs, 8 MiB never binds, and 8 MiB is about 670 ms of HOL at 100 Mbit.
- **The PWA side.** The PWA runs at most 2 docs fetches per screen and never prefetches (§4.11).

### 6.4 Fetch lane and single-flight

- **Fetch lane** (L4):
  - a `KeyedQueue` (`server/src/inject/queue.ts:6`) per (node, project);
  - a global semaphore of `DOCS_FETCH_GLOBAL = 2`, with a queue of 8 and a 20 s wait;
  - beyond that, `docs-busy {lane:'fetch', retryAfterMs: 5000}`.

  Fetch answers are tiny and take no read-lane bytes; the follow-up tree uses the read lane.
- **Single-flight.** Requests join before the lanes:
  - tree, by (node, project, ref text or none, **gen**);
  - show, by the node-prefixed full pin string plus `N`;
  - refresh, by (node, project, branch or default).

  `gen` is a per-(node, project) counter bumped when a fetch completes, so a refresh's tree never joins a flight that started before the fetch.
- **Index micro-cache.** The index's 30 s micro-cache (§2) is per node, and is dropped when any refresh completes.

### 6.5 Committed cache and listing map (`server/src/docs/cache.ts`, L4; keys from L1)

- **`CommittedBlobCache`.** An LRU keyed `node NUL repoKey NUL blob`, with a budget of `DOCS_CACHE_BYTES = 64 MiB` of `Buffer.byteLength`.
  - It is filled **only** from ok committed show answers that passed checks 8 and 9.
  - Failures and negatives are never cached.
  - `repoKey` comes from the listing map; with no listing-map entry, the answer is served but not cached.
- **`ListingMap`.** `(node, project, commit) -> {repoKey, entries: section NUL path -> {blob, size, kind}, refsAt: servedRef -> recordedAtMs}`, fed from every ok tree answer the server forwards. It is an LRU by commit, holding at most `DOCS_LISTING_MAP_ENTRIES = 50 000` entries in total.
- **Committed hit path.** Look up the listing map, then the blob, then the cache.
  - If `servedRef` is in `refsAt` and was recorded less than `DOCS_LISTING_PROVENANCE_MS` ago (= `DOCS_STALE_MS`, 600 000, derived), answer with zero execs, as `onRef:'contains'`, `from:'cache'`.
  - Otherwise run `docs-show`, which fills the cache and returns ccd's own `onRef`.
- **Never cached.** Drafts, tree answers and refresh answers are never cached (§2). Drafts feed only the `fp -> size` map.

### 6.6 Browser cache

| Response | `Cache-Control` |
|---|---|
| raw raster 200, committed pin | `private, max-age=31536000, immutable` |
| raw raster 200, draft pin | `no-store` |
| every JSON response, 200 or failure | `no-store` |
| every failure, any status | `no-store` |

There is no ETag or 304 handling (none exists in `server.ts`). Re-opening a committed doc costs only the bytes from server to browser: a server cache hit with zero agent execs. §5.3's hook enforces this table.

### 6.7 Chunking: not in v1

HOL is linear in frame bytes, and the lane bounds it to one frame plus the budget. With 2 MiB class caps, the largest frame is 2.86 MB (268 ms measured at 100 Mbit), and no committed markdown blob exceeds 2 MiB.

Chunking would be costly:

- an exec per 512 KiB, with a floor of 100-150 ms each;
- per-chunk re-verification;
- no transport-level shortcut without an agent protocol change. Fragments of one WebSocket message cannot interleave, and the agent answers each `req` with one `send` (`agent/src/server.ts:182`, `:829`).

**Seam.** Chunking arrives as a separate verb, `docs-show-range`, under its own cap token. It arrives in two cases: when R1 fails (6.9), or when larger images are wanted (U1). v1's argv and grants never change.

### 6.8 "Docs never starves the console": `server/test/docs-console-latency.test.ts`

- **Setup:**
  - `makeFixture()` and `bootAgent(fixture, {spawnPty: echoPty})` (`remoteHelpers.ts`);
  - a fixture ccd at `<home>/.local/bin/ccd` (`resolveSpawnCmd`, `agent/src/server.ts:258-260`). It is a python script that answers `caps` with the docs verbs and `docs-v1`, answers `docs-tree` with a canned 13-entry listing, and answers `docs-show` with random bytes of the size named in the path (behind the PNG signature for a `.png`, so `rasterVerdict` matches and the file route answers 200), echoing the pin and sha256 so check 8 passes;
  - a new helper, `server/test/throttledLink.ts: throttledProxy(targetPort, 12_500_000)` (time-based credit, 2 ms flush);
  - `connectFleet` through the proxy, and `buildServer` with `ccdRunner(fleet.runner, cfg)` and `fleet.state`.
- **Probes, throughout:** pty echo every 25 ms through `fleet.spawnPty`, and `fleet.client.caps()` every 100 ms.
- **Load:** a tree GET, then, concurrently, one 2 MiB `.md` and twelve 2 MiB `.png`, each sent with the marker and `sec-fetch-site: same-origin`.
- **Assertions:** all 13 answer 200. Pty echo p95 and max, and the caps round-trip max, are each at most `HOL_LIMIT_MS = ceil(DOCS_LANE_BYTES / 12.5e6 x 1000 x 1.5) + 150 = 528`.
- **Control, in the same file:** the same load through a test-injected pass-through lane must **exceed** `HOL_LIMIT_MS` (the lab analogue measured 2 022 ms). Otherwise the test fails with "the probe cannot see starvation". The measured separation is about 4x.
- **Running it.** Run it in the foreground. It is CPU-sensitive and joins the known load-sensitive list: re-run it in isolation before calling a red a break.

### 6.9 The field criterion (R1) and its contingency

The real link rate between the two boxes is UNMEASURED; the lab numbers come from loopback with a userland throttle. §7.8 gives the R1 procedure, run after W3's dark rollout and before W5 merges.

- **Pass:** the p95 of an exec round trip under a docs load at the class caps, minus its idle p95, is at most 250 ms (the approved §2 R1 bound).
- **Fail:** contingency `docs-chunked-reads` fires: a chunked `docs-show-range` verb becomes a precondition of W5's merge (W5's work may proceed; it does not merge first). It is built in its own run, W3b, between W3 and W5: the ccd verb, its own cap token (`docs-range-v1`), the agent grant and `REQUIRED_VERB_FLAG` entry, the builder and budget, the adapter, and the PWA's reassembly. It returns a file in bounded frames (at most 512 KiB of raw bytes each), each re-verified against the same blob or `fp`, so no single frame can hold the socket for long. It arrives under its own cap token; v1's argv and grants do not change. R1 is re-measured once it lands.
- **The class caps do not drop.** An earlier draft of this contingency lowered `DOCS_MAX_DOC_BYTES` and `DOCS_MAX_IMAGE_BYTES` to 1 MiB. That was superseded: it would override ruling U1 and make real committed docs unreadable (the largest default-ref doc is 1 300 991 B, and 12 blobs across branch tips exceed 1 MiB). Lowering `DOCS_LANE_BYTES` alone cannot help, because one frame is the unit of head-of-line blocking.

### 6.10 Mutation rows (§6)

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M6.1 | `laneAdmit` | `docs-policy.test.ts`: idle, full execs, over bytes, a second large job | delete or loosen any clause |
| M6.2 | FIFO and bounds | blocking doubles: the 33rd queued job or a 10 s wait gives `docs-busy {lane:'read'}` with zero extra execs; a non-docs route is unaffected; a closed request is dequeued | LIFO; no bound; no dequeue |
| M6.3 | Derived inequalities | `docs-budget.test.ts` computes both from the constants, plus `DOCS_LANE_QUEUE >= DOCS_MAX_IMAGES_PER_PAGE + 2` | raise a cap or lower the lane |
| M6.4 | Estimates from server facts | a size sent by the client has no effect; a listed size lowers the estimate; an unknown size uses the class cap | read the size from the query |
| M6.5 | Check 9 | the fixture answers 1 byte over `job.wire`: `malformed-answer {why:'oversize'}` | delete check 9 |
| M6.6 | `--max-bytes` before read (ccd) | `ccd-docs-show.test.ts`: a PNG of 2 MiB + 1 with `--max-bytes 2097152` gives `too-large {cap}` and the PATH recorder sees no `cat-file blob`; exactly the cap is ok; `--max-bytes 99999999` still hits the 4 MiB ceiling; a bad N gives rc 1 usage | check after the read; skip the `min` |
| M6.7 | Framed encoding rule (ccd) | a 3 MiB fixture with a quote every third character gives `base64`, with framed length within the bound (control: §2's old rule picks utf8 at 6 291 617) | compare the singly escaped length |
| M6.8 | Listing framed bound (ccd) | a fixture whose framed answer exceeds 1 MiB gives `too-many-entries {bytes}` | drop the guard |
| M6.9 | Single-flight and `gen` | two concurrent tree GETs: 1 exec; two file GETs for the same pin: 1 exec; a refresh's tree after a fetch does not join an earlier flight | drop the join; drop `gen` |
| M6.10 | Fetch lane | serial per project; at most 2 global; the 9th queued gives `docs-busy {lane:'fetch'}` | remove the semaphore |
| M6.11 | Cache | a second committed GET: 0 execs; the same blob under a new commit: 0; a draft always execs; the LRU evicts at 64 MiB; a failure is never cached; a provenance record older than 10 min execs | cache drafts or failures; drop the expiry |
| M6.12 | Console latency, with control | 6.8 | a pass-through lane (the control proves the probe can see it) |

## §7 Rollout, retirement and the implementation waves

**Tags.** C1–C5 mark the five corrections §7's design review made to earlier sections, each stated where it applies: C1, a caps list without `caps` is `caps-unknown`; C2, the python3 3.8 floor; C3, `not-granted` retries manually; C4, docs routes stay out of the coordination box-token census set; C5, `/docs` is never added to the worker's own denylist.

This section covers:

- how Docs reaches the two boxes and the phones;
- what `ccrc doctor` measures;
- how an operator retires a standalone docs server;
- which pre-existing defects this programme fixes;
- the waves a plan is written from.

Measured at `c62e22b9a` unless marked UNMEASURED.

- **X1:** a scratch PWA build from `pwa/` and `shared/` at `c62e22b9a`.
  - With `CCRC_SW_DENYLIST='/docs,/fleet/x'`, the built worker carries exactly one `denylist:[...]` with four entries.
  - With a patched `swDenylist` that throws, `'/wiki,/docs'` and `'/docs/'` fail the build (rc 1, message on stderr), importing the prefix from `shared/docs.ts` at config time.
  - Unset gives the two-entry default.
- **X2:** the fleet box's installed `server/dist-pwa/sw.js` (role `fleet`, release lane) carries the two-entry default. Which lane the server box runs is UNMEASURED.

### 7.1 Ordering and version skew

| Part | Box | Read from | When a new copy takes effect |
|---|---|---|---|
| ccd verbs and `_docs_py` | fleet | `~/.local/bin/ccd` (`resolveSpawnCmd`, `agent/src/server.ts:258-260`) | on the next exec. `ccrc update` places it at `_inst_bins`, before the agent restarts |
| `ccd caps`, including `docs-v1` | fleet to server | the agent seeds `verbCache` at boot (`agent/src/server.ts:883-889`); the `caps` op re-execs when ccd's mtime or size changed (`:738-747`) | the ready frame carries it (`client.ts:340-342`). The server polls `caps` every 60 s (`CAPS_REFRESH_MS`), so a ccd swap reaches the server within about a minute with no agent restart. Local mode reads it once at boot (`server/src/index.ts:177-179`) |
| Exec grants | fleet | compiled into the agent (`agent/src/whitelist.ts:378`, checked at `agent/src/server.ts:324`) | only when the agent restarts (`_inst_enable`, or `deploy.sh agent`) |
| Routes, hooks, lanes, cache | server | the server's service unit | at `_inst_enable` |
| PWA bundle and worker | server to phones | `$BOX_TREE_DIR/server/dist-pwa` | at the worker's next update check (7.3) |

`FLEET_PROTO` is unchanged: Docs rides the existing `exec` frame and adds nothing to `shared/agent-protocol.ts`.

| Server | Agent grants | ccd | Server's `ccdVerbs` | A docs call answers |
|---|---|---|---|---|
| pre-Docs | any | any | — | no docs routes. With a bundle, `GET /api/docs/*` hits the exempt `GET /*` wildcard and the not-found handler's `404 {ok:false,error:'not-found'}` (`server.ts:3368`); the POST matches nothing and is gated. The PWA renders "this server predates Docs" (M4.F6), never a docs word |
| Docs | not handshaken, or local mode before its boot read resolves | any | `null` | `caps-unknown` (503, auto), no exec |
| Docs | booted, but `ccd caps` failed | any | `[]` (seeded `?? []`) | **`caps-unknown`**: a list that lacks the token `caps` measured nothing, because every real `ccd caps` lists `caps` itself (`ccd/ccd:8200`). a gate that read only `capSupported` would say `unsupported`, which is the wrong remedy; §2 (a)'s tri-state gate folds this correction in (C1, M7.7) |
| Docs | pre-Docs | pre-Docs | list without `docs-v1` | `unsupported` (501), no exec |
| Docs | pre-Docs | Docs | list with `docs-v1` | the agent refuses; `{code:1, stderr:'forbidden'}` maps to `not-granted`. This happens only between `_inst_bins` and `_inst_enable`, and only while a Docs server is already running |
| Docs | Docs | Docs, python3 missing or below 3.8 | list with `docs-v1` | `helper-unavailable {detail:'python-missing' / 'python-too-old'}` (C2, M7.8) |
| Docs | link down after handshake | — | last list kept | the runner rejects with `disconnected`: `link-failed` (auto) |
| Docs, local mode | n/a | ccd copied by hand, no restart | stale boot list | `unsupported` until the server's service unit restarts; `ccrc update` restarts it itself |
| Docs | Docs | Docs | list with `docs-v1` | works |

**Release order: fleet box first, which is `ccrc rollout`'s default. No wave of this spec needs `--server-first`.** The 2026-10-12 spec's W5b does (its A23; §7.7).

- Every server read is gated on `docs-v1` before any exec, so a Docs server can only under-call an old fleet.
- Fleet-first also hides the `not-granted` window, because the old server does not call docs verbs.
- Rollback reads the table upward. `$REG/docs/fetch/...` stamps left behind are invisible to every registry glob (§2 row 43).

**`not-granted` (amended, C3):** retry is `manual` (it was none), and the sentence names both causes (§4.7).

### 7.2 `ccrc doctor`

**python3** stays a presence check (`ccd/ccrc-doctor-checks:173`, `:487-490`). Its reason text currently cites a ccd range that has no python3 in it. It becomes "ccd's session hook, its registry quoting and its Docs helper are python3". The version floor lives in one place, ccd's docs bash front (C2), and the `docs` check measures it through the verb.

Two new checks are appended to `CCRC_DOCTOR_CHECKS` after `models`. They follow the table contract (`:162-165`): verdicts go through `_dr_pass/_dr_warn/_dr_fail/_dr_skip`, every non-PASS carries a remedy, and the role comes from `_box_env_value "$BOX_ENV_FILE" CCRC_ROLE`.

**`docs`** (fleet half, W1):

1. **Role `server`:** SKIP ("no ccd answers Docs here; the fleet box's doctor measures it").
2. **Find ccd:** `ccd="$HOME/.local/bin/ccd"` (the path the agent execs). If it is not executable: FAIL, remedy `ccrc update`.
3. **Run the verb:** `_plat_timeout "$CCRC_DOCTOR_DOCS_TIMEOUT" "$ccd" docs-index --all </dev/null`, with `: "${CCRC_DOCTOR_DOCS_TIMEOUT:=20}"` placed beside `CCRC_DOCTOR_GH_TIMEOUT` (`:159`). The default equals `CCD_VERB_TIMEOUT_MS['docs-index']` (20 000 ms), asserted by `docs-budget.test.ts`.
4. **Classify the answer:**
   - rc 124: FAIL "did not answer within N s".
   - rc not 0: FAIL "ccd could not run docs-index (rc N: <first stderr line, 200 B>); it predates Docs or died", remedy `ccrc update`. An old ccd's unknown-verb arm gives exactly rc 1 with `usage: ccd {...}`.
   - stdout is not one JSON object with `.v==1` and `.verb=="docs-index"` (checked with `jq -e`, already required): FAIL.
   - `helper-unavailable`: FAIL with the python3 3.8+ remedy.
   - any other `ok:false`: FAIL naming the word.
   - `ok:true`: report **counts only, never project names**, because doctor output gets pasted. WARN when any row is `repo-unreadable` ("N projects under ccd's projects root, K served by Docs, U unreadable", with the `jq` one-liner that lists them); otherwise PASS.

This is the first doctor check that runs a ccd verb (read-only and bounded) against the live box. It also runs inside `ccrc update`'s closing doctor. A FAIL there is honest (the box updated, but Docs cannot run): `update` exits 3, and `rollout` relays it.

**`docs-sw`** (server half, W4):

1. **Role `fleet`:** SKIP.
2. **Find the worker:** `sw="$BOX_TREE_DIR/server/dist-pwa/sw.js"` (where both lanes put the bundle). Absent or unreadable: FAIL, remedy `ccrc update --force`.
3. **Shape check:** `grep -c 'denylist:\['` must be 1. Otherwise WARN ("this check knows the shape workbox emits"), with the remedy: hard-reload `/docs/` in a browser and check that the Docs screen renders.
4. **Prefix check:** extract the list and test it against an ERE built from `CCRC_DOCS_PAGE_PREFIX`. That is one literal `'/docs'` in the doctor file, bound to `DOCS_PAGE_PREFIX` by M7.3.
   - An entry equal to or under `/docs` FAILs: "the installed service worker refuses the app shell to /docs; Docs pages break on a hard load and offline". Remedy: "remove /docs from CCRC_SW_DENYLIST in the deploying machine's ~/.ccrc/deploy.env and deploy again, or move to the release lane: ccrc update".
   - `/docsy` passes.
5. **Otherwise** PASS.

The build already refuses such an entry (7.3). `docs-sw` is the only measurement of the bundle actually installed, which catches a hand-built bundle, a pre-Docs checkout, or a regression in the built-ins.

**No check probes a standalone docs server** in either direction: not its unit, its port or its proxy mapping. This keeps the ruling that this tree does not know such a tool exists (`ccd/ccrc:3412-3421`, `ccd/ccrc-doctor-checks:4612-4627`), and CLAUDE.md's rule against reading a live proxy mapping as the product's path.

**Fixtures (`server/test/ccrc-doctor.test.ts`):**

- `healthy()` plants `$HOME/ccrc/server/dist-pwa/sw.js` with the default denylist, and a stub `$HOME/.local/bin/ccd` that prints a canned ok `docs-index` line. Both checks then PASS, and `HEALTHY_SKIPS` (`:1271`) does not move.
- The canned lines come from one module, `server/test/docsIndexFixtures.ts`. `ccd-docs-index.test.ts` asserts that the real verb, run on matching fixture HOMEs, emits exactly those objects (with `elapsedMs` normalised), so the stub cannot drift.
- Whether `healthy()` already plants `~/.local/bin/ccd` is UNMEASURED; the W1 worker greps first.

### 7.3 The service worker and the `/docs` prefix

**Today:**

- The built-in denylist is `/^\/api\//` and `/^\/ws\//` only (`pwa/src/lib/sw-denylist.ts:40`).
- Extras come only from `CCRC_SW_DENYLIST` at build time (`pwa/vite.config.ts:63`), and only `deploy.sh` exports it (`deploy/deploy.sh:45`). `build-release.sh` sets no knob, and `ccrc update` installs the prebuilt bundle, so **every release-lane box serves the default** (X2).
- `/docs/*` pages are the shell: the server's not-found handler and the worker's `navigateFallback` both hand them `index.html`. Never add `/docs` to the worker's own denylist (C5; M7.2 pins that the default does not deny it).
- `/api/docs/*` is `NetworkOnly` and denylisted from the shell. Sandboxed frames bypass the worker entirely (lab 10).
- Offline, a Docs page shows the shell and its failure state only.

**Build-time refusal (W4).**

- `swDenylist(extra)` imports `DOCS_PAGE_PREFIX` from `../../../shared/docs` (the house form, `pwa/src/lib/feed.ts:9`).
- It **throws** on any normalised entry equal to that prefix or under it, with: "CCRC_SW_DENYLIST entry <p> covers /docs, ccrc's own Docs pages; a service worker that refuses them the app shell breaks them on every hard load. Remove it from CCRC_SW_DENYLIST (deploy.sh reads it from ~/.ccrc/deploy.env on the deploying machine) and build again."
- `vite.config.ts` calls it at config load, so the build fails (X1). `deploy.sh` runs under `set -euo pipefail` and builds before shipping, so nothing reaches the box.
- Only the Docs prefix is refused.

**Prose and tests that move with it (W4).** Each is edited in place, with its line count unchanged:

- `sw-denylist.ts:9-14` loses the sentence about the reference box's docs server. Its examples, including the docstring's `"/docs,/fleet"` and `/docs`, `/docs/`, `/docs/a/b` (`:29`, `:33-35`), become `/wiki` forms, plus one sentence saying `/docs` is ccrc's own and refused.
- `vite.config.ts:54-60` uses `/wiki` and points at `deploy/deploy.sh`'s header. The file it cites today, `deploy/ccrc.env.example`, never mentions the knob.
- `deploy/deploy.sh`'s header examples become `/wiki,/fleet`. They sit above the cited `:508-648` corpus, so no anchor shifts, and `deploy-coordinates.test.ts:141-142` pins only the export line.
- `pwa/test/sw-denylist.test.ts` switches every `/docs` example to `/wiki` (`:52-85`), keeping `:113-121`.

**Migrating a box that denylists `/docs` today.** This only happens with a `deploy.sh` build that has `/docs` in the knob. On such a box, `/docs/*` navigations bypass its worker and reach ccrc's fallback, so Docs works online and fails offline. The build refusal forces the first Docs deploy to drop the entry. The operator's one action is to remove `/docs` from their own `~/.ccrc/deploy.env`; ccrc never edits it.

**When a phone switches.** `registerType: 'autoUpdate'` (`vite.config.ts:19`) runs an update check every 15 minutes (`UPDATE_CHECK_MS`, `main.tsx:31`) and on every foreground. A deep link opened on a phone holding the pre-Docs bundle takes at most one reload:

1. the old shell shows the fleet;
2. the navigation's update check installs the new worker;
3. the reload lands on the Docs screen.

The shell's `frame-src` meta (§5.6.1) is in the bundle bytes, so the precache carries it. Nothing depends on replayed response headers.

### 7.4 Retiring a standalone docs server: operator steps

**First, the rich-docs spec's retirement gate** (its §9) (amended 2026-11-11; retirement parity, D-8287): retiring drops no feature, so these steps start only once every capability the old server has is kept in ccrc's reader (that spec's §6 parity table, its Kept and Open rows resolved, the private draft-review store included) and a side-by-side check against the old server finds nothing missing. Until then both keep running.

**ccrc performs none of these steps.** No ccrc code or check names such a server, its forwarder, its proxy mapping, or the operator's global `CLAUDE.md`. The README carries a short form (7.5). These steps use roles, not names: substitute your own proxy, your forwarder unit, your docs-server unit and `<old-port>`.

> **Warning.** A docs server that passes raw HTML through must never stay mapped on an origin that also serves the PWA. Any page it answers there runs script on the same origin as the PWA's session cookie, and ccrc's mockup sandbox cannot reach bytes another app sends. That is why removing the mapping is Step 1, before any verification.

**Step 0, preconditions.**

- Both boxes run a Docs release: check `ccrc version`, `/health`'s `version`, and the phone's build line after one foreground.
- On the fleet box, `ccrc doctor` shows `docs` PASS (or an accepted WARN) and `python3` PASS. On the server box it shows `docs-sw` PASS.
- For a `deploy.sh` user, `CCRC_SW_DENYLIST` no longer contains `/docs`.

**Step 1, remove the `/docs` mapping from your proxy.** Do this on every origin that also serves the PWA, before anything else. Until it is gone:

- one URL is answered by two apps: a phone whose updated worker hands `/docs` to the ccrc shell gets native Docs, while a browser without that worker gets the old server;
- the old server's raw HTML is live on the PWA's origin.

Use your proxy's own help for the syntax; this spec gives none.

**Step 2, verify the native path on `CCRC_ORIGIN` through the in-app Docs door.** Do not type `/docs` URLs. In-app navigation never leaves the page. Verify by content, never by status, because the SPA fallback answers 200 for any path:

1. The projects list appears, with non-zero counts where you expect specs.
2. A spec's header shows a served ref such as `refs/remotes/origin/main` and a short commit. Compare it with a read-only `git -C <that project's main checkout> rev-parse --short origin/main` on the fleet box.
3. Open the Docs link on the session card of a session whose worktree holds a branch with an uncommitted spec. It opens `?ref=<that branch>` and shows the spec with a draft badge, and Open committed version works. This includes an unpushed branch, the case the old tool answered falsely.
4. In a signed-out private window, `https://<your-origin>/api/docs/projects` returns 401 JSON when auth is armed (403 `foreign-request` when it is not), never a listing.
5. Optionally, read-only on the fleet box: `ccd docs-index --all | jq '.projects[] | {project, state}'`.

**Step 3, move your link convention.** This lives in your own global `CLAUDE.md`, which ccrc does not edit.

- Chat links become `https://<your-origin>/docs/<project>/<section>/<path>`, with `?ref=<branch>` for unmerged work.
- `<project>` is the directory name under ccd's projects root, as `docs-index` lists it, not a docs-server config label. A root your old server served that is not such a directory is reached with `?ref=<its branch>` on its parent project. A folder outside ccd's projects root is not moved: it is read through the reader's own outside-folder feature (rich-docs spec G3) (amended 2026-11-11; retirement parity, D-8287).
- Durable links stay GitHub blob URLs (`https://github.com/<owner>/<repo>/blob/<default-branch>/<path>`). The page's View on GitHub builds one when the tree answer names a GitHub origin. A Docs URL never belongs in a ticket, a PR or tracked text.
- Links on any other origin that also serves the PWA stop working once auth is armed: the cookie is host-only (`auth/cookie.ts:110-122`) and passkeys bind `CCRC_RP_ID`. Rewrite them to `CCRC_ORIGIN`.

**Step 4, stop your forwarder unit**, if one bridged the proxy to the docs server's box. Run `systemctl --user disable --now <your-forwarder>.service` on that box.

**Step 5, stop your docs-server unit:** `systemctl --user disable --now <your-docs-server>.service`.

- Keep its directory; its configuration and history are yours. A dormant second copy elsewhere is yours to keep or remove.
- Stopping it also removes an unauthenticated listener and a second writer of remote-tracking refs in your clones.

**Step 6, check.**

- The old path on every origin that serves the PWA reaches ccrc's shell or nothing, never the old server.
- `ss -ltn | grep ':<old-port>'` prints nothing on the old server's box.

**Rollback:** re-enable the units. If you need the old server reachable again, map it only on an origin that does not serve the PWA. ccrc changed none of these.

### 7.5 README and repository prose (W7 unless marked)

All of this text is public. Use placeholders only (`<your-origin>`, `<project>`, `example-org/example-repo`): never a real host, tailnet, project list, username or port, and never a docs-server URL. New README text cites functions and verbs by name, never `ccd/ccd:N`, because the README's own `file:line` refs are audited.

1. **`## Docs`**, placed before `## Fleet coordination` (`README.md:1966`). It covers:
   - scope: the four `DOC_SECTIONS` of each project under ccd's projects root, and the page grammar;
   - default view: the origin default branch, never drafts, plus the hint;
   - drafts: `?ref=<branch>` from the one worktree holding it, overlaid only when that worktree's HEAD is the served commit (otherwise a hint); a detached worktree never counts; two holders mean committed only; qualified refs force a side; `view=committed`;
   - freshness: stale 10 min after the last attempt, failures retried after 60 s except a branch origin lacks, which waits the full 10 min; auto-refresh only for a resolved ref; and the chip refreshes;
   - what Docs writes in your repositories: one `refs/remotes/origin/<branch>` per refresh, with no `FETCH_HEAD`, prune or `set-head`;
   - what Docs writes in ccd's registry: `~/.cc-sessions/docs/fetch/...` stamps, mode 0600, safe to delete;
   - rendering: client-side Markdown with no raw HTML; HTML mockups only in a sandboxed srcdoc frame, pre-scanned, with scripts off until tapped and external origins loaded only by a per-view tap; SVG only as an image;
   - Share and Export (amended 2026-10-13): what Share sends (a GitHub permalink at the commit the page opened), when it refuses, and the access note; what an Export holds (the leaf as shown, its provenance and its inlined images, and nothing of ccrc's); Download against Export; drafts under the banner; a mockup export as a static snapshot;
   - limits: the §2 and §6 caps, and the lanes;
   - offline and auth: shell only when offline; the ordinary Docs routes remain session-gated, never exempt, and use no box token. The README's auth census records gate reason 9 for R1's `POST /api/review/open`: the body token is the credential, and the door reads neither session nor box token. The review page is a later class 9 entry, not an R1 route (amended 2026-11-20; draft review, X3, D-8765);
   - requirements: python3 3.8+ on the fleet box and a ccd advertising `docs-v1`, measured by doctor's `docs` and `docs-sw`;
   - the failure list, which is `DOCS_FAILURES`.
2. **`### Moving off a standalone docs server`:** 7.4 as one-line bullets, opening with the Step 1 warning.
3. **Requirements** (`README.md:132-133`; `:311` lists python3 with no reason and stays as it is): python3 is also "ccd's Docs helper (Python 3.8 or newer)".
4. **Architecture, HTTPS paragraph** (`:2851-2857`): the knob is documented in `deploy/deploy.sh`'s header, not in `deploy/ccrc.env.example`; `/docs` is ccrc's own route, and a build refuses a denylist entry that covers it.
5. **Deploy ordering** (`:3192-3197`): Docs follows fleet-first and needs no `--server-first`. Local mode reads `ccd caps` once at boot, so a hand-copied ccd needs a server restart (`ccrc update` does it).
6. **`CLAUDE.md`, two-box topology paragraph:**
   - Its last sentence, about the tailnet docs preview, becomes: "ccrc serves its own Docs reader at `/docs`, behind the session gate (README `## Docs`). An operator may still run an older docs preview beside it; that is operator plumbing outside ccrc, and nothing in this tree knows about it."
   - The deploy bullet's "the agent caches `ccd caps` at boot" becomes "the agent reads `ccd caps` at boot and re-reads it within a minute of ccd changing".
   - Grep `server/test`, `pwa/test` and `agent/test` for pins on either phrase first. None were found; whether any exist elsewhere is UNMEASURED.
   - The known load flakes bullet gains `docs-console-latency` (§6.8).
   - No edit to the box-token bullet (C4).
7. **`docs/superpowers/`:** this spec and its plans follow the same rules. A plan's deviations are minted by the allocator when they fire, never typed ahead. Contingencies are named by slug: `docs-chunked-reads`, `docs-fetch-keeplist`, `mockup-scripts-confirm`, and, amended 2026-10-13, `export-share-file` (§4.17) and `mockup-export-flat` (§5.6.9).

### 7.6 Pre-existing defects

There are three, found in §2's decisions and verified at `c62e22b9a`. This programme fixes what Docs depends on. The rest ships as two small PRs outside the Docs waves, after W3 (ruling U5).

| Defect | Inside the Docs waves | Outside the Docs waves (after W3) |
|---|---|---|
| 3. No error boundary (`main.tsx:13-17`; none in `pwa/src`) | **Fixed in W4** (root, detail, chat item; doc body in W5; §4.12). The Markdown renderer is shared with chat, so the fix is not deferred | — |
| 2. No security headers anywhere | **The Docs part is fixed:** every `/api/docs/*` response carries §5.3's set (W3), and the shell carries `frame-src 'none'` as a bundled meta (W6) | a second small PR: a global `onSend` baseline (`nosniff`, `Referrer-Policy: no-referrer`, `frame-ancestors 'self'`), registered beside `installGate` (`server.ts:528`), which never overwrites a header a route set. It adds no `frame-src` (the meta owns it) and no `script-src` |
| 1. A pre-existing route defect: an existing session-gated GET outside Docs that mutates git state on the fleet box. As in §0, this spec adds no further detail before disclosure | Docs does not touch it, and the Docs waves neither depend on it nor change it | reported privately through GitHub private vulnerability reporting (`SECURITY.md` asks for it). Fixed in its own small PR; disclosed once merged |

### 7.7 The implementation waves

There are eight waves in this spec, W1-W7 plus W5h (amended 2026-10-15; W5h). W5b and W8 come from the 2026-10-12 spec (`docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md`, its §8), and are listed here too so that the order reads in one place (amended 2026-10-13). Each is one run row, with one worker and one reviewer run, except W5, which runs as three, and W5h, which runs as two (amended 2026-10-15; W5h).

**W5 and W5h** (amended 2026-10-15; W5h). W5 now runs as three runs, each with its own plan, PR and review: part 1 (the Docs screen, #402), Share, and Export. A dedicated wave, W5h, between W5 part 1 and W5's Export run, moves highlighting off the main thread (§0 `offthread-highlight`). W5h is two run rows, each with its own plan, PR and review (coordinator, 2026-10-15). W5h-a ships the worker path, the store, the check, the measurement page and the constants at provisional starting values, with part 1's bounds still in force. Once W5h-a is deployed, the operator runs R19 (§7.8). W5h-b then sets the measured values and, in a commit of its own, retires part 1's main-thread highlight bounds. R19 measures the build installed on the operator's phone, so it cannot run before W5h-a is deployed.

- **Dependencies:** **W1 → W2 → W3 → W5 → W6 → W7**, and **W1 → W4 → W5**. W4 runs in parallel with W2 and W3. W5b follows W5 (operator, 2026-10-13). W8 follows W5b, W6, W7 and the shared library's v1 (the 2026-10-12 spec's §8), and W5h-b (amended 2026-10-15; W5h). Inside W5 (amended 2026-10-15; W5h): part 1, then W5h and Share in parallel, then Export, then W5b. Export waits only for W5h-a, which carries the store and its contract; W5h-b does not hold Export back. W6 follows Export. W7 does not wait for W5h-b (amended 2026-10-15; W5h).
- **Releases:** every merge to `main` becomes a prerelease. Boxes move only through `ccrc rollout`, fleet first.
- **Outside the waves:** the two small PRs of 7.6 land after W3.
- **The ccd slug fix** (amended 2026-10-13; decision 11, §3.11) is a third small PR, independent of the waves.
  - It edits `_gh_repo_slug` and the helper's `slug_from_url` in lockstep, and keeps M3.12's parity with the new corpus cases.
  - It follows W1's housekeeping below: restamp, citation re-measure, `session-hook`.
  - It is made now, as ruled: a small standalone PR, rolled fleet first, independent of the waves.
  - The waves do not wait on it. W5's L0 `bad-slug` refusal covers dot segments either way; only this fix covers a relative-path origin and a stacked prefix.
- **Edits to the 2026-10-12 spec, made in the same change** (amended 2026-10-13; coordinator, 2026-10-13). This change edits that spec too. Each edit there is marked "(amended 2026-10-13, Share/Export)":
  - A2a: the sentence saying that spec owns the worker carve-out, and that this amendment does not repeat it, is replaced. M5.16 owns the carve-out, and M9.14 is now a cross-reference to it.
  - A2b and M8.10: `docs/export/buildExport.tsx` is kept beside `MockupFrame.tsx` and `ReaderFrame.tsx` for `<iframe` and `srcDoc`, and `docs/export/policy.ts` beside `mockup/policy.ts` and `reader/policy.ts` for `default-src 'none'`. M8.10's mutations gain dropping either allowance.
  - Its W8 row: W8 owns the decision on what Export means on the reader path (§4.13), and its reader copy op goes through `copyText` (M4.SH7).
  - G9: its two taps hold only once W6's script-text census lands (§5.6.3).
  - RD23, W5b's placement, is answered: after W5. Its §8 sentence, Figure 3's edge and caption, the W5b row and "Waiting on you" now say so.
  - Its decision log gains RD32, which records these edits.
- **Edits to the 2026-10-12 spec for W5h** (amended 2026-10-15; W5h), made in the same change and marked there "(amended 2026-10-15; W5h)":
  - its §8 order, Figure 3, W5 row and W5h rows: part 1, then W5h (W5h-a, then W5h-b) and Share in parallel, then Export after W5h-a and Share, then W5b; its decision log gains RD33, with the sentence that opens §10, and its "Later" list W8's ruling on the divergences below;
  - its A6, A22 and W8 row gain a cross-reference: W5h's highlight worker serves chat, the plain fallback, text leaves and Export on the plain tree, while the library's `render()` keeps its own highlighting. W8 rules on the colouring difference between the two paths, the highlight.js version split and the two grammar sets;
  - its A2a, A2b and M9.14: M5.16 admits a third worker file, `lib/markdownHighlightWorker.ts`, with its own planted control (§5.8);
  - its §1.4 terms gain two, "Highlight worker" and "C24"; its §3.4 Highlighting row and its §4.6 fallback bullet say that ccrc's own code is coloured by W5h's worker, not by `render()`;
  - its §7 intro names R19 beside R1-R3, and its W4 row and "What stays unchanged" add W5h's amendments of M4.M1 and M4.P10 and its re-proof of M4.H1;
  - its "In short" gains a W5h bullet, and its "Where things stand" an Agreed line;
  - the three library requests of §0 `offthread-highlight` are recorded there, in §8.

| Wave | Box | Ships | Rows | Gate / measurement | Rollout |
|---|---|---|---|---|---|
| **W1** ccd reads docs | fleet (ccd), L0 | `shared/docs.ts`: every §2 type with the §3 amendments, grammars, caps and class caps, `DOCS_FAILURES` (with the §3.7 and §5 words), `DOC_SECTIONS`, `contentClass` and the raster table, `admitDraft`/`entryView`, `DOCS_FAILURE_RETRY`, `resolveDocRef`, the page grammar and `docsApi`, `githubBlobUrl`, `DOCS_RESPONSE_HEADERS`. `ccd/ccd`: the four verbs at their final arity (`--ref`, `--max-bytes`), `_docs_py` with the framed encoding and listing bounds, the `github` field, the 3.8 floor probe, arms, usage, caps lines with `docs-v1`, and amended comments; **restamped last**. `ccd/ccrc-doctor-checks`: `docs` and the python3 reason | §2 rows 1-43, 45 (ccd half: the dispatcher arms and `docs-v1` in `KNOWN_CAPABILITY_TOKENS`), 48, 53 (L0 half: the `admitDraft`/`entryView` table and `DOCS_FAILURE_RETRY` exhaustive), 55-59, 61 (ccd half: `lockAgeMs`; its PWA rendering lands in W5), 62 (ccd half), 63-65; M3.1-M3.3, M3.11, M3.12; M5.3, M5.7 (their L0 cases, in a new `server/test/docs-shared.test.ts`; M5.3's leaf-routing half lands in W5 and M5.7's mockup-resolution half in W6); M6.6-M6.8; M7.3 (TS half), M7.4 (less its runner-budget clause), M7.6 (`docs`), M7.8 | R3 (lab) | optional `ccrc update --to <W1 tag>` on the fleet box. It is harmless, and its `ccrc doctor` is the first proof on a real box |
| **W2** grants and adapter | fleet (agent), server L1-L3 | `agent/src/whitelist.ts`: 4 `REQUIRED_VERB_FLAG` entries and grants, plus agent type tests. `server/src/ccdargv.ts`: `DOCS_CAP` and builders. `runner.ts`: 4 budget rows. `server/src/docs/policy.ts` (L1: query parser, provenance, lane admit, use of the headers table, cache-control, refreshDue, fetchBranchFor, `DOCS_FAILURE_HTTP`); `ports.ts` (L2, consumer-declared `DocsReader`/`DocsFetcher`); `ccdsource.ts` (L3: tri-state gate with C1, classification, redactor, checks 8-9). The docs ring guard appended to `single-definition.test.ts` | §2 rows 44, 45 (the gate cases, with `DOCS_CAP`), 46, 47, 53 (L1 half: the `refreshDue` table and `DOCS_FAILURE_HTTP` exhaustive), 62 (L3 half); M3.4 (L1 half), M3.9, M3.10; M6.1, M6.3-M6.5; M7.4 (runner-budget clause, with `docs-budget.test.ts`), M7.7, M7.10 | — | none needed; it rides a later rollout |
| **W3** routes | server | `server/src/docs/routes.ts`, `hooks.ts` (provenance, response policy), `lane.ts`, `cache.ts`; the plugin registration beside `registerUpdateRoutes`; wiring in `index.ts`; census updates; `docs-console-latency.test.ts` | §2 rows 49-52; M3.4-M3.8, M3.13-M3.15; M5.1, M5.2, M5.4-M5.6; M6.2, M6.9-M6.12 | **R2 and R1** on the real link, after the dark rollout | **dark rollout to both boxes required**, fleet first: the API is live and session-gated, with no UI door |
| **W4** PWA foundation | PWA + doctor file | golden test first; `lib/markdown.tsx` extraction with chat unchanged; iterative `remarkAlerts`; `RenderBoundary` (root, detail, chat item); `useLocation`; the `swDenylist` refusal with its prose and tests; `docs-sw`. Chat hardening (U3): the chat nesting pre-scan, the parse pipeline, the worker and runner for messages over 4 KiB, `renderHast`, the highlight cap, the five direct dependencies, and the chat refusal of root-relative and protocol-relative image sources | M4.R1, M4.R3, M4.M1, M4.M2, M4.P1-P8, M4.P10-P12, M4.H1, M4.B1, M4.B3, M4.B4, M4.C1-C3; M7.2, M7.3 (doctor half), M7.5, M7.6 (`docs-sw`), M7.9 | build verification: the worker chunk is emitted and precached | optional; phones update with no visible change beyond crash resilience |
| **W5 part 1** Docs screen (amended 2026-10-15; W5h) | PWA + L0 (`shared/docs.ts`) | The Docs screen, #402 (operator, 2026-10-13: W5 runs as separate runs; amended 2026-10-15: three of them, part 1, Share and Export). **First task, L0 (amended 2026-10-13):** the `GithubTarget` widening (`repo`, `root`), `githubPermalink`, the private `githubUrlAt`, and its two refusals `bad-slug` and `bad-target` (§3.11), with their rows in `server/test/docs-shared.test.ts` and a describe appended to `single-definition.test.ts`; its consumer `DocLink` follows in the same wave. Then: `DocsScreen`; `api.docs.*` with the marker header; views, truth line, banners, failures; the door and session links; `DocMarkdown` with the docs URL and image policy; the image queue; raster object URLs and SVG `data:` images; text/other leaves; `view=committed`; GitHub links; auto-refresh; re-fetch on sign-in; contrast and tap-target registrations; the required `browser (pwa)` job (U4) with M5.B5 and M5.B6. Share and Export move to their own rows below; whatever of them part 1 already landed (its plan records what) is reused there, not rebuilt. From the 2026-10-12 spec: the docs-profile `<br>` (its A16, M9.1). Ruled 2026-10-13: the bounds on W4's r10, r11 and 2-2 in the shared Markdown components, which chat shares (§4.10). Amended 2026-10-15: part 1 ships these bounds as they are: the word, line and whitespace bounds, the per-grammar block caps for `typescript`/`javascript` and `rust`, the scan and markdown page budgets, and the xml subLanguage strip. They leave a crafted-input freeze: a fence of a shape their sweeps did not cover can still hold the main thread. W5h closes it (§0 `offthread-highlight`) | §2 rows 54, 60, 61 (PWA half: the 3 s retry and the stale-lock rendering), 66, 67; M4.R2, M4.R4, M4.L1, M4.L2, M4.P9, M4.H2, M4.U1-U7, M4.T1-T7, M4.F1-F6, M4.A1-A3, M4.B2, M4.S1; M5.3 (leaf-routing half), M5.17, M5.18, M5.20; M5.B5, M5.B6. Amended 2026-10-13: M3.11 (its `repo`, `root`, `bad-slug` and `bad-target` rows), M3.16-M3.18; M9.1 (the 2026-10-12 spec's A16) and W4's profile-equality case as A16 amends it; and the W5 halves of rows W4 proved on stand-ins: M4.R1, M4.B1, M4.P1, M4.P6, M4.P7, and M4.P12 with its mutation "count only after render". Ruled 2026-10-13: a case and a mutation row in W5's plan for each of the r10, r11 and 2-2 bounds. Amended 2026-10-15: M4.SH1-SH8, M4.EX1-EX16, M5.B9 and the 2026-10-13 halves of M4.T7, M4.S1 and M5.17 move to the Share and Export rows below | merge gate: **R1 and R2 recorded as passing** in the plan. Ruled 2026-10-13: the r10, r11 and 2-2 bounds in place, each value measured and stated in the plan, and each case and mutation row green (§4.10). Amended 2026-10-15: Export's gates move to its row below | fleet-first rollout (W5's L0 change is additive: no wire field, route or argv, so fleet first still holds); the Docs screen is live on the dev channel, with no Share or Export (amended 2026-10-15; W5h). Retiring a standalone docs server (7.4) follows W7, because HTML mockups land only in W6 |
| **W5h-a** highlighting off the main thread: the worker path (amended 2026-10-15; W5h) | PWA | §0 `offthread-highlight`, as the review recommended it:<br>- `lib/highlightGrammars.ts` (a private `hljs.newInstance()`, part 1's 15 grammars and aliases, and the xml strip) and `lib/highlightNames.ts` (pure data: names, aliases and labels), held equal by a test;<br>- `lib/markdownHighlightWorker.ts`: one block per job, `{id, lang, code}` to `{id, result}`, an HTML cap before posting, a content LRU, and a `mode:'line'` retry;<br>- `markdownRunner.ts` generalised to a typed runner: the parse runner's behaviour unchanged, plus a ready handshake with `HIGHLIGHT_BOOT_BUDGET_MS` and a `detach` abort for the highlighter only. `HighlightOutcome` is its own union, and `ParseOutcome` keeps its eight arms;<br>- the singletons `docsHighlighter` and `chatHighlighter`, each spawning through one literal `new Worker(new URL('./markdownHighlightWorker.ts', import.meta.url), {type: 'module'})`, written once in the exported `spawnHighlightWorker()` that R19's page reuses (amended 2026-10-15; W5h), so the build emits a second worker chunk;<br>- `lib/highlightStore.ts`: content keys, `peek`, `request`, `subscribe`, page ceilings, eviction and `settled()`;<br>- `CodeBlock` reads the store through `useSyncExternalStore`, renders plain first, and inserts the worker's HTML only after the strict check (§4.10). `SharedPre` carries the store instead of a boolean budget;<br>- the wiring for `DocTree`, `DocParse` and the text leaf, and `detachUrls` without its highlight sums;<br>- chat's stores on both paths, with the streaming debounce, and chat's ceilings per message;<br>- the new constants in `lib/markdownLimits.ts`: `HIGHLIGHT_BLOCK_DEADLINE_MS`, `HIGHLIGHT_BOOT_BUDGET_MS`, `HIGHLIGHT_PAGE_WORKER_MS`, `HIGHLIGHT_PAGE_MAX_TIMEOUTS`, `MD_HIGHLIGHT_MAX_HTML_CHARS`, `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` and `HIGHLIGHT_STREAM_DEBOUNCE_MS`, at provisional starting values (§7.8 R19), marked provisional in the source;<br>- the scans and pins of §7.10;<br>- R19's measurement page (§7.8), which stays shipped after W5h;<br>- the store and its publication through `HighlighterContext`, a context W5h-a builds and owns, with the store's `settled()` and provenance contract, handed to Export. Export's run builds the settled-outcome context and composes the two (amended 2026-10-15; W5h).<br>Part 1's bounds stay in force beside the worker path, applied from `highlightNames.ts`'s data (§4.10). Outside the critical path: the three library requests | M4.H3-M4.H20 and M4.H22 (at the provisional values), M7.11 and M7.12 (§7.10); M4.C4 and M4.C5 (§4.15); M4.H1 and M4.H2 re-proved through the store (M4.H2 on nine distinct blocks); M4.H3's message clause, which pins the highlight worker's `postMessage(` until W6's M5.16 carries it (§5.8); M4.M1 and M4.P10 unchanged, over settled output; part 1's rows for its highlight bounds, unchanged | merge gate: every row named here green, M7.11's built no-DOM case and precache check among them, with part 1's rows still green beside them | fleet-first rollout (PWA only: no route, wire field or argv); phones take it at the worker's next update check (7.3). It must reach the operator's box on the dev channel before R19 can run |
| **W5h-b** measured values, and part 1's bounds retired (amended 2026-10-15; W5h) | PWA | After R19 (§7.8), in its own PR: the seven constants set to the measured values, each with its basis stated in `lib/markdownLimits.ts` and in the plan; then, in a commit of its own, all of part 1's main-thread highlight bounds retire: the word, line and whitespace bounds, the per-grammar block caps for `typescript`/`javascript` and `rust`, and the scan and markdown page budgets, with their labels and the data `highlightNames.ts` holds for them (operator ruling 3). The xml subLanguage strip, `MD_HIGHLIGHT_BLOCK_MAX_CHARS` and `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` stay, re-argued as bounds on input crossing to the worker. The residual note in `lib/markdownLimits.ts` is rewritten (§4.9). The measurement page stays | M4.H22 at the measured values; M4.H23; part 1's rows for the retired bounds, re-pointed as their code is deleted: each is marked retired and names the guard that replaces it, M4.H7, M4.H12 or M4.H23 (§4.9, §7.10) | merge gate: R19 run on the operator's phone, and its values stated in the plan. The retirement commit lands only if R19 shows every real block inside `HIGHLIGHT_BLOCK_DEADLINE_MS`, set no higher than the operator's per-block bound (§7.8); if it does not, part 1's bounds stay and the numbers go to the operator | fleet-first rollout (PWA only) |
| **W5 Share** (amended 2026-10-15; W5h) | PWA | Share (§4.16): `share.ts`, `ShareSheet`, `pinFor`, the access note and the drafts warning, and the Share chrome's contrast and tap-target registrations. Share renders no body and never highlights, so it runs in parallel with W5h (§0 `offthread-highlight`). Where Share and W5h touch the same files, the second to merge takes `main` and re-measures | M4.SH1-SH8, less M4.SH3's and M4.SH8's Export halves, which the W5 Export row carries (amended 2026-11-02; Share); M4.EX12's Share half (Share disabled while the pin differs); M4.T7 as amended 2026-10-13 (its `share.ts` clause); M4.S1 as amended 2026-10-13 (the Share chrome) | merge gate: part 1 merged, and every Share row green | fleet-first rollout; Share is live on the dev channel |
| **W5 Export** (amended 2026-10-15; W5h) | PWA | Markdown, text and image Export (§4.17): `ExportSheet`, `docs/export/*`, `saveBytes` and `downloadExport`, `ExportAssets`, `imagePinFor` and the settled-outcome context, which Export composes with W5h-a's `HighlighterContext` to reach the page's highlight store (amended 2026-10-15; W5h); and the Markdown CSS move to `lib/markdown.css` (§4.14). Amended 2026-10-15: the static pre reads W5h's page highlight store by peek only, so Export makes no highlight.js call and no worker call. Export waits, disabled and reading "Highlighting…", until the store is settled, a wait the page ceilings bound. Its provenance says when colouring was partial or dropped, by class (§4.17) | M4.SH3's and M4.SH8's Export halves, moved from the W5 Share row (amended 2026-11-02; Share); M4.EX1-EX16 (M4.EX15's settled outcome includes the page highlight store, amended 2026-10-15, and carries the "Highlighting…" clause moved from M4.H12); M4.T7 as amended 2026-10-13 (`provenance.ts`, `buildExport.tsx`); M4.S1 as amended 2026-10-13 (the moved Markdown entries, the Export chrome and `export.css`); M5.17 as amended 2026-10-13; M5.B9; M4.EX17, M4.EX18 and M4.H21 (amended 2026-10-15) | merge gate: W5h-a and Share merged (W5h-b does not hold Export back); §4.17's W5 measurements recorded (React's head order and `<style>` text among them), M5.B9 green; an Export build time over the parse budget goes to the operator (§4.17). Measured with W5h in place, that time holds no highlight.js work | fleet-first rollout; Export is live on the dev channel. W5b follows |
| **W5b** parity, server half (the 2026-10-12 spec; amended 2026-10-13) | fleet (ccd), server, PWA | that spec's §8: the sections `vision` and `promise`, `docs-log` and its route, and the `at=<sha>` page key. It follows W5 (operator, 2026-10-13), that is W5's Export run (amended 2026-10-15; W5h), so W5 builds four sections and no `at=` key. It re-derives Share's rows for a version view (§4.13) | that spec's M9.2-M9.9, M9.11-M9.13 | that spec's | `--server-first` (that spec's A23); the agent restarts for the grant |
| **W6** mockups | PWA | `MockupView`, `MockupFrame`, `mockup/{policy,prescan,parse,plan,css,load,origins}.ts`, `buildSrcdoc`, the click guard, the load watcher, the census, Source, Download, `frame=full` and New tab, and the per-view Load external opt-in (U2); the `frame-src 'none'` meta in `pwa/index.html` and the `build-pwa` grep step. Amended 2026-10-13: mockup Export (§5.6.9: `mockup/exportMockup.ts` and the wrapper's arm of `export/buildExport.tsx`); the script-text census (§5.6.3); `MOCKUP_MAX_OPEN_FORMATTING`, then the re-derived `MOCKUP_MAX_TAGS` (§5.6.2); M5.16 as rewritten, with the worker carve-out, W5h's third worker file (amended 2026-10-15; W5h) and the export allowances | M5.7 (mockup-resolution half), M5.8-M5.16 (M5.16 as rewritten), M5.19, M5.21 and M5.22 (both as amended); M5.EX1-EX7; M5.B1-B4, M5.B7, M5.B8 (as amended), M5.B10, M5.B11 | DOMParser measured in Chromium on the worst deep shape at `MOCKUP_MAX_DEPTH`/`MOCKUP_MAX_TAGS`, with the limits lowered if it exceeds about 1 s; the committed mockups' counts recorded; one manual phone pass of the M5.B fixtures plus the busy-loop fixture (`mockup-scripts-confirm` if the phone does not isolate the frame). Amended 2026-10-13: the formatting-reconstruction shape measured before `MOCKUP_MAX_OPEN_FORMATTING`'s value is fixed, then `MOCKUP_MAX_TAGS` re-derived; the phone pass extended as §5.7 says (`export-share-file`, `mockup-export-flat`) | fleet-first rollout |
| **W7** docs and release | docs | README and `CLAUDE.md` (7.5), including the Share and Export prose; the whole-branch review | topology-clean; README citations (`session-hook`); deviation-refs; `box-token-census` (proves the bullet is untouched) | — | promote to `stable` (needs a green `full-suite` on the commit, which now includes `browser (pwa)`), then `ccrc rollout`. The operator's 7.4 follows; it is not a wave |
| **W8** reader frame (the 2026-10-12 spec; amended 2026-10-13) | PWA | that spec's §8: the shared rendering library, mounted in a sandboxed reader frame with a checked bridge, and the plain pipeline as its fallback. It owns the decision on what Export means on the reader path (§4.13), and appends its frame, policy and bridge to M5.16 while keeping this spec's allowances. The first is in that spec's W8 row, and the second in its A2b and M8.10, all edited in the same change (above). From W5h (amended 2026-10-15; W5h), W8 leaves W5h's highlight worker serving chat, the plain fallback, text leaves and Export on the plain tree, while the library's `render()` keeps its own highlighting. W8 rules on the colouring difference between the two paths (whole blocks under a deadline, against C24's line by line), the highlight.js version split, and the two grammar sets. W8 follows W5h-b, so it inherits the worker with part 1's bounds already retired (amended 2026-10-15; W5h) | that spec's M8.1-M8.22, M8.B1-B8, M9.10 | that spec's | that spec's |

**W1 is the largest wave.** The plan splits it into W1a (runner, discovery, grammar, `docs-index`, `docs-tree`) and W1b (`docs-show`, `docs-fetch`), each with its own restamp and citation re-measure. Both halves are tasks inside the one W1 run row, with one worker and one reviewer; they are not separate waves.

**W1 housekeeping, in order:**

1. the ccd edits;
2. restamp with `markGenerated` (exactly one marker line, `ownership.test.ts`);
3. re-measure the citation corpus (the caps lines shift every cited `ccd/ccd` anchor after the caps block);
4. run `session-hook.test.ts`.

Rebase often: two branches that edit `ccd/ccd` conflict on line 2.

### 7.8 Field measurements

**R3, status and worktree cost (W1, lab only; never against a live repo or HOME).**

- **Setup:**
  - a scratch HOME, seeded the way `makeCcdHarness` does;
  - a `git clone --shared` of the main checkout of the fleet project with the most worktrees (it reads the live object store and writes nothing to it);
  - as many `worktree add`s as a read-only `git worktree list --porcelain` counts on the live checkout;
  - 36 dirty docs in one holder.
- **Measure:** time `HOME=<scratch> ccd docs-tree --project <p> --ref <held branch>` once cold and 10 times warm.
- **Pass:** warm p95 at most 2 s, and the first run at most 8 s. Otherwise record the numbers and re-derive the read-lane wait before W3 merges.
- **Either way:** assert on the clone, with a lowered bound, that the draft phase degrades to `unreadable {step:'status'}` while the committed listing survives.

**R2, fetch authentication through the agent's environment (operator, after W3's dark rollout; the real `~/.gitconfig` is the thing measured).**

1. Group the projects by the shape of `remote.origin.url`, read-only: https with a credential helper, ssh, a `url.insteadOf` rewrite, other.
2. For one project per class, run the call below from the ccrc origin's devtools console. It is same-origin, so the cookie and `Origin` are right:

```js
await (await fetch('/api/docs/<project>/refresh', {method: 'POST', headers: {'content-type': 'application/json', 'x-ccrc-docs': '1'}, body: JSON.stringify({ref: null, reason: 'manual'})})).json()
```

Its only effects are to move that project's default remote-tracking ref (which the daily fetcher moves anyway) and to write one stamp.

- **Pass:** every class answers `fetch.state === 'ran'`.
- **Fail:** a `fetch-auth-failed` or `fetch-transport` fires `docs-fetch-keeplist`: widen §2's fetch-environment keep-list for that class, then re-measure.
- W5 does not merge until every class passes.

**R1, head-of-line blocking on the shared socket (operator, after W3's dark rollout).**

1. On the fleet box, `git init <ccd projects root>/docs-hol-probe`.
2. Commit 20 distinct files of exactly `DOCS_MAX_DOC_BYTES` of incompressible text, as `docs/superpowers/specs/p<n>.md`. Distinct blobs defeat the cache. The project may appear on the fleet's project list while it exists.
3. Pick a live session id. Sample `GET /api/sessions/<id>/pane/history` every 200 ms: for 30 s idle, then for 30 s while a loop fetches the 20 files through the file route with the marker header, 4 at a time (the lane serialises answers over 1 MiB). That route is an exec over the agent link, in no docs lane (`server.ts:1781+`).
4. Remove the scratch project.

- **Pass:** p95 under load minus p95 idle is at most 250 ms.
- **Fail:** §6.9's `docs-chunked-reads`: `docs-show-range` becomes a W5 precondition, and R1 is re-measured once it lands.

R1 is a lower bound for pty echo, which shares the socket. M6.12 proves the lane's ordering; R1 proves the real link.

**R19, highlighting on a phone (the operator, once; amended 2026-10-15; W5h).**

- **The page.** A measurement page in the PWA, reached only inside the signed-in console. The plan names its route; it is not a Docs page key, so §3.1's grammar is unchanged.
  - It reads documents only through the existing session-gated docs routes, at the PWA's own fetch concurrency, and never asks for a refresh. It adds no server route, wire field or box-token use.
  - It stores and sends nothing, and writes no clipboard (M7.12). It shows its result as text in one read-only field, which a tap selects whole. The operator copies it by hand, or takes a screenshot, and sends it to the coordinator, who records it in W5h-b's plan.
  - It stays after W5h, so a later wave that changes highlighting (W8, or a highlight.js bump) re-measures on the same page.
- **Who opens it, and when.** The operator, once, signed in on their own phone, after W5h-a is deployed to their box on the dev channel. The screen stays on and the app stays in front until the page says it is done.
- **How it measures.** For items 1 to 5 and 8, the page runs its own runner instance, `createWorkerRunner` on the shipped highlight worker chunk, spawned through `spawnHighlightWorker` (§4.10), never through a second `new Worker` literal (amended 2026-10-15; W5h), with a measurement-only deadline the plan states, well above any candidate value, and with no page ceilings and none of part 1's bounds. So a block past the provisional deadline is timed rather than cut off, and blocks part 1's bounds refuse today are measured too, because the retirement will post them. Its corpus is every block within `MD_HIGHLIGHT_BLOCK_MAX_CHARS`. Items 6 and 7 also run with none of part 1's bounds, so that the crafted shapes those bounds refuse reach the worker (amended 2026-10-15; W5h): item 6 on the page's own runner instance, under the shipped `HIGHLIGHT_BLOCK_DEADLINE_MS`; item 7 through a store under the shipped page ceilings. W5h-b derives the final wait from §4.10's sum for Export's longest wait, using the measured values, and states it in its plan (amended 2026-10-15; W5h).
- **What it measures**, all in the highlight worker chunk the wave ships:
  1. every code block of a registered language in the docs it can read (the real corpus: 21 651 blocks when §4.10 counted them), one block per job, warm: each block's time by grammar, and the largest block's time cold in its grammar;
  2. the worker's boot, from `new Worker` to `{ready}`, so the chunk's fetch and parse are included, cold and after a respawn;
  3. the HTML ratio, output characters per input character, by grammar, on the real blocks and on part 1's crafted shapes;
  4. the main thread's cost to check and insert `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` of spans and lay them out;
  5. on the largest real page, the time from the plain first frame to the last block coloured;
  6. part 1's crafted shapes, each in its grammar: that each ends at the deadline, and the longest main-thread frame gap while the worker runs;
  7. the longest wait the page ceilings allow before a page's store settles, which bounds Export's "Highlighting…" (§4.17), checked against §4.10's sum for Export's longest wait;
  8. a chat message streamed into a `ChatMarkdown` on the page at chat's own settle cadence: the gaps between settles and, for each candidate debounce the plan lists, the requests a growing block makes and the time from its fence closing to its colours.
- **What it decides.**
  - The values of `HIGHLIGHT_BLOCK_DEADLINE_MS`, `HIGHLIGHT_BOOT_BUDGET_MS`, `HIGHLIGHT_PAGE_WORKER_MS`, `HIGHLIGHT_PAGE_MAX_TIMEOUTS`, `MD_HIGHLIGHT_MAX_HTML_CHARS` and `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS`, each with its basis stated in W5h-b's plan. Each value follows its rule in §4.9's table. W5h-a ships provisional values from 750 ms a block, 3 s of worker time and 2 timeouts a page, and a per-block HTML cap, `MD_HIGHLIGHT_MAX_HTML_CHARS`, of 4 × `MD_HIGHLIGHT_BLOCK_MAX_CHARS` (262 144 characters). These are starting points to measure, not values. W5h-a's plan picks the starting points for `HIGHLIGHT_BOOT_BUDGET_MS`, `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` and `HIGHLIGHT_STREAM_DEBOUNCE_MS`; the provisional page HTML cap must admit M4.H2's eight 60 000-character blocks (amended 2026-10-15; W5h). `HIGHLIGHT_STREAM_DEBOUNCE_MS` is measured here too, by item 8, with its basis stated in W5h-b's plan.
  - **The operator's bound.** Before R19 runs, the operator states the longest wait they accept for one code block's colours; W5h-a's plan proposes a figure. It comes from outside R19, so the gate below can fail.
  - **The retirement gate.** Pass: every real block, cold in its grammar, finishes within the operator's bound, and `HIGHLIGHT_BLOCK_DEADLINE_MS` is set between the slowest real block and that bound. Then W5h-b's commit that retires all of part 1's main-thread highlight bounds may land (§0 `offthread-highlight`, ruling 3). Fail: those bounds stay, the deadline is never raised past the operator's bound to make the gate pass, and the numbers, with the blocks over it, go to the operator.
- **What it cannot promise.** The values hold for the phone measured. A slower or busier device colours fewer blocks and shows more of them plain. It never gives the main thread more to do.

### 7.9 Suites each wave runs

Run in the foreground, with a timeout of at least 600 000 ms, single files via `./node_modules/.bin/vitest run`. Run `git fetch origin main` first (deviation-refs).

- **Every wave:** `topology-clean`, `single-definition`, `deviation-refs`, `typecheck-tests`.
- **W1:**
  - new: `ccd-docs-{index,tree,show,fetch}`, `docs-parity`, `docs-grammar`, `docs-url`, `docs-shared`;
  - existing: `ccd-archive`, `caps-token-shape`, `ownership`, `wsaudit`, `macos-platform`, `ccd-harness-containment`, `session-hook` (after the re-measure), `ccrc-doctor`, `install-census` (proves no new bin or unit), `pool-name-parity`.

  The ccd suites are load-sensitive: re-run a red one in isolation first.
- **W2:**
  - the full agent suite (including `whitelist-structural` and `whitelist`);
  - server: `whitelist-subset`, `verb-gate`, `capsupported`, `ccdargv-brand`, `ccdargv-dec-parity`, `remote-runner`, `pr-timeout-budget`;
  - new: `docs-source`, `docs-policy`, `docs-budget`.
- **W3:**
  - new: `docs-routes`, `docs-cache`, `docs-lanes`, `docs-headers`, `docs-file-bytes`, `docs-console-latency`;
  - existing: `auth-gate`, `box-token-census`, `coord-routes-single-file`, `coord-pause-route`, `verb-gate`, `whitelist-subset`;
  - the full server suite (CI runs it anyway while `CCRC_SELECTION` reads `shadow`, `ci.yml:81`).
- **W4:**
  - the full PWA suite, especially `message-links` (unmodified), `app`, `app-pane-reset-timing`, `sw-denylist`, `contrast`, `tap-targets`, `shell-css`;
  - server: `ccrc-doctor`, `docs-parity`, `deploy-coordinates`.

  A `package.json` change runs the full CI suite by design.
- **W5:** the full PWA suite, especially `docs-screen`, `fleet-screen`, `settings-screen`, `contrast`, `tap-targets`, `shell-css`, `offline`, `push-sw`; plus `browser-leg` and the browser config. Amended 2026-10-13:
  - the Share and Export suites (`docs-share`, `docs-export`, `docs-scans`, or the names the plan chooses), and `contrast` after the CSS move;
  - server: `docs-shared` (the L0 rows) and `single-definition` (the appended pin), and `docs-parity` if the ccd slug fix has landed;
  - the browser leg, including M5.B9.
- **W5's three runs** (amended 2026-10-15; W5h). The W5 list above splits by run:
  - part 1: the list less the Share and Export suites, `contrast` after the CSS move, and M5.B9;
  - Share: `docs-share`, `docs-scans`, `docs-screen`, `contrast` and `tap-targets`;
  - Export: `docs-export`, `docs-scans`, `contrast` after the CSS move, the browser leg including M5.B9, and the Export rows W5h adds (M4.EX17, M4.EX18 and M4.H21).
- **W5h-a** (amended 2026-10-15; W5h): the full PWA suite, especially `markdown-runner` (the parse runner's cases unchanged beside the highlighter's), `markdown-purity` and the highlight worker's purity file, `markdown-golden`, `chat-hardening` and `message-links` (unmodified), `markdown-limits`, `docs-screen` and `docs-scans`; and the new files for the store, the HTML check, the names and the worker module (`highlight-store`, `highlight-html`, `highlight-names`, `markdown-highlight-worker`, or the names the plan chooses).
  - **The built chunk** (M7.11): `markdown-worker-built` gains a case that loads the emitted `markdownHighlightWorker-*.js` in a plain `node` child with no `document`, waits for `{ready: true}`, posts one `typescript` job and gets `hljs-` spans back. A worker chunk that touches the DOM at load fails here, not on a phone.
  - **The precache** (M7.11): the same build's `sw.js` lists that chunk beside the parse worker's. W4 checked its chunk with a plan step (§4.10); W5h makes the check a test.
  - A `package.json` change, if the wave makes one, runs the full CI suite by design.
- **W5h-b** (amended 2026-10-15; W5h): `markdown-limits` (M4.H22 at the measured values), `docs-scans` (M4.H23), `markdown-golden`, `chat-hardening`, `markdown-runner`, `highlight-store` and `docs-screen`, after the retirement commit and again on the PR's tip.
- **W6:** the full PWA suite, especially `docs-mockup-prescan`; and the browser leg, including M5.B8. Amended 2026-10-13: `docs-mockup-export`, `docs-mockup-plan` (the script-text census) and `docs-scans` (M5.16 as rewritten), and M5.B10 and M5.B11 in the browser leg.
- **The ccd slug fix** (amended 2026-10-13): `docs-parity`, `ownership`, `session-hook` after the re-measure, and the suites that exercise `_gh_repo_slug`'s callers, found by grep.
- **W7:** `session-hook`, `box-token-census`, `topology-clean`.

### 7.10 Mutation rows (§7)

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M7.1 | A pre-Docs server's 404 is not a docs failure | = M4.F6 | map any 404 to a docs word |
| M7.2 | The build refuses an entry covering Docs; the default never denies `/docs` | `sw-denylist.test.ts`: throws, naming the entry and `CCRC_SW_DENYLIST`, for `/docs`, `docs`, ` /docs/ `, `/docs/x`, `/wiki,/docs`; `/docsy` and `/docs-archive` do not throw; the default does not deny `/docs/p/specs/a.md` and does deny `/api/docs/p/tree` | delete the throw; compare unnormalised; add `/docs` to the worker's own list |
| M7.3 | One prefix | `docs-parity.test.ts`: exactly one `DOCS_PAGE_PREFIX =` across the four TS roots and exactly one `CCRC_DOCS_PAGE_PREFIX=` in `ccd/ccrc-doctor-checks`, and they are equal | edit either side; add a TS copy |
| M7.4 | `docs` classification | a stubbed ccd per canned line: ok gives PASS; an unreadable row gives WARN; `helper-unavailable` gives FAIL with the python remedy; rc 1 `usage:` gives FAIL "predates"; a sleeping stub with a 1 s timeout gives FAIL "did not answer"; non-JSON gives FAIL; role `server` gives SKIP; the timeout default equals the runner budget | merge two arms; drop the rc check; edit the default |
| M7.5 | `docs-sw` | a `/docs` entry: FAIL; `/docs/x`: FAIL; `/docsy`: PASS; the default: PASS; two denylists: WARN; absent: FAIL; role `fleet`: SKIP | delete the grep; anchor it so `/docs/x` escapes; widen it so `/docsy` fails |
| M7.6 | Table and functions | the existing table-vs-functions cases pass with both names; `HEALTHY_SKIPS` is unchanged | omit a function or a table entry |
| M7.7 | A list without `caps` is unmeasured | `docs-source.test.ts`: `[]` gives `caps-unknown` with 0 execs; `['caps']` gives `unsupported`; `['caps','docs-v1',...]` execs | drop the `includes('caps')` arm |
| M7.8 | The python floor in ccd's bash front | `ccd-docs-index.test.ts`: a PATH `python3` stub exiting 3 on the probe gives rc 0 `helper-unavailable {detail:'python-too-old'}`; exit 127 gives `python-missing` | probe for presence only |
| M7.9 | ccrc does not know a standalone docs server | `docs-parity.test.ts`: across the shipped source (`ccd/`, `deploy/`, `server/src`, `pwa/src`, `agent/src`, `shared/`), the standalone server's directory name appears only inside the two existing ruling comments, in `ccd/ccrc` and `ccd/ccrc-doctor-checks`, located by their anchor sentence; the standalone server's own name appears nowhere in `pwa/src`. Tracked tests (`adopt`, `ccrc-doctor`, `ccrc-memory`) and docs also mention the name and are outside the scan | add a path or check naming it; keep the old `sw-denylist` comment |
| M7.10 | Docs ring | appended to `single-definition.test.ts`: files under `server/src/docs/` are classified by their imports (`policy.ts` imports only `shared/`; `ports.ts` is type-only; `ccdsource.ts` has no fastify and no `reply`; only `routes.ts`, `hooks.ts`, `lane.ts` and `cache.ts` import fastify or own timers); the file list comes from `readdirSync`; a planted `import 'fastify'` in a copy of `policy.ts` is detected | import fastify in L1; hand-list the files |
| M7.11 | The built highlight worker loads with no DOM, and is precached (amended 2026-10-15; W5h) | `markdown-worker-built.test.ts`: the production build emits exactly one `markdownHighlightWorker-*.js`; `pwa/src` holds exactly one `new URL('./markdownHighlightWorker.ts'` literal, in `spawnHighlightWorker()`, and a second planted in R19's page is red (amended 2026-10-15; W5h); a plain `node` child with no `document` loads it, sees `{ready: true}`, and gets html with `hljs-` spans for a `typescript` job; the built `sw.js` precache manifest lists that chunk and the parse worker's | touch the DOM at module load; drop the chunk from the precache; spawn it through a URL the bundler cannot see |
| M7.12 | R19's measurement page only reads (amended 2026-10-15; W5h) | `docs-scans.test.ts`, each clause with a planted control: the page's modules call the docs API's reads only, never its refresh; they make no `fetch(` of their own, and write no `localStorage`, `store.set` or clipboard; `auth-gate`'s route census is unchanged | call the refresh route; add a server route; persist or send the results |

#### W5h rows (amended 2026-10-15; W5h)

These continue §4.15's highlight family after M4.H1 and M4.H2, and sit here so that W5h's rows read in one table. Test files are the ones named, or the names the plan chooses. Tests use fake timers, never a device's clock, and every value a row names is provisional in W5h-a and measured for W5h-b (§7.8 R19).

- M4.H1 and M4.H2 keep their guards and are re-proved through the store. M4.H2's page sum moves from `detachUrls` into the store, and its re-proof uses nine distinct blocks, because a key that identical blocks share counts once.
- Part 1's rows for the bounds W5h retires live in part 1's plan. W5h-b's retirement commit deletes their code and re-points the rows: each is marked retired and names the guard that replaces it, M4.H7 for a per-block bound, M4.H12 for a page budget, and M4.H23 for the retirement itself.
- Which run lands each row (coordinator, 2026-10-15): W5h-a lands M4.H3-M4.H20 and M4.H22 at the provisional values, with M4.C4 and M4.C5 (§4.15), M7.11 and M7.12. W5h-b moves M4.H22 to the measured values and lands M4.H23. M4.H21 is a cross-reference to Export's rows, so it lands with Export (§4.15).
- M5.16 (§5.8) admits `lib/markdownHighlightWorker.ts` for `postMessage(` and an `.onmessage` assignment, with its own planted control, from W6, which lands that row. Until then M4.H3's message clause pins the same allowance.
- Each guard has one owner. Chat's plain first frame and streaming rules are M4.C4's and M4.C5's (§4.15), and M4.H16 and M4.H19 point to them; Export's wait, closure, peek and provenance are M4.EX15's, M4.EX17's and M4.EX18's, and M4.H21 points to them; the settled snapshots are M4.M1's and M4.P10's, and M4.H17 keeps only the test store's seam.

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M4.H3 | Highlight worker purity | `highlight-purity.test.ts`: the import closure rooted at `lib/markdownHighlightWorker.ts` and `lib/highlightGrammars.ts` reaches only `highlight.js/lib/core` and the 15 `highlight.js/lib/languages/*` specifiers part 1 registers; planted `react` and `unified` imports are red. The parse worker's pin in `markdown-purity.test.ts` is unchanged, and highlight.js is still its planted refusal. Message clause, until W6's M5.16 carries it: among `lib/markdown*` and `lib/highlight*` files, `postMessage(` and an `.onmessage` assignment appear only in `lib/markdownWorker.ts`, `lib/markdownRunner.ts` and `lib/markdownHighlightWorker.ts`, and the same token planted in `lib/highlightStore.ts` is red; no `'message'` listener (`addEventListener('message'`) appears in any `lib/markdown*` or `lib/highlight*` file, and one planted in `lib/highlightStore.ts` is red (amended 2026-10-15; W5h) | import React or unified in the worker's closure; import the full `highlight.js` entry; import `highlightGrammars` from the parse worker; post from the store |
| M4.H4 | No highlight.js on the main thread | a scan of `pwa/src`: no module outside that closure imports `highlight.js` or `lib/highlightGrammars.ts`, and a planted `import hljs from 'highlight.js/lib/core'` in `lib/markdown.tsx` is red. In the production build, no chunk but the highlight worker's carries a string the plan picks from `highlight.js/lib/core`; the worker's chunk carrying it is the control | import highlight.js in `markdown.tsx` or `DocsLeaf.tsx`; import `highlightGrammars` on the main thread |
| M4.H5 | One registry | `highlight-names.test.ts`: `lib/highlightNames.ts`'s names and aliases equal `highlightGrammars`'s `listLanguages()` and aliases exactly, in both directions. `CodeBlock` and the text leaf answer "registered" from `highlightNames` | add a grammar or an alias on one side only |
| M4.H6 | highlight.js's own escaping | a source pin over the worker's closure, each clause with a planted control: the grammars register on one `hljs.newInstance()`, never on the default export; no `addPlugin`, `configure` or `debugMode` call | register on the core singleton; call `configure` or `addPlugin` |
| M4.H7 | One block per job, one deadline | `markdown-runner.test.ts`, the highlighter's describe, fake spawn and fake timers: after `{ready}`, a job that never answers resolves `timeout` at `HIGHLIGHT_BLOCK_DEADLINE_MS`, and `terminate` is called once; the next job spawns a new worker. On a page of three blocks whose second never answers, the first and third are coloured, and only the second is plain, labelled "· not highlighted (took over N s)". The parse runner's cases (M4.P6-M4.P8, M4.P11) pass unchanged | drop the timer; keep the overrun worker; make the page plain on one overrun |
| M4.H8 | Ready handshake | same describe: no job is posted before `{ready}`; a worker that never says ready answers every queued job `worker-failed` at `HIGHLIGHT_BOOT_BUDGET_MS`; the next job respawns once, and a second boot failure in a row makes the runner sticky, so later jobs answer `worker-failed` with no spawn; no block's deadline timer starts before ready | post before ready; drop the boot timer; start the block timer at request; respawn on every job after a boot failure |
| M4.H9 | `detach` for the highlighter only | same file: aborting a running highlight job drops its answer and never calls `terminate`, and the same worker serves the next job; aborting a running parse job still terminates | terminate on a highlight abort; detach on a parse abort |
| M4.H10 | No main-thread fallback | `spawn` throws: a sticky `worker-unavailable`, every block plain with its bare label, no `.hljs-*` span, and no further spawn. `HighlightOutcome` is its own union, and `ParseOutcome` keeps its eight arms (a type-level case) | highlight in-thread when the worker is unavailable; add a ninth `ParseOutcome` arm |
| M4.H11 | Content-keyed store | `highlight-store.test.ts`: two blocks with equal `(lang, raw)` make one request; `peek` answers synchronously and never requests; a re-render and a Copy click make no request; unmount releases every outstanding request; two blocks on one key, one unmounting, and the other is still coloured; `peek` returns the same object on two calls with no change between, an unknown key included, and `subscribe(key)` returns the same function for the same key; in a chat store, a key no mounted block references after a commit is evicted | key by block position; request from `peek`; drop the release; detach on the first release of a shared key; a fresh entry object on every `peek`; drop eviction |
| M4.H12 | Page ceilings and `settled()` | same file: each of the four ceilings (`DOCS_HIGHLIGHT_PAGE_MAX_CHARS` of input, `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` of HTML, `HIGHLIGHT_PAGE_MAX_TIMEOUTS`, `HIGHLIGHT_PAGE_WORKER_MS`), on its own fixture, turns every later request into a skip labelled "· not highlighted (page highlighting limit)". `settled()` is false while any seeded key is unanswered, and true once every one is coloured, plain or skipped. A store seeded from a page, with no effect run yet, reads not settled; what Export shows then is M4.EX15's (amended 2026-10-15; W5h). The input ceiling skips the same blocks whatever order the effects run in (document order, each occurrence counted; amended 2026-11-03, W5h-a, D-7762). The worker-time ceiling fires mid-job and detaches the running job; a detached job's `timeout` counts against no ceiling. With fake timers, a page of blocks that all time out settles after `HIGHLIGHT_PAGE_MAX_TIMEOUTS` timeouts | drop any one ceiling; count worker time only for jobs that answered; make `settled()` wait on skipped keys; define `settled()` over requested keys only; count input in request order |
| M4.H13 | HTML caps | the worker module's test: HTML over `MD_HIGHLIGHT_MAX_HTML_CHARS` is posted as `too-large`, never as HTML. On the main thread, a fake worker posting HTML over that cap, or a page whose HTML passes `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS`, leaves the block plain, labelled "· not highlighted (output too large)" or with the page-limit label; the main thread's per-block re-check answers `too-large`, so the line retry follows it. A block over `MD_HIGHLIGHT_BLOCK_MAX_CHARS` is never posted (M4.H1's label) | drop the worker's check; drop the main thread's re-check |
| M4.H14 | Strict check of the worker's HTML | `highlight-html.test.ts`: accepts the HTML highlight.js gives for every block of M4.M1's corpus, and a `<span class="language-NAME">` subLanguage wrapper for each registered name and alias (a `markdown` fence holding a tag, a `dockerfile` `RUN` line). Refuses, leaving the block plain with no `img`, `a` or `script` element and no `on*` attribute: `<img src=x onerror=...>`, `<span onclick="x">`, `<span class="x">` (no `hljs-` prefix), `<span class="language-nope">` (a name `highlightNames.ts` does not hold), single-quoted or upper-case tags, `<a href=...>`, an entity outside `&amp;` `&lt;` `&gt;` `&quot;` `&#x27;`, a bare `<` or `>`, and an unclosed or an extra `</span>`. Linear: a step counter (not a clock) over 1 MiB of unterminated `<span class="hljs-` grows in proportion to the input | a backtracking pattern; accept any attribute or entity; accept any `language-` name; refuse the `language-NAME` wrapper; skip the check for short strings |
| M4.H15 | One sink, behind the check | `docs-scans.test.ts`: exactly one `dangerouslySetInnerHTML` in `pwa/src` outside `docs/export/buildExport.tsx`'s one named `<style>` exception (`__html: EXPORT_CSS`, §4.17, M4.EX2), in `lib/markdown.tsx`'s code component, and its `__html` reads the `html` field of a value `isCheckedHighlightHtml` accepted, a `CheckedHighlightHtml`, which only §4.10's check creates. Planted controls, each its own case: a second sink under `docs/export/` or `lib/`, and a second sink in `buildExport.tsx` or one there with any other `__html` value, are red. The `buildExport.tsx` `<style>` exception and its planted control join when Export lands; until then the count is exactly one sink in all of `pwa/src` (amended 2026-10-15; W5h). `highlight-html.test.ts`: the code component given a plain string renders the block plain | add a second sink; insert the worker's string without the check; accept a plain string at the sink |
| M4.H16 | Plain first frame, Docs | under the real asynchronous store, with a fake worker that answers on demand: the first commit of a docs block and a text leaf has no `.hljs-*` span and the same text and language label; after the answer the spans appear, and the `pre`'s `textContent` is unchanged. A chat message is M4.C4's (§4.15) | highlight in-thread before the answer; hide the block while it is pending |
| M4.H17 | The test store's seam | `docs-scans.test.ts`: no file under `pwa/src` imports the test store's factory (a planted import is red), and `HighlighterContext`'s default holds `docsHighlighter`, `chatHighlighter` and the production `createStore` (§4.10). The settled snapshots staying byte-identical under the test store are M4.M1's and M4.P10's | import its factory in production; make the synchronous test store the context's default |
| M4.H18 | Line-by-line only as a retry | a block over 256 UTF-16 code units that answered `timeout` or `too-large` is requested once more with `mode:'line'`: each line of at most 256 units is coloured alone, and the block is plain if any line is longer. Boundary: a block of 256 units gets no retry and stays plain under its first failure's label; one of 257 is retried. While the retry runs the entry stays `pending` and `settled()` is false; a retry that fails differently (first `too-large`, then `timeout`) leaves the block labelled, and counted by Export, under its first failure; a retry the ceilings refuse leaves it `plain` under its first failure, not `skipped`. A block coloured whole is never sent in line mode; `threw`, `unregistered` and a page-limit skip get no retry; the retry counts against the page ceilings | line mode first; retry twice; retry outside the ceilings; retry a block of 256 units or fewer; mark the entry `plain` before the retry answers; label by the retry's outcome |
| M4.H19 | Chat's own highlighter | `chat-hardening.test.tsx`: chat's requests go to `chatHighlighter` and never to `docsHighlighter`, and a Docs page's go to `docsHighlighter` only (two fake spawns). The streaming debounce and the closed fence requested once are M4.C5's (§4.15) | share one singleton |
| M4.H20 | Worker-side LRU | the worker module's test: the same `(lang, code)` posted twice calls the private instance's `highlight` once; past the LRU's size, which the plan states, the oldest entry is evicted | drop the LRU; an unbounded map |
| M4.H21 | Export reads by peek only | = M4.EX15 (the wait), M4.EX17 (the import closure) and M4.EX18 (peek only, no post, and the provenance), which own the clauses and their planted controls (§4.15); it lands with Export | = M4.EX15, M4.EX17, M4.EX18 |
| M4.H22 | The new limits, declared once | `markdown-limits.test.ts`: `HIGHLIGHT_BLOCK_DEADLINE_MS`, `HIGHLIGHT_BOOT_BUDGET_MS`, `HIGHLIGHT_PAGE_WORKER_MS`, `HIGHLIGHT_PAGE_MAX_TIMEOUTS`, `MD_HIGHLIGHT_MAX_HTML_CHARS`, `DOCS_HIGHLIGHT_PAGE_HTML_MAX_CHARS` and `HIGHLIGHT_STREAM_DEBOUNCE_MS` are each declared once, in `lib/markdownLimits.ts`, each at the value the plan states | a second declaration; a literal at a use site; edit a value |
| M4.H23 | What the retirement keeps (W5h-b's retirement commit) | `docs-scans.test.ts`: none of `MD_HIGHLIGHT_MAX_WORD_CHARS`, `MD_HIGHLIGHT_MAX_LINE_CHARS`, `MD_HIGHLIGHT_MAX_BLANK_CHARS`, `MD_HIGHLIGHT_JS_BLOCK_MAX_CHARS`, `MD_HIGHLIGHT_RUST_BLOCK_MAX_CHARS`, `DOCS_HIGHLIGHT_SCAN_PAGE_MAX_CHARS` or `DOCS_HIGHLIGHT_MARKDOWN_PAGE_MAX_CHARS` appears in `pwa/src`; `MD_HIGHLIGHT_BLOCK_MAX_CHARS` and `DOCS_HIGHLIGHT_PAGE_MAX_CHARS` remain, with M4.H1 and M4.H2 green; an `xml` block holding `<script>` and `<style>` comes back with no sub-language spans inside them. If Export merged before W5h-b, no part-1 `ExportPlain` word remains: neither `ExportPlain` nor `EXPORT_PLAIN_SENTENCE` holds `part1-bounds`, and that word planted back in either is red; if Export merges after W5h-b, the word never exists and Export's plan does not add it (amended 2026-10-15; W5h) | drop the xml strip; drop either kept cap; leave a retired name behind; leave the `part1-bounds` Export word behind |

## Where things stand (amended 2026-10-15; W5h)

### Agreed

- W5 part 1 (#402) ships with its current bounds and carries the crafted-input freeze they leave. A dedicated wave, W5h, then moves highlighting off the main thread (§0 `offthread-highlight`; the operator, 2026-10-15).
- W5h is the review's recommended design, as recommended, with every graft item.
- W5h is two runs. W5h-a ships the worker path, the store, the check, the measurement page and the constants at provisional starting values, with part 1's bounds still in force. W5h-b sets the measured values and retires part 1's bounds in its own PR (coordinator, 2026-10-15).
- Once the worker path is green and R19 shows the real corpus inside the block deadline, W5h-b retires all of part 1's main-thread highlight bounds: the word, line and whitespace bounds, the `typescript`/`javascript` and `rust` block caps, and the scan and markdown page budgets. The xml strip, the 64 KiB block cap and the 512 KiB page cap stay.
- The deadline and ceiling values come from R19, on the operator's phone (§7.8).
- W5 part 2 is two runs, Share and Export. The order is part 1, then W5h and Share in parallel, then Export, which waits only for W5h-a, then W5b.
- The coordinator's rulings of 2026-10-15 (§0 `offthread-highlight`): the check's accepted forms, chat's ceilings per message, Export's provenance classes, and no highlight.js bump in W5h.
- Unchanged: Share and Export as ruled on 2026-10-06, 2026-10-07 and 2026-10-13 (§0 `sharing`, `share-drafts`, `share-export`), and W5b after W5 (the 2026-10-12 spec's RD23).

### Waiting on you

- Before R19: the longest wait you accept for one code block's colours. W5h-a's plan proposes a figure; R19's gate is measured against yours (§7.8).
- R19: open the measurement page once on your phone, after W5h-a is deployed to your box, and let it finish. Then copy its result (a tap selects it all) or take a screenshot, and send it to the coordinator for W5h-b's plan.
- If R19 shows real blocks over your per-block bound: keep part 1's bounds, or accept those blocks plain on that device (amended 2026-10-15; W5h).

### Later

- W8 rules on the colouring difference between the reader path and the plain fallback, the highlight.js version split between ccrc and the library, and the two grammar sets.
- The library requests (a) to (c), filed so that v1 can carry them. Once a public `./highlight` exists, the highlight worker can swap its engine behind the same job shape, in one file.
- A highlight.js bump to the library's pin, with its re-measurement on R19's page: W8's, not W5h's.
- Restoring xml's `<script>` and `<style>` colouring. The strip stays until you rule on it.
