// Tracker links, the job's half (X2 Native Docs parity P5.2, spec 2026-11-18 section 4.5 "Tracker links"): what the parse
// worker does with a document's item values and what the render job lists for them. The cases call `answerTrackerJob`,
// `answerTrackerMessage` and `answerRenderJob` directly (the real library renders), and read the runner's posted
// message through a fake worker, as `markdown-runner.test.ts` does; the runner's clocks are that file's, and the built
// worker's are `markdown-worker-built.test.ts`'s. No tracker name or host appears here: the fixtures use `tracker.example`.
import { BRIDGE_LIMITS, type RenderInput } from '@synapsium-labs/pinax-lib/frame';
// The library's own item href check and word-list cap are not exported from the package: the cases that hold the console's copies equal
// to them read the two files by path (this file only; nothing in `src` does).
import { isItemHref } from '../node_modules/@synapsium-labs/pinax-lib/dist/frame/items.js';
import { LIST_MAX } from '../node_modules/@synapsium-labs/pinax-lib/dist/render/reader.js';
import type { DocFrame, HostAdapters, mountDocFrame } from '@synapsium-labs/pinax-lib/host';
import { act, cleanup, render as renderDom, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOC_SECTION_SLUGS } from '../../shared/docs';
import { TRACKER_NAME_MAX_CHARS, isTrackerRuleName } from '../../shared/docsTracker';
import {
  TRACKER_HREF_MAX_CHARS, TRACKER_ITEM_MAX_CHARS, TRACKER_ITEMS_MAX, isTrackerHref, trackerJobValues, type TrackerRule,
} from '../../shared/docsTrackerRule';
import { DocsAssetContext } from '../src/docs/DocImage';
import type { DocLinkContextValue } from '../src/docs/DocLink';
import { ReaderFrame, type ReaderDeps } from '../src/docs/ReaderFrame';
import { mountReader, type ReaderMountInput } from '../src/docs/reader/bridge';
import { READER_LAYOUTS_OFFERED } from '../src/docs/reader/offeredLayouts';
import { READER_ITEM_HEADINGS, readerFeatures, readerItemWords } from '../src/docs/reader/policy';
import { createFetchQueue } from '../src/docs/fetchQueue';
import { parseMarkdown } from '../src/lib/markdownParse';
import { createMarkdownRunner, docsRunner, type MarkdownRunner, type WorkerLike } from '../src/lib/markdownRunner';
import type { EnumerableStoragePort } from '../src/lib/storage';
import { DocsScreen } from '../src/screens/DocsScreen';
import { navigate } from '../src/lib/router';
import { fakeLoaders, fileResponse, okFile, treeOk } from './docsFixtures';
import { answerRenderJob, answerTrackerMessage as answerFromRenderChunk, type ReaderRenderReply } from '../src/lib/readerRenderJob';
import {
  answerTrackerJob, answerTrackerMessage, type TrackerLinksJob, type TrackerWorkerMessage,
} from '../src/lib/trackerLinkJob';

/** The options each `render()` call of the library received, in order (the library itself still renders). */
const renderCalls: { reader?: unknown }[] = [];
vi.mock('@synapsium-labs/pinax-lib/render', async (importOriginal) => {
  const lib = await importOriginal<typeof import('@synapsium-labs/pinax-lib/render')>();
  return { ...lib, render: ((src: string, o: { reader?: unknown }) => { renderCalls.push(o); return lib.render(src, o as never); }) as typeof lib.render };
});

/** How many times a rule was RUN so far (`resolveItemLink`, or `resolveItemLinks` for a list of values): the real functions, wrapped only to
 *  count. The cases that model a pattern that never ends read `rules` from their fake worker (`workerRig`): a message whose handling ran a
 *  rule gets no answer. `singles` and `lists` say which form ran. */
