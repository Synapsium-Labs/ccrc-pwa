// The Docs index read for a reader outside the plugin (comments on a document section, spec 2026-11-30 §5; review 4506 F5):
// `readIndex` answers the cached index while it is fresh and reads once through the projects route's own flight otherwise,
// and a lane that did not run, or a read that failed, answers as a failure, never as an empty index; `readPrimaryIndex`, the
// composition root's arm, answers a failure when the primary node has no reader or no lanes. The destination read turns any
// failure into `owner-unmeasured` (doc-comments-destination.test.ts, over a fake index).
import { describe, expect, it } from 'vitest';
import { DOCS_CAP, DOCS_FOLDERS_CAP } from '../src/ccdargv.js';
import type { CcdResult } from '../src/lifecycle.js';
import type { DocsLaneRun, DocsReadLane } from '../src/docs/lane.js';
import { docsBusyBody, type DocsJob } from '../src/docs/policy.js';
import { composeDocs, readIndex, readPrimaryFolderList, readPrimaryIndex, type DocsComposition } from '../src/docs/routes.js';
import { docsApi } from '../../shared/docs.js';
import {
  FOLDER_FIXTURE_PATH, PWA_HEADERS, docsApp, faultRes, folderHeaders, indexOk, line, nodeLanes, okRes, passThroughLane, scripted, until,
} from './docsRouteHelpers.js';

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

/** A read lane that refuses every job `busy` (a full queue, an expired wait or a closed lane): the exec never runs. */
function busyLane(): DocsReadLane {
  return {
    async run<T>(_job: DocsJob, _signal: AbortSignal, _exec: () => Promise<T>): Promise<DocsLaneRun<T>> {
      return { kind: 'busy', body: docsBusyBody('read') };
    },
    load: () => ({ execs: 0, bytes: 0, large: 0, prepares: 0, queued: 0 }),
    close: () => undefined,
  };
}

