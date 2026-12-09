// The listed libraries (interactive pages plan, wave LIB-1, Tasks LIB.1 and LIB.5; design 2026-12-04 §3.1 to §3.3). Reads the
// installed packages from disk: each pinned digest and size against the bytes the build ships, the addresses the matcher
// answers, the texts written inline, the module rows' own imports, and the notices file the build serves.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ts } from '../../server/test/scan/parse';
import { PAGE_MEMORY_NOT_HELD } from '../../shared/refusal';
import { PAGE_MEMORY_WHY } from '../../shared/pageMemory';
import { MOCKUP_TEXT, fillSentence } from '../src/docs/docsText';
import { MOCKUP_MAX_SRCDOC_CHARS } from '../src/docs/mockup/frameCap';
import { LISTED_FILES, listedDirectoryOf, listedFileOf, type ListedFile, type ListedLibrary } from '../src/docs/mockup/libraries';
import { listedDigest, loadListedFile } from '../src/docs/mockup/libraryAssets';
import { readImportMap } from '../src/docs/mockup/modules';
import { refusedSentence } from '../src/docs/mockup/memoryWords';

const root = path.join(import.meta.dirname, '..');
const READER_LIBRARY = '@synapsium-labs/pinax-lib';

/** Where a row's bytes are installed: its own package, or for Mermaid the reader library's `assets/` directory. */
const installedPath = (f: ListedFile): string => (f.library === 'mermaid'
  ? path.join(root, 'node_modules', READER_LIBRARY, 'assets', f.file)
  : path.join(root, 'node_modules', f.library, f.file));
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
/** Every pattern character of a text escaped, so the text matches only itself inside a RegExp. */
const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const row = (library: ListedLibrary, file: string): ListedFile => {
  const found = LISTED_FILES.find((f) => f.library === library && f.file === file);
  if (found === undefined) throw new Error(`no row ${library} ${file}`);
  return found;
};

