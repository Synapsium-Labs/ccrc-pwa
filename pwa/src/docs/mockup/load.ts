// The mockup's DOM extractor, reader adapter and loader (native Docs reader, completion plan Task 7, C1; base spec
// 2026-10-01 5.6.2 step 6, 5.6.3's element table, Budgets and Loader bullets as amended for D-8659 and D-8660). This
// file holds the DOM extractor and the reader adapter, which are ADAPTERS (ring L3): neither is a claim that DOM code is
// pure policy. The pure parts live beside it: the planner (`plan.ts`, L1) decides what each reference becomes, the CSS
// scan (`css.ts`, L1) finds a stylesheet's references, the policy and origins (`policy.ts`, `origins.ts`, L1) hold the
// limits and the CSP. This file decides nothing about admission: it reads exactly the pins the plan admitted, through
// the screen's own Docs loaders and per-screen queue (no HTTP client of its own), and folds what comes back into the
// plan's rows. It never relists, retries or replans (D-8660): a pin-movement word is just that row's `failed` word, and
// the one whole-view relist and replan is the viewer's, as a new attempt with a new context and a new budget.
//
//   extractMockupRefs   the parsed Document's references in DOM order (the table), plus what it cannot carry
//   mockupAssetReader   one pin through `loaders.raster` or `loaders.file`, a failure word kept whole
//   startMockupLoad     the admitted pins read once each, two at a time, nested CSS fed to the planner in a fixed order:
//                       `result`, the load's end, and `now`, the load as it stands, which Export reads when its wait runs
//                       out (`MockupLoad`; the viewer's entry, review 2361 F2)
//   loadMockupAssets    the same load's end alone, `startMockupLoad(...).result`
//   buildMockupSrcdoc   the page's bytes for the frame: CSP meta, click guard, doctype, the rewritten clone
import {
  DOCS_CLASS_CAP, contentClass, docsApi, resolveDocRef, type DocPin, type DocSectionSlug, type DocsRangePin,
} from '../../../../shared/docs';
import type { DocsLoaders, DocsNotOk } from '../failures';
import { DOCS_PWA_FETCH_CONCURRENCY, type FetchQueue } from '../fetchQueue';
import { showBytes } from '../objectUrls';
import { readRange, type RangeReadFailure } from '../range/readRange';
import { refsFromTokens, rewriteCss, rewriteCssBytes, scanCss, scanCssBytesRefs } from './css';
import { MEMORY_HELPER_TAG_CHARS, MOCKUP_MAX_SRCDOC_CHARS } from './frameCap';
import { listedDirectoryOf, listedFileOf, listedImportOf, type ListedFile } from './libraries';
import { listedDigest, loadListedFile } from './libraryAssets';
import { memoryHelperScript } from './memoryHelper';
import type { MemoryOpening } from './memoryWire';
import {
  MOCKUP_MERMAID_BUILD_KEY, MOCKUP_MERMAID_FRONT, graphKeysBelow, listedImportSites, readImportMap, scanScript, scriptChildRefs,
  scriptJson, scriptRefs, type ScriptString,
} from './modules';
import { extendMockupAssetPlan, importMapRefusedBy, planMockupAssets } from './plan';
import {
  MOCKUP_CLICK_GUARD, MOCKUP_MAX_CSS_DEPTH, metaFor, mockupCsp, mockupCspWithThree, type MockupAssetKind,
} from './policy';
import type {
  HttpsOrigin, MockupAssetPlan, MockupAssetReader, MockupAssetResult, MockupAssetRow, MockupBase, MockupContext, MockupListedReader,
  MockupReadAnswer, MockupRef,
} from './ports';
import { MOCKUP_FETCH_SHIM_BASE_CHARS, mockupFetchShim, shimFileChars, shimNameChars, type ShimFile } from './shim';

// ---------------------------------------------------------------------------------------------------------------
// The DOM extractor
// ---------------------------------------------------------------------------------------------------------------
const HTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** What `extractMockupRefs` found. `refs` are in DOM order, then text order inside a style, with deterministic keys; the
 *  unsupported elements are the viewer's census (`{key, element}`), never references; `scriptTexts` is each inline
 *  script's text, for `scriptTextOrigins`; `dropped` lists the `srcset` candidates that failed to parse. `apply` writes a
 *  `data:` URL (or any value) at each named reference's own site in the Document the extraction read, and touches
 *  nothing else. */
export interface MockupExtract {
  readonly refs: readonly MockupRef[];
  readonly unsupported: readonly { readonly key: string; readonly element: string }[];
  readonly scriptTexts: readonly string[];
  readonly dropped: readonly { readonly element: string; readonly text: string }[];
  /** X2 P6.2: the page's one import map that `readImportMap` accepted, its entries in order with each value's reference
   *  key and the text it was written with; null (or absent, for an extract built by hand) when the page has none, or more
   *  than one, or the one it has is refused. */
  readonly importMap?: {
    readonly text: string; readonly entries: readonly { readonly name: string; readonly value: string; readonly key: string }[];
    /** LIB.2: the map's `integrity` entries as written (`readImportMap`); absent on an extract built by hand. */
    readonly integrity?: readonly (readonly [string, string])[];
  } | null;
  /** Writes each replacement at its reference's site. With `loader` (X2 P6.2, the build's), also: the accepted import map's
   *  text becomes `loader.mapText` (or a new map is the head's first element when the page has none), every refused import
   *  map is removed, `loader.shimText` becomes the head's first script, before all of the page's own, and `loader.helperText`
   *  (interactive pages M2a.3) is prepended after both, so it is the head's very first element: it runs second, after the click
   *  guard in the unchanged prefix, and before the shim and every script of the page. */
  apply(replacements: ReadonlyMap<string, string>, loader?: MockupLoaderWrite): void;
}

/** What the build writes into the page besides its references (X2 P6.2): the import map's text, the fetch shim's text,
 *  each null when there is none to write. Both are built by `scriptJson`, so no page-controlled byte can end their element. */
export interface MockupLoaderWrite {
  readonly mapText: string | null;
  readonly shimText: string | null;
  /** M2a.3: the frame's memory helper (`memoryHelper.ts#memoryHelperScript`), written as the head's first script; null or
   *  absent when the build writes none. */
  readonly helperText?: string | null;
  /** LIB.2: a listed classic script's text, by its `<script src>` reference's key: the element loses its `src`, its
   *  `integrity` and its `crossorigin` and holds the text inline (design §3.2). The text of a listed file that failed is the
   *  empty string: the element fetches nothing and runs nothing (closeout wave 115, the coordinator's ruling on point 1, F5;
   *  a `src` script's own text is never run, so the empty text loses nothing the page ran). It serves a module script too. */
  readonly classic?: ReadonlyMap<string, string>;
  /** LIB.2: the keys of the `<script src>` references the build replaced with a listed module's `data:` URL: each element
   *  loses its `integrity`, which named the address's bytes, not the URL written in its place. */
  readonly unpinned?: ReadonlySet<string>;
  /** Closeout wave 115 (the coordinator's calls 4452 and 4477): the `file` (`ListedFile.file`) of each listed file the build
   *  treats as failed on the page. `apply` removes every SVG `script` `href` or `xlink:href` attribute, and every `link` of any
   *  `rel`, whose address `resolvedFileOf` resolves to one of them, so no `script` or `link` keeps an address that reaches such a
   *  file once its host is confirmed. An image, a font, CSS that is not a `link` and a fetch keep theirs (they cannot run or
   *  preload the file). A removal adds nothing to the frame, so it is charged nothing. */
  readonly blocked?: ReadonlySet<string>;
}