const ran = vi.hoisted(() => ({ rules: 0, singles: 0, lists: 0 }));
vi.mock('../../shared/docsTrackerRule', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../shared/docsTrackerRule')>();
  return {
    ...real,
    resolveItemLink: ((...a: Parameters<typeof real.resolveItemLink>) => { ran.rules += 1; ran.singles += 1; return real.resolveItemLink(...a); }) as typeof real.resolveItemLink,
    resolveItemLinks: ((...a: Parameters<typeof real.resolveItemLinks>) => {
      if (a[2].length > 0) { ran.rules += 1; ran.lists += 1; } // a list with no value runs no rule
      return real.resolveItemLinks(...a);
    }) as typeof real.resolveItemLinks,
  };
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const RULE: TrackerRule = { name: 'Tracker', pattern: '[A-Z]+-[0-9]+', template: 'https://tracker.example/browse/{0}' };
const job = (over: Partial<TrackerLinksJob> = {}): TrackerLinksJob =>
  ({ id: 1, kind: 'tracker-links', project: 'project-a', values: ['ABC-12'], rules: [RULE], ...over });
const href = (v: string): string => `https://tracker.example/browse/${v}`;

/** What `answerTrackerMessage` posts for `data`, in order. */
function messages(data: unknown): TrackerWorkerMessage[] {
  const out: TrackerWorkerMessage[] = [];
  answerTrackerMessage(data, (m) => { out.push(m); });
  return out;
}

describe('tracker: the job answers links for the values a rule matches', () => {
  it('tracker: non-match stays text', () => {
    const answered = answerTrackerJob(job({ values: ['ABC-12', 'not an item', 'abc-1', 'ABC-'] }));
    expect(answered).toEqual({ id: 1, links: [{ value: 'ABC-12', href: href('ABC-12') }] });
    // A rule scoped to another project links nothing for this one.
    expect(answerTrackerJob(job({ rules: [{ ...RULE, projects: ['project-b'] }] }))).toEqual({ id: 1, links: [] });
    expect(answerTrackerJob(job({ rules: [] }))).toEqual({ id: 1, links: [] });
  });

  it('tracker: the job resolves its values as one list, the rules checked once, never value by value', () => {
    ran.singles = 0;
    ran.lists = 0;
    const answered = answerTrackerJob(job({ values: ['ABC-12', 'ABC-13', 'nothing', 'ABC-14'] }));
    expect(answered.links.map((l) => l.value)).toEqual(['ABC-12', 'ABC-13', 'ABC-14']);
    expect(ran.lists).toBe(1);
    expect(ran.singles).toBe(0);
    ran.singles = 0;
    ran.lists = 0;
    expect(answerTrackerJob(job({ values: [] }))).toEqual({ id: 1, links: [] });
    expect(ran.lists).toBe(0);
  });

  it('tracker: at most 50 values of 100 characters', () => {
    const long = 'A'.repeat(TRACKER_ITEM_MAX_CHARS + 1);
    const values = Array.from({ length: 60 }, (_, i) => (i === 3 ? long : `ABC-${i}`));
    // The runner posts the first 50 of the values within the bound; the long one is dropped, never cut.
    const posts: { values: string[] }[] = [];
    const worker: WorkerLike = {
      postMessage: (m) => { posts.push(m as unknown as { values: string[] }); }, terminate: () => undefined,
      onmessage: null, onerror: null, onmessageerror: null,
    };
    void createMarkdownRunner({ spawn: () => worker, setTimer: () => 0, clearTimer: () => undefined })
      .trackerLinks({ project: 'project-a', values, rules: [RULE] });
    expect(posts).toHaveLength(1);
    expect(posts[0]!.values).toHaveLength(TRACKER_ITEMS_MAX);
    expect(posts[0]!.values.every((v) => v.length <= TRACKER_ITEM_MAX_CHARS)).toBe(true);
    expect(posts[0]!.values).not.toContain(long);
    expect(posts[0]!.values.slice(0, 4)).toEqual(['ABC-0', 'ABC-1', 'ABC-2', 'ABC-4']);
    // And the job itself answers at most 50 links, whatever it was sent.
    const answered = answerTrackerJob(job({ values }));
    expect(answered.links).toHaveLength(TRACKER_ITEMS_MAX);
    expect(answered.links.every((l) => l.value.length <= TRACKER_ITEM_MAX_CHARS)).toBe(true);
    const many = Array.from({ length: 200 }, (_, i) => `ABC-${i}`);
    expect(answerTrackerJob(job({ values: many })).links).toHaveLength(TRACKER_ITEMS_MAX);
  });

  it('trackerJobValues keeps strings of 1 to 100 code units, each once, in order, the first 50; anything else is dropped, never cut', () => {
    expect(trackerJobValues(['b', 'a', 'b', '', 'a', 1, null, undefined, {}, ['x'], 'c'])).toEqual(['b', 'a', 'c']);
    const exactly = 'x'.repeat(TRACKER_ITEM_MAX_CHARS);
    expect(trackerJobValues([exactly, `${exactly}y`])).toEqual([exactly]);
    const many = Array.from({ length: 80 }, (_, i) => `v${i}`);
    expect(trackerJobValues(many)).toEqual(many.slice(0, TRACKER_ITEMS_MAX));
    // The 50 are of the values kept, so a dropped one does not take a place.
    expect(trackerJobValues([1, ...many])).toEqual(many.slice(0, TRACKER_ITEMS_MAX));
  });

  it('an href past TRACKER_HREF_MAX_CHARS is no link', () => {
    const wide: TrackerRule = { name: 'Tracker', pattern: '[^ ]+', template: `https://tracker.example/${'{0}/'.repeat(20)}` };
    const value = 'é'.repeat(TRACKER_ITEM_MAX_CHARS); // six characters each once encoded: 20 copies are far past the bound
    expect(answerTrackerJob(job({ rules: [wide], values: ['é', value] })).links.map((l) => l.value)).toEqual(['é']);
    for (const l of answerTrackerJob(job({ rules: [wide], values: ['é'] })).links) expect(l.href.length).toBeLessThanOrEqual(TRACKER_HREF_MAX_CHARS);
  });

  it('TRACKER_HREF_MAX_CHARS equals the library frame\'s own href bound', () => {
    expect(TRACKER_HREF_MAX_CHARS).toBe(BRIDGE_LIMITS.hrefMaxChars);
  });

  it('isTrackerHref equals the library frame\'s own item href check over a table', () => {
    const base = 'https://tracker.example/';
    const table: [string, string][] = [
      ['a good URL', `${base}browse/ABC-12`],
      ['a good URL with a query and a fragment', `${base}browse?q=ABC-12#top`],
      ['an upper-case scheme', 'HTTPS://tracker.example/a'],
      ['no path', 'https://tracker.example'],
      ['%5c in the path', `${base}browse/a%5cb`],
      ['%5C in the path', `${base}browse/a%5Cb`],
      ['%5c in the query', `${base}browse?q=a%5cb`],
      ['a raw backslash in the path', `${base}browse/a\\b`],
      ['a raw backslash in the host', 'https://tracker.ex\\ample/a'],
      ['a space in the query', `${base}browse?q=a b`],
      ['a user name', 'https://user@tracker.example/a'],
      ['a tab', `${base}a\tb`],
      ['U+200B', `${base}a\u200bb`],
      ['U+2028', `${base}a\u2028b`],
      ['U+E0001', `${base}a${String.fromCodePoint(0xe0001)}b`],
      ['U+0085', `${base}a\u0085b`],
      ['http:', 'http://tracker.example/a'],
      ['the long-s scheme spelling', 'http\u017f://tracker.example/a'],
      ['no scheme', 'tracker.example/a'],
      ['empty', ''],
      ['4096 characters', base + 'a'.repeat(4096 - base.length)],
      ['4097 characters', base + 'a'.repeat(4097 - base.length)],
    ];
    for (const [what, h] of table) expect(isTrackerHref(h), what).toBe(isItemHref(h));
    // The table is not all one answer: the library accepts some and refuses most.
    expect(table.filter(([, h]) => isItemHref(h)).length).toBeGreaterThanOrEqual(4);
    expect(table.filter(([, h]) => !isItemHref(h)).length).toBeGreaterThanOrEqual(10);
  });

  it('isTrackerHref refuses each hidden character of its classes, in the host and in the path, as the library does', () => {
    // One row per member of the escaped set (review 4300, A1), so a member lost from the copy's classes reds here, and the
    // nearest neighbours of the ranges that are not white space to `\s` (which both checks refuse anyway), which both admit.
    const hidden = [0x061c, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2066, 0x2067, 0x2068, 0x2069];
    const neighbours = [0x061b, 0x061d, 0x2010, 0x2027, 0x2030, 0x2061, 0x2065, 0x206a]; // none is white space to `\s`
    for (const cp of [...hidden, ...neighbours]) {
      const c = String.fromCodePoint(cp);
      for (const h of [`https://tracker${c}.example/a`, `https://tracker.example/a${c}b`]) {
        expect(isTrackerHref(h), `U+${cp.toString(16)}`).toBe(isItemHref(h));
        expect(isTrackerHref(h), `U+${cp.toString(16)}`).toBe(!hidden.includes(cp));
      }
    }
  });

  it('tracker: one link the frame would refuse is dropped alone, the others are seeded', async () => {
    // `[^ ]+` captures a backslash, which `encodeURIComponent` writes as `%5C`: the one href the frame refuses.
    const any: TrackerRule = { name: 'Item', pattern: '[^ ]+', template: 'https://tracker.example/browse/{0}' };
    const answered = answerTrackerJob(job({ rules: [any], values: ['ABC-12', 'AB\\C-1', 'ABC-99'] }));
    expect(answered.links).toEqual([{ value: 'ABC-12', href: href('ABC-12') }, { value: 'ABC-99', href: href('ABC-99') }]);
    expect(answered.links.every((l) => isItemHref(l.href))).toBe(true);
    // Through the real installed library's mount: the seed carries the good links, and the frame does not fall back.
    const el = document.createElement('div');
    document.body.append(el);
    const onFallback = vi.fn();
    const m = await mountReader(
      el, mountInput({ onFallback, items: { words: WORDS_A, links: answered.links } }), { store: () => fakeStore() },
    );
    const srcdoc = el.querySelector('iframe')!.getAttribute('srcdoc')!;
    const parsed = new DOMParser().parseFromString(srcdoc, 'text/html');
    const seedEl = [...parsed.querySelectorAll('script')].find((s) => s.getAttribute('type') === 'application/json')!;
    const seed = JSON.parse(seedEl.textContent ?? '{}') as { items?: unknown };
    m.destroy();
    expect(onFallback).not.toHaveBeenCalled();
    expect(seed.items).toEqual(answered.links);
  });
});

describe('tracker: the worker message', () => {
  it('acknowledges first, then answers links', () => {
    expect(messages({ id: 5, kind: 'tracker-links', project: 'project-a', values: ['ABC-12', 'x'], rules: [RULE] })).toEqual([
      { id: 5, ack: true },
      { id: 5, outcome: { kind: 'links', links: [{ value: 'ABC-12', href: href('ABC-12') }] } },
    ]);
    // The render chunk re-exports the same function: the worker entry reaches it from there.
    expect(answerFromRenderChunk).toBe(answerTrackerMessage);
  });

  it('drops a message with no finite numeric id, and posts nothing for it', () => {
    for (const data of [null, 'x', 7, {}, { id: '5' }, { id: Number.NaN }, { id: Infinity }, { kind: 'tracker-links' }]) {
      expect(messages(data), JSON.stringify(data)).toEqual([]);
    }
  });

  it('a bad shape is acknowledged, then answered threw TypeError', () => {
    const good = { id: 6, kind: 'tracker-links', project: 'project-a', values: ['ABC-12'], rules: [RULE] };
    const bad: unknown[] = [
      { ...good, project: 1 }, { ...good, values: 'ABC-12' }, { ...good, rules: {} }, { ...good, rules: [null] },
      { ...good, rules: ['x'] }, { ...good, rules: [{ ...RULE, name: 1 }] }, { ...good, rules: [{ ...RULE, pattern: undefined }] },
      { ...good, rules: [{ ...RULE, template: null }] }, { ...good, rules: [{ ...RULE, projects: 'project-a' }] },
      { ...good, rules: [{ ...RULE, projects: [1] }] },
    ];
    for (const data of bad) {
      expect(messages(data), JSON.stringify(data)).toEqual([{ id: 6, ack: true }, { id: 6, outcome: { kind: 'threw', error: 'TypeError' } }]);
    }
    // A shape with `projects` absent, empty, or naming strings is good.
    expect(messages({ ...good, rules: [{ ...RULE, projects: [] }, { ...RULE, projects: ['project-a'] }] })[1]).toMatchObject({ outcome: { kind: 'links' } });
  });

  it('a post that throws is answered once more with threw, and a second throw is swallowed', () => {
    const seen: TrackerWorkerMessage[] = [];
    answerTrackerMessage({ id: 8, kind: 'tracker-links', project: 'project-a', values: ['ABC-12'], rules: [RULE] }, (m) => {
      seen.push(m);
      if ('outcome' in m && m.outcome.kind === 'links') throw new DOMException('could not be cloned', 'DataCloneError');
    });
    expect(seen).toEqual([
      { id: 8, ack: true },
      { id: 8, outcome: { kind: 'links', links: [{ value: 'ABC-12', href: href('ABC-12') }] } },
      { id: 8, outcome: { kind: 'threw', error: 'DataCloneError' } },
    ]);
    const quiet: TrackerWorkerMessage[] = [];
    expect(() => answerTrackerMessage({ id: 9, kind: 'tracker-links', project: 'project-a', values: [], rules: [] }, (m) => {
      quiet.push(m);
      if ('outcome' in m) throw new Error('no more');
    })).not.toThrow();
    expect(quiet.map((m) => ('ack' in m ? 'ack' : m.outcome.kind))).toEqual(['ack', 'links', 'threw']);
  });
});

/** A document with an item in its byline and one in its `Promise delta` section. */
const SRC = '# Title\n\n**Spec** · 2026-10-12 · Tracker: ABC-12\n\n## Promise delta\n\n```promise-delta\nitem: ABC-34\n```\n';
const WORDS = { itemFields: ['Tracker'], itemHeadings: ['Promise delta'] };

/** What `answerRenderJob` answers for one job. */
function rendered(over: Record<string, unknown>): ReaderRenderReply {
  const out: ReaderRenderReply[] = [];
  answerRenderJob({ id: 1, kind: 'render', src: SRC, ...over }, (r) => { out.push(r); });
  expect(out).toHaveLength(1);
  return out[0]!;
}

function itemsOf(reply: ReaderRenderReply): readonly string[] | undefined {
  if (reply.outcome.kind !== 'rendered') throw new Error(`expected rendered, got ${reply.outcome.kind}`);
  return reply.outcome.result.meta.items;
}

describe('tracker: the render job lists the item values', () => {
  it('with reader words it lists meta.items from a byline label and a Promise delta section\'s item line', () => {
    renderCalls.length = 0;
    expect(itemsOf(rendered({ reader: WORDS }))).toEqual(['ABC-12', 'ABC-34']);
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]!.reader).toEqual(WORDS);
  });

  it('without reader it lists none, and asks the library for none', () => {
    renderCalls.length = 0;
    expect(itemsOf(rendered({}))).toBeUndefined();
    expect(renderCalls).toHaveLength(1);
    expect('reader' in renderCalls[0]!).toBe(false);
  });

  it('a reader that is not two string arrays is ignored; only the two lists reach the library', () => {
    for (const reader of ['x', null, [], { itemFields: 'Tracker', itemHeadings: [] }, { itemFields: ['Tracker'] }, { itemFields: ['Tracker'], itemHeadings: [1] }]) {
      renderCalls.length = 0;
      expect(itemsOf(rendered({ reader })), JSON.stringify(reader)).toBeUndefined();
      expect('reader' in renderCalls[0]!).toBe(false);
    }
    renderCalls.length = 0;
    expect(itemsOf(rendered({ reader: { ...WORDS, rules: true, extra: 1 } }))).toEqual(['ABC-12', 'ABC-34']);
    expect(renderCalls[0]!.reader).toEqual(WORDS);
  });

  it('a render whose words the library refuses still renders, with no items, after one more render without them', () => {
    renderCalls.length = 0;
    const reply = rendered({ reader: { itemFields: [' Tracker '], itemHeadings: [] } });
    expect(reply.outcome.kind).toBe('rendered');
    expect(itemsOf(reply)).toBeUndefined();
    expect(renderCalls).toHaveLength(2);
    expect('reader' in renderCalls[0]!).toBe(true);
    expect('reader' in renderCalls[1]!).toBe(false);
  });

  it('a blocks job never carries the words to the library', () => {
    renderCalls.length = 0;
    expect(rendered({ reader: WORDS, blocks: true }).outcome.kind).toBe('blocks');
    expect(renderCalls).toHaveLength(1);
    expect('reader' in renderCalls[0]!).toBe(false);
  });
});

