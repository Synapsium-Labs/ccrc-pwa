// Task M2b.1 (plan 2026-12-05-docs-interactive-pages.md; design 2026-12-04-docs-interactive-pages-design.md §5, Figure 3): the page
// key and its checks, `memoryPlace.ts`. One `it` per case the plan names, so the mutation rows (M2-M8, M2-M9, M2-M28 to M2-M30,
// M2-M32) cite a title.
import { describe, expect, it } from 'vitest';
import type { DocPin, DocsPageLocation, DocsShowOk, DocsTreeOk } from '../../shared/docs';
import { SECRET_MASK, SECRET_MASK_TOO_LARGE } from '../../shared/api';
import type { PageMemoryRead } from '../../shared/pageMemory';
import type { MockupContext } from '../src/docs/mockup/ports';
import {
  anchorAnswerOf, anchorReadOf, cardRowHref, focusVerdictOf, keptOf, knownAfterAnswer, memoryAnswerStands, memoryOpeningOf,
  memoryPlaceOf, memoryReadOutcomeOf, memoryTargetOf, noMemoryHereWhy, pageMemoryClearedOf, pageMemoryListOf, sameTarget,
  type MemoryReadOutcome,
} from '../src/docs/mockup/memoryPlace';
import type { DocsFileAnswer } from '../src/docs/failures';

type Leaf = DocsPageLocation & { kind: 'path' };
type Via = DocsTreeOk['ref']['via'];

const room = { page: 1, project: 2, box: 3 };

function tree(ref: { served: string; name: string; via: Via }): DocsTreeOk {
  return { ref: { requested: null, side: 'origin', commit: 'c0', tried: [], relation: 'equal', counterpart: null, ...ref } } as unknown as DocsTreeOk;
}
const committed = (commit = 'c1', servedRef = 'refs/heads/main'): DocPin =>
  ({ kind: 'committed', commit, servedRef, section: 'specs', path: 'a.html' });
const draft = (): DocPin => ({ kind: 'draft', branch: 'ws/x', head: 'h', fp: 'f' } as unknown as DocPin);
function ctx(t: DocsTreeOk, pin: DocPin = committed()): MockupContext { return { project: 'project-a', pin, tree: t }; }
function leaf(over: { ref?: string | null; at?: string | null } = {}): Leaf {
  return {
    kind: 'path', project: 'project-a', section: 'specs', path: 'a.html', dirSlash: false,
    ref: (over.ref ?? null) as Leaf['ref'], at: over.at ?? null, view: 'effective', frame: 'inline',
  };
}
const show = (onRef?: 'contains' | 'not-contained' | 'unmeasured'): DocsShowOk => ({ onRef } as unknown as DocsShowOk);
const held = (over: Partial<Extract<PageMemoryRead, { held: true }>> = {}): MemoryReadOutcome => ({
  kind: 'held',
  read: { ok: true, held: true, values: [], revision: 3, epoch: 2, anchor: null, defaultRef: null, room, handle: 'h1', ...over },
});
const noRow: MemoryReadOutcome = { kind: 'no-row', read: { ok: true, held: false, room } };
const none = (why: string) => ({ kind: 'none', why });

const originMain = () => tree({ served: 'refs/heads/main', name: 'main', via: 'default:origin-head' });
const branchTree = (name = 'ws/board', via: Via = 'origin') => tree({ served: `refs/heads/${name}`, name, via });
const noReads = { show: null, anchorRead: null };

