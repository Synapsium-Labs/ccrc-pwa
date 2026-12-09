# Writing an interactive page

This page is for whoever writes an HTML page under one of a project's doc sections (`docs/superpowers/specs`,
`docs/superpowers/plans`, `docs/product-design`, `docs/conventions`, `docs/vision`, `docs/promise`) that the console's Docs
reader shows. It says what such a page can do inside the console, which libraries it can use without fetching anything,
how it keeps what its reader does, and how to check it. The design behind it is
[`2026-12-04-docs-interactive-pages-design.md`](../superpowers/specs/2026-12-04-docs-interactive-pages-design.md); the lab
pages that measure it are in [`interactive-pages-lab/`](interactive-pages-lab/protocol.md).

Write a page as you would for any web browser. Inside the console the same file runs behind walls; outside it (opened from
disk, or from any web server) it runs as an ordinary page. A page written to these rules works in both.

## 1. What a page can do in the console

The Docs reader shows an HTML page in a frame of its own, with scripts off. Its scripts run only after the reader taps
**Run scripts**, on every opening: the console never remembers that tap. While they run, the page can use:

- scripts, inline or from files beside the page, classic or module, with one import map (each entry of a page's import map
  must name a script file beside the page, a listed address or an `https` address; a map with any other entry, such as a
  `data:` address, is refused whole and none of its names is mapped). The console refuses a map whole, and maps none of its
  names, when:
  - an entry names a file beside the page without a leading `./` or `../`: write `"lib": "./lib.js"`, never
    `"lib": "lib.js"`;
  - an entry names a file beside the page that is not a script (`.js` or `.mjs`), such as a `.json` file, a stylesheet or an
    image, or a file that is not in the page's commit;
  - an entry starts with `/`, holds a `\` or a space inside it, or climbs with `../` out of the docs sections;
  - an entry is an address but not an `https` one (`data:`, `blob:`, `http:`, `javascript:`), or is a fragment (`#…`);
  - an entry is an `https:` address that does not name a host right after `https://`, such as `https:///lib.js` or
    `https:lib.js`;
  - its text is not JSON, it has no `imports` object, or it has any top-level key but `imports` and `integrity`, a `scopes`
    key included;
  - its `integrity` is not an object whose values are all strings;
  - its `imports` or its `integrity` has more than 256 entries, or a value there that is not a string;
  - a directory key (one ending in `/`) is mapped to a path rather than an `https` address, or a value starts with `//`;
  - the page has more than one import map (each of them is refused);
  - the map's element has a `src`;
  - the map sits inside a `noscript`;
- a 2D canvas, WebGL and WebGL2;
- workers made from a `data:` address;
- images, stylesheets, fonts and scripts from the page's own folder, and a `fetch` of a `.json`, `.glb`, `.gltf` or
  `.bin` file beside it, which the console answers from the page's own commit;
- the listed libraries (part 2), which the console writes in from its own copy;
- the memory helper and `localStorage` (part 3).

It cannot:

- make an HTTP request to the network: `fetch`, `XMLHttpRequest`, `sendBeacon`, `EventSource` and WebSockets are refused;
- compile WebAssembly, or run `eval` or `new Function`;
- open a dialog (`alert`, `confirm`, `prompt`) or a window, post a form, or navigate;
- use IndexedDB or cookies, which fail as they always have inside the walls.

**What the walls do not stop.** The frame's policy does not govern peer connections (`RTCPeerConnection`) or the name
lookups they make. A page whose scripts run can open a peer connection to a `stun:` or `turn:` host it names, and what it
writes into the connection's checks or into the host's name leaves the device. So do not write a page as if nothing could
leave it, and keep nothing private in one (part 4).

**A page the walls cannot hold.** A page larger than 2 MB is not shown. A page may load at most 64 files from its folder, at
most 5 MB in all; past that it is not run. With everything it loads written in, the built page must fit 9,094,557
characters, the frame's cap, which counts the listed libraries' text and the memory helper's text too. Past the cap the page
is not run, and the console says so in these words:

> Not rendered: with its scripts and files written in, this page would be longer than the 9,094,557 characters Docs renders. Use Download to open it outside Docs.

