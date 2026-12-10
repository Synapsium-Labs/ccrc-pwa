// The Overlord's documents door's adapter (Overlord W2r PR 1, C94; review 4837 F2): `docs/routes.ts#overlordDocsReadOver`, the
// Docs plugin's adapter of `coord/overlordReaderPorts.ts#OverlordDocsRead`, over a stub `DocsReader` and the node's real lanes
// (a lane of the case's own where a case needs one that does not run). It pins the adapter's own mappings, which no route suite
// reaches (every door suite runs over a hand-made port): a committed pin passes through as committed; a draft pin is never
// answered; too-large and version-moved answer as words with no text; a lane that did not run the tree answers docs-busy; a
// requester gone before it ran answers docs-busy too; an index that could not be read, and a node with no reader, answer the
// unknown-failure word. The pinned read itself is `doc-comments-pinned-read.test.ts`'s. Fixtures: `project-a` only.
import { describe, expect, it } from 'vitest';
import { DOCS_FAILURES, type DocPin, type DocsShowOk } from '../../shared/docs.js';
import { DOCS_CAP } from '../src/ccdargv.js';
import type { DocsLaneRun, DocsReadLane } from '../src/docs/lane.js';
import { docsBusyBody, type DocsJob } from '../src/docs/policy.js';
import type { DocsReader, DocsShowAsk, DocsShowRead } from '../src/docs/ports.js';
import { composeDocs, overlordDocsReadOver } from '../src/docs/routes.js';
import { indexOk, okRes, passThroughLane, scripted, showLine, treeOk } from './docsRouteHelpers.js';

const COMMIT = 'c'.repeat(40);
const committedPin = { kind: 'committed', commit: COMMIT, servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'x.md' } as const;
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const signal = new AbortController().signal;
const BUSY = docsBusyBody('read');

/** What each read of the stub answers: a show by the pin it was asked, the index and the tree as given. */
interface Script {
  show?: (pin: DocPin) => Uint8Array | { failure: string };
  index?: () => Awaited<ReturnType<DocsReader['index']>>;
  tree?: () => Awaited<ReturnType<DocsReader['tree']>>;
  /** What a committed show measured of its commit against the pin's ref; absent, `contains`. */
  onRef?: string;
}
interface Rig { read: ReturnType<typeof overlordDocsReadOver>; shown: DocPin[]; listed: number }

/** A lane that never runs a job: `busy` answers the read lane's own busy body, `abandoned` a requester gone before it ran. */
const laneThat = (kind: 'busy' | 'abandoned') => (): DocsReadLane => ({
  async run<T>(_j: DocsJob, _s: AbortSignal, _e: () => Promise<T>): Promise<DocsLaneRun<T>> {
    return kind === 'busy' ? { kind: 'busy', body: BUSY } : { kind: 'abandoned' };
  },
  load: () => ({ execs: 0, bytes: 0, large: 0, prepares: 0, queued: 0 }), close: () => undefined,
});

function rig(s: Script = {}, o: { readLane?: () => DocsReadLane; noReader?: boolean } = {}): Rig {
  const shown: DocPin[] = [];
  let listed = 0;
  const docs = composeDocs({ runCcd: scripted(() => okRes('')).run, fleetState: { ccdVerbs: ['caps', DOCS_CAP] } },
    { nowMs: () => 1, readLane: o.readLane ?? passThroughLane });
  const stub = {
    index: async () => { listed += 1; return s.index?.() ?? { ok: true, answer: indexOk({ projects: [{ project: 'project-a', state: 'ready', github: { state: 'none' } }] }) }; },
    tree: async () => { listed += 1; return s.tree?.() ?? { ok: true, answer: treeOk({ project: 'project-a' }) }; },
    show: async (_src: unknown, pin: DocPin, _ask: DocsShowAsk): Promise<DocsShowRead> => {
      shown.push(pin);
      const out = s.show?.(pin) ?? enc('# A committed document\n');
      if ('failure' in out) return { ok: false, failure: out.failure as never };
      return { ok: true, answer: JSON.parse(showLine(pin, out, s.onRef === undefined ? {} : { onRef: s.onRef })) as DocsShowOk, bytes: out };
    },
  } as unknown as DocsReader;
  const readers = { primary: docs.readers.primary, byNode: o.noReader === true ? new Map() : new Map([[docs.readers.primary, stub]]) };
  return { read: overlordDocsReadOver(readers, docs.lanes), shown, get listed() { return listed; } } as Rig;
}