/** A script type the scan reads as JavaScript (X2 P6.2): no type, `module`, or a JavaScript MIME. */
const JS_TYPES: ReadonlySet<string> = new Set(['', 'module', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript']);

const isAsciiSpace = (c: number): boolean => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d || c === 0x0c;

interface SrcsetCandidate { readonly start: number; readonly end: number; readonly url: string }

/** The candidates of a `srcset` value (the HTML parsing rules, in one pass): each URL is a run of non-space characters
 *  (a comma inside it stays), trailing commas are stripped, and the descriptors after it run to the next comma outside
 *  parentheses. A candidate whose descriptors are not a width, a density or a height is dropped and listed. */
export function parseSrcset(text: string): { candidates: SrcsetCandidate[]; dropped: string[] } {
  const candidates: SrcsetCandidate[] = [];
  const dropped: string[] = [];
  const n = text.length;
  let i = 0;
  for (;;) {
    while (i < n && (isAsciiSpace(text.charCodeAt(i)) || text.charCodeAt(i) === 0x2c)) i += 1;
    if (i >= n) break;
    const start = i;
    while (i < n && !isAsciiSpace(text.charCodeAt(i))) i += 1;
    let end = i;
    if (text.charCodeAt(end - 1) === 0x2c) {
      while (end > start && text.charCodeAt(end - 1) === 0x2c) end -= 1;
      if (end > start) candidates.push({ start, end, url: text.slice(start, end) });
      continue;
    }
    let depth = 0;
    let j = i;
    while (j < n) {
      const c = text.charCodeAt(j);
      if (c === 0x28) depth += 1;
      else if (c === 0x29) depth -= 1;
      else if (c === 0x2c && depth <= 0) break;
      j += 1;
    }
    const descriptors = text.slice(i, j).trim();
    if (descriptors === '' || /^\d+(?:\.\d+)?[xwh](?:\s+\d+(?:\.\d+)?[xwh])?$/.test(descriptors)) {
      candidates.push({ start, end, url: text.slice(start, end) });
    } else {
      dropped.push(text.slice(start, j).trim());
    }
    i = j;
  }
  return { candidates, dropped };
}

/** Closeout wave 115: the listed file a `link`'s `href` or an SVG `script`'s `href`/`xlink:href` names, or null. The value is
 *  resolved as a browser resolves it (`new URL` strips the tab, newline and edge-space a browser strips, and resolves a dot
 *  segment), `https` only, and its `#fragment` dropped, as a browser drops it before it requests the file (fix round 2, call
 *  4477); then `listedFileOf`. An HTML `script`'s `src`, an import specifier and a map value are matched by their exact text
 *  instead, as the planner reads them. */
export function resolvedFileOf(value: string): ListedFile | null {
  try {
    const url = new URL(value, 'https://page.invalid/');
    if (url.protocol !== 'https:') return null;
    url.hash = '';
    return listedFileOf(url.href);
  } catch {
    return null;
  }
}

/** The page's references in DOM order (base 5.6.3's element table), without adopting a node into the live document: it
 *  only reads `doc`, and `apply` writes only into that same `doc`. Keys are `r<n>` in discovery order, so the same page
 *  gives the same keys, a clone of it too. `a` and `area` are never references. */
export function extractMockupRefs(doc: Document, page: MockupBase, opts: { readonly refuseMap?: boolean } = {}): MockupExtract {
  const refs: MockupRef[] = [];
  const unsupported: { key: string; element: string }[] = [];
  const scriptTexts: string[] = [];
  const dropped: { element: string; text: string }[] = [];
  const writers: Array<(r: ReadonlyMap<string, string>) => void> = [];
  let seq = 0;
  const nextKey = (): string => {
    const key = `r${seq}`;
    seq += 1;
    return key;
  };
  const add = (raw: string, kind: MockupAssetKind): string => {
    const key = nextKey();
    refs.push({ key, raw, basePath: page, kind, depth: 0 });
    return key;
  };
  // The import maps first (X2 P6.2): a page's one map that `readImportMap` accepts is read; every map of a page with more
  // than one, and a map it refuses, is refused whole, as every map was before this loader. So is a map with a `src`, which
  // the browser registers no map for (fix round 1 of review 4066, A3), and a map whose entries the plan refused
  // (`refuseMap`, D-9152: `planMockupPage`). So is a map inside a `noscript`: the frame runs scripts, so its parser reads a
  // `noscript`'s content as text and the map is no element there; moving it to the head would make it one.
  const typeOf = (el: Element): string => (el.getAttribute('type') ?? '').trim().toLowerCase();
  const maps = [...doc.querySelectorAll('script')].filter((s) => s.namespaceURI === HTML_NS && typeOf(s) === 'importmap');
  const readable = maps.length === 1 && opts.refuseMap !== true && !maps[0]!.hasAttribute('src') && maps[0]!.closest('noscript') === null;
  const read = readable ? readImportMap(maps[0]!.textContent ?? '') : { ok: false as const };
  const accepted = read.ok ? maps[0]! : null;
  const mapEntries = read.ok ? read.entries : [];
  const mapKeys = mapEntries.map(([k]) => k);
  const mapValues = new Map(mapEntries);
  const refusedMaps = maps.filter((m) => m !== accepted);
  let importMap: MockupExtract['importMap'] = null;
  /** LIB.2: each `<script src>` element by its reference's key, for the build's listed writes. */
  const scriptEls = new Map<string, Element>();
  /** Closeout wave 115 (calls 4452 and 4477): the elements the build may need to strip a reference from, by the listed file
   *  their address names (`resolvedFileOf`). An SVG `script`'s `href` or `xlink:href` (the attribute, no row), and a `link` of
   *  any `rel` (the element: a stylesheet link's row stays in the census, any other link is listed as unsupported). They are
   *  removed at `apply` only when the build treats that file as failed (`MockupLoaderWrite.blocked`). */
  const listedAttrs: { readonly attr: Attr; readonly file: ListedFile }[] = [];
  const listedLinks: { readonly el: Element; readonly file: ListedFile }[] = [];
  /** An inline script's text, scanned: its imports (a module's) are rewritten at their sites, its fetch names are rows. It
   *  answers the text the script-text census reads: the script's own, less each listed address it imports (LIB.2), which the
   *  console writes in, so Load external does not offer that address's site for it. */
  const inlineScript = (el: Element, module: boolean): string => {
    const text = el.textContent ?? '';
    const scanned = scriptRefs(scanScript(text), {
      module, inline: true, base: page, page, depth: 1, mapKeys, mapValues, key: () => nextKey(),
    });
    // A script whose text holds `<!--` was parsed through the HTML script escape states, where `<script`, `-->` and the
    // text around them decide where the element ends: a rewrite inside it could move that end when the built page is parsed
    // again, and make markup live that this extraction never saw (review of the P6.2 build, finding 3). Its imports are left
    // as written and reported `html-comment` (their own word, fix round 1 of review 4066, A7); nothing in it is rewritten.
    const escaping = /<!--/.test(text);
    const found = escaping
      ? scanned.refs.map((r, i) => (scanned.sites[i] === null ? r : { ...r, unread: 'html-comment' as const }))
      : scanned.refs;
    const sites = escaping ? scanned.sites.map(() => null) : scanned.sites;
    // The census text drops each listed address the scan read (a `found` row whose `unread` is undefined), since that address
    // has a row of its own: the console writes it in, or, named as the other kind, its row stays `external` and the census
    // offers its host by that row. A static import demoted to `html-comment` has no row of its own read, so its address stays in
    // the text and Load external still offers its host (closeout wave 115, LIB-1 review 1, F4). A literal dynamic import in such
    // a script has no site and keeps its row.
    let census = text;
    for (const r of found) if (r.unread === undefined && listedFileOf(r.raw) !== null) census = census.split(r.raw).join('');
    refs.push(...found);
    const edits = found.map((r, i) => ({ key: r.key, site: sites[i] ?? null })).filter((x) => x.site !== null);
    if (edits.length === 0) return census;
    writers.push((r) => {
      let out = '';
      let at = 0;
      for (const { key, site } of edits) {
        const v = r.get(key);
        if (v === undefined) continue;
        out += text.slice(at, site!.start) + v;
        at = site!.end;
      }
      if (at > 0) el.textContent = out + text.slice(at);
    });
    return census;
  };
  const refuse = (element: string): void => {
    unsupported.push({ key: `u${unsupported.length}`, element });
  };
  /** A whole attribute is the reference. Answers its key, or null when there is no attribute. */
  const attrRef = (attr: Attr | null, kind: MockupAssetKind): string | null => {
    if (attr === null) return null;
    const key = add(attr.value, kind);
    writers.push((r) => {
      const v = r.get(key);
      if (v !== undefined) attr.value = v;
    });
    return key;
  };
  const srcsetRefs = (attr: Attr | null, label: string): void => {
    if (attr === null) return;
    const original = attr.value;
    const { candidates, dropped: bad } = parseSrcset(original);
    for (const text of bad) dropped.push({ element: label, text });
    const keys = candidates.map((c) => add(c.url, 'image'));
    writers.push((r) => {
      let out = '';
      let at = 0;
      let changed = false;
      candidates.forEach((c, i) => {
        const v = r.get(keys[i]!);
        if (v === undefined) return;
        out += original.slice(at, c.start) + v;
        at = c.end;
        changed = true;
      });
      if (changed) attr.value = out + original.slice(at);
    });
  };
  /** CSS text (a style element's, or a style attribute's) is scanned at depth 0 relative to the page. */
  const cssText = (text: string, write: (v: string) => void): void => {
    const tokens = scanCss(text);
    if (tokens.length === 0) return;
    const keys: string[] = [];
    const made = refsFromTokens(tokens, page, 0, () => {
      const key = `r${seq}`;
      seq += 1;
      keys.push(key);
      return key;
    });
    refs.push(...made);
    writers.push((r) => {
      const out = rewriteCss(text, tokens, (i) => r.get(keys[i]!) ?? null);
      if (out !== text) write(out);
    });
  };

  for (const el of doc.querySelectorAll('*')) {
    const name = el.localName;
    if (el.namespaceURI === SVG_NS) {
      if (name === 'image' || name === 'feImage') {
        attrRef(el.getAttributeNode('href'), 'image');
        attrRef(el.getAttributeNodeNS(XLINK_NS, 'href'), 'image');
      } else if (name === 'style') {
        cssText(el.textContent ?? '', (v) => { el.textContent = v; });
      } else if (name === 'script') {
        scriptTexts.push(el.textContent ?? '');
        for (const attr of [el.getAttributeNode('href'), el.getAttributeNodeNS(XLINK_NS, 'href')]) {
          const file = attr === null ? null : resolvedFileOf(attr.value);
          if (attr !== null && file !== null) listedAttrs.push({ attr, file });
        }
      }
    } else if (el.namespaceURI === HTML_NS) {
      const attr = (n: string): Attr | null => el.getAttributeNode(n);
      switch (name) {
        case 'img':
          attrRef(attr('src'), 'image');
          srcsetRefs(attr('srcset'), 'img[srcset]');
          break;
        case 'source':
          if (el.parentElement?.localName === 'picture') srcsetRefs(attr('srcset'), 'source[srcset]');
          else if (attr('src') !== null) refuse('source[src]');
          break;
        case 'video':
          attrRef(attr('poster'), 'image');
          if (attr('src') !== null) refuse('video[src]');
          break;
        case 'audio':
        case 'track':
          if (attr('src') !== null) refuse(`${name}[src]`);
          break;
        case 'input':
          if ((attr('type')?.value ?? '').trim().toLowerCase() === 'image') attrRef(attr('src'), 'image');
          break;
        case 'link': {
          const rel = (attr('rel')?.value ?? '').toLowerCase().split(/[\t\n\f\r ]+/);
          const href = attr('href');
          if (rel.includes('stylesheet')) {
            // A stylesheet link's row is marked as the link's, so the loader can tell that the build removes its element.
            if (attrRef(href, 'css') !== null) refs[refs.length - 1] = { ...refs[refs.length - 1]!, link: true };
          } else {
            refuse('link');
          }
          // Fix round 2 (call 4477): every `link` naming a listed file, whatever its `rel` list holds, is the build's to remove
          // once that file failed on the page.
          const file = href === null ? null : resolvedFileOf(href.value);
          if (file !== null) listedLinks.push({ el, file });
          break;
        }
        case 'script': {
          const type = (attr('type')?.value ?? '').trim().toLowerCase();
          if (type === 'importmap') {
            if (el !== accepted) {
              refuse('script[type=importmap]');
              break;
            }
            const entries = mapEntries.map(([name, value]) => {
              const key = nextKey();
              refs.push({ key, raw: value, basePath: page, kind: 'module', depth: 0, spec: 'map', mapKey: name });
              return { name, value, key };
            });
            importMap = { text: el.textContent ?? '', entries, integrity: read.ok ? read.integrity : [] };
          } else if (attr('src') !== null) {
            const key = attrRef(attr('src'), type === 'module' ? 'module' : 'script');
            if (key !== null) scriptEls.set(key, el);
          } else {
            scriptTexts.push(JS_TYPES.has(type) ? inlineScript(el, type === 'module') : el.textContent ?? '');
          }
          break;
        }
        case 'style':
          cssText(el.textContent ?? '', (v) => { el.textContent = v; });
          break;
        case 'iframe':
        case 'frame':
        case 'object':
        case 'embed':
        case 'base':
          refuse(name);
          break;
        case 'form':
          if (attr('action') !== null) refuse('form[action]');
          break;
        case 'meta':
          if ((attr('http-equiv')?.value ?? '').trim().toLowerCase() === 'refresh') refuse('meta[http-equiv=refresh]');
          break;
        default:
          break;
      }
    }
    const style = el.getAttributeNode('style');
    if (style !== null) cssText(style.value, (v) => { style.value = v; });
  }
  return {
    refs, unsupported, scriptTexts, dropped, importMap,
    apply(replacements, loader) {
      for (const write of writers) write(replacements);
      if (loader === undefined) return;
      for (const [key, text] of loader.classic ?? []) {
        const el = scriptEls.get(key);
        if (el === undefined) continue;
        el.removeAttribute('src');
        el.removeAttribute('integrity');
        el.removeAttribute('crossorigin');
        el.textContent = text;
      }
      for (const key of loader.unpinned ?? []) scriptEls.get(key)?.removeAttribute('integrity');
      // A listed file that failed on the page (calls 4452 and 4477): no SVG `script` attribute and no `link` names it.
      const blocked = loader.blocked;
      if (blocked !== undefined && blocked.size > 0) {
        for (const { attr, file } of listedAttrs) if (blocked.has(file.file)) attr.ownerElement?.removeAttributeNode(attr);
        for (const { el, file } of listedLinks) if (blocked.has(file.file)) el.remove();
      }
      for (const m of refusedMaps) m.remove();
      const head = doc.head ?? doc.documentElement;
      // The page's own map is moved to the head's start, ahead of every module script: a map after a module script, or in
      // the body, is one the browser may not register, and the build's names would then resolve nowhere (fix round 1 of
      // review 4066, A5: moved rather than refused, the smaller change). Only the shim goes before it.
      if (accepted !== null) head.prepend(accepted);
      if (loader.mapText !== null) {
        if (accepted !== null) {
          accepted.textContent = loader.mapText;
        } else {
          const el = doc.createElement('script');
          el.setAttribute('type', 'importmap');
          el.textContent = loader.mapText;
          head.prepend(el);
        }
      }
      if (loader.shimText !== null) {
        const el = doc.createElement('script');
        el.textContent = loader.shimText;
        head.prepend(el);
      }
      if (loader.helperText !== undefined && loader.helperText !== null) {
        const el = doc.createElement('script');
        el.textContent = loader.helperText;
        head.prepend(el);
      }
    },
  };
}

/** One attempt's references and their plan (X2 P6.2, D-9152): the page extracted and planned; when the plan refuses the
 *  page's import map whole (`importMapRefusedBy`), the page extracted again with the map refused, as an unreadable map is
 *  (listed, removed from the built page, its names unmapped), planned again, and marked `importMapRefused` so the build and
 *  Export extract it the same way. Throws what `planMockupAssets` throws. */
export function planMockupPage(doc: Document, page: MockupBase, ctx: MockupContext): { readonly extract: MockupExtract; readonly plan: MockupAssetPlan } {
  const extract = extractMockupRefs(doc, page);
  const plan = planMockupAssets(extract.refs, ctx);
  if (!importMapRefusedBy(plan.rows)) return { extract, plan };
  const refused = extractMockupRefs(doc, page, { refuseMap: true });
  return { extract: refused, plan: { ...planMockupAssets(refused.refs, ctx), importMapRefused: true } };
}

// ---------------------------------------------------------------------------------------------------------------
// The reader adapter
// ---------------------------------------------------------------------------------------------------------------
/** A not-ok answer as the failure word the Docs loaders gave: a docs failure body's `failure`, else the client slot's
 *  word (`auth` for a 401, `unreachable`, `no-docs-route`, `unexpected-response`). Whole: never folded into `missing`. */
const failureWord = (a: DocsNotOk): string => (a.s === 'failed' ? a.body.failure : a.s);

/** A range read's failure as one word: the server's or the client's own answer as `failureWord` gives it, else
 *  `range-<kind>` (`range-frame-digest`, `range-no-digest`, ...), kept whole. */
const rangeFailureWord = (why: RangeReadFailure): string => (why.kind === 'answer' ? failureWord(why.answer) : `range-${why.kind}`);

/** The loader's port over the existing Docs loaders and the screen's queue. A raster path reads through
 *  `loaders.raster`, every other through `loaders.file` with `showBytes`; each read is one queued job and one loader
 *  call, with the queue's own signal. It never relists, retries or replans, and holds no admission policy. */
export function mockupAssetReader(
  project: string, loaders: Pick<DocsLoaders, 'file' | 'raster' | 'range'>, queue: FetchQueue,
): MockupAssetReader {
  return {
    read: (pin, signal, range) => queue.run(async (jobSignal): Promise<MockupReadAnswer> => {
      if (range !== undefined) {
        // X2 P6.2: a fetched sibling above its class cap, through the range seam (spec 4.3): every frame and the whole read
        // checked against their digests. Loaders with no range seam answer `range-unavailable`, and nothing is read.
        if (loaders.range === undefined) return { kind: 'failed', failure: 'range-unavailable' };
        const r = await readRange(loaders.range, { project, pin, range: range.pin, size: range.size }, { signal: jobSignal, onProgress: () => {} });
        return r.ok ? { kind: 'ok', bytes: r.bytes } : { kind: 'failed', failure: rangeFailureWord(r.why) };
      }
      if (contentClass(pin.path) === 'raster') {
        const a = await loaders.raster(project, pin, jobSignal);
        return a.s === 'ok' ? { kind: 'ok', bytes: a.value.bytes } : { kind: 'failed', failure: failureWord(a) };
      }
      const a = await loaders.file(project, pin, jobSignal);
      if (a.s !== 'ok') return { kind: 'failed', failure: failureWord(a) };
      const bytes = showBytes(a.value.show);
      return bytes === null ? { kind: 'failed', failure: 'malformed-answer' } : { kind: 'ok', bytes };
    }, signal),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The loader
// ---------------------------------------------------------------------------------------------------------------
/** The identity of the file a reference reads: its resolved `<section>/<path>`. Within one attempt's context a path has
 *  exactly one pin, so this is the planner's own dedupe identity without asking the pin rule again. An admitted row's
 *  reference always resolves to a docs file. */
function unitKeyOf(ref: MockupRef): string {
  const slash = ref.basePath.indexOf('/');
  const r = resolveDocRef({ section: ref.basePath.slice(0, slash) as DocSectionSlug, path: ref.basePath.slice(slash + 1) }, ref.raw);
  if (r.kind !== 'doc') throw new Error(`mockup loader: '${ref.raw}' is not a docs file`);
  return `${r.section}/${r.path}`;
}

/** One admitted pin, read once: `limit` is the most bytes its reply may hold (its reservation, and never past its
 *  class cap). */
interface Unit {
  readonly key: string;
  readonly pin: DocPin;
  readonly ref: MockupRef;
  readonly kind: MockupAssetKind;
  readonly mime: string;
  readonly limit: number;
  /** X2 P6.2: read through the range seam, `limit` being the listed size. */
  readonly range: DocsRangePin | undefined;
  done: boolean;
}

/** The kinds whose bytes name further references: a stylesheet's, and (X2 P6.2) a module's imports and a script's fetch
 *  names. */
const isParent = (kind: MockupAssetKind): boolean => kind === 'css' || kind === 'module' || kind === 'script';

/** The import map keys a plan's rows carry (X2 P6.2): the page's own map's entries, each a `map` reference. */
const mapKeysOf = (rows: readonly MockupAssetRow[]): string[] =>
  rows.flatMap((r) => (r.ref.mapKey === undefined ? [] : [r.ref.mapKey]));

/** Each of those keys' values as written (LIB.2: an import through a prefix key names the address the value starts). */
const mapValuesOf = (rows: readonly MockupAssetRow[]): ReadonlyMap<string, string> =>
  new Map(rows.flatMap((r): [string, string][] => (r.ref.mapKey === undefined ? [] : [[r.ref.mapKey, r.ref.raw]])));

/** What a completed parent's bytes name: a stylesheet's references, or a script's (X2 P6.2). The same call the build makes,
 *  so the keys agree. */
function childRefsOf(
  parent: Unit, bytes: Uint8Array, page: MockupBase, mapKeys: readonly string[], mapValues: ReadonlyMap<string, string>,
): MockupRef[] {
  return parent.kind === 'css' ? scanCssBytesRefs(bytes, parent.ref).refs : scriptChildRefs(bytes, parent.ref, page, mapKeys, mapValues).refs;
}

// ---------------------------------------------------------------------------------------------------------------
// The listed libraries (interactive pages plan, LIB.2; design 2026-12-04 §3.2 and §3.3)
// ---------------------------------------------------------------------------------------------------------------
/** The console's own reader of a listed file: its lazy chunk and its pinned digest (`libraryAssets.ts`). */
export const MOCKUP_LISTED_READER: MockupListedReader = { text: loadListedFile, digest: listedDigest };

/** What one listed file came to: its checked text, or why there is none. */
type ListedLoad = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly why: 'digest' | 'load' };

/** The lowercase hex SHA-256 of `text` as UTF-8, or null where this origin has no `crypto.subtle` (not a secure context). */
async function sha256Hex(text: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle === undefined) return null;
  const d = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(text)));
  let s = '';
  for (const x of d) s += x.toString(16).padStart(2, '0');
  return s;
}

