// Delegation broker wave 5, PR10 (Task 5.10.2): a project card over one `delegation` frame, with `fetch` stubbed, for the
// worktree controls. Neither `pwa/test/project-card.test.tsx` nor the visibility release has these helpers, so the plan's
// three live here: `renderCard(world, { fetch })` draws the session's worktree rows over the frame, with the worktree
// section open; `worldWithLease(over)` is a world whose
// frame holds one worktree row (`delegationFixture`'s `lease`, a newer server's: it carries a disposition and an expiry,
// with `over` applied last, so a test can drop them); `okJson(body)` is a `Response` with status 200 and that JSON.
// `cardElement(world)` is the card itself, with the app's toast host, for a `rerender` to a changed frame.
// Neutral names only (`project-a`, `coord-a`, `worker-a`). A test that calls `renderCard` unstubs globals after itself.
//
// Since desktop polish wave 231 (spec 2026-11-29 §2.8) the rows are the overview card's Worktrees section's, not the Session
// section's details: `cardElement` draws that section inside an overview card (`#overview`, the focus's last resort), its
// fold opened first (it is folded by default).
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { ToastHost } from '@overlord/ui';
import type { DelegationLeaseWire, DelegationProjectionWire, FleetSession } from '../../shared/api';
import { WorktreesSection } from '../src/inspector/WorktreesSection';
import { setSectionFolded } from '../src/inspector/sectionFold';
import { readDelegation } from '../src/fleet/delegationWords';
import { sessionFacts } from '../src/fleet/sessionFacts';
import { worktreeSidesKey, worktreesOf } from '../src/fleet/sessionWorktrees';
import { sessionHeaderView } from '../src/session/sessionHeaderView';
import { fleetSession } from './fleetFixture';
import { frame, lease } from './delegationFixture';

/** A worktree id the doors accept: a lease id is a UUID. */
export const LEASE_ID = '0b0c3f8e-5d55-4c1e-9a77-2f1d8c3e4a10';
/** The card's clock in these tests: 2026-11-07, so a date in 2026 is drawn without its year. */
export const CARD_NOW = Date.parse('2026-11-07T09:00:00.000Z');

export const COORD_A: FleetSession = fleetSession({
  id: 'coord-a', project: 'project-a', workspace: null, workdir: '/work/project-a', name: 'coord-a',
});

export interface CardWorld { readonly frame: DelegationProjectionWire; readonly sessions: readonly FleetSession[]; readonly self?: string }

/** One worktree row under `coord-a`, as a newer server sends it. */
export function worldWithLease(over: Partial<DelegationLeaseWire> = {}, sessions: readonly FleetSession[] = [COORD_A]): CardWorld {
  return { frame: frame({ leases: [lease({ leaseId: LEASE_ID, disposition: 'ephemeral', expiresAt: null, ...over })] }), sessions, self: over.parentId ?? 'coord-a' };
}

/** A 200 whose body is `body`, as JSON. */
export const okJson = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export type CardFetch = (url: string, init?: RequestInit) => Response | Promise<Response>;

/** The overview card's Worktrees section for `world`'s own session (`self`, else `coord-a`), as the session screen draws it,
 *  with the app's toast host beside it. A `self` the list does not carry (an offline coordinator's own page) is drawn from a
 *  row of its own. */
export function cardElement(world: CardWorld): ReactElement {
  setSectionFolded('worktrees', false);
  const w = readDelegation(world.frame);
  const self = world.self ?? 'coord-a';
  const key = worktreeSidesKey(self, w, world.sessions);
  const session = world.sessions.find((s) => s.id === self) ?? fleetSession({ ...COORD_A, id: self, name: self });
  const view = sessionHeaderView({
    session, status: session.status, statusUpdatedAt: null, now: CARD_NOW, finePointer: true, repo: null, programme: null,
    queuedField: null, facts: sessionFacts({ session, now: CARD_NOW, worktrees: worktreesOf(w.leases, key) }),
    fallback: { title: self, crumb: 'project-a', wrapper: session.wrapper },
  });
  return <><section id="overview"><WorktreesSection view={view} /></section><ToastHost /></>;
}

/** The card over `world`, with `fetch` answering through `opts.fetch` (by default a 500, so a test that did not expect a
 *  call sees one fail). Re-render another world with `rerender(cardElement(next))`. */
export function renderCard(world: CardWorld, opts: { fetch?: CardFetch } = {}): RenderResult {
  const answer: CardFetch = opts.fetch ?? (() => okJson({ error: 'unexpected-call' }, 500));
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => answer(String(input), init)));
  return render(cardElement(world));
}