describe('memoryTargetOf', () => {
  it('a branch named default: ?ref=default keys refs/heads/default, never :default', () => {
    const t = memoryTargetOf(leaf({ ref: 'default' }), ctx(branchTree('default', 'local')));
    expect(t).toEqual({ kind: 'project', project: 'project-a', view: 'refs/heads/default', section: 'specs', path: 'a.html' });
  });
  it('?ref= the default branch: ?ref=main keys refs/heads/main, apart from :default', () => {
    const asked = memoryTargetOf(leaf({ ref: 'main' }), ctx(tree({ served: 'refs/heads/main', name: 'main', via: 'origin' })));
    const def = memoryTargetOf(leaf(), ctx(originMain()));
    expect(asked).toMatchObject({ view: 'refs/heads/main' });
    expect(def).toMatchObject({ view: ':default' });
  });
  it('keys the branch the read resolved, not the name as typed, and refuses a qualified resolution', () => {
    expect(memoryTargetOf(leaf({ ref: 'board' }), ctx(branchTree('ws/board', 'local')))).toMatchObject({ view: 'refs/heads/ws/board' });
    expect(memoryTargetOf(leaf({ ref: 'x' }), ctx(branchTree('ws/board', 'qualified')))).toBeNull();
  });
  it('the default view needs a default: resolution', () => {
    expect(memoryTargetOf(leaf(), ctx(branchTree('ws/board', 'origin')))).toBeNull();
  });
  it('an earlier version keys its own view', () => {
    expect(memoryTargetOf(leaf({ at: 'c9' }), ctx(originMain()))).toMatchObject({ view: ':default' });
  });
});