// ================================================================================================================================
// Part 2: the console. The words, the seed, the frame's job, and the screen's rules.
// ================================================================================================================================

const RULE_A: TrackerRule = { name: 'Item', pattern: '[A-Z]+-[0-9]+', template: 'https://tracker.example/browse/{0}' };
const WORD_RULES = (names: readonly string[], over: Partial<TrackerRule> = {}): TrackerRule[] =>
  names.map((name) => ({ name, pattern: '[A-Z]+-[0-9]+', template: 'https://tracker.example/browse/{0}', ...over }));

describe('tracker: the item words are the names of the rules that apply, and nothing else', () => {
  it('a rule name is 1 to 64 code units with no control character: the store\'s one predicate', () => {
    expect(isTrackerRuleName('Item')).toBe(true);
    expect(isTrackerRuleName('x'.repeat(TRACKER_NAME_MAX_CHARS))).toBe(true);
    expect(isTrackerRuleName('')).toBe(false);
    expect(isTrackerRuleName('x'.repeat(TRACKER_NAME_MAX_CHARS + 1))).toBe(false);
    for (const code of [0x00, 0x07, 0x1f, 0x7f, 0x85, 0x9f]) expect(isTrackerRuleName(`a${String.fromCharCode(code)}b`), String(code)).toBe(false);
    expect(isTrackerRuleName(' Item')).toBe(true); // the store admits it; the policy's own word rule is what leaves it out
  });

  it('tracker: the words of the rules that apply to the project, names unaltered, each once, with the one heading word', () => {
    const rules: TrackerRule[] = [
      ...WORD_RULES(['Item']),
      ...WORD_RULES(['Ticket ref'], { projects: ['project-a'] }),
      ...WORD_RULES(['Other'], { projects: ['project-b'] }),
      ...WORD_RULES(['Everywhere'], { projects: [] }),
      ...WORD_RULES(['Item']), // a second rule with a name already listed
    ];
    expect(readerItemWords(rules, 'project-a')).toEqual({ itemFields: ['Item', 'Ticket ref', 'Everywhere'], itemHeadings: ['Promise delta'] });
    expect(readerItemWords(rules, 'project-b')).toEqual({ itemFields: ['Item', 'Other', 'Everywhere'], itemHeadings: ['Promise delta'] });
    expect(READER_ITEM_HEADINGS).toEqual(['Promise delta']);
    // Fresh lists every call: the library holds what it is handed.
    const one = readerItemWords(rules, 'project-a')!;
    const two = readerItemWords(rules, 'project-a')!;
    expect(one).not.toBe(two);
    expect(one.itemFields).not.toBe(two.itemFields);
    expect(one.itemHeadings).not.toBe(READER_ITEM_HEADINGS);
  });

  it('tracker: no rule for the project is no words: null', () => {
    expect(readerItemWords([], 'project-a')).toBeNull();
    expect(readerItemWords(WORD_RULES(['Other'], { projects: ['project-b'] }), 'project-a')).toBeNull();
  });

  it('tracker: a name outside the bound is left out, never trimmed or altered', () => {
    const bad = [
      ' Lead', 'Trail ', ' Nbsp', 'Tab\t', '', 'x'.repeat(TRACKER_NAME_MAX_CHARS + 1), `Bell${String.fromCharCode(7)}`, `Del${String.fromCharCode(0x7f)}`,
      `C1${String.fromCharCode(0x85)}`,
    ];
    const edge = 'x'.repeat(TRACKER_NAME_MAX_CHARS);
    const words = readerItemWords(WORD_RULES([...bad, 'Item', edge, 'Two words']), 'project-a');
    expect(words).toEqual({ itemFields: ['Item', edge, 'Two words'], itemHeadings: ['Promise delta'] });
    // Nothing but bad names is no words at all (not even the heading word).
    expect(readerItemWords(WORD_RULES(bad), 'project-a')).toBeNull();
  });

  it('tracker: at most 200 words, and 200 is the library\'s own list cap', () => {
    const words = readerItemWords(WORD_RULES(Array.from({ length: 250 }, (_, i) => `Name ${i}`)), 'project-a')!;
    expect(words.itemFields).toHaveLength(200);
    expect(words.itemFields[199]).toBe('Name 199');
    // The policy's cap restates the library's (`LIST_MAX`, not exported by the package: imported by path, here only): held equal, so a
    // library that moves its cap fails this and not a render, which would refuse a list one word too long and lose every item.
    expect(words.itemFields).toHaveLength(LIST_MAX);
    const over = Array.from({ length: LIST_MAX + 5 }, (_, i) => `Name ${i}`);
    expect(readerItemWords(WORD_RULES(over), 'project-a')!.itemFields).toHaveLength(LIST_MAX);
  });

  it('tracker: the features carry the words in the vocabulary only when given, and never on the reader lab\'s mount', () => {
    const words = { itemFields: ['Item'], itemHeadings: ['Promise delta'] };
    for (const chrome of ['frame-bar', 'host-bar'] as const) {
      expect(readerFeatures(undefined, chrome, words)!.vocabulary).toMatchObject(words);
      for (const none of [undefined, null]) {
        const v = readerFeatures(undefined, chrome, none)!.vocabulary;
        expect('itemFields' in v, String(none)).toBe(false);
        expect('itemHeadings' in v, String(none)).toBe(false);
      }
    }
    const a = readerFeatures(undefined, 'frame-bar', words)!.vocabulary as { itemFields: string[] };
    expect(a.itemFields).not.toBe(words.itemFields);
    expect(readerFeatures('lab-draw', 'frame-bar', words)).toBeNull();
  });
});

