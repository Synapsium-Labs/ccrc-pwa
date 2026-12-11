# Rich Docs reader and a shared renderer — design

**Spec** · 2026-10-12 · Status: Approved by the operator 2026-10-12 (R-g); amended 2026-11-11 for the retirement-parity ruling (R-b, R-e, §6, §9) · Owner: the operator · Linear: none · Related: docs/superpowers/specs/2026-10-01-native-docs-reader-design.md, docs/superpowers/programs/native-docs-reader.md

## In short

This spec amends the 2026-10-01 Docs reader spec (the "base spec") in two ways.

- **One shared renderer.** The rich reading layout becomes one small public library, named `docserver` and published as `@synapsium-labs/docserver` under the MIT licence. It is pure and pinned by exact version. ccrc and other viewers each keep their own transport, auth, content source and hosting.
- **ccrc's reader becomes your docs server.** It runs at ccrc's own public address, behind the same passkey session, at feature parity. It replaces the tailnet-only standalone docs server for you, and retiring that server drops no feature: every capability it has is kept, and the old server stays in use until ccrc's reader has them all, checked side by side (amended 2026-11-11; retirement parity, D-8287).

What changes in ccrc:

- **W4 is unchanged.** W5 stays plain, plus a real `<br>`.
- **A new wave, W5b,** touches ccd, the server and the PWA. It adds the `vision` and `promise` sections, a read-only per-doc history verb, and a commit key `at=<sha>` in page URLs (ruled R-d).
- **A new wave, W8,** mounts the library, in two runs (amended 2026-10-31; W8 split): W8a, the frame core, now, beside W5h-a and Share; W8b, the version menu and "changes since", after W5b. The library's `render()` runs in W4's parse worker, which has a time bound. Its layout runs in a sandboxed frame. The frame has no network and talks to ccrc over one port that checks every message. If the frame fails, the W4/W5 plain pipeline draws the doc instead.
- **A new wave, W5h,** comes before W7, both its runs (amended 2026-10-15; W5h; since the W8 split of 2026-10-31, W8a runs beside W5h-a and W7 waits for W5h-b). It moves ccrc's own code colouring off the main thread, into a separate highlight worker, as two runs: W5h-a, the worker path, and W5h-b, the values measured on your phone and the retirement of W5 part 1's main-thread highlight bounds. That worker serves chat, the plain fallback, text leaves and Export on the plain tree, and W8 inherits it. On the reader path, the library's `render()` keeps its own colouring rule, C24. §7 (A6, A22) and §8 (the W8 row) say what W8 must rule on.

Please check:
- the items under "Waiting on you" (none since 2026-10-13);
- the amendment table in §7, including A21, which lets the library's name into the PWA;
- the security walls in §5, especially the rows marked UNMEASURED. Every lab result so far comes from desktop Chromium only.

## 1. Context

This section covers the rulings, what is already built, and why the standalone docs server cannot simply sit behind ccrc's login. Citations are `path:line` on `origin/main` at `28e8dc1b2`. The base spec is cited by its § numbers.

### 1.1 The rulings (2026-10-12)

| Id | Ruling | What it means here |
|---|---|---|
| R-a | Recorded by the coordinator: "ccrc has its own docs server (its native reader). Other viewers keep their own. The RENDERING is one shared library: one public repo, permissively licensed, pulled in as a pinned dependency." You accepted the recommendation in full: each product keeps its transport, auth, content source and hosting; the library holds the pure parts only; its own small programme builds it first; ccrc mounts it in a sandboxed frame in a later wave; W5 stays plain plus the `<br>` fix; W4 is unchanged. | §2, §3, §4, §8 |
| R-b | In your words: "ccrc access right now is set up via duckdns, and a passkey, I'm suggesting same auth for [the docs server] applies." | ccrc's Docs reader, at `CCRC_ORIGIN` behind the passkey session, is your docs server. It replaces the standalone docs server at parity (§6, §9). **Reopened** (amended 2026-11-11; retirement parity, D-8287): on 2026-10-25 you ruled that retiring the standalone server drops no feature (#1418), and on 2026-11-10 that this ruling wins over the rows this spec had marked Dropped. "At parity" therefore means every capability: §6's Dropped rows are now Kept, needed before the old server goes off, and §9's gate adds a side-by-side check against the old server. |
| R-c | 13:15, in your words: "yes to MIT license". | The library is MIT (§3.6). |
| R-d | 13:15, in your words: "doc's address - yes". | Page URLs may carry a commit as `at=<sha>` for the version view. This amends the base rule "page URLs never carry a commit". G6 is unconditional in W5b (§6, A14). |
| R-e | 13:15, in your words: "[the docs server's] roots - move". | ~~Roots outside ccd's projects root are moved under it, as a retirement-gate step.~~ **Reopened** (amended 2026-11-11; retirement parity, D-8287): under the 2026-10-25 no-feature-loss ruling (#1418), confirmed 2026-11-10, folders outside ccd's projects root stay as their own reader feature. They need not become git repos or move, and moving them is no longer a gate step (§6 G3, §9, RD21). How the reader serves them is a follow-on design. |
| R-f | 13:16, in your words: "name: docserver". | The library and its repo are named `docserver`. The unscoped npm name is taken, so the package is `@<scope>/docserver`. The scope is the only naming item still waiting. W4's M7.9 forbids the word in the PWA, so A21 amends it (§7). |
| R-g | About 14:07, in this session: start the library programme now; the `docserver` repo stays private until v1 and becomes public with v1; the npm scope is `@synapsium-labs`; the spec is approved as written. | The package is `@synapsium-labs/docserver` (§3.6). The library programme starts at once (§8). Its first public release is v1, which ccrc's W8 pins. |

### 1.2 What exists