/** One listed file read through `reader` and checked: its text only when the text's SHA-256 equals the digest the reader
 *  names. A chunk or a digest that cannot be read is `load`; a text that does not match, or an origin that cannot hash, is
 *  `digest`. Nothing unchecked is ever answered. */
async function checkedListedText(file: ListedFile, reader: MockupListedReader): Promise<ListedLoad> {
  let text: string;
  let want: string;
  try {
    [text, want] = await Promise.all([reader.text(file), reader.digest(file)]);
  } catch {
    return { ok: false, why: 'load' };
  }
  const got = await sha256Hex(text);
  return got !== null && got === want.toLowerCase() ? { ok: true, text } : { ok: false, why: 'digest' };
}

/** The listed files a listed module's checked text imports (`listedImportOf` over `listedImportSites`), each once. */
function listedImportsOf(file: ListedFile, text: string): ListedFile[] {
  if (file.kind !== 'module') return [];
  const out: ListedFile[] = [];
  for (const s of listedImportSites(text)) {
    const dep = listedImportOf(file, s.raw);
    if (dep !== null && !out.includes(dep)) out.push(dep);
  }
  return out;
}

/** The word the load's end hands `now`. It reaches no row: the end comes only once every unit has settled. */
const NONE_OPEN = 'none-open';

