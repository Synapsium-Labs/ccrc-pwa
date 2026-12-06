// The overview card's Worktrees section (desktop polish wave 231; spec 2026-11-29 §2.8): the worktree list left the Session
// section's details for a section of its own, right after Session, folding from its heading like the others, folded by
// default, its pill the count. Each worktree is one row: an icon, the short name (the last part of its path, cut with an
// ellipsis), the full path on hover and in the row's accessible name, and its acts (Keep worktree, and the delegation
// state's Attach to… and Not delegated) at the row's end, through the same `WorktreeControls`. Four rows, then See all.
// The acts' requests and refusals are `session-worktrees.test.tsx`'s and `session-details-worktrees.test.tsx`'s.
//
// RED FIRST, and what each case catches:
//   the list still in the Session section, the section out of place, open by default ..... "…right after Session, folded…"
//   every row drawn, no See all, or See all not opening the rest .......................... "…four rows, then See all…"
//   the row as the old line of words, no icon, the path cut away from its name ............. "…an icon, the short name…"
//   the fold not remembered as the others' are ................................................. "…its fold is remembered…"
//   the focus left on the body when a focused row leaves ...................................... "…the focus goes to…"
//   the short name rule's ellipsis, or a phone control under the tap floor ................... "…its stylesheet…"
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FleetSession } from '../../shared/api';
import { fleetSession } from './fleetFixture';
import { frame, lease } from './delegationFixture';
import { sessionFacts } from '../src/fleet/sessionFacts';
import { readDelegation } from '../src/fleet/delegationWords';
import { worktreeSidesKey, worktreesOf } from '../src/fleet/sessionWorktrees';
import { OverviewSections } from '../src/inspector/OverviewSections';
import { resetSectionFoldsForTests } from '../src/inspector/sectionFold';
import { SEE_ALL_LABEL, FEWER_LABEL, worktreeShortName } from '../src/inspector/overviewWords';
import { sessionHeaderView, type SessionHeaderView } from '../src/session/sessionHeaderView';

const NOW = 1_800_000_000_000;
const coord: FleetSession = fleetSession({
  id: 'coord-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: null, workdir: '/work/project-a',
  name: 'coord-a', model: 'model-x', effort: 'high', status: 'idle', bucket: 'idle',
});
const PATH = (i: number): string => `/work/project-a/.claude/worktrees/agent-a${i}`;
const LEASES = [1, 2, 3, 4, 5].map((i) => lease({
  leaseId: `0b0c3f8e-5d55-4c1e-9a77-2f1d8c3e4a1${i}`, adminRecord: `agent-a${i}`, canonicalPath: PATH(i),
  disposition: 'retained', expiresAt: null, firstObservedAt: `2026-10-26T10:0${i}:00.000Z`,
}));

/** The header's own view of `coord-a` holding the first `n` worktrees, as the session screen builds it. */
function viewWith(n: number, programme: { slug: string; title: string } | null = null): SessionHeaderView {
  const w = readDelegation(frame({ leases: LEASES.slice(0, n) }));
  const key = worktreeSidesKey('coord-a', w, [coord]);
  return sessionHeaderView({
    session: coord, status: 'idle', statusUpdatedAt: null, now: NOW, finePointer: true, repo: null, programme,
    queuedField: null, facts: sessionFacts({ session: coord, now: NOW, worktrees: worktreesOf(w.leases, key) }),
    fallback: { title: 'coord-a', crumb: 'project-a', wrapper: 'lane-a' },
  });
}
const card = (n: number) => <section id="overview"><OverviewSections view={viewWith(n)} strips={false} /></section>;
const section = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-section="worktrees"]');
const foldButton = (): HTMLElement => section()!.querySelector<HTMLElement>('.insp-fold')!;
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-section="worktrees"] li.sess-worktree')];

beforeEach(() => { resetSectionFoldsForTests(); window.localStorage.clear(); });
afterEach(() => { cleanup(); resetSectionFoldsForTests(); window.localStorage.clear(); vi.unstubAllGlobals(); });

