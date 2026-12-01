// The committed whole read of a section comment (spec 2026-11-30-docs-section-comments-design.md §4; plan SC2.2):
// `docs/routes.ts#pinnedReadOver`, the Docs plugin's adapter of `coord/docCommentsPorts.ts#DocsPinnedRead`, over a fake
// `DocsReader` and the node's real lanes. A committed pin reads once; a draft reads at its pin, then at its head through the
// derived committed pin (served ref `refs/heads/<branch>`), and passes only when the two sha256 agree; every failure folds to
// its word; nothing is cached across pins. Fixtures: `project-a` only.
import { describe, expect, it } from 'vitest';
import { DOCS_MAX_DOC_BYTES, type DocPin, type DocsShowOk } from '../../shared/docs.js';
import { DOCS_CAP } from '../src/ccdargv.js';
import type { DocsLaneRun, DocsReadLane } from '../src/docs/lane.js';
import { docsBusyBody, type DocsJob } from '../src/docs/policy.js';
import type { DocsReader, DocsShowAsk, DocsShowRead } from '../src/docs/ports.js';
import { composeDocs, pinnedReadOver } from '../src/docs/routes.js';
import { okRes, passThroughLane, scripted, showLine } from './docsRouteHelpers.js';

const COMMIT = 'c'.repeat(40);
const HEAD = 'd'.repeat(40);
const committedPin: DocPin = { kind: 'committed', commit: COMMIT, servedRef: 'refs/remotes/origin/main', section: 'specs', path: 'x.md' };
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const sha = (b: Uint8Array): string => {
  const parsed = JSON.parse(showLine(committedPin, b)) as DocsShowOk;
  return parsed.sha256;
};
const draftPin = (bytes: Uint8Array): DocPin => ({ kind: 'draft', branch: 'ws/x', head: HEAD, section: 'specs', path: 'x.md', fp: sha(bytes) });

/** What a show answers, by the pin it was asked: bytes, a failure word, or a throw. */
type Script = (pin: DocPin) => Uint8Array | { failure: string } | 'throw';

interface Rig { read: ReturnType<typeof pinnedReadOver>; asked: { pin: DocPin; ask: DocsShowAsk }[] }

function rig(script: Script, o: { readLane?: () => DocsReadLane; noReader?: boolean; onRef?: string } = {}): Rig {
  const asked: Rig['asked'] = [];
  const docs = composeDocs({ runCcd: scripted(() => okRes('')).run, fleetState: { ccdVerbs: ['caps', DOCS_CAP] } },
    { nowMs: () => 1, readLane: o.readLane ?? passThroughLane });
  const fake = {
    show: async (_src: unknown, pin: DocPin, ask: DocsShowAsk): Promise<DocsShowRead> => {
      asked.push({ pin, ask });
      const out = script(pin);
      if (out === 'throw') throw new Error('fixture: the show threw');
      if ('failure' in out) return { ok: false, failure: out.failure as never };
      const over = pin.kind === 'committed' && o.onRef !== undefined ? { onRef: o.onRef } : {};
      return { ok: true, answer: JSON.parse(showLine(pin, out, over)) as DocsShowOk, bytes: out };
    },
  } as unknown as DocsReader;
  const readers = { primary: docs.readers.primary, byNode: o.noReader === true ? new Map() : new Map([[docs.readers.primary, fake]]) };
  return { read: pinnedReadOver(readers, docs.lanes), asked };
}

const signal = new AbortController().signal;