describe('readIndex: the cached index, else one read through the projects route flight', () => {
  // SC1's last review, F1: the claim that `readIndex` reads through the projects route's own flight is pinned, not only
  // stated. A projects request holds the one ccd read open; `readIndex`, asked meanwhile, joins that flight, so two
  // concurrent reads cost one ccd call.
  it('joins the projects route flight: a read asked while a projects request is in flight starts no second ccd call', async () => {
    const held: ((r: CcdResult) => void)[] = [];
    const rec = scripted(() => new Promise<CcdResult>((resolve) => { held.push(resolve); }));
    const { app, docs } = await docsApp({ run: rec.run, nowMs: () => NOW, readLane: passThroughLane });
    try {
      const route = app.inject({ method: 'GET', url: '/api/docs/projects', headers: PWA_HEADERS });
      await until(() => rec.calls.length === 1, 'the projects route started its index read');
      const reader = docs.readers.byNode.get(docs.readers.primary)!;
      const read = readIndex(reader, nodeLanes(docs), docs.readers.primary, signal);
      await new Promise<void>((resolve) => setImmediate(resolve));
      for (const release of held) release(okRes(line(indexOk())));
      expect(await read).toEqual({ ok: true, answer: indexOk() });
      expect((await route).statusCode).toBe(200);
      expect(rec.calls, 'readIndex started a ccd call of its own beside the projects route').toEqual([['docs-index', '--all']]);
    } finally {
      await app.close();
    }
  });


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

  // SC1's last review, F2: the lane's other "did not run" answer, `busy`, is a failure too, never a thrown read.
  it('a lane that answers busy answers a failure, never an empty index or a throw, and ran no ccd', async () => {
    const rec = scripted(() => okRes(line(indexOk())));
    const docs = compose(rec.run, busyLane);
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

/** `docs-folder --list`'s answer: one readable folder and one whose registry file is unreadable. */
const folderListLine = (): string => line({
  v: 1, verb: 'docs-folder', ok: true, elapsedMs: 2,
  folders: [{ label: 'notes', path: FOLDER_FIXTURE_PATH, state: 'ok' }, { label: 'team-a', path: null, state: 'unreadable' }],
});

function composeFolders(run: ReturnType<typeof scripted>['run'], readLane?: () => DocsReadLane): DocsComposition {
  return composeDocs({ runCcd: run, fleetState: { ccdVerbs: ['caps', DOCS_CAP, DOCS_FOLDERS_CAP] } }, { nowMs: () => NOW, readLane });
}

// Page memory's folder doors list the folders on the read lane the Docs folder list door queues on, through the same flight
// (review of wave 119): a read beside a door request costs one ccd call, and a lane that did not run it is "not measured".
describe('readPrimaryFolderList: the composition root arm over the primary node', () => {
  it('lists the primary node\'s folders through the read lane when it has a folder reader and lanes', async () => {
    const rec = scripted(() => okRes(folderListLine()));
    const docs = composeFolders(rec.run, passThroughLane);
    const read = await readPrimaryFolderList(docs.folderReaders, docs.lanes, signal);
    expect(read).not.toBeNull();
    expect(read).toMatchObject({ ok: true, answer: { folders: [{ label: 'notes', state: 'ok' }, { label: 'team-a', path: null, state: 'unreadable' }] } });
    expect(rec.calls).toEqual([['docs-folder', '--list']]);
  });

  it('a failed listing answers the reader\'s own failure, not null', async () => {
    const rec = scripted(() => faultRes());
    const docs = composeFolders(rec.run, passThroughLane);
    const read = await readPrimaryFolderList(docs.folderReaders, docs.lanes, signal);
    expect(read).toMatchObject({ ok: false });
    expect(rec.calls).toEqual([['docs-folder', '--list']]);
  });

  it('no folder reader on the primary node answers null (not measured) and lists nothing', async () => {
    const rec = scripted(() => okRes(folderListLine()));
    const docs = composeFolders(rec.run, passThroughLane);
    const noReader = { primary: docs.folderReaders.primary, byNode: new Map() };
    expect(await readPrimaryFolderList(noReader, docs.lanes, signal)).toBeNull();
    expect(rec.calls).toEqual([]);
  });

  it('no lanes on the primary node answers null (not measured) and lists nothing', async () => {
    const rec = scripted(() => okRes(folderListLine()));
    const docs = composeFolders(rec.run, passThroughLane);
    const noLanes = { primary: docs.lanes.primary, byNode: new Map() };
    expect(await readPrimaryFolderList(docs.folderReaders, noLanes, signal)).toBeNull();
    expect(rec.calls).toEqual([]);
  });

  it('a lane that answers busy answers null, never an empty list, and ran no ccd', async () => {
    const rec = scripted(() => okRes(folderListLine()));
    const docs = composeFolders(rec.run, busyLane);
    expect(await readPrimaryFolderList(docs.folderReaders, docs.lanes, signal)).toBeNull();
    expect(rec.calls).toEqual([]);
  });

  it('a lane that abandons the read answers null, never an empty list, and ran no ccd', async () => {
    const rec = scripted(() => okRes(folderListLine()));
    const docs = composeFolders(rec.run, abandoningLane);
    expect(await readPrimaryFolderList(docs.folderReaders, docs.lanes, signal)).toBeNull();
    expect(rec.calls).toEqual([]);
  });

  // The door's own flight: a read asked while the Docs folder list door's request is in flight joins it, so two concurrent
  // listings cost one ccd call.
  it('joins the folder list door flight: a read asked while a door request is in flight starts no second ccd call', async () => {
    const held: ((r: CcdResult) => void)[] = [];
    const rec = scripted(() => new Promise<CcdResult>((resolve) => { held.push(resolve); }));
    const { app, docs } = await docsApp({
      run: rec.run, verbs: ['caps', DOCS_CAP, DOCS_FOLDERS_CAP], nowMs: () => NOW, readLane: passThroughLane, folders: { signIn: 'armed' },
    });
    try {
      const door = app.inject({ method: 'GET', url: docsApi.folders(), headers: folderHeaders() });
      await until(() => rec.calls.length === 1, 'the folder list door started its listing');
      const read = readPrimaryFolderList(docs.folderReaders, docs.lanes, signal);
      await new Promise<void>((resolve) => setImmediate(resolve));
      for (const release of held) release(okRes(folderListLine()));
      expect(await read).toMatchObject({ ok: true, answer: { folders: [{ label: 'notes' }, { label: 'team-a' }] } });
      expect((await door).statusCode).toBe(200);
      expect(rec.calls, 'the read started a ccd call of its own beside the door').toEqual([['docs-folder', '--list']]);
    } finally {
      await app.close();
    }
  });
});