That includes a page that fits with scripts off but that a listed library takes over the cap once its scripts run: with
scripts run it is not framed, and this sentence shows instead. A page that needs more than the walls give belongs in an
artifact ("Open as artifact", where the console has it) or outside the console.

## 2. The listed libraries

A page names a library by its public CDN address at the **exact version listed here**, as it would on any web page: in a
`<script src>`, an import map or an `import`. Inside the console the console writes its own pinned copy of that file in the
address's place, so nothing is fetched and no **Load external** tap is needed. Outside the console the browser fetches the
same file from the CDN.

Copy the addresses from this table. The newest release of a library is usually not the listed one, and any other version is
an outside address (part 5).

| Library | Version | File | Address to copy | Integrity |
|---|---|---|---|---|
| three.js | 0.185.1 | core (imported by the module build) | `https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.core.min.js` | `sha256-BbJgkzjHbNZdr3TzrFFbyaUEXhs7M+3AfYyb1VJQ+pA=` |
| three.js | 0.185.1 | the WebGL build, import name `three` | `https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.min.js` | `sha256-hrzuJItk9EvPwjwzGudGGQYZV9WcqwQBcdy2+1kAvrY=` |
| three.js | 0.185.1 | the WebGPU build, import name `three/webgpu` | `https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.webgpu.min.js` | `sha256-neucyJQ/IV93wnssyGusuD29Wrku+KfhckN6ni3/gZw=` |
| three.js | 0.185.1 | TSL, import name `three/tsl` | `https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.tsl.min.js` | `sha256-k+hkqa317qIf41rH/mlAO901rX3I45MkjuIUujqBWmU=` |
| three.js | 0.185.1 | `OrbitControls` | `https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/controls/OrbitControls.js` | `sha256-+qu06N/ZI17kqf18mj11+Q8WidvUlEvW/TIRfazsX5M=` |
| three.js | 0.185.1 | `GLTFLoader` | `https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/loaders/GLTFLoader.js` | `sha256-l2Qtcg8WzJoMmESTQZjk0MAjvqjolXbQ91RdA7LRA9I=` |
| three.js | 0.185.1 | `BufferGeometryUtils` (imported by `GLTFLoader`) | `https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/utils/BufferGeometryUtils.js` | `sha256-XFUiI6kwmIN0O4BTjW6c20XjIn8w0+xW+yw5tG541ZU=` |
| three.js | 0.185.1 | `SkeletonUtils` | `https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/utils/SkeletonUtils.js` | `sha256-sWMqcDIGw9gw3p/L5RVpZ3DQS3GhXua1CvptLDKYyG8=` |
| Chart.js | 4.6.1 | the UMD build, a classic script | `https://cdn.jsdelivr.net/npm/chart.js@4.6.1/dist/chart.umd.min.js` | `sha256-hzZMwrKnamaEkp59a4Cxiol3lNs4QAyv8fzxeRxpJdI=` |
| D3 | 7.9.2 | the whole library, a classic script | `https://cdn.jsdelivr.net/npm/d3@7.9.2/dist/d3.min.js` | `sha256-kSERCY6plQOm9JZzYdK73J2/WM+cZ4yOJ+WwLRoH8ME=` |
| Mermaid | 12.1.0 | the ES module build | `https://cdn.jsdelivr.net/npm/mermaid@12.1.0/dist/mermaid.esm.min.mjs` | none given (below) |

What else is recognised:

- unpkg's spelling of the same address (`https://unpkg.com/<name>@<version>/<file>`);
- the unminified spelling of a three.js build file, Chart.js and D3 (`.js` for `.min.js`), and `mermaid.esm.mjs` for
  Mermaid; inside the console each is answered with the minified file;
- an import map's directory entry for the three.js addons, `"three/addons/"`, at the listed version.

**The integrity values** are each file's SHA-256 as the package publishes it, for the address in the table (checked on 2026-12-08: each of the ten
files was read once from jsDelivr and once from unpkg, and all twenty answered exactly its value). Put one in a `<script integrity>` attribute, with
`crossorigin="anonymous"`, or in an import map's `integrity` entry, so that the CDN fetch outside the console is checked.
Inside the console it is not needed: the console checks its own copy against the same pinned digest and removes the
attribute it replaced. A value is for the minified address only; the unminified spelling is another file. Mermaid's copy in
the console comes from another build of the same release, so no value is given for its CDN file.

