// EVERY ACT THE ⋯ MENU HELD HAS A HOME (desktop polish wave 232; spec 2026-11-29 §2.8, the operator's approval of 2026-12-03,
// item 897). The header's ⋯ menu is removed at every width; each act it offered lives on, by its command id, where
// `SESSION_ACT_HOMES` says: the Session section's model and effort chips, the Overview section's Docs and History doors and
// its Browser tools switch, its closing rows (Move to another account, Renew now, Archive or Restore), and the header's
// Terminal door. This census renders the header and the card's sections together (`SessionHeaderHost`), for sessions that
// between them reach every act `sessionMenu` can offer, and finds each act's control in its home and nowhere else.
//
// RED FIRST on main: no `SESSION_ACT_HOMES`; and with the census reading main's homes, the closing acts had no control in
// the card (they were the menu's only), the switch was a door, and the header drew a More door.
//
// MUTANTS (each on a scratch copy, this suite alone; the task note's table):
//   an act dropped from `OVERVIEW_ACT_IDS` (its row gone) ....... "…every act it offers has a control in its home…"
//   the More keycap put back in the header ...................... "the header draws no More door…"
//   Archive's danger class dropped ............................... "…Archive in the danger tone…"
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import type { FleetSession } from '../../shared/api';
import { SESSION_COMMANDS } from '../src/command/commands';
import { api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { useFleetStore } from '../src/stores/fleet';
import { SESSION_ACT_HOMES, OVERVIEW_ACT_IDS, type SessionActHome } from '../src/inspector/overviewWords';
import { sessionMenu } from '../src/session/sessionMenu';
import { fleetSession } from './fleetFixture';
import { SessionHeaderHost, type HeaderHostProps } from './sessionHost';

const FAULT = { at: 1, text: 'tmux socket gone' };
const FAULT_TITLE = 'tmux unreachable — tmux socket gone';

/** Sessions that between them reach every act: a live main checkout, a live workspace, a coordinator (Renew now), a
 *  workspace put away (Restore in Archive's place), and a live one under a substrate fault (Move and Archive refused). */
const SESSIONS: readonly (readonly [string, FleetSession])[] = [
  ['a live main checkout', fleetSession({ id: 'lane-a-project-a', project: 'project-a', model: 'model-x', effort: 'high' })],
  ['a live workspace', fleetSession({ id: 'lane-a-project-a-ws-a', project: 'project-a', workspace: 'ws-a', model: 'model-x' })],
  ['a coordinator', fleetSession({ id: 'lane-a-project-a-coord', project: 'project-a', role: 'coordinator' })],
  ['a workspace put away', fleetSession({ id: 'lane-a-project-a-ws-b', project: 'project-a', workspace: 'ws-b', archivedAt: 9 })],
  ['a live session under a fault', fleetSession({ id: 'lane-a-project-a-f', project: 'project-a', substrate: FAULT })],
];

const props = (session: FleetSession, over: Partial<HeaderHostProps> = {}): HeaderHostProps => ({
  session, status: 'idle', statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn(),
  onOpenTerminal: vi.fn(), onChangeModel: vi.fn(), onChangeEffort: vi.fn(), onMoveAccount: vi.fn(), onArchive: vi.fn(),
  onRestore: vi.fn(), onOpenHistory: vi.fn(), onReapWorkspace: vi.fn(), card: true, ...over,
});

/** Each home, as the page draws it. */
const HOME_OF: Readonly<Record<SessionActHome, string>> = {
  'session-chips': '[data-section="session"]',
  'overview-door': '[data-section="overview"]',
  'overview-switch': '[data-section="overview"]',
  'overview-act': '[data-section="overview"]',
  'header-door': '.chat-head',
};

const overview = (): HTMLElement => document.querySelector<HTMLElement>('[data-section="overview"]')!;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('every act the ⋯ menu held has a home (wave 232)', () => {
  for (const [name, session] of SESSIONS) {
    it(`${name}: every act it offers has a control in its home, and none anywhere else`, () => {
      render(<SessionHeaderHost {...props(session)} />);
      const offered = sessionMenu(session);
      expect(offered.length, 'CONTROL: the session offers acts').toBeGreaterThan(0);
      for (const entry of offered) {
        const home = SESSION_ACT_HOMES[entry.id];
        const container = document.querySelector<HTMLElement>(HOME_OF[home]);
        expect(container, `${entry.id}: its home ${home} is drawn`).not.toBeNull();
        const controls = [...document.querySelectorAll<HTMLElement>(`[data-command="${entry.id}"]`)];
        expect(controls.length, `${entry.id}: one control`).toBe(1);
        expect(container!.contains(controls[0]!), `${entry.id}: in its home, ${home}`).toBe(true);
        if (home === 'overview-switch') expect(controls[0]!.getAttribute('role'), `${entry.id}: a switch`).toBe('switch');
        // Its gate and its refusal words, as the menu had them.
        // The Docs row is a link (as the menu's Docs item was), which has no disabled state; the menu offers it enabled.
        const disabled = controls[0] instanceof HTMLButtonElement ? controls[0].disabled : false;
        expect(disabled, `${entry.id}: enabled as the menu offered it`).toBe(!entry.enabled);
        if (entry.title !== undefined) expect(controls[0]!.getAttribute('title'), `${entry.id}: its refusal words`).toBe(entry.title);
      }
    });
  }

  it('every act sessionMenu can name is reached by one of the sessions above', () => {
    const reached = new Set(SESSIONS.flatMap(([, s]) => sessionMenu(s).map((e) => e.id)));
    expect([...reached].sort()).toEqual(Object.keys(SESSION_ACT_HOMES).sort());
  });

  // The menu's PR entry left it in wave 229 for the card's Pull requests section, which wave 232 removed (spec §2.8, the
  // operator's ruling of 2026-12-04). Its home is now the command palette alone: "Open the pull request" is offered there and
  // opens the PR sheet, and no control in the header or the card runs it, even for a workspace with an open, numbered PR.
  it('Open the pull request lives in the command palette alone, and opens the PR sheet from there', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { status: 200 })));
    const ID = 'lane-a-project-a-ws-pr';
    const session = fleetSession({
      id: ID, project: 'project-a', workspace: 'ws-pr', model: 'model-x',
      pr: { phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
        checkedAt: 1, mergedAt: null, retryAt: null },
    });
    act(() => {
      useFleetStore.setState({ sessions: [session] });
      navigate(`/s/${ID}`);
    });
    try {
      render(<SessionHeaderHost {...props(session)} />);
      expect(overview(), 'CONTROL: the card is drawn').not.toBeNull();
      expect(document.querySelector('[data-command="session-pr"]'), 'no PR door in the header or the card').toBeNull();
      expect(document.querySelector('[data-section="pr"]'), 'no PR section').toBeNull();
      expect(SESSION_COMMANDS.find((c) => c.id === 'session-pr')?.title).toBe('Open the pull request');
      fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
      const option = screen.getAllByRole('option').find((o) => (o.textContent ?? '').includes('Open the pull request'));
      expect(option, 'the palette offers it').toBeDefined();
      fireEvent.click(option!);
      // The PR sheet is titled by the workspace it reads.
      expect(await screen.findByRole('dialog', { name: /ws-pr/ }), 'the PR sheet opens').toBeInTheDocument();
    } finally {
      act(() => {
        useFleetStore.setState({ sessions: [] });
        navigate('/');
      });
      vi.unstubAllGlobals();
    }
  });
});

