// The Work map tab (desktop polish wave 234; spec 2026-12-03 §3), which grew out of the Work card (programme work map WM3, D-8806;
// spec 2026-11-16 §5 and §5.1; R129: a stage is a phase; R130: phases lead). Every Work card case moved here when the card's file
// became the tab's: a case of a fact the tab still draws pins it in the tab; the card's epic strip became the tree's epic rows, its
// phase blocks the phase rows, and its segmented bar and folded "Done when" moved to the goals panel (their cases are in the goals
// panel's tests and in `work-tree.test.ts`'s `progressOf`). The tab takes the read as a prop and draws it: it reads no store and no
// route, and decides nothing. Neutral names only (`prog-a`, `Epic A`): the repository is public. Time is faked at Date alone, so no
// query or event here waits on a timer; the fold memory is cleared before each case.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { WORK_APART_GROUPS, WORK_COUNTED_GROUPS, WORK_GROUPS, WORK_STATUSES, type WorkEpicView, type WorkGroup, type WorkItemView, type WorkMapView, type WorkPhaseView, type WorkStatus } from '../../shared/plan';
import type { CheckpointView, EpicView, PlanView, TicketView } from '../../shared/plan';
import { WorkMapTab } from '../src/ledgers/WorkMapTab';
import { GHOST_ANCHOR } from '../src/lib/ghostAnchor';
import type { RunFact } from '../src/ledgers/workTree';
import type { WorkCardAnswer } from '../src/ledgers/workMapWords';
import type { WorkMapRead } from '../src/ledgers/workRead';
import { rememberFold } from '../src/ledgers/workTreeFolds';
import {
  NOTES, carriedWords, carriedTargetsOf, foldLabel, headline, initiativeNote, outstandingLine, phaseLine, sourceLine, statusWord,
  readFailedNote, unreadableNote, untitledWords, wholeEpicLine,
} from '../src/ledgers/workMapWords';
import { atBlock, declaredValues, effectiveValue, stripComments } from './cssRule';

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const DAY_ONE = Date.UTC(2026, 10, 2, 12);   // 2026-11-02

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const zero = (over: Partial<Record<WorkGroup, number>> = {}): Record<WorkGroup, number> =>
  Object.fromEntries(WORK_GROUPS.map((g) => [g, over[g] ?? 0])) as Record<WorkGroup, number>;

const GROUP_OF: Record<WorkStatus, WorkGroup> = {
  dropped: 'dropped', closed: 'closed', done: 'done', 'done-unverified': 'held', 'left-open': 'left-open', 'waiting-on-you': 'waiting-on-you',
  stuck: 'held', blocked: 'held', working: 'in-progress', 'state-unknown': 'in-progress', 'in-review': 'in-progress', merging: 'in-progress',
  queued: 'in-progress', 'not-started': 'not-started', failed: 'failed',
};
const EPIC_A = { key: 'epic-a', title: 'Epic A' };
const EPIC_B = { key: 'epic-b', title: 'Epic B' };

const item = (key: string, status: WorkStatus, over: Partial<WorkItemView> = {}): WorkItemView => ({
  key, title: `Ticket ${key}`, status, group: GROUP_OF[status], reason: null, epic: EPIC_A, phases: [], runId: null, wave: null, doneAt: null,
  itemIds: [], lastFailedRunId: null, ...over,
});
const phase = (key: string, number: number, over: Partial<WorkPhaseView> = {}): WorkPhaseView => ({
  key, number, title: `Phase title ${number}`, summary: '', finish: null, counts: zero(), carried: 0, carriedOut: [], wholeEpics: [], items: [], ...over,
});
const epic = (e: { key: string; title: string }, over: Partial<WorkEpicView> = {}): WorkEpicView => ({
  ...e, done: 0, total: 0, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [], ...over,
});
const view = (over: Partial<WorkMapView> = {}): WorkMapView => ({
  source: 'plan', end: null, verdicts: 'read', counts: zero(), items: [], phases: [], notInPhase: [], epics: [], initiatives: [],
  doneWhen: [], beforePlan: null, runs: null, ...over,
});

const runHref = (id: number): string => `/runs/${id}`;
const itemHref = (id: number): string | null => (id === 404 ? null : `/waiting/${id}`);
const epicHref = (key: string): string => `/programmes/prog-a/epics/${key}`;
const NO_RUNS: ReadonlyMap<number, RunFact> = new Map();
function draw(work: WorkCardAnswer, readAt = NOW - MIN, withEpicHref = false, plan: PlanView | null = null, runs = NO_RUNS) {
  return render(
    <WorkMapTab slug="prog-a" read={{ state: 'card', answer: work, readAt, plan }} runs={runs} runHref={runHref} itemHref={itemHref}
      epicHref={withEpicHref ? epicHref : () => null} goals={() => null} />,
  );
}

/** Opens every folded row (phases, epics, checkpoints, done folds), outermost first, until none is folded. */
function openAll(container: HTMLElement): void {
  for (let pass = 0; pass < 10; pass++) {
    const shut = [...container.querySelectorAll<HTMLElement>('button[aria-expanded="false"]')];
    if (shut.length === 0) return;
    for (const b of shut) fireEvent.click(b);
  }
}

/** A phased plan: phase 1 finished, phase 2 holds an outstanding ticket and one carried to phase 3, phase 3 takes epic B whole. */
function phased(): WorkMapView {
  const t1 = item('t-1', 'done', { phases: [{ key: 'p1', number: 1, carriedTo: null, carriedFrom: [] }], doneAt: DAY_ONE });
  const t2 = item('t-2', 'working', { runId: 12, lastMoveAt: NOW - 3 * MIN, phases: [{ key: 'p2', number: 2, carriedTo: null, carriedFrom: [] }] });
  const t3 = item('t-3', 'not-started', {
    epic: EPIC_B,
    phases: [{ key: 'p2', number: 2, carriedTo: { key: 'p3', number: 3 }, carriedFrom: [] }, { key: 'p3', number: 3, carriedTo: null, carriedFrom: [{ key: 'p2', number: 2 }] }],
  });
  const t4 = item('t-4', 'waiting-on-you', { epic: EPIC_B, itemIds: [7], phases: [{ key: 'p3', number: 3, carriedTo: null, carriedFrom: [] }] });
  return view({
    counts: zero({ done: 1, 'in-progress': 1, 'waiting-on-you': 1, 'not-started': 1 }),
    items: [t1, t2, t3, t4],
    phases: [
      phase('p1', 1, { finish: { at: DAY_ONE }, counts: zero({ done: 1 }), items: ['t-1'] }),
      phase('p2', 2, { counts: zero({ 'in-progress': 1 }), carried: 1, carriedOut: ['t-3'], items: ['t-2', 't-3'] }),
      phase('p3', 3, { counts: zero({ 'waiting-on-you': 1, 'not-started': 1 }), wholeEpics: ['epic-b'], items: ['t-3', 't-4'] }),
    ],
    epics: [
      epic(EPIC_A, { done: 1, total: 2, checkpointsMet: 1, checkpointsTotal: 2, url: 'https://linear.example/epic-a', items: ['t-1', 't-2'],
        checkpoints: [
          { key: 'c-1', title: 'Guide accepted', kind: 'acceptance', state: 'met', metAt: DAY_ONE, evidence: { pr: 88 }, url: null },
          { key: 'c-2', title: 'Operator switches it on', kind: 'operator-act', state: 'open', metAt: null, evidence: null, url: null },
        ] }),
      epic(EPIC_B, { done: 0, total: 2, items: ['t-3', 't-4'] }),
    ],
    doneWhen: [{ text: 'The card shows the plan', proved: true }, { text: 'Plans are declared', proved: false }, { text: 'Live check', proved: false }],
  });
}

describe('the headline and the outstanding line', () => {
  it('the headline reads N of M done', () => {
    draw(view({ counts: zero({ done: 11, 'in-progress': 3, 'waiting-on-you': 1, held: 2, 'not-started': 6 }) }));
    expect(screen.getByText('11 of 23 done')).toBeTruthy();
  });

  it('the outstanding line names waiting on you and held apart', () => {
    draw(view({ counts: zero({ done: 11, 'in-progress': 3, 'waiting-on-you': 1, held: 2, 'not-started': 6 }) }));
    expect(screen.getByText('3 in progress · 1 waiting on you · 2 held · 6 not started')).toBeTruthy();
  });

  it('the headline carries closed and left-open counts apart, in no N of M', () => {
    draw(view({ counts: zero({ done: 2, 'not-started': 1, closed: 2 }) }));
    expect(screen.getByText('2 of 3 done · 2 closed')).toBeTruthy();
  });
});

