// The Docs index read for a reader outside the plugin (comments on a document section, spec 2026-11-30 §5; review 4506 F5):
// `readIndex` answers the cached index while it is fresh and reads once through the projects route's own flight otherwise,
// and a lane that did not run, or a read that failed, answers as a failure, never as an empty index; `readPrimaryIndex`, the
// composition root's arm, answers a failure when the primary node has no reader or no lanes. The destination read turns any
// failure into `owner-unmeasured` (doc-comments-destination.test.ts, over a fake index).
import { describe, expect, it } from 'vitest';
import { DOCS_CAP } from '../src/ccdargv.js';
import type { DocsLaneRun, DocsReadLane } from '../src/docs/lane.js';
import type { DocsJob } from '../src/docs/policy.js';
import { composeDocs, readIndex, readPrimaryIndex, type DocsComposition } from '../src/docs/routes.js';
import { faultRes, indexOk, line, nodeLanes, okRes, passThroughLane, scripted } from './docsRouteHelpers.js';

const NOW = 1_000_000;
const signal = new AbortController().signal;

function compose(run: ReturnType<typeof scripted>['run'], readLane?: () => DocsReadLane): DocsComposition {
  return composeDocs({ runCcd: run, fleetState: { ccdVerbs: ['caps', DOCS_CAP] } }, { nowMs: () => NOW, readLane });
}

/** A read lane that never runs its job: every booking answers `abandoned`, as a lane closing under it would. */
function abandoningLane(): DocsReadLane {
  return {
    async run<T>(_job: DocsJob, _signal: AbortSignal, _exec: () => Promise<T>): Promise<DocsLaneRun<T>> {
      return { kind: 'abandoned' };
    },
    load: () => ({ execs: 0, bytes: 0, large: 0, prepares: 0, queued: 0 }),
    close: () => undefined,
  };
}

describe('readIndex: the cached index, else one read through the projects route flight', () => {
  it('a miss reads the index once through ccd and answers it; a fresh hit answers it again with no second read', async () => {
    const rec = scripted(() => okRes(line(indexOk())));
    const docs = compose(rec.run, passThroughLane);
    const at = nodeLanes(docs);
    const reader = docs.readers.byNode.get(docs.readers.primary)!;
    expect(await readIndex(reader, at, docs.readers.primary, signal)).toEqual({ ok: true, answer: indexOk() });
    expect(rec.calls).toEqual([['docs-index', '--all']]);
    expect(await readIndex(reader, at, docs.readers.primary, signal)).toEqual({ ok: true, answer: indexOk() });
    expect(rec.calls, 'a fresh cached index was read again through ccd').toEqual([['docs-index', '--all']]);
  });

  it('a lane that did not run the read answers a failure, never an empty index, and ran no ccd', async () => {
    const rec = scripted(() => okRes(line(indexOk())));
    const docs = compose(rec.run, abandoningLane);
    const reader = docs.readers.byNode.get(docs.readers.primary)!;
    expect(await readIndex(reader, nodeLanes(docs), docs.readers.primary, signal)).toEqual({ ok: false });
    expect(rec.calls).toEqual([]);
  });

  it('a read that ran and failed answers a failure', async () => {
    const rec = scripted(() => faultRes());
    const docs = compose(rec.run, passThroughLane);
    const reader = docs.readers.byNode.get(docs.readers.primary)!;
    expect(await readIndex(reader, nodeLanes(docs), docs.readers.primary, signal)).toEqual({ ok: false });
    expect(rec.calls).toEqual([['docs-index', '--all']]);
  });
});

describe('readPrimaryIndex: the composition root arm over the primary node', () => {
  it('reads the primary node when it has a reader and lanes', async () => {
    const rec = scripted(() => okRes(line(indexOk())));
    const docs = compose(rec.run, passThroughLane);
    expect(await readPrimaryIndex(docs.readers, docs.lanes, signal)).toEqual({ ok: true, answer: indexOk() });
    expect(rec.calls).toEqual([['docs-index', '--all']]);
  });

  it('no reader on the primary node answers a failure and reads nothing', async () => {
    const rec = scripted(() => okRes(line(indexOk())));
    const docs = compose(rec.run, passThroughLane);
    const noReader = { primary: docs.readers.primary, byNode: new Map() };
    expect(await readPrimaryIndex(noReader, docs.lanes, signal)).toEqual({ ok: false });
    expect(rec.calls).toEqual([]);
  });

  it('no lanes on the primary node answers a failure and reads nothing', async () => {
    const rec = scripted(() => okRes(line(indexOk())));
    const docs = compose(rec.run, passThroughLane);
    const noLanes = { primary: docs.lanes.primary, byNode: new Map() };
    expect(await readPrimaryIndex(docs.readers, noLanes, signal)).toEqual({ ok: false });
    expect(rec.calls).toEqual([]);
  });
});
