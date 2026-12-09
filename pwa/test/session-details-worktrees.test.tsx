// Desktop polish C48 (D-8782): a session's own page lists its worktrees with the three controls the fleet list's row had, and
// each control posts what that row posted at `main`: Keep -> POST /api/leases/:lease/operator-retain {}, Attach to… ->
// POST /api/leases/:lease/resolve {action:'attach', parent}, Not delegated -> POST /api/leases/:lease/resolve {action:'foreign'}.
// The words and the refusals are `session-worktrees.test.tsx`'s; this file holds that the page DRAWS them for the right session.
// Since desktop polish wave 231 (spec 2026-11-29 §2.8) the overview card's Worktrees section draws them, and the Session
// section's details draw none.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastHost } from '@overlord/ui';
import { SessionDetails } from '../src/session/SessionDetails';
import { WorktreesSection } from '../src/inspector/WorktreesSection';
import { setSectionFolded } from '../src/inspector/sectionFold';
import { sessionFacts } from '../src/fleet/sessionFacts';
import { readDelegation } from '../src/fleet/delegationWords';
import { worktreeSidesKey, worktreesOf } from '../src/fleet/sessionWorktrees';
import { sessionHeaderView } from '../src/session/sessionHeaderView';
import { fleetSession } from './fleetFixture';
import { frame, lease } from './delegationFixture';
import { LEASE_ID, okJson } from './leaseCardFixture';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const coord = fleetSession({ id: 'coord-a', project: 'project-a', workspace: null, workdir: '/work/project-a', name: 'coord-a' });
const RAW = frame({ leases: [lease({ leaseId: LEASE_ID, sourceKind: 'raw', disposition: 'retained', expiresAt: null })] });
const factsOf = (self: typeof coord, others: (typeof coord)[], w = RAW) => {
  const d = readDelegation(w);
  const key = worktreeSidesKey(self.id, d, [self, ...others]);
  return sessionFacts({ session: self, now: Date.now(), worktrees: worktreesOf(d.leases, key) });
};
/** The overview card's Worktrees section for `self`, open (it is folded by default). */
const sectionOf = (self: typeof coord, others: (typeof coord)[], w = RAW) => {
  const facts = factsOf(self, others, w);
  const view = sessionHeaderView({
    session: self, status: self.status, statusUpdatedAt: null, now: facts.now, finePointer: true, repo: null, programme: null,
    queuedField: null, facts, fallback: { title: self.id, crumb: 'project-a', wrapper: self.wrapper },
  });
  return <><section id="overview"><WorktreesSection view={view} /></section><ToastHost /></>;
};
const open = (ui: ReturnType<typeof sectionOf>) => {
  setSectionFolded('worktrees', false);
  return render(ui);
};
const record = () => {
  const calls: { url: string; method: string | undefined; body: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body });
    return okJson({ ok: true, lease: LEASE_ID, generation: 2, disposition: 'retained', expiresAt: null, carrier: 'pending' });
  }));
  return calls;
};

describe('a session\'s page lists its worktrees with their controls (C48, D-8782; wave 231)', () => {
  it('the Worktrees section draws the lease row and its three controls', () => {
    open(sectionOf(coord, []));
    const row = document.querySelector<HTMLElement>('.sess-worktrees .sess-worktree')!;
    expect(row, 'the worktree row').not.toBeNull();
    expect(row.textContent).toContain('agent-a1');
    // The row's controls, in their own box: the row's name is a button too (wave 231 fix round, F1).
    expect([...row.querySelectorAll('.proj-work-controls button')].map((b) => b.textContent)).toEqual(['Keep worktree', 'Attach to…', 'Not delegated']);
  });

  it('the Session section\'s details draw no worktree (wave 231)', () => {
    render(<SessionDetails facts={factsOf(coord, [])} coordination={null} />);
    expect(document.querySelector('.sess-worktrees, .sess-worktree, .proj-work')).toBeNull();
    expect(screen.queryByRole('button', { name: /agent-a1/ })).toBeNull();
  });

  it('a raw lease whose session is listed live offers all three, and each posts what the fleet-list row posted', async () => {
    const calls = record();
    open(sectionOf(coord, []));
    const row = (): HTMLElement => document.querySelector<HTMLElement>('.sess-worktrees .sess-worktree')!;
    expect([...row().querySelectorAll('.proj-work-controls button')].map((b) => b.textContent)).toEqual(['Keep worktree', 'Attach to…', 'Not delegated']);
    await userEvent.click(screen.getByRole('button', { name: 'Keep worktree (agent-a1)' }));
    expect(calls).toEqual([{ url: expect.stringMatching(new RegExp(`/api/leases/${LEASE_ID}/operator-retain$`)), method: 'POST', body: {} }]);
    calls.length = 0;
    await userEvent.click(screen.getByRole('button', { name: 'Attach to… (agent-a1)' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Attach to coord-a' }));
    expect(calls).toEqual([{ url: expect.stringMatching(new RegExp(`/api/leases/${LEASE_ID}/resolve$`)), method: 'POST', body: { action: 'attach', parent: 'coord-a' } }]);
    calls.length = 0;
    await userEvent.click(screen.getByRole('button', { name: 'Not delegated (agent-a1)' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Not delegated' }));
    expect(calls).toEqual([{ url: expect.stringMatching(new RegExp(`/api/leases/${LEASE_ID}/resolve$`)), method: 'POST', body: { action: 'foreign' } }]);
  });

  it('an offline coordinator\'s lease shows on that coordinator\'s own page, which opens for a session the list does not carry', () => {
    const gone = fleetSession({ id: 'coord-gone', project: 'project-a', workspace: null, workdir: '/work/project-a-gone', name: 'coord-gone', archivedAt: 1_800_000_000_000 });
    const w = frame({ leases: [lease({ leaseId: LEASE_ID, parentId: 'coord-gone', group: 'offline-coordinator', sourceKind: 'raw', disposition: 'retained', expiresAt: null })] });
    open(sectionOf(gone, [coord], w));
    expect(document.querySelectorAll('.sess-worktrees .sess-worktree')).toHaveLength(1);
    // And not on another session's page.
    cleanup();
    open(sectionOf(coord, [gone], w));
    expect(document.querySelectorAll('.sess-worktrees .sess-worktree')).toHaveLength(0);
  });

  it('a session holding no worktree draws no section', () => {
    open(sectionOf(coord, [], frame({})));
    expect(document.querySelector('[data-section="worktrees"], .sess-worktrees')).toBeNull();
  });
});