describe('memoryPlaceOf', () => {
  it('local default: default:local-main is not on origin, so none local-default', () => {
    const t = tree({ served: 'refs/heads/main', name: 'main', via: 'default:local-main' });
    expect(memoryPlaceOf(leaf(), ctx(t), noReads, noRow, false)).toEqual(none('local-default'));
    const m = tree({ served: 'refs/heads/master', name: 'master', via: 'default:local-master' });
    expect(memoryPlaceOf(leaf(), ctx(m), noReads, held(), false)).toEqual(none('local-default'));
  });
  it('local default: a held defaultRef that differs from the served ref is default-changed; an equal one keeps', () => {
    expect(memoryPlaceOf(leaf(), ctx(originMain()), noReads, held({ defaultRef: 'refs/heads/master' }), false)).toEqual(none('default-changed'));
    const v = memoryPlaceOf(leaf(), ctx(originMain()), noReads, held({ defaultRef: 'refs/heads/main' }), false);
    expect(v).toEqual({
      kind: 'keep',
      target: { kind: 'project', project: 'project-a', view: ':default', section: 'specs', path: 'a.html' },
      place: { kind: 'default', servedRef: 'refs/heads/main', servedVia: 'default:origin-head' },
    });
    expect(memoryPlaceOf(leaf(), ctx(originMain()), noReads, noRow, false).kind).toBe('keep');
  });
  it('earlier version: read-only only when onRef contains and the view check passes', () => {
    const v = memoryPlaceOf(leaf({ at: 'c9' }), ctx(originMain()), { show: show('contains'), anchorRead: null }, held(), false);
    expect(v.kind).toBe('read-only');
    expect(memoryPlaceOf(leaf({ at: 'c9' }), ctx(originMain()), { show: show('not-contained'), anchorRead: null }, held(), false))
      .toEqual(none('earlier-off-view'));
    expect(memoryPlaceOf(leaf({ at: 'c9' }), ctx(originMain()), { show: show('unmeasured'), anchorRead: null }, held(), false))
      .toEqual(none('unmeasured'));
    expect(memoryPlaceOf(leaf({ at: 'c9' }), ctx(originMain()), { show: null, anchorRead: null }, held(), false)).toEqual(none('unmeasured'));
    // the default view's own check fails: a changed default ref
    expect(memoryPlaceOf(leaf({ at: 'c9' }), ctx(originMain()), { show: show('contains'), anchorRead: null }, held({ defaultRef: 'refs/heads/x' }), false))
      .toEqual(none('earlier-off-view'));
    // a local default fails the view check
    const t = tree({ served: 'refs/heads/main', name: 'main', via: 'default:local-main' });
    expect(memoryPlaceOf(leaf({ at: 'c9' }), ctx(t), { show: show('contains'), anchorRead: null }, noRow, false)).toEqual(none('earlier-off-view'));
  });
  it('earlier version: ?ref=<b>&at=<c> takes the anchor check too', () => {
    const page = leaf({ ref: 'ws/board', at: 'c9' });
    const c = ctx(branchTree());
    const m = held({ anchor: 'a1' });
    expect(memoryPlaceOf(page, c, { show: show('contains'), anchorRead: show('not-contained') }, m, false)).toEqual(none('earlier-off-view'));
    expect(memoryPlaceOf(page, c, { show: show('contains'), anchorRead: show('contains') }, m, false).kind).toBe('read-only');
    expect(memoryPlaceOf(page, c, { show: show('contains'), anchorRead: 'unmeasured' }, m, false)).toEqual(none('unmeasured'));
  });
  it('anchor: not-contained is earlier-branch, contains keeps, and the place carries the committed commit', () => {
    const page = leaf({ ref: 'ws/board' });
    const c = ctx(branchTree(), committed('c7', 'refs/heads/ws/board'));
    const m = held({ anchor: 'a1' });
    expect(memoryPlaceOf(page, c, { show: null, anchorRead: show('not-contained') }, m, false)).toEqual(none('earlier-branch'));
    const v = memoryPlaceOf(page, c, { show: null, anchorRead: show('contains') }, m, false);
    expect(v).toMatchObject({ kind: 'keep', place: { kind: 'branch', servedAt: 'c7' } });
    expect(v.kind === 'keep' && v.target.kind === 'project' && v.target.view).toBe('refs/heads/ws/board');
  });
  it('anchor: anchorReadOf answers the committed pin, and null with no anchor or on the default view', () => {
    const c = ctx(branchTree(), committed('c7', 'refs/heads/ws/board'));
    expect(anchorReadOf(leaf({ ref: 'ws/board' }), c, held({ anchor: 'a1' }))).toEqual({
      kind: 'committed', commit: 'a1', servedRef: 'refs/heads/ws/board', section: 'specs', path: 'a.html',
    });
    expect(anchorReadOf(leaf({ ref: 'ws/board' }), c, held())).toBeNull();
    expect(anchorReadOf(leaf({ ref: 'ws/board' }), c, noRow)).toBeNull();
    expect(anchorReadOf(leaf(), ctx(originMain()), held({ anchor: 'a1' }))).toBeNull();
  });
  it('draft: a draft with no row, or a held row with no anchor, is none draft', () => {
    const c = ctx(branchTree(), draft());
    expect(memoryPlaceOf(leaf({ ref: 'ws/board' }), c, noReads, noRow, false)).toEqual(none('draft'));
    expect(memoryPlaceOf(leaf({ ref: 'ws/board' }), c, noReads, held(), false)).toEqual(none('draft'));
  });
  it('draft: with an anchored row and contains it keeps, with no servedAt; a committed one with no anchor keeps at its commit', () => {
    const c = ctx(branchTree(), draft());
    const v = memoryPlaceOf(leaf({ ref: 'ws/board' }), c, { show: null, anchorRead: show('contains') }, held({ anchor: 'a1' }), false);
    expect(v).toMatchObject({ kind: 'keep', place: { kind: 'branch' } });
    expect(v.kind === 'keep' && 'servedAt' in v.place).toBe(false);
    const k = memoryPlaceOf(leaf({ ref: 'ws/board' }), ctx(branchTree(), committed('c7')), noReads, noRow, false);
    expect(k).toMatchObject({ kind: 'keep', place: { kind: 'branch', servedAt: 'c7' } });
  });
  it('unmeasured: an anchor read that could not be measured, or onRef unmeasured, is none unmeasured', () => {
    const page = leaf({ ref: 'ws/board' });
    const c = ctx(branchTree());
    const m = held({ anchor: 'a1' });
    expect(memoryPlaceOf(page, c, { show: null, anchorRead: 'unmeasured' }, m, false)).toEqual(none('unmeasured'));
    expect(memoryPlaceOf(page, c, { show: null, anchorRead: show('unmeasured') }, m, false)).toEqual(none('unmeasured'));
    expect(memoryPlaceOf(page, c, { show: null, anchorRead: show() }, m, false)).toEqual(none('unmeasured'));
    expect(memoryPlaceOf(page, c, { show: null, anchorRead: null }, m, false)).toEqual(none('unmeasured'));
  });
  it('a failed memory read is not an empty page', () => {
    const whys = ['expired', 'folder-dark', 'folder-unmeasured', 'server-error', 'no-answer'] as const;
    for (const why of whys) {
      const m: MemoryReadOutcome = { kind: 'unchecked', why };
      expect(memoryPlaceOf(leaf(), ctx(originMain()), noReads, m, false)).toEqual(none('unmeasured'));
      expect(memoryPlaceOf(leaf({ ref: 'ws/board' }), ctx(branchTree()), noReads, m, false)).toEqual(none('unmeasured'));
    }
    const v = memoryPlaceOf(leaf(), ctx(originMain()), noReads, noRow, false);
    expect(v.kind).toBe('keep');
    expect(memoryOpeningOf(v, noRow, 'n'.repeat(32))).toMatchObject({ mode: 'keep', seed: { epoch: 0, revision: 0, values: [] } });
    // The read's no-memory-here takes its sentence from the target's kind (F4): a project page never shows the folder sentence.
    expect(memoryPlaceOf(leaf(), ctx(originMain()), noReads, { kind: 'folder-gone' }, false)).toEqual(none('default-changed'));
    expect(memoryPlaceOf(leaf({ ref: 'ws/board' }), ctx(branchTree()), noReads, { kind: 'folder-gone' }, false)).toEqual(none('unmeasured'));
  });
  it('a pruned anchor is the earlier branch with Clear, never the unmeasured row (review 5332, F3)', () => {
    const page = leaf({ ref: 'ws/board' });
    const m = held({ anchor: 'a1' });
    expect(memoryPlaceOf(page, ctx(branchTree()), { show: null, anchorRead: 'pruned' }, m, false)).toEqual(none('earlier-branch'));
  });
  it('outside host: none outside-host whatever the view and the read', () => {
    expect(memoryPlaceOf(leaf(), ctx(originMain()), noReads, noRow, true)).toEqual(none('outside-host'));
    expect(memoryPlaceOf(leaf({ ref: 'ws/board' }), ctx(branchTree()), noReads, held(), true)).toEqual(none('outside-host'));
    expect(memoryPlaceOf(leaf(), ctx(originMain()), noReads, { kind: 'unchecked', why: 'expired' }, true)).toEqual(none('outside-host'));
    expect(memoryPlaceOf(leaf(), ctx(originMain()), noReads, { kind: 'folder-gone' }, true)).toEqual(none('outside-host'));
  });
  it('an unkeyable resolution is none unmeasured', () => {
    expect(memoryPlaceOf(leaf({ ref: 'x' }), ctx(branchTree('ws/board', 'qualified')), noReads, noRow, false)).toEqual(none('unmeasured'));
  });
});