describe('LIB.1: the list and its digests', () => {
  it('digests: every row matches the installed bytes; Mermaid names the reader manifest entry instead', () => {
    const manifest = JSON.parse(readFileSync(path.join(root, 'node_modules', READER_LIBRARY, 'assets', 'assets.json'), 'utf8')) as
      { files: { path: string; sha256: string }[] };
    expect(LISTED_FILES.map((f) => `${f.library} ${f.file}`)).toEqual([
      'three build/three.core.min.js', 'three build/three.module.min.js', 'three build/three.webgpu.min.js',
      'three build/three.tsl.min.js', 'three examples/jsm/controls/OrbitControls.js', 'three examples/jsm/loaders/GLTFLoader.js',
      'three examples/jsm/utils/BufferGeometryUtils.js', 'three examples/jsm/utils/SkeletonUtils.js',
      'chart.js dist/chart.umd.min.js', 'd3 dist/d3.min.js', 'mermaid mermaid/mermaid.mjs',
    ]);
    for (const f of LISTED_FILES) {
      const bytes = readFileSync(installedPath(f));
      expect(statSync(installedPath(f)).size, f.file).toBe(f.bytes);
      if ('sha256' in f.digest) {
        expect(f.library, f.file).not.toBe('mermaid');
        expect(sha256(bytes), f.file).toBe(f.digest.sha256);
      } else {
        expect(f.library).toBe('mermaid');
        expect(f.digest).toEqual({ from: 'reader-library-manifest', path: 'mermaid/mermaid.mjs' });
        expect(manifest.files.find((e) => e.path === 'mermaid/mermaid.mjs')?.sha256).toBe(sha256(bytes));
      }
    }
    // The versions are the plan's, exactly, and the manifest pins each package at that version with no range.
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect([pkg.dependencies['three'], pkg.dependencies['chart.js'], pkg.dependencies['d3']]).toEqual(['0.185.1', '4.6.1', '7.9.2']);
    for (const lib of ['three', 'chart.js', 'd3'] as const) {
      const installed = JSON.parse(readFileSync(path.join(root, 'node_modules', lib, 'package.json'), 'utf8')) as { version: string };
      for (const f of LISTED_FILES.filter((x) => x.library === lib)) expect(f.version).toBe(installed.version);
    }
    expect(row('mermaid', 'mermaid/mermaid.mjs').version).toBe('12.1.0');
  });

  it('loaders: each row has its literal import, answering the installed text, and its digest is the pinned one', async () => {
    for (const f of LISTED_FILES) {
      const text = await loadListedFile(f);
      expect(text === readFileSync(installedPath(f), 'utf8'), f.file).toBe(true);
      expect(await listedDigest(f), f.file).toBe(sha256(readFileSync(installedPath(f))));
    }
    await expect(loadListedFile({ ...row('d3', 'dist/d3.min.js'), file: 'dist/d3.js' })).rejects.toThrow(/no loader/);
    await expect(listedDigest({ ...row('mermaid', 'mermaid/mermaid.mjs'), digest: { from: 'reader-library-manifest', path: 'mermaid/none.mjs' } }))
      .rejects.toThrow(/names no mermaid\/none\.mjs/);
  });

  it('addresses: the exact jsDelivr and unpkg spellings at the listed version, and nothing near them', () => {
    const module = row('three', 'build/three.module.min.js');
    const mermaid = row('mermaid', 'mermaid/mermaid.mjs');
    expect(listedFileOf('https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js')).toBe(module);
    expect(listedFileOf('https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.min.js')).toBe(module);
    expect(listedFileOf('https://unpkg.com/three@0.185.1/build/three.module.js')).toBe(module);
    expect(listedFileOf('https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/controls/OrbitControls.js'))
      .toBe(row('three', 'examples/jsm/controls/OrbitControls.js'));
    expect(listedFileOf('https://cdn.jsdelivr.net/npm/chart.js@4.6.1/dist/chart.umd.min.js')).toBe(row('chart.js', 'dist/chart.umd.min.js'));
    expect(listedFileOf('https://unpkg.com/d3@7.9.2/dist/d3.js')).toBe(row('d3', 'dist/d3.min.js'));
    for (const spelling of [
      'https://cdn.jsdelivr.net/npm/mermaid@12.1.0/dist/mermaid.esm.min.mjs', 'https://cdn.jsdelivr.net/npm/mermaid@12.1.0/dist/mermaid.esm.mjs',
      'https://unpkg.com/mermaid@12.1.0/dist/mermaid.esm.min.mjs', 'https://unpkg.com/mermaid@12.1.0/dist/mermaid.esm.mjs',
    ]) expect(listedFileOf(spelling), spelling).toBe(mermaid);
    for (const miss of [
      'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js',
      'https://cdn.jsdelivr.net/npm/mermaid@12.4.1/dist/mermaid.esm.min.mjs',
      'https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.cjs',
      'http://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js',
      'https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js?v=1',
      'https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js#x',
      'https://cdn.jsdelivr.net.example.org/npm/three@0.185.1/build/three.module.js',
      'https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/controls/OrbitControls.min.js',
      'https://cdn.jsdelivr.net/npm/mermaid@12.1.0/dist/mermaid.min.js',
      'https://cdn.jsdelivr.net/npm/three@0.185.1/build/../build/three.module.js',
      'https://cdn.jsdelivr.net/npm/three@^0.185.1/build/three.module.js',
      ' https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js',
    ]) expect(listedFileOf(miss), miss).toBeNull();
  });

  // Closeout wave 115 (C1): the only wrong-host case above is the suffix trap, so a third host added to the matcher's host group
  // left every case green. A real CDN host that is not jsDelivr or unpkg answers null for the same listed paths.
  // The host set (closeout wave 115; review 5527's F12): it goes red when a host joins the matcher, for each of the hosts it
  // names; a host it does not name is not tried. The file and the directory patterns read one host group, so both are held.
  it('host set: a listed path or directory at five other CDN hosts, another path at jsDelivr or a suffix trap answers null, at unpkg a row', () => {
    for (const host of ['https://esm.sh/', 'https://cdnjs.cloudflare.com/ajax/libs/', 'https://cdn.skypack.dev/', 'https://esm.run/',
      'https://cdn.jsdelivr.net/gh/', 'https://fastly.jsdelivr.net/npm/', 'https://unpkg.com.example.org/']) {
      expect(listedDirectoryOf(`${host}three@0.185.1/examples/jsm/`), host).toBeNull();
    }
    expect(listedDirectoryOf('https://unpkg.com/three@0.185.1/examples/jsm/')).not.toBeNull();
    const tails = [
      'three@0.185.1/build/three.module.js',
      'three@0.185.1/build/three.module.min.js',
      'chart.js@4.6.1/dist/chart.umd.min.js',
      'd3@7.9.2/dist/d3.js',
      'mermaid@12.1.0/dist/mermaid.esm.min.mjs',
    ];
    for (const tail of tails) {
      // An accepted host answers a row for each path, so a null below is the host's doing alone.
      expect(listedFileOf(`https://unpkg.com/${tail}`), tail).not.toBeNull();
      for (const host of ['https://esm.sh/', 'https://cdnjs.cloudflare.com/ajax/libs/', 'https://cdn.skypack.dev/', 'https://esm.run/',
        'https://cdn.jsdelivr.net/gh/', 'https://fastly.jsdelivr.net/npm/', 'https://unpkg.com.example.org/']) {
        expect(listedFileOf(`${host}${tail}`), `${host}${tail}`).toBeNull();
      }
    }
  });

  it('classic texts: the two classic rows are written inline, so neither can close or comment out its script element', () => {
    const classic = LISTED_FILES.filter((f) => f.kind === 'classic');
    expect(classic.map((f) => f.library)).toEqual(['chart.js', 'd3']);
    for (const f of classic) {
      expect(f.mapName).toBeNull();
      const text = readFileSync(installedPath(f), 'utf8');
      expect(/<\/script/i.test(text), f.file).toBe(false);
      expect(/<!--/.test(text), f.file).toBe(false);
    }
  });

  it('relative imports: every import a module row makes names a map name the table holds', () => {
    const names = new Set(LISTED_FILES.flatMap((f) => (f.mapName === null ? [] : [f.mapName])));
    const modules = LISTED_FILES.filter((f) => f.kind === 'module');
    expect(modules.every((f) => f.mapName !== null)).toBe(true);
    expect(names.size).toBe(modules.length);
    let relative = 0;
    for (const f of modules) {
      // Module syntax only (`import`, `export … from`, `import()`): the `require('util')` a bundled CommonJS guard in Mermaid's
      // build spells is a call inside a `try`, never a module import, so it is not a name the frame's map must give.
      const { importedFiles } = ts.preProcessFile(readFileSync(installedPath(f), 'utf8'), true, false);
      for (const { fileName } of importedFiles) {
        if (fileName.startsWith('.')) {
          relative += 1;
          const target = path.posix.normalize(path.posix.join(path.posix.dirname(f.file), fileName));
          const named = LISTED_FILES.find((x) => x.library === f.library && x.file === target);
          expect(named?.mapName, `${f.file} imports ${fileName}`).toBeTruthy();
        } else {
          expect(names.has(fileName), `${f.file} imports ${fileName}`).toBe(true);
        }
      }
    }
    // The rewrite has work to do: three.module and three.webgpu import the core build, GLTFLoader the two utilities.
    expect(relative).toBeGreaterThanOrEqual(4);
  });
});