// ---------------------------------------------------------------- the seed, in every layout

const STUB_ASSETS = { guard: 'g', bootstrap: 'b', enhance: 'e', css: 'c' };
const WORDS_A = { itemFields: ['Item', 'Ticket ref'], itemHeadings: ['Promise delta'] };
const LINKS_A = [{ value: 'ABC-12', href: 'https://tracker.example/browse/ABC-12' }, { value: 'ABC-99', href: 'https://tracker.example/browse/ABC-99' }];

function fakeStore(): EnumerableStoragePort {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); },
    key: (i) => [...data.keys()][i] ?? null, get length() { return data.size; },
  };
}

/** A stand-in for the library's mount that keeps what every library mount was handed. */
function libraryMount() {
  const calls: { document: RenderInput; adapters: HostAdapters }[] = [];
  const mount = vi.fn((_el: HTMLElement, o: { document: RenderInput; adapters: HostAdapters }) => {
    calls.push(o);
    return { destroy: vi.fn(), setPrefs: vi.fn(), setAppearance: vi.fn(), command: vi.fn(), setReading: vi.fn() } as unknown as DocFrame;
  });
  return { calls, mount: mount as unknown as typeof mountDocFrame };
}

function mountInput(over: Partial<ReaderMountInput> = {}): ReaderMountInput {
  const document: RenderInput = { result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: 'T', frontList: null, items: ['ABC-12', 'ABC-99'] } } };
  return {
    document, bytes: 100, docKey: 'project-a:specs:a.md', title: 'a.md', prefs: { theme: 'auto' },
    onLink: vi.fn(), onHash: vi.fn(), copy: vi.fn(), onReady: vi.fn(), onFallback: vi.fn(), ...over,
  };
}

async function mountWith(input: ReaderMountInput) {
  const lib = libraryMount();
  const m = await mountReader(document.createElement('div'), input, {
    mount: lib.mount, store: () => fakeStore(), assets: () => Promise.resolve(STUB_ASSETS), e17: 'does-not-hold',
  });
  return { lib, m };
}

/** The `items` adapter's answer for `values`, from one library mount's adapters. */
function itemsAnswer(a: HostAdapters, values: readonly string[]): readonly { value: string; href: string }[] | undefined {
  return a.items?.(values);
}