describe('memoryOpeningOf', () => {
  it('seeds keep and read-only from a held read, and none gives none', () => {
    const m = held({ values: [{ key: 'k', value: '"v"', rev: 2 }] });
    const keep = memoryPlaceOf(leaf(), ctx(originMain()), noReads, m, false);
    expect(memoryOpeningOf(keep, m, 'nn')).toMatchObject({ mode: 'keep', seed: { nonce: 'nn', epoch: 2, revision: 3, values: [['k', '"v"', 2]] } });
    const ro = memoryPlaceOf(leaf({ at: 'c9' }), ctx(originMain()), { show: show('contains'), anchorRead: null }, m, false);
    expect(memoryOpeningOf(ro, m, 'nn')).toEqual({ mode: 'read-only', seed: { nonce: 'nn', epoch: 2, revision: 3, values: [['k', '"v"', 2]] } });
    expect(memoryOpeningOf(none('draft') as never, m, 'nn')).toEqual({ mode: 'none' });
  });
});

describe('memoryReadOutcomeOf', () => {
  const good = { ok: true, held: true, values: [{ key: 'k', value: '1', rev: 1 }], revision: 1, epoch: 1, anchor: null, defaultRef: null, room, handle: 'h' };
  it('maps the failures to their words', () => {
    expect(memoryReadOutcomeOf(401, {})).toEqual({ kind: 'unchecked', why: 'expired' });
    expect(memoryReadOutcomeOf(403, { error: 'unauthenticated' })).toEqual({ kind: 'unchecked', why: 'expired' });
    expect(memoryReadOutcomeOf(403, { error: 'auth-off' })).toEqual({ kind: 'unchecked', why: 'folder-dark' });
    expect(memoryReadOutcomeOf(503, { error: 'folder-unmeasured' })).toEqual({ kind: 'unchecked', why: 'folder-unmeasured' });
    expect(memoryReadOutcomeOf(409, { error: 'no-memory-here' })).toEqual({ kind: 'folder-gone' });
    expect(memoryReadOutcomeOf(null, null)).toEqual({ kind: 'unchecked', why: 'no-answer' });
    expect(memoryReadOutcomeOf(500, {})).toEqual({ kind: 'unchecked', why: 'server-error' });
    expect(memoryReadOutcomeOf(403, {})).toEqual({ kind: 'unchecked', why: 'server-error' });
  });
  it('only the refusal word is the gone folder: a 409 with any other body is unchecked (review 5332, F4)', () => {
    expect(memoryReadOutcomeOf(409, { error: 'no-memory-here' })).toEqual({ kind: 'folder-gone' });
    expect(memoryReadOutcomeOf(409, { error: 'conflict' })).toEqual({ kind: 'unchecked', why: 'server-error' });
    expect(memoryReadOutcomeOf(409, {})).toEqual({ kind: 'unchecked', why: 'server-error' });
    expect(memoryReadOutcomeOf(409, null)).toEqual({ kind: 'unchecked', why: 'server-error' });
  });
  it('maps a good body to held or no-row', () => {
    expect(memoryReadOutcomeOf(200, good)).toEqual({ kind: 'held', read: good });
    expect(memoryReadOutcomeOf(200, { ok: true, held: false, room })).toEqual({ kind: 'no-row', read: { ok: true, held: false, room } });
    expect(memoryReadOutcomeOf(200, { ...good, anchor: '', defaultRef: '' })).toMatchObject({ kind: 'held', read: { anchor: null, defaultRef: null } });
  });
  it('a 200 whose body is not the read shape is unchecked', () => {
    const bad = { kind: 'unchecked', why: 'server-error' };
    const { handle: _h, ...noHandle } = good;
    expect(memoryReadOutcomeOf(200, noHandle)).toEqual(bad);
    expect(memoryReadOutcomeOf(200, { ...good, revision: '1' })).toEqual(bad);
    expect(memoryReadOutcomeOf(200, { ...good, values: {} })).toEqual(bad);
    expect(memoryReadOutcomeOf(200, { ...good, values: [{ key: 'k', value: 1, rev: 1 }] })).toEqual(bad);
    expect(memoryReadOutcomeOf(200, { ...good, room: { page: 1 } })).toEqual(bad);
    expect(memoryReadOutcomeOf(200, { ok: true, held: false })).toEqual(bad);
    expect(memoryReadOutcomeOf(200, null)).toEqual(bad);
    expect(memoryReadOutcomeOf(200, { ok: false })).toEqual(bad);
  });
  it('a masked read is a failed read', () => {
    const bad = { kind: 'unchecked', why: 'server-error' };
    for (const notice of [SECRET_MASK, SECRET_MASK_TOO_LARGE]) {
      expect(memoryReadOutcomeOf(200, { ...good, values: [{ key: 'k', value: `"${notice}"`, rev: 1 }] })).toEqual(bad);
      expect(memoryReadOutcomeOf(200, { ...good, values: [{ key: `k${notice}`, value: '1', rev: 1 }] })).toEqual(bad);
    }
  });
});