describe('the plan states of spec 5.1', () => {
  it('the no-plan card has no M and says what remains is not known', () => {
    const runs = [item('run-1', 'done', { title: null, wave: 1, epic: null }), item('run-2', 'working', { title: 'Wave two work', wave: 2, epic: null, runId: 2 })];
    const { container } = draw(view({ source: 'runs', counts: zero({ done: 38, 'in-progress': 1, failed: 2 }), runs: { items: runs, waves: { from: 1, to: 39 } } }));
    expect(screen.getByText('38 work runs done · 2 failed')).toBeTruthy();
    expect(container.textContent).not.toMatch(/\d+ of \d+ done/);
    expect(screen.getByText('No plan declared, so what remains is not known. Below is the work run so far.')).toBeTruthy();
    expect(screen.getByText('Wave two work')).toBeTruthy();
  });

  it('a no-plan run with no title reads Wave N', () => {
    draw(view({ source: 'runs', counts: zero({ 'in-progress': 1 }), runs: { items: [item('run-9', 'working', { title: null, wave: 9, epic: null, runId: 9 })], waves: { from: 9, to: 9 } } }));
    expect(screen.getByText('Wave 9')).toBeTruthy();
  });

  it('a declared empty plan says so and draws no runs', () => {
    const stray = item('run-1', 'done', { title: 'A stray run', epic: null });
    const { container } = draw(view({ source: 'declared-empty', epics: [epic(EPIC_A)], runs: { items: [stray], waves: { from: 1, to: 1 } } }));
    expect(screen.getByText('The plan is declared but lists no work yet.')).toBeTruthy();
    expect(container.querySelector('.wk-headline')).toBeNull();
    expect(screen.queryByText('A stray run')).toBeNull();
    expect(screen.queryByText(/No plan declared/)).toBeNull();
    expect(container.querySelector('.wk-runs')).toBeNull();
    expect(screen.getByRole('button', { name: /Epic A/ })).toBeTruthy();
  });

  it('an ended plan says how it ended and shows no outstanding work', () => {
    const done = item('t-1', 'done');
    const left = item('t-2', 'left-open');
    const stale = item('t-3', 'left-open', { reason: 'no evidence stored' });
    const { container } = draw(view({
      source: 'ended', end: { outcome: 'abandoned', why: 'scope changed', at: DAY_ONE }, counts: zero({ done: 1, 'left-open': 2 }),
      items: [done, left, stale], epics: [epic(EPIC_A, { done: 1, total: 1, items: ['t-1', 't-2', 't-3'] })],
    }));
    expect(container.querySelector('.wk-headline')?.textContent).toBe('Plan abandoned on 2026-11-02: scope changed · 1 done · 2 left open');
    expect(container.querySelector('.wk-outstanding')).toBeNull();
    openAll(container);   // the epic's counted work is all done, so its row starts folded
    expect(screen.getAllByText('left open').length).toBeGreaterThan(0);
  });

  it('an ended plan draws no outstanding line even when the view still counts outstanding work (review 2873 F5)', () => {
    const { container } = draw(view({
      source: 'ended', end: { outcome: 'done', why: null, at: DAY_ONE }, counts: zero({ done: 1, 'in-progress': 2, 'not-started': 1 }),
      items: [item('t-1', 'done')], epics: [epic(EPIC_A, { done: 1, total: 4, items: ['t-1'] })],
    }));
    expect(container.querySelector('.wk-outstanding')).toBeNull();
  });

  it('an ended plan\'s Tickets figure counts its left-open work, so it is never all done (D-8806 bar-shows-left-open; the bar is the goals panel\'s now)', () => {
    let seen: unknown = 'not called';
    render(
      <WorkMapTab slug="prog-a" runs={NO_RUNS} runHref={runHref} itemHref={itemHref} epicHref={() => null}
        read={{ state: 'card', readAt: NOW - MIN, plan: null, answer: view({
          source: 'ended', end: { outcome: 'abandoned', why: null, at: DAY_ONE }, counts: zero({ done: 1, 'left-open': 3 }),
          items: [item('t-1', 'done'), item('t-2', 'left-open')], epics: [epic(EPIC_A, { done: 1, total: 1, items: ['t-1', 't-2'] })],
        }) }}
        goals={(f) => { seen = f?.progress?.tickets; return null; }} />,
    );
    expect(seen).toEqual({ done: 1, total: 4 });
  });

  it('the goals slot is handed null while no view is held, and without a panel the documents slot below it is hidden and takes no height', () => {
    let seen: unknown = 'not called';
    const { container } = render(
      <WorkMapTab slug="prog-a" runs={NO_RUNS} runHref={runHref} itemHref={itemHref} epicHref={() => null} read={{ state: 'absent' }}
        goals={(f) => { seen = f; return <p data-testid="goals">goals</p>; }} />,
    );
    expect(seen).toBeNull();
    const slot = container.querySelector('[data-slot="programme-documents"]') as HTMLElement;
    expect(screen.getByTestId('goals').compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Hidden and empty: the `hidden` attribute, no child, and the engine's `display: none`, so no box and no height.
    expect(slot.hidden, 'the documents slot without a panel is hidden').toBe(true);
    expect(slot.childElementCount, 'the documents slot without a panel holds nothing').toBe(0);
    expect(slot.textContent).toBe('');
    expect(getComputedStyle(slot).display, 'the hidden documents slot draws no box').toBe('none');
    // And no stylesheet sets the slot's display, which in a real engine would beat the `hidden` attribute and give it a height.
    const sheets = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.css')).map((f) => path.join(dir, f));
    const naming = [...sheets(path.join(__dirname, '../src')), ...sheets(path.join(__dirname, '../../ui/src'))]
      .flatMap((f) => [...stripComments(readFileSync(f, 'utf8')).matchAll(/([^{}]*)\{([^{}]*)\}/g)]
        .filter(([, sel, body]) => /pw-docs-slot|programme-documents/.test(sel!) && /(^|;|\s)display\s*:/.test(body!))
        .map(([, sel]) => `${path.basename(f)}: ${sel!.trim()}`));
    expect(naming, 'a stylesheet sets the documents slot\'s display').toEqual([]);
    expect(screen.getByText('The work map needs a newer server.')).toBeTruthy();
  });

  it('with a panel the documents slot is shown and holds it, under the goals', () => {
    const { container } = render(
      <WorkMapTab slug="prog-a" runs={NO_RUNS} runHref={runHref} itemHref={itemHref} epicHref={() => null} read={{ state: 'absent' }}
        goals={() => <p data-testid="goals">goals</p>} documents={<p data-testid="documents">documents</p>} />,
    );
    const slot = container.querySelector('[data-slot="programme-documents"]') as HTMLElement;
    expect(slot.hidden).toBe(false);
    expect(within(slot).getByTestId('documents')).toBeTruthy();
    expect(screen.getByTestId('goals').compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the goals slot is told where the definition of done comes from: still reading, an older server, a failed read, a plan with no list, or the plan\'s list (review 4952 F2)', () => {
    const seen: unknown[] = [];
    const tab = (read: WorkMapRead): void => {
      render(<WorkMapTab slug="prog-a" runs={NO_RUNS} runHref={runHref} itemHref={itemHref} epicHref={() => null} read={read}
        goals={(_f, source) => { seen.push(source); return null; }} />);
      cleanup();
    };
    tab({ state: 'reading' });
    tab({ state: 'absent' });
    tab({ state: 'card', answer: { readFailed: 'plan-store-down' }, readAt: NOW, plan: null });
    tab({ state: 'card', answer: { unreadable: 'read-failed' }, readAt: NOW, plan: null });
    tab({ state: 'card', answer: view({ doneWhen: [] }), readAt: NOW, plan: null });
    tab({ state: 'card', answer: phased(), readAt: NOW, plan: null });
    // A failed re-read over a held view still draws that view's list.
    tab({ state: 'card', answer: { readFailed: 'plan-store-down', last: phased() }, readAt: NOW, plan: null });
    expect(seen).toEqual(['reading', 'absent', 'failed', 'failed', 'none', 'drawn', 'drawn']);
  });

  it('an ended plan words the left-open status WM2 sends for a ticket marked done whose evidence does not verify, and draws no outstanding line', () => {
    const stale = item('t-3', 'left-open', { reason: 'no evidence stored' });
    const { container } = draw(view({
      source: 'ended', end: { outcome: 'done', why: null, at: DAY_ONE }, counts: zero({ 'left-open': 1 }), items: [stale],
      epics: [epic(EPIC_A, { total: 0, items: ['t-3'] })],
    }));
    expect(screen.getByText(/^Plan closed as done on 2026-11-02/)).toBeTruthy();
    expect(screen.getByText('left open')).toBeTruthy();
    expect(screen.queryByText('marked done, but')).toBeNull();
    expect(container.querySelector('.wk-outstanding')).toBeNull();
  });

  it('an unreadable answer says so, with the reason in words for each of the two failures', () => {
    draw({ unreadable: 'read-failed' });
    expect(screen.getByRole('alert').textContent).toBe('The work could not be read: a read failed');
    cleanup();
    draw({ unreadable: 'run-unreadable' });
    expect(screen.getByRole('alert').textContent).toBe('The work could not be read: the runs could not be read');
    expect(unreadableNote('run-unreadable')).toBe('The work could not be read: the runs could not be read');
  });

  it('an unreadable answer draws its note over the view the page passes in', () => {
    draw({ unreadable: 'run-unreadable', last: phased() });
    expect(screen.getByRole('alert').textContent).toMatch(/^The work could not be read: /);
    expect(screen.getByText('1 of 4 done')).toBeTruthy();
  });

  it('verdicts not read are named on the source line', () => {
    draw(view({ verdicts: 'not-read', counts: zero({ 'not-started': 1 }) }));
    expect(screen.getByText(/stuck and blocked not read yet/)).toBeTruthy();
  });

  it('a plan with no phases says it is grouped by epic', () => {
    const t = item('t-1', 'not-started');
    draw(view({ counts: zero({ 'not-started': 1 }), items: [t], epics: [epic(EPIC_A, { total: 1, items: ['t-1'], checkpointsTotal: 2, checkpointsMet: 1 })] }));
    expect(screen.getByText('No phases declared: grouped by epic')).toBeTruthy();
    // The epic is a top-level row of the tree (its fold head), open since its work is outstanding, its ticket under it.
    const head = screen.getByRole('button', { name: /Epic A/ });
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(head.closest('[data-epic="epic-a"]')?.querySelector('[data-ticket="t-1"]')).not.toBeNull();
    expect(screen.getByText('Ticket t-1')).toBeTruthy();
  });

  it('a plan whose tickets are all dropped draws no no-phases note (review 2873 F12)', () => {
    draw(view({ source: 'ended', end: { outcome: 'abandoned', why: null, at: DAY_ONE }, counts: zero({ dropped: 2 }), items: [item('t-1', 'dropped'), item('t-2', 'dropped')] }));
    expect(screen.queryByText(NOTES.noPhases)).toBeNull();
  });

  it('work runs from before the plan are one folded line, in no N of M', () => {
    const { container } = draw(view({ counts: zero({ 'not-started': 1 }), beforePlan: { runs: 61 }, items: [item('t-1', 'not-started')], epics: [epic(EPIC_A, { total: 1, items: ['t-1'] })] }));
    expect(screen.getByText('Before the plan · 61 work runs')).toBeTruthy();
    expect(container.textContent).toContain('0 of 1 done');
  });
});

describe('the phases', () => {
  it('a finished phase is one line with its date', () => {
    const { container } = draw(phased());
    const first = container.querySelector('[data-phase="p1"]') as HTMLElement;
    const fold = first.querySelector('button[aria-expanded]') as HTMLElement;
    expect(fold.textContent).toMatch(/Phase 1.*Phase title 1.*finished 2026-11-02/);
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(first.querySelector('[data-ticket]')).toBeNull();   // a folded row renders nothing below its head
  });

  it('every phase keeps a heading around its fold, so a heading list reaches it (review 2873 F13)', () => {
    const { container } = draw(phased());
    const h = container.querySelector('[data-phase="p1"] h3');
    expect(h?.textContent).toMatch(/Phase 1.*Phase title 1/);
    expect(h?.querySelector('button[aria-expanded]')).not.toBeNull();
    expect(container.querySelectorAll('h3').length).toBeGreaterThanOrEqual(3);
  });

  it('an abandoned plan\'s phase holding only a left-open ticket says so, never "no work of its own yet" (review 2873 F1)', () => {
    const t = item('t-1', 'left-open', { phases: [{ key: 'p1', number: 1, carriedTo: null, carriedFrom: [] }] });
    const { container } = draw(view({
      source: 'ended', end: { outcome: 'abandoned', why: null, at: DAY_ONE }, counts: zero({ 'left-open': 1 }), items: [t],
      phases: [phase('p1', 1, { counts: zero({ 'left-open': 1 }), items: ['t-1'] })], epics: [epic(EPIC_A, { items: ['t-1'] })],
    }));
    const line = container.querySelector('[data-phase="p1"] .wk-phase-line')?.textContent;
    expect(line).toBe('1 left open');
    expect(container.querySelector('[data-phase="p1"]')?.tagName).toBe('SECTION');
  });

  it('an abandoned plan\'s phase holding only a closed ticket says closed, never "no work of its own yet" (review 2873 F1)', () => {
    const t = item('t-1', 'closed', { reason: 'not needed', phases: [{ key: 'p1', number: 1, carriedTo: null, carriedFrom: [] }] });
    const { container } = draw(view({
      source: 'ended', end: { outcome: 'abandoned', why: null, at: DAY_ONE }, counts: zero({ closed: 1 }), items: [t],
      phases: [phase('p1', 1, { counts: zero({ closed: 1 }), items: ['t-1'] })], epics: [epic(EPIC_A, { items: ['t-1'] })],
    }));
    expect(container.querySelector('[data-phase="p1"] .wk-phase-line')?.textContent).toBe('1 closed');
  });

  it('a closed ticket with a recorded carry reads closed in its phase and is never drawn carried (review 2873 F2, Table 6a)', () => {
    const v = phased();
    const closed = item('t-5', 'closed', {
      reason: 'dropped from scope', phases: [{ key: 'p2', number: 2, carriedTo: { key: 'p4', number: 4 }, carriedFrom: [] }],
    });
    v.items.push(closed);
    v.counts = zero({ done: 1, 'in-progress': 1, 'waiting-on-you': 1, 'not-started': 1, closed: 1 });
    // WM2 serves p2's carry count as 1 and its carried-out keys as t-3 alone: the closed ticket is in neither.
    v.phases[1] = { ...v.phases[1]!, items: ['t-2', 't-3', 't-5'], counts: zero({ 'in-progress': 1, closed: 1 }), carried: 1, carriedOut: ['t-3'] };
    const { container } = draw(v);
    const row = container.querySelector('[data-phase="p2"] [data-ticket="t-5"]') as HTMLElement;
    expect(row.getAttribute('data-status')).toBe('closed');
    expect(within(row).getByText('closed')).toBeTruthy();
    expect(within(row).queryByText('carried')).toBeNull();
    expect(row.textContent).not.toContain('carried to');
    expect(container.querySelector('[data-phase="p2"] .wk-phase-line')?.textContent).toBe('0 of 1 done · 1 closed · 1 carried to phase 3');
  });

  it('a finish with no date says date unknown', () => {
    const v = phased();
    v.phases[0] = { ...v.phases[0]!, finish: { at: 'unknown' } };
    const { container } = draw(v);
    expect(container.querySelector('[data-phase="p1"] button[aria-expanded]')?.textContent).toMatch(/finished, date unknown/);
  });

  it('phases lead: the phases come in order before the not-in-phase group (the definition of done is the goals panel\'s now)', () => {
    const v = phased();
    v.notInPhase = ['t-5'];
    v.items.push(item('t-5', 'not-started', { epic: EPIC_B }));
    v.counts = zero({ done: 1, 'in-progress': 1, 'waiting-on-you': 1, 'not-started': 2 });
    const { container } = draw(v);
    const order = [...container.querySelectorAll('[data-phase], .wk-nophase')].map((el) => el.getAttribute('data-phase') ?? 'wk-nophase');
    expect(order).toEqual(['p1', 'p2', 'p3', 'wk-nophase']);
    expect(container.querySelector('.wk-donewhen')).toBeNull();
    expect(screen.getByText('Not in a phase')).toBeTruthy();
  });

  it('a phase that takes on a whole epic says so', () => {
    draw(phased());
    expect(screen.getByText(/takes on all of Epic B/)).toBeTruthy();
  });

  it('done tickets fold into one counted line', () => {
    const v = phased();
    const more = ['t-6', 't-7', 't-8'].map((k) => item(k, 'done', { phases: [{ key: 'p2', number: 2, carriedTo: null, carriedFrom: [] }], doneAt: DAY_ONE }));
    v.items.push(...more);
    v.phases[1] = { ...v.phases[1]!, items: [...v.phases[1]!.items, 't-6', 't-7', 't-8'], counts: zero({ 'in-progress': 1, done: 3 }) };
    const { container } = draw(v);
    const fold = container.querySelector('[data-phase="p2"] .wk-done') as HTMLElement;
    const head = fold.querySelector('button[aria-expanded]') as HTMLElement;
    expect(head.textContent).toBe('▸3 done');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(fold.querySelector('[data-ticket]')).toBeNull();   // nothing is rendered until it opens
    fireEvent.click(head);
    expect([...fold.querySelectorAll('[data-ticket]')].map((el) => el.getAttribute('data-ticket'))).toEqual(['t-6', 't-7', 't-8']);
  });

  it('each ticket sits under its epic\'s row (the card\'s epic tag became the tree\'s level)', () => {
    const { container } = draw(phased());
    expect(container.querySelector('[data-phase="p2"] [data-epic="epic-a"] [data-ticket="t-2"]')).not.toBeNull();
    expect(container.querySelector('[data-phase="p3"] [data-epic="epic-b"] [data-ticket="t-4"]')).not.toBeNull();
    expect(container.querySelector('[data-phase="p3"] [data-epic="epic-b"] .pw-title')?.textContent).toBe('Epic B');
  });

  it('a carried ticket reads carried to its later phase and from its earlier one', () => {
    const { container } = draw(phased());
    const out = container.querySelector('[data-phase="p2"] [data-ticket="t-3"]') as HTMLElement;
    expect(within(out).getByText('carried')).toBeTruthy();
    expect(within(out).getByText('carried to phase 3')).toBeTruthy();
    const into = container.querySelector('[data-phase="p3"] [data-ticket="t-3"]') as HTMLElement;
    expect(within(into).getByText('from phase 2')).toBeTruthy();
    expect(within(into).getByText('not started')).toBeTruthy();
    expect(screen.getByText('0 of 1 done · 1 carried to phase 3')).toBeTruthy();
  });

  it('a carried-out row keeps its status now beside the carry (spec Table 6a, review 2873 F11)', () => {
    const { container } = draw(phased());
    const facts = [...(container.querySelector('[data-phase="p2"] [data-ticket="t-3"] .wk-facts') as HTMLElement).querySelectorAll('.wk-fact')].map((el) => el.textContent);
    expect(facts).toEqual(['carried to phase 3', 'now not started']);
  });

  it('a carried-out marked-done ticket reads the carry, its status now, then the reason that finishes it', () => {
    const v = phased();
    v.items[2] = { ...v.items[2]!, status: 'done-unverified', group: 'held', reason: 'no evidence stored' };
    const { container } = draw(v);
    const facts = [...(container.querySelector('[data-phase="p2"] [data-ticket="t-3"] .wk-facts') as HTMLElement).querySelectorAll('.wk-fact')].map((el) => el.textContent);
    expect(facts).toEqual(['carried to phase 3', 'now marked done, but', 'no evidence stored']);
  });

  it('a marked-done ticket carried in reads its reason first, then where it came from (review 2873 F7)', () => {
    const v = phased();
    v.items[2] = { ...v.items[2]!, status: 'done-unverified', group: 'held', reason: 'no evidence stored' };
    const { container } = draw(v);
    const row = container.querySelector('[data-phase="p3"] [data-ticket="t-3"]') as HTMLElement;
    expect(within(row).getByText('marked done, but')).toBeTruthy();
    expect([...row.querySelectorAll('.wk-fact')].map((el) => el.textContent)).toEqual(['no evidence stored', 'from phase 2']);
  });

  it('a carry from a phase dropped since reads from phase <key>, dropped', () => {
    const v = phased();
    v.items[2] = { ...v.items[2]!, phases: [{ key: 'p3', number: 3, carriedTo: null, carriedFrom: [{ key: 'p-old', number: null }] }] };
    v.phases[1] = { ...v.phases[1]!, items: ['t-2'], carried: 0, carriedOut: [] };
    draw(v);
    expect(screen.getByText('from phase p-old, dropped')).toBeTruthy();
  });

  it('outstanding tickets come first in plan order, carried ones next', () => {
    const { container } = draw(phased());
    const keys = [...container.querySelectorAll('[data-phase="p2"] [data-ticket]')].map((el) => el.getAttribute('data-ticket'));
    expect(keys).toEqual(['t-2', 't-3']);
  });
});

describe('the epic rows (the card\'s epic strip became the tree\'s epic level)', () => {
  it('a text filter keeps its epic\'s rows, hides a phase with nothing of it, and Clear brings everything back', () => {
    const { container } = draw(phased(), NOW - MIN, true);
    expect(container.querySelector('[data-ticket="t-4"]')).not.toBeNull();
    // The status region is in the page, empty, before anything fails to match, so its words are announced when they come
    // (review 4952 C7).
    expect(screen.getByRole('status').textContent).toBe('');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter by key or title' }), { target: { value: 'Epic A' } });
    expect(container.querySelector('[data-ticket="t-4"]')).toBeNull();
    expect(container.querySelector('[data-ticket="t-2"]')).not.toBeNull();
    expect(container.querySelector('[data-phase="p3"]')).toBeNull();   // a phase with nothing of the epic is hidden
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter by key or title' }), { target: { value: 'nothing like it' } });
    expect(screen.getByRole('status').textContent).toMatch(/^Nothing matches this filter/);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(container.querySelector('[data-ticket="t-4"]')).not.toBeNull();
    // Clear takes the button away, so focus goes to the text box, where the next filter is typed (review 4952 C7).
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Filter by key or title' }));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('an epic row draws its checkpoints under it: title, kind, state, when met with the exact time on hover, and the evidence', () => {
    const { container } = draw(phased(), NOW - MIN, true);
    openAll(container);
    const a = container.querySelector('[data-phase="p1"] [data-epic="epic-a"]') as HTMLElement;
    const met = a.querySelector('[data-checkpoint="c-1"]') as HTMLElement;
    expect(within(met).getByText('Guide accepted')).toBeTruthy();
    expect(within(met).getByText(/acceptance/)).toBeTruthy();
    expect(within(met).getByText('met')).toBeTruthy();
    const when = met.querySelector('.pw-right') as HTMLElement;
    expect(when.textContent).toMatch(/^met \S+ ago$/);
    expect(when.getAttribute('title')).toBe('2026-11-02 12:00 UTC');
    expect(within(met).getByText(/PR #88/)).toBeTruthy();
    expect(container.querySelector('[data-checkpoint="c-2"]')?.textContent).toContain('Operator switches it on');
    expect(within(a).getByRole('link', { name: 'Open the epic' }).getAttribute('href')).toBe('/programmes/prog-a/epics/epic-a');
  });

  it('an epic row reads its key, its title and, on the right, its small bar and done over total', () => {
    const { container } = draw(phased());
    const row = container.querySelector('[data-phase="p2"] [data-epic="epic-a"]') as HTMLElement;
    expect(row.querySelector('.pw-key')?.textContent).toBe('epic-a');
    expect(row.querySelector('.pw-title')?.textContent).toBe('Epic A');
    expect(row.querySelector('.pw-figures')?.textContent).toBe('1/2 done');
    expect((row.querySelector('.pw-minifill') as HTMLElement).style.inlineSize).toBe('50%');
  });

  it('an epic row in a phase its work was carried into reads where from; in the phase it left, nothing (spec §3.2, review 4952 C4)', () => {
    const { container } = draw(phased());
    expect(container.querySelector('[data-phase="p3"] [data-epic="epic-b"] .pw-sub')?.textContent).toContain('carried from phase 2');
    expect(container.querySelector('[data-phase="p2"] [data-epic="epic-b"] .pw-sub')?.textContent ?? '').not.toContain('carried from');
  });

  it('without an epic page the epic row draws no epic link', () => {
    const { container } = draw(phased());
    openAll(container);
    expect(screen.queryByRole('link', { name: 'Open the epic' })).toBeNull();
  });

  it('while a filter is on every fold row is disabled: a tap neither folds it nor writes the fold memory, and clearing the filter leaves every row as the operator left it (review 4952 F4)', () => {
    // A ticket of epic A outside every phase too, so the "Not in a phase" head is among the heads a filter disables.
    const v = phased();
    v.items.push(item('t-5', 'not-started', { phases: [] }));
    v.notInPhase = ['t-5'];
    v.epics[0] = { ...v.epics[0]!, items: [...v.epics[0]!.items, 't-5'] };
    const { container } = draw(v);
    const search = () => screen.getByRole('searchbox', { name: 'Filter by key or title' });
    const epicHead = () => container.querySelector('[data-phase="p2"] [data-epic="epic-a"] button[aria-expanded]') as HTMLElement;
    const phaseHead = () => container.querySelector('[data-phase="p2"] button[aria-expanded]') as HTMLElement;
    fireEvent.click(epicHead());   // the operator folds epic A; phase 2 stays open as the tree opened it
    expect(epicHead().getAttribute('aria-expanded')).toBe('false');
    expect(phaseHead().getAttribute('aria-expanded')).toBe('true');
    const stored = JSON.stringify(Object.entries(localStorage));
    fireEvent.change(search(), { target: { value: 'Epic A' } });
    const heads = [...container.querySelectorAll<HTMLElement>('button[aria-expanded]')];
    expect(heads.length).toBeGreaterThan(1);
    expect(heads.map((h) => h.getAttribute('data-fold')), 'the Not in a phase head is among them').toContain('group:not-in-phase');
    for (const h of heads) {
      expect(h.getAttribute('aria-disabled'), h.textContent ?? '').toBe('true');
      expect(h.getAttribute('aria-expanded'), h.textContent ?? '').toBe('true');
    }
    // A tap on every head, each one: nothing folds and nothing is written.
    for (const h of heads) fireEvent.click(h);
    for (const h of container.querySelectorAll<HTMLElement>('button[aria-expanded]')) expect(h.getAttribute('aria-expanded'), h.textContent ?? '').toBe('true');
    expect(epicHead().getAttribute('aria-expanded')).toBe('true');
    expect(phaseHead().getAttribute('aria-expanded')).toBe('true');
    expect(JSON.stringify(Object.entries(localStorage))).toBe(stored);
    fireEvent.change(search(), { target: { value: '' } });
    expect(epicHead().getAttribute('aria-expanded')).toBe('false');
    expect(phaseHead().getAttribute('aria-expanded')).toBe('true');
    expect(epicHead().hasAttribute('aria-disabled')).toBe(false);
    expect(phaseHead().hasAttribute('aria-disabled')).toBe(false);
  });

  it('a fold head names its region in aria-controls only while that region is drawn (review 4952 C7)', () => {
    const { container } = draw(phased());
    const heads = [...container.querySelectorAll<HTMLElement>('button[aria-expanded]')];
    expect(heads.some((h) => h.getAttribute('aria-expanded') === 'false'), 'the tree opens with a folded row').toBe(true);
    for (const h of heads) {
      const controls = h.getAttribute('aria-controls');
      if (h.getAttribute('aria-expanded') === 'true') {
        expect(controls, h.textContent ?? '').not.toBeNull();
        expect(container.querySelector(`[id="${controls}"]`), `${h.textContent}: names a drawn region`).not.toBeNull();
      } else {
        expect(controls, `${h.textContent}: folded, so it names nothing`).toBeNull();
      }
    }
  });

  it('a filter opens every level above a match, whatever the operator folded: phase, epic, checkpoint and Not in a phase (review 4952 F6)', () => {
    const v = phased();
    v.items.push(item('t-5', 'not-started', { phases: [] }));
    v.notInPhase = ['t-5'];
    v.epics[0] = { ...v.epics[0]!, items: [...v.epics[0]!.items, 't-5'] };
    const { container } = draw(v, NOW - MIN, false, joinedPlan());
    openAll(container);
    // Fold every row, innermost first, so the operator's memory holds each one folded.
    for (const h of [...container.querySelectorAll<HTMLElement>('button[aria-expanded="true"]')].reverse()) fireEvent.click(h);
    expect(container.querySelector('button[aria-expanded="true"]')).toBeNull();
    expect(container.querySelector('[data-ticket="t-1"]')).toBeNull();
    expect(container.querySelector('[data-ticket="t-5"]')).toBeNull();
    const search = screen.getByRole('searchbox', { name: 'Filter by key or title' });
    fireEvent.change(search, { target: { value: 't-1' } });
    expect(container.querySelector('[data-phase="p1"] [data-epic="epic-a"] [data-checkpoint="c-1"] [data-ticket="t-1"]')).not.toBeNull();
    fireEvent.change(search, { target: { value: 't-5' } });
    expect(container.querySelector('[data-row="group:not-in-phase"] [data-epic="epic-a"] [data-ticket="t-5"]')).not.toBeNull();
  });

  it('a fold the store refuses to save still folds for the visit, through later renders, and a later visit opens as the tree would (review 4952 C6)', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const { container } = draw(phased());
    const head = () => container.querySelector('[data-phase="p2"] [data-epic="epic-a"] button[aria-expanded]') as HTMLElement;
    fireEvent.click(head());
    expect(refuse).toHaveBeenCalled();
    expect(head().getAttribute('aria-expanded')).toBe('false');
    // A later render (a filter typed and cleared) keeps the fold the visit holds.
    const search = screen.getByRole('searchbox', { name: 'Filter by key or title' });
    fireEvent.change(search, { target: { value: 't-' } });
    fireEvent.change(search, { target: { value: '' } });
    expect(head().getAttribute('aria-expanded')).toBe('false');
    refuse.mockRestore();
    cleanup();
    const again = draw(phased());
    expect(again.container.querySelector('[data-phase="p2"] [data-epic="epic-a"] button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('a stored fold for a row the tree no longer holds changes nothing drawn (review 4952 C6)', () => {
    const state = (c: HTMLElement): string[] => [...c.querySelectorAll<HTMLElement>('button[aria-expanded]')].map((b) => `${b.getAttribute('data-fold')}=${b.getAttribute('aria-expanded')}`);
    const plain = state(draw(phased()).container);
    cleanup();
    expect(rememberFold('prog-a', 'phase:gone', false)).toBe(true);
    expect(rememberFold('prog-a', 'epic:p9:epic-z', true)).toBe(true);
    expect(rememberFold('prog-a', 'cp:p1:epic-a:c-9', false)).toBe(true);
    expect(state(draw(phased()).container)).toEqual(plain);
  });

  it('an epic fold is remembered for the programme, and a later visit opens it as left', () => {
    const { container } = draw(phased());
    const head = () => container.querySelector('[data-phase="p2"] [data-epic="epic-a"] button[aria-expanded]') as HTMLElement;
    expect(head().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(head());
    expect(head().getAttribute('aria-expanded')).toBe('false');
    cleanup();
    const again = draw(phased());
    expect(again.container.querySelector('[data-phase="p2"] [data-epic="epic-a"] button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('Done when, Linear and initiatives', () => {
  it('the definition of done is handed to the goals panel whole, and the tab draws none of it', () => {
    let seen: unknown = 'not called';
    const { container } = render(
      <WorkMapTab slug="prog-a" runs={NO_RUNS} runHref={runHref} itemHref={itemHref} epicHref={() => null}
        read={{ state: 'card', readAt: NOW - MIN, plan: null, answer: phased() }} goals={(f) => { seen = f?.doneWhen; return null; }} />,
    );
    expect(seen).toEqual(phased().doneWhen);
    expect(container.querySelector('.wk-donewhen')).toBeNull();
    expect(container.textContent).not.toContain('The card shows the plan');
  });

  it('no url draws no Open in Linear', () => {
    const v = phased();
    v.epics = v.epics.map((e) => ({ ...e, url: null }));
    const { container } = draw(v);
    openAll(container);
    expect(screen.queryByText('Open in Linear')).toBeNull();
  });

  it('a url draws Open in Linear on the epic\'s row wherever it is drawn, and once for each initiative', () => {
    const v = phased();
    v.initiatives = [{ workspaceId: 'ws-a', url: 'https://linear.example/i/a', state: 'bound' }, { workspaceId: 'ws-b', url: 'https://linear.example/i/b', state: 'bound' }];
    const { container } = draw(v);
    expect(container.querySelectorAll('.wk-initiative a')).toHaveLength(2);
    // Epic A is drawn in phase 2 (open) and phase 1 (finished, folded until opened).
    expect(container.querySelectorAll('[data-epic="epic-a"] .pw-sub a[href="https://linear.example/epic-a"]')).toHaveLength(1);
    openAll(container);
    expect(container.querySelectorAll('[data-epic="epic-a"] .pw-sub a[href="https://linear.example/epic-a"]')).toHaveLength(2);
  });

  it('an initiative not bound yet draws no line and no note', () => {
    const v = phased();
    v.initiatives = [{ workspaceId: 'ws-a', url: null, state: 'none' }];
    const { container } = draw(v);
    expect(container.querySelectorAll('.wk-initiative')).toHaveLength(0);
    expect(initiativeNote('none')).toBeNull();
  });

  it('initiatives off draws its note, one per workspace', () => {
    const v = phased();
    v.initiatives = [{ workspaceId: 'ws-a', url: null, state: 'off' }, { workspaceId: 'ws-b', url: null, state: 'off' }];
    const { container } = draw(v);
    expect(container.querySelectorAll('.wk-initiative')).toHaveLength(2);
    expect(screen.getAllByText(/Initiatives are off/)).toHaveLength(2);
  });
});

describe('a row and its facts', () => {
  it('a run pill opens the run: its wave, number and word from what the screen holds, or its number alone', () => {
    const { container } = draw(phased());
    const a = within(container.querySelector('[data-ticket="t-2"]') as HTMLElement).getByRole('link', { name: '#12' });
    expect(a.getAttribute('href')).toBe('/runs/12');
    expect(container.querySelector('[data-ticket="t-2"]')?.textContent).toContain('moved 3m ago');
    cleanup();
    const held = draw(phased(), NOW - MIN, false, null, new Map([[12, { wave: 225, state: 'working', word: 'working' }]]));
    const pill = within(held.container.querySelector('[data-ticket="t-2"]') as HTMLElement).getByRole('link', { name: 'W225 #12 working' });
    expect(pill.getAttribute('href')).toBe('/runs/12');
    expect(pill.querySelector('[data-tone]')?.getAttribute('data-tone')).toBe('accent');
  });

  it('a run pill is a stand-alone control: the ghost button on an anchor with its tap floor, never an inline text link, and a plain click moves within the app (review 4952 F5)', () => {
    const { container } = draw(phased());
    const pill = within(container.querySelector('[data-ticket="t-2"]') as HTMLElement).getByRole('link', { name: '#12' });
    expect(pill.classList.contains('pw-run')).toBe(true);
    for (const c of GHOST_ANCHOR.split(/\s+/)) expect(pill.classList.contains(c), c).toBe(true);
    expect(pill.classList.contains('min-h-tap')).toBe(true);
    fireEvent.click(pill);
    expect(location.pathname).toBe('/runs/12');
    history.replaceState(null, '', '/');
  });

  it('a run whose last move was not read draws no moved fact, and one with a move draws how long ago (review 2873 F4)', () => {
    const base = { runId: 12 };
    const { container } = draw(view({
      counts: zero({ 'in-progress': 3 }), epics: [epic(EPIC_A, { total: 3, items: ['t-a', 't-b', 't-c'] })],
      items: [item('t-a', 'working', base), item('t-b', 'working', { ...base, lastMoveAt: null }), item('t-c', 'working', { ...base, lastMoveAt: NOW - 3 * MIN })],
    }));
    expect(container.querySelector('[data-ticket="t-a"]')?.textContent).not.toMatch(/moved/);
    expect(container.querySelector('[data-ticket="t-b"]')?.textContent).not.toMatch(/moved/);
    expect(container.querySelector('[data-ticket="t-c"]')?.textContent).toContain('moved 3m ago');
  });

  it('a done ticket shows the date it was done', () => {
    const { container } = draw(phased());
    openAll(container);   // phase 1 is finished, so it starts folded
    expect(container.querySelector('[data-ticket="t-1"]')?.textContent).toContain('done 2026-11-02');
  });

  it('an item link opens the item', () => {
    const { container } = draw(phased());
    const a = within(container.querySelector('[data-phase="p3"] [data-ticket="t-4"]') as HTMLElement).getByRole('link', { name: 'Item #7' });
    expect(a.getAttribute('href')).toBe('/waiting/7');
  });

  it('an item the page cannot open is text, not a link', () => {
    const v = phased();
    v.items[3] = { ...v.items[3]!, itemIds: [404] };
    const { container } = draw(v);
    const row = container.querySelector('[data-phase="p3"] [data-ticket="t-4"]') as HTMLElement;
    expect(within(row).queryByRole('link', { name: 'Item #404' })).toBeNull();
    expect(row.textContent).toContain('Item #404');
  });

  it('a ticket back at not started shows its last failed run', () => {
    const v = phased();
    v.items[2] = { ...v.items[2]!, lastFailedRunId: 31 };
    const { container } = draw(v);
    const row = container.querySelector('[data-phase="p3"] [data-ticket="t-3"]') as HTMLElement;
    // The last failed run is a pill of its own, read as failed even when the screen holds no fact of that run.
    expect(within(row).getByRole('link', { name: '#31 failed' }).getAttribute('href')).toBe('/runs/31');
  });

  it('a marked-done ticket shows its reason', () => {
    const v = phased();
    v.items[1] = { ...v.items[1]!, status: 'done-unverified', group: 'held', reason: 'no evidence stored', runId: null };
    const { container } = draw(v);
    const row = container.querySelector('[data-ticket="t-2"]') as HTMLElement;
    expect(within(row).getByText('marked done, but')).toBeTruthy();
    expect(row.textContent).toContain('no evidence stored');
  });

  it('a long title wraps inside the card', () => {
    const css = stripComments(readFileSync(path.join(__dirname, '../src/ledgers/ledgers.css'), 'utf8'));
    for (const sel of ['.wk-card', '.wk-card .wk-what', '.wk-card .wk-ticket-title', '.wk-card .wk-epic', '.wk-card .wk-phase-title']) {
      expect(effectiveValue(css, sel, 'overflow-wrap'), sel).toBe('anywhere');
    }
    expect(effectiveValue(css, '.wk-card', 'min-width')).toBe('0');
    const v = phased();
    v.items[1] = { ...v.items[1]!, title: 'A'.repeat(400) };
    const { container } = draw(v);
    expect(container.querySelector('[data-ticket="t-2"] .wk-ticket-title')?.textContent).toHaveLength(400);
  });
});

const ticket = (key: string, over: Partial<TicketView> = {}): TicketView => ({
  key, kind: 'work', title: `Ticket ${key}`, project: 'project-a', checkpoint: null, source: 'plan' as TicketView['source'], state: 'open',
  runId: null, identifier: null, url: null, sync: 'none', syncWord: null, ...over,
});
const cpv = (key: string, over: Partial<CheckpointView> = {}): CheckpointView => ({
  key, title: `Checkpoint ${key}`, kind: 'acceptance', state: 'open', proves: [], metAt: null, evidence: null, url: null, sync: 'none', syncWord: null, ...over,
});
const pepic = (e: { key: string; title: string }, over: Partial<EpicView> = {}): EpicView => ({
  ...e, summary: '', project: 'project-a', waves: [], state: 'active', url: null, sync: 'none', syncWord: null, checkpoints: [], tickets: [], ...over,
});
const planOf = (epics: EpicView[]): PlanView => ({ program: 'prog-a', planned: true, initiatives: [], epics, doneWhen: [] });
/** The plan part for `phased()`: epic A's two checkpoints, t-1 and t-2 under c-1, epic B's two tickets in no checkpoint. */
function joinedPlan(): PlanView {
  return planOf([
    pepic(EPIC_A, { waves: [224, 225, 226], checkpoints: [cpv('c-1'), cpv('c-2')], tickets: [
      ticket('t-1', { checkpoint: 'c-1' }),
      ticket('t-2', { checkpoint: 'c-1', identifier: 'ENG-12', url: 'https://linear.example/ENG-12', sync: 'failed', syncWord: 'rate limited' }),
    ] }),
    pepic(EPIC_B, { state: 'planned', project: 'project-b', tickets: [ticket('t-3'), ticket('t-4')] }),
  ]);
}

describe('with the plan part joined (spec 2026-12-03 §3.2)', () => {
  const joined = joinedPlan;

  it('a ticket sits under the checkpoint it names, with its project, its Linear identifier and its sync', () => {
    const { container } = draw(phased(), NOW - MIN, false, joined());
    const cp = container.querySelector('[data-phase="p2"] [data-checkpoint="c-1"]') as HTMLElement;
    const row = cp.querySelector('[data-ticket="t-2"]') as HTMLElement;
    expect(row.querySelector('.pw-project')?.textContent).toBe('project-a');
    expect(within(row).getByRole('link', { name: 'ENG-12' }).getAttribute('href')).toBe('https://linear.example/ENG-12');
    expect(row.querySelector('.pw-sync')?.textContent).toBe('sync failed: rate limited');
    // c-2 holds no ticket, so it is drawn once, under Epic A's first row (phase 1, finished, so folded until opened).
    openAll(container);
    expect(container.querySelectorAll('[data-checkpoint="c-2"]')).toHaveLength(1);
    expect(container.querySelector('[data-phase="p1"] [data-checkpoint="c-2"]')).not.toBeNull();
  });

  it('a follow-up names the run its review found it in (programme limits, spec 2026-12-07 §2.3)', () => {
    const p = joinedPlan();
    p.epics[0]!.tickets[0] = ticket('t-1', { checkpoint: 'c-1', kind: 'follow-up', fromRun: 412 });
    const { container } = draw(phased(), NOW - MIN, false, p);
    openAll(container);
    expect(container.querySelector('[data-ticket="t-1"] .pw-from-run')?.textContent).toBe('from run #412');
    expect(container.querySelector('[data-ticket="t-2"] .pw-from-run')).toBeNull();
  });

  it('an epic row reads its state, its project and its waves', () => {
    const { container } = draw(phased(), NOW - MIN, false, joined());
    const a = container.querySelector('[data-phase="p2"] [data-epic="epic-a"]') as HTMLElement;
    expect(a.querySelector('.pw-head .pw-pill')?.textContent).toBe('active');
    expect(a.querySelector('.pw-sub .pw-waves')?.textContent).toBe('W224–W226');
    const b = container.querySelector('[data-phase="p3"] [data-epic="epic-b"]') as HTMLElement;
    expect(b.querySelector('.pw-sub .pw-project')?.textContent).toBe('project-b');
  });

  it('the first started ticket is marked running, once, and scrolled into view on arrival', () => {
    const scroll = vi.fn();
    const was = HTMLElement.prototype.scrollIntoView;   // the setup stubs it on HTMLElement
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      const { container } = draw(phased(), NOW - MIN, false, joined());
      const running = [...container.querySelectorAll('[data-running="true"]')].map((el) => el.getAttribute('data-ticket'));
      expect(running).toEqual(['t-2']);
      expect(within(container.querySelector('[data-ticket="t-2"]') as HTMLElement).getByText('running')).toBeTruthy();
      expect(scroll).toHaveBeenCalledTimes(1);
      expect((scroll.mock.contexts[0] as HTMLElement).getAttribute('data-ticket')).toBe('t-2');
    } finally {
      HTMLElement.prototype.scrollIntoView = was;
    }
  });

  it('a re-read that moves the first started ticket does not scroll again: once per programme, on arrival', () => {
    const scroll = vi.fn();
    const was = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      const first = phased();
      const { rerender, container } = draw(first, NOW - MIN, false, joined());
      expect(scroll).toHaveBeenCalledTimes(1);
      // t-2 finishes; t-4 (waiting on you) is the first started ticket now, so the running mark moves, and nothing scrolls.
      const next = { ...first, items: first.items.map((i) => (i.key === 't-2' ? { ...i, status: 'done' as const, group: 'done' as const } : i)) };
      rerender(
        <WorkMapTab slug="prog-a" read={{ state: 'card', answer: next, readAt: NOW, plan: joined() }} runs={NO_RUNS} runHref={runHref} itemHref={itemHref}
          epicHref={() => null} goals={() => null} />,
      );
      expect(container.querySelector('[data-running="true"]')?.getAttribute('data-ticket')).toBe('t-4');
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.scrollIntoView = was;
    }
  });

  it('a ticket draws at most two run pills: its run and its last failed run', () => {
    const v = phased();
    v.items[1] = { ...v.items[1]!, lastFailedRunId: 11 };
    const { container } = draw(v, NOW - MIN, false, joined());
    const pills = [...(container.querySelector('[data-ticket="t-2"] .pw-pills') as HTMLElement).querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(pills).toEqual(['/runs/12', '/runs/11']);
  });
});

describe('the card writes no word the operator struck out', () => {
  it('writes neither Programme nor coordinator, and no colour of its own', () => {
    const { container } = draw(phased());
    expect(container.textContent).not.toMatch(/programme/i);
    expect(container.textContent).not.toMatch(/coordinator/i);
    expect(container.querySelector('[style*="color"]')).toBeNull();
  });
});

describe('the words', () => {
  it('every status has a word', () => {
    for (const s of WORK_STATUSES) {
      const w = statusWord(s);
      expect(typeof w, s).toBe('string');
      expect(w.trim().length, s).toBeGreaterThan(0);
    }
    expect(new Set(WORK_STATUSES.map(statusWord)).size).toBe(WORK_STATUSES.length);
  });

  it('every status word is drawn for a row of that status', () => {
    for (const s of WORK_STATUSES.filter((x) => x !== 'dropped' && x !== 'done')) {
      cleanup();
      const row = item('t-x', s, { runId: s === 'working' ? 3 : null });
      const group = row.group;
      draw(view({ counts: zero({ [group]: 1 }), items: [row], epics: [epic(EPIC_A, { total: 1, items: ['t-x'] })] }));
      expect(screen.getByText(statusWord(s)), s).toBeTruthy();
    }
  });

  it('the exact words', () => {
    expect(statusWord('waiting-on-you')).toBe('waiting on you');
    expect(statusWord('done-unverified')).toBe('marked done, but');
    expect(statusWord('left-open')).toBe('left open');
    expect(statusWord('state-unknown')).toBe('state unknown');
    expect(statusWord('in-review')).toBe('in review');
    expect(statusWord('not-started')).toBe('not started');
    expect(carriedWords.status).toBe('carried');
    expect(carriedWords.to(3)).toBe('carried to phase 3');
    expect(carriedWords.from({ key: 'p-x', number: 2 })).toBe('from phase 2');
    expect(carriedWords.from({ key: 'p-x', number: null })).toBe('from phase p-x, dropped');
    expect(foldLabel(5)).toBe('5 done');
    expect(wholeEpicLine([epic(EPIC_B, { checkpointsTotal: 2, checkpointsMet: 1 })])).toBe('takes on all of Epic B (◇ 1 of 2)');
    expect(phaseLine(phase('p', 2, { counts: zero({ done: 5, 'in-progress': 3 }), carried: 1 }), [3])).toBe('5 of 8 done · 1 carried to phase 3');
    expect(phaseLine(phase('p', 2, { finish: { at: DAY_ONE } }), [])).toBe('finished 2026-11-02');
    expect(phaseLine(phase('p', 2, { finish: { at: 'unknown' } }), [])).toBe('finished, date unknown');
    expect(headline(view({ counts: zero({ done: 11, 'in-progress': 10 }) }))).toBe('11 of 21 done');
    expect(outstandingLine(view({ counts: zero({ 'in-progress': 3, 'not-started': 6 }) }))).toBe('3 in progress · 6 not started');
    expect(sourceLine(view({ phases: [phase('p1', 1), phase('p2', 2), phase('p3', 3)], epics: [epic(EPIC_A), epic(EPIC_B), epic({ key: 'c', title: 'C' })] }), NOW - MIN, NOW)).toBe("From the plan · 3 phases · 3 epics · read 1m ago");
  });

  it('the phase line writes every group it holds, each apart, and "no work of its own yet" only for none (review 2873 F1)', () => {
    expect(phaseLine(phase('p', 1, { counts: zero({ 'left-open': 1 }) }), [])).toBe('1 left open');
    expect(phaseLine(phase('p', 1, { counts: zero({ closed: 1 }) }), [])).toBe('1 closed');
    expect(phaseLine(phase('p', 1, { counts: zero({ done: 3, 'left-open': 1 }) }), [])).toBe('3 of 3 done · 1 left open');
    expect(phaseLine(phase('p', 1, { counts: zero({ done: 3, closed: 1 }) }), [])).toBe('3 of 3 done · 1 closed');
    expect(phaseLine(phase('p', 1, { counts: zero({ done: 2, closed: 1, 'left-open': 2, 'not-started': 1 }), carried: 1 }), [4])).toBe('2 of 3 done · 1 closed · 2 left open · 1 carried to phase 4');
    expect(phaseLine(phase('p', 1, { carried: 2 }), [])).toBe('2 carried');
    expect(phaseLine(phase('p', 1), [])).toBe('no work of its own yet');
  });

  it('three or more carry targets read "2, 3 and 4", and a phase names only the tickets it carried out (review 2873 F11, F2)', () => {
    expect(phaseLine(phase('p', 1, { counts: zero({ done: 1 }), carried: 3 }), [2, 3, 4])).toBe('1 of 1 done · 3 carried to phases 2, 3 and 4');
    expect(phaseLine(phase('p', 1, { counts: zero({ done: 1 }), carried: 2 }), [2, 3])).toBe('1 of 1 done · 2 carried to phases 2 and 3');
    const a = item('a', 'not-started', { phases: [{ key: 'p1', number: 1, carriedTo: { key: 'p2', number: 2 }, carriedFrom: [] }] });
    const b = item('b', 'closed', { phases: [{ key: 'p1', number: 1, carriedTo: { key: 'p3', number: 3 }, carriedFrom: [] }] });
    expect(carriedTargetsOf({ key: 'p1', carriedOut: ['a'] }, [a, b])).toEqual([2]);
    expect(carriedTargetsOf({ key: 'p1', carriedOut: [] }, [a, b])).toEqual([]);
  });

  it('the headline counts exactly the groups the server counts, each of the others apart (review 2873 F3)', () => {
    for (const g of WORK_GROUPS) {
      const m = (WORK_COUNTED_GROUPS as readonly WorkGroup[]).includes(g) ? 1 : 0;
      expect(headline(view({ counts: zero({ [g]: 1 }) }))?.startsWith(`${g === 'done' ? 1 : 0} of ${m} done`), g).toBe(true);
    }
    for (const g of WORK_COUNTED_GROUPS.filter((x) => x !== 'done')) {
      expect(outstandingLine(view({ counts: zero({ [g]: 2 }) })), g).toMatch(/^2 [a-z ]+$/);
    }
  });

  it('the headline writes left-open and failed counts apart, and none for a declared-empty plan', () => {
    expect(headline(view({ counts: zero({ done: 1, 'left-open': 2, failed: 3 }) }))).toBe('1 of 1 done · 2 left open · 3 failed');
    expect(headline(view({ source: 'declared-empty' }))).toBeNull();
    expect(headline(view({ source: 'ended', end: { outcome: 'done', why: '', at: DAY_ONE }, counts: zero({ done: 2 }) }))).toBe('Plan closed as done on 2026-11-02 · 2 done');
    expect(headline(view({ source: 'runs', counts: zero({ done: 1 }) }))).toBe('1 work run done');
  });

  it('the source line spells one phase and one epic in the singular, and a row with no title falls back to its run', () => {
    expect(sourceLine(view({ phases: [phase('p1', 1)], epics: [epic(EPIC_A)] }), NOW - MIN, NOW)).toBe('From the plan · 1 phase · 1 epic · read 1m ago');
    expect(untitledWords({ wave: null, runId: 9, key: 'run-9' })).toBe('Run #9');
    expect(untitledWords({ wave: 4, runId: 9, key: 'run-9' })).toBe('Wave 4');
    expect(untitledWords({ wave: null, runId: null, key: 'k' })).toBe('k');
  });

  it('a day after the read reads in days', () => {
    expect(sourceLine(view(), NOW - DAY, NOW)).toContain('read 1d ago');
  });
});

describe('the layout rows of the plan table', () => {
  const css = stripComments(readFileSync(path.join(__dirname, '../src/ledgers/ledgers.css'), 'utf8'));
  it('a row is one column at 360 and 390, and one row from the wide layouts', () => {
    expect(css).toMatch(/\.wk-card \.wk-row\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    // Two steps (WM4, D-8823 `card-width-steps`, fix round 1): two columns from 26rem with the facts under the title, three from 43rem.
    expect(css).toMatch(/@container work \(min-width: 26rem\)\s*\{[^@]*\.wk-card \.wk-row\s*\{[^}]*grid-template-columns:\s*6\.75rem minmax\(0, 1fr\);[^@]*\.wk-card \.wk-facts\s*\{\s*grid-column:\s*2;/);
    expect(css).toMatch(/@container work \(min-width: 43rem\)\s*\{[^@]*\.wk-card \.wk-row\s*\{[^}]*grid-template-columns:\s*7\.5rem minmax\(0, 1fr\) minmax\(0, 14rem\)/);
    // The facts go back into the third track from that step: without `grid-column: auto` they stay in column 2, under the title, and the
    // third track stays empty on every card of 43rem or wider (review 2956 F5).
    expect(css).toMatch(/@container work \(min-width: 43rem\)\s*\{[^@]*\.wk-card \.wk-facts\s*\{[^}]*grid-column:\s*auto/);
    // The step keeps a title at least the room a phone gives it (review 2956 F2): the card's width at the step less the three tracks and the chrome
    // (21 + 16 + 120 + 224 = 381px at 16px a rem) is no less than the phone's 318 - 21 = 297px.
    const step = Number(/@container work \(min-width: (\d+)rem\)\s*\{[^@]*7\.5rem minmax/.exec(css)![1]);
    expect(step * 16 - 381, 'a title keeps its phone room at the three-column step').toBeGreaterThanOrEqual(297);
  });
  it('colours are tokens only', () => {
    const own = css.slice(css.indexOf('.wk-card'));
    expect(own).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });
  const tree = stripComments(readFileSync(path.join(__dirname, '../src/ledgers/programmeWork.css'), 'utf8'));
  it('the tree\'s own rules use tokens only, keep every control at the tap floor, and let every word wrap', () => {
    expect(tree).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|\b44px\b/);
    for (const sel of ['.pw-map .pw-fold', '.pw-map .pw-segment', '.pw-map .pw-run', '.pw-map .pw-evidence > summary']) {
      expect(effectiveValue(tree, sel, 'min-height'), sel).toBe('var(--tap-min)');
    }
    for (const sel of ['.pw-map .pw-fold', '.pw-map .pw-title', '.pw-map .pw-key', '.pw-map .pw-pill']) {
      expect(effectiveValue(tree, sel, 'overflow-wrap'), sel).toBe('anywhere');
    }
    for (const sel of ['.pw-map .pw-fold', '.pw-map .pw-filter-text', '.pw-map .pw-epics']) {
      expect(effectiveValue(tree, sel, 'min-width'), sel).toBe('0');
    }
    // The epic's carried-from line is set at the row's small size like its neighbours (wave 1's second review, F8a), and the ticket
    // row's key, project, sync and identifier are not given a second rule that repeats the map's (F8b).
    expect(effectiveValue(tree, '.pw-map .pw-carried', 'font-size')).toBe('var(--fs-xs)');
    expect(effectiveValue(tree, '.pw-map .pw-carried', 'color')).toBe('var(--ink-secondary)');
    expect(tree).not.toMatch(/\.pw-ticket \.pw-(key|project|sync|identifier)\b/);
    // The no-match status region is mounted empty and takes no room while it is (review 4952 C7), and stays in the accessibility
    // tree so its words are announced when they come: out of flow with no size, never `display: none` (review 5045 F6). The
    // tree's heading is the panel heading's look.
    expect(declaredValues(tree, '.pw-map .pw-nomatch:empty', 'display')).not.toContain('none');
    for (const [prop, value] of [['position', 'absolute'], ['width', '0'], ['height', '0'], ['overflow', 'hidden']] as const) {
      expect(effectiveValue(tree, '.pw-map .pw-nomatch:empty', prop), prop).toBe(value);
    }
    // A fold head disabled while a filter is on stands still under the pointer: no hover or press ground and no press scale,
    // a rule of this screen's on the head's `aria-disabled` state (review 5045 F10; the design system's ghost button lifts only
    // when enabled, and the head is `aria-disabled` so it stays in the tab order).
    expect(effectiveValue(tree, ".pw-map .pw-fold[aria-disabled='true']:active", 'background')).toBe('transparent');
    expect(effectiveValue(tree, ".pw-map .pw-fold[aria-disabled='true']:active", 'scale')).toBe('none');
    expect(effectiveValue(atBlock(tree, '@media (hover: hover)'), ".pw-map .pw-fold[aria-disabled='true']:hover", 'background')).toBe('transparent');
    expect(effectiveValue(tree, '.pw-map .pw-work-head', 'font-size')).toBe('var(--fs-xs)');
  });

  it('the header, the tabs and the goals panel keep every control at the tap floor and every row wrapping', () => {
    for (const sel of ['.ph-head .ph-counter', '.ph-head .ph-acts > button', '.ph-head .ph-picker', '.ph-picker-link', '.ph-tabs .ph-tab', '.pw-goals-strip .pw-goals-spec']) {
      expect(effectiveValue(tree, sel, 'min-height'), sel).toBe('var(--tap-min)');
    }
    // A run pill is a ghost anchor, which sinks to the pressed ground; its label's done and attention inks are not gated on that
    // ground (the done ink measures 4.38 on one theme), so the label paints its own surface, as a chip inside a pressed control
    // does (wave 1's second review, F5, measured in wave 235).
    expect(effectiveValue(tree, '.pw-ticket .pw-run-label', 'background')).toBe('var(--bg-surface)');
    // The two controls that can be narrower than they are tall keep the floor's width too (wave 1's second review, F3).
    for (const sel of ['.ph-head .ph-picker', '.pw-map .pw-run']) {
      expect(effectiveValue(tree, sel, 'min-width'), sel).toBe('var(--tap-min)');
    }
    for (const sel of ['.ph-head .ph-name', '.ph-head .ph-bar', '.ph-head .ph-counters', '.ph-tabs', '.pw-goals-strip']) {
      expect(effectiveValue(tree, sel, 'flex-wrap'), sel).toBe('wrap');
      expect(effectiveValue(tree, sel, 'min-width'), sel).toBe('0');
    }
    for (const sel of ['.ph-head .ph-slug', '.ph-picker-link', '.pw-goals-facts', '.pw-bar-label', '.pw-donewhen-item']) {
      expect(effectiveValue(tree, sel, 'overflow-wrap'), sel).toBe('anywhere');
    }
    expect(effectiveValue(tree, '.ph-tabs .ph-tab[aria-selected=\'true\']', 'border-bottom-color')).toBe('var(--accent)');
    // The plain fill is the accent, and a full bar's fill (a later, more specific rule) is the done colour.
    expect(declaredValues(tree, '.pw-bar-fill', 'background')).toEqual(['var(--accent)', 'var(--status-done)']);
    expect(effectiveValue(tree, '.pw-bar[data-full=\'true\'] .pw-bar-fill', 'background')).toBe('var(--status-done)');
  });
});

// Review 2891 F1: five words and guards whose mutants survived the suite at the first push of WM3, each pinned here and red under
// its mutant (the task note `wm4.md` names each mutant and what it reddened). F5: the apart words are derived, not re-spelt.
describe('review 2891 F1: the pins the survivors needed', () => {
  it('(a) the no-plan source line reads From the work runs so far, and never From the plan', () => {
    const noPlan = view({ source: 'runs', counts: zero({ done: 1 }), runs: { items: [item('run-1', 'done', { epic: null })], waves: { from: 1, to: 1 } } });
    expect(sourceLine(noPlan, NOW - MIN, NOW)).toBe('From the work runs so far · read 1m ago');
    const { container } = draw(noPlan);
    expect(container.querySelector('.wk-source')?.textContent).toBe('From the work runs so far · read 1m ago');
    expect(container.querySelector('.wk-source')?.textContent).not.toMatch(/From the plan/);
  });

  it('(b) an abandoned plan with no reason reads its date alone, never a null or an empty reason', () => {
    for (const why of [null, '']) {
      const v = view({ source: 'ended', end: { outcome: 'abandoned', why, at: DAY_ONE }, counts: zero({ done: 1, 'left-open': 1 }) });
      expect(headline(v)).toBe('Plan abandoned on 2026-11-02 · 1 done · 1 left open');
    }
    const { container } = draw(view({ source: 'ended', end: { outcome: 'abandoned', why: null, at: DAY_ONE }, counts: zero({ done: 1 }) }));
    expect(container.querySelector('.wk-headline')?.textContent).toBe('Plan abandoned on 2026-11-02 · 1 done');
  });

  it('(c) an open checkpoint reads open, and a met one its kind, its state, when it was met and its evidence, each in its own row', () => {
    const { container } = draw(phased());
    openAll(container);
    // With no plan part no ticket names a checkpoint, so both are drawn once, under the epic's first row (phase 1), and nowhere else.
    expect(container.querySelectorAll('[data-checkpoint="c-1"]')).toHaveLength(1);
    const met = container.querySelector('[data-phase="p1"] [data-checkpoint="c-1"]') as HTMLElement;
    const open = container.querySelector('[data-phase="p1"] [data-checkpoint="c-2"]') as HTMLElement;
    expect([...met.querySelectorAll('.pw-kind, .pw-pill, .pw-evidence .wk-cp-facts')].map((el) => el.textContent)).toEqual(['met', 'acceptance', 'PR #88']);
    expect(met.querySelector('.pw-right')?.getAttribute('title')).toBe('2026-11-02 12:00 UTC');
    // The exact time is in the evidence disclosure as well, as a <time>, for touch, where no hover shows a title (review 4952 C7).
    const at = met.querySelector('.pw-evidence time');
    expect(at?.textContent).toBe('2026-11-02 12:00 UTC');
    expect(at?.getAttribute('datetime')).toBe('2026-11-02T12:00:00.000Z');
    expect([...open.querySelectorAll('.pw-kind, .pw-pill')].map((el) => el.textContent)).toEqual(['open', 'operator act']);
    expect(open.querySelector('.pw-right')).toBeNull();
    expect(open.querySelector('.pw-evidence')).toBeNull();
  });

  it('a level-2 heading, Work, opens the tree after the goals panel, so a screen reader can jump to it (review 4952 C7)', () => {
    render(
      <WorkMapTab slug="prog-a" read={{ state: 'card', answer: phased(), readAt: NOW, plan: null }} runs={NO_RUNS} runHref={runHref}
        itemHref={itemHref} epicHref={() => null} goals={() => <section><h2>Goals</h2></section>} />,
    );
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Goals', 'Work']);
  });

  it('(d) a held filter is applied to a re-read, and a re-read that leaves it nothing says so and offers Clear', () => {
    const { container, rerender } = draw(phased());
    fireEvent.click(screen.getByRole('button', { name: 'Waiting on you' }));
    expect(screen.getByRole('button', { name: 'Waiting on you' }).getAttribute('aria-pressed')).toBe('true');
    expect([...container.querySelectorAll('[data-ticket]')].map((el) => el.getAttribute('data-ticket'))).toEqual(['t-4']);
    expect(container.querySelector('[data-phase="p2"]')).toBeNull();
    const moved = phased();
    moved.items[3] = { ...moved.items[3]!, status: 'working', group: 'in-progress' };
    rerender(
      <WorkMapTab slug="prog-a" read={{ state: 'card', answer: moved, readAt: NOW, plan: null }} runs={NO_RUNS} runHref={runHref}
        itemHref={itemHref} epicHref={() => null} goals={() => null} />,
    );
    expect(container.querySelector('[data-ticket]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(container.querySelector('[data-phase="p2"]')).not.toBeNull();
    expect(container.querySelector('[data-phase="p1"]')).not.toBeNull();
  });

  it('(d) a plan with no phases groups by epic, and a text filter keeps that epic\'s group alone', () => {
    const t1 = item('t-1', 'working', { runId: 3 });
    const t2 = item('t-2', 'not-started', { epic: EPIC_B });
    const { container } = draw(view({
      counts: zero({ 'in-progress': 1, 'not-started': 1 }), items: [t1, t2],
      epics: [epic(EPIC_A, { total: 1, items: ['t-1'] }), epic(EPIC_B, { total: 1, items: ['t-2'] })],
    }));
    expect([...container.querySelectorAll('[data-epic]')].map((e) => e.getAttribute('data-epic'))).toEqual(['epic-a', 'epic-b']);
    expect(screen.getByText(NOTES.noPhases)).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter by key or title' }), { target: { value: 'Epic B' } });
    expect([...container.querySelectorAll('[data-epic]')].map((e) => e.getAttribute('data-epic'))).toEqual(['epic-b']);
    expect(container.querySelector('[data-ticket="t-1"]')).toBeNull();
    expect(container.querySelector('[data-ticket="t-2"]')).not.toBeNull();
  });

  it('(e) every status word is its text in spec Table 6, keyed by WORK_STATUSES', () => {
    const TABLE_6: Record<WorkStatus, string> = {
      dropped: 'dropped', closed: 'closed', done: 'done', 'done-unverified': 'marked done, but', 'left-open': 'left open',
      'waiting-on-you': 'waiting on you', stuck: 'stuck', blocked: 'blocked', working: 'working', 'state-unknown': 'state unknown',
      'in-review': 'in review', merging: 'merging', queued: 'queued', 'not-started': 'not started', failed: 'failed',
    };
    expect(Object.keys(TABLE_6).sort()).toEqual([...WORK_STATUSES].sort());
    for (const st of WORK_STATUSES) expect(statusWord(st), st).toBe(TABLE_6[st]);
  });
});

describe('review 2891 F5: the apart words are derived from WORK_APART_GROUPS', () => {
  it('the headline writes every apart group but dropped, in the list\'s order, each left out at zero', () => {
    const all = zero({ done: 3, 'not-started': 1, dropped: 4, closed: 1, 'left-open': 2, failed: 5 });
    expect(headline(view({ counts: all }))).toBe('3 of 4 done · 1 closed · 2 left open · 5 failed');
    expect(WORK_APART_GROUPS.filter((g) => g !== 'dropped')).toEqual(['closed', 'left-open', 'failed']);
    expect(headline(view({ counts: zero({ done: 3, dropped: 4 }) }))).toBe('3 of 3 done');
  });

  it('a phase line writes the same apart groups, in the same order, with the same words', () => {
    const p = phase('p', 1, { counts: zero({ done: 2, 'in-progress': 1, closed: 1, 'left-open': 2, failed: 3 }) });
    expect(phaseLine(p, [])).toBe('2 of 3 done · 1 closed · 2 left open · 3 failed');
  });

  it('the outstanding line reads the status words for the groups that are statuses', () => {
    expect(outstandingLine(view({ counts: zero({ 'in-progress': 1, 'waiting-on-you': 2, held: 3, 'not-started': 4 }) }))).toBe(
      `1 in progress · 2 ${statusWord('waiting-on-you')} · 3 held · 4 ${statusWord('not-started')}`);
  });
});

describe('the page\'s failed read (WM4, D-8823 failed-read-arm)', () => {
  it('draws the refusal\'s word alone when no view is held', () => {
    const { container } = draw({ readFailed: 'plan-store-down' });
    expect(screen.getByRole('alert').textContent).toBe('The work could not be read: plan-store-down');
    expect(container.querySelector('.wk-headline')).toBeNull();
  });

  it('draws the note over the last view the page holds, and the view\'s own words as before', () => {
    draw({ readFailed: 'offline', last: phased() });
    expect(screen.getByRole('alert').textContent).toBe('The work could not be read: offline');
    expect(screen.getByText('1 of 4 done')).toBeTruthy();
  });

  it('spells the sentence once for the server\'s word and the page\'s', () => {
    expect(readFailedNote('x')).toBe('The work could not be read: x');
    expect(unreadableNote('read-failed')).toBe(readFailedNote('a read failed'));
  });
});

// Review 2873 F15: every word the server sends is looked up in a table of this build's words, and one this build does not know (a
// newer server's) reads as itself, never as "undefined".
describe('a word from a newer server reads as itself (review 2873 F15)', () => {
  it('a ticket status this build has no word for is drawn as the server wrote it', () => {
    const t = item('t-1', 'not-started', { status: 'newly-added' as WorkStatus });
    const { container } = draw(view({ counts: zero({ 'not-started': 1 }), items: [t], epics: [epic(EPIC_A, { total: 1, items: ['t-1'] })] }));
    expect(container.querySelector('.wk-row .wk-status')!.textContent).toBe('newly-added');
    expect(container.textContent).not.toContain('undefined');
    expect(statusWord('constructor' as WorkStatus)).toBe('constructor');
    expect(statusWord('working')).toBe('working');
  });

  it('a carried row keeps an unknown status now as the server wrote it', () => {
    expect(carriedWords.now('newly-added' as WorkStatus)).toBe('now newly-added');
    expect(carriedWords.now('working')).toBe('now working');
  });

  it('a checkpoint kind this build has no word for is written on its row as the server wrote it, a known one in its word', () => {
    const v = phased();
    const a = v.epics[0]!;
    v.epics[0] = { ...a, checkpoints: [{ ...a.checkpoints[0]!, kind: 'new-kind' as never }, a.checkpoints[1]!] };
    const { container } = draw(v);
    openAll(container);
    expect(container.querySelector('[data-checkpoint="c-1"] .pw-kind')?.textContent).toBe('new-kind');
    expect(container.querySelector('[data-checkpoint="c-2"] .pw-kind')?.textContent).toBe('operator act');
  });

  it('an unreadable word this build has no phrase for is written as the server wrote it, on the note and on the card', () => {
    expect(unreadableNote('new-word' as never)).toBe('The work could not be read: new-word');
    draw({ unreadable: 'new-word' as never });
    expect(screen.getByRole('alert').textContent).toBe('The work could not be read: new-word');
  });
});