describe('tracker: the seed carries the words and the links', () => {
  it('tracker: matching item links in the seed (every layout, the first mount and each remount)', async () => {
    for (const layout of READER_LAYOUTS_OFFERED) {
      const { lib, m } = await mountWith(mountInput({ layout, items: { words: WORDS_A, links: LINKS_A } }));
      const first = lib.calls[0]!.adapters;
      expect(first.features?.vocabulary, `the words, first mount in ${layout}`).toMatchObject(WORDS_A);
      // The links the document names, and only those: ABC-99 is listed, ZZ-1 is not in the document.
      expect(itemsAnswer(first, ['ABC-12', 'ZZ-1']), layout).toEqual([LINKS_A[0]]);
      expect(itemsAnswer(first, ['ABC-12', 'ABC-99']), layout).toEqual(LINKS_A);
      expect(itemsAnswer(first, []), layout).toEqual([]);
      // Fresh plain objects, never the ones the input held.
      for (const l of itemsAnswer(first, ['ABC-12', 'ABC-99'])!) {
        expect(Object.getPrototypeOf(l)).toBe(Object.prototype);
        expect(LINKS_A.includes(l)).toBe(false);
      }
      // Every other layout, mounted again from this mount: the same words and links ride it.
      for (const to of READER_LAYOUTS_OFFERED.filter((l) => l !== layout)) {
        const before = lib.calls.length;
        m.remount?.({ layout: to });
        await waitFor(() => expect(lib.calls.length).toBe(before + 1));
        const a = lib.calls[before]!.adapters;
        expect(a.layout ?? 'default', `${layout} to ${to}`).toBe(to === 'default' ? 'default' : to);
        expect(a.features?.vocabulary, `the words, ${layout} to ${to}`).toMatchObject(WORDS_A);
        expect(itemsAnswer(a, ['ABC-12', 'ABC-99']), `${layout} to ${to}`).toEqual(LINKS_A);
      }
      // A same-page reopening mounts again too.
      const before = lib.calls.length;
      m.openAt?.('top');
      expect(lib.calls.length).toBe(before + 1);
      expect(itemsAnswer(lib.calls[before]!.adapters, ['ABC-12'])).toEqual([LINKS_A[0]]);
      m.destroy();
    }
  });

  it('tracker: a mount without items seeds neither the words nor an items adapter', async () => {
    for (const layout of READER_LAYOUTS_OFFERED) {
      const { lib, m } = await mountWith(mountInput({ layout }));
      const a = lib.calls[0]!.adapters;
      expect(a.items, layout).toBeUndefined();
      expect('items' in a, layout).toBe(false);
      const v = a.features?.vocabulary as Record<string, unknown>;
      expect('itemFields' in v, layout).toBe(false);
      expect('itemHeadings' in v, layout).toBe(false);
      m.destroy();
    }
  });

  it('the installed library accepts the seed: the words in the vocabulary and the links in the seed, no fallback', async () => {
    const el = document.createElement('div');
    document.body.append(el);
    const onFallback = vi.fn();
    const m = await mountReader(el, mountInput({ onFallback, items: { words: WORDS_A, links: LINKS_A } }), { store: () => fakeStore() });
    const srcdoc = el.querySelector('iframe')!.getAttribute('srcdoc')!;
    const parsed = new DOMParser().parseFromString(srcdoc, 'text/html');
    const seedEl = [...parsed.querySelectorAll('script')].find((s) => s.getAttribute('type') === 'application/json')!;
    const seed = JSON.parse(seedEl.textContent ?? '{}') as { items?: unknown; features: { vocabulary: unknown } };
    m.destroy();
    expect(onFallback).not.toHaveBeenCalled();
    expect(seed.features.vocabulary).toMatchObject(WORDS_A);
    expect(seed.items).toEqual(LINKS_A);
  });
});

// ---------------------------------------------------------------- the frame's job

const LINK: Omit<DocLinkContextValue, 'urls'> = {
  project: 'project-a', pageRef: null, pageAt: null, pageVariant: null, view: 'effective', section: DOC_SECTION_SLUGS[0]!, path: 'a.md',
  tree: treeOk(), pageSource: 'committed', onFragment: () => {},
};

function renderedWith(items?: readonly string[]): Awaited<ReturnType<ReaderDeps['render']>> {
  return {
    kind: 'rendered',
    result: {
      outcome: 'rendered', html: '<p>x</p>',
      meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [], ...(items === undefined ? {} : { items }) },
    },
    mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
    images: [], imagesTruncated: false,
  };
}

interface FrameRig {
  readonly element: ReactNode;
  readonly inputs: ReaderMountInput[];
  readonly library: ReturnType<typeof libraryMount>;
  readonly parser: ReturnType<typeof vi.fn>;
  readonly deps: ReaderDeps;
}

/** A `ReaderFrame` whose render, tracker rules and tracker job are the case's, and whose mount is the real bridge over a stand-in
 *  library mount, so a case sees both the input the frame built and the adapters the library would have been handed. */
function frameRig(over: { render?: ReaderDeps['render']; rules?: readonly TrackerRule[]; links?: MarkdownRunner['trackerLinks'] | null; text?: string }): FrameRig {
  const inputs: ReaderMountInput[] = [];
  const library = libraryMount();
  const deps: ReaderDeps = {
    render: over.render ?? vi.fn(async () => renderedWith()),
    mount: async (el, input) => {
      inputs.push(input);
      // The appearance root is left out: a hosted mount loads the console's fonts, which this case is not about.
      return mountReader(el, { ...input, appearanceRoot: undefined }, {
        mount: library.mount, store: () => fakeStore(), assets: () => Promise.resolve(STUB_ASSETS), e17: 'does-not-hold',
      });
    },
    images: async () => ({ urls: {}, drafts: 0, auth: 0 }),
    ...(over.rules === undefined ? {} : { trackerRules: () => over.rules! }),
    ...(over.links === null || over.links === undefined ? {} : { trackerLinks: over.links }),
  };
  const parser = vi.fn(async () => parseMarkdown('# Formatted', 'docs'));
  const assets = { loaders: fakeLoaders().loaders, queue: createFetchQueue(), onDraftAsset: () => {} };
  const element = createElement(DocsAssetContext, { value: assets },
    createElement(ReaderFrame, {
      key: 'k1', show: fileResponse(over.text ?? '# A').show, bodyKey: 'k1', link: { ...LINK, onFragment: () => {} },
      parser, reader: deps, pendingFragment: null, onFragmentConsumed: () => {},
    }));
  return { element, inputs, library, parser, deps };
}

const settled = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };

describe('tracker: the frame asks, starts the job, and mounts the rendered doc whatever the job answers', () => {
  it('tracker: Settings empty asks nothing of the library and posts no job', async () => {
    const renderFn = vi.fn<ReaderDeps['render']>(async () => renderedWith(['ABC-12']));
    const links = vi.fn<MarkdownRunner['trackerLinks']>();
    // No rule at all, and a rule for another project: each is no words.
    for (const rules of [[], WORD_RULES(['Other'], { projects: ['project-b'] }), undefined]) {
      renderFn.mockClear();
      const rig = frameRig({ render: renderFn, rules, links });
      const view = renderDom(rig.element);
      await waitFor(() => expect(rig.inputs).toHaveLength(1));
      expect(renderFn).toHaveBeenCalledTimes(1);
      expect('reader' in renderFn.mock.calls[0]![1], 'the render is asked without `reader`').toBe(false);
      expect(links).not.toHaveBeenCalled();
      expect(rig.inputs[0]!.items).toBeUndefined();
      const a = rig.library.calls[0]!.adapters;
      expect(a.items).toBeUndefined();
      const v = a.features?.vocabulary as Record<string, unknown>;
      expect('itemFields' in v).toBe(false);
      expect('itemHeadings' in v).toBe(false);
      view.unmount();
    }
  });

  it('tracker: a rule name with a space at either end, a control character or 65 characters is left out of the words, never altered', async () => {
    const renderFn = vi.fn<ReaderDeps['render']>(async () => renderedWith(['ABC-12']));
    const edge = 'x'.repeat(TRACKER_NAME_MAX_CHARS);
    const names = [' Lead', 'Trail ', `Bell${String.fromCharCode(7)}`, 'x'.repeat(TRACKER_NAME_MAX_CHARS + 1), 'Item', edge];
    // The vocabulary reaches the library with the links (a mount with none seeds no words), so the job answers one.
    const rig = frameRig({ render: renderFn, rules: WORD_RULES(names), links: vi.fn<MarkdownRunner['trackerLinks']>(async () => ({ kind: 'links', links: [LINKS_A[0]!] })) });
    renderDom(rig.element);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    const asked = (renderFn.mock.calls[0]![1] as { reader?: { itemFields: string[]; itemHeadings: string[] } }).reader;
    expect(asked).toEqual({ itemFields: ['Item', edge], itemHeadings: ['Promise delta'] });
    expect(rig.library.calls[0]!.adapters.features?.vocabulary).toMatchObject({ itemFields: ['Item', edge], itemHeadings: ['Promise delta'] });
  });

  it('tracker: the words go to the render, the job gets the listed values and the rules, and the links ride the mount', async () => {
    const rules = [...WORD_RULES(['Item']), ...WORD_RULES(['Ticket ref'], { projects: ['project-a'] }), ...WORD_RULES(['Other'], { projects: ['project-b'] })];
    const renderFn = vi.fn<ReaderDeps['render']>(async () => renderedWith(['ABC-12', 'ABC-99']));
    const links = vi.fn<MarkdownRunner['trackerLinks']>(async () => ({
      kind: 'links', links: [LINKS_A[0]!, { value: 'ZZ-1', href: 'https://tracker.example/browse/ZZ-1' }],
    }));
    const rig = frameRig({ render: renderFn, rules, links });
    renderDom(rig.element);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(renderFn.mock.calls[0]![1]).toMatchObject({ reader: { itemFields: ['Item', 'Ticket ref'], itemHeadings: ['Promise delta'] } });
    expect(links).toHaveBeenCalledTimes(1);
    expect(links.mock.calls[0]![0]).toEqual({ project: 'project-a', values: ['ABC-12', 'ABC-99'], rules });
    expect(links.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
    expect(rig.inputs[0]!.items).toEqual({ words: { itemFields: ['Item', 'Ticket ref'], itemHeadings: ['Promise delta'] }, links: [LINKS_A[0], { value: 'ZZ-1', href: 'https://tracker.example/browse/ZZ-1' }] });
    const a = rig.library.calls[0]!.adapters;
    expect(itemsAnswer(a, ['ABC-12', 'ABC-99'])).toEqual([LINKS_A[0]]);
    expect(a.features?.vocabulary).toMatchObject({ itemFields: ['Item', 'Ticket ref'] });
  });

  it('a document that lists no item starts no job, and a console with no job runner asks for the words and mounts without links', async () => {
    const rules = WORD_RULES(['Item']);
    const none = vi.fn<MarkdownRunner['trackerLinks']>();
    const rigA = frameRig({ rules, links: none });
    renderDom(rigA.element);
    await waitFor(() => expect(rigA.inputs).toHaveLength(1));
    expect(none).not.toHaveBeenCalled();
    expect(rigA.inputs[0]!.items).toBeUndefined();
    cleanup();
    const renderFn = vi.fn<ReaderDeps['render']>(async () => renderedWith(['ABC-12']));
    const rigB = frameRig({ render: renderFn, rules, links: null });
    renderDom(rigB.element);
    await waitFor(() => expect(rigB.inputs).toHaveLength(1));
    expect(rigB.inputs[0]!.items).toBeUndefined();
  });

  it.each([
    ['a timeout', { kind: 'timeout', budgetMs: 250 } as const],
    ['a throw', { kind: 'threw', error: 'TypeError' } as const],
    ['a failed worker', { kind: 'worker-failed', error: 'error' } as const],
    ['no worker', { kind: 'worker-unavailable' } as const],
    ['no link at all', { kind: 'links', links: [] } as const],
  ])('%s seeds no links and the rendered doc still mounts, never the plain view', async (_name, outcome) => {
    const rig = frameRig({ render: vi.fn(async () => renderedWith(['ABC-12'])), rules: WORD_RULES(['Item']), links: vi.fn(async () => outcome) });
    const { container } = renderDom(rig.element);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(rig.inputs[0]!.items).toBeUndefined();
    expect(rig.library.calls[0]!.adapters.items).toBeUndefined();
    expect(rig.parser).not.toHaveBeenCalled();
    expect(container.querySelector('.docs-reader')).not.toBeNull();
  });

  it('a rejected job likewise mounts the rendered doc with no links', async () => {
    const rig = frameRig({ render: vi.fn(async () => renderedWith(['ABC-12'])), rules: WORD_RULES(['Item']), links: vi.fn(async () => { throw new Error('gone'); }) });
    renderDom(rig.element);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(rig.inputs[0]!.items).toBeUndefined();
    expect(rig.parser).not.toHaveBeenCalled();
  });

  it.each([
    ['timeout', { kind: 'timeout', budgetMs: 250 } as const],
    ['threw', { kind: 'threw', error: 'TypeError' } as const],
    ['worker-failed', { kind: 'worker-failed', error: 'error' } as const],
    ['worker-unavailable', { kind: 'worker-unavailable' } as const],
  ])('tracker: a %s answer logs one console line that names the kind only', async (kind, outcome) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rig = frameRig({ render: vi.fn(async () => renderedWith(['ABC-12'])), rules: WORD_RULES(['Item']), links: vi.fn(async () => outcome) });
    renderDom(rig.element);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.filter((l) => l.startsWith('ccrc: tracker links'))).toEqual([`ccrc: tracker links (${kind})`]);
    expect(lines.filter((l) => l.startsWith('ccrc: reader'))).toEqual([]);
  });

  it('tracker: a links answer, empty or not, logs nothing; a rejection logs (rejected) and never the reason', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const quiet = frameRig({ render: vi.fn(async () => renderedWith(['ABC-12'])), rules: WORD_RULES(['Item']), links: vi.fn(async () => ({ kind: 'links', links: [] } as const)) });
    renderDom(quiet.element);
    await waitFor(() => expect(quiet.inputs).toHaveLength(1));
    expect(warn).not.toHaveBeenCalled();
    cleanup();
    const rig = frameRig({
      render: vi.fn(async () => renderedWith(['ABC-12'])), rules: WORD_RULES(['Item']),
      links: vi.fn(async () => { throw new Error('secret ABC-12 pattern'); }),
    });
    renderDom(rig.element);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(['ccrc: tracker links (rejected)']);
  });

  it('a body that ended while the job ran mounts nothing, and the job\'s signal is aborted', async () => {
    let settle!: (o: Awaited<ReturnType<MarkdownRunner['trackerLinks']>>) => void;
    let signal: AbortSignal | undefined;
    const links = vi.fn<MarkdownRunner['trackerLinks']>((_job, o) => {
      signal = o?.signal;
      return new Promise((resolve) => { settle = resolve; });
    });
    const rig = frameRig({ render: vi.fn(async () => renderedWith(['ABC-12'])), rules: WORD_RULES(['Item']), links });
    const view = renderDom(rig.element);
    await waitFor(() => expect(links).toHaveBeenCalledTimes(1));
    await settled();
    expect(rig.inputs).toHaveLength(0); // the mount waits for the job
    view.unmount();
    expect(signal?.aborted).toBe(true);
    settle({ kind: 'links', links: LINKS_A });
    await settled();
    expect(rig.inputs).toHaveLength(0);
    expect(rig.library.calls).toHaveLength(0);
  });

  it('60 rules with many names still send at most 50 values of 100 characters', async () => {
    const names = Array.from({ length: 60 }, (_, i) => `Rule number ${i} ${'n'.repeat(40)}`);
    const rules = WORD_RULES(names);
    const long = 'A'.repeat(TRACKER_ITEM_MAX_CHARS + 1);
    const items = Array.from({ length: 60 }, (_, i) => (i === 3 ? long : `ABC-${i}`));
    const clock = fakeTimers();
    const rigW = workerRig({ ack: false, hang: false });
    const runner = createMarkdownRunner({ spawn: rigW.spawn, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
    const renderFn = vi.fn<ReaderDeps['render']>(async () => renderedWith(items));
    const rig = frameRig({ render: renderFn, rules, links: (job, o) => runner.trackerLinks(job, o) });
    renderDom(rig.element);
    await waitFor(() => expect(rigW.posted('tracker-links')).toHaveLength(1));
    const asked = (renderFn.mock.calls[0]![1] as { reader?: { itemFields: string[] } }).reader!;
    expect(asked.itemFields).toEqual(names);
    const posted = rigW.posted('tracker-links')[0] as { values: string[]; rules: unknown[] };
    expect(posted.values).toHaveLength(TRACKER_ITEMS_MAX);
    expect(posted.values.every((v) => v.length <= TRACKER_ITEM_MAX_CHARS)).toBe(true);
    expect(posted.values).not.toContain(long);
    expect(posted.rules).toHaveLength(60);
    clock.advance(2000); // the job is never acknowledged: it ends, and the doc mounts
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(rig.inputs[0]!.items).toBeUndefined();
  });
});