describe('the Worktrees section (wave 231, spec §2.8)', () => {
  it('comes right after Session, folded by default, its pill the count; the Session section lists none', () => {
    // With a programme, so the section after it is drawn too: Worktrees sits between Session and Programme.
    render(<section id="overview"><OverviewSections view={viewWith(5, { slug: 'port-api', title: 'Port the API' })} strips={false} /></section>);
    const order = [...document.querySelectorAll('[data-section]')].map((s) => s.getAttribute('data-section'));
    expect(order, 'the Programme section is drawn').toContain('programme');
    expect(order.slice(order.indexOf('session'), order.indexOf('session') + 3)).toEqual(['session', 'worktrees', 'programme']);
    expect(section()!.getAttribute('data-folded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Worktrees 5' }).getAttribute('aria-expanded')).toBe('false');
    expect(rows()).toHaveLength(0);
    const session = document.querySelector<HTMLElement>('[data-section="session"]');
    expect(session?.querySelector('.sess-worktrees, .proj-work') ?? null, 'the details hold no worktree').toBeNull();
    expect(session?.textContent ?? '').not.toContain('agent-a1');
  });

  it('a session holding no worktree draws no section', () => {
    render(card(0));
    expect(section()).toBeNull();
  });

  it('unfolded, it shows four rows, then See all opens the whole list, and Show fewer folds it back', () => {
    render(card(5));
    fireEvent.click(foldButton());
    expect(rows().map((r) => within(r).getByText(/^agent-a\d$/).textContent)).toEqual(['agent-a1', 'agent-a2', 'agent-a3', 'agent-a4']);
    const more = screen.getByRole('button', { name: SEE_ALL_LABEL });
    expect(more.getAttribute('aria-controls')).toBe(section()!.querySelector('ul.sess-worktrees')!.id);
    fireEvent.click(more);
    expect(rows()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: FEWER_LABEL }));
    expect(rows()).toHaveLength(4);
    cleanup();
    // Four or fewer: every row, and no door (the section is still open: its fold is remembered).
    render(card(4));
    expect(rows()).toHaveLength(4);
    expect(screen.queryByRole('button', { name: SEE_ALL_LABEL })).toBeNull();
  });

  it('a row is an icon, the short name, the full path on hover and in its accessible name, and its acts at its end', () => {
    render(card(2));
    fireEvent.click(foldButton());
    const row = rows()[0]!;
    expect(row.firstElementChild?.matches('svg, .sess-worktree-icon'), 'the icon comes first').toBe(true);
    const name = row.querySelector<HTMLElement>('.sess-worktree-name')!;
    expect(name.textContent).toBe('agent-a1');
    expect(row.getAttribute('title')).toContain(PATH(1));
    expect(screen.getByRole('listitem', { name: (accessibleName) => accessibleName.includes(PATH(1)) })).toBe(row);
    // Its disposition and what made it are read with it, as the old line said them.
    expect(row.getAttribute('aria-label')).toMatch(/^agent worktree · \/work\/project-a\/\.claude\/worktrees\/agent-a1/);
    // The acts sit at the row's end, the same controls, the same names. The row's details, closed, are drawn after them on a
    // line of their own (wave 231 fix round, F1) by the stylesheet's `order`; in the markup they follow the name (wave 232,
    // review 4902 F4), so the controls are the row's last element.
    expect(row.lastElementChild?.classList.contains('proj-work-controls')).toBe(true);
    expect(name.nextElementSibling?.matches('.sess-worktree-details[hidden]')).toBe(true);
    expect(within(row).getByRole('button', { name: 'Keep worktree (agent-a1)' })).toBeTruthy();
  });

  it('its fold is remembered, as the other sections\' are', () => {
    render(card(3));
    fireEvent.click(foldButton());
    expect(rows()).toHaveLength(3);
    cleanup();
    resetSectionFoldsForTests();
    render(card(3));
    expect(section()!.getAttribute('data-folded')).toBe('false');
    expect(rows()).toHaveLength(3);
  });

  it('a focused row that leaves while others stay: the focus goes to the section\'s heading', () => {
    const r = render(card(2));
    fireEvent.click(foldButton());
    within(rows()[1]!).getByRole('button', { name: 'Keep worktree (agent-a2)' }).focus();
    r.rerender(card(1));
    expect(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(foldButton());
  });

  it('the last worktree leaves holding the focus: the section goes, and the focus rests on the card, never the body', async () => {
    const r = render(card(1));
    fireEvent.click(foldButton());
    within(rows()[0]!).getByRole('button', { name: 'Keep worktree (agent-a1)' }).focus();
    r.rerender(card(0));
    await act(async () => { await new Promise((res) => setTimeout(res, 0)); });
    expect(section()).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('overview'));
  });
});