describe('the header draws no More door (wave 232)', () => {
  it('no ⋯ button, no More name, no menu sheet: Terminal is the header\'s one door here, named', () => {
    render(<SessionHeaderHost {...props(SESSIONS[0]![1])} />);
    const head = document.querySelector<HTMLElement>('.chat-head')!;
    expect(head.querySelector('.keycap--more')).toBeNull();
    expect(within(head).queryByRole('button', { name: 'More' })).toBeNull();
    expect(screen.queryByText('⋯')).toBeNull();
    const group = within(head).getByRole('group', { name: 'Session actions' });
    expect([...group.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Terminal']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the Overview section\'s closing rows (wave 232)', () => {
  const rowIds = (): string[] => [...overview().querySelectorAll<HTMLElement>('li [data-command]')].map((b) => b.getAttribute('data-command')!);

  it('come after the doors and the switch, in the menu\'s order, each with an icon and its label', () => {
    render(<SessionHeaderHost {...props(SESSIONS[2]![1])} />);
    expect(rowIds()).toEqual(['session-docs', 'open-history', 'session-browser', 'session-swap', 'session-renew', 'session-archive']);
    for (const id of ['session-swap', 'session-renew', 'session-archive']) {
      const row = overview().querySelector<HTMLElement>(`[data-command="${id}"]`)!;
      expect(row.querySelector('svg'), `${id}: an icon`).not.toBeNull();
    }
    expect(within(overview()).getByRole('button', { name: 'Move to another account' })).toBeInTheDocument();
    expect(within(overview()).getByRole('button', { name: 'Renew now' })).toBeInTheDocument();
    expect(within(overview()).getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(OVERVIEW_ACT_IDS.filter((id) => rowIds().includes(id))).toEqual(['session-swap', 'session-renew', 'session-archive']);
  });

  it('Archive in the danger tone, behind its confirmation: the row opens the archive flow, and Move the swap flow', () => {
    const p = props(SESSIONS[1]![1]);
    render(<SessionHeaderHost {...p} />);
    const archive = within(overview()).getByRole('button', { name: 'Archive' });
    expect(archive).toHaveClass('insp-link--danger');
    expect(within(overview()).getByRole('button', { name: 'Move to another account' })).not.toHaveClass('insp-link--danger');
    fireEvent.click(archive);
    expect(p.onArchive).toHaveBeenCalledTimes(1);
    fireEvent.click(within(overview()).getByRole('button', { name: 'Move to another account' }));
    expect(p.onMoveAccount).toHaveBeenCalledTimes(1);
  });

  it('a session put away offers Restore in Archive\'s place, ungated for a workspace, and it restores', () => {
    const p = props(SESSIONS[3]![1]);
    render(<SessionHeaderHost {...p} />);
    expect(within(overview()).queryByRole('button', { name: 'Archive' })).toBeNull();
    const restore = within(overview()).getByRole('button', { name: 'Restore' });
    expect(restore).not.toHaveClass('insp-link--danger');
    fireEvent.click(restore);
    expect(p.onRestore).toHaveBeenCalledTimes(1);
  });

  it('under a substrate fault Move and Archive refuse, disabled with the fault\'s words, and a press does nothing', () => {
    const p = props(SESSIONS[4]![1]);
    render(<SessionHeaderHost {...p} />);
    for (const name of ['Move to another account', 'Archive']) {
      const row = within(overview()).getByRole('button', { name });
      expect(row).toBeDisabled();
      expect(row).toHaveAttribute('title', FAULT_TITLE);
    }
    window.dispatchEvent(new CustomEvent('ccrc:command', { detail: 'session-archive' }));
    expect(p.onArchive).not.toHaveBeenCalled();
  });

  it('Renew now is a coordinator\'s only, and its row queues the request with no confirmation', async () => {
    const spy = vi.spyOn(api, 'renewNow').mockResolvedValue({ ok: true, id: 1, shadow: false });
    render(<><ToastHost /><SessionHeaderHost {...props(SESSIONS[2]![1])} /></>);
    fireEvent.click(within(overview()).getByRole('button', { name: 'Renew now' }));
    expect(spy).toHaveBeenCalledWith('lane-a-project-a-coord');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Renew now recorded: the renewal starts once the session is drained.')).toBeInTheDocument();
    cleanup();
    render(<SessionHeaderHost {...props(SESSIONS[1]![1])} />);
    expect(within(overview()).queryByRole('button', { name: 'Renew now' })).toBeNull();
  });
});
