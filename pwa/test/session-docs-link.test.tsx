// Docs W5 part 1, Task 11: a session's link into Docs (design 2026-10-01 section 4.8; M4.L2). `sessionDocsHref` is
// the one builder: the actions sheet's row and the session's Docs act both call it (the session menu's item until desktop
// polish wave 232, the overview card's Docs row since, through `sessionMenu`), and each navigates to exactly the href it built. The branch is the one the session's worktree holds NOW (`s.branch`), never the workspace slug;
// a branch outside the bare grammar, or none, links the default view, and the string `null` never reaches a URL; a
// project outside the project grammar renders no row; the project is `s.project`, never the card the session renders
// on. Placeholders only: projects `demo`, `a`, `b`; branches `main`, `feat/renamed`; workspace `ws-old`.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { FleetSession } from '../../shared/api';
import { sessionBranchRef, sessionDocsHref } from '../src/docs/docsLinks';
import { SessionActionsSheet } from '../src/fleet/SessionActionsSheet';
import { sessionMenu } from '../src/session/sessionMenu';
import { SessionHeaderHost, type HeaderHostProps } from './sessionHost';
import { fleetSession } from './fleetFixture';

const s = (over: Partial<FleetSession> = {}): FleetSession => fleetSession({
  id: 'lane-a-demo', wrapper: 'lane-a', home: 'lane-a', project: 'demo',
  workdir: '/repo/wt/ws-old', workspace: 'ws-old', branch: 'feat/renamed', ...over,
});

const headerProps = (session: FleetSession): HeaderHostProps => ({
  session, status: 'idle', statusUpdatedAt: null,
  onInterrupt: vi.fn(), onOpenTerminal: vi.fn(), onBack: vi.fn(), onChangeModel: vi.fn(), onChangeEffort: vi.fn(),
  onMoveAccount: vi.fn(), onArchive: vi.fn(), onRestore: vi.fn(), onOpenHistory: vi.fn(), onReapWorkspace: vi.fn(),
  roster: [],
});

const here = (): string => location.pathname + location.search;

/** The overview card's Overview section, and its Docs row. */
const overview = (): HTMLElement => document.querySelector<HTMLElement>('[data-section="overview"]')!;
const cardRow = (): HTMLElement => within(overview()).getByRole('link', { name: 'Docs' });