describe('anchorAnswerOf (review 5332, F3)', () => {
  it('the loader\'s unknown-commit word is the pruned anchor', () => {
    expect(anchorAnswerOf({ s: 'failed', body: { ok: false, failure: 'unknown-commit' } })).toBe('pruned');
  });
  it('an ok answer is its show; any other failure, a client slot or no answer could not be checked', () => {
    const s = show('contains');
    expect(anchorAnswerOf({ s: 'ok', value: { show: s } } as unknown as DocsFileAnswer)).toBe(s);
    expect(anchorAnswerOf({ s: 'failed', body: { ok: false, failure: 'absent' } })).toBe('unmeasured');
    expect(anchorAnswerOf({ s: 'unreachable' })).toBe('unmeasured');
    expect(anchorAnswerOf({ s: 'auth' })).toBe('unmeasured');
    expect(anchorAnswerOf(undefined)).toBe('unmeasured');
  });
});

describe('noMemoryHereWhy (review 5332, F4)', () => {
  it('a folder target: the folder sentence', () => {
    expect(noMemoryHereWhy({ kind: 'folder', label: 'notes-a', section: 'specs', path: 'a.html' })).toBe('folder-gone');
  });
  it('a default-view target: the default branch changed, with Clear', () => {
    expect(noMemoryHereWhy(memoryTargetOf(leaf(), ctx(originMain())))).toBe('default-changed');
  });
  it('a branch-view target, or none: could not be checked, with Reload', () => {
    expect(noMemoryHereWhy(memoryTargetOf(leaf({ ref: 'ws/board' }), ctx(branchTree())))).toBe('unmeasured');
    expect(noMemoryHereWhy(null)).toBe('unmeasured');
  });
});