describe('overlordDocsReadOver: the file read', () => {
  it('a committed pin passes through as committed: read once at that pin, its text answered', async () => {
    const r = rig();
    expect(await r.read.file('project-a', committedPin, signal)).toEqual({ ok: true, text: '# A committed document\n' });
    expect(r.shown).toEqual([committedPin]);
  });

  it('a draft pin is never answered, even one whose bytes equal its head: nothing is shown, and no text comes back', async () => {
    const r = rig();
    const draft = { kind: 'draft', branch: 'ws/x', head: 'd'.repeat(40), section: 'specs', path: 'x.md', fp: 'f'.repeat(64) } as DocPin;
    const got = await r.read.file('project-a', draft as never, signal);
    expect(got).toEqual({ ok: false, failure: 'draft-uncommitted' });
    expect('text' in got).toBe(false);
    expect(r.shown).toEqual([]);
  });

  it.each([['too-large', 'too-large'], ['draft-changed', 'version-moved']])('a show failing %s answers the word %s, with no text', async (failure, word) => {
    const got = await rig({ show: () => ({ failure }) }).read.file('project-a', committedPin, signal);
    expect(got).toEqual({ ok: false, failure: word });
  });

  it('a committed show whose commit is not contained in its ref answers version-moved, with no text', async () => {
    const r = rig({ onRef: 'not-contained' });
    expect(await r.read.file('project-a', committedPin, signal)).toEqual({ ok: false, failure: 'version-moved' });
    expect(r.shown).toEqual([committedPin]);
  });
});

describe('overlordDocsReadOver: the tree read', () => {
  it('a tree the reader answers passes through, its ref as the reader resolved it', async () => {
    const got = await rig().read.tree('project-a', null, signal);
    expect(got).toMatchObject({ ok: true, answer: { project: 'project-a', ref: { name: 'main', commit: treeOk().ref.commit } } });
  });

  it('the tree read\'s own failure body is carried unchanged', async () => {
    expect(await rig({ tree: () => ({ ok: false, failure: 'unresolved-ref', detail: 'no such branch' }) }).read.tree('project-a', null, signal))
      .toEqual({ ok: false, failure: 'unresolved-ref', detail: 'no such branch' });
  });

  it('a lane that did not run the tree answers docs-busy, the lane\'s own body; nothing was listed', async () => {
    const r = rig({}, { readLane: laneThat('busy') });
    const got = await r.read.tree('project-a', null, signal);
    expect(got).toEqual({ ok: false, failure: 'docs-busy', ...(BUSY.detail === undefined ? {} : { detail: BUSY.detail }) });
    expect(r.listed).toBe(0);
  });

  it('a requester gone before the lane ran it answers docs-busy too, never a tree', async () => {
    const got = await rig({}, { readLane: laneThat('abandoned') }).read.tree('project-a', null, signal);
    expect(got).toMatchObject({ ok: false, failure: 'docs-busy' });
  });

  it('a node with no reader answers the unknown-failure word', async () => {
    expect(await rig({}, { noReader: true }).read.tree('project-a', null, signal)).toMatchObject({ ok: false, failure: 'unknown-failure' });
  });
});

describe('overlordDocsReadOver: the index read', () => {
  it('an index the reader answers passes through', async () => {
    expect(await rig().read.index(signal)).toMatchObject({ ok: true, answer: { projects: [{ project: 'project-a', state: 'ready' }] } });
  });

  it('an index that could not be read answers the unknown-failure word, never an empty index', async () => {
    const got = await rig({ index: () => ({ ok: false, failure: 'ccd-failed' as never }) }).read.index(signal);
    expect(got).toMatchObject({ ok: false, failure: 'unknown-failure' });
    expect('answer' in got).toBe(false);
  });

  it('a lane that did not run the index, and a node with no reader, answer the unknown-failure word', async () => {
    expect(await rig({}, { readLane: laneThat('busy') }).read.index(signal)).toMatchObject({ ok: false, failure: 'unknown-failure' });
    expect(await rig({}, { noReader: true }).read.index(signal)).toMatchObject({ ok: false, failure: 'unknown-failure' });
  });

  it('CONTROL: the words this suite expects are the Docs reader\'s own failure words', () => {
    for (const w of ['docs-busy', 'unknown-failure', 'unresolved-ref']) expect(Object.keys(DOCS_FAILURES), w).toContain(w);
  });
});