beforeEach(() => {
  // The sheet mounts SwapSheet, which once polled `/api/accounts` while open (it reads the fleet store since C8,
  // D-6440): any read of the route still gets an empty roster.
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (String(input).includes('/api/accounts')
    ? new Response(JSON.stringify({ accounts: [], projected: null, roster: [] }),
      { status: 200, headers: { 'content-type': 'application/json' } })
    : new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

/** The actions sheet's Docs row for `session`, clicked; answers where it navigated and what `onClose` saw. */
function viaSheet(session: FleetSession): { href: string; closedAt: string | null } {
  let closedAt: string | null = null;
  render(<SessionActionsSheet session={session} open onClose={() => { closedAt = here(); }} onReap={() => {}} />);
  const row = document.querySelector<HTMLAnchorElement>('.docs-session-row');
  expect(row, 'the sheet has a Docs row').not.toBeNull();
  fireEvent.click(row!);
  const href = here();
  cleanup();
  history.replaceState(null, '', '/');
  return { href, closedAt };
}

/** The overview card's Docs row for `session` (the session menu's Docs item until desktop polish wave 232), clicked;
 *  answers where it navigated. */
function viaMenu(session: FleetSession): string {
  render(<SessionHeaderHost {...headerProps(session)} card />);
  fireEvent.click(cardRow());
  const href = here();
  cleanup();
  history.replaceState(null, '', '/');
  return href;
}

describe('sessionDocsHref (spec 4.8, M4.L2)', () => {
  it('links the branch the worktree holds now, written verbatim, never the workspace slug', () => {
    expect(sessionDocsHref(s({ workspace: 'ws-old', branch: 'feat/renamed' })))
      .toEqual({ href: '/docs/demo?ref=feat/renamed', label: 'Docs on feat/renamed', branch: 'feat/renamed' });
  });

  it('links the default view when the session reports no branch', () => {
    expect(sessionDocsHref(s({ branch: null })))
      .toEqual({ href: '/docs/demo', label: 'Docs, default branch', branch: null });
  });

  it.each(['HEAD', 'refs/heads/main', 'a..b', 'x y', 'main.lock'])(
    'links the default view for a branch outside the bare grammar: %j', (branch) => {
      expect(sessionDocsHref(s({ branch })))
        .toEqual({ href: '/docs/demo', label: 'Docs, default branch', branch: null });
    });

  it.each(['', '.hidden', '../x', 'a b'])('renders no link for a project outside the project grammar: %j', (project) => {
    expect(sessionDocsHref(s({ project }))).toBeNull();
  });

  it('reads the session’s own project, never the card it renders on', () => {
    expect(sessionDocsHref(s({ project: 'a', boardProject: 'b', branch: 'main' }))?.href).toBe('/docs/a?ref=main');
  });

  it('never writes the string null into a URL', () => {
    for (const session of [s(), s({ branch: null }), s({ branch: 'HEAD' }), s({ workspace: null, branch: null })]) {
      const link = sessionDocsHref(session);
      expect(link).not.toBeNull();
      expect(link!.href).not.toContain('null');
    }
  });
});

// Chat reading Task L (D-8062, R12): chat's document links ask the same rule for the session's branch.
describe('sessionBranchRef (chat reading Task L, D-8062)', () => {
  it('a branch in the bare grammar is a bare ref', () => {
    expect(sessionBranchRef('feat/renamed')).toEqual({ kind: 'bare', name: 'feat/renamed' });
    expect(sessionBranchRef('ws/one')).toEqual({ kind: 'bare', name: 'ws/one' });
  });

  it.each([null, 'HEAD', 'refs/heads/main', 'a..b', 'x y', 'main.lock'])(
    'sessionBranchRef refuses a branch outside the bare grammar: %j', (branch) => {
      expect(sessionBranchRef(branch)).toBeNull();
    });
});

describe('the actions sheet’s Docs row (spec 4.8, M4.L2)', () => {
  it('is a btn-ghost link right after Restart, labelled with the branch, at its real address', () => {
    render(<SessionActionsSheet session={s()} open onClose={() => {}} onReap={() => {}} />);
    const row = screen.getByRole('link', { name: 'Docs on feat/renamed' });
    expect(row).toHaveClass('btn-ghost', 'docs-session-row');
    expect(row).toHaveAttribute('href', '/docs/demo?ref=feat/renamed');
    // The row is a link since desktop polish wave 174 (an anchor wearing the ghost button), among the sheet's buttons.
    const buttons = [...document.querySelectorAll('.sess-sheet > button, .sess-sheet > a')];
    const restart = buttons.findIndex((b) => b.textContent === 'Restart session');
    expect(restart).toBeGreaterThanOrEqual(0);
    expect(buttons.indexOf(row)).toBe(restart + 1);
  });

  it('closes the sheet, then navigates to exactly the href the builder made', () => {
    const { href, closedAt } = viaSheet(s());
    expect(closedAt, 'onClose ran before the navigation').toBe('/');
    expect(href).toBe('/docs/demo?ref=feat/renamed');
  });

  it('says Docs, default branch for a session with no branch', () => {
    render(<SessionActionsSheet session={s({ branch: null })} open onClose={() => {}} onReap={() => {}} />);
    expect(screen.getByRole('link', { name: 'Docs, default branch' })).toHaveClass('docs-session-row');
  });

  it('renders no row for a project outside the project grammar', () => {
    render(<SessionActionsSheet session={s({ project: '.hidden' })} open onClose={() => {}} onReap={() => {}} />);
    expect(screen.getByRole('button', { name: 'Restart session' })).toBeInTheDocument();
    expect(document.querySelector('.docs-session-row')).toBeNull();
  });
});

// The session menu's Docs item went with the ⋯ menu (desktop polish wave 232); the overview card's Docs row is the session's
// Docs door now, a link as the item was. The item's hint (the branch, or "default") is not carried: the card's Session
// section shows the branch on its own chip, and the row's address names it.
describe('the overview card’s Docs row (spec 4.8, M4.L2; wave 232)', () => {
  it('is a link named Docs at the session’s Docs address, for a branch or none', () => {
    render(<SessionHeaderHost {...headerProps(s())} card />);
    expect(cardRow()).toHaveAttribute('href', '/docs/demo?ref=feat/renamed');
    expect(cardRow()).toHaveClass('insp-link');
    cleanup();
    render(<SessionHeaderHost {...headerProps(s({ branch: null }))} card />);
    expect(cardRow()).toHaveAttribute('href', sessionDocsHref(s({ branch: null }))!.href);
  });

  it('navigates to exactly the href the builder made', () => {
    render(<SessionHeaderHost {...headerProps(s())} card />);
    fireEvent.click(cardRow());
    expect(here()).toBe('/docs/demo?ref=feat/renamed');
  });

  it('renders no row for a project outside the project grammar', () => {
    render(<SessionHeaderHost {...headerProps(s({ project: '.hidden' }))} card />);
    expect(within(overview()).getByRole('button', { name: 'History' })).toBeInTheDocument();
    expect(within(overview()).queryByRole('link', { name: 'Docs' })).toBeNull();
  });
});

describe('one builder for both surfaces (spec 4.8, M4.L2)', () => {
  it.each([
    ['a renamed workspace', s()],
    ['no branch', s({ branch: null })],
    ['a branch outside the bare grammar', s({ branch: 'HEAD' })],
    ['a session on another project’s card', s({ project: 'a', boardProject: 'b', branch: 'main' })],
  ])('the sheet row and the card’s Docs row go to the same href for %s', (_name, session) => {
    const want = sessionDocsHref(session)!.href;
    expect(viaSheet(session).href).toBe(want);
    expect(viaMenu(session)).toBe(want);
  });

  // A text scan over the two callers, NOT EXHAUSTIVE: it sees a Docs URL spelled in either file (a `/docs` string or
  // template, a `?ref=`, a call to `docsPageUrl` or `docsLocation`). It does not see a builder imported from a third
  // module under another name, or a URL assembled from pieces that never spell those; the behaviour cases above are
  // what pin the hrefs themselves.
  // The menu's caller moved with the menu (W2 Task S2d): `SessionFlows` builds the ⋯ menu now; its items to `sessionMenu.ts` (D-7573).
  it.each(['src/fleet/SessionActionsSheet.tsx', 'src/session/sessionMenu.ts'])(
    '%s calls sessionDocsHref and builds no Docs URL of its own', (rel) => {
      const text = readFileSync(path.join(import.meta.dirname, '..', rel), 'utf8');
      expect(text).toContain('sessionDocsHref(session)');
      expect(text).not.toMatch(/['"`]\/docs\b|\?ref=|\bdocsPageUrl\(|\bdocsLocation\(/);
    });
});

// T13 review 5-3 held Docs directly after History in the menu; `sessionMenu` keeps that order (the palette and the census
// read it), and the card's Overview section draws Docs first of its doors (spec §2.3, the card's own order).
describe('T13 review 5-3: the session’s acts list Docs directly after History', () => {
  it('in sessionMenu, Docs is History’s next entry; on the card, Docs leads the doors and History follows it', () => {
    const ids = sessionMenu(s()).map((e) => e.id);
    expect(ids.indexOf('session-docs')).toBe(ids.indexOf('open-history') + 1);
    render(<SessionHeaderHost {...headerProps(s())} card />);
    const docs = cardRow().closest('li')!;
    const history = within(overview()).getByRole('button', { name: 'History' }).closest('li')!;
    expect(docs.nextElementSibling).toBe(history);
  });
});