describe('memoryAnswerStands (review 5332, F1)', () => {
  const page = leaf({ ref: 'ws/board' });
  const c = ctx(branchTree());
  const target = memoryTargetOf(page, c);
  const served = 'refs/heads/ws/board';
  it('an answer read for the target shown, under the ref name now served, stands', () => {
    expect(memoryAnswerStands({ target, served }, page, c)).toBe(true);
  });
  it('another ref, page or project does not', () => {
    const other = memoryTargetOf(leaf(), ctx(originMain()));
    expect(memoryAnswerStands({ target: other, served }, page, c)).toBe(false);
    expect(memoryAnswerStands({ target, served: 'refs/heads/main' }, leaf(), ctx(originMain()))).toBe(false);
    expect(memoryAnswerStands({ target, served }, { ...page, path: 'b.html' }, c)).toBe(false);
    expect(memoryAnswerStands({ target, served }, { ...page, project: 'project-b' }, c)).toBe(false);
  });
  it('a read made while another ref name was served does not, with or without an anchor read (carry 4)', () => {
    expect(memoryAnswerStands({ target, served: 'refs/heads/ws/old' }, page, c)).toBe(false);
    // The default view's target is the same under both names; the answer, and the place it gives, is not.
    const def = leaf();
    const nowServed = ctx(tree({ served: 'refs/remotes/origin/master', name: 'master', via: 'default:origin-head' }));
    const defTarget = memoryTargetOf(def, nowServed);
    expect(defTarget).toEqual(memoryTargetOf(def, ctx(originMain())));
    expect(memoryAnswerStands({ target: defTarget, served: 'refs/heads/main' }, def, nowServed)).toBe(false);
    expect(memoryAnswerStands({ target: defTarget, served: 'refs/remotes/origin/master' }, def, nowServed)).toBe(true);
  });
  it('a re-list that only moves the commit under the same name keeps the answer (carry 4: the name is compared, not the commit)', () => {
    const moved = ctx({ ...branchTree(), ref: { ...branchTree().ref, commit: 'c9' } } as DocsTreeOk, committed('c9', served));
    expect(memoryAnswerStands({ target, served }, page, moved)).toBe(true);
  });
  it('an answer for no target stands only while none can be named', () => {
    const unkeyable = ctx(branchTree('ws/board', 'qualified'));
    expect(memoryAnswerStands({ target: null, served }, page, unkeyable)).toBe(true);
    expect(memoryAnswerStands({ target: null, served }, page, c)).toBe(false);
    expect(sameTarget(target, null)).toBe(false);
  });
});

describe('keptOf', () => {
  it('counts values and their UTF-8 bytes, and carries the handle', () => {
    const m = held({ values: [{ key: 'k', value: '1', rev: 1 }, { key: 'é', value: '"€"', rev: 2 }] });
    expect(keptOf(m)).toEqual({ count: 2, bytes: (1 + 1) + (2 + 5), handle: 'h1' });
    expect(keptOf(noRow)).toEqual({ count: 0, bytes: 0, handle: null });
    expect(keptOf({ kind: 'folder-gone' })).toEqual({ count: 0, bytes: 0, handle: null });
  });
});