// REVIEW FIX ROUND 1 (review 4878, F1 F2 F4): a touch screen has no hover, so a row draws its warnings at rest and opens the
// rest of its words on a tap of its name. RED FIRST, and what each case catches:
//   no `inferred` or kept-until word drawn, a word on an ephemeral row, a colour in place of the word .... "…at rest…"
//   the name a plain box, no aria-expanded, details not opened or not closed by the same control ........ "…opens…"
//   the chips' explanations (the full Bash call id, how the link was inferred) drawn nowhere .............. "…opens…", "…hover…"
//   a row opened on one session still open on another .................................................. "…another session…"
//   the focus left on the body when a row leaves while its name holds it .................................. "…its name holds…"
describe('a row at rest and opened (wave 231 review fix round, F1 and F4)', () => {
  const worker: FleetSession = fleetSession({
    id: 'worker-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'ws-a', workdir: '/work/project-a-ws',
    name: 'worker-a', model: 'model-x', effort: 'high', status: 'idle', bucket: 'idle',
  });
  const INFERRED = lease({
    leaseId: '0b0c3f8e-5d55-4c1e-9a77-2f1d8c3e4b01', sourceKind: 'raw', adminRecord: 'agent-r1',
    canonicalPath: '/work/project-a/.claude/worktrees/agent-r1', disposition: 'ephemeral', expiresAt: null, via: 'worker-a',
    firstObservedAt: '2026-10-26T10:01:00.000Z',
  });
  const KEPT = lease({
    leaseId: '0b0c3f8e-5d55-4c1e-9a77-2f1d8c3e4b02', adminRecord: 'agent-k1', canonicalPath: '/work/project-a/.claude/worktrees/agent-k1',
    disposition: 'retained', expiresAt: '2027-02-01T12:00:00.000Z', via: 'worker-a', firstObservedAt: '2026-10-26T10:02:00.000Z',
  });
  const PLAIN = lease({
    leaseId: '0b0c3f8e-5d55-4c1e-9a77-2f1d8c3e4b03', adminRecord: 'agent-p1', canonicalPath: '/work/project-a/.claude/worktrees/agent-p1',
    disposition: 'ephemeral', expiresAt: null, firstObservedAt: '2026-10-26T10:03:00.000Z',
  });
  /** `who`'s own view, holding `leases` as the session screen reads them, at `now` (a later fleet frame is a later `now`). */
  const viewOf = (who: FleetSession, leases = [INFERRED, KEPT, PLAIN], now = NOW): SessionHeaderView => {
    const w = readDelegation(frame({ leases }));
    const key = worktreeSidesKey(who.id, w, [coord, worker]);
    return sessionHeaderView({
      session: who, status: 'idle', statusUpdatedAt: null, now, finePointer: true, repo: null, programme: null, queuedField: null,
      facts: sessionFacts({ session: who, now, worktrees: worktreesOf(w.leases, key) }),
      fallback: { title: who.id, crumb: 'project-a', wrapper: 'lane-a' },
    });
  };
  const cardOf = (view: SessionHeaderView) => <section id="overview"><OverviewSections view={view} strips={false} /></section>;
  const rowNamed = (name: string): HTMLElement => rows().find((r) => r.querySelector('.sess-worktree-name')?.textContent === name)!;
  const marksOf = (row: HTMLElement): string[] => [...row.querySelectorAll('.sess-worktree-mark')].map((m) => m.textContent ?? '');
  const nameOf = (row: HTMLElement): HTMLElement => row.querySelector<HTMLElement>('.sess-worktree-name')!;
  const detailsOf = (row: HTMLElement): HTMLElement => document.getElementById(nameOf(row).getAttribute('aria-controls') ?? '')!;

  it('at rest, after the short name and small: `inferred` for an inferred link, until when a kept one is kept; nothing else', () => {
    render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    expect(marksOf(rowNamed('agent-r1'))).toEqual(['inferred']);
    expect(marksOf(rowNamed('agent-k1'))).toEqual(['kept until 1 Feb']);
    expect(marksOf(rowNamed('agent-p1'))).toEqual([]);
    // Right after the name, as words (D-6999), drawn for the eye: the row's own words say them to a screen reader, once. In
    // the markup the row's details sit between the two (F4, wave 232: read straight after the name when opened), hidden at
    // rest and drawn on the row's last line by the stylesheet's `order`, so on screen the mark follows the name.
    const mark = rowNamed('agent-r1').querySelector('.sess-worktree-mark')!;
    expect(mark.previousElementSibling).toBe(detailsOf(rowNamed('agent-r1')));
    expect(detailsOf(rowNamed('agent-r1')).previousElementSibling).toBe(nameOf(rowNamed('agent-r1')));
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    expect(rowNamed('agent-k1').getAttribute('aria-label')).toContain('worktree kept until 1 Feb');
  });

  // Review 4902 F2 (wave 232): every kept fixture above carries a date. A kept worktree with none draws the disposition's own
  // word at rest. MUTANT: `worktreeRestMarks`' `exp === null ? DISPOSITION_WORD[d] ?? '' : …` → `exp === null ? '' : …`.
  it('at rest, a kept worktree with no date read draws the disposition\'s own word', () => {
    const UNDATED = lease({
      leaseId: '0b0c3f8e-5d55-4c1e-9a77-2f1d8c3e4b04', adminRecord: 'agent-u1', canonicalPath: '/work/project-a/.claude/worktrees/agent-u1',
      disposition: 'adopted', expiresAt: null, via: 'worker-a', firstObservedAt: '2026-10-26T10:04:00.000Z',
    });
    render(cardOf(viewOf(coord, [UNDATED])));
    fireEvent.click(foldButton());
    expect(marksOf(rowNamed('agent-u1'))).toEqual(['worktree kept']);
  });

  // Review 4902 F3 (wave 232): on the Tab path the name button is all a screen reader announces, so it is described by the
  // row's marks (a description may point at `aria-hidden` content, so nothing is read twice in browse order). A row with no
  // mark has no description.
  it('the name button is described by the row\'s marks, so the Tab path hears `inferred` and until when it is kept', () => {
    render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    expect(nameOf(rowNamed('agent-r1'))).toHaveAccessibleDescription('inferred');
    expect(nameOf(rowNamed('agent-k1'))).toHaveAccessibleDescription('kept until 1 Feb');
    expect(nameOf(rowNamed('agent-p1')).hasAttribute('aria-describedby')).toBe(false);
    for (const id of (nameOf(rowNamed('agent-r1')).getAttribute('aria-describedby') ?? '').split(' ')) {
      expect(rowNamed('agent-r1').contains(document.getElementById(id)), `${id} is the row's own mark`).toBe(true);
    }
  });

  // Review 4902 F4 (wave 232): opened, the details come straight after the name button in reading order, so Enter then
  // read-on says them before the row's controls; the stylesheet keeps them drawn on their own last line (`order`).
  it('opened, the details follow the name button in reading order, before the controls', () => {
    render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    const row = rowNamed('agent-k1');
    fireEvent.click(nameOf(row));
    expect(nameOf(row).nextElementSibling).toBe(detailsOf(row));
    const controls = row.querySelector('.proj-work-controls');
    expect(controls, 'CONTROL: the kept row has controls').not.toBeNull();
    expect(detailsOf(row).compareDocumentPosition(controls!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the name is a button: a click, Enter or Space opens every word of the row below it, each chip explained, and closes it again', async () => {
    render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    const row = rowNamed('agent-r1');
    const name = nameOf(row);
    expect(name.tagName).toBe('BUTTON');
    expect(name.getAttribute('type')).toBe('button');
    expect(name.getAttribute('aria-expanded')).toBe('false');
    expect(detailsOf(row).hidden, 'closed at rest').toBe(true);
    expect(detailsOf(row).textContent).toBe('');
    fireEvent.click(name);
    expect(name.getAttribute('aria-expanded')).toBe('true');
    const details = detailsOf(row);
    expect(details.hidden).toBe(false);
    expect(row.contains(details), 'below the row, in it').toBe(true);
    const lines = [...details.querySelectorAll('.sess-worktree-detail')].map((d) => d.textContent);
    expect(lines).toEqual([
      'worktree', '/work/project-a/.claude/worktrees/agent-r1', 'via worker-a',
      'inferred: linked by the worktree listing taken before and after Bash call toolu_test_0001, with no other session\'s '
        + 'listing overlapping it; no upstream id confirms it, and nothing acts on it automatically',
      'Bash call …est_0001: the Bash call that created this worktree: toolu_test_0001',
    ]);
    // The same control closes it, by a click, and the keyboard opens and closes it too.
    fireEvent.click(name);
    expect(name.getAttribute('aria-expanded')).toBe('false');
    expect(detailsOf(row).hidden).toBe(true);
    name.focus();
    await userEvent.keyboard('{Enter}');
    expect(name.getAttribute('aria-expanded')).toBe('true');
    await userEvent.keyboard(' ');
    expect(name.getAttribute('aria-expanded')).toBe('false');
    // A kept row's details say its disposition with its date.
    fireEvent.click(nameOf(rowNamed('agent-k1')));
    expect(detailsOf(rowNamed('agent-k1')).textContent).toContain('worktree kept until 1 Feb');
  });

  it('its hover text says the chips\' explanations too: the full Bash call id and how the link was inferred', () => {
    render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    const title = rowNamed('agent-r1').getAttribute('title') ?? '';
    expect(title).toContain('Bash call toolu_test_0001');
    expect(title).toContain('the Bash call that created this worktree: toolu_test_0001');
    expect(title).toContain('nothing acts on it automatically');
  });

  it('a row opened on one session is closed on another session\'s card', () => {
    const r = render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    fireEvent.click(nameOf(rowNamed('agent-k1')));
    expect(nameOf(rowNamed('agent-k1')).getAttribute('aria-expanded')).toBe('true');
    // The worker's own card lists the same worktree (`via`): the row is the same row, closed.
    r.rerender(cardOf(viewOf(worker)));
    expect(rows().map((row) => nameOf(row).textContent)).toContain('agent-k1');
    expect(nameOf(rowNamed('agent-k1')).getAttribute('aria-expanded')).toBe('false');
    expect(detailsOf(rowNamed('agent-k1')).hidden).toBe(true);
  });

  // Review 4902 F1 (wave 232): the control for the case above. The same session's card, drawn again from a later fleet frame
  // (a new `now`), keeps the opened row open. MUTANT: `WorktreesSection`'s `<SessionWorktrees` → `<SessionWorktrees
  // key={details.facts.now}` (a remount on every frame), which closed a phone's opened row at the next frame unseen.
  it('a row opened on a session stays open when the same session\'s card is drawn again from a later frame', () => {
    const r = render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    fireEvent.click(nameOf(rowNamed('agent-k1')));
    expect(nameOf(rowNamed('agent-k1')).getAttribute('aria-expanded')).toBe('true');
    r.rerender(cardOf(viewOf(coord, [INFERRED, KEPT, PLAIN], NOW + 60_000)));
    expect(nameOf(rowNamed('agent-k1')).getAttribute('aria-expanded')).toBe('true');
    expect(detailsOf(rowNamed('agent-k1')).hidden).toBe(false);
  });

  it('a row that leaves while its name holds the focus hands it to the section\'s heading, never the body', () => {
    const r = render(cardOf(viewOf(coord)));
    fireEvent.click(foldButton());
    nameOf(rowNamed('agent-p1')).focus();
    r.rerender(cardOf(viewOf(coord, [INFERRED, KEPT])));
    expect(rows()).toHaveLength(2);
    expect(document.activeElement).toBe(foldButton());
  });
});

describe('the short name (wave 231)', () => {
  it('is the last part of the path, whatever its trailing slash', () => {
    expect(worktreeShortName('/work/project-a/.claude/worktrees/agent-a1')).toBe('agent-a1');
    expect(worktreeShortName('/work/project-a/.claude/worktrees/agent-a1/')).toBe('agent-a1');
    expect(worktreeShortName('agent-a1')).toBe('agent-a1');
    expect(worktreeShortName('/')).toBe('/');
    expect(worktreeShortName('')).toBe('');
  });
});

describe('its stylesheet (wave 231)', () => {
  const css = readFileSync(path.join(import.meta.dirname, '..', 'src', 'inspector', 'overview.css'), 'utf8');
  const rule = (sel: string): string => {
    const at = css.indexOf(`${sel} {`);
    expect(at, `a rule for ${sel}`).toBeGreaterThanOrEqual(0);
    return css.slice(at, css.indexOf('}', at));
  };
  it('cuts the short name with an ellipsis, on one line, inside the row, never below eight characters', () => {
    const r = rule('.overview .sess-worktree .sess-worktree-name');
    for (const d of ['overflow: hidden', 'text-overflow: ellipsis', 'white-space: nowrap', 'min-width: min(8ch, 100%)']) {
      expect(r).toContain(d);
    }
    // The controls stay at the row's end when they drop under the name.
    expect(rule('.overview .sess-worktree .proj-work-controls')).toContain('margin-inline-start: auto');
  });
  it('keeps a phone\'s small controls at the tap floor by their hit area', () => {
    const coarse = css.slice(css.indexOf('@media (pointer: coarse)'));
    expect(coarse).toMatch(/\.overview \.sess-worktree \.proj-work-controls button[^{]*\{[^}]*min-height: var\(--tap-min\)/);
    // The name's button too (fix round F1).
    expect(coarse).toMatch(/\.overview \.sess-worktree \.sess-worktree-name[^{]*\{[^}]*min-height: var\(--tap-min\)/);
  });
  it('keeps the controls\' empty live regions in the accessibility tree: collapsed out of flow, never display none (F2)', () => {
    // Every rule that names the controls' alert or status region, in the card's stylesheet.
    const rules = [...css.matchAll(/([^{}]*\[role='(?:alert|status)'\][^{}]*)\{([^}]*)\}/g)];
    expect(rules.length, 'a rule collapses them').toBeGreaterThan(0);
    for (const [, selector, body] of rules) {
      expect(body, selector).not.toMatch(/display:\s*none|visibility:\s*hidden/);
    }
    const collapse = rules.find(([, selector]) => selector!.includes(".proj-work-controls [role='alert']:empty"))!;
    for (const d of ['position: absolute', 'width: 0', 'height: 0', 'overflow: hidden']) expect(collapse[2]).toContain(d);
    expect(collapse[1]).toContain(".proj-work-controls [role='status']:empty");
    // Their containing block is the row, wherever the card is drawn (A1).
    expect(rule('.overview .sess-worktree')).toContain('position: relative');
  });
  // Review 4902 F4 and F10 (wave 232).
  it('draws the opened details on the row\'s last line though they follow the name in the markup (F4)', () => {
    expect(rule('.overview .sess-worktree .sess-worktree-details:not([hidden])')).toMatch(/order:\s*1/);
  });
  it('lets a long mark shrink and wrap inside the row, never past it sideways (F10)', () => {
    const r = rule('.overview .sess-worktree .sess-worktree-mark');
    for (const d of ['flex: 0 1 auto', 'min-width: 0', 'overflow-wrap: anywhere']) expect(r).toContain(d);
    expect(r).not.toContain('flex: none');
  });
});
