// W2 Task S7a (D-5471): the session header's view, extracted. `sessionHeaderView` is the one derivation of what the
// header shows; `SessionHeader` renders from it, and both skins' session chrome will (S7c, S12). These cases hold the
// view and the header to each other: the view lists every chip the header draws, in its order, and the header draws
// nothing the view does not list (a chip dropped from the view vanishes from the header, so a header that derives a
// chip itself again is red here).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { UNCHECKED_PR, type FleetSession, type RosterWire, type SessionStatus } from '../../shared/api';
import type { Coordination } from '../src/fleet/fleetTree';
import { sessionFacts } from '../src/fleet/sessionFacts';
import { sessionMenu } from '../src/session/sessionMenu';
import {
  deepLinkFallback, headerTickMs, sessionHeaderView, type HeaderChipKind, type SessionHeaderViewInput,
} from '../src/session/sessionHeaderView';
import { fleetSession } from './fleetFixture';
import { TEST_ROSTER } from './rosterFixture';
import { SessionHeaderHost, type HeaderHostProps } from './sessionHost';

// The header renders whatever the view returns; `drop` removes chip kinds from it, so a case can ask whether the
// header follows the view or derives the chip itself.
// `override` replaces the title or Stop's state the same way, so a header that derives either itself is red too.
const drop = vi.hoisted(() => ({
  kinds: new Set<string>(),
  override: {} as { title?: string; stop?: { shown: boolean; enabled: boolean } },
}));
vi.mock('../src/session/sessionHeaderView', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/session/sessionHeaderView')>();
  return {
    ...real,
    sessionHeaderView: (input: SessionHeaderViewInput) => {
      const v = real.sessionHeaderView(input);
      return { ...v, ...drop.override, chips: v.chips.filter((c) => !drop.kinds.has(c.kind)) };
    },
  };
});

afterEach(() => {
  cleanup();
  drop.kinds.clear();
  drop.override = {};
  vi.unstubAllGlobals();
});

const stubPointer = (fine: boolean): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('pointer: fine') ? fine : false,
    media: q, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, onchange: null,
    dispatchEvent: () => false,
  }));
};

const NOW = Date.now();

/** A workspace session that carries every chip the header can draw at once. */
const allChips = (): FleetSession => fleetSession({
  id: 'claude:demo-quiet-basin', project: 'demo', workspace: 'quiet-basin', name: 'tidy-up',
  model: 'model-x', effort: 'high', branch: 'feat/tidy',
  archivedAt: NOW - 60_000, pr: { ...UNCHECKED_PR, number: 7 },
  lastEnd: { at: NOW - 3 * 60_000, cause: 'oom' },
});

const COORDINATION: Coordination = {
  workingOn: 'other-project', coordinator: null, coordinatorId: null, coordinatorState: null, card: 'other-project',
  run: null,
};

const hostProps = (session: FleetSession, status: SessionStatus): HeaderHostProps => ({
  session, status, statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn(),
  onOpenTerminal: vi.fn(), onChangeModel: vi.fn(), onChangeEffort: vi.fn(), onMoveAccount: vi.fn(),
  onArchive: vi.fn(), onRestore: vi.fn(), onOpenHistory: vi.fn(), onReapWorkspace: vi.fn(),
  roster: TEST_ROSTER, repo: 'example/demo', coordination: COORDINATION,
  facts: sessionFacts({ session, now: NOW, roster: TEST_ROSTER }),
});

const viewOf = (p: HeaderHostProps, finePointer = false) => sessionHeaderView({ ...p, now: NOW, finePointer });

// Each chip kind, by the class the header already draws it with (no attribute added for the test).
const CHIP_SELECTORS: readonly (readonly [HeaderChipKind, string])[] = [
  ['coordination', '.chat-coord'],
  ['status', '.chat-status .status-line'],
  ['lane', '.chip--active'],
  ['restart', '.chip--restart'],
  ['repo', '.chip--repo'],
  ['archived', '.chip--archived'],
  ['model', '.metachip--model'],
  ['effort', '[data-command="session-effort"]'],
  ['branch', '.metachip--branch'],
  ['details', '.chat-facts'],
];

