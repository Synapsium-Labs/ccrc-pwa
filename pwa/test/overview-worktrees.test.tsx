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
    // The acts sit at the row's end, the same controls, the same names.
    expect(row.lastElementChild?.classList.contains('proj-work-controls')).toBe(true);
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
  });
});