**three.js.** Name it through an import map:

```html
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.min.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/"
} }
</script>
<script type="module">
  import * as THREE from 'three';
  import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
</script>
```

Only the addons in the table are listed; another addon is an outside address. A page that loads three.js may also `fetch` a
`data:` or `blob:` address of its own, so `GLTFLoader` reads a model whose buffers and textures are embedded: a `.glb` file
beside the page, or a `.gltf` whose buffers are `data:` addresses. Models compressed with Draco, KTX2 or Basis do not load:
their decoders need WebAssembly.

**When a listed library cannot be loaded** (its copy did not arrive, or did not match its digest), the page is shown without
it and the page's census says which library and why. The console keeps a library's files on the device after the first
load; the page itself is always read from the console's server, so a page is not opened offline.

**Who updates the list.** A reviewed pull request, never an automatic bump: the new version, its digests, its licence
notice, the browser test and a line on this page together.

## 3. Saving what the reader does

A page can keep what its reader does (ticks, settings, notes) so that it is there the next time the page is opened, on any
device signed in to the console. The console keeps it; the page never sees where.

### The helper

```js
const memory = window.pageMemory;

memory.read('checked');                  // the stored value, or undefined, at once
memory.save('checked', [1, 4]);          // a promise: { ok: true }, or { ok: false, why: 'page-full' }
memory.save('checked', undefined);       // removes the key
```

- `read(key)` answers at once, with a fresh copy: the page's own newest save of that key if it is not answered yet, else the
  value the console last confirmed, else `undefined`. The values are already in the frame when the page's first script runs.
- `save(key, value)` returns a promise, and `read` sees the new value at once. The promise answers `{ok: true}` once the
  console has stored the value, or `{ok: false, why}` if it was refused; then `read` answers the last confirmed value again.
- **Never wait on a save before the page goes on.** While the console's answer could still change (no answer from the
  server, an expired sign-in, a server error), the save is tried again while the page is open, and its promise waits for
  as long as that takes. The page is told only how it ends.
- There is no list and no clear call. A page that needs a list keeps it under one key.

`window.pageMemory` exists only while the page's scripts run inside the console. Outside it there is none, so start with
this line and use `memory` everywhere:

```js
const memory = window.pageMemory ?? {
  read: (k) => { const t = localStorage.getItem(k); return t === null ? undefined : JSON.parse(t); },
  save: async (k, v) => { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return { ok: true }; },
};
```

### `localStorage` works too

Inside the console `localStorage` is answered by the same memory, as strings: `getItem`, `setItem`, `removeItem`, `clear`,
`key` and `length`. A page written for the web keeps working, including one that writes on every keystroke: changes are
gathered and sent at most twice a second, before any limit counts them. `setItem` throws `QuotaExceededError` at once only
for a value or a page over its size limit, never for how often it is called. A refusal that comes later shows under the
page, since the call has already returned. `sessionStorage` is a copy that lives for the visit and is never saved.

### What a page may keep

| Rule | Limit |
|---|---|
| A key | A string of 1 to 200 characters, with no control characters |
| A value | What JSON can carry: a string, a finite number, `true`, `false`, `null`, or an array or plain object of those, at most 32 levels deep |
| One value | 64 KB as JSON |
| One page | 256 KB, keys and values together, and at most 1 000 keys |
| One project | 4 MB, every page of it together |
| The whole console | 64 MB, and at most 4 096 pages |

### What each refusal means

A refused save answers `{ok: false, why}`, `why` being one of these words, and the console shows the sentence under the page.
The value was not kept; `read` answers the last confirmed value again.