describe('the focus check', () => {
  it('knownAfterAnswer: an own batch is not elsewhere, a gap is', () => {
    expect(knownAfterAnswer({ revision: 3, epoch: 2 }, { prev: 3, revision: 5 })).toEqual({ known: { revision: 5, epoch: 2 }, elsewhere: false });
    expect(knownAfterAnswer({ revision: 3, epoch: 2 }, { prev: 4, revision: 6 })).toEqual({ known: { revision: 6, epoch: 2 }, elsewhere: true });
  });
  it('focusVerdictOf: same, moved, unchecked', () => {
    const k = { revision: 3, epoch: 2 };
    expect(focusVerdictOf(k, 200, { ok: true, revision: 3, epoch: 2 })).toBe('same');
    expect(focusVerdictOf(k, 200, { ok: true, revision: 4, epoch: 2 })).toBe('moved');
    expect(focusVerdictOf(k, 200, { ok: true, revision: 3, epoch: 3 })).toBe('moved');
    expect(focusVerdictOf(k, 500, { ok: true, revision: 4, epoch: 2 })).toBe('unchecked');
    expect(focusVerdictOf(k, null, null)).toBe('unchecked');
    expect(focusVerdictOf(k, 200, { ok: true, revision: 'x', epoch: 2 })).toBe('unchecked');
    expect(focusVerdictOf(k, 200, { revision: 3, epoch: 2 })).toBe('unchecked');
  });
});

describe('the Settings card\'s list and rows (plan M2b.5; design §6.5)', () => {
  const projectRow = { handle: 'h1', project: 'project-a', view: ':default', section: 'specs', path: 'x.html', keys: 2, bytes: 10, savedAt: 5 };

  it('a 200 of the list\'s shape is the list, carrying only the fields the card draws', () => {
    const extra = { ...projectRow, key: 'k', value: 'v' };
    const list = pageMemoryListOf(200, { ok: true, rows: [extra], foldersUnchecked: true, more: 1 });
    expect(list).toEqual({ ok: true, rows: [projectRow], foldersUnchecked: true });
    expect(pageMemoryListOf(200, { ok: true, rows: [], folderPages: 3 })).toEqual({ ok: true, rows: [], folderPages: 3 });
  });

  it('a failed read is never an empty list: any other status or shape, or one bad row, is null', () => {
    expect(pageMemoryListOf(503, { ok: true, rows: [] })).toBeNull();
    expect(pageMemoryListOf(null, null)).toBeNull();
    expect(pageMemoryListOf(200, { ok: true })).toBeNull();
    expect(pageMemoryListOf(200, { ok: true, rows: [projectRow, { ...projectRow, keys: -1 }] })).toBeNull();
    expect(pageMemoryListOf(200, { ok: true, rows: [{ ...projectRow, project: undefined }] })).toBeNull();
    expect(pageMemoryListOf(200, { ok: true, rows: [], folderPages: 'x' })).toBeNull();
  });

  it('a row\'s page: the default view, a branch as ?ref=, a folder by its label, an earlier folder and a bad row none', () => {
    expect(cardRowHref(projectRow)).toBe('/docs/project-a/specs/x.html');
    expect(cardRowHref({ ...projectRow, view: 'refs/heads/ws/board' })).toBe('/docs/project-a/specs/x.html?ref=ws/board');
    const folder = { handle: 'h2', label: 'notes', view: ':default', section: 'specs', path: 'x.html', keys: 1, bytes: 1, savedAt: null };
    expect(cardRowHref(folder)).toBe('/docs/~notes/specs/x.html');
    expect(cardRowHref({ ...folder, earlierFolder: true })).toBeNull();
    expect(cardRowHref({ ...projectRow, view: 'refs/tags/v1' })).toBeNull();
    expect(cardRowHref({ ...projectRow, section: 'nowhere' })).toBeNull();
  });

  it('a clear cleared only on a 200 that says ok', () => {
    expect(pageMemoryClearedOf(200, { ok: true })).toBe(true);
    expect(pageMemoryClearedOf(200, { ok: false })).toBe(false);
    expect(pageMemoryClearedOf(403, { ok: true })).toBe(false);
    expect(pageMemoryClearedOf(null, null)).toBe(false);
  });
});