// ---------------------------------------------------------------- the real runner and the real worker answers

/** A clock a case moves: the runner's timers, and nothing else's. */
function fakeTimers() {
  let now = 0;
  let seq = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  return {
    setTimer: (fn: () => void, ms: number): unknown => { seq += 1; pending.set(seq, { at: now + ms, fn }); return seq; },
    clearTimer: (h: unknown): void => { pending.delete(h as number); },
    advance(ms: number): void {
      const to = now + ms;
      for (;;) {
        let next: [number, { at: number; fn: () => void }] | undefined;
        for (const e of pending) if (e[1].at <= to && (next === undefined || e[1].at < next[1].at)) next = e;
        if (next === undefined) break;
        pending.delete(next[0]);
        now = Math.max(now, next[1].at);
        next[1].fn();
      }
      now = to;
    },
    live: (): number => pending.size,
  };
}

interface FakeWorker extends WorkerLike { terminated: boolean; deliver(data: unknown): void }

/** ONE fake worker for the one runner: a `render` message goes to the real `answerRenderJob` and a `tracker-links` message to the real
 *  `answerTrackerMessage`. `ack: false` is a worker that never says anything to a tracker job. `hang: true` models a pattern that never
 *  ends: when handling a message RAN a rule (`resolveItemLink`, counted by the wrapper above), that message's answer is never posted,
 *  and the acknowledgement, posted first, was. So a render job that ran a rule never answers either. */
function workerRig(mode: { ack: boolean; hang: boolean }) {
  const workers: FakeWorker[] = [];
  const log: { kind: string; message: unknown }[] = [];
  const spawn = (): WorkerLike => {
    const w: FakeWorker = {
      terminated: false, onmessage: null, onerror: null, onmessageerror: null,
      deliver: (data) => { queueMicrotask(() => { w.onmessage?.({ data }); }); },
      terminate: () => { w.terminated = true; },
      postMessage: (m) => {
        const kind = (m as { kind?: string }).kind ?? 'parse';
        log.push({ kind, message: m });
        const before = ran.rules;
        if (kind === 'render') {
          answerRenderJob(m, (r) => { if (!(mode.hang && ran.rules > before)) w.deliver(r); });
        } else if (kind === 'tracker-links' && mode.ack) {
          answerTrackerMessage(m, (x) => {
            if ('ack' in x) { w.deliver(x); return; }
            if (!(mode.hang && ran.rules > before)) w.deliver(x);
          });
        }
      },
    };
    workers.push(w);
    return w;
  };
  return { spawn, workers, posted: (kind: string): unknown[] => log.filter((l) => l.kind === kind).map((l) => l.message) };
}

const ITEM_DOC = '# Title\n\n**Spec** · 2026-10-12 · Item: ABC-12\n\nBody.\n';