/** The chip kinds the rendered header shows, in document order. */
function renderedKinds(root: HTMLElement): HeaderChipKind[] {
  const all = root.querySelectorAll(CHIP_SELECTORS.map(([, sel]) => sel).join(', '));
  const out: HeaderChipKind[] = [];
  for (const el of Array.from(all)) {
    const kind = CHIP_SELECTORS.find(([, sel]) => el.matches(sel))?.[0];
    if (kind !== undefined && out[out.length - 1] !== kind) out.push(kind);
  }
  return out;
}

// Session overview card wave D: the header keeps one line (the status among the view's chips; the PR cap left the header
// and the view in desktop polish wave 229), and the overview card draws the rest from the same view (its Session section,
// then its Programme section's coordination line), so these cases render the header with the card beside it
// (`SessionHeaderHost`'s `card`) and hold both to the view.
const HEADER_KINDS: readonly HeaderChipKind[] = ['status'];

describe('sessionHeaderView (W2 Task S7a, D-5471)', () => {
  it('the view lists every chip the header and the overview card render: the header the status, the card the rest', () => {
    stubPointer(false);
    const p = { ...hostProps(allChips(), 'idle'), card: true };
    const kinds = viewOf(p).chips.map((c) => c.kind);
    // Step 0's measure: the all-chips fixture carries every kind the header can draw beside the status word.
    expect(kinds).toEqual([
      'coordination', 'status', 'lane', 'restart', 'repo', 'archived', 'model', 'effort', 'branch', 'details',
    ]);
    // In document order: the header's line, then the card's Session section, then its Programme section.
    const drawn = (): HeaderChipKind[] => [...HEADER_KINDS, ...kinds.filter((k) => k !== 'coordination' && !HEADER_KINDS.includes(k)), 'coordination'];
    const { container } = render(createElement(SessionHeaderHost, p));
    expect(renderedKinds(container.querySelector<HTMLElement>('.chat-head')!), 'the header').toEqual(HEADER_KINDS);
    expect(renderedKinds(container)).toEqual(drawn());
    cleanup();

    // Nothing is drawn that the view does not list: each chip dropped from the view is gone from the header and the card.
    for (const k of kinds) {
      drop.kinds.clear();
      drop.kinds.add(k);
      const { container: c } = render(createElement(SessionHeaderHost, p));
      expect(renderedKinds(c), `dropping ${k}`).toEqual(drawn().filter((x) => x !== k));
      cleanup();
    }
  });

  it('the view\'s words are the header\'s and the overview card\'s words', () => {
    stubPointer(false);
    const p = { ...hostProps(allChips(), 'idle'), card: true };
    const v = viewOf(p);
    const { container } = render(createElement(SessionHeaderHost, p));
    expect(container.querySelector('.chat-title')?.textContent).toBe(`${v.crumb ?? ''}${v.crumb === null ? '' : '›'}${v.title}`);
    for (const c of v.chips) {
      const sel = CHIP_SELECTORS.find(([k]) => k === c.kind)?.[1] ?? '';
      const el = container.querySelector(sel);
      if (c.kind === 'status') expect(el?.textContent).toBe(c.word);
      if (c.kind === 'lane' || c.kind === 'restart' || c.kind === 'repo' || c.kind === 'archived') {
        expect(el?.textContent).toBe(c.text);
      }
      // The archived chip draws `archived` and ` · merged #N` as two text runs, as main did: one joined run shapes the
      // glyphs a subpixel differently and moves every chip after it (measured in Chrome at 1280 and 1920).
      if (c.kind === 'archived') {
        const runs = Array.from(el?.childNodes ?? []).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent);
        expect(runs).toEqual(c.parts);
      }
      if (c.kind === 'model' || c.kind === 'effort' || c.kind === 'branch') {
        expect(el?.querySelector('.metachip-text')?.textContent).toBe(c.text);
      }
    }
  });

  // The ⋯ menu is gone (desktop polish wave 232): the view's acts are still `sessionMenu`'s, and each is drawn once, by its
  // command id, in the header or the card (where each lives is the acts census's, `SESSION_ACT_HOMES`).
  it('the view\'s acts are the menu\'s, each drawn once with its command id and its gate', () => {
    stubPointer(false);
    for (const session of [allChips(), fleetSession({ id: 'claude:demo', project: 'demo' })]) {
      const p = { ...hostProps(session, 'idle'), card: true };
      const v = viewOf(p);
      expect(v.menu).toEqual(sessionMenu(session));
      render(createElement(SessionHeaderHost, p));
      for (const m of v.menu) {
        const drawn = Array.from(document.querySelectorAll<HTMLButtonElement>(`[data-command="${m.id}"]`));
        expect(drawn.length, `${m.id} drawn once`).toBe(1);
        expect(!drawn[0]!.disabled, `${m.id} enabled as the menu says`).toBe(m.enabled);
      }
      cleanup();
    }
  });

  it('Stop\'s state follows busy', () => {
    const session = fleetSession({ id: 'claude:demo', project: 'demo', bucket: 'working', status: 'busy' });
    for (const [status, enabled] of [['busy', true], ['idle', false]] as const) {
      stubPointer(false);
      const p = hostProps(session, status);
      expect(viewOf(p).stop).toEqual({ shown: true, enabled });
      render(createElement(SessionHeaderHost, p));
      expect((screen.getByRole('button', { name: 'Esc (Stop)' }) as HTMLButtonElement).disabled).toBe(!enabled);
      cleanup();
    }
    // Where a physical Escape key exists the cap is absent, busy or not.
    stubPointer(true);
    const p = hostProps(session, 'busy');
    expect(viewOf(p, true).stop).toEqual({ shown: false, enabled: true });
    render(createElement(SessionHeaderHost, p));
    expect(screen.queryByRole('button', { name: 'Esc (Stop)' })).toBeNull();
  });

  it('the header draws the view\'s title and Stop, not its own', () => {
    stubPointer(false);
    const session = fleetSession({ id: 'claude:demo', project: 'demo', bucket: 'working', status: 'busy' });
    const p = hostProps(session, 'busy');
    drop.override = { title: 'sentinel-title', stop: { shown: true, enabled: false } };
    const { container } = render(createElement(SessionHeaderHost, p));
    expect(container.querySelector('.chat-title')?.textContent).toContain('sentinel-title');
    expect(container.querySelector('.chat-title')?.textContent).not.toContain('demo');
    expect((screen.getByRole('button', { name: 'Esc (Stop)' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    drop.override = { stop: { shown: false, enabled: true } };
    render(createElement(SessionHeaderHost, p));
    expect(screen.queryByRole('button', { name: 'Esc (Stop)' })).toBeNull();
  });

  it('a working row ticks every second in the busy tint; any other ticks every 30 s', () => {
    const working = fleetSession({ id: 'claude:demo', project: 'demo', bucket: 'working', status: 'busy' });
    const idle = fleetSession({ id: 'claude:demo', project: 'demo', bucket: 'idle', status: 'idle' });
    expect(headerTickMs('busy', working)).toBe(1_000);
    expect(headerTickMs('idle', idle)).toBe(30_000);
    const variantOf = (s: FleetSession, st: SessionStatus) => {
      const c = viewOf(hostProps(s, st)).chips.find((x) => x.kind === 'status');
      return c?.kind === 'status' ? c.variant : null;
    };
    expect(variantOf(working, 'busy')).toBe('busy');
    expect(variantOf(idle, 'idle')).toBe('idle');
  });
});

describe('the header names the session (desktop polish T3c, D-6333)', () => {
  const ws = (over: Partial<FleetSession> = {}): FleetSession => fleetSession({
    id: 'project-a-quiet-basin', project: 'project-a', workspace: 'quiet-basin', name: null, branch: 'ws/quiet-basin',
    status: 'idle', bucket: 'idle', model: 'model-x', effort: 'high', ...over,
  });
  const viewFor = (session: FleetSession) => viewOf(hostProps(session, 'idle'));
  const kindsOf = (session: FleetSession) => viewFor(session).chips.map((c) => c.kind);

  it("a workspace session's title is its row's name, and its crumb the project", () => {
    // A chosen name wins, as the fleet row shows it; with none, the branch it was born with.
    expect(viewFor(ws({ name: 'tidy-up' }))).toMatchObject({ title: 'tidy-up', crumb: 'project-a' });
    expect(viewFor(ws())).toMatchObject({ title: 'ws/quiet-basin', crumb: 'project-a' });
    expect(viewFor(ws({ title: 'The sentence the operator gave', name: 'tidy-up' })))
      .toMatchObject({ title: 'The sentence the operator gave', crumb: 'project-a' });
  });

  it("a main checkout's title is the project", () => {
    const main = fleetSession({ id: 'lane-a-project-a', project: 'project-a', workspace: null, name: 'whatever', branch: 'main' });
    expect(viewFor(main)).toMatchObject({ title: 'project-a', crumb: null });
  });

  it('the branch chip is dropped when it repeats the title', () => {
    // No chosen name: the label falls through to the branch, so the chip would say the title again.
    expect(kindsOf(ws())).not.toContain('branch');
    // A chosen name: the branch says something the title does not.
    expect(kindsOf(ws({ name: 'tidy-up' }))).toContain('branch');
    // A main checkout is titled by its project, so a branch that happens to read the same stays: the comparison is
    // for a workspace only.
    const main = fleetSession({
      id: 'lane-a-project-a', project: 'project-a', workspace: null, name: null, branch: 'project-a', model: 'model-x', effort: 'high',
    });
    expect(kindsOf(main)).toContain('branch');
  });

  it("a deep link's fallback title is the session's label", () => {
    // The title must not jump when the first fleet frame lands: before it, the id's own label; after it, the row's.
    const roster: RosterWire[] = [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: null }];
    const row = ws();
    const before = sessionHeaderView({
      session: null, status: 'idle', statusUpdatedAt: null, now: NOW, finePointer: false, roster,
      fallback: deepLinkFallback(row.id, roster, [{ name: 'project-a' }], { title: 'quiet-basin', wrapper: 'lane-a' }),
    });
    const after = viewFor(row);
    expect(before.title).toBe(after.title);
    expect(before.crumb).toBe(after.crumb);
    // Review 1078 F1: only a present workspace row's title is a rename's, so the swap from the fallback draws plainly.
    expect(before.renames).toBe(false);
    expect(after.renames).toBe(true);
    expect(viewFor(fleetSession({ id: 'lane-a-project-a', project: 'project-a', workspace: null })).renames).toBe(false);
  });

  it("a deep link's fallback: a known project's workspace id reads ws/<slug> under its project", () => {
    const roster = [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: null }];
    const today = { title: 'quiet-basin', wrapper: 'lane-a' };
    expect(deepLinkFallback('project-a-quiet-basin', roster, [{ name: 'project-a' }], today))
      .toEqual({ title: 'ws/quiet-basin', crumb: 'project-a', wrapper: 'lane-a' });
    // The longest known project wins: `project` is a prefix of `project-a`, whose slug is the rest.
    expect(deepLinkFallback('project-a-quiet-basin', roster, [{ name: 'project' }, { name: 'project-a' }], today))
      .toEqual({ title: 'ws/quiet-basin', crumb: 'project-a', wrapper: 'lane-a' });
  });

  it("a deep link's fallback: an unknown project keeps today's fallback", () => {
    const roster = [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: null }];
    const today = { title: 'unlisted-basin', wrapper: 'lane-z' };
    const same = { title: 'unlisted-basin', crumb: null, wrapper: 'lane-z' };
    expect(deepLinkFallback('project-z-unlisted-basin', roster, [{ name: 'project-a' }], today)).toEqual(same);
    // The projects have not loaded: nothing to split by, and no guess.
    expect(deepLinkFallback('project-z-unlisted-basin', roster, null, today)).toEqual(same);
    expect(deepLinkFallback('project-z-unlisted-basin', [], [], today)).toEqual(same);
  });

  it("a deep link's fallback: an empty name never matches, and an id that is only a name has no slug to split", () => {
    const lane = (id: string): { id: string; label: string; hue: 'cyan'; homeAble: boolean; hidden: boolean; pool: null } => (
      { id, label: id, hue: 'cyan', homeAble: true, hidden: false, pool: null });
    const today = { title: 'today-title', wrapper: 'lane-z' };
    const same = { title: 'today-title', crumb: null, wrapper: 'lane-z' };
    // An empty roster id or project name is no prefix: `-` would otherwise match any id that starts with one.
    expect(deepLinkFallback('-quiet-basin', [lane('')], [{ name: '' }], today)).toEqual(same);
    expect(deepLinkFallback('project-a-quiet-basin', [lane('')], [{ name: '' }], today)).toEqual(same);
    // An id equal to a name has no slug after it, and one that ends at the separator has an empty one: neither is split.
    expect(deepLinkFallback('project-a', [lane('lane-a')], [{ name: 'project-a' }], today)).toEqual(same);
    expect(deepLinkFallback('lane-a', [lane('lane-a')], [], today)).toEqual(same);
    expect(deepLinkFallback('lane-a-', [lane('lane-a')], [], today)).toEqual(same);
    expect(deepLinkFallback('project-a-', [], [{ name: 'project-a' }], today)).toEqual(same);
  });

  it('a deep link\'s fallback: a lane-prefixed id is a main checkout titled by its project', () => {
    const roster = [
      { id: 'lane', label: 'lane', hue: 'cyan', homeAble: true, hidden: false, pool: null },
      { id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: null },
    ];
    const today = { title: 'ignored', wrapper: 'ignored' };
    // The longest roster id that prefixes the id is the lane; the rest is the project.
    expect(deepLinkFallback('lane-a-project-a', roster, [{ name: 'project-a' }], today))
      .toEqual({ title: 'project-a', crumb: null, wrapper: 'lane-a' });
    // A lane prefix outranks a project prefix: the id is read as a main checkout first.
    expect(deepLinkFallback('lane-project-a', roster, [{ name: 'lane' }], today))
      .toEqual({ title: 'project-a', crumb: null, wrapper: 'lane' });
  });
});