| `why` | What it means for the page | The sentence under the page |
|---|---|---|
| `value-too-large` | The value is over 64 KB as JSON. The helper answers at once, without asking the console | This page tried to keep a value larger than 64 KB. It was not kept. |
| `page-full` | The page would pass 256 KB or 1 000 keys. Answered at once, without asking the console | This page has used all of its room (256 KB). Clear it to keep more. |
| `project-full` | The project's pages hold 4 MB | Pages in this project have used all of their room (4 MB). Clear some under Settings › Integrations › Pages that remember. |
| `box-full` | Every page on the console together holds 64 MB | Pages on this console have used all of their room. Clear some under Settings › Integrations › Pages that remember. |
| `too-fast` | More changes reached the console than it takes in half a second. Through the helper or `localStorage` that happens only when the page's messages are held back on their way; a page that posts on the console's port itself can cause it at will | This page sent changes faster than the console takes them. Its last changes were not kept. |
| `looks-secret` | The value, or the key, looks like a password or key | This page tried to keep something that looks like a password or key. It was not kept. |
| `changed-elsewhere` | Another tab or device changed this key since this opening read it. Reload shows the newer value | This page changed in another tab or on another device. Reload to see it; this change was not kept. |
| `cleared-elsewhere` | The page's memory was cleared since this opening read it. Reload starts it afresh | What this page remembered was cleared. Reload to start again; this change was not kept. |
| `not-kept-here` | This is an earlier version of the page: it reads what the page keeps but saves nothing | Changes are not kept on an earlier version of a page. |
| `no-memory-here` | This opening has no memory (part 5): `read` answers `undefined` and every save is refused this way | The sentence of part 5 that says why |
| `not-accepted` | A key the key rule refuses, a value JSON cannot carry or one nested deeper than 32 levels, or a change the console refused in a way trying again would not mend, or the console already keeps as many pages as it can (4 096); a Clear frees bytes, not a page's place | The console could not accept this page's last changes. They were not kept. |

One state is not a refusal and is never sent to the page: while a change waits to be tried again, the console says so
under the page ("This page's last change is not saved yet: …"), and the page's promise goes on waiting.

### Removing a key the page does not hold

`save(key, undefined)` for a key the page does not hold (it was never kept, or the page already removed it and that removal
landed) answers `{ok: true}` without the console being asked: there is nothing to remove. The same goes for `removeItem`.

If another device has set that key in the meantime, the page does not learn it from that answer. It learns at its next save
of the key, which is refused `changed-elsewhere`, with Reload; or when the reader comes back to the console's window, which
then shows "This page changed in another tab or on another device." with Reload. Reload opens the page again with the newer
value.

### When another tab or device changes the page

Saves are checked key by key against what the opening read, so a tab or device that is behind never overwrites a newer value
or undoes a clear. Nothing is pushed into a running page: it keeps the values it was opened with. The other opening learns:

- at its next save of a key the other changed: refused `changed-elsewhere` (or `cleared-elsewhere` after a clear), with
  Reload;
- when the reader comes back to the console's window: the console asks the store whether the page moved and, if another hand
  moved it, says "This page changed in another tab or on another device." with Reload;
- at its next opening, which reads the newest values.

### Clearing

Under a page that remembers, the console says what it keeps ("This page remembers …") and offers **Clear**, which forgets
everything the page keeps, on every device. Settings › Integrations › Pages that remember lists every page that keeps
something, with a Clear for each and Clear all.

## 4. What not to keep

No passwords, keys, tokens or anything private. A value that looks like one is refused `looks-secret`, and so is a key that
looks like one, so name keys plainly (`ticks`, `zoom`, `notes`). The refusal catches what it recognises, not everything: the
rule is to keep nothing private at all, because a page whose scripts run can send what it holds out by a peer connection or a
name lookup (part 1), and its memory reaches every device that opens it.

## 5. Outside hosts, and when a page has no memory

An address that is not exactly listed (another version, another host, a file not in the table) is an outside address. The
console does not load it unless the reader taps **Load external** and confirms; the census beside the page lists it, and says
which version the console ships when the library is a listed one. **A page that loads an outside host has no memory on that
opening:** confirmed before Run scripts, the page starts without its values; confirmed while it runs, the page is started
again without them.

A page has no memory on an opening, and says why under the page, in these cases:

| When | The sentence under the page |
|---|---|
| An outside host is loaded | This page loaded an outside host, so it does not use what it remembers on this opening. |
| A draft on a branch, where the page has kept nothing yet | This page is not committed on this branch yet, so it does not keep what it remembers. |
| The project's default branch is not on origin | This project's default branch is not on origin, so pages in this view do not keep what they remember. |
| The default branch changed since the page kept things | This project's default branch changed since this page kept things. They are not used here. (with Clear) |
| A branch of the same name as an earlier one, made from a commit the earlier one did not reach | This page kept things on an earlier branch of this name. They are not used here. (with Clear) |
| An earlier version that is not on its view | This version of the page is not on {view}, so it does not use what the page remembers. |
| The check could not be made | Whether this page may use what it remembers could not be checked. Reload to try again. |
| A page in an outside folder no longer in Settings | This folder is no longer in Settings, so this page does not use what it remembers. |