| Wave | State | Evidence |
|---|---|---|
| W1 ccd reads docs | Merged 2026-10-06 (#301) | `shared/docs.ts:20` (`DOC_SECTIONS`), `ccd/ccd:34676` (`SECTIONS`) |
| W2 grants and adapter | Merged 2026-10-09 (#319) | `agent/src/whitelist.ts:330`, `server/src/remote/runner.ts:148` |
| W3 routes | Merged 2026-10-09 (#339). The operator's dark rollout and the R1/R2 field measurements are still to record. | `server/src/docs/hooks.ts:59` |
| W4 PWA foundation | Dispatched 2026-10-12 (run 367) | programme ledger, wave 4 row |
| W5-W7 | Not started | base §7.7 |

There is no Docs UI on `main` yet. The PWA has `react-markdown`, `remark-gfm` and `highlight.js`, and no Mermaid (`pwa/package.json:14-26`).

### 1.3 Why the standalone docs server cannot simply sit behind ccrc's login

| Reason | Detail | Footing |
|---|---|---|
| No route without a tailnet | It is reachable only through a tailnet proxy and a forwarder. ccrc's server reaches the fleet only through whitelisted agent frames (`EXEC_COMMANDS = ['tmux','ccd']`, `agent/src/whitelist.ts:194`), never by proxying to a listener. ccrc must never take a tailnet dependency. | Sourced |
| The console's origin power | Anything served on ccrc's origin runs with the console's session cookie, and that origin drives the fleet. The standalone server passes raw HTML through. Mounted on ccrc's origin, that HTML would run as the console (base §7.4 warning; lab E6 shows same-origin content carries the cookie). | Measured: E6 |
| Not ccrc's to ship | It is your own tool, outside this repository. ccrc must not know it exists (base M7.9). It has no licence and no tests, and the repository is public. | Sourced |

### 1.4 Words used here

| Term | Meaning |
|---|---|
| Base spec | `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md` |
| The library | The shared rendering library this spec introduces |
| `docserver` | Since R-f, the name of the shared library and its repo, and nothing else. Its package is `@synapsium-labs/docserver`. This spec never uses the word for the standalone docs server. |
| Reader frame | ccrc's `<iframe sandbox="allow-scripts" srcdoc>` that runs the library's layout |
| Bridge | The one `MessagePort` between the reader frame and the PWA |
| Nonce | A fresh random value the parent puts only in the srcdoc's seed. The frame echoes it in `ready`, which ties the port to that srcdoc. |
| Parse worker | W4's `docsRunner` worker. On the reader path it runs the library's `render()` under a time budget. |
| Plain pipeline | W4/W5's `DocMarkdown` on W4's parse worker, which renders raw HTML as text |
| Funnel | The PWA's one `request()` path, which carries the `x-ccrc-docs` marker header |
| Reader prefix | `ccrc:reader:v1:`, the only localStorage prefix the frame can write through, which no console key uses |
| Fragment grammar | The ids a `#` jump can name in a rendered doc: the library's heading slugs (such as `3-the-shared-library`) and `<!-- id:X -->` anchor ids. The library documents it, and its corpus pins it. The place an arrival at a fragment names is marked for about 2 seconds and then unmarked by itself, with no focus, scroll or history change of its own. In the reader frame an anchor directly under a heading opens the frame at that heading, which is marked, and a heading or another element carrying the id itself is marked where the frame opens; a lone anchor is not marked. In the plain view, which has no heading ids and draws comments as text, the element carrying the id itself is marked (a footnote). Marking the block after a lone anchor waits for the shared library's follow-up. A fragment that names nothing marks nothing. With reduced motion asked for, the frame shows no mark, a known limit until the shared library draws one (amended 2026-12-04; native Docs reader wave 97, D-9347, D-9348; review 4954 F5). |
| External-link sheet | A sheet in ccrc's chrome, outside the frame, that names a link's host and opens it only on your tap |
| Phone engine | The browser engine on the phone you read on. No lab has run on it yet. |
| Standalone docs server | Your tailnet-only preview server, which this work retires for you |
| Highlight worker | W5h's worker that colours ccrc's code blocks off the main thread: two singletons, `docsHighlighter` and `chatHighlighter`, in a second worker chunk, one block per job under its own deadline (amended 2026-10-15; W5h) |
| C24 | The library's colouring rule: a fence of at most 256 characters is coloured whole and a longer one line by line; a fence with any line over 256 characters stays plain; at most 256 Ki characters are coloured per document (amended 2026-10-15; W5h) |

## 2. The three layers

Each layer has one job, and only layer 2 is shared. Layers 1 and 3 stay ccrc's, so the shared code never gets a network, a cookie or a git command.

```mermaid
flowchart TB
  B["Your browser<br/>signed in with a passkey"] --> H
  subgraph L3["Layer 3: ccrc host, in the PWA"]
    H["DocsScreen<br/>fetches through the funnel"] --> PW["Parse worker<br/>library render, time-bounded"]
    H --> RF["Reader frame<br/>sandbox allow-scripts, srcdoc"]
    H --> FB["Plain fallback<br/>DocMarkdown on the same worker"]
    RF -->|"bridge: one port, checked ops"| H
  end
  H --> R
  subgraph L1["Layer 1: ccrc server half"]
    R["Docs routes<br/>session gate, provenance, lanes"] --> C["ccd docs verbs<br/>on the fleet box"]
  end
  subgraph L2["Layer 2: the shared library, pure"]
    LIB["render, enhance, frameDocument,<br/>host, assets, conformance"]
  end
  LIB -.->|"render, exact pinned version"| PW
  LIB -.->|"enhance and assets, as strings"| RF
  LIB -.->|"their own pinned version"| OV["Other viewers<br/>own transport, auth, hosting"]
```
*Figure 1. The three layers. Start at your browser. Every byte of a doc crosses layer 1 and the funnel. The library's `render()` runs in ccrc's parse worker, and its layout runs inside the frame on strings that ccrc hands it.*

| Layer | Owner | Holds | Never holds |
|---|---|---|---|
| 1. Server half | ccrc | The ccd verbs and routes, unchanged in kind, plus the parity additions in §6 | Rendering |
| 2. Library | Its own repo: private until v1, public from v1 (R-g) | Rules, layout, CSS, fonts, a Mermaid build, the frame document builder, the frame bootstrap and click guard, the host helper for other viewers, the corpus | Network, storage backends, auth, git, URLs, hosting |
| 3. Host | ccrc | The parse-worker job, the reader frame, the bridge, the asset inlining, the fallback, ccrc's own chrome | A second Markdown renderer for docs, apart from the fallback |

## 3. The shared library

This section says what the library holds, its API, what it leaves out, its rules, how it is tested, how it ships, and how it is versioned. The library is built by its own small programme in its own repo (§8). This spec states only what ccrc needs from it.

### 3.1 Contents

| Part | What it is | Source today |
|---|---|---|
| Rules | Markdown to HTML on markdown-it (TypeScript) | The standalone server's Python renderer, about 285 lines |
| Layout | The rich reading layout as `enhance()`: contents sidebar, scroll-spy, quick jump, figure cards, status labels, glossary hover, Index of IDs, read marks, changes view | The standalone server's layout script, 2129 lines and 158 KB (47.7 KB gz) |
| Styles | The layout CSS, the base prose styles it relies on, and footnote styles | 935 lines and 84 KB, plus about 390 lines of base styles that today live in the server. Footnotes have no styles today. |
| Fonts | Source Serif 4 and Source Sans 3, Latin subsets, woff2, with `OFL.txt` | 4 files, 310 KB, shipped today with no licence text |
| Mermaid | One self-hosted, single-file build | Today it loads from a public CDN |
| Frame builder | `frameDocument()`, which builds the whole `srcdoc` string | New |
| Frame bootstrap and click guard | Inert asset scripts that the srcdoc carries. The bootstrap receives `hello` and reads the seed. | New |
| Host helper | `mountDocFrame()`, with adapters, for every viewer. ccrc mounts its reader with it, through one adapter file, `docs/reader/bridge.ts` (§4.7) (amended 2026-10-31; W8a `./host`). | New |
| Corpus | Golden inputs and outputs plus hostile cases | New: the standalone server has no tests |

Footing: the sizes were measured on the standalone server's files on 2026-10-12 (research A and D).

### 3.2 API (Agreed)

All entry points are ESM with `.d.ts`. Only `./enhance` and `./host` touch the DOM.

```ts
// ./render: pure, deterministic, Node, browsers and workers. ccrc runs it in W4's parse worker.
render(markdown: string, o?: { maxBytes?: number; lineAttrs?: boolean }): RenderResult;
// html, front, frontList, title, mermaidKinds, and meta: headings with their ids, figure and table counts
scanRefs(markdown: string): {
  images: string[];
  mermaid: { fences: number; largestBytes: number; totalBytes: number };
};   // linear, bounded
// ./frame: builds the srcdoc or a static document string
frameDocument(r: RenderInput, o: FrameOptions): string;
// ./enhance: runs inside the frame; no import-time side effects
enhance(root: HTMLElement, o: EnhanceOptions): Promise<void>;
// ./host: runs in the parent; framework-neutral; for other viewers, ccrc does not import it
mountDocFrame(el: HTMLElement, o: { document: RenderInput; adapters: HostAdapters }):
  { update(d: RenderInput): void; setPrefs(p: Prefs): void; setAppearance(a: Appearance): void; destroy(): void }; // amended 2026-11-24; D-8761
// ./assets/*: css, the enhance bundle, frame bootstrap, click guard, fonts, the Mermaid file,
//             assets.json {path, sha256, bytes}
// ./conformance: corpus/*.md, expected/*.html, runCorpus(renderFn)
```

These `enhance` options replace today's defaults, which read `location`, `localStorage` and `fetch`. Each was a URL or ambient state before; each becomes a host adapter or a stated setting.

| Option | Replaces | ccrc supplies |
|---|---|---|
| `storage` (snapshot plus write-behind) | `localStorage`, `sessionStorage` | A seed snapshot of the reader prefix, and the bridge op `store.set` |
| `onLink(href)` | Links navigating the frame | The bridge op `navigate` |
| `changes(sha)` returning a Promise | `fetch(changesUrl)` | The bridge op `changes`, answered by `changes.result` |
| `openVersion({sha, only})` | `versionUrl`, `latestUrl`, `onlyBase`: the "only this day" link and "Back to the latest" | The bridge op `version` |
| `onHash(id)`, `initialHash` | `pushState`, `location.hash` | The bridge op `hash`, and the seed |
| `copy(text)` | `navigator.clipboard` | The bridge op `copy` |
| `storageKey`, `posKey` | `location.pathname` | `project:section:path`. The parent forces it to the current doc. |
| `prefs`, `chrome` | The layout's own top bar and Aa menu defaults | The hosted theme follows ccrc's applied appearance; later changes arrive through `appearance`. A mode-only mount receives ccrc's theme through `prefs`. Reader width and other reader prefs are stored apart from console prefs (amended 2026-11-24; D-8760). |
| `mermaid` (`maxTextSize`, `maxEdges`, `secure`) | Mermaid's own defaults | The library's pinned defaults (§3.4), unchanged |
| Rules plugin (rule pills, rules index, facts panel) and document kinds | Always on today | On, with the library's documented grammar, because the `vision` and `promise` docs you read rely on it |
| ID grammar | Hard-coded today | The library's documented default |
| Plan conventions (`Task X:`, `Step N (who)`) | Hard-coded today | The library's documented defaults |
| Status words and status-column patterns | Hard-coded today | The library's documented defaults |
| `itemLink(key)` | A hard-coded issue-tracker workspace | Not supplied: the link is off |

**What another viewer asked for** (received by mail 2026-10-12, from the coordinator of a viewer that will pin the library). Each point is met by the API above:

| Need | How the library meets it |
|---|---|
| Exact versions, installable from a lockfile; signed tags if possible | npm with provenance and an exact pin (§3.6); release tags are signed |
| Rendering in Node with no DOM | `render()` returns `html` and `meta` (front matter, headings with ids, figure and table counts) |
| The layout as an ES module, with today's URL options | `enhance(root, options)` keeps `mermaidUrl`, `resolveLink`, `changesUrl`, `storageKey`, `keyboard`, `meta`, `bar` and the issue-tracker base for hosts that serve the layout from their own origin. The adapters above are additions for a sandboxed host such as ccrc. Nothing hard-codes a server's paths or a CDN. |
| Assets the host serves from its own origin, under a strict CSP | `assets.json` lists every file with its sha256 and size. `enhance` uses no `innerHTML`, no `eval` and no inline handlers. |
| The corpus with each release, runnable in a consumer's CI | `./conformance` ships `runCorpus(renderFn)` with the golden and hostile cases (§3.5) |
| One raw-HTML allowlist, identical in Node and the browser | One `render()` for both (§3.4) |
| A first release before that viewer's own phase that needs it | Library v1 (§8). Interim builds are fine. |

### 3.3 What the library excludes

- Transport, auth, cookies and any `fetch`.
- Git, listings, refs, drafts and freshness.
- Routing and page URLs: mount paths, `?ref=`, and the standalone server's variant switch.
- Storage backends. It gets a snapshot and calls a writer.
- Hosting: no server, footer, title or section list.
- Product vocabulary turned on by default (see the scrub list in §3.7).
- The standalone server's other layouts ship as library layouts beside the default: `classic`, `editorial`, `review` and `guided` (amended 2026-11-28; X2 P5, D-8762).

### 3.4 Rules (Agreed)

The library uses CommonMark plus GFM on markdown-it, with raw HTML off. One allowlist applies, the same one the standalone server uses today.

| Rule | Behaviour |
|---|---|
| Inline HTML allowlist | `<br>`, `<br/>`, `<br />`, `sup`, `sub`, `kbd` and their closers, with no attributes. Everything else is escaped text. |
| Block HTML allowlist | `<details>`, `<details open>`, `</details>` and `<summary>text</summary>`, one per line, with the summary text escaped. Unbalanced tags are repaired. A line `<!-- id:X -->` becomes an anchor. Every other comment is dropped. |
| GFM | Tables (in a wrapper), strikethrough, task lists, footnotes |
| Alerts | `> [!NOTE\|TIP\|IMPORTANT\|WARNING\|CAUTION]` become callouts, as a token rule rather than a regex pass |
| Figures | A `mermaid` fence becomes a figure. A following `*Figure N. ...*` line becomes its caption. |
| Front matter | YAML (js-yaml) becomes a definition strip, capped at 40 keys, 500 characters each, under 20 KB |
| Heading ids | The standalone server's slug, pinned by the corpus, so existing `#fragment` links keep working (judgement). The library never looks up its own elements by an id that a slug or an anchor could produce. |
| Line attributes | `data-line="a-b"` on every block. The changes view and reading position depend on it. |
| Links | markdown-it's link check: `javascript:`, `vbscript:` and `data:text/html` stay text. In ccrc the parent checks every link again (§4.4). |
| Highlighting | highlight.js replaces Pygments. The CSS is remapped to `hljs-*` classes. In ccrc this rule colours the reader path only. ccrc's own components colour code in W5h's highlight worker (A22) (amended 2026-10-15; W5h). |
| Mermaid configuration | `securityLevel: 'strict'`. `maxTextSize` and `maxEdges` are pinned in the defaults. `secure` is extended with `themeCSS`, `themeVariables`, `fontFamily` and every other style-bearing key, so a diagram's init directive cannot inject CSS. |

### 3.5 The conformance corpus

| Level | What | Where it runs | Tolerance |
|---|---|---|---|
| 1 | Markdown to HTML, compared byte for byte | Node, in the library's CI | Exact, except token classes inside highlighted code, which must be equal as text |
| 2 | `enhance()` to a structural DOM | A real browser, because the layout measures sizes | Structural |

- **Golden source.** Run today's Python renderer once over the seeds to produce the golden HTML. The seeds are the spec template's rules, real specs and plans, and the probe cases from research A §11: slugs and duplicates, alerts, the allowlist against `<script>`, `<div>` and `<img onerror>`, details, front matter, captions, task lists, footnotes, `\|` in table code, and `javascript:` and `data:` links.
- **Hostile cases.** The base spec's measured crash shapes: `>` repeated 10 000 times, a 4 096-long delimiter run, 100-deep nested emphasis, 90 000 `<hr>`s, and super-linear tables (base §4.10, M4.P1-P12).
- **Hostile Mermaid.** An init directive whose `themeCSS` holds `position:fixed`, a `click` directive, an HTML label, and diagrams over `maxTextSize` and `maxEdges`. The expected output carries no injected style and no handler. E15 checks them under `READER_CSP`.
- **DOM clobbering.** Headings and `<!-- id:X -->` anchors named like the library's globals and like the seed and bootstrap. The expected output leaves the library's lookups and the seed untouched.
- **Mermaid's internals.** Play and the edge animation depend on Mermaid's internal SVG ids. Level 2 pins the Mermaid version against them.

### 3.6 Packaging and licences

| Item | Choice | Why | Status |
|---|---|---|---|
| Name | The library and its repo are `docserver`. The package is `@synapsium-labs/docserver`. | R-f. The unscoped npm name is taken. The scope is `@synapsium-labs` (R-g; amended 2026-10-13). | Ruled |
| Registry | npm with provenance, through trusted publishing (OIDC, no stored token). Each release also carries a GitHub build attestation of its tarball. | The lock keeps a sha512 `integrity`, like all 636 entries in today's PWA lock. A git dependency loses `integrity` (measured with npm 11.11.0) and would build in every CI shard, because the shard action runs `npm ci` in `pwa/`. | Agreed |
| Pin | Exact version in `pwa/package.json`, with no `^`. Bumped only by its own PR, which runs the full suite because it changes `package.json`. | There is no dependency policy in a test today. This spec is the explicit ruling a new dependency needs. | Agreed |
| CI check | In the `build-pwa` leg (`.github/workflows/ci.yml:646`): first, before any install, a check that the pinned tarball's provenance names the library's own repo and release workflow (for example `gh attestation verify` with `--repo` and `--signer-workflow`); then `npm ci` and `npm audit signatures` (amended 2026-10-31; W8a: `npm ci` runs every installed package's lifecycle scripts, so a tarball from outside the library's release workflow could plant the tools the check runs; the check comes first) | Nothing verifies registry signatures today. The release build runs `npm ci --no-audit` (`deploy/build-release.sh:85`). A valid signature alone would also pass a package published from someone else's repo. | Agreed |
| Precache | Mermaid's chunk is in the service worker's `globIgnores`, as the glob `**/mermaid.frame-*.js`, which names no library, so A21's config exception goes unused. The core library is precached, and so are ccrc's own woff2 fonts; the library's fonts travel as `data:` inside its CSS and are never emitted (A9) (amended 2026-10-31; W8a). | The parent reads these files to inline them, and those reads do pass through the worker. A bundled Mermaid would put 116 chunks (5.1 MB) in the precache, about four times today's shell. | Agreed |
| Licence | MIT | R-c. It is one-way compatible with AGPL ccrc. | Ruled |
| Fonts | SIL OFL 1.1 with `OFL.txt` and notices. Use unmodified upstream files, or the fontsource packages with their LICENSE. | The OFL requires the licence text to travel with the fonts. The current copies lack it. | Agreed |
| Mermaid | MIT, plus `THIRD-PARTY-NOTICES` for everything bundled with it | Its bundle carries third-party code | Agreed |
| elkjs | Check whether it is in the Mermaid build. If it is, exclude it. | It is EPL-2.0. The flowchart chunk set carries an `elk` chunk of 1.6 MB. | Agreed |

The release lane ships `dist-pwa` in the tarball and MANIFEST (`deploy/build-release.sh:104-116`, `:162-188`). The library therefore reaches the boxes as built files, never as a box-side install.

### 3.7 Scrub list

These operator-specific parts of today's layout are removed or made into options before v1.

| Item | Action |
|---|---|
| A default issue-tracker workspace URL | Remove. `itemLink(key)` is off unless the host supplies it. |
| Issue-key pattern, the "Linear:"-style byline field, and the item line of a delta fence | An optional plugin, off by default |
| The rule-id grammar and document kinds of another product | A plugin or an option, off by default. ccrc turns it on (§3.2). |
| The ID grammar (`R14`, `F3`, `P0-1`, ...) | An option |
| Plan conventions (`Task X:`, `Step N (who)`) and the word "operator" | Options. The defaults are documented as the format contract. |
| Status words and the status-column patterns | Configurable |
| Spec template headings ("In short", "Where things stand", "Words used here") | Kept, and documented as the format contract |
| Internal brief references in comments | Scrubbed |
| The CDN Mermaid URL and the hashed chunk list | Removed. Mermaid is self-hosted as one file. |
| Storage keys without a prefix (`doc-theme`, ...) | A namespace option |
| Mount path, footer, title, section list, labels, roots, bind address, default ref | Host concerns. Never shipped. |
| Unused hosted-font CSP allowances | Dropped |

### 3.8 Versioning and the bridge protocol version

- **Library version.** Semver. Its rules, its corpus and its `assets.json` hashes are versioned together.
- **Bridge protocol version.** It is separate from the library version. It starts at `BRIDGE_PROTOCOL = 1` and is carried in the parent's `hello`.
  - Changes are additive only. A new op is ignored by an older peer: an older parent drops and counts it, and an older frame ignores a parent op it does not know.
  - A breaking change would be a new protocol version. The library's host parser, which ccrc runs through `./host`, refuses it (amended 2026-10-31; W8a `./host`), and the watchdog then falls back to the plain pipeline.
- **CSP hashes.** The library's `frameCsp()` carries the hashes of the exact script bytes the frame inlines, and `./host` writes it into the frame. ccrc's tests pin those hashes against `assets.json` and against the sha256 of the bytes ccrc reads from the package (M8.12) (amended 2026-10-31; W8a `./host`).

## 4. ccrc's reader frame

This section is layer 3: the frame's shape, its CSP, how bytes reach it, the bridge, what happens when it fails, and what ccrc imports from the library. It lands in W8a, with the `changes` and `version` ops in W8b (§8) (amended 2026-10-31; W8 split).

### 4.1 Shape (Agreed)

| Property | Value |
|---|---|
| Element | `<iframe sandbox="allow-scripts" srcdoc csp referrerpolicy="no-referrer">`, created by the library's `mountDocFrame()` inside a host element that `pwa/src/docs/ReaderFrame.tsx` renders; the `csp` attribute and the srcdoc's meta both carry `frameCsp()` (amended 2026-10-31; W8a `./host`) |
| Sandbox tokens | Exactly `['allow-scripts']`. Never `allow-same-origin`, `allow-popups*`, `allow-top-navigation*`, `allow-forms`, `allow-modals` or `allow-downloads`. |
| Attributes not set | `src`, `name`, `allow`, `allowfullscreen` |
| Scripts | On from the first render. The code is the library's, and the input is rendered HTML, not a script (A4). |
| Size | Sized to the Docs pane, and the frame scrolls itself |
| Focus | The parent focuses the frame on mount, so the layout's keys work at once, unless an element of the console outside the frame already holds focus as it mounts (the reader of the page moved to a head control while the reader was loading): that element keeps focus; the reader's own commands still focus the frame, and the reader lab's frames always take focus (amended 2026-11-18; D2, D-8729) |
| Remount | Every new document, ref or `at=` commit is a remount: a new React key, a new `MessageChannel` and a new nonce. ccrc never updates a srcdoc in place. A link to this very page spelled with its file name (`this.md#sec`) remounts the library's frame within the same React mount: a new `MessageChannel` and nonce, the same rendered document opened at that anchor (`initialHash`), and no body read, because library 1.1.0 has no host scroll op. The stored read marks, prefs and last visit carry over; the frame's view of the visit does not: the "Changed since your last visit" notice and its menu item, open folds and shown change marks reset (amended 2026-11-18; D2, ask 553) |
| Chrome | ccrc's header, truth line, banners and sheets stay outside the frame |

### 4.2 `READER_CSP` (Agreed)

The block below shows the shape of the library's `frameCsp()` output, which `./host` writes into the frame. ccrc exports no `READER_CSP` and spells no copy of it; the name stays as this section's label (amended 2026-10-31; W8a `./host`).

```ts
export const READER_CSP =
  "default-src 'none'; script-src 'sha256-…' 'sha256-…'; style-src 'unsafe-inline' data:; " +
  "font-src data:; img-src data:; base-uri 'none'; form-action 'none'";
```

- It allows script hashes only: no hosts, no `'self'`, no `'unsafe-eval'`.
- It has no `connect-src` or `frame-src`, so both fall back to `'none'`.
- It is the library's `frameCsp()`, which `./host` writes into the frame; ccrc spells no copy of it. M8.2 re-tokenises it, and it shares nothing with `MOCKUP_CSP`, so W6's "Load external" choice can never widen it (A5). `pwa/src/docs/reader/policy.ts` holds ccrc's L1 reader decisions, not a policy (amended 2026-10-31; W8a `./host`).
- `style-src 'unsafe-inline'` is there for Mermaid's injected styles, as in the mockup policy. §3.4's `secure` keys stop a diagram from choosing those styles.
- The srcdoc carries the same policy as a meta. The `csp` attribute is Chromium's alone, so on other engines the meta is the frame's only policy.

### 4.3 What reaches the frame, and how

The frame never fetches (A8). The PWA fetches every docs byte through its own funnel with the marker header, then hands the frame strings.

| Content | Route into the frame | Bound |
|---|---|---|
| Rendered HTML | The parent runs the base spec's size gate and pre-scan. The library's `render()` and `scanRefs()` then run in W4's `docsRunner` as a new job kind. The HTML goes into a `<script type="application/json">` seed inside the srcdoc, with `<` escaped as `\u003c` and U+2028/2029 escaped. | The base spec's 2 MiB document cap, size gate and pre-scan, then `DOCS_PARSE_BUDGET_MS` in the worker, with terminate and respawn |
| Meta | The same seed: project, section, path, served ref, commit, draft flag, history, the `only` base when `history.state` holds one, and the nonce | Small |
| Images | The worker's `scanRefs` lists the image refs. W6's asset planner and pin rule then fetch and rewrite each one to `data:` (A7). Until W6, W8a uses the plain view's own pin rule instead, at most 30 images and 5 MiB (amended 2026-10-31; operator ruling (3)). The frame gets a map from ref to `data:` URL. | W6's budgets: 64 assets and 5 MiB in total. A ref past the budget, or one the scan missed, shows a "not loaded" chip whose link uses `navigate`. |
| Fonts | `data:` inside the inlined CSS | About 415 KB as base64 |
| ccrc's two faces | The hosted mount's `fonts` asset, inlined into the frame (amended 2026-11-24; D-8760) | Exactly 187 640 characters of srcdoc growth |
| Library code | Inline `<script>` blocks, allowed by hash: the click guard, the bootstrap and the enhance bundle | About 160 KB plus CSS |
| Mermaid | The single-file build, inlined only when `scanRefs` finds a `mermaid` fence and the doc passes the Mermaid gate (§4.6) | Size UNMEASURED until L2 builds it |
| Reader state | A snapshot of the reader prefix in the seed (G7) | Only keys under the reader prefix |

- **Order.** The click guard, the seed and the bootstrap come first in the body, in that order, before any content. The bootstrap runs before any content exists. It reads the seed by position: the element just before its own script. It never looks the seed up by id, so a heading id cannot stand in for the seed (M8.3, M8.8).
- **Footing.** Lab E4 measured srcdocs up to 11.2 M characters rendering in 0.18-1.35 s. The worst reader page (a 2 MiB doc, 5 MiB of images and Mermaid) could come near that size. W8 measures the worst case and lowers the reader's image budget if it is over.

### 4.4 The bridge (Agreed)

- **Handshake.** The parent (the library's `mountDocFrame()`, which ccrc calls from `docs/reader/bridge.ts`; amended 2026-10-31; W8a `./host`) creates a `MessageChannel`. On the frame's **first** `load` only, it calls `contentWindow.postMessage({t:'hello', v:1}, '*', [port2])`. The target is `'*'` because an opaque origin cannot be named. `hello` carries no secret. This is the parent's only `contentWindow.postMessage` per mount. Every later parent message goes on the port, and is `prefs`, `changes.result`, `mermaid`, `command`, `appearance` or `reading` (amended 2026-11-10; library 1.1 take-up; amended 2026-11-24; D-8759; `reading` amended 2026-11-26; X6 XR2, D-8804).
- **Binding the port to the srcdoc.** The parent puts a fresh 128-bit nonce in the seed, and only there. The frame's `ready` must echo it. Until a `ready` with the right nonce arrives, the parent drops every other op. A wrong or missing nonce counts as a watchdog failure and falls back. So if some engine lets the frame navigate before its first `load`, the document that receives the port cannot act through it.
- **No window listener.** The parent registers no window `message` listener anywhere in `pwa/src`. A stray `parent.postMessage` from the frame is therefore ignored. M8.B5 checks this at run time, which also covers bundled dependencies. Except the memory port of a scripted walls frame (interactive pages design §7.1, §7.2): one transferred port, still no window listener (amended 2026-12-07; wave M2b).
- **Teardown.** A second `load` (lab E11) or an unmount closes the port.
- **Checking.** Every message goes through one pure parser, the library's host parser, which `mountDocFrame()` runs on every port message; ccrc keeps no second copy in `shared/` (amended 2026-10-31; W8a `./host`). The parser refuses unknown ops, extra keys, `__proto__`, oversize values, a wrong version, and data that is not a plain object of strings and numbers. It also refuses a message that carries ports (`ports.length > 0`). A `messageerror` counts as a refused message.
- **Limits (Agreed).** The library's `BRIDGE_LIMITS` enforce these, and ccrc's tests pin them to these numbers (amended 2026-10-31; W8a `./host`). At most 20 messages per second over a 1-second window, with a burst of 40. At most 10 `store.set` per second. One `changes` in flight; a second one is dropped. `navigate` and `version` are coalesced: the latest within 250 ms wins. After 16 refused messages in one mount, the parent closes the port and falls back. Ordinary reading never meets this limit: `hash` accepts every id the layout can jump to (the fragment grammar), so contents and heading links are never refused.
- **What the caps bound.** The browser deserialises a message before the parser sees it. The caps therefore bound effects, not the cost of the clone. The frame is the only sender on the port.

| Op | Direction | Payload | Parent check | Effect |
|---|---|---|---|---|
| `hello` | parent to frame | `{t:'hello', v:1}` plus one port | Sent once, on first load only, through `contentWindow.postMessage`. Carries no nonce. | The frame keeps the port and drops its window listener |
| `prefs` | parent to frame | `{theme, width, font}` | ccrc's own values. Sent on the port, any number of times. | The frame applies them without a remount |
| `appearance` | parent to frame | The library's validated `Appearance` | ccrc derives it from its applied appearance and passes it through the library's `parseAppearance`; at most one op per animation frame, latest wins (amended 2026-11-24; D-8759). | The frame applies it without a remount; a dropped colour group does not force the plain view |
| `changes.result` (W8b) | parent to frame | `{sha, ranges}` or `{sha, unavailable: true}` | Built by the parent. Sent on the port, once per `changes`. | The frame marks changed blocks |
| `mermaid` (library 1.1) | parent to frame | `{text}`, the library's own Mermaid build, or `{unavailable: true}` | Sent by the library's `./host` once per mount, after a valid `ready`, only to a frame seeded to draw after `ready`; the text must be the shipped build's (its sha256) and is fetched through ccrc's `loadMermaid` adapter, only for a document the Mermaid gate lets in (amended 2026-11-10; library 1.1 take-up) | The frame runs it as one inline script its policy allows by hash and draws every figure, nearest first; `unavailable` leaves every figure as its source with the load note |
| `command` (library 1.1) | parent to frame | `{name}`: `jump`, `settings`, `contents` or `outline`; `close-overlay`, and `goto` with `{id, from?}` (amended 2026-11-26; X2 P5, D-8763) | The four tools: sent only from a tap on ccrc's own bar, or from the reader-mode overlay's Aa (amended 2026-11-26; X6 XR2, D-8803), through the library's `DocFrame.command`, which focuses the frame first and sends nothing before `ready` (amended 2026-11-10; library 1.1 take-up). `close-overlay` and `goto`: sent only when Back or Forward moves over a place, through `DocFrame.closeOverlay()` and `DocFrame.goto()`, which move no focus and send nothing before `ready`; the rows below (amended 2026-11-26; X2 P5, D-8763) | The four tools: the frame toggles that tool; a tool the document lacks changes nothing. `close-overlay` and `goto`: the rows below |
| `close-overlay` | parent to frame | `{t:'command', name:'close-overlay'}` | Sent through the library's `DocFrame.closeOverlay()` only when a Back leaves a figure overlay's entry of the current doc visit while the reader is mounted: when the overlay is the lowest place it leaves, or, before a `goto`, when a jump is the lowest and the figure is among the places it leaves (amended 2026-11-26; X2 P5, review 3975 A4); nothing before `ready`, where the console drops it (a fresh frame has no overlay open) (amended 2026-11-26; X2 P5, D-8763) | The frame closes its full-screen figure, if one is open, without reporting `overlay-closed` |
| `goto` | parent to frame | `{t:'command', name:'goto', id, from?}`: `id` in the fragment grammar, `from` the anchor token the frame sent on the jump's `hash` | Sent through the library's `DocFrame.goto(id, from)` only when Back pops a jump's entry of the current doc visit (with its stored `from`, or, when the jump carried none because the reader was at the very top, with the library's position token for the top, `{"line":null,"offset":0,"y":0}` (amended 2026-11-26; X2 P5, review 3975 A7)), or Forward reaches it again (with no `from`), or, once, at the `ready` of a frame opened at an arrival that marks (a direct load, a link from another page, the drawer's Previous, or a link to this very page that reopens the frame): the place it opened at, a heading (for an anchor directly under one, D-9348) or an element carrying the id itself, never a lone anchor, with no `from`, so the library flashes it where the frame already stands, before any held command; it goes with the frame it opened, a frame replaced before its `ready` handing it to the next and being sent nothing; a frame still showing at its `ready` is flashed even when its replacement is already asked for (amended 2026-12-04; native Docs reader wave 97, plan `2026-12-04-docs-fragment-arrival-mark.md`: the arrival mark itself is the wave's brief, the heading for an anchor is D-9348; review 4954 F1, F10, F13; review 5001 A2); nothing before `ready`, where the console holds the latest `goto` and sends it at that frame's `ready`, and a new frame drops what is held (amended 2026-11-26; X2 P5, D-8763, review 3987 A3) | The frame returns to the place it left (`from`), or goes to `id` |
| `reading` | parent to frame | `{mode}`: `screens`, `scroll` or `off`; `OP_KEYS.reading = ['t', 'mode']` | Sent through the library's `DocFrame.setReading`, which posts it once ready and queues it before (the latest wins), when reader mode starts (with the reader's turn), when it ends (`off`), and to every mount made while reader mode is on, before its `ready` (each of ccrc's mounts is a new `DocFrame`); an unknown mode is ignored by the frame (amended 2026-11-26; X6 XR2, D-8804) | The frame hides or restores its bar, running head, progress line, rail, settings button and top space in place, with no remount, and turns screen pages on (`screens`) or off |
| `ready` | frame to parent | `{v, nonce}` | `v` must be supported, and `nonce` must equal the seed's | Stops the watchdog and opens the port to the other ops |
| `error` | frame to parent | `{why}`, one of `boot`, `render`, `mermaid`, `assets`, `protocol` | Closed set | Unmounts the frame and falls back. `why` is never shown. It goes only to the browser console. |
| `store.set` | frame to parent | `{key, value}` | `key` is a pref name on the allow-list or a per-doc field name. The parent builds the stored key itself: the reader prefix plus `pref:<name>`, or plus `doc:<project:section:path>:<field>` for the current doc only. The value is JSON of at most 64 KiB. | Writes ccrc's localStorage under the reader prefix, within a 1 MiB total budget. Past the budget, the least recently written doc's keys inside the prefix are evicted. The value only ever returns as seed data. |
| `navigate` | frame to parent | `{href}` | `resolveDocRef` from the current doc. The query is dropped, as base §4.11 does. `self-contained` and `refused` answers (`javascript:`, `data:`, root-relative such as `/api/...`, protocol-relative, backslash forms, paths above the root) do nothing. | A doc opens an in-app route. A fragment scrolls. An external link, or a `repo` answer mapped through `githubBlobUrl`, opens the external-link sheet. |
| `copy` | frame to parent | `{text}` | At most 64 KiB, and the hidden-character check below | The parent calls `writeText`. If the text holds hidden characters, or `writeText` is blocked (E16), a sheet shows the text selected instead. |
| `changes` (W8b) | frame to parent | `{sha}` | 40 or 64 hex characters, naming any commit | The parent reads the base pin through the funnel, diffs it (G5) and replies with `changes.result`. The frame never receives a URL. |
| `hash` | frame to parent | `{id, push?, from?}` | At most 256 characters, in the fragment grammar: the library's heading slugs (such as `3-the-shared-library`) and `<!-- id:X -->` anchor ids. Not the ID grammar alone. `push` (only the string `'true'`) and `from` (the library's own scroll-anchor token, at most 4096 characters, checked with the library's anchor grammar) reach only a parent whose seed asked for places; on any other parent a `hash` carrying either is refused (amended 2026-11-26; X2 P5, D-8763). | The parent calls `replaceState` with the fragment; a `hash` with `push` pushes an entry instead, while the visit has places left, and otherwise replaces as before (amended 2026-11-26; X2 P5, D-8763). The pushed entry keeps the doc's path and query, and its fragment is the jump's id when the id is in the fragment grammar; otherwise (a second check: the library refuses such a `hash` first) the entry keeps the current URL and the console reports it (amended 2026-11-26; X2 P5, D-9117) |
| `place` | frame to parent | `{kind}`: `overlay` or `overlay-closed` | Sent only to a parent whose seed asked for places (ccrc passes the library's `onPlace`); any other key, a URL included, or another kind is refused (amended 2026-11-26; X2 P5, D-8763) | `overlay`: the parent pushes one history entry for the current doc visit, at most 20 places per visit, jumps included (amended 2026-11-26; D-9139), with the doc's current URL unchanged and the entry's state kept. `overlay-closed` (Esc or Close in the frame): when the entry it stands on is that overlay's, the parent calls `history.back()` and consumes the landing it expects; otherwise nothing |
| `version` (W8b) | frame to parent | `{sha?, only?}` | Each 40 or 64 hex characters | With `sha`, the parent opens the page at `at=<sha>` (R-d) and keeps `only` in `history.state` for the visit. Without `sha`, it drops `at=`: "Back to the latest". |
| `progress` (library 1.1) | frame to parent | `{p}`, the thousandths read, `'0'` to `'1000'` | Sent only to a parent that asked for it, at most four a second; ccrc asks for it from every production mount, never from the reader lab's (amended 2026-11-26; X6 XR1, D-8805); any other shape is refused (amended 2026-11-10; library 1.1 take-up) | ccrc draws the share as its bar's reading line, and in reader mode as the overlay's percentage and time left; a share that changed counts as reading for the wake lock |
| `reader` | frame to parent | `{act}`: `menu`, `exit`, `toggle` or `active`; `OP_KEYS.reader = ['t', 'act']` | Sent only to a parent whose seed asked for it (ccrc passes the library's `onReader`, from every production mount, never the lab's); a closed set, no other key; paced by the frame itself (`readerWindowMs` 250, the latest act of a window at its end, and `active` at most once per `readerActiveMs` 60 000 on a window of its own), so a well-paced frame is never refused (amended 2026-11-26; X6 XR2, D-8804) | `menu`: ccrc shows or hides its reader-mode overlay. `exit`: reader mode ends. `toggle`: reader mode starts, only while it is offered and the frame holds focus, and asks for full screen only with the console's own activation; while on, it ends it, as `r` does. `active`: counts as reading for the wake lock, and nothing else |

**A command held at `ready` replaces the arrival's flash** (amended 2026-12-10; native Docs reader wave 126, D-9533). The `goto`
row's "before any held command" no longer holds: when the console holds a command for a frame's `ready` (a Back or a Forward
decided before it), that frame is sent the held command alone and the place it opened at is not flashed. The held command moves
the reader away from the arrival, so a flash there would mark the place being left. A frame with nothing held at its `ready` is
flashed as the row says.

**The external-link sheet.** A `navigate` that resolves outside ccrc never opens directly. The sheet sits in ccrc's chrome, outside the frame. It names the full scheme and host, and it highlights a host whose registrable name differs from `CCRC_ORIGIN`'s. Its Open button is a tap in the parent. That tap supplies the user activation for `window.open(url, '_blank', 'noopener,noreferrer')`. Today's `openExternal` takes that click event (`pwa/src/session/MessageBubble.tsx:47-51`).

**Hidden characters in a copy.** Before `writeText`, the parent looks for C0 controls other than tab and newline, DEL, ESC, bidi controls (U+202A-202E, U+2066-2069) and zero-width characters (U+200B-200D, U+2060, U+FEFF). If any are present, it never writes silently. The copy sheet shows each one as a visible marker, with a warning, and copies only from there.

### 4.5 One page load

```mermaid
sequenceDiagram
  participant U as You
  participant P as PWA DocsScreen
  participant W as Parse worker
  participant S as ccrc server
  participant C as ccd on the fleet box
  participant F as Reader frame
  U->>P: open a doc page
  P->>S: GET tree with the marker header
  S->>C: docs-tree
  C-->>S: served ref, commit, entries
  S-->>P: tree answer
  P->>S: GET file at a committed pin
  S->>C: docs-show
  C-->>S: bytes
  S-->>P: doc text
  P->>P: size gate and pre-scan
  P->>W: render and scanRefs, under the parse budget
  W-->>P: HTML, image refs, Mermaid counts
  P->>P: image plan and Mermaid gate
  P->>S: GET each planned image through the funnel
  S-->>P: image bytes, inlined as data URLs
  P->>P: frameDocument with CSP meta, seed with nonce, hashed scripts
  P->>F: mount sandboxed frame and start the watchdog
  F->>F: enhance and Mermaid
  F-->>P: first load event
  P->>F: hello v1 with one port
  F-->>P: ready with the seed's nonce
  P->>P: check the nonce, stop the watchdog
  U->>F: tap a link
  F-->>P: navigate with href
  P->>P: resolveDocRef, then an in-app route or the external-link sheet
```
*Figure 2. One page load. Every request to the server comes from the PWA, never from the frame. Parsing happens in the worker, under its time budget. If `ready` with the right nonce does not arrive in time, the parent unmounts the frame and draws the plain pipeline instead.*

### 4.6 The watchdog and the fallback

| Trigger | What the parent does |
|---|---|
| The size gate or pre-scan refuses (base §4.10) | Never mounts the frame. The plain pipeline's own gate and notes apply. |
| The library's `render()` exceeds `DOCS_PARSE_BUDGET_MS` in the worker | The worker is terminated and respawned (base §4.10). The page shows base §4.10's timeout outcome. The frame never mounts. |
| No `ready` within the budget, or a `ready` with a wrong or missing nonce (since D-9512 the budget in this row reads as the budget plus the frame's boot allowance of 3 s, which the watchdog adds for the frame's own start; the page's waits before the mount keep the budget alone; amended 2026-12-09; wave 123) | Unmounts the frame and renders the plain pipeline, with the note "The rich view did not start; shown in the plain view." No remount loop. |
| An `error` message, or an unsupported protocol version | Same. The note is the fixed text above; `why` is never shown. |
| 16 refused messages in one mount | Closes the port, then the same |
| No library assets (for example a build without them) | Plain pipeline |

- **What the watchdog can bound.** It only bounds a frame that yields. If the frame shares the parent's event loop (WebKit/iOS, UNMEASURED, E17), the parent's timer cannot fire while the frame spins, and the parent cannot unmount it until then. The parse is therefore bounded in the worker, and the frame runs only `enhance()` and Mermaid.
- **The Mermaid gate (Agreed).** Before inlining Mermaid, the parent reads the worker's counts. A doc gets Mermaid only with at most 24 fences, at most 16 KiB per fence and at most 128 KiB in all. A fence over the per-fence cap shows as its source with a note. A doc over the count or total cap renders with every figure as source. The library's `maxTextSize` and `maxEdges` also bound each diagram (§3.4). W8 re-measures these numbers against the committed specs.
- **Budget (Agreed).** The same formula as `DOCS_PARSE_BUDGET_MS` (base §4.9), plus a Mermaid allowance that the reader lab measures on your phone (E17) (amended 2026-11-03; reader lab). With Mermaid drawn on tap (W8a), or after `ready` (the library 1.1 take-up), `ready` does not wait for Mermaid, so the budget carries no allowance (amended 2026-10-31; operator ruling (4); amended 2026-11-10; library 1.1 take-up).
- **`reader-mermaid-on-tap`, W8a's default (amended 2026-10-31; operator ruling (4)).** It was a contingency for an E17 failure; you made it the default without waiting for E17, through the library's on-request draw mode. Drawing on open (ruled 2026-11-03) follows the reader lab's E17 measurement and the library change that draws after `ready` (amended 2026-11-03; reader lab). The library change shipped in 1.1.0, which ccrc pins, but E17's `mermaid` line, measured in the lab's `auto` mode on library build 0079625cc30a, read does not hold (longest gap 217 ms, all six together; worst single: figure 4, 150 ms) in one block and holds (ready; longest gap 192 ms, all six together; worst single: figure 5, 150 ms) in the other, both on Blink 156 · Android · 8 cores (§5.3), so the Docs reader keeps drawing on tap; one recorded reading, `policy.ts#READER_E17_MERMAID`, moves it to drawing after `ready` when a reading holds (amended 2026-11-10; library 1.1 take-up). Each figure shows its source with a Render button. Mermaid runs only on that tap, one figure at a time. It mirrors base `mockup-scripts-confirm`. This stays unchanged for the Docs reader. The reader lab's own mounts draw on open through a lab-only profile with a 60 s watchdog and no storage port (M10.15) (amended 2026-11-03; reader lab).
- **The fallback** is W4/W5's `DocMarkdown` on W4's parse worker, docs profile, with `<br>` as a line break. W4's foundation therefore stays load-bearing for docs as well as chat. Its code blocks are coloured by W5h's highlight worker, not by `render()`, so the fallback and the reader can colour the same fence differently (A22) (amended 2026-10-15; W5h).

### 4.7 What ccrc imports, and who owns what

ccrc imports only what it needs where it needs it. The library's `./host` builds the frame and the port, called from one ccrc adapter file. ccrc's tests import and run the installed copy, which is the code the bundle ships, so they still check the code that ccrc runs (amended 2026-10-31; W8a `./host`).

| Library subpath | Where ccrc uses it | Why |
|---|---|---|
| `./assets/*` (CSS, fonts, the enhance bundle, bootstrap, click guard, Mermaid) | In `docs/reader/assets.ts` only, as `?raw` imports: inert strings that `./host` inlines (amended 2026-10-31; W8a `./host`) | They run only inside the frame |
| `./frame` | Only `docs/reader/bridge.ts`, `docs/reader/assets.ts`, `docs/reader/labPolicy.ts` and `docs/reader/appearance.ts`: the Mermaid gate, manifest, protocol constants and appearance exports `APPEARANCE_CONTRACT`, `APPEARANCE_SLOTS`, `APPEARANCE_PAIRS`, `parseAppearance` and the `Appearance` type (amended 2026-11-24; D-8759) | A pure module; `./host` calls its srcdoc builder (amended 2026-10-31; W8a `./host`) |
| `./render` | In W4's worker closure only | It runs under a time budget, and the worker can be terminated |
| `./enhance` | Never imported. It ships inside the frame as an asset. | It runs only in the frame |
| `./host` | In `docs/reader/bridge.ts` only, behind a lazy import | It builds the frame, the port, the seed and the parser; ccrc supplies its adapters (amended 2026-10-31; W8a `./host`) |
| `./highlight`, `./conformance` | Never imported | ccrc's own colouring stays W5h's; the conformance data serves the library's own suite |

- ccrc's `ReaderFrame.tsx` renders the host element, and `reader/bridge.ts` calls `mountDocFrame()` with ccrc's adapters: the storage port, the router, `copyText`, the images, the `appearance` adapter and the assets including `fonts` (amended 2026-11-24; D-8759); since the library 1.1 take-up also the Mermaid text's loader for a reader that draws after `ready`, and, for a frame mounted at a phone's width, the frame's bar turned off with ccrc's own bar running its tools and drawing its progress (amended 2026-11-10; library 1.1 take-up). The library builds the iframe, the port, the seed and the `frameCsp()` meta. ccrc never calls `update()`: every new document, ref or commit unmounts and mounts (§4.1) (amended 2026-10-31; W8a `./host`).
- The frame-side bootstrap, which listens for `hello`, and the click guard are library assets. `pwa/src` therefore holds no window `message` listener. Except the memory port of a scripted walls frame (interactive pages design §7.1, §7.2): one transferred port, still no window listener (amended 2026-12-07; wave M2b).
- Library code in the worker and in the srcdoc is trusted like any other pinned dependency. `react-markdown` already runs in the console today. A bump goes through the provenance identity check (§3.6).
- M8.10 pins this import list; the `./frame` home is the four-file allow-list above (amended 2026-11-24; D-8759).
- The reader lab (RL) builds frames of its own, never the reader frame: `pwa/src/readerLab/` builds iframes with `srcdoc`, each `sandbox="allow-scripts"` only. The wall frame's policy is `frameCsp()` plus its battery script's nonce, the fixed SHA-256 hash of its `import-dynamic` script and one exact canary source (amended 2026-11-05; reader lab, D-8022), built in `docs/reader/labPolicy.ts`, one of `./frame`'s four allowed homes (M8.10; amended 2026-11-24; D-8759). The lab's production-reader mounts pass `profile?` on the mount's input, decided by `policy.ts#readerMountPlan` (A24, A17) (amended 2026-11-03; reader lab).

## 5. Security

This section lists the walls between hostile Markdown and ccrc, then the risks that remain. Each row gives its footing: measured by a lab, sourced from code, judgement, or UNMEASURED with the new lab row that will measure it.

Every lab in this spec and the base spec ran on desktop Chromium 153. Firefox, WebKit/iOS and Android Chrome are UNMEASURED throughout. You read on a phone, so lab E18 re-runs the core batteries on your phone's engine. Passing it is a retirement-gate condition (§9).

### 5.1 Walls

| Wall | What it stops | Footing | Engines | Evidence |
|---|---|---|---|---|
| Opaque origin | Access to the parent, `document.cookie`, storage and IndexedDB | Measured: lab 1-2 | Desktop Chromium; others UNMEASURED (E18) | base §5.0 |
| No cookie on any frame request, when `CCRC_AUTH` is armed | A frame request that rides your session | Measured: lab 1-2 | Desktop Chromium; others UNMEASURED (E18) | Its requests carry no Lax cookie. `credentials:'include'` from an opaque origin is still cross-site (spec fact). Re-proved with the real library by M8.B2. On a dark box there is no session to ride and the API answers without one, so `READER_CSP` is the only wall (M8.B1). |
| Preflight never answered for the marker | A frame `fetch` carrying `x-ccrc-docs` | Measured: M-f | Desktop Chromium | The server sends no CORS headers anywhere |
| Origin `null` refused on writes, when `CCRC_AUTH` is armed | A frame POST | Sourced | Any engine (the check is server side) | `server/src/auth/gate.ts:857` runs it only when armed (`deps.enabled`); `:692`, `:885` give the 403 `foreign-origin`. On a dark box, the frame's `connect-src` fallback to `'none'` is the only wall (M8.B1). |
| Frame CSP `default-src 'none'` | Every exfiltration channel the policy governs; not a peer connection or its name lookup, which were not among the channels measured and which no policy measured since governs (amended 2026-12-05; interactive pages design T18; wave TW) | Measured for `MOCKUP_CSP`: lab 3, E3 | Desktop Chromium; others UNMEASURED (E18). The `csp` attribute is Chromium's alone. | 0/27 channels. `READER_CSP` with the real library is re-proved by M8.B1. |
| No top navigation, no popups | Leaving the frame | Measured: lab 7, E1 | Desktop Chromium; others UNMEASURED (E18) | The sandbox tokens plus the shell's `frame-src 'none'` |
| Shell `frame-src 'none'` | The frame navigating itself, which also keeps the `'*'` port target safe | Measured: E1, E11 | Desktop Chromium; others UNMEASURED (E18) | A blocked navigation fires a second `load`, which closes the port |
| Port bound to the srcdoc | A navigated or foreign document acting through the port | Judgement | Any | The nonce lives only in the seed and is echoed in `ready`. Ops before it are dropped. Pinned by M8.5, M8.6 and M8.B5. |
| Bridge checked op by op | A hostile message reaching a host effect | Judgement | Any | Pinned by M8.5, M8.7 and M8.9 |
| External links only through a parent sheet | The frame sending you to a look-alike host | Judgement | Any | Pinned by M8.7 |
| No message listener in the console window | A stray `parent.postMessage` reaching an effect | Judgement | Any | Pinned by M8.10 and M8.B5. Except the memory port of a scripted walls frame (interactive pages design §7.1, §7.2): one transferred port, still no window listener (amended 2026-12-07; wave M2b) |
| No ambient state | The library failing open on storage | Measured: lab 1-2 | Desktop Chromium; others UNMEASURED (E18) | Re-proved by M8.B3 |
| Parse time bound in a worker | A hostile doc freezing the console while it parses | Sourced | Any | base §4.10: the worker can be terminated on every engine. Pinned by M8.21. |

### 5.2 Residual risks

| Risk | Mitigation | Footing |
|---|---|---|
| Phishing inside the frame, such as a fake "sign in again" box or a link to a look-alike host | ccrc's chrome stays outside the frame. In reader mode it is hidden while you read and shows on a tap; in the installed app, and on any fill path without the browser's bars, nothing names the site, and the walls in this row still hold (amended 2026-11-26; X6 XR1, D-8831). The frame cannot send anything out (0/27, `form-action 'none'`). Every external link opens only from the external-link sheet, which names the host (§4.4). `error`'s text is never shown. | Judgement |
| A shared process on WebKit/iOS: a long `enhance()` or Mermaid layout blocks the console | The watchdog bounds only a frame that yields. The parse runs in the worker. The Mermaid gate and Mermaid's `maxTextSize` and `maxEdges` bound layout. On-tap Mermaid (`reader-mermaid-on-tap`) is W8a's default; auto-draw waits for E17 (amended 2026-10-31; operator ruling (4)), which the reader lab measures; the operator ruled draw on open on 2026-11-03, behind a library change (amended 2026-11-03; reader lab). Since the library 1.1 take-up the Docs reader draws after `ready` only when E17's `mermaid` line held, and on tap otherwise (amended 2026-11-10; library 1.1 take-up). | Measured: E17 on Blink 156 · Android · 8 cores, two blocks, `mermaid` does not hold at 217 ms in one and holds at 192 ms in the other, so the combined reading does not hold (§5.3) (amended 2026-11-10; library 1.1 take-up) |
| A shell meta gaining `script-src` would also block the frame's scripts, because the frame inherits and intersects the shell's policy | A3: never widen the shell meta without re-measuring | Pending: UNMEASURED, lab E14 |
| Mermaid needing `'unsafe-eval'` under `READER_CSP` | The standalone server already runs Mermaid without it | Pending: sourced there, unmeasured here, lab E15 |
| A Mermaid init directive restyling the frame, for example with `themeCSS` | `secure` extended in L2 (§3.4), plus hostile corpus cases | Pending: lab E15 |
| Clipboard in an opaque frame, and user activation reaching the parent | The `copy` op, with a select-text sheet as fallback | Pending: UNMEASURED, lab E16 |
| Copied text carrying invisible controls (pastejacking) | The parent shows them in the copy sheet and never writes them silently (§4.4) | Judgement |
| `pushState` on `about:srcdoc` | The `hash` op. The library already wraps it in try/catch. | Pending: UNMEASURED, lab E16 |
| A doc filling localStorage, or writing another doc's state | The reader prefix, per-doc keys that the parent builds for the current doc only, and a 1 MiB budget with eviction inside the prefix. Console keys are never touched. | Judgement |
| A large or odd bridge message costing the parent before the parser sees it | Caps and rate limits bound its effects. The port closes after repeated violations. | Judgement |
| Library supply chain | npm provenance, `npm audit signatures`, a provenance identity check on the repo and workflow, the exact pin, the hash pin, and the import list (§4.7) | Judgement |
| Walls measured on desktop Chromium only | E18 on your phone's engine, before retirement | Pending: UNMEASURED, lab E18 |
| Reader state from the standalone server's origin does not move | Accepted. Per-device state starts fresh. | Judgement |

### 5.3 New lab rows (A10)

| Id | Question | Setup | Engines | Pass |
|---|---|---|---|---|
| E14 | Does a shell CSP meta's `script-src` apply inside a srcdoc child? | Shell meta `script-src 'self'` and a srcdoc with an inline script | Desktop Chromium and your phone's engine | Confirms inheritance and intersection. A3's rule stands either way. |
| E15 | Does Mermaid render under `READER_CSP`, and do hostile directives stay inert? | The real library and the single-file Mermaid, with no `'unsafe-eval'`, plus `data:` fonts and the hostile Mermaid corpus | Desktop Chromium and your phone's engine | Flowchart, sequence and gantt render. 0/27 channels. No injected style takes effect. |
| E16 | Do `pushState`, `clipboard.writeText` and user activation work in an opaque srcdoc? | A scripted frame. A tap followed by a parent-side `writeText`. | Desktop Chromium and your phone's engine | Records the behaviour. The bridge ops are the path either way. |
| E17 | Does the console stay live on your phone? | A busy-loop frame of the reader frame's shape, and the production reader drawing six figures one by one and together, both run by the reader lab page (amended 2026-11-03; reader lab) | Your phone's engine | The reader lab's `mermaid` line holds: every figure mount, the six together included, within the stall budget under the draw mode that ships. Its `busy-frame` line is recorded as a fact (shared thread or own thread, and how late the watchdog's timer fired) and is not a pass condition (amended 2026-11-03; reader lab). On-tap is W8a's default; auto-draw waits for this measurement (amended 2026-10-31; operator ruling (4)). Measured on 2026-11-06, in two blocks, each on Blink 156 · Android · 8 cores: block 1 `mermaid` does not hold (longest gap 217 ms, all six together; worst single: figure 4, 150 ms), block 2 `mermaid` holds (ready; longest gap 192 ms, all six together; worst single: figure 5, 150 ms); `busy-frame` shared thread in both (block 1: longest gap 2994 ms in a 3000 ms spin; watchdog timer 2520 ms late; block 2: longest gap 2992 ms in a 3000 ms spin; watchdog timer 2516 ms late; shared-thread evidence: gap and timer). Each block is library build 0079625cc30a, in the lab's auto mode with its ready window. The two 2026-11-06 blocks are 1.0.0/auto, not measurements of 1.1.0 or after-ready. Their combined reading does not hold, so the selected production draw remains on request. No cross-build or cross-mode equivalence is asserted (amended 2026-11-10; library 1.1 take-up). |
| E18 | Do the measured walls hold on your phone? | Run by the reader lab page, with the differences in the reader lab design §3.3: one listener (the console's own origin); the battery in a lab frame under `frameCsp()` plus a script nonce, an import-script hash and a canary (amended 2026-11-05; reader lab, D-8022); the cookie probes in a frame with no frame policy; the popup check after one tap; the port teardown read as the frame's second `load` (amended 2026-11-03; reader lab) | Your phone's engine; Firefox and Android Chrome where available | The same results as desktop Chromium, read as the reader lab design §3.2 and §6 say: the seven wall lines and the teardown signal hold; a battery channel the control frame never reached is named, not failed, while the control floor holds; the no-cookie line counts on a run against an armed box. A miss blocks retirement (§9) (amended 2026-11-03; reader lab). |

## 6. Parity additions to ccrc's server half

These close the gaps found against the standalone docs server (research B). Each row says what changes and which base-spec rule it amends. A full parity table follows, so you can check R-b's "at parity" against every capability.

| Gap | What changes | Wave | Amends | Status |
|---|---|---|---|---|
| G1 sections | `vision: 'docs/vision'` and `promise: 'docs/promise'` join `DOC_SECTIONS` (`shared/docs.ts:20`) and ccd's parity literal `SECTIONS` (`ccd/ccd:34676`). Everything derived from them follows. In the PWA, `SECTION_ORDER` in `docs/docsTree.ts` gains two entries, and the project and index views show six section rows and counts. A new cap token `docs-sections-v2` keeps the rule that a new server only ever under-calls an old fleet: without the token it answers `unsupported`. W5b is rolled `--server-first` (A23). With fleet first, and W5b after W5 as recommended, ccd would list the two new sections to W5's server, which refuses a tree holding an entry in a section it does not know (`server/src/docs/policy.ts#entryOk`). Rolled server first, a cached older PWA shows four section rows while its index counts the new sections too: a project whose docs are only in `vision` or `promise` is listed among the projects with docs, its row reading 0 in each of the four sections it knows (harmless and transitional; measured in W5b-1; amended 2026-11-16; W5b-2). Between ccd's swap and the agent's restart, `docs-log` can answer `not-granted` (manual retry), as base §7.1 describes. The largest measured project has 712 entries across six sections, under `DOCS_MAX_ENTRIES` (5000) and the 1 MiB listing cap. The labels are `vision` and `promise`, both listed alphabetically. An index row or a tree from a four-section fleet shows four, and a page under a section that fleet does not serve says so (amended 2026-11-15; W5b-1). | W5b | §0 Scope, non-goal and `sections`, §1 `shared/docs.ts` row, §2 (a), §4.1, §4.3, §7.1, §7.5 "four" | Agreed |
| G4 history | A new read verb, `docs-log --project P --commit C --section S --path X`. It is read by fixed index under its own cap, `docs-log-v1`. The grant is `['docs-log','--project']`. It adds a runner budget row and the shared redactor. `log` joins `READ_ALLOW` only with fixed flags. The verb logs the fixed section with `--name-only -z` and no `-n`. The helper keeps the first 100 entries whose path equals the doc's by exact bytes, then stops, so the caller's path never enters an argv. The helper deadline and the 16 MiB stdout cap bound the walk. If either ends it first, the answer carries `truncated: true` rather than a silently short list. Each entry carries sha, first parent, ISO date, author and subject. Measured on this repo's largest section (2223 commits): the full section log takes 0.17 s cold and 0.01 s warm. The route is `GET /api/docs/:project/history`, with at most 100 entries, subjects of at most 200 characters (redacted), and a wire cap of about 128 KiB. The cap is `DOCS_LOG_MAX_WIRE_BYTES` (131 072 framed bytes), and an answer over it is `too-many-entries {count, bytes}`, the listings' word. A full answer of three-byte characters fits under it; the same answer in four-byte characters (100 entries, every subject and author at its cap) does not, and answers `too-many-entries {count, bytes}` instead of a list. The date is the committer's, in strict ISO 8601; the author is the name, at most 100 characters, redacted before it is cut, as a subject is. A shallow repository's walk that ends short is `truncated` too. In a shallow repository the walk never lists a commit without a parent, because the shallow boundary and a true root look alike to git; a walk that reads past such a commit that touched the doc is `truncated` even when its list is full. The server re-applies the same transform (redact, then cut to the cap) to each author and subject as a check, and refuses an answer it would change; it rewrites nothing (amended 2026-11-15; W5b-1). | W5b | §2 (a) verbs, the "Never used" list, row 16, §3.4 routes, §3.13 census, §7.2 doctor | Agreed |
| G5 changes since | No new verb. The PWA reads the base and head through two existing `docs-show` pins and diffs the lines itself, keyed to `data-line`. The base may be any 40 or 64 hex commit, because a committed pin reads any commit, still inside the sections (base §0 `evidence`). "Since last visit" sends the stored served commit, and the oldest day window sends a commit's parent; neither need be in the doc's history. A draft answers "unavailable". `diff` stays on the never-used list. The alternative is a `docs-diff` verb. | W8 | §4 gains a pure diff module | Agreed |
| G6 version view | Page URLs gain `at=<sha>` (40 or 64 hex), a change to "page URLs never carry a commit". The page opens a committed pin at that commit, and the truth line names it and links back to the latest. "Only this day" keeps its base in `history.state` for the visit, not in the URL. Inside the frame, the `version` op asks for a version (§4.4). The key is a leaf's only, written after `ref`, which stays in the URL as the page key it is; Back to the latest is that URL less `at`. W5b writes nothing into `history.state`, and W8b's `version` op puts `only` there. The page needs the doc in the served listing as a committed file. Its in-document doc links, its images and its own crumb keep the version; a link to a repository file outside the docs sections, and View on GitHub, open the branch on GitHub with the may-differ caution; its other crumbs, Back and the listings go to the latest. A banner names the version too, and Share links it only when origin is known to hold it (amended 2026-11-16; W5b-2). | W5b (the key and the page), W8 (the menu) | §0 `http` row, §3.1, §4.3, M3.2 | Ruled |
| G7 reader state | Reader width and other reading prefs, marks and last visit live in ccrc's own localStorage, per device, under the reader prefix `ccrc:reader:v1:`, which no console key uses. They are written through the allow-listed `store.set` and seeded back on mount. Reader prefs are kept apart from console prefs. A hosted mount follows ccrc's applied appearance: it ignores any previously stored reader theme and writes its prefs without a theme. A mode-only mount receives ccrc's theme through `prefs` and can retain a reader theme in its prefs (amended 2026-11-24; D-8760). No server storage in v1. | W8 | The library's `./host` store under ccrc's prefix, over the storage port that `docs/reader/bridge.ts` hands it; there is no `docs/reader/store.ts` (amended 2026-10-31; W8a `./host`) | Agreed |
| G3 folders outside ccd's projects root | Kept as their own reader feature (R-e reopened) (amended 2026-11-11; retirement parity, D-8287). They stay where they are and need not become git repos; moving one is never a gate step. Today two small non-git directories (28 files) are affected, and one stale entry has nothing to serve. A follow-on design says how the reader lists and reads a folder with no commit (what the truth line, history and drafts mean there) without relaxing the current caps or exposing a live working tree outside the session gate. Before that design, the 2026-10-12 text moved them under ccd's projects root as git repos, as your Step 1. | Follow-on | Base §0 scope (one projects root) | Reopened |
| G9 HTML specs and mockups | They use W6's mockup frame unchanged. An HTML spec that loads a CDN script needs two taps: Run scripts, then Load external. Those two taps hold only once W6's script-text census lands (base §5.6.3): until then, a spec whose inline script imports from a CDN never offers Load external (amended 2026-10-13, Share/Export). The sandbox is deliberately stricter than the standalone server's. | W6 | None | Agreed |
| G11 private draft-review store (#1420) | New (amended 2026-11-11; retirement parity, D-8287). Sharing a draft for review keeps a private store with a lifecycle. Your 2026-10-25 choice on #1420 is fixed: the link shows a frozen snapshot taken at share time, the page says when a newer draft is available, and you re-share after later edits; the link never reads the live draft. Capability link or signed-in access, reviewer comments (never a merge approval), revocation, retention and the referenced assets a snapshot hides are the follow-on design's threat model, not chosen here. The committed Share and Export (base §4.16, §4.17) do not supply this store, and general hosted publishing stays a separate decision (completion spec §7). | Follow-on | Base §0 `share-drafts` (Share sends only the committed permalink) | Kept |

**Parity, capability by capability.** "Yes" means the base spec already covers it. "Agreed" means a gap that this spec closes. "Kept" means a capability retirement must keep that is not delivered yet: it is needed before the old server goes off, through a follow-on design and plan. "Open" means a row still to reconcile with the no-feature-loss ruling: delivered, or waived by you as a console item, never waived by its older label. No row is Dropped: on 2026-10-25 you ruled that retirement drops no feature (#1418), and this table is not limited to that ruling's five named examples (amended 2026-11-11; retirement parity, D-8287).

| Capability of the standalone docs server | Verdict | Where |
|---|---|---|
| Index, project and directory pages | Yes, base §4.4; the parts below Kept, needed before the old server goes off | The index's "newest five" cards, the project page's list of each section's docs, and readable titles with a date label in listings, are Kept: no longer Later (G10); the X2 parity design §5.1 and §5.2 adds them (amended 2026-11-18; X2 parity design) |
| Recursive listings | Yes, base §2 (a) | Listings already recurse (`ccd/ccd:35878`); the path grammar allows 16 components (G2) |
| Draft badges and banner | Yes, base §4.5 | More precise than today |
| `?ref=<branch>` | Yes for a branch, base §3.1; the old spellings Kept, needed before the old server goes off | Stricter today: `?ref=origin/<b>` reads as a local branch named `origin/<b>`, and a tag or a short commit is refused, so old links are rewritten to the bare `?ref=<b>` (§9 Step 4). Designed: `?ref=origin/<b>` will read the remote-tracking branch unless a local branch of that name exists, and a tag (bare or `refs/tags/`) and a unique short commit will open at their commit, branches first (X2 parity design §5.3) (amended 2026-11-18; X2 parity design). |
| Fetch on miss | Yes, base §2 (a) and §4.3 | `docs-fetch`, auto-refresh and the chip |
| GitHub link | Yes, base §3.11 | |
| Honest errors | Yes, base §4.7 | |
| Render-failure fallback | Yes, base §4.10 | The plain pipeline |
| Six sections | Agreed, G1 | W5b |
| Per-doc history | Agreed, G4 | W5b |
| Changes since | Agreed, G5 | W8 |
| Version view, "only this day", "Back to the latest" | Agreed, G6 | W5b and W8 |
| Read marks, last visit, reader settings | Agreed, G7 | W8 |
| Rich layout (G8) | Agreed, the library plus W8 | |
| Figures: Play, Animate edges, Full screen, Copy Mermaid | Agreed, W8 | |
| Keys (`/`, `?`, j/k and the rest) | Agreed, W8 | The parent focuses the frame on mount, unless an element outside it already holds focus (§4.1); the reader's own commands still focus the frame (amended 2026-11-18; D2, D-8729) |
| Front matter strip | Agreed, §3.4 | |
| Footnotes | Agreed, L2 adds styles | They have no styles today |
| Fonts | Yes, same as today | Latin subsets only; other scripts fall back to system fonts |
| HTML specs and mockups | Yes, base §5.6, with a stricter sandbox (G9) | |
| The `classic` old layout and the design-prototype variants | Kept, needed before the old server goes off | Today only the default layout ships (§3.3). A follow-on design says how the reader offers every kept variant. Was Dropped before (amended 2026-11-11; retirement parity, D-8287). Designed: the library ships `classic`, `editorial`, `review` and `guided` beside the default, chosen per device in Page details or per visit by `?variant=`; §3.3 is superseded by D-8762 once implemented (X2 parity design §4.2) (amended 2026-11-18; X2 parity design). |
| Files over 2 MiB | Kept, needed before the old server goes off | Today download only. A bounded larger read, such as the reserved `docs-show-range` verb, becomes required, not Later; the current caps are not relaxed in its place. Was Dropped before (amended 2026-11-11; retirement parity, D-8287). Designed: `docs-show-range` in 512 KiB frames from one snapshot (D-8764) up to 64 MiB, Markdown in parts of at most 2 MiB, images to 64 megapixels, no cap raised (X2 parity design §4.3) (amended 2026-11-18; X2 parity design). |
| PDFs | Kept, needed before the old server goes off | Today download only (`other` class). The follow-on design covers viewing inline as well as download, inside the current frame walls. Was Dropped before (amended 2026-11-11; retirement parity, D-8287). Designed: a separate PDF frame (`srcdoc`, `allow-scripts`, no channel) with a self-hosted viewer, inline up to 4 MiB, download up to 64 MiB; the reader frame and the shell CSP are unchanged (X2 parity design §4.4) (amended 2026-11-18; X2 parity design). |
| Issue-tracker item links | Kept, needed before the old server goes off | Today off: ccrc has no per-project docs config. The follow-on design adds the configured tracker links. Was Dropped before (amended 2026-11-11; retirement parity, D-8287). Designed: rules (pattern and URL template) in Settings, matched in the parse worker against a doc's item references, links opened through the external-link sheet, no tracker in code (X2 parity design §4.5) (amended 2026-11-18; X2 parity design). |
| Folders outside ccd's projects root | Kept, needed before the old server goes off | Their own reader feature, G3 (R-e reopened). Was "moved under it as git repos" before (amended 2026-11-11; retirement parity, D-8287). Designed: added in Settings, read only in their six section directories, containment checked on the fleet box, "Not in a repository" with modified times, no history, never read without a signed-in session (X2 parity design §4.1) (amended 2026-11-18; X2 parity design). |
| Draft review by link | Kept, needed before the old server goes off | The private draft-review store with its lifecycle, G11 (#1420) (amended 2026-11-11; retirement parity, D-8287). |
| The figure overlay's Back-to-close | Kept, needed before the old server goes off | The frame keeps no history entries of its own (`hash` uses `replaceState`). Esc and the close button still close it. Was Open, then Dropped before (amended 2026-11-11; retirement parity, D-8287). Designed: the frame reports the overlay as a place on its port and the console keeps the history entry, so Back closes it, within the walls; §4.4 is superseded by D-8763 once implemented (X2 parity design §4.7) (amended 2026-11-18; X2 parity design). Built: §4.4's `place`, `close-overlay` and `goto` rows (amended 2026-11-26; X2 P5, D-8763). |
| Print | Kept, needed before the old server goes off | Printing inside the frame would need `allow-modals`, which stays forbidden. Was Open, then Later before (amended 2026-11-11; retirement parity, D-8287). Designed: Print runs in ccrc's own window from a print view of the library's render output under a print allow-list; stage 1 prints figures as their source, stage 2 adds drawn figures as checked PNG pictures through one library op, and the library's print mode adds the blocks it builds in the frame; an image or text leaf prints from the same print view, and a PDF or an HTML page from its downloaded file, a recorded difference (X2 parity design §4.6, PR1 to PR15 and PL1 to PL5) (amended 2026-11-18; X2 parity design). |
| Reader state kept on the old server's origin | Open | Per-device state starts fresh today (G7). Reconcile with the no-feature-loss ruling before the gate; no migration is authorised here. Was Dropped before (amended 2026-11-11; retirement parity, D-8287). Every kind of state exists natively; only the old data stays behind. Waiting on your ruling (conflict C1): the recommendation is a fresh start, the alternative an opt-in import, priced (X2 parity design §4.9) (amended 2026-11-18; X2 parity design). |
| Back returns from an in-page jump | Kept, needed before the old server goes off | Today a jump replaces the history entry. Designed with Back-to-close: a jump is a place the console keeps (X2 parity design §4.7) (amended 2026-11-18; X2 parity design). Built: a `hash` with `push` pushes the jump's entry, whose fragment is its id, and Back sends `goto` with its `from` (§4.4's `hash` and `goto` rows) (amended 2026-11-26; X2 P5, D-8763, D-9117). |
| Rules index and rule paragraphs | Kept, needed before the old server goes off | Today the library's `rules` flag is off; ccrc passes it (X2 parity design §5.6) (amended 2026-11-18; X2 parity design). |
| The In short "Headlines / Full" switch | Kept, needed before the old server goes off | Removed from the library; a library option restores it (X2 parity design §5.6, §6) (amended 2026-11-18; X2 parity design). |
| A comparison kept across reload | Kept, needed before the old server goes off | Designed: the comparison base is kept per doc for the tab, so it survives reload, Back and a link back to the doc (X2 parity design §5.6) (amended 2026-11-18; X2 parity design). |
| Attention marks for `operator` and ID qualifiers | Kept, needed before the old server goes off | ccrc passes the vocabulary the standalone server uses (X2 parity design §5.6) (amended 2026-11-18; X2 parity design). |
| Diagrams drawn on open | Agreed, by your ruling behind lab E17 | On request until E17's `mermaid` reading holds (§5.2); F evidences it (X2 parity design §5.7) (amended 2026-11-18; X2 parity design). |
| A per-project default branch | Kept, needed before the old server goes off | A Settings row per project (X2 parity design §5.4) (amended 2026-11-18; X2 parity design). |
| `.ico` images | Kept, needed before the old server goes off | `ico` joins the raster types with a strict header check (X2 parity design §5.5) (amended 2026-11-18; X2 parity design). |
| HTML pages that load sibling modules, import maps, data and models | Kept within the walls; Open beyond them | An in-walls loader runs what fits the 5 MiB budget. Dialogs, popups, page downloads, WebAssembly, assets above 5 MiB and pages above 2 MiB need a widening: waiting on your ruling (conflict C3) (X2 parity design §4.8) (amended 2026-11-18; X2 parity design). |

## 7. Amendments to the 2026-10-01 spec

One table holds every rule this spec changes. New mutation rows are numbered M8.x (the reader frame and packaging), M8.Bx (real-browser rows) and M9.x (parity), so they never collide with the base spec's rows or with its R1-R3 and R19 field measurements (amended 2026-10-15; W5h). The reader lab's rows are numbered M10.x (§7.4) (amended 2026-11-03; reader lab).

| # | Base rule | Change | Why | Rows | Status |
|---|---|---|---|---|---|
| A1 | §5.6.1 "No message channel in either direction" | It stays for `MockupFrame`. The library mount that `docs/reader/bridge.ts` calls is the only holder of a port; no ccrc file holds one (amended 2026-10-31; W8a `./host`). Except the memory port of a scripted walls frame (interactive pages design §7.2, D-9369): one transferred port, still no window listener (amended 2026-12-07; wave M2b). | Parity needs write-back | M8.6 | Agreed |
| A2a | M5.16 source scans (W6) | `postMessage(` and `.onmessage` are allowed in `lib/markdownWorker.ts` and `lib/markdownRunner.ts` only (W4 plan, refinement (w)). The base spec's M5.16 owns this carve-out: the Share/Export amendment, which rewrites M5.16, wrote it there, so M5.16 changes once. This row and M9.14 cross-refer to it (amended 2026-10-13, Share/Export). W5h's amendment of M5.16 admits a third file, the highlight worker `lib/markdownHighlightWorker.ts`, with its own planted control (amended 2026-10-15; W5h). | W4's worker files would make M5.16 red the day W6 lands | M9.14 | Agreed |
| A2b | M5.16 source scans (W8) | `<iframe` and `srcDoc` only in `MockupFrame.tsx` and `docs/export/buildExport.tsx`, the mockup export's wrapper, and, outside `pwa/src/docs`, in `pwa/src/readerLab/frames.ts` only, where every frame's sandbox is exactly `allow-scripts` (amended 2026-11-03; reader lab), and also in `pwa/src/review/main.ts`, which may set its frame's `sandbox` to the empty string (amended 2026-11-25; draft review, X3, D-8767); `ReaderFrame.tsx` holds neither, because the library mount builds the reader frame (amended 2026-10-31; W8a `./host`). `default-src 'none'` only in `mockup/policy.ts` and `docs/export/policy.ts` (the review page's generated measurement fixture lives outside `pwa/src`, in `pwa/generated/`, so neither allowance names it; amended 2026-11-25; draft review, X3, D-8767); the reader's policy is the library's `frameCsp()` (A5) (amended 2026-10-31; W8a `./host`). Both keep the base M5.16's export allowances (amended 2026-10-13, Share/Export). In `pwa/src/docs`, no `postMessage(`, `MessageChannel` or `.onmessage` at all: the reader's port is the library mount's (amended 2026-10-31; W8a `./host`). Across all of `pwa/src`: no `addEventListener('message'`, no `window.onmessage`, and no `self.onmessage` outside `lib/markdownWorker.ts` and W5h's `lib/markdownHighlightWorker.ts` (amended 2026-10-15; W5h). Library import specifiers are limited to §4.7's list, each in its one home there (amended 2026-10-31; W8a `./host`). Except the memory port of a scripted walls frame (interactive pages design §7.2, D-9370): one transferred port, still no window listener (amended 2026-12-07; wave M2b). | The reader's port, and no second channel anywhere in the console | M8.10, M10.9 | Agreed |
| A3 | §5.6.1 shell meta, M5.19 | The meta is unchanged: exactly `frame-src 'none'`. New rule: never add `script-src`, `default-src`, `style-src` or `font-src` to it without re-measuring. | The frame inherits and intersects the shell's policy | M8.13, M8.B6 | Agreed |
| A4 | §5.6.5 scripts off, M5.13, M5.14 | These do not apply to the reader. The reader's tokens are exactly `['allow-scripts']`. | The library is first-party code | M8.1 | Agreed |
| A5 | §5.6.4 `MOCKUP_CSP` | A separate reader policy with hashes only: the library's `frameCsp()`, which ccrc never spells (amended 2026-10-31; W8a `./host`). | A mockup widening must never reach the reader | M8.2 | Agreed |
| A6 | §4.10 "the worker is the only time bound" | It stays true for parsing. On the reader path, the library's `render()` runs in W4's `docsRunner` as a new job kind, under `DOCS_PARSE_BUDGET_MS`, with terminate and respawn. The `ready` watchdog bounds only `enhance()` and Mermaid, and only when the frame yields; E17 measures whether it can fire on WebKit. W4's worker purity scan gains the one specifier `@synapsium-labs/docserver/render`. Chat is unchanged. That holds because, from W5h, chat's code colouring is already off the main thread: W5h's highlight worker colours code for chat, the plain fallback, text leaves and Export on the plain tree. It is a separate runner in a separate chunk, so a `render()` job and a highlight job never share a queue or a terminate, and W5h's highlight-worker purity row stays as W5h wrote it. On the reader path, `render()` keeps its own colouring under C24, inside `DOCS_PARSE_BUDGET_MS` (amended 2026-10-15; W5h). | The parent cannot terminate a hung frame the way it terminates a worker | M8.11, M8.17, M8.21 | Agreed |
| A7 | §4.11 images | Reader images go through §5.6.3's planner, pin rule and budgets, as `data:`. No per-image op. Until W6 lands the planner, W8a carries exactly the images the plain view already shows, through the plain view's own pin rule, at most `DOCS_MAX_IMAGES_PER_PAGE` and 5 MiB, as `data:`; the rest are the library's "not loaded" chip (amended 2026-10-31; operator ruling (3)). | One asset rule | M5.8-M5.12 apply | Agreed |
| A8 | §5.4, §3.8 | One sentence: the reader frame never fetches, and receives strings only | Keeps provenance whole | M8.4, M8.B2 | Agreed |
| A9 | §3.10 "No configuration change", §7.3 | Precache ccrc's own `woff2`; the library's fonts travel as `data:` inside its CSS. Mermaid's chunk goes in `globIgnores` as `**/mermaid.frame-*.js`, a glob that names no library (amended 2026-10-31; W8a). | A bundled Mermaid would quadruple the precache | M8.14 | Agreed |
| A10 | §5.0 labs | Add E14-E18 | They measure the UNMEASURED rows of §5.2 | M8.B1-B8 | Agreed |
| A11 | §0 Scope paragraph, `sections` and non-goals; §1 `shared/docs.ts` row ("the four slugs"); §2 `SECTIONS`; §4.1 and §4.3 (`SECTION_ORDER`, the section rows); §7.5 | Six sections, plus `docs-sections-v2` | G1 | M9.2, M9.3 | Agreed |
| A12 | §0 `approach` "four narrow verbs", §2 (a), the "Never used" list, row 16, §3.4, §3.13, §6.1, §7.2 | Add `docs-log`; `log` with fixed flags and no `-n`, the 100-entry stop living in the helper; a fifth route; the census and doctor token (the doctor's `docs` check WARNs when `ccd caps` lacks `docs-log-v1` or `docs-sections-v2`; amended 2026-11-15; W5b-1) | G4 | M9.4-M9.9, M9.12, M9.13 | Agreed |
| A13 | §4 | A pure client line diff over two committed pins | G5 | M9.10 | Agreed |
| A14 | §0 `http` row and §3.1 "page URLs never carry a commit", §4.3, M3.2 | Add the page key `at=<sha>`, a leaf's, beside `ref`; `view=committed` beside it and `at` on a directory are canonicalised away, and a bad value is `bad-at` (amended 2026-11-16; W5b-2). The other pin keys stay refused. | G6, R-d | M9.11 | Ruled |
| A15 | §4 | Reader state in ccrc's localStorage via `store.set`, under the reader prefix | G7 | M8.15 | Agreed |
| A16 | §4.10 step 3, docs profile only | `<br>`, `<br/>` and `<br />` with no attributes become a real `br` element, never parsed HTML. All other raw HTML stays text. Chat is unchanged. W5 also amends W4's profile-equality case (W4 plan, refinement (f)): the two profiles' outcomes are equal, except on inputs that hold `<br>`, which differ only by `br` elements in the docs profile. | W5 ruling | M9.1 | Agreed |
| A17 | §1 units, §4.1 files | Add `docs/ReaderFrame.tsx`, `docs/ReaderSheets.tsx`, `docs/reader/{bridge,policy,assets,images,readerText}.ts`, `lib/{readerRenderJob,readerLimits}.ts` (the `docsRunner` render job and its caps), the exact library pin in `pwa/package.json`, and §4.7's import rule: ccrc never imports `./enhance` or `./render` into the main thread, and imports `./host` only in `docs/reader/bridge.ts`, lazily. W8b adds `docs/reader/diff.ts`. There is no `seed.ts`, `store.ts` or L0 `parseBridgeMessage`: the library's `./host` owns them (amended 2026-10-31; W8a `./host`). The reader lab adds `docs/reader/labPolicy.ts`, the wall frame's policy, under `docs/reader/` because that is `./frame`'s one home (M8.10); and `profile?` on the mount's input, decided by `policy.ts#readerMountPlan` (amended 2026-11-03; reader lab) | Layer 3 | M8.10, M8.12, M10.10, M10.15 | Agreed |
| A18 | §7.4 | A retirement gate before the base steps (§9), which from 2026-11-11 requires every Kept and Open row of §6 resolved and a side-by-side check against the old server (amended 2026-11-11; retirement parity, D-8287) | R-b at parity, which drops no feature | none | Agreed |
| A19 | §7.7 | Waves W5b, W8a and W8b and their dependencies (§8) (amended 2026-10-31; W8 split) | Sequencing | none | Agreed |
| A20 | §0 `features` | The rich layout, history, changes since and the version view join what carries over from the old preview | R-b | none | Agreed |
| A21 | §7.10 M7.9 (W4's row; W4 plan, refinement (v)) | The PWA name rule gains one exception. The exact specifier `@synapsium-labs/docserver` and its subpaths may appear as an import specifier in `pwa/src`, in `pwa/package.json` and `pwa/package-lock.json`, and in the `globIgnores` entry of `pwa/vite.config.ts` (unused from W8a, whose entry names Mermaid's chunk and not the library, so the config stays fully red for the name; amended 2026-10-31; W8a). Every other occurrence, in any case, stays red. The directory needle is unchanged. It landed in W8, which edited M7.9's block in `docs-parity.test.ts` in place. Task 1's package rename (D-8976) leaves the new name without M7.9's needle; the old-name exception is retired, not renamed, and no import specifier is excepted from that name rule (amended 2026-11-24; D-8995). This is distinct from §4.7's four-file `./frame` import allow-list (amended 2026-11-24; D-8759). | R-f: the word now names the library | M8.18 | Agreed |
| A22 | §4.10 steps 2-5; §4.11's `detachUrls`, `DocLink` and `DocImage` contract and "no heading ids are generated"; §7.5 README "rendering" bullet | These apply to the plain fallback only. On the reader path, §3.4's rules (the inline and block HTML allowlists, heading ids, `data-line`) apply inside the opaque frame, whose walls are §5.1. The parent re-resolves every link through `navigate`. A `repo` answer maps to `githubBlobUrl`, as in §4.11. W7, which runs last, amends the README's "rendering" bullet (amended 2026-10-31; W8 split). Code colouring splits the same way (amended 2026-10-15; W5h). On the plain fallback, and in chat, text leaves and Export on the plain tree, it comes from W5h's highlight worker: whole-block colouring under a per-block deadline, a line-by-line retry only for a block that timed out or hit the HTML cap, a plain first frame, and the worker's HTML checked by a strict linear validator on the main thread before the one `dangerouslySetInnerHTML` in `lib/markdown.tsx`. On the reader path it comes from `render()` under C24, inside the frame. The same fence can therefore colour differently on the two paths. W8 rules on that (§8, W8 row). | The reader renders allowlisted markup inside the frame | M8.7, M8.B1 | Agreed |
| A23 | §7.1 "No wave needs `--server-first`" | W5b is rolled `--server-first`: the first rollout that carries W5b-1's commit is `--server-first`, whichever wave's tag it is. Every other rollout stays fleet first (amended 2026-11-15; W5b-1). | With W5b after W5 (ruled 2026-10-13, RD23), a W5-era server's tree check refuses every entry outside its four sections, so every tree of a project with such docs fails until the server moves. If you rule W5b before W5, the order stays, and the reason narrows to W3's server, whose `DOC_SECTIONS` would otherwise meet two unknown slugs (§8). | M9.3 | Agreed |
| A24 | This spec's §4.7; base §5.6.1 (frames) | New (amended 2026-11-03; reader lab). The reader lab page and its frames: `pwa/src/readerLab/` builds iframes with `srcdoc`, each `sandbox="allow-scripts"` only; the wall frame's policy is `frameCsp()` plus its battery script's nonce, the fixed SHA-256 hash of its `import-dynamic` script and one exact canary source, built in `docs/reader/labPolicy.ts` (amended 2026-11-05; reader lab, D-8022). | E17 and E18 must run on a phone, where no test runner can reach into a frame | M10.9-M10.16, M10.18 | Agreed |
| A25 | Base §3.4 and §3.13 | New (amended 2026-11-03; reader lab). The door: three session-gated routes and an exempt probe pair, a counter before the gate, gate reason 8; a permanent surface on every box, inert until a session opens a run, each run bound to its opener. | On a phone the console's own server is the only listener a lab frame can reach | M10.1-M10.8, M10.17 | Agreed |

### 7.1 Mutation rows: the reader frame and packaging (W8)

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M8.1 | Frame attributes | Tokens exactly `['allow-scripts']`. `srcdoc` set. No `src`, `name`, `allow` or `allowfullscreen`. `referrerpolicy=no-referrer`. The `csp` attribute equals the meta. The frame takes focus on mount when no element outside it holds focus, and an element outside it that holds focus keeps it; the reader's own commands still focus the frame (amended 2026-11-18; D2, D-8729). The commands clause is the library's behaviour in released 1.1.0, whose commands focus the frame themselves; no row here reds it. | Add `allow-same-origin`, `allow-popups` or `allow-top-navigation`; add `allow=`; set `src`; drop `sandbox`; focus the frame on every mount, or on none (amended 2026-11-18; D2, D-8729) |
| M8.2 | `READER_CSP` | Re-tokenised: only the listed directives; `script-src` holds `sha256-` sources only; no host, `'self'`, `connect-src` or `frame-src`; `base-uri` and `form-action` are `'none'`; `mockupCsp(origins)` never changes it | Add a CDN host, `'self'`, `connect-src` or `'unsafe-eval'`; derive it from `MOCKUP_CSP` |
| M8.3 | Srcdoc prefix | Starts with the CSP meta, then the click guard, the seed and the bridge bootstrap, in that order, each once, before any content. The seed is the element immediately before the bootstrap's script. | Append the meta; omit the guard; put the seed after the content; put any element between the seed and the bootstrap |
| M8.4 | No URL in the srcdoc | Outside the inlined script and seed bodies, no `src`, `href`, `srcset`, `@import` or `url()` holds an `http(s)` or `//` value. No `modulepreload` or `preconnect` link. Script bodies are covered by M8.B1. | Keep the library's CDN default in a `src`; emit preloads |
| M8.5 | Bridge parser | The parser is the library's, behind `./host`. Its fixtures are the library's `conformance/bridge-cases.json`, run by its own suite; ccrc pins `BRIDGE_LIMITS`, `ERROR_WHY`, `PREF_KEYS` and `BRIDGE_PROTOCOL` to these values and runs M8.B5 (amended 2026-10-31; W8a `./host`). Fixtures: unknown op, extra keys, `__proto__`, each oversize value, a disallowed key, a wrong version, data that is not a plain object, a message carrying a port, a `messageerror`, an op before `ready`, a `ready` with a wrong or missing nonce, an `error` reason outside the closed set, a burst over each rate limit, a second `changes` in flight, and 16 refusals closing the port. A `hash` with a heading slug (such as `3-the-shared-library`) or an `<!-- id:X -->` anchor id is accepted and never counts as a refusal; a `hash` outside the fragment grammar is refused. | Accept any op; skip a cap, the key allow-list, the nonce or the rate limit; check `hash` against the ID grammar alone |
| M8.6 | Handshake | One `contentWindow.postMessage` per mount, carrying only `hello`, on the first `load` only, target `'*'`, exactly one port, payload exactly `{t:'hello',v:1}`. Every other parent message goes on the port and is `prefs` or `changes.result`, any number of times, or, since the library 1.1 take-up, `mermaid` (once, after `ready`) or `command` (amended 2026-11-10; library 1.1 take-up), or `appearance` (amended 2026-11-24; D-8759). The nonce is in the seed and never in `hello`. A second `load` closes the port. A new document is a remount with a new channel and a new nonce. | Send `hello` on every load; send a token; send any other op through `contentWindow.postMessage`; send an op other than `prefs`, `changes.result`, `mermaid`, `command` or `appearance` on the port (amended 2026-11-24; D-8759); keep the port after a second load; re-send `hello` after an srcdoc update |
| M8.7 | `navigate` | `javascript:`, `data:`, `//h/x`, `/api/x`, backslash forms and `../` above the root are refused. A doc routes in-app, with its query dropped. An external link, or a `repo` answer through `githubBlobUrl`, opens only the external-link sheet. `window.open` runs only from the sheet's Open tap. The sheet names the host and highlights a foreign registrable name. | Pass `href` straight to the router or `window.open`; open an external link without the sheet; keep the query |
| M8.8 | Seed serialiser and placement | A value with `</script><script>` and U+2028 round-trips inert. The bootstrap reads the seed as the element immediately before its own script. A heading or anchor whose id matches the seed's or a library global changes nothing. | Raw `JSON.stringify`; read the seed by id |
| M8.9 | `changes` | Any 40 or 64 hex commit is accepted, including a stored served-commit base and a commit's parent. A non-hex sha is refused. The funnel request carries the marker. The frame never receives a URL. The reply is `changes.result`. | Restrict the base to the history list; forward a path; drop the marker |
| M8.10 | Source scans (A2b) | As A2b, with planted controls: a `postMessage(` planted in `MockupFrame.tsx` (from W6; until then in `docs/DocsLeaf.tsx`), an `addEventListener('message'` planted in `lib/`, and an import of `@synapsium-labs/pinax-lib/host` planted in `pwa/src` outside `docs/reader/bridge.ts` are each red (amended 2026-10-31; W8a `./host`; amended 2026-11-24; D-8976). The base allowances stay green: `<iframe` and `srcDoc` in `docs/export/buildExport.tsx`, and `default-src 'none'` in `docs/export/policy.ts` (amended 2026-10-13, Share/Export). The review page's allowances each carry their own planted control (`pwa/test/reader-lab-scans.test.ts` and `pwa/test/docs-scans.test.ts`: the same text in `pwa/src/review/other.ts` is red) (amended 2026-11-25; draft review, X3, D-8767). Except the memory port of a scripted walls frame (interactive pages design §7.2, D-9370): one transferred port, still no window listener (amended 2026-12-07; wave M2b) | Add any of them; drop an export allowance |
| M8.11 | Watchdog | A frame that never sends `ready`, or sends a wrong nonce, is unmounted, and the plain pipeline renders once. The fallback note is the fixed text, and `why` appears nowhere in the DOM. | Remove the timer; remount in a loop; show `why` |
| M8.12 | Library pin | An exact version with no `^`. The CSP hashes equal the embedded script bytes. `assets.json` sha256 matches. | Change one library byte without its hash |
| M8.13 | Shell meta (M5.19 extended) | Exactly one CSP meta, exactly `frame-src 'none'` | Add `script-src`, `default-src` or `'self'` |
| M8.14 | Precache split | The built `sw.js` lists no Mermaid file and still lists ccrc's own `woff2` fonts; the library's fonts travel as `data:` inside its CSS and are never emitted (amended 2026-10-31; W8a) | Drop the `globIgnores` entry |
| M8.15 | `store.set` | Keys land under the reader prefix. A value over 64 KiB is refused. A frame-supplied doc key for another doc lands under the current doc's key. A flood past the 1 MiB budget evicts only reader-prefix keys and leaves `ccrc.fleet-snapshot.v1` writable. The seed holds only reader-prefix keys. | Store the raw key; trust the frame's doc key; skip the cap or the budget |
| M8.16 | CI signatures and provenance | `ci.yml`'s `build-pwa` leg runs the provenance identity check before any install, then `npm ci`, then `npm audit signatures` (amended 2026-10-31; W8a: `npm ci` runs install scripts, so the identity check comes first). A tarball attested by another repo is red. | Delete either step; accept any repo |
| M8.17 | Gate before mount | A doc over the size gate, or one the pre-scan refuses, mounts no frame | Mount first, then gate |
| M8.18 | M7.9's library exception (A21) | Planted controls: an import of `@synapsium-labs/docserver/frame` in a `pwa/src` file stays green. The `globIgnores` control is dropped, because W8a's entry names Mermaid's chunk and not the library (amended 2026-10-31; W8a). The bare word in a `pwa/src` comment, in a string that is not an import specifier, under another scope (`@other/docserver`), as a longer name (`@synapsium-labs/docserverx`), and anywhere in `pwa/vite.config.ts`, are each red (amended 2026-10-31; W8a). The directory needle is unchanged. Historical controls above describe the former exception: since Task 1's rename, the new library specifiers contain no needle and are not hits; actual old-name `frame`, `host`, `render` and `assets` import controls are hits, alongside the old-name near misses. The exception is retired (amended 2026-11-24; D-8995); §4.7's separate `./frame` allow-list governs the new imports (amended 2026-11-24; D-8759). | Restore an exception for the old name; fail to detect its planted imports or near misses; conflate the name rule with the import allow-list |
| M8.19 | Copy hygiene | Text with ESC, a bidi control or a zero-width character is never passed straight to `writeText`. The sheet shows each one as a marker, with the warning. Clean text is written directly. | Call `writeText` on any text |
| M8.20 | Mermaid gate | A doc over the fence count or total cap gets no Mermaid inlined and shows its figures as source. A fence over the per-fence cap shows as source. | Inline Mermaid for every fence; skip a cap |
| M8.21 | Render in the worker | The library's `render()` is called only through `docsRunner`. A render over budget terminates the worker and mounts no frame. | Call `render()` on the main thread; skip the budget |
| M8.22 | `version` | `{sha}` opens the page at `at=<sha>`. `only` lands in `history.state` and never in the URL. The remount seeds that `only`, and the new frame's first `changes` asks for it. No `sha` drops `at=`. A non-hex value is refused. A frame `navigate` carries `at` only by inheriting the page's (G6: a version page's in-document doc links keep the version); of the frame's ops, only `version` changes it (amended 2026-11-16; W5b-2). | Put `only` in the URL; accept short hex; drop `only` from the seed |

### 7.2 Real-browser rows (the `browser (pwa)` leg)

| # | Property | Row | Control |
|---|---|---|---|
| M8.B1 | Frame CSP wall (E15) | The 27-channel battery, with the real library and Mermaid running: 0/27 to A and B. Mermaid renders and fonts load. The hostile Mermaid cases inject no style. | Without the meta, B is reached on at least 20/27. On a phone, the reader lab's control frame reaches at least 20 of the 26 channels a srcdoc frame can reach (`iframe` is stopped by the shell's `frame-src 'none'`), or the line reads not measured (amended 2026-11-03; reader lab). |
| M8.B2 | No cookie to ccrc | `fetch` to `/api/docs/...` with `credentials:'include'`, with and without the marker, plus XHR, `sendBeacon`, WebSocket and `Image`: no request carries the session cookie | With `allow-same-origin`, the cookie rides |
| M8.B3 | No ambient state | Storage, IndexedDB, cookie and `caches` throw or are empty. The library boots with zero uncaught errors. | Add an unguarded storage read |
| M8.B4 | No popup, no top navigation | `window.open` returns null, `top.location=` throws, and `target=_blank` is inert | Add `allow-popups` |
| M8.B5 | Bridge end to end | `store.set` persists in the parent. An oversize or unknown message is dropped. An op sent before `ready` has no effect. A frame that fired a second `load` has lost the port. A well-formed `navigate` or `store.set` sent with `parent.postMessage` has no effect. Except the memory port of a scripted walls frame (interactive pages design §7.2, D-9370): one transferred port, still no window listener (amended 2026-12-07; wave M2b). | Without the shell's `frame-src 'none'`, a navigated child receives the port and still achieves no effect |
| M8.B6 | Shell inheritance (E14) | A meta with `script-src 'self'` blocks the frame's inline scripts, and the fallback renders | Control only |
| M8.B7 | Phone budget (E17) | The reader lab's `mermaid` line, on each engine; its `busy-frame` line records the thread fact (amended 2026-11-03; reader lab) | Control only |
| M8.B8 | Phone walls (E18) | The reader lab's seven wall lines and its teardown signal read `holds` on each engine (amended 2026-11-03; reader lab) | Control only |

### 7.3 Mutation rows: parity (W5, W5b, W6, W8)

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M9.1 | Docs-profile `<br>` | `a<br>b`, `<br/>` and `<br />` give one `br` element in the docs profile. `<br class=x>` and `<br onclick=x>` stay text. Chat output equals M4.M1's snapshots. W4's profile-equality case passes in its amended form (A16). | Enable it in chat; accept attributes; add `rehype-raw` |
| M9.2 | Six sections, one definition | `DOC_SECTIONS` holds six. ccd's literal equals it (`docs-parity`). The `single-definition` scans are updated. | Add a section on one side only |
| M9.3 | Sections cap gate | `vision` or `promise` without `docs-sections-v2` gives `unsupported` with zero execs. A new server and PWA over a four-section fleet show four section rows. | Drop the gate |
| M9.4 | `docs-log` argv | Fixed index, 8 tokens, arity checked in the bash front, `REQUIRED_VERB_FLAG` entry. A bare-verb grant fails to compile. | Parse flags by name; drop the entry |
| M9.5 | `log` hygiene | `log` only with its fixed flags (`--no-show-signature`, `-c log.showSignature=false`, `-c log.follow=false`, `-c log.mailmap=false`, `--encoding=UTF-8`, `--no-merges`) and no `-n`. The PATH recorder sees no `fetch`. | Drop any flag; add `-n`; add `fetch` |
| M9.6 | Pathspec rule | The caller's path never appears in any argv. A path containing `*` matches only itself. | Pass the path as a pathspec |
| M9.7 | Log wire | Each entry carries sha, first parent, ISO date, author and subject. At most 100 entries and 200-character subjects, redacted. A walk ended by the deadline or the stdout cap answers `truncated: true`. Over the wire cap gives the over-size word. | Skip the redactor or a cap; drop the parent; answer a short list without `truncated` |
| M9.8 | Route census | Route count 4 to 5. `DOCS_DOORS` checked both ways. Zero box-token calls. M5.4's derived route list includes `history`. | Register it outside the plugin |
| M9.9 | Cap tri-state | `docs-log` is in `CAP_GATED_VERBS`. The token is in `KNOWN_CAPABILITY_TOKENS`. A list without it gives `unsupported` with 0 execs. | Drop the gate |
| M9.10 | Changes since | Two committed pins give ranges matching `data-line`. A draft gives "unavailable". No `diff` verb is called. | Diff against a draft; add a verb |
| M9.11 | `at=` key | Round-trips with 40 or 64 hex only. The other pin keys still give `commit-in-page`. A page at `at=` reads a committed pin at that commit. | Accept `commit=`; accept short hex |
| M9.12 | Log budget | Runner budget > helper deadline + 2 s + 5 s (`docs-budget.test.ts`) | Shrink the runner row |
| M9.13 | Deep history | A doc whose last change is older than the newest 100 commits in its section still lists its history | Put `-n 100` back in git's argv |
| M9.14 | Worker carve-out (A2a, W6) | = base M5.16's worker carve-out, which owns the clause and its planted controls (amended 2026-10-13, Share/Export): `postMessage(` and `.onmessage` pass in `lib/markdownWorker.ts` and `lib/markdownRunner.ts`, and a `postMessage(` planted in any other `lib/markdown*` file, or in `pwa/src/docs`, is red. From W5h, they also pass in `lib/markdownHighlightWorker.ts`, which base M5.16 admits with its own planted control (amended 2026-10-15; W5h). | = base M5.16 |

### 7.4 Mutation rows: the reader lab (RL)

Numbered M10 so they never collide with M8 or M9. They come from the reader lab design (2026-11-03), A24 and A25 (amended 2026-11-03; reader lab).

| # | Guard | Test | Mutation that goes red |
|---|---|---|---|
| M10.1 | One vocabulary | The probe names, channels and classes are defined once, in `shared/readerLab.ts`; the server and the PWA import them | A second channel list; a name added on one side |
| M10.2 | Server-minted nonce | 22 base64url characters from 16 random bytes; shape-checked before any lookup; no route takes a nonce from a body | Accept a client nonce; drop the shape check |
| M10.3 | Counter decides nothing | Added before the gate; with the gate armed a frame's upgrade is refused `403`, logged once by the gate, and still counted | Answer from the counter; add it after the gate |
| M10.4 | One answer | Every request that reaches the probe's handler gets the same `204` with no body and `no-store`, for live, unknown, malformed, closed, expired and saturated runs and unknown names, by GET and POST, a refused body and an armed POST from origin `null` included; a request that reaches no probe handler (a HEAD, a path of another shape, a malformed escape, an over-long name) gets the same answer with no run and with a live run, dark and armed (the answers are in the reader lab design §4.1); no preflight is approved (amended 2026-11-05; reader lab, RL-a's door answers) | Answer `200` for a live nonce; drop the error handler; add a CORS header; answer `OPTIONS`; answer a HEAD or an over-long name by whether its run exists |
| M10.5 | Inert without a run | With no run open, probes record nothing | Count by name without a run |
| M10.6 | Bounds | A life derived from the lab's caps (a test sums them), four runs with eviction, 1024 counts then saturated | Drop any of the three checks; set the life below the caps' sum |
| M10.7 | Classes only | The read holds the classes of section 4.3 and no header value; nothing is written to disk | Record the cookie's value; import `fs` |
| M10.8 | Census | The run routes not `EXEMPT`, the probe pair `EXEMPT` with reason 8, no box token in any lab file | `EXEMPT` the open route; add a token check |
| M10.9 | Lab frames | Built only in `readerLab/frames.ts`; sandbox exactly `allow-scripts`; `srcdoc`; `no-referrer`; no `allow-same-origin` anywhere in `pwa/src` | Add a token; build a frame elsewhere |
| M10.10 | Wall policy | `frameCsp()` plus exactly three sources: the battery script's nonce and the `import-dynamic` script's fixed SHA-256 hash in `script-src`, and the canary in `img-src`; nothing else. The battery skips that channel, and the canary waits for the import script's mark (amended 2026-11-05; reader lab, D-8022) | Add `connect-src`; widen the canary to a host; run the import channel under the nonce |
| M10.11 | Reach | Every URL in every lab frame is the console's origin plus the probe path | A frame script with another host |
| M10.12 | The page only measures | No storage, no clipboard, no `fetch` of its own, `api` read only through `api.readerLab` | Persist or upload the result |
| M10.13 | Three outcomes | "Not measured" never folds into "holds": the canary, the control floor, the library's ready mount, frame reports, a figure mount that reached `ready` with its Mermaid scan not dropped, and the tap each gate their line; a forged arrival cannot hide a real "broke", and saturation keeps a counted one (amended 2026-11-05; reader lab, D-8030, D-8008); the busy frame is a fact and the teardown signal "differs" rather than fails | Treat a missing report as a hold; drop `all` or a fallen-back mount from the Mermaid line; make the busy frame a verdict |
| M10.14 | Result format | Version 1's keys and words, the device facts, the reading and the door line; no host, nonce or user agent | Print the origin or the user agent |
| M10.15 | Lab profile | Only the lab passes `lab-draw`; it maps to draw on open, the lab watchdog and no storage port; no profile is the reader's | Pass `lab-draw` from the Docs reader; keep the store under the lab |
| M10.16 | One battery | The desktop battery and the lab's import one channel list and one channel source | A second copy of the channels |
| M10.17 | Bound to its opener | A run keeps a one-way digest of the opening session's cookie; any other session's read or close answers as an unknown nonce does | Drop the owner comparison; key the owner on nothing |
| M10.18 | Counts kept | Every verdict's arrivals are read by the hostile step; a final read that finds the run gone keeps the last view and says so | Throw on the final read's `unknown-run` |
| M10.B1 | The page in Chrome | With a fake door, every wall line and the teardown signal hold and the block parses as version 1. The preflight behind the cookie check's marker is harness-limited there (Playwright approves preflights while it intercepts), so the server's test refuses it instead | A frame with `allow-same-origin`, or a wall frame without its policy, reds it |

## 8. Waves and sequencing

Two programmes run side by side. The library comes first because W8 needs it. ccrc's waves before W8 do not wait for it. W5b follows W5, as you ruled on 2026-10-13 (RD23) (amended 2026-10-13, Share/Export). The order is W5 part 1, then W5h and Share in parallel, then Export after W5h-a, then W5b. W5h-b follows the phone measurement and comes before W7 (amended 2026-10-15; W5h). W8 runs as two runs (amended 2026-10-31; W8 split): W8a, the frame core, now, beside W5h-a and Share; W8b, the version menu and "changes since", after W5b. W7 runs last. The reader lab (RL) follows W8a in two runs, RL-a the door and RL-b the page, and does not wait for W5b or W8b; it runs E17 and E18 for the retirement gate (amended 2026-11-03; reader lab). The library 1.1 take-up follows the library's 1.1.0 release and the reader lab's phone run: it pins 1.1.0, draws Mermaid after `ready` where E17 held, and gives a phone's reader page one bar (amended 2026-11-10; library 1.1 take-up).

```mermaid
flowchart LR
  subgraph NDR["ccrc: native-docs-reader"]
    W1["W1 ccd reads<br/>merged"] --> W2["W2 grants<br/>merged"] --> W3["W3 routes<br/>merged"]
    W1 --> W4["W4 PWA foundation<br/>dispatched, as planned"]
    W3 --> W5["W5 part 1: Docs screen<br/>plain plus br"]
    W4 --> W5
    W5 --> W5h["W5h-a highlight worker<br/>off the main thread"]
    W5h --> W5hb["W5h-b measured values<br/>old bounds retired"]
    W5hb --> W7
    W5 --> W5s["W5 part 2: Share"]
    W5h --> W5e["W5 part 2: Export"]
    W5s --> W5e
    W3 --> W5b["W5b parity<br/>ccd, server, PWA"]
    W5e -->|"after W5, ruled<br/>(RD23)"| W5b
    W5e --> W6["W6 mockups<br/>plus worker carve-out"] --> W7["W7 docs and release"]
    W5 --> W8a["W8a reader frame core<br/>beside W5h-a and Share"]
    W5b --> W8b["W8b version menu<br/>and changes since"]
    W8a --> W8b
    W8b --> W7
    W8a --> RL["RL reader lab<br/>RL-a door, RL-b page"]
    RL -->|"E17"| TU["1.1 take-up<br/>one bar, draw by E17"]
  end
  subgraph LIBP["Library programme, its own repo"]
    LA["L1 rules and corpus"] --> LB["L2 embeddable layout,<br/>Mermaid, fonts"] --> LC["L3 frame builder,<br/>assets, host"] --> V1["v1 published<br/>with provenance"]
  end
  V1 --> W8a
  V1 --> V11["v1.1.0 published<br/>after-ready, one bar"] --> TU
  W7 --> RET["You retire the<br/>standalone docs server"]
  W8b --> RET
  RL -->|"E17 and E18"| RET
```
*Figure 3. Read left to right. W8 runs as two runs (amended 2026-10-31; W8 split). W8a, the frame core, needs W5 part 1 (the Docs screen and W4's parse worker) and library v1, and runs beside W5h-a and Share; it carries the plain view's images until W6's asset planner replaces them. W8b, the version menu and "changes since", needs W5b (history and the version key) and W8a. W7 runs last, after W6, W8b and W5h-b, so the README is written once. The edge from W5 to W5b is ruled: W5b follows W5 (RD23) (amended 2026-10-13, Share/Export). Retirement follows W8b and W7. RL, the reader lab, needs W8a only and feeds the retirement gate with E17 and E18 (amended 2026-11-03; reader lab). The 1.1 take-up needs the library's v1.1.0, and takes its draw from the reader lab's E17 reading: after `ready` where the `mermaid` line held, on tap otherwise (amended 2026-11-10; library 1.1 take-up). W5 runs as part 1, then W5h and Share in parallel, then Export, which waits for W5h-a only; W5h-b follows the phone measurement and holds back only W7 (until the W8 split it held back W8), not Export; W5b follows Export (amended 2026-10-15; W5h).*

| Wave | Ships | Depends on | Rows | Status |
|---|---|---|---|---|
| W4 | As planned: extraction, `RenderBoundary`, chat hardening, `docs-sw` | W1 | Its own. Later waves amend three of them: A16 (W5), A6 and A21 (W8). W5h amends M4.M1 and M4.P10 (settled output, under the injected test store) and re-proves M4.H1 through the store (amended 2026-10-15; W5h). | Kept |
| W5 | The Docs screen, plain, plus the docs-profile `<br>` (A16), plus Share and Export as already decided. It amends W4's profile-equality case. It runs as part 1 (the Docs screen), then Share, then Export, which waits for W5h-a (amended 2026-10-15; W5h). | W3, W4; Export also W5h-a (amended 2026-10-15; W5h) | Base rows plus M9.1 | Amended |
| W5h-a | Code colouring off the main thread, the worker path: a separate highlight worker (`docsHighlighter` and `chatHighlighter`, a second worker chunk); one block per job under its own deadline, where an overrun terminates the worker and leaves only that block plain; a content-keyed highlight store per page, text leaf or chat message, read by `CodeBlock`; a plain first frame on every code block, chat included; no main-thread fallback; `highlight.js` absent from the main bundle; the one `dangerouslySetInnerHTML` kept in `lib/markdown.tsx` behind a strict linear check of the worker's HTML; the base spec's measurement page; the new constants at provisional starting values. W5 part 1's bounds stay in force beside it. W8 inherits the worker unchanged. | W5 part 1 | Base rows, as W5h amends them | Ruled 2026-10-15; the split into W5h-a and W5h-b Agreed (coordinator) (amended 2026-10-15; W5h) |
| W5h-b | The measured values from the base spec's phone measurement (its §7.8), then, in a commit of its own, all of W5 part 1's main-thread highlight bounds retired: the word, line and whitespace bounds, the per-grammar block caps, and the scan and markdown page budgets. The xml strip and the 64 KiB block and 512 KiB page caps stay, as bounds on input crossing to the worker | W5h-a, and the phone measurement | Base rows, as W5h amends them | Ruled 2026-10-15; the split into W5h-a and W5h-b Agreed (coordinator) (amended 2026-10-15; W5h) |
| W5b | G1, G4 and G6, on ccd, the server and the PWA. PWA files (with W5b after W5): `shared/docs.ts` (`DOC_SECTIONS`, the `at` page key, `parseDocsPage`, `docsPageUrl`, `docsApi.history`), `docs/docsTree.ts` (`SECTION_ORDER`), the index and project section counts, `DocsScreen` and `useDocsVisit` opening the `at=` commit, and `api.docs.history`. `ccd/ccd` needs no restamp: it is stamped when it is installed (README). W5b runs as two runs: W5b-1, ccd, the agent, the server and the PWA's six sections; W5b-2, the PWA's version view and the history loader (amended 2026-11-15; W5b-1). The rollout is `--server-first` (A23), and the agent restarts for the grant. | W3 and W5 (RD23, ruled (amended 2026-10-13, Share/Export)) | M9.2-M9.9, M9.11-M9.13 | Agreed; placement Ruled |
| W6 | Mockups, plus the M5.16 worker carve-out (A2a) | W5 | Base rows plus M9.14 | Amended |
| W7 | Docs and release, plus the README's "rendering" bullet for the reader (A22), moved here from W8; it runs last (amended 2026-10-31; W8 split) | W6, W8b, W5h-b | Base rows | Amended |
| W8a | The reader frame core (amended 2026-10-31; W8 split): the exact library pin and A21's change to M7.9, the CI signature and provenance checks (M8.16), the shell's `frame-src 'none'` meta, owned here (M8.13), the `docsRunner` render job and its purity-scan specifier (A6), the reader mounted through the library's `./host` with one ccrc adapter (§4.7), the bridge without `changes` and `version` (6 frame-to-parent ops and 2 parent-to-frame ops), the plain view's images as `data:` until W6 (A7), Mermaid inlined only for docs whose fences pass the gate and drawn on tap (§4.6), the watchdog and the plain fallback, G7, the precache split, and labs E14-E16. Its reader copy op goes through `copyText` in `docs/share.ts`, the one clipboard writer under `pwa/src/docs` (base M4.SH7), so M8.19's check wraps that writer (amended 2026-10-13, Share/Export). Export stays on the plain render, as it is. It runs beside W5h-a: chat, the plain fallback, text leaves and Export on the plain tree keep colouring code there, and `render()` runs on `docsRunner` beside it, keeping C24. You ruled the three divergences W5h leaves (2026-10-31, ruling (5)): (1) the reader and the fallback may colour one fence differently, accepted for now; (2) does not arise, because ccrc's lock holds `highlight.js` 11.12.0, the library's exact version, so one copy ships; (3) the grammar sets differ (ccrc's has php; the library's has ini/toml, java, shell and plaintext), accepted. Of requests (a)-(c), v1 ships (a) `./highlight` and (b) `render()`'s `highlight` option; W8a imports neither. Done means W8a is live in ccrc (ruling (6)); E17 and E18 are run by the reader lab (RL) after W8a is live (amended 2026-11-03; reader lab) | W5 part 1 (W4's parse worker), library v1 | M8.1-M8.8, M8.10-M8.21 (M8.5 without its `changes` fixture), M8.B1-B6; M8.B7 and M8.B8 are the reader lab's lines (amended 2026-11-03; reader lab) | Ruled 2026-10-31 |
| W8b | G5 ("changes since": `docs/reader/diff.ts`, the `changes` and `changes.result` ops), G6's version menu (the `version` op, `at=<sha>`, `only` in `history.state`), and the seed's history and `only` base, on W8a's mount (amended 2026-10-31; W8 split) | W5b, W8a | M8.5's `changes` fixture, M8.9, M8.22, M9.10 | Ruled 2026-10-31 |
| RL | RL reader lab: RL-a door, RL-b page (amended 2026-11-03; reader lab). RL-a, the measurement door on the server (A25); RL-b, the page, Settings › Reader lab, with its frames (A24). | W8a | M10.1-M10.18, M10.B1 | Its own wave Ruled 2026-11-03; two runs Ruled 2026-11-04 (reader lab design RL2) |
| 1.1 take-up | The library's 1.1.0 in ccrc (amended 2026-11-10; library 1.1 take-up): the exact pin at 1.1.0 with M8.12 and M8.16 carried; Mermaid drawn after `ready` where E17's `mermaid` line held, on tap otherwise; on a phone, a reader page's one bar (the frame's bar off and its top space trimmed, its quick jump, contents and a plan's Outline on ccrc's buttons, its progress drawn by ccrc, the document's title, the details behind it) | W8a, RL (E17), library 1.1.0 | M8.6 as amended, and the take-up plan's rows | Ruled 2026-11-03 (draw on open; the phone header's option 2 with the library release) |
| L1 | Scaffold, the corpus generated from today's Python renderer (golden, hostile, hostile Mermaid and clobbering cases), the markdown-it rules | none | Library CI | Agreed |
| L2 | The layout made embeddable: options, namespaced keys, scrubbed defaults, footnote styles; a self-hosted single-file Mermaid with elkjs checked, `secure` extended and `maxTextSize`/`maxEdges` pinned; fonts with the OFL | L1 | Library CI | Agreed |
| L3 | `frameDocument`, the frame bootstrap and click guard as hashed assets, and `host` for other viewers; v1 published with provenance and a build attestation | L2 | Library CI | Agreed |

**If W5b had come before W5 (not taken: RD23 placed W5b after W5 on 2026-10-13; kept as the record of the option).** W5b would then have depended on W3 only, with no Docs screen yet.
- **Files.** W5b ships its ccd, server and `shared/docs.ts` parts only. `docs/docsTree.ts`, the section counts, `DocsScreen`, `useDocsVisit` and `api.docs.history` are W5's new files (base §4.1), so W5 builds them with six sections and the `at=` key from the start.
- **Rows.** M9.3's PWA half (four section rows over a four-section fleet) and M9.11's page half (a page at `at=` reads that commit) move into W5's rows.
- **A23.** The rollout stays `--server-first`. Its reason narrows to W3's server, whose `DOC_SECTIONS` would otherwise meet two slugs it does not hold.

What stays unchanged:
- W4 ships as planned, with the plan, scope and rows it was dispatched with. W5 and W8 later amend three of those rows: W4's profile-equality case (A16, W5), its worker purity scan (A6, W8) and M7.9's block (A21, W8). W5h amends M4.M1 and M4.P10 (settled output, under the injected test store) and re-proves M4.H1 through the store (amended 2026-10-15; W5h). A2a removes the scan conflict that W6 would have met.
- W5's R1/R2 merge gate.
- Release order: fleet first, except W5b, which rolls `--server-first` (A23).

**Requests to the library programme (amended 2026-10-15; W5h).** W5h files three asks with the library programme. None blocks W5h or W8, and v1 may carry them.

| # | Request | Why ccrc needs it |
|---|---|---|
| (a) | A public `./highlight` subpath that carries C24 | The library exports no highlighter today. With one, ccrc's highlight worker can swap its engine for the library's as a one-file change behind the same block wire, if W8 rules that both paths should colour alike. M8.10's import list then gains the subpath. |
| (b) | A `highlight?: boolean` option on `render()` | Today a reader page whose colouring runs past the budget gets the whole-page timeout outcome. With `highlight: false`, the reader path can fall back to formatted but uncoloured. |
| (c) | The stock xml grammar's embedded `<script>` and `<style>` cost under C24, with a hostile corpus case | Measured on highlight.js 11.11.1, on a loaded 16-core server: about 6.7 s and 3.0 s per 256 KiB. The first is over the 6 s parse budget for a 256 KiB document, so one such fence would time out a whole reader page. The library's hostile corpus has no xml `<script>` case. ccrc strips xml's subLanguages for this reason, and keeps the strip. |

Other viewers take pinned library versions on their own schedule.

## 9. Retiring the standalone docs server for you

ccrc performs none of these steps (base §7.4). This section adds a gate in front of the base steps, so that retiring loses nothing you use.

```mermaid
flowchart TB
  M["Step 1: compare side by side<br/>with the old server"] --> G{"Gate met?"}
  G -->|"no"| K["Keep both running<br/>on separate paths"]
  G -->|"yes"| S2["Step 2: remove the /docs<br/>proxy mapping first"]
  S2 --> S3["Step 3: verify through<br/>the in-app Docs door"]
  S3 --> S4["Step 4: move your preview<br/>links to CCRC_ORIGIN"]
  S4 --> S5["Step 5: stop the forwarder"]
  S5 --> S6["Step 6: stop the docs server"]
  S6 --> S7["Step 7: check the old port is closed"]
```
*Figure 4. Retirement. Start with the side-by-side check against the old server, which is part of the gate; a missing row sends you back to keeping both. After the gate, removing the mapping comes first, so one URL is never answered by two apps (amended 2026-11-11; retirement parity, D-8287).*

**The gate.** All of these hold on both boxes, on a release:

| Condition | Delivered by |
|---|---|
| Every section you read is served, `vision` and `promise` included | W5b (G1) |
| Every Kept row of §6 is delivered: the variants, files over 2 MiB, PDFs, issue-tracker links, folders outside ccd's projects root (G3) and the private draft-review store (G11) (amended 2026-11-11; retirement parity, D-8287) | Follow-on designs and plans (#1418, #1420) |
| Every Open row of §6 is resolved: Back-to-close, print and old-origin state, each delivered or waived by you (amended 2026-11-11; retirement parity, D-8287) | The follow-on parity inventory |
| A side-by-side check against the old server finds nothing missing: every row of §6's parity table, on the same docs, on both servers, on the installed release (amended 2026-11-11; retirement parity, D-8287) | Your Step 1, with the completion spec's installed comparison (its §8) |
| `<br>` renders | W5 |
| Mermaid renders | W8 |
| History and changes since | W5b (G4) and W8 (G5) |
| The version view, with "only this day" and "Back to the latest" | W5b and W8 (G6) |
| Reader state with the rich layout: theme, width, marks, last visit | W8 (G7) |
| The walls hold on your phone's engine, and the console stays live there | The reader lab (RL), run by you on an armed box: E18 (the seven walls and the teardown signal) and E17 (the Mermaid line; the busy frame is a fact, not a condition) (amended 2026-11-03; reader lab) |
| Doctor `docs` PASS on the fleet box, and `docs-sw` PASS on the server box | W1, W4 |

**Your steps** (operator-only; base §7.4):

| Step | Act | Notes |
|---|---|---|
| 0 | Drop `/docs` from `CCRC_SW_DENYLIST` in your deploy env before the W4 deploy | The W4 build refuses that entry (base §7.3) |
| 1 | Compare side by side: open every row of §6's parity table on the old server and on ccrc's reader, on the same docs | Part of the gate. A missing or worse row blocks every step after it, and both keep running. Moving a folder under ccd's projects root is no longer a step (R-e reopened); a folder outside it is read through G3 (amended 2026-11-11; retirement parity, D-8287). |
| 2 | Remove the `/docs` proxy mapping on every origin that also serves the PWA | First after the gate, before any check |
| 3 | Verify by content through the Docs door, never by status code | The shell answers 200 for any path |
| 4 | Move the preview links in your global instructions to `https://<your-origin>/docs/<project>/<section>/<path>` | Use the bare `?ref=<branch>`, not `origin/<branch>`. `<project>` is the directory name. Durable links stay GitHub blob URLs. |
| 5 | Stop the forwarder unit | On the proxy's box |
| 6 | Stop the docs-server unit | Keep its directory, which is yours |
| 7 | Check the old port is closed | `ss -ltn` |

> [!NOTE]
> Until the gate is met, both run. The standalone server stays on its tailnet path and ccrc's reader on `CCRC_ORIGIN`. An armed ccrc cannot sign in on a tailnet origin: the cookie is host-only and the passkey is bound to `CCRC_RP_ID` (`server/src/auth/cookie.ts:110`, `server/src/auth/webauthn.ts:216`). Whether read marks and settings from the old server carry over is an Open row of §6; until it is resolved, they start fresh (amended 2026-11-11; retirement parity, D-8287).

## 10. Decisions

Rows marked Ruled restate the operator's rulings: R-a to R-g, and the ruling of 2026-10-13 for RD23 (amended 2026-10-13), and the rulings of 2026-10-15 for RD33 (amended 2026-10-15; W5h). Rows marked Agreed are the coordinator's and need your approval. Rows marked Waiting need your ruling. Rows marked Reopened were ruled and then reopened by a later ruling of yours (amended 2026-11-11; retirement parity, D-8287).

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| RD1 | One shared rendering library | One per product; a shared library | One public, permissive, pinned library (R-a) | Ruled |
| RD2 | What stays per product | Share transport or hosting; keep them apart | Each keeps transport, auth, content source and hosting (R-a) | Ruled |
| RD3 | Your docs server | Keep the standalone server; ccrc's reader | ccrc's reader at `CCRC_ORIGIN` behind the passkey, at parity (R-b). Parity drops no feature (#1418): the standalone server stays in use until §9's gate, side-by-side check included, is met (amended 2026-11-11; retirement parity, D-8287). | Ruled |
| RD4 | W4 and W5 | Fold the library into W4 or W5 | W4 unchanged, W5 plain plus `<br>` (R-a) | Ruled |
| RD5 | Layering | Library with I/O; pure library | Three layers, with the library pure (§2) | Agreed |
| RD6 | Library API | Today's script as is; adapters | `render`, `frameDocument`, `enhance`, `host`, `assets`, `conformance`; versioned bridge | Agreed |
| RD7 | Rules | Python port; markdown-it in TypeScript | CommonMark plus GFM on markdown-it, with today's allowlist | Agreed |
| RD8 | Highlighter | Pygments CSS; highlight.js | highlight.js, already a PWA dependency. Code tokens are compared as text. | Agreed |
| RD9 | Distribution | Git dependency; vendoring; npm | npm with provenance, exact pin, `npm audit signatures`, a provenance identity check, Mermaid kept out of the precache | Agreed |
| RD10 | Licence and name | MIT; Apache-2.0 | MIT (R-c). The library and its repo are `docserver`, the package `@synapsium-labs/docserver` (R-f). | Ruled |
| RD11 | Third-party licences | Ship as is; fix | Fonts with the OFL text, Mermaid notices, elkjs excluded if present | Agreed |
| RD12 | Frame shape | Same-origin frame; opaque srcdoc | `sandbox="allow-scripts"` srcdoc, `READER_CSP` with hashes only | Agreed |
| RD13 | Bytes into the frame | Frame fetches; parent fetches | Parent only. Images and fonts as `data:`. Mermaid only when there is a fence and the doc passes the Mermaid gate. | Agreed |
| RD14 | Bridge | Window messages; one port | One `MessageChannel` on first load, bound by a nonce; 9 frame-to-parent ops and 5 parent-to-frame ops (6 and 2 in W8a; `progress`, `mermaid` and `command` with the library 1.1 take-up, `mermaid` only while the Docs reader draws after `ready`; the rest with W8b) (amended 2026-11-10; library 1.1 take-up); the library's parser behind `./host`, with stated limits that ccrc pins (amended 2026-10-31; W8a `./host`) | Agreed |
| RD15 | Failure path | Error page; plain pipeline | A watchdog, then W4/W5's plain pipeline | Agreed |
| RD16 | G1 sections | Keep four; add two | Add `vision` and `promise`, with `docs-sections-v2` | Agreed |
| RD17 | G4 history | Literal pathspec; section-wide filter | New `docs-log` verb, filtered over the section, stopping after 100 matches | Agreed |
| RD18 | G5 changes since | A `docs-diff` verb; a client diff | Client diff of two `docs-show` reads | Agreed |
| RD19 | G6 commit in page URLs | In-visit state; `at=<sha>` | `at=<sha>` (R-d). `only` stays in-visit state; the latest is the page URL less `at`, since `ref` stays in the URL (amended 2026-11-16; W5b-2). | Ruled |
| RD20 | G7 reader state | Server storage; per-device | ccrc localStorage through `store.set`, per device, under its own prefix and budget | Agreed |
| RD21 | G3 outside roots | Serve non-git trees; move; drop | Reopened (amended 2026-11-11; retirement parity, D-8287): folders outside ccd's projects root stay as their own reader feature, with no move and no git conversion required (#1418). How the reader serves a non-git tree is the follow-on design. It was: moved under ccd's projects root by you, as a retirement-gate step (R-e). | Reopened |
| RD22 | G9 HTML specs | A looser sandbox; W6's frame | W6's frame, unchanged | Agreed |
| RD23 | W5b placement | Before W5; after W5 | After W5, as you ruled on 2026-10-13 (amended 2026-10-13, Share/Export). | Ruled |
| RD24 | When the frame lands | In W5; a new W8; W8 in two runs | W8a (the frame core), gated on library v1, beside W5h-a and Share; W8b (the version menu and "changes since") after W5b; W7 last. You ruled the split on 2026-10-31, amending the Agreed single W8 (amended 2026-10-31; W8 split) | Ruled |
| RD25 | Library programme start | After W5; now | Now, in parallel with W4 and W5 (R-g; amended 2026-10-13) | Ruled |
| RD26 | Retirement | ccrc acts; you act | A parity gate with a side-by-side check against the old server (amended 2026-11-11; retirement parity, D-8287), then your steps only, mapping removed first | Agreed |
| RD27 | npm scope | Any scope you hold | `@synapsium-labs` (R-g; amended 2026-10-13) | Ruled |
| RD28 | Where `render()` runs | In the frame; in W4's parse worker | The parse worker, which can be terminated. Only `enhance()` and Mermaid run in the frame. | Agreed |
| RD29 | W5b rollout order | Fleet first, with W5 dropping unknown slugs; server first | Server first, so W5 needs no change | Agreed |
| RD30 | Port binding | First load only; first load plus a nonce echoed in `ready` | The nonce, because the first-load rule rests on desktop Chromium labs only | Agreed |
| RD31 | External links from the frame | Open on the frame's tap; a parent sheet | A parent sheet that names the host and supplies the tap | Agreed |
| RD32 | The base spec's Share/Export amendment (2026-10-13) | Edit this spec in a later revision; edit it in the same change | In the same change, each edit marked (amended 2026-10-13, Share/Export): A2a, A2b, M8.10, M9.14, G9, the W8 row, and RD23 with its §8 wording | Agreed |
| RD33 | Where ccrc's own code colouring runs, beside the reader | On the main thread, as W5 part 1 ships; in the parse worker; in a separate highlight worker | A separate highlight worker, W5h, which W8 inherits for chat, the plain fallback, text leaves and Export on the plain tree. `render()` keeps C24 on the reader path, and W8 rules on the divergence, the `highlight.js` version included. You ruled W5h, the retirement of all of W5 part 1's main-thread highlight bounds once the worker path is measured, the measurement on your phone, Share in parallel with W5h, and Export waiting for W5h. The coordinator ruled the rest (Agreed): W5h runs as two runs, W5h-a (the worker path) and W5h-b (the measured values and the retirement), and Export waits for W5h-a only. The coordinator also ruled that W5h does not bump `highlight.js`. Each edit is marked (amended 2026-10-15; W5h). | Ruled; the two-run split and the no-bump position Agreed (coordinator) |
| RD34 | How ccrc mounts the reader | ccrc's own frame, port and parser; the library's `./host` | `./host`, through one thin ccrc adapter, `docs/reader/bridge.ts`. You ruled it on 2026-10-31 unless it conflicted with ccrc's architecture rules; W8a's plan found no conflict, and keeps a ccrc-owned mount on `./frame` in reserve (amended 2026-10-31; W8a `./host`) | Ruled |
| RD35 | Where E17 and E18 run | Developer tools on your phone; inside W8b; a console page in its own wave | A console page, Settings › Reader lab, in its own wave RL after W8a, in two runs (RL-a the door, RL-b the page), independent of W5b and W8b. You ruled its own wave on 2026-11-03 and the two-run split on 2026-11-04, approving the reader lab design (amended 2026-11-03; reader lab) | Ruled |
| RD36 | How a lab frame reports | A port; a window listener; a door on the console's own server | The door only: three session-gated run routes and an exempt probe pair (gate reason 8), a counter before the gate that decides nothing, a server-minted nonce per run, each run bound to the session that opened it, a life derived from the lab's caps, four runs and 1024 counts, the same empty `204` for every request that reaches the probe's handler and no answer on its path that depends on whether a run exists (amended 2026-11-05; reader lab, RL-a's door answers), nothing on disk. It is a permanent surface on every box, inert until a session opens a run. No frame gets a port and the console adds no message listener, so A1 and A2b keep their meaning (amended 2026-11-03; reader lab) | Agreed |

## Where things stand

### Agreed

- One shared, permissive, pinned rendering library, holding pure parts only. Each product keeps its transport, auth, content source and hosting. Its own programme builds it first, and ccrc mounts it in a sandboxed frame in a later wave. You ruled this on 2026-10-12 (R-a).
- W4 is unchanged. W5 stays plain plus the `<br>` fix (R-a).
- ccrc's reader, at ccrc's own address behind the passkey session, replaces the standalone docs server for you at parity. You ruled this on 2026-10-12 (R-b). Parity drops no feature (2026-10-25, #1418; reopened R-b, 2026-11-10): every Kept and Open row of §6 is resolved and a side-by-side check finds nothing missing before the old server goes off (amended 2026-11-11; retirement parity, D-8287).
- The library is MIT (R-c).
- Page URLs may carry a commit as `at=<sha>` for the version view (R-d).
- Folders outside ccd's projects root stay as their own reader feature, G3; no move or git conversion is required (R-e and RD21 reopened, 2026-11-10) (amended 2026-11-11; retirement parity, D-8287).
- The library and its repo are named `docserver`, and the package is `@<scope>/docserver` (R-f), with the scope `@synapsium-labs` (R-g).
- The library programme starts now. The repo is private until v1 and public from v1 (R-g).
- This spec, its Agreed rows in §10 and its Agreed amendments in §7, approved as written (R-g). Each wave's plan still comes to you for review.
- W5 runs as part 1, then W5h (W5h-a, then W5h-b) and Share in parallel, then Export after W5h-a, then W5b. You ruled W5h on 2026-10-15, and the coordinator split it into W5h-a and W5h-b (RD33) (amended 2026-10-15; W5h).
- W8 runs as W8a, the frame core, now, beside W5h-a and Share, mounted with the library's `./host`, with the plain view's images, Mermaid drawn on tap, and the colouring difference accepted for now; W8b, the version menu and "changes since", follows W5b; W7 runs last. You ruled this on 2026-10-31 (RD24, RD34). Retiring the standalone docs server stays a separate later gate.
- The library 1.1 take-up: the pin at 1.1.0, Mermaid drawn after `ready` where E17 held, and a phone's one bar, as its plan's answers Q1 to Q3 record (amended 2026-11-10; library 1.1 take-up).

### Waiting on you

Two product conflicts of the X2 parity design wait on you: reading state left on the old origin (C1) and HTML pages beyond today's walls (C3); each carries a recommendation there (amended 2026-11-18; X2 parity design). W5b's placement was ruled on 2026-10-13: after W5 (RD23) (amended 2026-10-13, Share/Export). The follow-on designs for §6's Kept and Open rows raise any genuine product conflict, such as print against the frame walls, as a console item when they need it (amended 2026-11-11; retirement parity, D-8287).

### Later

- Server-side reader state for sync across devices. It needs a `coord.db` migration and a write route. It comes back if per-device state proves too thin.
- `only` in the URL beside `at=`, if in-visit state proves too thin (`latest` needs no state: it is the page URL less `at`; amended 2026-11-16; W5b-2).
- Ctrl/Cmd+K clashing with ccrc shortcuts, after W8's phone pass. Files over 2 MiB, PDFs and issue-tracker links left this list for §6's Kept rows, and print for its Open rows: retirement needs them (amended 2026-11-11; retirement parity, D-8287).
- A no-JS static variant from `frameDocument`, for the Export action, once W8 lands.
- Index page "newest five" cards (G10): no longer Later, now Kept in §6's index row (amended 2026-11-18; X2 parity design).
- Mermaid drawn on open in the reader (ruled 2026-11-03): the library change shipped in 1.1.0 and ccrc pins it; the reader moves to it when an E17 reading holds, by one recorded reading (amended 2026-11-10; library 1.1 take-up). The colouring divergences are ruled for now (the W8a row, §8); one colouring for both paths, through the library's `./highlight`, comes back only if you ask (amended 2026-10-31).
- Any earlier plan for another viewer to own the renderer is settled outside this repo: under R-a, that viewer pins the library like any other.

---

*Written by Claude for the operator. Diagrams are Mermaid text.*