// GOALS FROM INSIDE A SESSION (desktop-polish PL11, D-7986; spec §2, D30): the view decides the Goals door once, from the
// session's programme, through the one programme-path builder; the header and Refined's chrome draw what it says.
describe('the Goals door (PL11)', () => {
  const base = { session: fleetSession({ id: 'project-a-quiet-basin', project: 'project-a', workspace: 'quiet-basin' }),
    status: 'idle' as SessionStatus, statusUpdatedAt: null, now: 0, finePointer: true };
  const PROG_A = { slug: 'prog-a', title: 'Programme A' };
  it('a session in a programme has a door to that programme\'s Goals page, named by it; one in none has none', () => {
    // Its name begins with the word it shows and names the programme, as the chip's does (review 1537 A10).
    expect(sessionHeaderView({ ...base, programme: PROG_A }).goals)
      .toEqual({ href: '/programmes/prog-a', label: 'Goals: Programme A' });
    expect(sessionHeaderView({ ...base, programme: null }).goals).toBeNull();
    expect(sessionHeaderView(base).goals).toBeNull();
  });
  it('a programme whose page would refuse its slug has no door, never a dead one', () => {
    expect(sessionHeaderView({ ...base, programme: { slug: 'old.name', title: 'Old' } }).goals).toBeNull();
  });
  // ONE door, in one place (session overview card wave D): the overview card's Programme section, last on the coordination
  // line, at every width; the header, one line, draws none and is the same markup with and without a programme. Before
  // wave D the view chose a slot in the header for it (Back's row, the coordination line or the chip row, review 1548 M5).
  for (const desk of [false, true]) {
    it(`${desk ? 'at a desk' : 'on a phone'}: the overview card draws the one door, last on the coordination line, and the header none`, () => {
      vi.stubGlobal('matchMedia', (q: string) => ({
        matches: desk && q.includes('min-width: 900px'),
        media: q, addEventListener: () => {}, removeEventListener: () => {},
        addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false,
      }));
      const p = { ...hostProps(allChips(), 'idle'), card: true };
      const without = render(createElement(SessionHeaderHost, p));
      const headBefore = without.container.querySelector('.chat-head')!.outerHTML;
      const coordBefore = without.container.querySelector('.chat-coord')?.children.length;
      expect(screen.queryByRole('button', { name: /^Goals/ })).toBeNull();
      cleanup();
      const withGoals = render(createElement(SessionHeaderHost, { ...p, programme: PROG_A }));
      expect(withGoals.container.querySelector('.chat-head')!.outerHTML, 'the header is unchanged').toBe(headBefore);
      const doors = screen.getAllByRole('button', { name: 'Goals: Programme A' });
      expect(doors).toHaveLength(1);
      const door = doors[0]!;
      expect(door.closest('[data-section="programme"]'), "the card's Programme section").not.toBeNull();
      // Last on the line: the clauses before it keep their places.
      expect(withGoals.container.querySelector('.chat-coord')!.lastElementChild).toBe(door);
      expect(withGoals.container.querySelector('.chat-coord')!.children.length).toBe(coordBefore! + 1);
      history.replaceState(null, '', '/');
      fireEvent.click(door);
      expect(location.pathname).toBe('/programmes/prog-a');
      history.replaceState(null, '', '/');
    });
  }

});