Pages in outside folders keep nothing while the console's sign-in is off. A page on a branch (`?ref=<branch>`) keeps its own
memory, separate from the page on the project's default branch. An earlier version of a page reads what its view keeps and
saves nothing (`not-kept-here`).

These checks are made when the page's scripts start: at Run scripts, and at Reload. A page that is running keeps its opening
while new commits arrive on its branch; they are checked at its next Run scripts or Reload. If the name of the branch the view
is served from changes while the page runs (its project's default branch moved, say), the console checks again and starts
the page again under the new answer.

## 6. Known gaps

- D3's `csvParse` and `tsvParse` (and their `d3.csv` and `d3.tsv` loaders) need `new Function`, which the walls refuse. Use
  `d3.csvParseRows` or JSON.
- three.js's compressed-model decoders (Draco, KTX2, Basis) need WebAssembly, which the walls refuse.
- A page over the walls' budgets (part 1) is not run inside the console.
- IndexedDB and cookies are not answered.
- A listed library at another version than the table's is an outside address: it needs Load external, and the page has no
  memory on that opening.

## 7. Checking a page

1. Open the page in the console's Docs reader, tap **Run scripts**, and use it. Open the census fold beside the page: every
   listed library should read as loaded from the console's copy, and nothing should be waiting on Load external.
2. If the page keeps things, change something, reload, tap Run scripts again, and see it come back.
3. Open the same file outside the console: from disk, or from any web server. It should work the same, fetching the listed
   libraries from the CDN and keeping its values in the browser's own `localStorage`.

The lab pages in [`interactive-pages-lab/`](interactive-pages-lab/protocol.md) are small working examples of each part.

## 8. An example page

A Chart.js chart, and a tick list the page keeps. It works inside the console and outside it.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Release checklist</title>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.6.1/dist/chart.umd.min.js"
          integrity="sha256-hzZMwrKnamaEkp59a4Cxiol3lNs4QAyv8fzxeRxpJdI=" crossorigin="anonymous"></script>
  <style>
    body { font: 15px/1.5 system-ui, sans-serif; margin: 1.5rem; max-width: 40rem; }
    li { list-style: none; }
  </style>
</head>
<body>
  <h1>Release checklist</h1>
  <canvas id="chart" width="560" height="220"></canvas>
  <ul id="steps"></ul>
  <p id="said"></p>
  <script>
    const memory = window.pageMemory ?? {
      read: (k) => { const t = localStorage.getItem(k); return t === null ? undefined : JSON.parse(t); },
      save: async (k, v) => { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return { ok: true }; },
    };

    const steps = ['Notes written', 'Tests green', 'Reviewed', 'Tagged', 'Announced'];
    const done = new Set(memory.read('done') ?? []);

    const chart = new Chart(document.getElementById('chart'), {
      type: 'bar',
      options: { animation: false, plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 1, ticks: { stepSize: 1 } } } },
      data: { labels: steps, datasets: [{ data: [], backgroundColor: '#2f6f9f' }] },
    });

    function draw() {
      chart.data.datasets[0].data = steps.map((_, i) => (done.has(i) ? 1 : 0));
      chart.update();
    }

    const list = document.getElementById('steps');
    steps.forEach((step, i) => {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = done.has(i);
      box.addEventListener('change', () => {
        if (box.checked) done.add(i); else done.delete(i);
        draw();
        // Never wait on a save before going on: say how it ended when it ends.
        memory.save('done', [...done]).then((answer) => {
          document.getElementById('said').textContent = answer.ok ? '' : `Not kept (${answer.why}).`;
        });
      });
      const label = document.createElement('label');
      label.append(box, ' ', step);
      const item = document.createElement('li');
      item.append(label);
      list.append(item);
    });
    draw();
  </script>
</body>
</html>
```