/** A load in flight (`startMockupLoad`): its end, and the load as it stands at any moment. */
export interface MockupLoad {
  /** The load's end: the plan with its failures kept as rows (`loadMockupAssets` answers exactly this). */
  readonly result: Promise<MockupAssetResult>;
  /** The load as it stands now, leaving it running: every row whose read completed as the end would answer it (its bytes
   *  in `assets`), and every admitted row whose read has not completed `failed` with `failure`. A stylesheet that
   *  completed while an earlier one is still loading is `inline`, but its own references are not rows yet (they are fed
   *  in row order, after every earlier stylesheet's), so the answer holds none of them: the snapshot neutralises each and
   *  lists it as left out (review 2372 M-d). Export reads it at its deadline (base decision 3 and section 4.17: wait up to
   *  `DOCS_EXPORT_IMAGE_WAIT_MS`, then placeholders for what is still loading; review 2361 F2). `assets` is a copy, so a
   *  read that completes later never reaches an answer given. */
  now(failure: string): MockupAssetResult;
}

/** The load's end alone, `startMockupLoad(plan, reader, signal).result`, under `startMockupLoad`'s contract. Its callers
 *  are tests now: the viewer starts the load itself, to hand Export `now` (review 2361 F2). It stays because C1's recorded
 *  mutation rows and tests address the loader by this name (`mockup-load.test.ts`, `mockup-css.test.ts`,
 *  `mockup-policy.test.ts`, the snapshot's tests and both mockup browser files), and their evidence stands as recorded
 *  (review 2372 M-b). */
export function loadMockupAssets(
  plan: MockupAssetPlan, reader: MockupAssetReader, signal: AbortSignal, listedReader: MockupListedReader = MOCKUP_LISTED_READER,
): Promise<MockupAssetResult> {
  return startMockupLoad(plan, reader, signal, listedReader).result;
}

/** Reads each admitted unique pin of `plan` once, at most `DOCS_PWA_FETCH_CONCURRENCY` in flight, in row order, and
 *  answers the plan with its failures kept as rows. A completed stylesheet's references (the real `scanCssRefs`) are
 *  fed to `extendMockupAssetPlan` in DETERMINISTIC order: parents in row order, each parent's references in token
 *  order, a parent that completes early held until every earlier parent has been fed, never in reply-completion order.
 *  Newly admitted rows are read in turn. Reservations never shrink: a smaller reply, a failed read and a duplicate
 *  return nothing to the budget. A reply longer than its limit is `failed` `size-mismatch` and never in `assets`;
 *  `actualBytes` adds every completed unique reply, a refused overflow included. A duplicate pin (root and CSS, failed
 *  or not) is read once. On `signal` abort it starts no further read and its `result` rejects with the signal's reason.
 *  It never relists, retries or replans (D-8660): a moved or unknown-commit word is just that row's failure. It answers
 *  the load's end (`result`) and `now`, the load as it stands (`MockupLoad`): `now` only reads the state the load keeps
 *  anyway, and changes nothing in it.
 *
 *  LIB.2: each listed file a `listed` row names is read once through `listedReader`, beside the Docs reads and outside their
 *  queue (a chunk of the console's own, never the network's), and checked against its digest; so is each listed file a
 *  checked module imports. The load ends only once every one has settled. A row whose file, or a file it imports, did not
 *  check is `listed-failed` with that file's word; one still being read when `now` is asked is `listed-failed:'load'`. */
export function startMockupLoad(
  plan: MockupAssetPlan, reader: MockupAssetReader, signal: AbortSignal, listedReader: MockupListedReader = MOCKUP_LISTED_READER,
): MockupLoad {
  const project = plan.context.project;
  let current = plan;
  const units: Unit[] = [];
  const byKey = new Map<string, Unit>();
  const cssUnits: Unit[] = []; // every parent (a stylesheet, a module, a script), in row order
  const sheets = new Map<Unit, Uint8Array<ArrayBuffer>>(); // a completed parent's bytes
  const page: MockupBase = `${plan.context.pin.section}/${plan.context.pin.path}`;
  const mapKeys = mapKeysOf(plan.rows);
  const mapValues = mapValuesOf(plan.rows);
  const assets = new Map<string, { mime: string; bytes: Uint8Array<ArrayBuffer> }>();
  const failed = new Map<string, string>();
  let actualBytes = 0;
  let seen = 0;
  // LIB.2: each listed file by its `file`: undefined while it is read, then what it came to; and what it imports.
  const listed = new Map<string, ListedLoad | undefined>();
  const listedDeps = new Map<string, readonly ListedFile[]>();
  let listedOpen = 0;
  let wake = (): void => {};

  /** What a listed file comes to with every file it imports: the first failure met, `pending` while any is still read. */
  const listedOutcome = (file: ListedFile, path: Set<string> = new Set()): 'ok' | 'pending' | 'digest' | 'load' => {
    if (path.has(file.file)) return 'ok';
    const own = listed.get(file.file);
    if (own === undefined) return 'pending';
    if (!own.ok) return own.why;
    path.add(file.file);
    let out: 'ok' | 'pending' | 'digest' | 'load' = 'ok';
    for (const dep of listedDeps.get(file.file) ?? []) {
      const d = listedOutcome(dep, path);
      if (d === 'digest' || d === 'load') return d;
      if (d === 'pending') out = 'pending';
    }
    path.delete(file.file);
    return out;
  };
  /** Starts reading `file` once; a checked module's own imports are read in turn. */
  const wantListed = (file: ListedFile): void => {
    if (listed.has(file.file)) return;
    listed.set(file.file, undefined);
    listedOpen += 1;
    checkedListedText(file, listedReader).then((answer) => {
      listed.set(file.file, answer);
      if (answer.ok) {
        const deps = listedImportsOf(file, answer.text);
        listedDeps.set(file.file, deps);
        for (const dep of deps) wantListed(dep);
      }
      listedOpen -= 1;
      wake();
    }, () => {
      listed.set(file.file, { ok: false, why: 'load' });
      listedOpen -= 1;
      wake();
    });
  };

  const now = (failure: string): MockupAssetResult => {
    const rows: MockupAssetRow[] = current.rows.map((row) => {
      if (row.verdict.v === 'listed') {
        const outcome = listedOutcome(row.verdict.file);
        if (outcome === 'ok') return row;
        return { ...row, verdict: { v: 'listed-failed', file: row.verdict.file, why: outcome === 'pending' ? 'load' : outcome } };
      }
      // Closeout wave 115 (calls 4452 and 4477): an `external` row naming a listed file that the loader read and that did not
      // check reads `listed-failed` exactly when the build removes or nulls its reference: a script or module reference of the
      // other kind (its `src` is emptied, its specifier nulled, its map entry dropped), matched by exact text, and a stylesheet
      // link, resolved as `resolvedFileOf` resolves it (its element is removed). Load external then does not offer it. Any other
      // row (an image, CSS that is not a link, a font, a fetch) keeps its element and stays `external`, as does a row of a file
      // the loader never read or one that checked.
      if (row.verdict.v === 'external') {
        const { ref } = row;
        const file = ref.link === true ? resolvedFileOf(ref.raw) : ref.kind === 'script' || ref.kind === 'module' ? listedFileOf(ref.raw) : null;
        if (file === null || !listed.has(file.file)) return row;
        const outcome = listedOutcome(file);
        if (outcome === 'ok') return row;
        return { ...row, verdict: { v: 'listed-failed', file, why: outcome === 'pending' ? 'load' : outcome } };
      }
      if (row.verdict.v !== 'inline' || row.size === null) return row;
      const unit = byKey.get(unitKeyOf(row.ref));
      const word = unit === undefined || !unit.done ? failure : failed.get(unit.key);
      return word === undefined ? row : { ...row, verdict: { v: 'failed', failure: word } };
    });
    const texts = new Map<string, string>();
    // Closeout wave 115 (call 4452): every listed file read here that did not check, or is still being read, a file a page's
    // reference imports included, so the build strips an attribute or a preload naming it as it does one of a failed row's file.
    const failedListed = new Set<string>();
    for (const [file, answer] of listed) {
      if (answer?.ok === true) texts.set(file, answer.text);
      else failedListed.add(file);
    }
    return { plan: { ...current, rows }, actualBytes, assets: new Map(assets), listed: texts, failedListed };
  };
  if (signal.aborted) return { result: Promise.reject(signal.reason), now };

  /** New units from the rows added since the last look: the first admitted row of each file defines it. */
  const absorb = (): void => {
    for (; seen < current.rows.length; seen += 1) {
      const row = current.rows[seen]!;
      if (row.verdict.v === 'listed') wantListed(row.verdict.file);
      if (row.verdict.v !== 'inline' || row.size === null) continue;
      const key = unitKeyOf(row.ref);
      if (byKey.has(key)) continue;
      const range = row.verdict.range;
      const unit: Unit = {
        key, pin: row.verdict.pin, ref: row.ref, kind: row.verdict.kind, mime: row.verdict.mime,
        limit: range !== undefined ? row.size.bytes : Math.min(row.size.bytes, DOCS_CLASS_CAP[contentClass(row.verdict.pin.path)]),
        range, done: false,
      };
      byKey.set(key, unit);
      units.push(unit);
      if (isParent(unit.kind)) cssUnits.push(unit);
    }
  };
  try {
    absorb();
  } catch (err) {
    return { result: Promise.reject(err), now };
  }

  const result = new Promise<MockupAssetResult>((resolve, reject) => {
    let next = 0;
    let inflight = 0;
    let cursor = 0;
    let over = false;
    const onAbort = (): void => stop(signal.reason);
    const stop = (err: unknown): void => {
      if (over) return;
      over = true;
      signal.removeEventListener('abort', onAbort);
      reject(err);
    };
    signal.addEventListener('abort', onAbort, { once: true });

    /** Feeds each completed stylesheet's references to the plan, in parent row order. */
    const feed = (): void => {
      while (cursor < cssUnits.length && cssUnits[cursor]!.done) {
        const bytes = sheets.get(cssUnits[cursor]!);
        const parent = cssUnits[cursor]!;
        cursor += 1;
        if (bytes === undefined) continue;
        const refs = childRefsOf(parent, bytes, page, mapKeys, mapValues);
        if (refs.length === 0) continue;
        current = extendMockupAssetPlan(current, refs);
        absorb();
      }
    };

    const settle = (unit: Unit, answer: MockupReadAnswer): void => {
      unit.done = true;
      if (answer.kind === 'failed') {
        failed.set(unit.key, answer.failure);
        return;
      }
      actualBytes += answer.bytes.byteLength;
      if (answer.bytes.byteLength > unit.limit) {
        failed.set(unit.key, 'size-mismatch');
        return;
      }
      assets.set(docsApi.file(project, unit.pin), { mime: unit.mime, bytes: answer.bytes });
      if (isParent(unit.kind)) sheets.set(unit, answer.bytes);
    };

    /** The load's end. It comes only once every unit has settled (none in flight, none left to start, every stylesheet
     *  fed), so the load as it stands IS the end, and one rule, `now`'s, decides every row (review 2372 M-c). */
    const finish = (): void => {
      over = true;
      signal.removeEventListener('abort', onAbort);
      resolve(now(NONE_OPEN));
    };

    const start = (unit: Unit): void => {
      inflight += 1;
      let pending: Promise<MockupReadAnswer>;
      try {
        pending = unit.range === undefined
          ? reader.read(unit.pin, signal)
          : reader.read(unit.pin, signal, { pin: unit.range, size: unit.limit });
      } catch (err) {
        inflight -= 1;
        stop(err);
        return;
      }
      pending.then((answer) => {
        inflight -= 1;
        if (over) return;
        settle(unit, answer);
        pump();
      }, (err: unknown) => {
        inflight -= 1;
        stop(err);
      });
    };

    const pump = (): void => {
      if (over) return;
      try {
        feed();
        while (!over && !signal.aborted && inflight < DOCS_PWA_FETCH_CONCURRENCY && next < units.length) {
          start(units[next]!);
          next += 1;
        }
        if (!over && inflight === 0 && next >= units.length && cursor >= cssUnits.length && listedOpen === 0) finish();
      } catch (err) {
        stop(err);
      }
    };
    wake = pump;
    pump();
  });
  return { result, now };
}