describe('LIB.5: the notices', () => {
  const NOTICES = path.join(root, 'public', 'licenses', 'listed-libraries-NOTICES.txt');

  /** Mermaid's own licence text, as the reader library's notices file carries it: its section's `LICENSE:` text. */
  function mermaidLicence(): string {
    const all = readFileSync(path.join(root, 'node_modules', READER_LIBRARY, 'THIRD-PARTY-NOTICES'), 'utf8');
    const head = '\nmermaid 12.1.0 (MIT)\n' + '-'.repeat(80) + '\nLICENSE:\n\n';
    const at = all.indexOf(head);
    expect(at, 'the reader library carries Mermaid 12.1.0\'s licence').toBeGreaterThan(0);
    const from = at + head.length;
    const to = all.indexOf('\n\n' + '='.repeat(80), from);
    expect(to).toBeGreaterThan(from);
    return all.slice(from, to + 1);
  }

  it('notices: the file names every listed library at its version and holds each installed licence text exactly', () => {
    const text = readFileSync(NOTICES, 'utf8');
    const versions = new Map(LISTED_FILES.map((f) => [f.library, f.version]));
    expect([...versions.keys()].sort()).toEqual(['chart.js', 'd3', 'mermaid', 'three']);
    for (const [library, version] of versions) expect(text, library).toContain(`${library} ${version}`);
    for (const licence of ['three/LICENSE', 'chart.js/LICENSE.md', 'd3/LICENSE']) {
      const own = readFileSync(path.join(root, 'node_modules', licence), 'utf8');
      expect(own.length).toBeGreaterThan(500);
      expect(text.includes(own), licence).toBe(true);
    }
    const mermaid = mermaidLicence();
    expect(mermaid).toMatch(/^The MIT License \(MIT\)\n\nCopyright \(c\) 2014 - 2022 Knut Sveidqvist\n/);
    expect(text.includes(mermaid), 'Mermaid').toBe(true);
    // Each licence's copyright line is there, so a cut or a rewrap of the text would be seen.
    for (const line of ['Copyright © 2010-2026 three.js authors', 'Copyright (c) 2014-2024 Chart.js Contributors',
      'Copyright 2010-2026 Mike Bostock', 'Copyright (c) 2014 - 2022 Knut Sveidqvist']) expect(text).toContain(line);
  });

  // LIB-1 fix round 1 (F3, the coordinator's ruling): the licence file, as installed, of every package whose code a shipped
  // file bundles. The set is derived from the installed packages, never kept by hand.
  const pkgDir = (name: string, from?: string): string => {
    const nested = from === undefined ? null : path.join(from, 'node_modules', name);
    return nested !== null && existsSync(path.join(nested, 'package.json')) ? nested : path.join(root, 'node_modules', name);
  };
  const pkgJson = (dir: string): { name: string; version: string; module?: string; main?: string; dependencies?: Record<string, string> } =>
    JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
  /** The packages `library`'s shipped file bundles: its own dependencies, and each one's dependencies in turn, less a
   *  dependency only the package's command-line scripts (`bin/`) import, which its module build does not name (d3-dsv's). */
  function bundledIn(library: string): Map<string, { readonly dir: string; readonly version: string }> {
    const out = new Map<string, { dir: string; version: string }>();
    const visit = (name: string, from: string): void => {
      const dir = pkgDir(name, from);
      if (out.has(name)) return;
      const p = pkgJson(dir);
      out.set(name, { dir, version: p.version });
      const bin = path.join(dir, 'bin');
      const scripts = existsSync(bin) ? readdirSync(bin).map((f) => readFileSync(path.join(bin, f), 'utf8')) : [];
      const build = readFileSync(path.join(dir, p.module ?? p.main ?? 'index.js'), 'utf8');
      for (const dep of Object.keys(p.dependencies ?? {})) {
        const imports = new RegExp(`(?:from\\s*|require\\(\\s*|import\\(\\s*)["']${escapeRe(dep)}(?:/[^"']*)?["']`);
        if (scripts.some((s) => imports.test(s)) && !imports.test(build)) continue;
        visit(dep, dir);
      }
    };
    const top = pkgDir(library);
    for (const dep of Object.keys(pkgJson(top).dependencies ?? {})) visit(dep, top);
    return out;
  }
  /** The file's entries, each as its header (the lines before the dashed line) and its body. */
  const entriesOf = (text: string): Array<{ readonly header: string; readonly body: string }> =>
    text.split(`\n${'='.repeat(80)}\n`).slice(1).map((e) => {
      const at = e.indexOf(`\n${'-'.repeat(80)}\n`);
      return { header: e.slice(0, at), body: e.slice(at) };
    });

  it('bundled code: each package inside a shipped file has one entry, which holds its installed licence file exactly', () => {
    const entries = entriesOf(readFileSync(NOTICES, 'utf8'));
    const d3 = bundledIn('d3');
    const chart = bundledIn('chart.js');
    // d3's own thirty modules, and the code packages they bring into the bundle; Chart.js's colour package.
    const modules = Object.keys(pkgJson(pkgDir('d3')).dependencies ?? {});
    expect(modules).toHaveLength(30);
    for (const m of modules) expect(d3.has(m), m).toBe(true);
    expect([...d3.keys()].filter((n) => !modules.includes(n)).sort()).toEqual(['delaunator', 'internmap', 'robust-predicates']);
    expect([...chart.keys()]).toEqual(['@kurkle/color']);
    for (const [name, { dir, version }] of [...d3, ...chart]) {
      const named = new RegExp(`(?:^|[\\s,])${escapeRe(name)} ${escapeRe(version)}(?=[\\s,(]|$)`);
      const holding = entries.filter((e) => named.test(e.header));
      expect(holding.length, `${name} ${version}: one entry names it`).toBe(1);
      const files = readdirSync(dir).filter((f) => /^licen[sc]e/i.test(f));
      expect(files, `${name}: one licence file`).toHaveLength(1);
      const own = readFileSync(path.join(dir, files[0]!), 'utf8');
      expect(own.length).toBeGreaterThan(300);
      expect(holding[0]!.body.includes(`\n${files[0]}:\n\n${own}`), `${name}: its entry holds ${files[0]} as installed`).toBe(true);
    }
  });

  // Closeout wave 115 (C2): the shipped d3 file is the minified build, which drops the `//` comments the unminified build keeps.
  // d3-array adapts mourner's quickselect, and the comment that says so (ISC, Copyright 2018 Vladimir Agafonkin) is in no licence
  // file the entries above hold. The check reads the installed unminified build: each holder and year a `//` comment there names
  // is in the notices file, so a copyright a bundled package keeps only in a comment is seen when d3 moves to a new version.
  it('bundled code: every holder and year a comment of the installed d3 build names is in the notices file', () => {
    const text = readFileSync(NOTICES, 'utf8');
    const build = readFileSync(path.join(root, 'node_modules', 'd3', 'dist', 'd3.js'), 'utf8');
    const pairs = new Set<string>();
    for (const line of build.split('\n')) {
      if (!/^\s*\/\//.test(line)) continue;
      const at = line.indexOf('Copyright');
      if (at < 0) continue;
      // A line names one or more `<years> <holder>` pairs after the word, joined by commas or semicolons (`2010-2026 Mike Bostock,
      // 2001 Robert Penner`). A holder is a run of capitalised words, which may join by `, `, ` and ` or `, and ` and end in a
      // word with a full stop (`Observable, Inc.`, `Cynthia Brewer, Mark Harrower, and The Pennsylvania State University`,
      // `Vladimir Agafonkin.`). It stops before a year, a `;`, a lower-case word and an upper-case run such as a licence's
      // `HOLDERS BE LIABLE` (review 5527's F13 e: the narrower pattern cut the first and missed the second's last two holders).
      const word = String.raw`[A-Z][a-z][A-Za-z]*\.?`;
      const holder = new RegExp(String.raw`(\d{4}(?:-\d{4})?) (${word}(?:(?:,? and |, | )${word})*)`, 'g');
      for (const m of line.slice(at).matchAll(holder)) pairs.add(`${m[1]} ${m[2]}`);
    }
    // A measured floor: the comments name Mike Bostock's years, the other holders of the adapted modules and quickselect's author.
    expect(pairs.size).toBeGreaterThanOrEqual(10);
    // The three holder forms the narrower pattern missed are read (each names a holder the notices carry).
    expect([...pairs]).toEqual(expect.arrayContaining([
      '2018-2026 Observable, Inc.', '2002 Cynthia Brewer, Mark Harrower, and The Pennsylvania State University',
    ]));
    for (const pair of pairs) expect(text, `Copyright ${pair}`).toContain(`Copyright ${pair}`);
  });
});

// ---- Task AP.1: the authors' page -------------------------------------------------------------------------------------------
// `docs/conventions/interactive-pages.md` (design §9) tells a page's author what to write. What it says that the console also
// decides is read here from the console's own definitions, so the page never names a version, a figure or a sentence the
// console does not hold: the listed table, the frame's cap and its sentence, the refusal sentences, and design §4.4's line.

const AUTHORS_PAGE = path.join(root, '..', 'docs', 'conventions', 'interactive-pages.md');
const authorsPage = (): string => readFileSync(AUTHORS_PAGE, 'utf8');
/** The address an author copies for a row: jsDelivr's, in the row's minified spelling where it has one. */
const copyAddress = (f: ListedFile): string =>
  `https://cdn.jsdelivr.net/npm/${f.library}@${f.version}/${f.spellings.find((s) => s.includes('.min.')) ?? f.spellings[0]!}`;

describe('AP.1: the authors\' page', () => {
  it('the authors\' page names the listed versions: every listed file\'s address at the version the table holds, and no other version of a listed library', () => {
    const page = authorsPage();
    for (const f of LISTED_FILES) {
      const address = copyAddress(f);
      expect(listedFileOf(address), address).toBe(f);
      expect(page.includes(address), `the page names ${address}`).toBe(true);
    }
    // Every `<library>@<version>` the page writes is a listed release: a version copied from a plan or a design (Chart.js
    // 4.6.2, D-9383) is refused here, wherever on the page it stands.
    const listed = new Set(LISTED_FILES.map((f) => `${f.library}@${f.version}`));
    const named = [...page.matchAll(/\b(three|chart\.js|d3|mermaid)@(\d+\.\d+\.\d+)/g)].map((m) => `${m[1]}@${m[2]}`);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((n) => !listed.has(n))).toEqual([]);
  });

  // Closeout wave 115 (AP review 3, M-4): the page lists the `https:` spellings that name no host, and the map reader refuses a
  // map holding any of them whole, while the same map with a host is read.
  it('the authors\' page names each hostless https spelling the map reader refuses', () => {
    const page = authorsPage();
    for (const value of ['https:///lib.js', 'https:lib.js']) {
      expect(page.includes(`\`${value}\``), `the page names ${value}`).toBe(true);
      expect(readImportMap(JSON.stringify({ imports: { lib: value } })), value).toEqual({ ok: false });
    }
    expect(readImportMap(JSON.stringify({ imports: { lib: 'https://cdn.example/lib.js' } })).ok).toBe(true);
  });

  it('the integrity values: each pinned digest as the browser checks it, for the address the page gives', () => {
    const page = authorsPage();
    for (const f of LISTED_FILES) {
      if (!('sha256' in f.digest)) continue;
      const sri = `sha256-${Buffer.from(f.digest.sha256, 'hex').toString('base64')}`;
      expect(page.includes(sri), `${copyAddress(f)}: ${sri}`).toBe(true);
    }
  });

  it('the cap: the figure the console renders, and its over-cap sentence word for word', () => {
    const page = authorsPage();
    const chars = MOCKUP_MAX_SRCDOC_CHARS.toLocaleString('en-US');
    expect(page.includes(fillSentence(MOCKUP_TEXT.overPageCap, { chars })), `the over-cap sentence at ${chars}`).toBe(true);
  });

  it('the memory: design §4.4\'s fallback line verbatim, and every refusal word with the sentence the console shows for it', () => {
    const page = authorsPage();
    const design = readFileSync(path.join(root, '..', 'docs', 'superpowers', 'specs', '2026-12-04-docs-interactive-pages-design.md'), 'utf8');
    const outside = design.slice(design.indexOf('### 4.4 Outside the console'));
    const line = /```js\n([\s\S]*?)```/.exec(outside)?.[1];
    expect(line).toBeDefined();
    expect(page.includes(line!), 'the fallback line').toBe(true);
    for (const why of PAGE_MEMORY_WHY) {
      expect(page.includes(`\`${why}\``), why).toBe(true);
      if (why !== PAGE_MEMORY_NOT_HELD) expect(page.includes(refusedSentence(why)), `${why}'s sentence`).toBe(true);
    }
  });
});