// WAVE 231 REVIEW FIX ROUND 1, F3: the overview card is about to be the only home of the model and effort doors (wave 232
// removes the header menu), so the card's Session section draws them whenever the session has a fleet row, as the Routing
// section drew its line for any row: a dead session's, and one whose pane has read nothing, with "not read yet" for an
// unread model and "set effort" for an unread effort, and their marks whenever one exists. RED FIRST: the meta gate
// (`hasMeta`: a live pane that has read something) dropped both doors in those states, and a mark with no model was a bare
// span, not a door.
describe('the model and effort doors whenever the session has a fleet row (wave 231 fix round, F3)', () => {
  const unread = (over: Partial<FleetSession> = {}): FleetSession => fleetSession({
    id: 'claude:demo-quiet-basin', project: 'demo', workspace: 'quiet-basin', name: 'tidy-up',
    model: null, effort: null, branch: null, ultracode: false, ...over,
  });
  const chipsOf = (session: FleetSession, status: SessionStatus, marks?: { model: string | null; effort: string | null }) =>
    sessionHeaderView({ ...hostProps(session, status), now: NOW, finePointer: false, ...(marks === undefined ? {} : { marks }) })
      .chips.filter((c) => c.kind === 'model' || c.kind === 'effort' || c.kind === 'branch');

  it('a live pane that has read nothing: both doors, with their unread words', () => {
    expect(chipsOf(unread(), 'idle')).toEqual([
      { kind: 'model', text: 'not read yet', queued: false, mark: null },
      { kind: 'effort', text: 'set effort', ultra: false, queued: false, mark: null },
    ]);
  });

  it('a dead session: both doors with the row\'s values and their marks, and no branch chip (the meta rule keeps it)', () => {
    const dead = unread({ model: 'model-x', effort: 'high', branch: 'feat/tidy', bucket: 'dead' });
    expect(chipsOf(dead, 'dead', { model: 'asked Opus', effort: 'routing could not be read' })).toEqual([
      { kind: 'model', text: 'model-x', queued: false, mark: 'asked Opus' },
      { kind: 'effort', text: 'high', ultra: false, queued: false, mark: 'routing could not be read' },
    ]);
  });

  // Round 1's third F3 case (wave 232, carry F7 of the card trim review): a live pane that read an effort, or a branch, but
  // no model, with no mark: before F3 it drew no model chip at all; now the model door says "not read yet" and no mark.
  for (const [what, over] of [['an effort', { effort: 'high' }], ['a branch', { branch: 'feat/tidy' }]] as const) {
    it(`a live pane that read ${what} but no model, with no mark: the model door says "not read yet" (F7)`, () => {
      const chips = chipsOf(unread(over), 'idle');
      expect(chips[0]).toEqual({ kind: 'model', text: 'not read yet', queued: false, mark: null });
      expect(chips.map((c) => c.kind)).toContain('effort');
    });
  }

  it('a mark with no model read: the model chip is still a door, saying "not read yet" and its mark', () => {
    expect(chipsOf(unread({ effort: 'high' }), 'idle', { model: 'model set by the lane', effort: null })[0])
      .toEqual({ kind: 'model', text: 'not read yet', queued: false, mark: 'model set by the lane' });
  });

  // Wave 232, carry F5 (the coordinator's ruling): with no effort read, the effort chip says the word the routing line hands
  // it (`effortWord`: the lane's, when the lane sets effort), not the unread word. RED FIRST: the chip said "set effort".
  it('an unread effort with the routing line\'s word: the chip says that word (wave 232, F5)', () => {
    const v = sessionHeaderView({ ...hostProps(unread(), 'idle'), now: NOW, finePointer: false,
      marks: { model: null, effort: null, effortWord: 'set by the lane' } });
    expect(v.chips.find((c) => c.kind === 'effort')).toEqual({ kind: 'effort', text: 'set by the lane', ultra: false, queued: false, mark: null });
    // CONTROL: a read effort keeps its value whatever word is handed.
    const read = sessionHeaderView({ ...hostProps(unread({ effort: 'low' }), 'idle'), now: NOW, finePointer: false,
      marks: { model: null, effort: 'set by the lane', effortWord: null } });
    expect(read.chips.find((c) => c.kind === 'effort')).toEqual({ kind: 'effort', text: 'low', ultra: false, queued: false, mark: 'set by the lane' });
  });

  it('no fleet row yet (a deep link before the first frame): no door', () => {
    const v = sessionHeaderView({ session: null, status: null, statusUpdatedAt: null, now: NOW, finePointer: false });
    expect(v.chips.filter((c) => c.kind === 'model' || c.kind === 'effort')).toEqual([]);
  });

  for (const [what, session, status, marks, names] of [
    ['a dead session', unread({ model: 'model-x', effort: 'high', bucket: 'dead' }), 'dead',
      { model: 'routing could not be read', effort: null }, ['Model: model-x, routing could not be read, change', 'Effort: high, change']],
    ['a pane that has read nothing', unread(), 'idle', undefined, ['Model: not read yet, change', 'Effort: set effort, change']],
  ] as const) {
    it(`${what}: the card's Session section draws both as doors, each opening its chooser`, () => {
      stubPointer(false);
      const p = { ...hostProps(session, status), card: true, ...(marks === undefined ? {} : { marks }) };
      const { container } = render(createElement(SessionHeaderHost, p));
      const doors = names.map((name) => screen.getByRole('button', { name }));
      for (const d of doors) expect(d.closest('[data-section="session"]'), 'in the card\'s Session section').not.toBeNull();
      expect(doors.map((d) => d.getAttribute('data-command'))).toEqual(['session-model', 'session-effort']);
      expect(container.querySelector('.chat-head [data-command="session-model"]'), 'the header draws none').toBeNull();
      fireEvent.click(doors[0]!);
      expect(p.onChangeModel).toHaveBeenCalledTimes(1);
      fireEvent.click(doors[1]!);
      expect(p.onChangeEffort).toHaveBeenCalledTimes(1);
    });
  }
});