/** A frame over the real runner and worker answers, for a document with one item and one rule. */
function runnerRig(mode: { ack: boolean; hang: boolean }, rule: TrackerRule = RULE_A) {
  const clock = fakeTimers();
  const rigW = workerRig(mode);
  const runner = createMarkdownRunner({ spawn: rigW.spawn, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  const rig = frameRig({
    text: ITEM_DOC, rules: [rule],
    render: (src, o) => runner.render(src, o), links: (job, o) => runner.trackerLinks(job, o),
  });
  return { clock, rigW, runner, rig };
}

describe('tracker: the job runs in the worker under its own clocks, and the document never waits on a pattern', () => {
  it('a matching rule seeds the link through the runner and the worker', async () => {
    const { rig } = runnerRig({ ack: true, hang: false });
    renderDom(rig.element);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(rig.inputs[0]!.items).toEqual({
      words: { itemFields: ['Item'], itemHeadings: ['Promise delta'] }, links: [{ value: 'ABC-12', href: 'https://tracker.example/browse/ABC-12' }],
    });
    expect(itemsAnswer(rig.library.calls[0]!.adapters, ['ABC-12'])).toEqual([{ value: 'ABC-12', href: 'https://tracker.example/browse/ABC-12' }]);
  });

  it('tracker: (a+)+ against 100 a and a b ends in the 250 ms job budget, the doc rendered, items as text', async () => {
    const evil: TrackerRule = { name: 'Item', pattern: '^(a+)+$', template: 'https://tracker.example/browse/{0}' };
    const { clock, rigW, rig } = runnerRig({ ack: true, hang: true }, evil);
    renderDom(rig.element);
    await waitFor(() => expect(rigW.posted('tracker-links')).toHaveLength(1));
    await settled(); // the acknowledgement came (the worker posts it first); the match is the part that never answers
    clock.advance(249);
    await settled();
    expect(rig.inputs, 'the budget runs from the acknowledgement: at 249 ms the doc still waits').toHaveLength(0);
    clock.advance(1);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(rigW.workers.find((w) => w.terminated), 'the worker that ran the pattern is terminated').toBeDefined();
    expect(rig.inputs[0]!.items, 'the items stay text').toBeUndefined();
    expect(rig.library.calls[0]!.adapters.items).toBeUndefined();
    expect(rig.parser, 'the doc is the rendered one').not.toHaveBeenCalled();
    expect(clock.live(), 'no timer is left running').toBe(0);
  });

  it('tracker: a matching timeout keeps the rendered doc, never the plain view', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { clock, rigW, rig } = runnerRig({ ack: true, hang: true });
    const { container } = renderDom(rig.element);
    await waitFor(() => expect(rigW.posted('tracker-links')).toHaveLength(1));
    await settled();
    clock.advance(250);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    await settled();
    expect(container.querySelector('.docs-reader'), 'the reader host is there').not.toBeNull();
    expect(container.querySelector('.doc-plain-note'), 'no plain-view note').toBeNull();
    expect(rig.parser).not.toHaveBeenCalled();
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('ccrc: reader')), 'the reader neither fell back nor failed to render').toEqual([]);
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('ccrc: tracker links')), 'the console says why there are no links').toEqual(['ccrc: tracker links (timeout)']);
    expect(rig.library.calls).toHaveLength(1);
  });

  it('tracker: no acknowledgement within 2000 ms of posting seeds no links and mounts the rendered doc', async () => {
    const { clock, rigW, rig } = runnerRig({ ack: false, hang: false });
    renderDom(rig.element);
    await waitFor(() => expect(rigW.posted('tracker-links')).toHaveLength(1));
    await settled();
    clock.advance(1999);
    await settled();
    expect(rig.inputs, 'at 1999 ms the doc still waits').toHaveLength(0);
    clock.advance(1);
    await waitFor(() => expect(rig.inputs).toHaveLength(1));
    expect(rig.inputs[0]!.items).toBeUndefined();
    expect(rig.parser).not.toHaveBeenCalled();
    const stale = rigW.workers.find((w) => w.terminated)!;
    expect(stale, 'the worker that never acknowledged is terminated').toBeDefined();
    // A late acknowledgement and a late answer reach nobody: nothing is mounted again and no link is seeded.
    const id = (rigW.posted('tracker-links')[0] as { id: number }).id;
    stale.deliver({ id, ack: true });
    stale.deliver({ id, outcome: { kind: 'links', links: LINKS_A } });
    await settled();
    expect(rig.inputs).toHaveLength(1);
    expect(rig.inputs[0]!.items).toBeUndefined();
    expect(rig.library.calls).toHaveLength(1);
    expect(clock.live()).toBe(0);
  });
});

// ---------------------------------------------------------------- the screen

function readerSpy(over: Partial<ReaderDeps> = {}) {
  const render = vi.fn<ReaderDeps['render']>(() => new Promise<never>(() => {}));
  const deps: ReaderDeps = { render, mount: vi.fn() as unknown as ReaderDeps['mount'], images: vi.fn() as unknown as ReaderDeps['images'], ...over };
  return { deps, render };
}

const SETTINGS_OK = (rules: TrackerRule[]) => ({ s: 'ok', value: { ok: true, settings: { rules, defaultBranches: {} } } }) as const;

describe('tracker: the screen reads Settings for a document page and hands the reader its rules', () => {
  it('a leaf page reads Settings once, and a doc rendered after the read has the words of its project\'s rules', async () => {
    const readSettings = vi.fn(async () => SETTINGS_OK([RULE_A, ...WORD_RULES(['Other'], { projects: ['project-b'] })]));
    let open!: () => void;
    const gate = new Promise<void>((r) => { open = r; });
    const f = fakeLoaders();
    f.file.mockImplementation(async () => { await gate; return okFile(); });
    const { deps, render } = readerSpy();
    navigate('/docs/project-a/specs/a.md');
    renderDom(createElement(DocsScreen, { path: location.pathname, search: location.search, loaders: f.loaders, reader: deps, readSettings }));
    await waitFor(() => expect(readSettings).toHaveBeenCalledTimes(1));
    await settled(); // the read has landed; the file has not
    open();
    await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    expect(render.mock.calls[0]![1]).toMatchObject({ reader: { itemFields: ['Item'], itemHeadings: ['Promise delta'] } });
    expect(readSettings).toHaveBeenCalledTimes(1);
  });

  it('a page never waits for Settings: a doc rendered before the read lands has no words, and none is added after', async () => {
    let land!: (a: ReturnType<typeof SETTINGS_OK>) => void;
    const pending = new Promise<ReturnType<typeof SETTINGS_OK>>((r) => { land = r; });
    const readSettings = vi.fn(() => pending);
    const { deps, render } = readerSpy();
    navigate('/docs/project-a/specs/a.md');
    renderDom(createElement(DocsScreen, { path: location.pathname, search: location.search, loaders: fakeLoaders().loaders, reader: deps, readSettings }));
    await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    expect('reader' in render.mock.calls[0]![1]).toBe(false);
    await act(async () => { land(SETTINGS_OK([RULE_A])); });
    await settled();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('with no settings door the doc renders without words', async () => {
    const { deps, render } = readerSpy();
    navigate('/docs/project-a/specs/a.md');
    renderDom(createElement(DocsScreen, { path: location.pathname, search: location.search, loaders: fakeLoaders().loaders, reader: deps }));
    await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    expect('reader' in render.mock.calls[0]![1]).toBe(false);
  });

  it('a screen with no reader deps given reads the runner\'s render and tracker job', async () => {
    vi.stubGlobal('Worker', function Worker() {});
    vi.spyOn(docsRunner, 'prewarm').mockImplementation(() => {});
    const renderSpy = vi.spyOn(docsRunner, 'render').mockResolvedValue(renderedWith(['ABC-12']));
    const linksSpy = vi.spyOn(docsRunner, 'trackerLinks').mockResolvedValue({ kind: 'links', links: [] });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const readSettings = vi.fn(async () => SETTINGS_OK([RULE_A]));
    let open!: () => void;
    const gate = new Promise<void>((r) => { open = r; });
    const f = fakeLoaders();
    f.file.mockImplementation(async () => { await gate; return okFile(); });
    navigate('/docs/project-a/specs/a.md');
    try {
      renderDom(createElement(DocsScreen, { path: location.pathname, search: location.search, loaders: f.loaders, readSettings }));
      await waitFor(() => expect(readSettings).toHaveBeenCalledTimes(1));
      await settled(); // the read has landed; the file has not
      open();
      await waitFor(() => expect(linksSpy).toHaveBeenCalledTimes(1));
      expect(renderSpy.mock.calls[0]![1]).toMatchObject({ reader: { itemFields: ['Item'], itemHeadings: ['Promise delta'] } });
      expect(linksSpy.mock.calls[0]![0]).toEqual({ project: 'project-a', values: ['ABC-12'], rules: [RULE_A] });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