// ---------------------------------------------------------------------------------------------------------------
// The srcdoc build
// ---------------------------------------------------------------------------------------------------------------
/** Bytes as base64, in chunks small enough to spread into `String.fromCharCode` (`DocImage` keeps its own private copy
 *  of this loop; it is not exported from there). */
export function base64Of(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** What the build answers: the page, with the plan as the output cap and the depth limit left it, or a refusal when the page alone is over the
 *  cap. `plan` is `assets.plan` with the same context object and `reservedBytes`; a use the cap kept out has its verdict
 *  replaced by `skipped:'over-budget'` with its size basis kept (it was admitted). On a refusal there is no page at all:
 *  `chars` is the length the page has with every reference as written, `cap` is `MOCKUP_MAX_SRCDOC_CHARS`, and every
 *  loaded use is skipped (D-8662).
 *
 *  THE RULE, once: after the build every loaded row agrees with the page. `inline` means its `data:` URL is in the page at
 *  least once. `skipped:'over-budget'` means the cut kept it out. `unsupported:'css-depth'` means no use within
 *  `MOCKUP_MAX_CSS_DEPTH` reached it (a file first met shallow and also deep: the deep reference stays as written). The
 *  cut's word is applied first; the depth word goes to the rows the cut did not touch. Each keeps its size basis. */
export type MockupBuild =
  | { readonly ok: true; readonly page: string; readonly plan: MockupAssetPlan }
  | { readonly ok: false; readonly why: 'too-large'; readonly chars: number; readonly cap: number; readonly plan: MockupAssetPlan };

/** A row whose verdict is `inline`. */
type InlineRow = MockupAssetRow & { readonly verdict: Extract<MockupAssetRow['verdict'], { v: 'inline' }> };

/** `plan` with each loaded row whose key is in `skipped` turned to `skipped:'over-budget'` and each whose key is in
 *  `tooDeep` turned to `unsupported:'css-depth'`, a size basis kept in both (the row was admitted); the context and
 *  `reservedBytes` are the plan's own. */
function withVerdicts(
  plan: MockupAssetPlan, skipped: ReadonlySet<string>, tooDeep: ReadonlySet<string>, cycles: ReadonlySet<string> = new Set(),
  listed: { readonly written: ReadonlySet<string>; readonly missing: ReadonlySet<string> } | null = null,
): MockupAssetPlan {
  const rows = plan.rows.map((row): MockupAssetRow => {
    // F5: a failed listed file's block the cap cannot hold is the cut's, as a listed row's write is.
    if (row.verdict.v === 'listed-failed') return listed !== null && skipped.has(row.ref.key) ? { ...row, verdict: { v: 'skipped', why: 'over-budget' } } : row;
    if (row.verdict.v === 'listed') {
      // LIB.2: a listed row the cut kept out is `skipped:'over-budget'` (review 5052's F3); one whose text the result does
      // not hold is `listed-failed:'load'`; one no use reached (its module was never written) is past the module graph's depth.
      if (listed === null || listed.written.has(row.ref.key)) return row;
      if (skipped.has(row.ref.key)) return { ...row, verdict: { v: 'skipped', why: 'over-budget' } };
      if (listed.missing.has(row.ref.key)) return { ...row, verdict: { v: 'listed-failed', file: row.verdict.file, why: 'load' } };
      return { ...row, verdict: { v: 'unsupported', why: 'module-depth' } };
    }
    if (row.verdict.v !== 'inline') return row;
    if (skipped.has(row.ref.key)) return { ...row, verdict: { v: 'skipped', why: 'over-budget' } };
    // X2 P6.2: an import that closes a cycle is left as written and reported; a module or fetch name no use reached is past
    // the module graph's depth, never the stylesheet one's.
    if (cycles.has(row.ref.key)) return { ...row, verdict: { v: 'unsupported', why: 'cycle' } };
    if (!tooDeep.has(row.ref.key)) return row;
    const graph = (row.ref.kind === 'module' && row.ref.spec !== undefined) || row.ref.kind === 'fetch';
    return { ...row, verdict: { v: 'unsupported', why: graph ? 'module-depth' : 'css-depth' } };
  });
  return { ...plan, rows };
}

/** The prefix of the import map names the build gives each imported module (X2 P6.2): `#mockup/<n>`, a bare name, which
 *  only the import map resolves. A name the page's own map already uses is skipped. */
export const MOCKUP_MODULE_ID_PREFIX = '#mockup/';

/** `bytes` with each site `replacement(index)` names replaced by that ASCII text, every other byte kept. */
function spliceBytes(
  bytes: Uint8Array<ArrayBuffer>, sites: readonly (ScriptString | null)[], replacement: (index: number) => string | null,
): Uint8Array<ArrayBuffer> {
  const tokens = sites.flatMap((s, i) => (s === null ? [] : [{ s, i }]));
  return rewriteCssBytes(bytes, tokens.map((t) => ({ start: t.s.start, end: t.s.end, raw: t.s.raw, kind: 'image' as const })), (j) => replacement(tokens[j]!.i));
}

/** The page's bytes for the frame (base 5.6.2 step 6): `metaFor(csp)`, then the click guard, then the doctype, then
 *  the document's own markup. It clones `doc` (never mutated), re-runs the extractor on the clone to find each
 *  reference's site by key, replaces each inline asset's reference with `data:<table MIME>;base64,...`, and leaves
 *  every other reference untouched: the CSP is the wall. The MIME is the row's, from the extension table, never a
 *  response's. The bytes depend on `scripted` in one way only (the sandbox carries the mode, base 5.6.5): given a `memory`
 *  opening on a SCRIPTED build, the page's head starts with the frame's helper and its seed (`memoryHelper.ts`, interactive
 *  pages M2a.3), charged in the base below beside the head and the body, before any use; a static build given an opening, and
 *  any build given none, write no helper.
 *
 *  Three bounds hold the output. (1) NESTING: a stylesheet used at depth d inlines its own references only while
 *  d + 1 <= `MOCKUP_MAX_CSS_DEPTH`, d being the depth of THIS use down the chain from the page (not the depth the planner
 *  first met the file at), and a result built with every reference inlined is remembered by (file, depth). (2) THE CAP:
 *  the final string is never longer than `MOCKUP_MAX_SRCDOC_CHARS`, whatever grew it (repeated uses, nested re-encoding,
 *  attribute escaping). The page with nothing inlined is the starting length; uses are decided depth-first in document
 *  order, then each stylesheet's token order; a use costs the length of its `data:` URL less the reference text it
 *  replaces (never less than the true growth, because serialization only escapes more); a stylesheet's children are
 *  decided first, inside its own text, then the stylesheet's own URL (which already holds them) is decided as one use, so
 *  a child is never counted twice; THE CUT: uses are inlined while the output fits, and at the FIRST use that does not
 *  fit, that use and EVERY later use stay as written and their rows are `skipped:'over-budget'` (a stylesheet's
 *  references with it, unless an earlier use inlined them); nothing after the cut is tried, a smaller use included, and
 *  exactly the cap is admitted. A stylesheet is decided after its references, so one cut inside it cuts it too. Its
 *  cheapest possible URL is checked before any build, and its built URL is remembered by (file, depth). (3) A page that is over the cap with nothing inlined is refused, typed, with no page. */
export function buildMockupSrcdoc(
  doc: Document, assets: MockupAssetResult, extra: readonly HttpsOrigin[], scripted: boolean, memory?: MemoryOpening,
): MockupBuild {
  const cap = MOCKUP_MAX_SRCDOC_CHARS;
  const { plan } = assets;
  // LIB.3: a page whose plan holds a listed three.js row runs under the three.js builder (`connect-src data: blob:`); every
  // other page keeps `mockupCsp`. Decided from the plan the build was given, before any use is charged, so the head's length
  // is known first; a three.js row the cap later cuts leaves the policy widened by that one directive, which names no origin.
  const withThree = plan.rows.some((r) => r.verdict.v === 'listed' && r.verdict.file.library === 'three');
  const head = metaFor((withThree ? mockupCspWithThree : mockupCsp)(extra)) + MOCKUP_CLICK_GUARD + '<!doctype html>';
  const { section, path } = plan.context.pin;
  const clone = doc.cloneNode(true) as Document;
  const extract = extractMockupRefs(clone, `${section}/${path}`, { refuseMap: plan.importMapRefused === true });
  const body = clone.documentElement.outerHTML;

  const rowByKey = new Map<string, MockupAssetRow>(plan.rows.map((r) => [r.ref.key, r]));
  const first = new Map<string, MockupAssetRow>();
  for (const row of plan.rows) {
    if (row.verdict.v !== 'inline' || row.size === null) continue;
    const key = unitKeyOf(row.ref);
    if (!first.has(key)) first.set(key, row);
  }
  const assetOf = (fileKey: string): { row: InlineRow; bytes: Uint8Array<ArrayBuffer> } | null => {
    const row = first.get(fileKey);
    if (row === undefined || row.verdict.v !== 'inline') return null;
    const asset = assets.assets.get(docsApi.file(plan.context.project, row.verdict.pin));
    return asset === undefined ? null : { row: row as InlineRow, bytes: asset.bytes };
  };

  // X2 P6.2: the module graph, the import map and the fetch shim. The page's own map, when one is accepted, is charged now
  // for what writing it back as `scriptJson` adds; a new map is charged at its first name.
  const pageBase: MockupBase = `${section}/${path}`;
  const mapKeys = mapKeysOf(plan.rows);
  const mapValues = mapValuesOf(plan.rows);
  const pageMap = extract.importMap ?? null;
  const pageIntegrity = pageMap?.integrity ?? [];
  const NEW_MAP_CHARS = `<script type="importmap">${scriptJson({ imports: {} })}</script>`.length;
  const pageMapCharge = pageMap === null ? 0
    : Math.max(0, scriptJson({
      imports: Object.fromEntries(pageMap.entries.map((e) => [e.name, e.value])),
      ...(pageIntegrity.length === 0 ? {} : { integrity: Object.fromEntries(pageIntegrity) }),
    }).length - pageMap.text.length);

  // M2a.3 (review 5052's F3): the helper and its seed are charged here, in the base, whole: a page whose base with them passes
  // the cap is `too-large`, and a seed is never cut. The helper is one script element, so its own tags are charged too.
  // Nothing reserves the helper's room (carried finding 13 of wave M2b): a build with no helper may use the whole cap, so a page
  // within the helper's characters of the cap builds static and is `too-large` once its scripts run with an opening, which the
  // walls view shows as its page-cap sentence. Reserving it on every build would shrink the cap LIB-2 measured for every page.
  const helperText = scripted && memory !== undefined ? memoryHelperScript(memory) : null;
  const helperCharge = helperText === null ? 0 : helperText.length + MEMORY_HELPER_TAG_CHARS;

  // The page alone, every reference as written, against the cap: over it nothing can be built.
  const baseChars = head.length + body.length + pageMapCharge + helperCharge;
  if (baseChars > cap) {
    const loaded = new Set<string>();
    for (const row of plan.rows) {
      if ((row.verdict.v === 'inline' && assetOf(unitKeyOf(row.ref)) !== null) || row.verdict.v === 'listed') loaded.add(row.ref.key);
    }
    return {
      ok: false, why: 'too-large', chars: baseChars, cap,
      plan: withVerdicts(plan, loaded, new Set(), new Set(), { written: new Set(), missing: new Set() }),
    };
  }

  let total = baseChars;
  let cut = false; // the first use that does not fit sets this: from then on nothing is inlined
  const log: string[] = []; // keys of the uses admitted, cut back when an enclosing stylesheet does not fit
  const skipped = new Set<string>();
  const plain = new Map<string, string>(); // a non-stylesheet file's data URL
  const full = new Map<string, string>(); // (file, depth) -> a stylesheet's URL, built with every reference inlined
  const below = new Map<string, string[]>(); // (file, depth) -> the keys of every reference under a stylesheet used there

  const urlLength = (mime: string, byteLength: number): number => `data:${mime};base64,`.length + 4 * Math.ceil(byteLength / 3);
  const dataUrl = (mime: string, bytes: Uint8Array): string => `data:${mime};base64,${base64Of(bytes)}`;
  const childRow = (r: MockupRef): MockupAssetRow | undefined => {
    const row = rowByKey.get(r.key);
    return row !== undefined && row.verdict.v === 'inline' && assetOf(unitKeyOf(row.ref)) !== null ? row : undefined;
  };
  /** A loaded module's imports, as the loader found them (the same call, so the keys agree), with their sites: scanned ONCE
   *  per file for the whole build, so neither the cut's walks below each refused root nor the bottom-up build scans a file
   *  twice (fix round 1 of review 4066, F1). */
  const scanned = new Map<string, ReturnType<typeof scriptChildRefs>>();
  const importsOf = (fileKey: string, loaded: { row: InlineRow; bytes: Uint8Array<ArrayBuffer> }): ReturnType<typeof scriptChildRefs> => {
    const known = scanned.get(fileKey);
    if (known !== undefined) return known;
    const found = scriptChildRefs(loaded.bytes, loaded.row.ref, pageBase, mapKeys, mapValues);
    scanned.set(fileKey, found);
    return found;
  };
  /** The keys of every loaded reference below a stylesheet used at `depth`, to the depth the build nests to; for a module,
   *  every loaded module below it in the graph. */
  const keysBelow = (fileKey: string, depth: number): string[] => {
    const at = `${fileKey}@${depth}`;
    const known = below.get(at);
    if (known !== undefined) return known;
    const out: string[] = [];
    below.set(at, out);
    const loaded = assetOf(fileKey);
    if (loaded !== null && loaded.row.verdict.kind === 'module') {
      for (const k of graphKeysBelow(fileKey, (file) => {
        const at = assetOf(file);
        if (at === null || at.row.verdict.kind !== 'module') return [];
        return importsOf(file, at).refs.flatMap((ref): [string, string][] => {
          const child = childRow(ref);
          return child !== undefined && child.verdict.v === 'inline' && child.verdict.kind === 'module' ? [[child.ref.key, unitKeyOf(child.ref)]] : [];
        });
      })) out.push(k);
    } else if (loaded !== null && loaded.row.verdict.kind === 'css' && depth + 1 <= MOCKUP_MAX_CSS_DEPTH) {
      for (const ref of scanCssBytesRefs(loaded.bytes, loaded.row.ref).refs) {
        const child = childRow(ref);
        if (child !== undefined) out.push(child.ref.key, ...keysBelow(unitKeyOf(child.ref), depth + 1));
      }
    } else if (loaded !== null && loaded.row.verdict.kind === 'script') {
      // A listed file that failed is written as a block, not a use: the cut keeps nothing out for it (`listedUse`).
      for (const row of classicListed(fileKey, loaded)) if (row.verdict.v === 'listed') out.push(row.ref.key);
    }
    return out;
  };
  /** LIB-1 fix round 1 (F1): the listed rows a classic sibling script names, each a literal dynamic import of a listed
   *  module's address, in the order the script names them (the loader's own scan, so the keys agree). */
  const classicListed = (fileKey: string, loaded: { row: InlineRow; bytes: Uint8Array<ArrayBuffer> }): ListedAnyRow[] =>
    importsOf(fileKey, loaded).refs.flatMap((ref) => {
      const row = rowByKey.get(ref.key);
      return row !== undefined && (row.verdict.v === 'listed' || row.verdict.v === 'listed-failed') ? [row as ListedAnyRow] : [];
    });
  /** THE CUT: this use does not fit, so it and every later use stay as written (a stylesheet's references with it). */
  const refuse = (key: string, fileKey: string, depth: number): null => {
    cut = true;
    skipped.add(key);
    for (const k of keysBelow(fileKey, depth)) skipped.add(k);
    return null;
  };

  // The module graph (X2 P6.2, spec 4.8), inlined BOTTOM UP and ONCE each: a module's URL is built after every module it
  // imports has its name in the import map, and each module's `data:` URL is in the page once, as its map entry (and as the
  // `src` of a page script that loads it). An import is rewritten to the name, so a module two others import is one module.
  const moduleUrls = new Map<string, string | null>(); // file -> its data: URL, built with its imports rewritten; null: cut
  const building = new Set<string>(); // the modules on the current path, for the cycle check
  const cycles = new Set<string>(); // keys of imports that close a cycle: left as written
  const ids = new Map<string, string>(); // file -> its import map name
  const idEntries: [string, string][] = []; // [name, URL], in the order built: bottom up
  const takenNames = new Set(pageMap === null ? [] : pageMap.entries.map((e) => e.name));
  let mapCharged = pageMap !== null;
  let idSeq = 0;
  /** The import map name of `fileKey`, its entry charged once; null when the entry does not fit (the caller cuts). */
  const nameOf = (fileKey: string, url: string): string | null => {
    const known = ids.get(fileKey);
    if (known !== undefined) return known;
    let id = `${MOCKUP_MODULE_ID_PREFIX}${idSeq}`;
    while (takenNames.has(id)) {
      idSeq += 1;
      id = `${MOCKUP_MODULE_ID_PREFIX}${idSeq}`;
    }
    const cost = (mapCharged ? 0 : NEW_MAP_CHARS) + scriptJson(id).length + 1 + scriptJson(url).length + 1;
    if (total + cost > cap) return null;
    total += cost;
    mapCharged = true;
    idSeq += 1;
    takenNames.add(id);
    ids.set(fileKey, id);
    idEntries.push([id, url]);
    return id;
  };

  // LIB.2 (design §3.2): the listed libraries, written from the result's checked texts. A module is a `data:` module named
  // by the frame's import map at its map name, written once, its relative imports rewritten to the map names of the files
  // they name (a `data:` module cannot resolve a relative import); Mermaid is the console's front module wherever the page
  // names it (`MOCKUP_MERMAID_FRONT`), with the checked build once under `MOCKUP_MERMAID_BUILD_KEY` (the coordinator's ruling
  // of 2026-12-05). A classic script is its own element's text. Each write is charged against today's cap as it is made, so
  // a module both a page `src` and imported is charged for each, and the cut keeps a listed row out as it does any other.
  const listedTexts = assets.listed ?? new Map<string, string>();
  const pageKeys = new Set(pageMap === null ? [] : pageMap.entries.map((e) => e.name));
  const pageKeyFile = new Map<string, string>(); // a page map key whose entry is a listed row -> its file
  for (const r of plan.rows) if (r.ref.mapKey !== undefined && r.verdict.v === 'listed') pageKeyFile.set(r.ref.mapKey, r.verdict.file.file);
  // [key, URL]: the build's own listed entries, in the order written. A URL of null blocks the key: an import map resolves a
  // specifier mapped to null as a TypeError and fetches nothing (the entry a failed listed address gets, F5).
  const listedEntries: [string, string | null][] = [];
  const emptied = new Set<string>(); // keys of the `<script src>` references of a failed listed file, written as empty scripts
  const listedKeys = new Set<string>();
  const listedUrls = new Map<string, string | null>(); // file -> the URL a reference to it writes; null: it did not fit
  const listedSites = new Map<string, readonly ScriptString[]>();
  const listedLog: string[] = []; // keys of the listed rows written in, cut back with an enclosing module
  const listedMissing = new Set<string>(); // keys of the listed rows whose text (or an import's) the result does not hold
  const classic = new Map<string, string>();
  const unpinned = new Set<string>();
  const sitesOf = (file: ListedFile, text: string): readonly ScriptString[] => {
    // Mermaid's build is written as it is, under its own key, and imports nothing (`mockup-libraries.test.ts`, "relative
    // imports"), so its 3.7 MB are not scanned.
    if (file.kind !== 'module' || file.library === 'mermaid') return [];
    const known = listedSites.get(file.file);
    if (known !== undefined) return known;
    const found = listedImportSites(text);
    listedSites.set(file.file, found);
    return found;
  };
  /** Whether the result holds `file`'s checked text and that of every listed file it imports. */
  const listedHeld = (file: ListedFile, seen: Set<string> = new Set()): boolean => {
    if (seen.has(file.file)) return true;
    seen.add(file.file);
    const text = listedTexts.get(file.file);
    if (text === undefined) return false;
    return sitesOf(file, text).every((s) => {
      const dep = listedImportOf(file, s.raw);
      return dep === null || listedHeld(dep, seen);
    });
  };
  /** One entry of the build's own in the import map, charged once; false when it does not fit (the caller cuts). */
  const listedEntry = (key: string, url: string | null): boolean => {
    if (listedKeys.has(key)) return true;
    const cost = (mapCharged ? 0 : NEW_MAP_CHARS) + scriptJson(key).length + 1 + scriptJson(url).length + 1;
    if (total + cost > cap) return false;
    total += cost;
    mapCharged = true;
    listedKeys.add(key);
    listedEntries.push([key, url]);
    return true;
  };
  let frontUrl: string | null = null;
  /** The URL a reference to the listed module `file` writes (Mermaid's: the front module's), its imports first, each at its
   *  map name; null when that does not fit. A map name the page's own map holds is the page's to resolve: the page wins. */
  const listedUrl = (file: ListedFile): string | null => {
    const known = listedUrls.get(file.file);
    if (known !== undefined) return known;
    listedUrls.set(file.file, null); // an import that closes a cycle is not written
    const text = listedTexts.get(file.file)!;
    let url: string | null = null;
    if (file.library === 'mermaid') {
      if (listedEntry(MOCKUP_MERMAID_BUILD_KEY, dataUrl('text/javascript', new TextEncoder().encode(text)))) {
        frontUrl ??= dataUrl('text/javascript', new TextEncoder().encode(MOCKUP_MERMAID_FRONT));
        url = frontUrl;
      }
    } else {
      const sites = sitesOf(file, text);
      const names: (string | null)[] = [];
      let fits = true;
      for (const s of sites) {
        const dep = listedImportOf(file, s.raw);
        const name = dep === null ? null : depName(dep);
        if (dep !== null && name === null) {
          fits = false;
          break;
        }
        names.push(name === s.raw ? null : name);
      }
      if (fits) {
        let out = '';
        let at = 0;
        sites.forEach((s, i) => {
          const n = names[i];
          if (n === null || n === undefined) return;
          out += text.slice(at, s.start) + n;
          at = s.end;
        });
        url = dataUrl('text/javascript', new TextEncoder().encode(out + text.slice(at)));
      }
    }
    listedUrls.set(file.file, url);
    return url;
  };
  /** The map name a listed module's own import resolves by: the page's entry when its map holds the name, else the build's
   *  own entry for the file it names; null when that does not fit. */
  const depName = (dep: ListedFile): string | null => {
    const name = dep.mapName!;
    if (pageKeys.has(name)) return name;
    const url = listedUrl(dep);
    return url !== null && listedEntry(name, url) ? name : null;
  };
  /** Every bare name a prefix key of the page's own map resolves to one of `file`'s spellings: the key, then the spelling's
   *  path below the directory the key's value names (`"three/addons/"` over `.../examples/jsm/` gives `three/addons/` plus
   *  `controls/OrbitControls.js`). Only a directory of the file's own library and version answers (`listedDirectoryOf`). */
  const prefixedNames = (file: ListedFile): string[] => {
    const names: string[] = [];
    const mark = `${file.library}@${file.version}/`;
    for (const e of pageMap?.entries ?? []) {
      const release = e.name.endsWith('/') ? listedDirectoryOf(e.value) : null;
      if (release === null || release.library !== file.library || release.version !== file.version) continue;
      // `listedDirectoryOf` accepted the form `https://<host>/…/<name>@<version>/<directory>`, so the directory follows the mark.
      const dir = e.value.slice(e.value.indexOf(mark) + mark.length);
      for (const s of file.spellings) if (s.startsWith(dir)) names.push(e.name + s.slice(dir.length));
    }
    return names;
  };
  /** A row of a listed file, whose copy the build writes (`listed`) or whose copy the result does not hold (`listed-failed`). */
  type ListedAnyRow = MockupAssetRow & { readonly verdict: Extract<MockupAssetRow['verdict'], { v: 'listed' | 'listed-failed' }> };
  /** One use of a listed row, replacing `refLen` characters: what is written at the reference's site (a map name, or a
   *  module's URL), or null (a classic script is written as its element's text; a dynamic import is named by its address).
   *  A row whose copy the result does not hold (`listed-failed`, or a `listed` row with no text) is written as a block, never a
   *  use: no `src`, specifier or map entry the planner read for it resolves to its address, whatever hosts are confirmed
   *  (closeout wave 115, the coordinator's ruling on point 1, F5). */
  const listedUse = (row: ListedAnyRow, refLen: number): string | null => {
    const { file } = row.verdict;
    const key = row.ref.key;
    if (cut) {
      skipped.add(key);
      return null;
    }
    const before = total;
    const mark = listedEntries.length;
    const mapWas = mapCharged;
    const fail = (): null => {
      total = before;
      for (const [k] of listedEntries.splice(mark)) listedKeys.delete(k);
      mapCharged = mapWas;
      cut = true;
      skipped.add(key);
      return null;
    };
    if (row.verdict.v === 'listed-failed' || !listedHeld(file)) {
      if (row.verdict.v === 'listed') listedMissing.add(key);
      const { ref } = row;
      // An element naming the address by `src` (classic or module) is written empty. A page map's own entry is dropped by the
      // map's write-out below. Every other use is an import: its specifier as the page wrote it (the bare name when the page's
      // prefix key resolved it to the address, else the address) is mapped to null, charged as any entry of the build's is.
      if (ref.spec === undefined) emptied.add(key);
      else if (ref.spec === 'import' && !listedEntry(ref.bare ?? ref.raw, null)) return fail();
      // Closeout wave 115 (call 4452): a bare name the page's prefix key resolves to one of the file's spellings is blocked too,
      // whichever reference failed the file, whether or not the planner read an import of it. The prefix entry itself stays.
      // The limit (call 4477): an import in a script the planner does not read (one whose text holds `<!--`, or past the scan's
      // bound) is left as written and gets no entry of its own, so one that names the address itself, or a bare name of a file
      // that failed only as another listed file's import, still resolves to the address, as a computed form does.
      for (const bare of prefixedNames(file)) if (!listedEntry(bare, null)) return fail();
      return null;
    }
    const charge = (cost: number, out: string | null): string | null => {
      if (total + cost > cap) return fail();
      total += cost;
      listedLog.push(key);
      return out;
    };
    if (file.kind === 'classic') {
      // The element's `src` is replaced by the text: the text's length is never less than the growth.
      const text = listedTexts.get(file.file)!;
      const out = charge(text.length, null);
      if (!cut) classic.set(key, text);
      return out;
    }
    if (row.ref.dynamic === true) {
      // A dynamic import's argument stays as written: the map names the address itself, or the bare name the page wrote when its
      // map's prefix key resolves that name to the address (an exact key beats the page's prefix key; the open item of LIB-1's note).
      const url = listedUrl(file);
      return url !== null && listedEntry(row.ref.bare ?? row.ref.raw, url) ? charge(0, null) : fail();
    }
    if (row.ref.spec === 'import') {
      const name = file.mapName!;
      if (pageKeys.has(name) && pageKeyFile.get(name) !== file.file) {
        // The page's own map gives this name to something else: the import is rewritten to the address, which the map names.
        const url = listedUrl(file);
        return url !== null && listedEntry(row.ref.raw, url) ? charge(row.ref.raw.length, row.ref.raw) : fail();
      }
      return depName(file) === null ? fail() : charge(name.length, name);
    }
    const url = listedUrl(file);
    if (url === null) return fail();
    if (row.ref.spec !== 'map') unpinned.add(key);
    return charge(row.ref.spec === 'map' ? scriptJson(url).length - scriptJson(row.ref.raw).length : url.length - refLen, url);
  };

  /** A module's URL, its imports first (each named in the map), or null once the cut is reached. */
  const moduleUrl = (fileKey: string): string | null => {
    const known = moduleUrls.get(fileKey);
    if (known !== undefined) return known;
    const loaded = assetOf(fileKey);
    if (cut || loaded === null) return null;
    building.add(fileKey);
    const before = total;
    const logStart = log.length;
    const idStart = idEntries.length;
    const listedStart = listedEntries.length;
    const listedLogStart = listedLog.length;
    const mapWas = mapCharged;
    const { refs, sites } = importsOf(fileKey, loaded);
    const names = refs.map((ref, i): string | null => {
      const listedRow = rowByKey.get(ref.key);
      if (listedRow !== undefined && (listedRow.verdict.v === 'listed' || listedRow.verdict.v === 'listed-failed')) {
        // LIB.2: a sibling module's import of a listed address, rewritten to the name the build gives it; one of a listed file
        // that failed stays as written and is mapped to null (F5).
        const out = listedUse(listedRow as ListedAnyRow, 0);
        return sites[i] === null ? null : out;
      }
      if (sites[i] === null || cut) return null;
      const child = childRow(ref);
      if (child === undefined || child.verdict.v !== 'inline' || child.verdict.kind !== 'module') return null;
      const childFile = unitKeyOf(child.ref);
      if (building.has(childFile)) {
        cycles.add(ref.key);
        return null;
      }
      const childUrl = moduleUrl(childFile);
      const id = childUrl === null ? null : nameOf(childFile, childUrl);
      if (id === null) {
        refuse(ref.key, childFile, 0);
        return null;
      }
      log.push(ref.key);
      return id;
    });
    building.delete(fileKey);
    if (cut) {
      // A module whose import was cut is cut with it: what it admitted is no longer in the page.
      total = before;
      log.length = logStart;
      for (const [id] of idEntries.splice(idStart)) {
        for (const [f, n] of ids) if (n === id) ids.delete(f);
      }
      for (const [k] of listedEntries.splice(listedStart)) listedKeys.delete(k);
      for (const k of listedLog.splice(listedLogStart)) skipped.add(k);
      mapCharged = mapWas;
      moduleUrls.set(fileKey, null);
      return null;
    }
    const url = dataUrl(loaded.row.verdict.mime, spliceBytes(loaded.bytes, sites, (i) => names[i] ?? null));
    moduleUrls.set(fileKey, url);
    return url;
  };

  /** One use of a file at nesting depth `depth`, replacing `refLen` characters: its `data:` URL, or null (as written). */
  const use = (row: MockupAssetRow, depth: number, refLen: number): string | null => {
    if (row.verdict.v === 'listed' || row.verdict.v === 'listed-failed') return listedUse(row as ListedAnyRow, refLen);
    if (row.verdict.v !== 'inline') return null;
    const fileKey = unitKeyOf(row.ref);
    const loaded = assetOf(fileKey);
    if (loaded === null) return null;
    const key = row.ref.key;
    const { row: canon, bytes } = loaded;
    if (cut) return refuse(key, fileKey, depth);
    if (row.verdict.kind === 'fetch') return null; // the fetch shim's, below: never written into the page
    if (row.verdict.kind === 'module' && canon.verdict.kind === 'module') {
      // X2 P6.2: a module's use. An inline import is rewritten to the module's map name, a map entry's value and a script's
      // `src` to its URL; each is charged what it adds where it is written.
      const url = moduleUrl(fileKey);
      if (url === null) return refuse(key, fileKey, 0);
      if (row.ref.spec === 'import') {
        const id = nameOf(fileKey, url);
        if (id === null || total + id.length - refLen > cap) return refuse(key, fileKey, 0);
        total += id.length - refLen;
        log.push(key);
        return id;
      }
      const cost = row.ref.spec === 'map' ? scriptJson(url).length - scriptJson(row.ref.raw).length : url.length - refLen;
      if (total + cost > cap) return refuse(key, fileKey, 0);
      total += cost;
      log.push(key);
      return url;
    }
    const admit = (url: string): string | null => {
      const cost = url.length - refLen;
      if (total + cost > cap) return refuse(key, fileKey, depth);
      total += cost;
      log.push(key);
      return url;
    };
    if (canon.verdict.kind !== 'css') {
      const url = plain.get(fileKey) ?? dataUrl(canon.verdict.mime, bytes);
      plain.set(fileKey, url);
      const out = admit(url);
      // LIB-1 fix round 1 (F1): a classic sibling is written as its bytes, as before, and a literal dynamic import of a listed
      // module in it keeps its argument as written, so the frame's import map names that address, with the entries of the
      // files it imports, each checked and charged as the same import in an inline script is. The sibling is decided first;
      // a listed import the cap then cannot hold is the cut's, and one under a sibling the cut kept out is skipped with it.
      if (out !== null && canon.verdict.kind === 'script') for (const child of classicListed(fileKey, loaded)) listedUse(child, 0);
      return out;
    }
    const at = `${fileKey}@${depth}`;
    const known = full.get(at);
    if (known !== undefined) return admit(known);
    const nested = depth + 1 <= MOCKUP_MAX_CSS_DEPTH ? scanCssBytesRefs(bytes, canon.ref) : null;
    // The cheapest this sheet's URL can be: its own bytes, less every reference that could be replaced (a data URL may be
    // shorter than a long spelling of the reference), base64-encoded. If even that does not fit, it is the cut, with no build.
    let least = bytes.length;
    if (nested !== null) nested.tokens.forEach((t, i) => { if (childRow(nested.refs[i]!) !== undefined) least -= t.end - t.start; });
    if (total + urlLength(canon.verdict.mime, least) - refLen > cap) return refuse(key, fileKey, depth);
    const before = total;
    const logStart = log.length;
    let sheet = bytes;
    if (nested !== null) {
      // The references are decided first, inside this stylesheet's own text, each against what is left (their charges
      // are tentative: the sheet's own URL already holds them and is the one charge).
      const urls = nested.tokens.map((t, i): string | null => {
        const child = rowByKey.get(nested.refs[i]!.key);
        return child === undefined ? null : use(child, depth + 1, t.end - t.start);
      });
      sheet = rewriteCssBytes(bytes, nested.tokens, (i) => urls[i] ?? null);
    }
    // After the cut nothing is inlined, a stylesheet whose reference was cut included.
    const url = dataUrl(canon.verdict.mime, sheet);
    if (cut || before + url.length - refLen > cap) {
      log.length = logStart; // its references are no longer inlined (`refuse` skips every key below it)
      return refuse(key, fileKey, depth);
    }
    total = before + url.length - refLen;
    log.push(key);
    full.set(at, url);
    return url;
  };

  const replacements = new Map<string, string>();
  for (const ref of extract.refs) {
    const row = rowByKey.get(ref.key);
    if (row === undefined) continue;
    const url = use(row, 0, ref.raw.length);
    if (url !== null) replacements.set(ref.key, url);
  }
  // The fetch shim (X2 P6.2): every loaded fetched sibling in row order, each file's bytes once and each name the page wrote
  // once, under the same cut. A name is the literal as the page wrote it; the shim resolves it in the frame.
  const shimFiles: ShimFile[] = [];
  const shimIndex = new Map<string, number>();
  const shimNames: [string, number][] = [];
  const named = new Set<string>();
  for (const row of plan.rows) {
    if (row.verdict.v !== 'inline' || row.verdict.kind !== 'fetch') continue;
    const fileKey = unitKeyOf(row.ref);
    const loaded = assetOf(fileKey);
    if (loaded === null) continue;
    if (cut) {
      refuse(row.ref.key, fileKey, 0);
      continue;
    }
    const at = shimIndex.get(fileKey);
    const file = at === undefined ? { mime: loaded.row.verdict.mime, b64: base64Of(loaded.bytes) } : null;
    const index = at ?? shimFiles.length;
    const fresh = !named.has(row.ref.raw);
    const cost = (file === null ? 0 : (shimFiles.length === 0 ? MOCKUP_FETCH_SHIM_BASE_CHARS : 0) + shimFileChars(file))
      + (fresh ? shimNameChars(row.ref.raw, index) : 0);
    if (total + cost > cap) {
      refuse(row.ref.key, fileKey, 0);
      continue;
    }
    total += cost;
    if (file !== null) {
      shimIndex.set(fileKey, index);
      shimFiles.push(file);
    }
    if (fresh) {
      named.add(row.ref.raw);
      shimNames.push([row.ref.raw, index]);
    }
    log.push(row.ref.key);
  }
  // The import map: the page's own entries, a sibling's value now its module's URL, then the build's names, bottom up. The
  // written map carries no value the build did not replace (D-9152): a page entry is its module's URL or its offered `https`
  // URL, and one with neither (a budget skip, the cut, a failed read) is left out, so no path text of the page resolves
  // against the console's origin; its import fails as not loaded, and its row says why. So the page's own map, when one was
  // accepted, is always written back (already charged, as an upper bound, by `pageMapCharge`).
  // LIB.2: the addresses the build wrote in. The map's `integrity` entries for them are dropped (they name the address's
  // bytes, not the URL written in its place), and only those.
  const listedWritten = new Set(listedLog);
  const replaced = new Set(plan.rows.flatMap((r) => (listedWritten.has(r.ref.key) ? [r.ref.raw] : [])));
  let mapText: string | null = null;
  if (idEntries.length > 0 || pageMap !== null || listedEntries.length > 0) {
    // No prototype, so a page's own `__proto__` entry is a key like any other (review finding 7).
    const imports = Object.create(null) as Record<string, string | null>;
    for (const e of pageMap?.entries ?? []) {
      const url = replacements.get(e.key);
      if (url !== undefined) imports[e.name] = url;
      else if (rowByKey.get(e.key)?.verdict.v === 'external') imports[e.name] = e.value;
    }
    for (const [id, url] of idEntries) imports[id] = url;
    for (const [key, url] of listedEntries) imports[key] = url;
    const integrity = Object.create(null) as Record<string, string>;
    let pinned = 0;
    for (const [k, v] of pageIntegrity) {
      if (replaced.has(k)) continue;
      integrity[k] = v;
      pinned += 1;
    }
    mapText = scriptJson(pinned === 0 ? { imports } : { imports, integrity });
  }
  // The listed files this build treats as failed, once, from the rows: a `listed-failed` row's file, and the file of a `listed`
  // row whose text (or an import's) the result does not hold, which `listedUse` blocks as it does a failed one.
  // A file the loader read that did not check is one too, though no row names it (a listed file a reference's file imports).
  const blocked = new Set<string>(assets.failedListed ?? []);
  for (const row of plan.rows) {
    if (row.verdict.v === 'listed-failed' || (row.verdict.v === 'listed' && !listedHeld(row.verdict.file))) blocked.add(row.verdict.file.file);
  }
  extract.apply(replacements, {
    mapText, blocked, shimText: shimFiles.length === 0 ? null : mockupFetchShim(shimFiles, shimNames), helperText,
    // A failed listed file's element is written empty (F5): the empty text rides the classic write.
    classic: new Map([...[...classic].filter(([k]) => listedWritten.has(k)), ...[...emptied].map((k): [string, string] => [k, ''])]),
    unpinned: new Set([...unpinned].filter((k) => listedWritten.has(k))),
  });
  // Every loaded row now agrees with the page. The cut's word first: a row it kept out is `skipped`. Then the depth word for
  // each row the cut did not touch and no use reached: it is in no `data:` URL of the page.
  const inlined = new Set(log);
  const cutKeys = new Set([...skipped].filter((k) => !inlined.has(k) && !listedWritten.has(k)));
  const tooDeep = new Set<string>();
  for (const row of plan.rows) {
    const k = row.ref.key;
    if (row.verdict.v === 'inline' && !inlined.has(k) && !cutKeys.has(k) && assetOf(unitKeyOf(row.ref)) !== null) tooDeep.add(k);
  }
  return {
    ok: true, page: head + clone.documentElement.outerHTML,
    plan: withVerdicts(plan, cutKeys, tooDeep, cycles, { written: listedWritten, missing: listedMissing }),
  };
}