describe('pinnedReadOver: the committed whole read', () => {
  it('a committed pin is read once, whole, at the Markdown cap, and answers its text and the pin itself', async () => {
    const bytes = enc('# Title\n\n## The binding\n');
    const r = rig(() => bytes);
    expect(await r.read.read('project-a', committedPin, signal)).toEqual({ ok: true, text: '# Title\n\n## The binding\n', committed: committedPin });
    expect(r.asked.map((a) => a.pin)).toEqual([committedPin]);
    expect(r.asked[0]!.ask).toMatchObject({ maxBytes: DOCS_MAX_DOC_BYTES, listedBlob: null });
  });

  it('a draft equal to its head reads at its pin, then at the derived committed pin, and answers that commit', async () => {
    const bytes = enc('# Title\n');
    const draft = draftPin(bytes);
    const r = rig(() => bytes);
    const derived = { kind: 'committed', commit: HEAD, servedRef: 'refs/heads/ws/x', section: 'specs', path: 'x.md' };
    expect(await r.read.read('project-a', draft, signal)).toEqual({ ok: true, text: '# Title\n', committed: derived });
    expect(r.asked.map((a) => a.pin)).toEqual([draft, derived]);
  });

  it('a draft whose bytes differ from its head answers draft-uncommitted', async () => {
    const shown = enc('# Title, edited\n');
    const r = rig((pin) => (pin.kind === 'draft' ? shown : enc('# Title\n')));
    expect(await r.read.read('project-a', draftPin(shown), signal)).toEqual({ ok: false, word: 'draft-uncommitted' });
  });

  describe('each failure folds to its word', () => {
    const cases: [string, string][] = [
      ['draft-changed', 'version-moved'], ['worktree-moved', 'version-moved'], ['too-large', 'too-large'],
      ['unknown-commit', 'version-unreadable'], ['object-missing', 'version-unreadable'], ['absent-path', 'version-unreadable'],
      ['docs-busy', 'version-unreadable'],
    ];
    for (const [failure, word] of cases) {
      it(`${failure} at the opened pin: ${word}`, async () => {
        const r = rig(() => ({ failure }));
        expect(await r.read.read('project-a', committedPin, signal)).toEqual({ ok: false, word });
      });
    }
    it('a failure at the head read of a draft answers its word too', async () => {
      const bytes = enc('# Title\n');
      const r = rig((pin) => (pin.kind === 'draft' ? bytes : { failure: 'unknown-commit' }));
      expect(await r.read.read('project-a', draftPin(bytes), signal)).toEqual({ ok: false, word: 'version-unreadable' });
    });
  });

  it('a lane that did not run the read, a throwing show, and a node with no reader each answer version-unreadable', async () => {
    const busy = (): DocsReadLane => ({
      async run<T>(_j: DocsJob, _s: AbortSignal, _e: () => Promise<T>): Promise<DocsLaneRun<T>> { return { kind: 'busy', body: docsBusyBody('read') }; },
      load: () => ({ execs: 0, bytes: 0, large: 0, prepares: 0, queued: 0 }), close: () => undefined,
    });
    expect(await rig(() => enc('x'), { readLane: busy }).read.read('project-a', committedPin, signal)).toEqual({ ok: false, word: 'version-unreadable' });
    expect(await rig(() => 'throw').read.read('project-a', committedPin, signal)).toEqual({ ok: false, word: 'version-unreadable' });
    expect(await rig(() => enc('x'), { noReader: true }).read.read('project-a', committedPin, signal)).toEqual({ ok: false, word: 'version-unreadable' });
  });

  // Review 4546 F11 (the coordinator's ruling: fail closed). A committed pin's served ref decides its owner, so a show is
  // believed only when it measured the commit contained in that ref: `contains` reads (the cases above), `not-contained` is
  // `version-moved`, and `unmeasured` is `version-unreadable`. The draft's head read is a committed show too.
  describe("a committed show is believed only when its commit is contained in the pin's ref", () => {
    it.each([['not-contained', 'version-moved'], ['unmeasured', 'version-unreadable']])('onRef %s answers %s', async (onRef, word) => {
      const r = rig(() => enc('# Title\n'), { onRef });
      expect(await r.read.read('project-a', committedPin, signal)).toEqual({ ok: false, word });
    });
    it("a draft whose head is not contained in its branch answers version-moved, at the head read", async () => {
      const bytes = enc('# Title\n');
      const r = rig(() => bytes, { onRef: 'not-contained' });
      expect(await r.read.read('project-a', draftPin(bytes), signal)).toEqual({ ok: false, word: 'version-moved' });
      expect(r.asked).toHaveLength(2);
    });
  });

  it('nothing is cached across reads: the same pin read twice is shown twice, and a second pin reads its own bytes', async () => {
    const other: DocPin = { ...committedPin, commit: 'e'.repeat(40) } as DocPin;
    const r = rig((pin) => enc(pin.kind === 'committed' && pin.commit === COMMIT ? 'first\n' : 'second\n'));
    expect(await r.read.read('project-a', committedPin, signal)).toMatchObject({ ok: true, text: 'first\n' });
    expect(await r.read.read('project-a', committedPin, signal)).toMatchObject({ ok: true, text: 'first\n' });
    expect(await r.read.read('project-a', other, signal)).toMatchObject({ ok: true, text: 'second\n' });
    expect(r.asked).toHaveLength(3);
  });
});
