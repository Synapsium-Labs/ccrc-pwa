// The programme view (desktop-polish PL5b, D-7713; spec section 3, the prototype's view 2): Goals on one side, this
// programme's share of the Waiting on you list on the other. `ProgrammeScreen` reads the fleet store (the list, the fleet's
// sessions and runs), asks the server for the programme's Goals, and navigates; the panels it draws take props only
// (`goals-panel.test.tsx`). The store is the test's own, the programme `prog-a`, the project `project-a`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { GoalsView, StoredSecretsAnswer } from '../../shared/ledgers';
import { WAITS_ON_WORDS } from '../../shared/ledgers';
import { ApiError } from '../src/lib/apiError';
import { api } from '../src/lib/api';
import { LEDGER_REFUSAL_TEXT } from '../src/lib/refusalWords';
import { PROGRAM_SLUG_MAX_CHARS, type ProgrammeRow, type RunHit } from '../../shared/api';
import { ROUTES, epicPath, isProgrammeSlug, matchRoute, programmeIsOpenable, programmePath, runPath, shellViewOf, topRouteOf } from '../src/lib/routes';
import { WORK_GROUPS, type PlanView, type WorkGroup, type WorkMapView } from '../../shared/plan';
import { ProgrammeScreen } from '../src/ledgers/ProgrammeScreen';
import type { DocsProgrammeAnswer } from '../src/docs/failures';
import { planKey, workCardOf, workMapReadOf, workReadNext } from '../src/ledgers/workRead';
import { STORED_TEXT, type RemoveSecret } from '../src/ledgers/ItemView';
import { itemPath } from '../src/ledgers/ledgerWords';
import { createFleetStore } from '../src/stores/fleet';
import { fleetSession } from './fleetFixture';
import { withRunBinding } from './runBindingFixture';
import { MIN, NOW, itemView, runRow, waitingView } from './ledgersFixture';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { effectiveValue, stripComments } from './cssRule';
import { runRowFacts } from '../src/ledgers/runsTable';
import { CLOSED_FAILED, READING_MORE, finishedHeading, moreShownWords } from '../src/ledgers/runsClaimsWords';

// Each run row's facts are counted as the row draws (review 5053 F2): the decider runs once per row drawn. The real decider
// answers every call.
vi.mock('../src/ledgers/runsTable', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/ledgers/runsTable')>();
  return { ...real, runRowFacts: vi.fn(real.runRowFacts) };
});

const SPEC = 'docs/superpowers/specs/2026-10-31-prog-a-design.md';
const makeSocket = (): WebSocket => ({ close() {}, set onopen(_v: unknown) {}, set onmessage(_v: unknown) {}, set onclose(_v: unknown) {}, set onerror(_v: unknown) {} }) as unknown as WebSocket;
const mk = () => createFleetStore({ makeSocket });

const goals = (over: Partial<GoalsView> = {}): GoalsView => ({
  program: 'prog-a', specPath: SPEC, inShort: 'A console view of what the programme is building.',
  inShortAt: NOW - 3 * 24 * 60 * MIN, modifications: [], ...over,
});
const PLAN = { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] } as unknown as PlanView;
/** The Docs reader's programme read for the key documents panel (wave 239): one key spec, three documents in all. */
const KEY_DOCS_OK: DocsProgrammeAnswer = {
  s: 'ok',
  value: {
    ok: true, cacheAgeMs: null,
    programme: {
      project: 'project-a', slug: 'prog-a', facts: 'not-asked',
      ledger: { path: 'prog-a.md', served: 'refs/remotes/origin/main', commit: 'a'.repeat(40), draft: false, onDefault: 'yes' },
      keyFrom: 'heading', pin: 'not-needed', count: 3, listed: 3, bounded: { references: false, entries: false, lookups: 0 }, dropped: {},
      groups: [{ group: 'Specs', entries: [{
        section: 'specs', path: '2026-12-01-prog-a-design.md', title: null, titleFrom: 'file', key: true, keyRank: 1,
        where: { word: 'default' }, onDefault: 'yes',
      }] }],
    },
  },
};
const live = [runRow({ id: 1, program: 'prog-a', state: 'working', wave: 2, waveOf: 5, programTitle: 'Programme A', homeProject: 'project-a' } as never)];

/** A store that has heard the fleet, the runs and a list. */
function heard(over: Partial<ReturnType<ReturnType<typeof mk>['getState']>> = {}) {
  const store = mk();
  act(() => store.setState({ fleetFrameSeen: true, runsFrameSeen: true, sessions: [], runs: live, waiting: waitingView(), ...over }));
  return store;
}

/** Opens one of the screen's tabs (desktop polish wave 234: the Waiting card is on Waiting on you, the Runs section and Stored
 *  secrets on Runs & claims; the page opens on the Work map). */
const toTab = (name: 'Work map' | 'Runs & claims' | 'Waiting on you'): void => {
  // No tab name holds a character special in a pattern ('&' is not one), so the name is the pattern's start as it is.
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
};

beforeEach(() => {
  // The Work map's fold memory, which the key documents panel shares (wave 239): every case starts as a first visit.
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  // The header's Active counter reads the fleet's cap once; a case about it answers its own.
  vi.spyOn(api, 'coordCaps').mockRejectedValue(new TypeError('offline'));
  vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: goals() });
  vi.spyOn(api, 'storedSecrets').mockResolvedValue({ ok: true, program: 'prog-a', slots: [] });
  // The plan read answers no `work` (an older server), so a case that is not about the Work card draws no card (WM4).
  vi.spyOn(api, 'plan').mockResolvedValue({ ok: true, plan: PLAN });
  // The Runs & claims tab's own reads (wave 235) answer empty and green, so a case about the screen is not also a case about a
  // failed claims read (review 5045): its screen-wide alert checks hold. A case about them passes its own (`tabReaders`).
  vi.spyOn(api, 'projectClaims').mockResolvedValue({ ok: true, claims: [], recentlyLapsed: [] });
  vi.spyOn(api, 'runSignals').mockResolvedValue({ ok: true, signals: { signals: { suite: { ok: true, value: 'green' } } } } as never);
  history.replaceState(null, '', '/');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); history.replaceState(null, '', '/'); });

describe('the programme route', () => {
  it('matches /programmes/<slug> with the slug as its param, and nothing near it', () => {
    const at = matchRoute('/programmes/prog-a');
    expect(at?.route.id).toBe('programme');
    expect(at?.param).toBe('prog-a');
    expect(matchRoute('/programmes/prog-a/')?.param).toBe('prog-a');
    for (const bad of ['/programmes', '/programmes/', '/programmes/a/b', '/programmesx/a', '/programme/a']) {
      expect(matchRoute(bad)?.route.id, bad).not.toBe('programme');
    }
  });

  it('takes the owner\'s slug grammar (`shapeProgramSlug`): upper case, underscores and a leading dash are programme slugs too', () => {
    for (const slug of ['Build_4', 'pA', 'Prog-A', '-a', 'build_4-name', 'a1-b2']) {
      expect(isProgrammeSlug(slug), slug).toBe(true);
      expect(programmeIsOpenable(slug), slug).toBe(true);
      expect(matchRoute(programmePath(slug))?.route.id, slug).toBe('programme');
      expect(matchRoute(programmePath(slug))?.param, slug).toBe(slug);
    }
  });

  it('refuses what the owner refuses: a dot, a space, a slash, an empty slug or one past the length cap', () => {
    for (const slug of ['a.b', 'a b', 'a/b', ' a', 'a ', '', 'é', 'a'.repeat(PROGRAM_SLUG_MAX_CHARS + 1)]) {
      expect(isProgrammeSlug(slug), JSON.stringify(slug)).toBe(false);
      expect(programmeIsOpenable(slug), JSON.stringify(slug)).toBe(false);
    }
    expect(isProgrammeSlug('a'.repeat(PROGRAM_SLUG_MAX_CHARS))).toBe(true);
  });

  // Carry C (D-7951), review 1388 F1: a slug the owner refuses is no route, so a phone shows the fleet rather than a blank
  // pane (`shell.css` hides both the fleet column and the placeholder under `[data-view='session']` below 900).
  it('a slug the owner refuses is no route at all: matchRoute answers null, and the frame\'s view is the fleet', () => {
    const tooLong = 'a'.repeat(PROGRAM_SLUG_MAX_CHARS + 1);
    for (const path of ['/programmes/a.b', '/programmes/a.b/', '/programmes/a%20b', '/programmes/%20a', '/programmes/%C3%A9', `/programmes/${tooLong}`]) {
      // The row's own pattern takes the path, so the null below is the row's `accepts` refusing it, and nothing else (review 1437
      // A3: the `topRouteOf` null this case asserted held with or without that fix, since the programme row is no place).
      expect(ROUTES.find((r) => r.id === 'programme')!.pattern.test(path), path).toBe(true);
      expect(matchRoute(path), path).toBeNull();
      expect(shellViewOf(path), path).toBe('fleet');
    }
    expect(shellViewOf('/programmes/prog-a')).toBe('session');
  });

  // Carry C (D-7951), review 1388 F3: `decodeURIComponent` throws on a malformed escape, and `App` calls `matchRoute` in its own
  // body, outside every boundary but the root's. One guard: such a path is no route, on every row that captures a segment.
  it('a malformed percent escape is no route, and matchRoute never throws on one', () => {
    for (const path of ['/programmes/%zz', '/programmes/%', '/programmes/%E0%A4%A', '/s/%zz', '/s/%', '/settings/%zz']) {
      expect(() => matchRoute(path), path).not.toThrow();
      expect(matchRoute(path), path).toBeNull();
      expect(shellViewOf(path), path).toBe('fleet');
      // Under no place either: the rail and the phone's bar mark nothing current where the pane draws the placeholder (review
      // 1437 F2: `/settings/%zz` was under Settings by `topRouteOf`'s prefix fallback).
      expect(topRouteOf(path), path).toBeNull();
    }
  });

  // Carry C (D-7951), review 1388's advisory: the grammar is asked before the slug is encoded, so a string `encodeURIComponent`
  // refuses (a lone surrogate) is refused, never thrown during the box's render.
  it('programmeIsOpenable asks the grammar before it encodes: a lone surrogate is refused, never thrown', () => {
    expect(() => programmeIsOpenable('\uD800')).not.toThrow();
    expect(programmeIsOpenable('\uD800')).toBe(false);
    expect(programmeIsOpenable('a\uDC00b')).toBe(false);
  });

  it('is a page under the fleet, not a place of its own: no tab, and no "Go to" command', () => {
    const row = ROUTES.find((r) => r.id === 'programme')!;
    expect(row.top).toBe(false);
    expect(row.path).toBeNull();
    expect(row.title).toBe('Programme');
  });

  it('programmePath is the one builder of that path, and the route parses what it builds', () => {
    expect(programmePath('prog-a')).toBe('/programmes/prog-a');
    expect(matchRoute(programmePath('prog-a'))?.param).toBe('prog-a');
    expect(matchRoute(programmePath('a1-b2'))?.param).toBe('a1-b2');
  });
});

describe('the programme view: the head', () => {
  // The operator's ruling of 2026-11-20 (fix round 1 amendment, D-8823 `head-icon-not-word`): the head keeps two of the note's three cues, the
  // programme's colour and its wave line, so the word goes too, and the programme icon the box draws (`RoleBadge`) stands before the title.
  it('draws no visible "Programme" word, and no kicker', () => {
    const store = heard({ runs: [runRow({ id: 1, program: 'prog-a', state: 'working', wave: 2, waveOf: 5, programTitle: 'Billing', homeProject: 'project-a' } as never)] });
    const view = render(<ProgrammeScreen slug="prog-a" store={store} />);
    const head = view.container.querySelector('.pv-head')!;
    expect(head.querySelector('.pv-kicker')).toBeNull();
    expect(head.textContent).not.toMatch(/programme/i);
    expect(head.textContent).toContain('Billing');
  });

  it('its programme icon is an image named Programme, with the same title, standing before the title on its line', () => {
    const view = render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    const head = view.container.querySelector('.pv-head') as HTMLElement;
    const icon = within(head).getByRole('img', { name: 'Programme' });
    expect(icon.getAttribute('aria-label')).toBe('Programme');
    expect(icon.getAttribute('title')).toBe('Programme');
    expect(icon.querySelector('svg')).not.toBeNull();
    const heading = within(head).getByRole('heading', { level: 1, name: 'Programme A' });
    expect(icon.nextElementSibling).toBe(heading);
    expect(icon.parentElement).toBe(heading.parentElement);
    expect(icon.parentElement!.classList.contains('pv-name')).toBe(true);
  });

  it('names the programme, its wave and a way back to the fleet', () => {
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Programme A' })).toBeTruthy();
    expect(screen.getByText('wave 2 of 5')).toBeTruthy();
    history.replaceState(null, '', '/programmes/prog-a');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Fleet' }));
    expect(location.pathname).toBe('/fleet');
  });

  // Carry C (D-7951), review 1386 F12: the "wave N of M" template is spelled once (`waveOfWords`, the work-wave half of
  // `programmeWaveTail`), and the programme's head and its group on the combined list both read it.
  it('the "wave N of M" template is spelled once in pwa/src, in runWords.ts', () => {
    const root = path.join(__dirname, '../src');
    const holders: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name)) {
          const n = readFileSync(p, 'utf8').match(/wave \$\{[^}]+\} of \$\{/g)?.length ?? 0;
          for (let i = 0; i < n; i++) holders.push(path.relative(root, p));
        }
      }
    };
    walk(root);
    expect(holders).toEqual(['fleet/runWords.ts']);
  });

  it('says the programme has no open run once, in the card, and not before the runs have been heard', () => {
    const store = heard({ runs: [runRow({ id: 1, program: 'prog-a', state: 'done' })] });
    const view = render(<ProgrammeScreen slug="prog-a" store={store} />);
    toTab('Waiting on you');
    expect(screen.getByText('Nothing needs you. The programme has no open run.')).toBeTruthy();
    // Once: the header does not say it again, and the words' fragment ("Waiting on: nothing: …") is not in the card.
    expect(view.container.textContent!.split('has no open run').length - 1).toBe(1);
    expect(view.container.querySelector('.pv-head')!.textContent).not.toContain('no open run');
    expect(view.container.textContent).not.toContain('Waiting on:');
    view.unmount();
    const unheard = render(<ProgrammeScreen slug="prog-a" store={heard({ runsFrameSeen: false, runs: [] })} />);
    toTab('Waiting on you');
    expect(unheard.container.textContent).not.toContain('no open run');
  });
});

// Desktop-polish PL10 (D-7952; spec §2, D26): the programme's pinned spec is one tap away, at the address Goals builds (`specHref`,
// the one builder), and no link is drawn while the programme has no pin. Since desktop polish wave 234 (spec 2026-12-03 §3.1) the
// link stands in the goals panel's strip on the Work map tab, the tab the page opens on, and a plain click opens the Docs drawer.
describe('the programme view: the spec one tap away', () => {
  const panel = (): HTMLElement => screen.getByRole('tabpanel', { name: /^Work map/ });
  it('the goals panel links the pinned spec, at the address Goals builds, and a plain click opens it in the drawer', async () => {
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    const link = await within(panel()).findByRole('link', { name: 'Spec for Programme A' });
    expect(link.textContent).toBe('Spec');
    expect(link.closest('.pw-goals-strip')).not.toBeNull();
    expect(link.getAttribute('href')).toBe('/docs/project-a/specs/2026-10-31-prog-a-design.md');
    expect(screen.getByRole('link', { name: 'Open the spec in Docs' }).getAttribute('href')).toBe(link.getAttribute('href'));
    history.replaceState(null, '', '/programmes/prog-a');
    fireEvent.click(link);
    expect(location.pathname).toBe('/programmes/prog-a');   // the page stays; the drawer opens over it
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('no spec link is drawn without a pin, or without a home project, and the head draws none', async () => {
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: goals({ specPath: null, inShort: null, inShortAt: null }) });
    const view = render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    expect(await screen.findByText('No spec is pinned yet.')).toBeTruthy();
    expect(within(panel()).queryByRole('link', { name: /^Spec for/ })).toBeNull();
    // Not even as words: a link with no address is no `link` role, so the words are what a dead "Spec" leaves (review 1466 F15).
    expect(within(panel()).queryByText('Spec')).toBeNull();
    expect(within(view.container.querySelector<HTMLElement>('.pv-head')!).queryByText('Spec')).toBeNull();
    view.unmount();
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: goals() });
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: [runRow({ id: 1, program: 'prog-a', homeProject: null } as never)] })} />);
    expect(await screen.findByText('A console view of what the programme is building.')).toBeTruthy();
    expect(within(panel()).queryByRole('link', { name: /^Spec for/ })).toBeNull();
    expect(within(panel()).queryByText('Spec')).toBeNull();
  });
});

describe('the programme view: Goals', () => {
  it('asks the server for this programme\'s Goals and draws them, the spec link in the programme\'s home project', async () => {
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    expect(await screen.findByText('A console view of what the programme is building.')).toBeTruthy();
    expect(api.goals).toHaveBeenCalledWith('prog-a');
    const link = screen.getByRole('link', { name: 'Open the spec in Docs' });
    expect(link.getAttribute('href')).toBe('/docs/project-a/specs/2026-10-31-prog-a-design.md');
  });

  it('builds no spec link when no run of the programme names a home project', async () => {
    const store = heard({ runs: [runRow({ id: 1, program: 'prog-a', state: 'working', homeProject: null } as never)] });
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    expect(await screen.findByText('A console view of what the programme is building.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open the spec in Docs' })).toBeNull();
  });

  it('draws the Goals the list already carries while the read is on the wire, and the frame\'s copy stays the one drawn after the answer', async () => {
    let release!: (v: { ok: true; goals: GoalsView }) => void;
    vi.spyOn(api, 'goals').mockReturnValue(new Promise((r) => { release = r; }));
    const store = heard({ waiting: waitingView({ goals: [goals({ inShort: 'The list\'s copy.' })] }) });
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    expect(screen.getByText('The list\'s copy.')).toBeTruthy();
    await act(async () => { release({ ok: true, goals: goals({ inShort: 'The older read.' }) }); });
    expect(screen.getByText('The list\'s copy.')).toBeTruthy();
    expect(screen.queryByText('The older read.')).toBeNull();
  });

  it('a new frame after the answer changes what is drawn: a merged change stops reading pending, a new pin replaces "In short"', async () => {
    const pending = { id: 1, at: NOW - MIN, text: 'Added a ledger', ruling: null, itemId: null, pr: 12, merged: false };
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: goals({ inShort: 'The read.', modifications: [pending] }) });
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    // The frame lists no Goals for this programme, so the answer is what is drawn.
    expect(await screen.findByText('The read.')).toBeTruthy();
    expect(screen.getByText(/spec update pending \(PR #12\)/)).toBeTruthy();
    // The coordinator marks the change merged and pins a new summary: the frame is re-sent, and the frame's text is drawn.
    act(() => store.setState({ waiting: waitingView({ goals: [goals({ inShort: 'The frame after the merge.', modifications: [{ ...pending, merged: true }] })] }) }));
    expect(screen.getByText('The frame after the merge.')).toBeTruthy();
    expect(screen.queryByText('The read.')).toBeNull();
    expect(screen.queryByText(/spec update pending/)).toBeNull();
  });

  it('draws THIS programme\'s entry of the frame, never the first: another programme\'s Goals listed first are not shown', async () => {
    const other = goals({ program: 'prog-0', inShort: 'Another programme\'s summary.' });
    const mine = goals({ inShort: 'This programme\'s own copy.' });
    vi.spyOn(api, 'goals').mockReturnValue(new Promise(() => {}));
    const store = heard({ waiting: waitingView({ goals: [other, mine] }) });
    const view = render(<ProgrammeScreen slug="prog-a" store={store} />);
    expect(screen.getByText('This programme\'s own copy.')).toBeTruthy();
    expect(screen.queryByText('Another programme\'s summary.')).toBeNull();
    view.unmount();
    // A frame that lists only another programme's Goals: this one reads (pending) or says it could not be read, never the other's.
    const only = heard({ waiting: waitingView({ goals: [other] }) });
    render(<ProgrammeScreen slug="prog-a" store={only} />);
    expect(screen.getByText('Reading Goals…')).toBeTruthy();
    expect(screen.queryByText('Another programme\'s summary.')).toBeNull();
  });

  it('with another programme\'s Goals first in the frame and the read failed, it says the read failed, never the other\'s', async () => {
    vi.spyOn(api, 'goals').mockRejectedValue(new TypeError('offline'));
    const other = goals({ program: 'prog-0', inShort: 'Another programme\'s summary.' });
    render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: waitingView({ goals: [other] }) })} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Goals could not be read.');
    expect(screen.queryByText('Another programme\'s summary.')).toBeNull();
  });

  it('draws only a view that is this programme\'s: another programme\'s answer is a failed read', async () => {
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: goals({ program: 'prog-b', inShort: 'Another programme\'s summary.' }) });
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Goals could not be read.');
    expect(screen.queryByText('Another programme\'s summary.')).toBeNull();
  });

  // Carry C (D-7951), review 1386 F6: the read resets when the slug changes, so a mount that is not keyed by the slug never
  // draws one programme's Goals under another's name.
  it('a new slug on the same mount resets the read: the old programme\'s Goals are never drawn under the new name', async () => {
    const answer: Record<string, (v: { ok: true; goals: GoalsView }) => void> = {};
    vi.spyOn(api, 'goals').mockImplementation((slug: string) => new Promise((r) => { answer[slug] = r; }));
    const store = heard();
    const view = render(<ProgrammeScreen slug="prog-a" store={store} />);
    await act(async () => { answer['prog-a']!({ ok: true, goals: goals({ inShort: 'The first programme\'s summary.' }) }); });
    expect(screen.getByText('The first programme\'s summary.')).toBeTruthy();
    view.rerender(<ProgrammeScreen slug="prog-b" store={store} />);
    expect(screen.queryByText('The first programme\'s summary.')).toBeNull();
    expect(screen.getByText('Reading Goals…')).toBeTruthy();
    await act(async () => { answer['prog-b']!({ ok: true, goals: goals({ program: 'prog-b', inShort: 'The second programme\'s summary.' }) }); });
    expect(screen.getByText('The second programme\'s summary.')).toBeTruthy();
  });

  // Carry C (D-7951), review 1386 F8: the frame's copy is shape-checked as the fetched one is (`isGoalsFor`), so an entry the
  // panel cannot read is not drawn, and the fetched copy is.
  it('a frame entry that is not a Goals view is not drawn: the fetched copy is, and nothing throws', async () => {
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: goals({ inShort: 'The fetched copy.' }) });
    const broken = { program: 'prog-a', specPath: null, inShort: 'A broken frame copy.', inShortAt: null } as unknown as GoalsView;
    render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: waitingView({ goals: [broken] }) })} />);
    expect(await screen.findByText('The fetched copy.')).toBeTruthy();
    expect(screen.queryByText('A broken frame copy.')).toBeNull();
  });

  it('says it is reading until Goals arrive, never "no spec is pinned yet"', async () => {
    vi.spyOn(api, 'goals').mockReturnValue(new Promise(() => {}));
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    expect(screen.getByText('Reading Goals…')).toBeTruthy();
    expect(screen.queryByText('No spec is pinned yet.')).toBeNull();
  });

  it('a failed read with no copy to show says so, and keeps the rest of the view', async () => {
    vi.spyOn(api, 'goals').mockRejectedValue(new ApiError(500, { ok: false, error: 'boom' }));
    render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: waitingView({ items: [itemView({ id: 4, title: 'Pick the order' })] }) })} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Goals could not be read.');
    toTab('Waiting on you');
    expect(screen.getByRole('link', { name: '1 waiting on you' })).toBeTruthy();
  });

  it('a failed read leaves the list\'s copy on screen', async () => {
    vi.spyOn(api, 'goals').mockRejectedValue(new TypeError('offline'));
    render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: waitingView({ goals: [goals({ inShort: 'The list\'s copy.' })] }) })} />);
    await waitFor(() => expect(api.goals).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText('The list\'s copy.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a modification that came from an item links to it only while the list still holds that item', async () => {
    const mods = [
      { id: 2, at: NOW - MIN, text: 'Dropped the old flag', ruling: null, itemId: 7, pr: null, merged: true },
      { id: 1, at: NOW - 2 * MIN, text: 'Added a ledger', ruling: null, itemId: 8, pr: null, merged: true },
    ];
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: goals({ modifications: mods }) });
    const store = heard({ waiting: waitingView({ cleared: [itemView({ id: 7, state: 'done', closedAt: NOW })] }) });
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await screen.findByText('Dropped the old flag');
    const links = screen.getAllByRole('link', { name: 'Open the item' });
    expect(links).toHaveLength(1); // item 8 is no longer on the list: no link to a page that says so
    // The link names the one Waiting on you list, filtered to this programme, so the item steps along it, and its way back is
    // this Goals page (plan PL9; PL11, D-7986: the programme page draws no list of its own; review 1537 F2, keeping 1402's F3).
    expect(links[0]!.getAttribute('href')).toBe(itemPath(7, { at: 'waiting', programme: 'prog-a', back: 'goals' }));
    fireEvent.click(links[0]!);
    expect(location.pathname).toBe(itemPath(7));
    expect(new URLSearchParams(location.search).get('from')).toBe('goals:prog-a');
  });
});

// ONE WAITING ON YOU PAGE (desktop-polish PL11, D-7986; spec §2, D29): the programme page is the programme's Goals page. It
// draws no list of its own; it says how many things wait on the operator as a link to the one list, filtered to the programme.
describe('the Goals page: no list of its own, a link to the filtered list', () => {
  const items = [
    itemView({ id: 1, program: 'prog-a', title: 'Pick the order', neededBy: 'blocking' }),
    itemView({ id: 2, program: 'prog-a', title: 'Switch it on' }),
    itemView({ id: 3, program: 'prog-a', title: 'Being checked', state: 'checking', tickedAt: NOW - MIN }),
    itemView({ id: 4, program: 'prog-b', title: 'Another programme\'s item' }),
  ];

  it('the programme page draws no list of its own and links the filtered list', () => {
    const cleared = [itemView({ id: 20, program: 'prog-a', state: 'done', title: 'Approve v6', closedAt: NOW - 60 * MIN })];
    const view = render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: waitingView({ items, cleared }) })} />);
    toTab('Waiting on you');
    const card = screen.getByRole('region', { name: 'Waiting on you' });
    expect(within(card).queryAllByRole('listitem')).toEqual([]);
    expect(view.container.querySelectorAll('.wl-item')).toHaveLength(0);
    for (const t of ['Pick the order', 'Switch it on', 'Being checked', 'Another programme\'s item', 'Approve v6']) expect(screen.queryByText(t)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Recently cleared' })).toBeNull();
    const link = within(card).getByRole('link', { name: '2 waiting on you' });
    expect(link.getAttribute('href')).toBe('/waiting?programme=prog-a');
    fireEvent.click(link);
    expect(location.pathname + location.search).toBe('/waiting?programme=prog-a');
  });

  it('counts a session\'s question of this programme beside the items: the chip\'s number', () => {
    const asker = fleetSession({ id: 'project-a-ask', bucket: 'attention', title: 'Keep the old flag?', bucketSince: NOW - 6 * MIN });
    const runs = [runRow({ id: 1, program: 'prog-a', state: 'working', sessionId: 'project-a-ask', claimedBy: 'project-a-coord' })];
    const store = heard({ sessions: withRunBinding([asker], runs), runs, waiting: waitingView({ items: [items[0]!] }) });
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    toTab('Waiting on you');
    expect(screen.getByRole('link', { name: '2 waiting on you' })).toBeTruthy();
    expect(screen.queryByText('Keep the old flag?')).toBeNull();
  });

  it('the Waiting tab\'s count is danger exactly when the waiting counter is: an open blocking item, never a soon one (review 4952 C5)', () => {
    const tone = (waiting: ReturnType<typeof waitingView>): (string | null)[] => {
      const view = render(<ProgrammeScreen slug="prog-a" store={heard({ waiting })} />);
      const tab = screen.getByRole('tab', { name: /^Waiting on you/ });
      const counter = view.container.querySelector('.ph-counter[data-counter="waiting"]');
      const out = [tab.querySelector('.ph-tab-count')?.getAttribute('data-tone') ?? null, counter?.getAttribute('data-tone') ?? null];
      view.unmount();
      return out;
    };
    expect(tone(waitingView({ items: [items[0]!, items[1]!] }))).toEqual(['danger', 'danger']);
    expect(tone(waitingView({ items: [items[1]!] }))).toEqual(['neutral', 'warning']);
    expect(tone(waitingView({ items: [items[3]!] }))).toEqual(['neutral', 'neutral']);
  });

  it('draws no link while nothing waits on the operator: the waits-on sentence says why instead', () => {
    render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: waitingView({ items: [items[2]!, items[3]!] }) })} />);
    toTab('Waiting on you');
    expect(screen.queryByRole('link', { name: /waiting on you/ })).toBeNull();
    expect(screen.getByText(`Nothing needs you. Waiting on: ${WAITS_ON_WORDS.work}`)).toBeTruthy();
  });
});

describe('the programme view: when nothing needs the operator', () => {
  const says = (store: ReturnType<typeof mk>): string => {
    const view = render(<ProgrammeScreen slug="prog-a" store={store} />);
    toTab('Waiting on you');
    const text = screen.getByRole('region', { name: 'Waiting on you' }).textContent ?? '';
    view.unmount();
    return text;
  };

  it('with no open item it reads "Nothing needs you. Waiting on: <what the programme is waiting on>"', () => {
    const runs = (state: 'working' | 'awaiting-review' | 'merging' | 'planned') => [runRow({ id: 1, program: 'prog-a', state })];
    expect(says(heard({ runs: runs('working') }))).toContain(`Nothing needs you. Waiting on: ${WAITS_ON_WORDS.work}`);
    expect(says(heard({ runs: runs('awaiting-review') }))).toContain(`Nothing needs you. Waiting on: ${WAITS_ON_WORDS.review}`);
    expect(says(heard({ runs: runs('merging') }))).toContain(`Nothing needs you. Waiting on: ${WAITS_ON_WORDS['merge-queue']}`);
    expect(says(heard({ runs: runs('planned') }))).toContain(`Nothing needs you. Waiting on: ${WAITS_ON_WORDS['next-wave']}`);
  });

  it('reads only this programme\'s runs: another programme\'s working run changes nothing', () => {
    const store = heard({ runs: [
      runRow({ id: 1, program: 'prog-a', state: 'planned' }), runRow({ id: 2, program: 'prog-b', state: 'working' }),
      runRow({ id: 3, program: 'prog-c', state: 'awaiting-review' }),
    ] });
    expect(says(store)).toContain(`Nothing needs you. Waiting on: ${WAITS_ON_WORDS['next-wave']}`);
  });

  it('a programme with no open run says that, in the same sentence', () => {
    const store = heard({ runs: [runRow({ id: 1, program: 'prog-a', state: 'done' })] });
    expect(says(store)).toContain('Nothing needs you. The programme has no open run.');
  });

  it('an item the coordinator is checking is not the operator\'s: the sentence stands, and the page lists no item', () => {
    const checking = itemView({ id: 3, program: 'prog-a', title: 'Being checked', state: 'checking', tickedAt: NOW - MIN });
    const store = heard({ waiting: waitingView({ items: [checking] }) });
    const text = says(store);
    expect(text).toContain(`Nothing needs you. Waiting on: ${WAITS_ON_WORDS.work}`);
    expect(text).not.toContain('Being checked');
  });

  it('says nothing of what the programme waits on while an item waits on the operator', () => {
    const store = heard({ waiting: waitingView({ items: [itemView({ id: 1, program: 'prog-a' })] }) });
    expect(says(store)).not.toMatch(/Nothing needs you|Waiting on:/);
  });

  it('before the runs frame it says "Nothing needs you." and names nothing it has not heard', () => {
    const text = says(heard({ runsFrameSeen: false, runs: [] }));
    expect(text).toContain('Nothing needs you.');
    expect(text).not.toContain('Waiting on:');
  });

  it('before the first list it says it is waiting, never that nothing needs the operator', () => {
    render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: null })} />);
    // Goals do not wait on the list: they come from their own read, on the Work map tab.
    expect(screen.getByRole('region', { name: 'Goals' })).toBeTruthy();
    toTab('Waiting on you');
    expect(within(screen.getByRole('tabpanel')).getByRole('status').textContent).toMatch(/first update/i);
    expect(screen.queryByText(/Nothing needs you/)).toBeNull();
  });
});

describe('the programme screen\'s Stored secrets (the operator\'s ruling on programme item 9)', () => {
  const SECRET_VALUE_TAIL = 'zz99';
  const answerOf = (slots: StoredSecretsAnswer['slots']): StoredSecretsAnswer => ({ ok: true, program: 'prog-a', slots });
  const stepUpDeps = {
    client: {
      stepUpStart: async () => ({ challengeB64url: 'AQID', rpId: 'box.example.invalid', allowCredentialIdsB64url: [] }),
      stepUpFinish: async () => { throw new Error('no passkey in this test'); },
      stepUpPassphrase: async () => ({ ok: true, stepUpFreshUntil: Date.now() + 300_000 }),
    } as never,
  };

  it('is not shown when the programme has no stored secret', async () => {
    const read = vi.fn(async () => answerOf([]));
    render(<ProgrammeScreen slug="prog-a" store={heard()} secrets={{ read }} />);
    toTab('Runs & claims');
    await waitFor(() => expect(read).toHaveBeenCalledWith('prog-a'));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole('region', { name: STORED_TEXT.heading })).toBeNull();
  });

  it('lists each slot by name, when it was saved and the item that asked for it, never any part of the value, with a Remove', async () => {
    const read = vi.fn(async () => answerOf([
      { slot: 'api-key', setAt: Date.now() - 3 * 60 * MIN, item: { id: 9, title: 'Give the service key' } },
      { slot: 'old-one', setAt: null, item: null },
    ]));
    render(<ProgrammeScreen slug="prog-a" store={heard()} secrets={{ read }} />);
    toTab('Runs & claims');
    const section = await screen.findByRole('region', { name: STORED_TEXT.heading });
    const rows = within(section).getAllByRole('listitem');
    expect(rows.map((r) => r.getAttribute('data-slot'))).toEqual(['api-key', 'old-one']);
    expect(rows[0]!.textContent).toContain('api-key');
    expect(rows[0]!.textContent).toContain('Saved 3h ago');
    expect(rows[0]!.textContent).toContain(STORED_TEXT.askedBy('Give the service key'));
    expect(rows[1]!.textContent).toContain(STORED_TEXT.savedAt(null));
    expect(rows[1]!.textContent).toContain(STORED_TEXT.askedBy(null));
    expect(within(section).getAllByRole('button', { name: /Remove the stored secret/ })).toHaveLength(2);
    expect(section.textContent).not.toContain(SECRET_VALUE_TAIL);
  });

  it('a row\'s name, saved-when and asking item are separate parts, each with its rule, and a Remove\'s refusal and Removed are tinted (review 1416 F5)', async () => {
    const read = vi.fn(async () => answerOf([{ slot: 'api-key', setAt: Date.now() - 3 * 60 * MIN, item: { id: 9, title: 'Give the service key' } }]));
    render(<ProgrammeScreen slug="prog-a" store={heard()} secrets={{ read }} />);
    toTab('Runs & claims');
    const section = await screen.findByRole('region', { name: STORED_TEXT.heading });
    const row = within(section).getByRole('listitem');
    // The section carries the class every row rule is scoped to (review 1418 A3): renamed, each .pv-secrets rule would be dead.
    expect(row.closest('.pv-secrets')).toBe(section);
    // Three elements, never one run of text: "api-keySaved 3h agoAsked for by: …" was the unstyled row (review 1416 F5).
    const parts = ['.pv-secret-name', '.pv-secret-when', '.pv-secret-asker'].map((c) => row.querySelector(c));
    expect(parts.map((p) => p?.textContent)).toEqual(['api-key', 'Saved 3h ago', STORED_TEXT.askedBy('Give the service key')]);
    // …and each class the row draws has its rule in ledgers.css (vitest loads no stylesheet, so the rule is read as text).
    const css = stripComments(readFileSync(path.join(import.meta.dirname, '..', 'src', 'ledgers', 'ledgers.css'), 'utf8'));
    expect(effectiveValue(css, '.pv-secrets .pv-secret', 'display')).toBe('grid');
    expect(effectiveValue(css, '.pv-secrets .pv-secret-name', 'font')).toContain('var(--family-mono)');
    for (const sel of ['.pv-secrets .pv-secret-when', '.pv-secrets .pv-secret-asker']) expect(effectiveValue(css, sel, 'color'), sel).toBe('var(--ink-secondary)');
    expect(effectiveValue(css, '.pv-secrets .wi-refusal', 'background')).toBe('var(--status-dead-tint-solid)');
    expect(effectiveValue(css, '.pv-secrets .wi-status', 'background')).toBe('var(--accent-tint)');
    // A long refusal or status wraps inside the row, as its item-view twin does (review 1418 A6).
    for (const sel of ['.pv-secrets .wi-status', '.pv-secrets .wi-refusal']) expect(effectiveValue(css, sel, 'overflow-wrap'), sel).toBe('anywhere');
    expect(effectiveValue(css, '.wi-stored', 'display')).toBe('flex');
  });

  it('a store that could not be read says so; it is never drawn as a programme with no secrets', async () => {
    const read = vi.fn(async () => { throw new ApiError(503, { ok: false, error: 'secrets-unreadable' }); });
    render(<ProgrammeScreen slug="prog-a" store={heard()} secrets={{ read }} />);
    toTab('Runs & claims');
    const section = await screen.findByRole('region', { name: STORED_TEXT.heading });
    expect(within(section).getByRole('alert').textContent).toBe(STORED_TEXT.unreadable);
  });

  it('Remove asks for confirmation, removes that slot of this programme, and reads the list again', async () => {
    let slots: StoredSecretsAnswer['slots'] = [{ slot: 'api-key', setAt: NOW, item: null }];
    const read = vi.fn(async () => answerOf(slots));
    const remove = vi.fn<RemoveSecret>(async (_p, slot) => { slots = []; return { ok: true, slot }; });
    render(<ProgrammeScreen slug="prog-a" store={heard()} secrets={{ read, remove, stepUpDeps }} />);
    toTab('Runs & claims');
    const section = await screen.findByRole('region', { name: STORED_TEXT.heading });
    fireEvent.click(within(section).getByRole('button', { name: STORED_TEXT.removeLabel('api-key') }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain(STORED_TEXT.confirmTitle('api-key'));
    fireEvent.click(Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === STORED_TEXT.remove)!);
    await waitFor(() => expect(remove).toHaveBeenCalledWith('prog-a', 'api-key'));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('region', { name: STORED_TEXT.heading })).toBeNull());
  });

  it('reads the list again when one of this programme\'s secret items changes in the frame', async () => {
    const read = vi.fn(async () => answerOf([]));
    const store = heard({ waiting: waitingView({ items: [itemView({ id: 5, kind: 'secret', secretSlot: 'api-key' } as never)] }) });
    render(<ProgrammeScreen slug="prog-a" store={store} secrets={{ read }} />);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 5, kind: 'secret', secretSlot: 'api-key', state: 'checking', secretSet: { at: NOW, tail: '', masked: false, why: 'too-short' } } as never)] }) }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  it('reads the list again when an item\'s slot moves between nothing stored, stored with no record and unreadable (review 1418 A3)', async () => {
    const read = vi.fn(async () => answerOf([]));
    const at = (secretSet: unknown) => waitingView({ items: [itemView({ id: 5, kind: 'secret', secretSlot: 'api-key', state: 'checking', secretSet } as never)] });
    const store = heard({ waiting: at(null) });
    render(<ProgrammeScreen slug="prog-a" store={store} secrets={{ read }} />);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    act(() => store.setState({ waiting: at({ at: null, tail: '' }) }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    act(() => store.setState({ waiting: at({ unreadable: true }) }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
    act(() => store.setState({ waiting: at(null) }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(4));
  });
});

// The Runs section and Resume on the programme page (the runs rebuild, Task 19, D-8075; spec 2026-11-04 §8.5, §9.5, A55, F25).
// The page's two run reads are the test's own (`readers`); a hit is what `find` sends for a closed run.
describe('the programme page: Runs', () => {
  const T = Date.UTC(2026, 10, 2, 11, 20);
  const answerRow = (over: Partial<ProgrammeRow> = {}): ProgrammeRow => ({
    slug: 'prog-a', title: 'Programme A', currentWave: 2, waveOf: 5, claimedBy: 'coord-a',
    waves: { working: 1, waiting: 0, queued: 0, done: 1, failed: 0 }, lastMoveAt: Date.now() - 60_000, ending: null, ...over,
  });
  const hit = (over: Record<string, unknown> = {}): RunHit => ({
    id: 5, program: 'prog-a', programTitle: 'Programme A', runTitle: null, wave: 1, waveOf: 5, kind: 'work', reviews: null, state: 'done',
    project: 'project-a', workspace: null, branch: null, claimedBy: 'coord-a', openedAt: T - 1000, closedAt: T, closedBy: 'coordinator',
    closeDetail: null, ...over,
  }) as unknown as RunHit;
  const readersOf = (rows: ProgrammeRow[], hits: RunHit[] | 'fail' = []) => {
    const find = vi.fn(async () => {
      if (hits === 'fail') throw new TypeError('offline');
      return { ok: true as const, exact: null, runs: hits, reviewsOf: [], next: null };
    });
    return { find, readers: { find, programmes: async () => ({ ok: true as const, programmes: rows, closedToday: { operator: 0, sweep: 0, coordinator: 0 } }) } };
  };
  const coord = (over: Record<string, unknown> = {}) => fleetSession({ id: 'coord-a', project: 'project-a', role: 'coordinator', status: 'idle', lifecycle: 'running', ...over } as never);
  const runs = (...over: Record<string, unknown>[]) => over.map((o) => runRow({ program: 'prog-a', programTitle: 'Programme A', homeProject: 'project-a', claimedBy: 'coord-a', workspace: null, branch: null, ...o } as never));
  const resumeButtons = (): HTMLElement[] => screen.queryAllByRole('button', { name: /^resume/i });

  it('the header is a superset of the card: lamp and word, the line, the coordinator and its word, the wave counts', async () => {
    const { readers } = readersOf([answerRow()]);
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1, wave: 2, waveOf: 5 }), sessions: [coord()] })} readers={readers} />);
    const facts = await screen.findByTestId('programme-facts');
    await waitFor(() => expect(within(facts).getByText(/1 working · 0 waiting · 0 queued · 1 done/)).toBeTruthy());
    expect(within(facts).getByText('moving')).toBeTruthy();
    expect(within(facts).getByText(/^1 working · 1 done · moved/)).toBeTruthy();
    expect(within(facts).getByText('coord-a').closest('a')?.getAttribute('href')).toBe('/s/coord-a');
    expect(facts.textContent).toContain('alive');
    expect(screen.getByText('wave 2 of 5')).toBeTruthy();
  });

  it('an answer without a list (a proxy\'s {}) draws the page, the facts counted from the open runs, and never throws', async () => {
    const empty = { programmes: (async () => ({})) as never, find: (async () => ({})) as never };
    render(<ProgrammeScreen slug="prog-a" store={heard()} readers={empty} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Programme A' })).toBeTruthy();
    expect(screen.getByTestId('programme-facts')).toBeTruthy();
  });

  it('the header carries the pending-close line per reason', async () => {
    const { readers } = readersOf([answerRow({ pendingClose: [
      { reason: 'owner-gone', count: 2, soonestAt: Date.now() + 3 * 3_600_000 - 1000, armed: true },
      { reason: 'overtaken', count: 1, soonestAt: Date.now() + 5 * 60_000, armed: false },
    ] })]);
    render(<ProgrammeScreen slug="prog-a" store={heard()} readers={readers} />);
    expect(await screen.findByText('Owner gone: 2 · Overlord closes them in 3 h')).toBeTruthy();
    expect(screen.getByText(/^Overtaken by later waves: 1 · Overlord would close it in \d+ min$/)).toBeTruthy();
  });

  // Desktop polish wave 235 (spec 2026-12-03 §4): the Runs section is the Runs & claims tab's table, newest run first, each work
  // run's reviews indented beneath it, closed runs in the Finished fold.
  it('live runs newest first with each work run’s reviews beneath it', async () => {
    const { readers } = readersOf([answerRow()]);
    const view = render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs(
      { id: 10, wave: 1 }, { id: 11, wave: 2 }, { id: 12, wave: 2, kind: 'review', reviews: 11 }) })} readers={readers} />);
    await screen.findByTestId('programme-facts');
    toTab('Runs & claims');
    const rows = [...view.container.querySelectorAll<HTMLElement>('[data-testid="programme-runs"] > .prc-rows > li.prc-row')]
      .map((r) => `${r.dataset.nested === 'true' ? '  ' : ''}${r.dataset.run}`);
    expect(rows).toEqual(['11', '  12', '10']);
  });

  it('a stuck row carries its Abandon, and a healthy row none', async () => {
    const { readers } = readersOf([answerRow()]);
    const stuck = { reason: 'overtaken', cause: null, since: Date.now() - 86_400_000, closes: null };
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 10, wave: 1, stuck }, { id: 11, wave: 2 }) })} readers={readers} />);
    await screen.findByTestId('programme-facts');
    toTab('Runs & claims');
    expect(screen.getByRole('button', { name: 'Abandon run 10' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Abandon run 11' })).toBeNull();
  });

  it('closed runs read through find, a page of 50, in Finished with their close word and line', async () => {
    const { readers, find } = readersOf([answerRow()], [
      hit({ id: 5, state: 'done', closedBy: 'coordinator' }),
      hit({ id: 4, state: 'failed', closedAt: T - 86_400_000, closedBy: 'operator', closeDetail: 'abandon:overtaken' }),
    ]);
    render(<ProgrammeScreen slug="prog-a" store={heard()} readers={readers} />);
    toTab('Runs & claims');
    fireEvent.click(await screen.findByRole('button', { name: 'Finished · 2' }));
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ program: 'prog-a', scope: 'closed', limit: 50 }));
    const section = screen.getByTestId('programme-runs');
    expect(within(section).getByText('done')).toBeTruthy();
    expect(within(section).getByText(/^Closed by the coordinator, /)).toBeTruthy();
    expect(within(section).getByText('closed by you: overtaken')).toBeTruthy();
  });

  it('done reads with Closed by the coordinator on its line, and the date alone after a word that names the closer', async () => {
    const { readers } = readersOf([answerRow()], [hit({ id: 4, state: 'failed', closedBy: 'sweep', closeDetail: 'expired:never-started' })]);
    render(<ProgrammeScreen slug="prog-a" store={heard()} readers={readers} />);
    toTab('Runs & claims');
    fireEvent.click(await screen.findByRole('button', { name: /^Finished/ }));
    const row = screen.getByText('closed by Overlord: never started').closest('li')!;
    expect(row.textContent).not.toMatch(/Closed by/);
    expect(row.textContent).toMatch(/2 Nov/);
  });

  it('a failed closed runs read says Could not load closed waves. Try again. under Finished alone', async () => {
    const { readers, find } = readersOf([answerRow()], 'fail');
    const view = render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1 }) })} readers={readers} />);
    toTab('Runs & claims');
    fireEvent.click(await screen.findByRole('button', { name: /^Finished/ }));
    const runsPanel = screen.getByTestId('programme-runs');
    // Screen-wide: the closed runs' sentence is the one alert on the screen (the claims and signals reads answer, beforeEach).
    await waitFor(() => expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([expect.stringContaining('Could not load closed waves. Try again.')]));
    expect(within(runsPanel).getByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('programme-facts')).toBeTruthy();
    expect(view.container.querySelectorAll('[data-testid="programme-runs"] li.prc-row').length).toBe(1);
    find.mockImplementation(async () => ({ ok: true as const, exact: null, runs: [hit()], reviewsOf: [], next: null }));
    fireEvent.click(within(runsPanel).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(find).toHaveBeenCalledTimes(2);
  });

  // Desktop polish wave 234 (spec 2026-12-03 §2) replaced the two columns (o8, WM4) with three tabs: the Work map holds the goals
  // panel and the tree, Runs & claims the Runs section and Stored secrets, Waiting on you the Waiting card; one panel at a time.
  it('three tabs, one panel at a time: the Work map by default, the Runs section on Runs & claims, the Waiting card on Waiting on you', async () => {
    const { readers } = readersOf([answerRow()]);
    const view = render(<ProgrammeScreen slug="prog-a" store={heard()} readers={readers} />);
    await screen.findByTestId('programme-facts');
    expect(view.container.querySelector('.pv-two')).toBeNull();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('data-tab'))).toEqual(['work', 'runs', 'waiting']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    const panel = (): HTMLElement => screen.getByRole('tabpanel');
    expect(panel().querySelector('.pg-goals')).not.toBeNull();
    expect(panel().querySelector('[data-testid="programme-runs"]')).toBeNull();
    toTab('Runs & claims');
    expect(panel().getAttribute('aria-labelledby')).toBe(screen.getByRole('tab', { name: /^Runs & claims/ }).id);
    expect(panel().querySelector('[data-testid="programme-runs"]')).not.toBeNull();
    expect(panel().querySelector('.pg-goals')).toBeNull();
    toTab('Waiting on you');
    expect(panel().querySelector('section[aria-label="Waiting on you"]')).not.toBeNull();
    expect(panel().querySelector('[data-testid="programme-runs"]')).toBeNull();
    // Only the selected tab names its panel, and that panel is in the page: an unselected tab's id would name nothing drawn
    // (wave 1's second review, F1).
    const named = screen.getAllByRole('tab').map((t) => t.getAttribute('aria-controls'));
    expect(named).toEqual([null, null, panel().id]);
    expect(document.getElementById(named[2]!)).toBe(panel());
  });

  // Found by the browser leg: a caps answer with no cap in it threw inside the read's callback, an unhandled rejection the page
  // reported as an error. A malformed answer is the same as a failed read: the Active counter shows no cap.
  it('the Active counter reads the fleet\'s cap when the caps read answers one, and no cap (never a page error) when it answers none', async () => {
    const { readers } = readersOf([answerRow()]);
    const active = (): string | null | undefined => document.querySelector('.ph-counter[data-counter="active"] .ph-counter-value')?.textContent;
    const good = render(<ProgrammeScreen slug="prog-a" store={heard()} readers={readers} caps={async () => ({ caps: { maxConcurrentWorkers: 6 } }) as never} />);
    await waitFor(() => expect(active()).toMatch(/ \/ 6$/));
    good.unmount();
    render(<ProgrammeScreen slug="prog-a" store={heard()} readers={readers} caps={async () => ({}) as never} />);
    await screen.findByTestId('programme-facts');
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(active()).not.toMatch(/\//);
  });

  // The header's wiring on the screen (review 4952 F6): the programmes row's lifecycle reaches the door, a counter's tab reaches the
  // tabs, and Refresh reaches every read the screen holds (opening a tab filtered is wave 3's).
  it('with a lifecycle on its programmes row the header draws its door and state, a counter opens its tab, and Refresh asks the reads again', async () => {
    const { find } = readersOf([]);
    const programmes = vi.fn(async () => ({ ok: true as const, programmes: [answerRow({ lifecycle: 'paused' } as Partial<ProgrammeRow>)], closedToday: { operator: 0, sweep: 0, coordinator: 0 } }));
    const caps = vi.fn(async () => ({ caps: { maxConcurrentWorkers: 6 } }) as never);
    const claims = vi.fn(async () => ({ ok: true as const, claims: [], recentlyLapsed: [] }));
    const signals = vi.fn(async () => ({ ok: true, signals: { signals: { suite: { ok: false, why: 'unread' } } } }) as never);
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1 }) })} readers={{ find, programmes }} caps={caps}
      tabReaders={{ claims, signals }} />);
    expect(await screen.findByRole('button', { name: /^Resume programme / })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pause programme / })).toBeNull();
    expect(document.querySelector('.ph-head .ph-state')?.textContent).toBe('Paused');
    const selected = (): string | null => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')!.getAttribute('data-tab');
    expect(selected()).toBe('work');
    fireEvent.click(document.querySelector('.ph-counter[data-counter="waiting"]')!);
    expect(selected()).toBe('waiting');
    fireEvent.click(document.querySelector('.ph-counter[data-counter="stalled"]')!);
    expect(selected()).toBe('runs');
    await waitFor(() => expect(caps).toHaveBeenCalled());
    await waitFor(() => expect(claims).toHaveBeenCalled());
    // The live work run's suite is read once on arrival (review 5045 F2: and once more after Refresh, below).
    await waitFor(() => expect(signals).toHaveBeenCalledTimes(1));
    const goalsRead = vi.mocked(api.goals);
    const planRead = vi.mocked(api.plan);
    await waitFor(() => expect(goalsRead).toHaveBeenCalled());
    const asked = { programmes: programmes.mock.calls.length, caps: caps.mock.calls.length, goals: goalsRead.mock.calls.length,
      plan: planRead.mock.calls.length, find: find.mock.calls.length, claims: claims.mock.calls.length, signals: signals.mock.calls.length };
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(programmes.mock.calls.length).toBeGreaterThan(asked.programmes));
    await waitFor(() => expect(caps.mock.calls.length).toBeGreaterThan(asked.caps));
    // The goals and the plan (wave 1's second review, F2), the closed runs, and the Runs & claims tab's claims (wave 235).
    await waitFor(() => expect(goalsRead.mock.calls.length).toBeGreaterThan(asked.goals));
    await waitFor(() => expect(planRead.mock.calls.length).toBeGreaterThan(asked.plan));
    await waitFor(() => expect(find.mock.calls.length).toBeGreaterThan(asked.find));
    await waitFor(() => expect(claims.mock.calls.length).toBeGreaterThan(asked.claims));
    // Every drawn work run's suite is read again: the epoch moves the suite keys (review 5045 F2).
    await waitFor(() => expect(signals.mock.calls.length).toBe(asked.signals + 1));
  });

  // The row memo on the real screen, with a plan read in (review 5053 F2, P2, P3). Each row's facts are decided once per draw of
  // that row (`runRowFacts`, counted), so a draw the memo saved is a call that never happens.
  it('with a plan read in, a frame or a tick draws no unchanged Finished row again; a live row moves with the clock, and Refresh brings a new ticket and suite to a Finished row', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      const now = Date.now();
      vi.setSystemTime(now);
      const counts = Object.fromEntries(WORK_GROUPS.map((g) => [g, 0]));
      const ticketOf = (key: string, runId: number) => ({
        key, title: key, status: 'working', group: 'in-progress', reason: null, epic: { key: 'epic-a', title: 'Epic A' }, phases: [],
        runId, wave: null, doneAt: null, itemIds: [], lastFailedRunId: null,
      });
      const workOf = (...items: ReturnType<typeof ticketOf>[]) => ({
        source: 'plan', end: null, verdicts: 'read', counts, items, phases: [], notInPhase: [], epics: [], initiatives: [], doneWhen: [],
        beforePlan: null, runs: null,
      });
      vi.spyOn(api, 'plan').mockResolvedValue({ ok: true, plan: PLAN, work: workOf(ticketOf('t-1', 1), ticketOf('t-5', 5)) } as never);
      const { find } = readersOf([], [hit({ id: 5, closedAt: now - 3 * 24 * 60 * MIN })]);
      const signals = vi.fn(async () => ({ ok: true, signals: { signals: { suite: { ok: true, value: 'green' } } } }) as never);
      const signalsOf = (id: number): number => signals.mock.calls.filter((c) => (c as unknown[])[0] === id).length;
      // The live run moved 4m 45s ago: the tick below moves its words to "5m ago".
      const liveRun = runs({ id: 1, lastMoveAt: now - 4 * MIN - 45_000 });
      const store = heard({ runs: liveRun, sessions: [coord()] });
      render(<ProgrammeScreen slug="prog-a" store={store} readers={{ find, programmes: async () => ({ ok: true as const, programmes: [answerRow()], closedToday: { operator: 0, sweep: 0, coordinator: 0 } }) }}
        tabReaders={{ claims: async () => ({ ok: true as const, claims: [], recentlyLapsed: [] }), signals }} />);
      toTab('Runs & claims');
      const rowOf = (id: number): HTMLElement | null => document.querySelector<HTMLElement>(`li.prc-row[data-run="${id}"]`);
      await waitFor(() => expect(rowOf(1)?.querySelector('[data-col="ticket"]')?.textContent).toContain('t-1'));
      fireEvent.click(screen.getByRole('button', { name: /^Finished/ }));
      await waitFor(() => expect(rowOf(5)?.querySelector('[data-col="ticket"]')?.textContent).toContain('t-5'));
      await waitFor(() => expect(signalsOf(5)).toBe(1));
      const facts = vi.mocked(runRowFacts);
      const drawsOf = (id: number): number => facts.mock.calls.filter((c) => c[0].run.id === id).length;
      // A list frame, a fleet frame and a runs frame that moves no run of this programme: the screen draws again, the rows do not.
      facts.mockClear();
      act(() => store.setState({ waiting: waitingView() }));
      act(() => store.setState({ sessions: [coord({ status: 'working' })] }));
      act(() => store.setState({ runs: [...liveRun] }));
      expect(drawsOf(5), 'the Finished row drawn again by a frame').toBe(0);
      // The clock: the live row reads it and moves; the Finished row's words do not move, so it is not drawn again.
      facts.mockClear();
      const lastOf = (id: number): string => rowOf(id)!.querySelector('[data-col="last"]')!.textContent ?? '';
      expect(lastOf(1)).toContain('4m ago');
      act(() => { vi.advanceTimersByTime(30_000); });
      expect(lastOf(1)).toContain('5m ago');
      expect(drawsOf(1)).toBeGreaterThanOrEqual(1);
      expect(drawsOf(5), 'the Finished row drawn again by the clock').toBe(0);
      // Refresh: a new plan read reaches the Finished row's ticket, and its suite is read again (the closed suite key's epoch).
      vi.mocked(api.plan).mockResolvedValue({ ok: true, plan: PLAN, work: workOf(ticketOf('t-1', 1), ticketOf('t-6', 5)) } as never);
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
      await waitFor(() => expect(rowOf(5)?.querySelector('[data-col="ticket"]')?.textContent).toContain('t-6'));
      await waitFor(() => expect(signalsOf(5)).toBe(2));
    } finally {
      vi.useRealTimers();
    }
  });

  // A press that draws held rows and then meets a failed page (review 5061 R3-F1). With 50 rows held and 40 drawn, the press draws
  // the last 10 held rows at once and asks for the next page. That page is rejected here under the case's control: the press's 10
  // rows stay drawn and are said, as a fresh node in the one polite region; the failed page keeps its own alert and Try again; and
  // only the unfilled part of the press is dropped, so the page Try again reads draws nothing until the next press.
  it('a Show more press that draws held rows and then meets a failed page says the rows it drew, keeps them, and carries nothing into Try again', async () => {
    const at = Date.now();
    const closedHit = (id: number): RunHit => hit({ id, wave: id, waveOf: null, closedAt: at - id * MIN });
    const first = Array.from({ length: 50 }, (_, i) => closedHit(i + 1));
    const second = Array.from({ length: 30 }, (_, i) => closedHit(i + 51));
    const page2: { reject?: (e: unknown) => void } = {};
    let pagesAsked = 0;
    const find = vi.fn(async (q: { beforeAt?: number }) => {
      if (q.beforeAt === undefined) return { ok: true as const, exact: null, runs: first, reviewsOf: [], next: { beforeAt: 1, beforeId: 1 } };
      pagesAsked += 1;
      if (pagesAsked === 1) return new Promise<never>((_, reject) => { page2.reject = reject; });
      return { ok: true as const, exact: null, runs: second, reviewsOf: [], next: null };
    });
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: [] })}
      readers={{ find: find as never, programmes: async () => ({ ok: true as const, programmes: [answerRow()], closedToday: { operator: 0, sweep: 0, coordinator: 0 } }) }}
      tabReaders={{ claims: async () => ({ ok: true as const, claims: [], recentlyLapsed: [] }), signals: vi.fn(() => new Promise<never>(() => {})) }} />);
    toTab('Runs & claims');
    const panel = screen.getByTestId('programme-runs');
    const drawn = (): number => panel.querySelectorAll('.prc-fold-body li.prc-row').length;
    const more = (): HTMLElement => within(panel).getByRole('button', { name: 'Show 20 more' });
    const region = (): Element => panel.querySelector('.prc-more-said')!;
    // Before each press the case lets the last answer's effects run: a press made between an answer's draw and its effects is the
    // carried ordering edge (the press is taken by the answer's effect before its own rows draw), not this case's subject.
    const settle = async (): Promise<void> => { await act(async () => { await Promise.resolve(); }); };
    // No run is live, so Finished starts open with its first 20 rows.
    await waitFor(() => expect(drawn()).toBe(20));
    await settle();
    fireEvent.click(more());
    expect(drawn()).toBe(40);
    expect(region().textContent).toBe(moreShownWords(20));
    // The partial press: the last 10 held rows draw at once and the next page is asked for.
    fireEvent.click(more());
    expect(drawn()).toBe(50);
    await waitFor(() => expect(page2.reject).toBeDefined());
    expect(region().textContent).toBe(READING_MORE);
    const reading = region().firstChild!;
    await act(async () => { page2.reject!(new TypeError('offline')); await Promise.resolve(); });
    await waitFor(() => expect(within(panel).getByRole('alert').textContent).toContain(CLOSED_FAILED));
    expect(drawn(), 'the rows the press drew stay drawn').toBe(50);
    expect(region().getAttribute('role')).toBe('status');
    expect(region().textContent, 'the rows the press drew are said').toBe(moreShownWords(10));
    expect(region().firstChild).not.toBe(reading);
    expect(reading.isConnected).toBe(false);
    expect(within(panel).getByRole('button', { name: 'Try again' })).toBeTruthy();
    // Try again reads the page; the unfilled part of the press is not carried into it, so nothing more is drawn until a press.
    fireEvent.click(within(panel).getByRole('button', { name: 'Try again' }));
    // The page has landed once the fold holds all 80 runs with none to come; its effects are flushed before the next press.
    await waitFor(() => expect(within(panel).getByRole('button', { name: /^Finished/ }).textContent).toBe(finishedHeading(80, false)));
    await settle();
    expect(within(panel).queryByRole('alert')).toBeNull();
    expect(find.mock.calls.filter((c) => c[0].beforeAt !== undefined)).toHaveLength(2);
    expect(drawn(), 'nothing carried into Try again').toBe(50);
    fireEvent.click(more());
    expect(drawn()).toBe(70);
    expect(region().textContent).toBe(moreShownWords(20));
  });

  it('the arrow keys, Home and End move between the tabs and select as they go, and only the selected tab is in the tab order', async () => {
    const { readers } = readersOf([answerRow()]);
    render(<ProgrammeScreen slug="prog-a" store={heard()} readers={readers} />);
    await screen.findByTestId('programme-facts');
    const list = screen.getByRole('tablist');
    const selected = (): string | null => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')!.getAttribute('data-tab');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(selected()).toBe('runs');
    expect(document.activeElement?.getAttribute('data-tab')).toBe('runs');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(selected()).toBe('work');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(selected()).toBe('waiting');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(selected()).toBe('work');
    fireEvent.keyDown(list, { key: 'End' });
    expect(selected()).toBe('waiting');
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
  });

  describe('Resume sits once on the head (F25, A46, A55, A60)', () => {
    const gone = coord({ status: 'dead', lifecycle: 'orphan' });
    it('shows from coordinatorGone, once, and no row carries it', async () => {
      const { readers } = readersOf([answerRow({ coordinatorGone: true })]);
      const view = render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1 }, { id: 2, wave: 3 }), sessions: [coord()] })} readers={readers} />);
      const facts = await screen.findByTestId('programme-facts');
      await waitFor(() => expect(resumeButtons().length).toBe(1));
      expect(facts.contains(resumeButtons()[0]!)).toBe(true);
      toTab('Runs & claims');
      expect(view.container.querySelector('.run-resume')).toBeNull();
      expect(within(screen.getByTestId('programme-runs')).queryByRole('button', { name: /resume/i })).toBeNull();
    });
    it('an owner-gone row carries Abandon and never Resume', async () => {
      const { readers } = readersOf([answerRow({ coordinatorGone: true })]);
      const stuck = { reason: 'owner-gone', cause: null, since: Date.now() - 86_400_000, closes: null };
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 10, stuck, coordinatorGone: true }), sessions: [gone] })} readers={readers} />);
      await waitFor(() => expect(resumeButtons().length).toBe(1));
      toTab('Runs & claims');
      const rows = within(screen.getByTestId('programme-runs'));
      expect(rows.getByRole('button', { name: 'Abandon run 10' })).toBeTruthy();
      expect(rows.queryByRole('button', { name: /resume/i })).toBeNull();
    });
    it('a claimant with no fleet row still shows it', async () => {
      const { readers } = readersOf([answerRow({ coordinatorGone: true })]);
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1 }), sessions: [] })} readers={readers} />);
      await waitFor(() => expect(resumeButtons().length).toBe(1));
    });
    it('a live coordinator shows none', async () => {
      const { readers } = readersOf([answerRow({ coordinatorGone: false })]);
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1 }), sessions: [coord()] })} readers={readers} />);
      await screen.findByTestId('programme-facts');
      expect(resumeButtons()).toEqual([]);
    });
    it('an older server with no field reads coordinatorPresence', async () => {
      const { readers } = readersOf([answerRow()]);
      const deadStore = heard({ runs: runs({ id: 1 }), sessions: [gone] });
      render(<ProgrammeScreen slug="prog-a" store={deadStore} readers={readers} />);
      await waitFor(() => expect(resumeButtons().length).toBe(1));
      cleanup();
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1 }), sessions: [] })} readers={readers} />);
      await screen.findByTestId('programme-facts');
      expect(resumeButtons()).toEqual([]);
    });
    it('coordinatorGone false hides it over a presence of dead, as a substrate fault sends (D-7370)', async () => {
      const { readers } = readersOf([answerRow({ coordinatorGone: false })]);
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: runs({ id: 1 }), sessions: [gone] })} readers={readers} />);
      await screen.findByTestId('programme-facts');
      expect(resumeButtons()).toEqual([]);
    });
    it('an all-terminal programme with a gone coordinator shows it on its head, and a frame not yet heard hides it', async () => {
      const ended = answerRow({ coordinatorGone: true, ending: { outcome: 'complete', waves: 2, neverStarted: 0, closedBy: null }, currentWave: null });
      const { readers } = readersOf([ended], [hit({ id: 7 })]);
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: [], sessions: [gone] })} readers={readers} />);
      await waitFor(() => expect(resumeButtons().length).toBe(1));
      cleanup();
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: [], runsFrameSeen: false, sessions: [gone] })} readers={readers} />);
      await screen.findByTestId('programme-facts');
      expect(resumeButtons()).toEqual([]);
    });
    it('Resume from the head of an all-terminal programme calls the reclaim for its newest run\'s claimant', async () => {
      const ended = answerRow({ coordinatorGone: true, ending: { outcome: 'complete', waves: 2, neverStarted: 0, closedBy: null }, currentWave: null });
      const { readers } = readersOf([ended], [hit({ id: 6, wave: 1 }), hit({ id: 7, wave: 2 })]);
      const reclaim = vi.spyOn(api, 'reclaimRun').mockResolvedValue({ program: 'prog-a', runIds: [6, 7], from: 'coord-a', to: 'coord-b' });
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: [], sessions: [gone, coord({ id: 'coord-b' })] })} readers={readers} />);
      await waitFor(() => expect(resumeButtons().length).toBe(1));
      fireEvent.click(resumeButtons()[0]!);
      expect(await screen.findByText(/coord-a claims run 7/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /cannot be revived/i }));
      fireEvent.change(await screen.findByRole('combobox', { name: /hand run 7 to a coordinator/i }), { target: { value: 'coord-b' } });
      fireEvent.click(screen.getByRole('button', { name: 'Reclaim' }));
      await waitFor(() => expect(reclaim).toHaveBeenCalledWith(7, 'coord-b'));
    });
  });
});

describe('the programme view: ratifying Goals', () => {
  const unrecorded = { ratified: false, why: 'unrecorded', source: null } as const;
  const asked = () => goals({ pinRatification: unrecorded });

  it('a ratify posts the stamp the panel rendered, then reads the Goals again', async () => {
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: asked() });
    const ratify = vi.spyOn(api, 'ratifyGoals').mockResolvedValue({ ok: true, changed: true, goals: asked() });
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ratify' }));
    await waitFor(() => expect(ratify).toHaveBeenCalledWith('prog-a', { pin: { inShortAt: asked().inShortAt } }));
    await waitFor(() => expect(api.goals).toHaveBeenCalledTimes(2));
  });

  it('a 409 goals-changed reads again and says the goals changed', async () => {
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: asked() });
    vi.spyOn(api, 'ratifyGoals').mockRejectedValue(new ApiError(409, { ok: false, error: 'goals-changed' }));
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ratify' }));
    expect(await screen.findByText(LEDGER_REFUSAL_TEXT['goals-changed'])).toBeTruthy();
    await waitFor(() => expect(api.goals).toHaveBeenCalledTimes(2));
  });

  it('a 404 from a server without the door hides the button and says the server does not offer it', async () => {
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: asked() });
    vi.spyOn(api, 'ratifyGoals').mockRejectedValue(new ApiError(404, { ok: false, error: 'not-found' }));
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ratify' }));
    expect(await screen.findByText('This server does not offer ratifying goals.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ratify' })).toBeNull();
  });

  it('auth-off while sign-in is dark hides the button and says ratifying needs sign-in', async () => {
    vi.spyOn(api, 'goals').mockResolvedValue({ ok: true, goals: asked() });
    vi.spyOn(api, 'ratifyGoals').mockRejectedValue(new ApiError(501, { ok: false, error: 'auth-off' }));
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ratify' }));
    expect(await screen.findByText('Ratifying goals needs sign-in, which is off on this server.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ratify' })).toBeNull();
  });
});

// The Work card on the programme page (programme work map WM4, D-8823; spec 2026-11-16 §5 and §5.1; plan Task WM4). The page reads
// the plan on arrival and again when its key moves, keeps the last view the card drew, and passes the card its links. The card's
// own words and layout are `work-card.test.tsx`'s; this block is what the PAGE does with the answer.
describe('the programme page: the Work card (WM4)', () => {
  const ZERO = Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;
  const ticket = (key: string, title: string, status: 'done' | 'working', over: Record<string, unknown> = {}) => ({
    key, title, status, group: status === 'done' ? 'done' : 'in-progress', reason: null, epic: { key: 'epic-a', title: 'Epic A' }, phases: [],
    runId: null, wave: null, doneAt: null, itemIds: [], lastFailedRunId: null, ...over,
  });
  const workView = (over: Partial<WorkMapView> = {}): WorkMapView => ({
    source: 'plan', end: null, verdicts: 'read', counts: { ...ZERO, done: 1, 'in-progress': 1 },
    items: [ticket('t-1', 'First ticket', 'done'), ticket('t-2', 'Second ticket', 'working', { runId: 12, itemIds: [7] })] as never,
    phases: [{ key: 'p1', number: 1, title: 'First phase', summary: '', finish: null, counts: { ...ZERO, done: 1, 'in-progress': 1 }, carried: 0,
      carriedOut: [], wholeEpics: [], items: ['t-1', 't-2'] }],
    notInPhase: [],
    epics: [{ key: 'epic-a', title: 'Epic A', done: 1, total: 2, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 1, items: ['t-1', 't-2'],
      checkpoints: [{ key: 'c-1', title: 'Guide accepted', kind: 'acceptance', state: 'open', metAt: null, evidence: null, url: null }] }],
    initiatives: [], doneWhen: [], beforePlan: null, runs: null, ...over,
  });
  const answers = (work: unknown) => vi.spyOn(api, 'plan').mockResolvedValue({ ok: true, plan: PLAN, work } as never);
  // Since desktop polish wave 234 the map is the Work map tab's body (`WorkMapTab`, `.wk-card`), drawn under the goals panel; its
  // `data-work` says what the read has come to: `reading`, `absent` (an older server) or `card` (the map's answer, a note included).
  const card = (): HTMLElement => screen.getByRole('tabpanel', { name: /^Work map/ }).querySelector<HTMLElement>('.wk-card')!;
  const mapDrawn = (): Promise<void> => waitFor(() => expect(card().getAttribute('data-work')).toBe('card'));
  const headlineOf = (): string | null => card().querySelector('.wk-headline')!.textContent;
  const flush = () => act(async () => { await Promise.resolve(); });

  it('the Work map tab draws the goals panel first, the key documents panel folded under it (wave 239), then the map', async () => {
    answers(workView());
    const keyDocs = vi.fn(async () => ({ s: 'unreachable' }) as const);
    render(<ProgrammeScreen slug="prog-a" store={heard()} keyDocs={keyDocs} />);
    await mapDrawn();
    const goals = card().querySelector('.pg-goals')!;
    const slot = card().querySelector<HTMLElement>('[data-slot="programme-documents"]')!;
    expect(goals.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slot.compareDocumentPosition(card().querySelector('.wk-headline')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slot.hidden).toBe(false);
    const head = within(slot).getByRole('button', { name: /^Documents/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    // The panel's heading sits between the goals' and the tree's, so a screen reader reads them in that order.
    expect([...card().querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['Goals', expect.stringMatching(/^▸Documents/), 'Work']);
    expect(api.plan).toHaveBeenCalledWith('prog-a');
    expect(headlineOf()).toBe('1 of 2 done');
  });

  it('the key documents are read once on arrival, in the home project; a tab switch reads nothing, Refresh reads once more (wave 239)', async () => {
    answers(workView());
    const keyDocs = vi.fn(async () => ({ s: 'unreachable' }) as const);
    render(<ProgrammeScreen slug="prog-a" store={heard()} keyDocs={keyDocs} />);
    await mapDrawn();
    await waitFor(() => expect(within(card()).getByRole('button', { name: /^Documents/ }).textContent).toContain('not read'));
    expect(keyDocs.mock.calls).toEqual([['project-a', 'prog-a']]);
    toTab('Runs & claims');
    toTab('Work map');
    await mapDrawn();
    // The folded head shows the count it already holds on the way back, read nothing again.
    expect(within(card()).getByRole('button', { name: /^Documents/ }).textContent).toContain('not read');
    expect(keyDocs).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(keyDocs).toHaveBeenCalledTimes(2));
  });

  it('with no home project the key documents are asked in the coordinator session\'s project; with neither, nothing is asked (wave 239)', async () => {
    answers(workView());
    const keyDocs = vi.fn(async () => ({ s: 'unreachable' }) as const);
    const homeless = [runRow({ id: 1, program: 'prog-a', state: 'working', wave: 2, waveOf: 5, programTitle: 'Programme A', claimedBy: 'lane-a-coord' } as never)];
    const sessions = [fleetSession({ id: 'lane-a-coord', project: 'project-b' })];
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: homeless, sessions } as never)} keyDocs={keyDocs} />);
    await mapDrawn();
    await waitFor(() => expect(keyDocs.mock.calls).toEqual([['project-b', 'prog-a']]));
    cleanup();
    const nobody = vi.fn(async () => ({ s: 'unreachable' }) as const);
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: [{ ...homeless[0]!, claimedBy: null }] } as never)} keyDocs={nobody} />);
    await mapDrawn();
    const head = within(card()).getByRole('button', { name: /^Documents/ });
    fireEvent.click(head);
    expect(await screen.findByText('No run names this programme\'s project yet, so its documents cannot be listed.')).toBeTruthy();
    expect(nobody).not.toHaveBeenCalled();
  });

  // Fix round 1 (review 5169 F1, F2): an idle programme, with no home project and no run that names a coordinator, so the
  // project choice falls back on the programmes row's claimant. Its one run is closed and names nobody.
  const idleRuns = [runRow({ id: 1, program: 'prog-a', state: 'done', wave: 2, waveOf: 5, programTitle: 'Programme A', claimedBy: null, closedAt: NOW - MIN } as never)];
  const idleRow = { slug: 'prog-a', title: 'Programme A', currentWave: null, waveOf: null, claimedBy: 'lane-a-coord',
    waves: { working: 0, waiting: 0, queued: 0, done: 2, failed: 0 }, lastMoveAt: Date.now() - 60_000, ending: null } as ProgrammeRow;
  const listOf = (rows: ProgrammeRow[]) => ({ ok: true as const, programmes: rows, closedToday: { operator: 0, sweep: 0, coordinator: 0 } });
  const noFind = (async () => ({ ok: true as const, exact: null, runs: [], reviewsOf: [], next: null })) as never;
  const NO_PROJECT_SENTENCE = 'No run names this programme\'s project yet, so its documents cannot be listed.';

  it('with no home project and no run naming a coordinator, the key documents are asked in the programmes row\'s claimant\'s project (wave 239 fix round 1)', async () => {
    answers(workView());
    const keyDocs = vi.fn(async () => ({ s: 'unreachable' }) as const);
    const sessions = [fleetSession({ id: 'lane-a-coord', project: 'project-b' })];
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: idleRuns, sessions } as never)} keyDocs={keyDocs}
      readers={{ programmes: async () => listOf([idleRow]), find: noFind }} />);
    await mapDrawn();
    await waitFor(() => expect(keyDocs.mock.calls).toEqual([['project-b', 'prog-a']]));
  });

  it('until the programmes row is heard the open panel says it is reading, never that no run names the project; then it reads once, in the row\'s project (wave 239 fix round 1)', async () => {
    answers(workView());
    const keyDocs = vi.fn(async () => KEY_DOCS_OK);
    const sessions = [fleetSession({ id: 'lane-a-coord', project: 'project-b' })];
    let release: (a: ReturnType<typeof listOf>) => void = () => {};
    render(<ProgrammeScreen slug="prog-a" store={heard({ runs: idleRuns, sessions } as never)} keyDocs={keyDocs}
      readers={{ programmes: () => new Promise((r) => { release = r; }), find: noFind }} />);
    await mapDrawn();
    const head = within(card()).getByRole('button', { name: /^Documents/ });
    fireEvent.click(head);
    // The runs and the sessions are heard; the row is not.
    await flush();
    expect(screen.getByText('Reading the programme\'s documents.')).toBeTruthy();
    expect(screen.queryByText(NO_PROJECT_SENTENCE)).toBeNull();
    expect(keyDocs).not.toHaveBeenCalled();
    await act(async () => { release(listOf([idleRow])); });
    await waitFor(() => expect(head.textContent).toContain('3 documents'));
    expect(keyDocs.mock.calls).toEqual([['project-b', 'prog-a']]);
    expect(screen.queryByText(NO_PROJECT_SENTENCE)).toBeNull();
  });

  it('once the programmes read has answered without a row (a failure, or an older server), the panel says no run names the project, and does not read for good (wave 239 fix round 1)', async () => {
    const sessions = [fleetSession({ id: 'lane-a-coord', project: 'project-b' })];
    const arms: readonly (readonly [string, () => Promise<never>])[] = [
      ['a failed read', async () => { throw new TypeError('offline'); }],
      ['an older server', (async () => ({})) as () => Promise<never>],
    ];
    for (const [arm, programmes] of arms) {
      answers(workView());
      const keyDocs = vi.fn(async () => KEY_DOCS_OK);
      render(<ProgrammeScreen slug="prog-a" store={heard({ runs: idleRuns, sessions } as never)} keyDocs={keyDocs}
        readers={{ programmes, find: noFind }} />);
      await mapDrawn();
      fireEvent.click(within(card()).getByRole('button', { name: /^Documents/ }));
      expect(await screen.findByText(NO_PROJECT_SENTENCE), arm).toBeTruthy();
      expect(screen.queryByText('Reading the programme\'s documents.'), arm).toBeNull();
      expect(keyDocs, arm).not.toHaveBeenCalled();
      cleanup();
      localStorage.clear();
    }
  });

  it('a key document opens through the screen\'s Docs drawer, as the goals\' Spec link does (wave 239)', async () => {
    answers(workView());
    const keyDocs = vi.fn(async () => KEY_DOCS_OK);
    render(<ProgrammeScreen slug="prog-a" store={heard()} keyDocs={keyDocs} />);
    await mapDrawn();
    const head = within(card()).getByRole('button', { name: /^Documents/ });
    await waitFor(() => expect(head.textContent).toContain('3 documents'));
    fireEvent.click(head);
    const link = within(card()).getByRole('link', { name: 'prog a design' });
    expect(link.getAttribute('href')).toBe('/docs/project-a/specs/2026-12-01-prog-a-design.md');
    history.replaceState(null, '', '/programmes/prog-a');
    fireEvent.click(link);
    expect(location.pathname).toBe('/programmes/prog-a');   // the page stays; the drawer opens over it
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('the goals panel draws the two bars and the numbered definition of done, each item ticked when proved', async () => {
    answers(workView({ doneWhen: [{ text: 'The tree shows the plan', proved: true }, { text: 'A live check', proved: false }] }));
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    await mapDrawn();
    const goals = card().querySelector('.pg-goals') as HTMLElement;
    expect([...goals.querySelectorAll('.pw-bar')].map((b) => b.textContent)).toEqual(['Tickets1/2 (50%)', 'Checkpoints met0/1 (0%)']);
    expect(within(goals).getByRole('heading', { name: 'Definition of done, 1 of 2 proved' })).toBeTruthy();
    const items = [...goals.querySelectorAll('ol.pw-donewhen-list > li')] as HTMLElement[];
    expect(items.map((i) => [i.querySelector('.pw-donewhen-text')?.textContent, i.querySelector('.sr-only')?.textContent])).toEqual([
      ['The tree shows the plan', 'proved'], ['A live check', 'not proved'],
    ]);
    // In order: the strip, In short, the bars, then Changed since approval.
    const order = ['.pw-goals-strip', '.pg-goals-short', '.pw-progress', '.pg-goals-changes'].map((s) => goals.querySelector(s)!);
    for (let i = 1; i < order.length; i++) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a run of this programme moving re-reads the plan, and a run of another programme does not', async () => {
    answers(workView());
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await mapDrawn();
    expect(api.plan).toHaveBeenCalledTimes(1);
    act(() => store.setState({ runs: [...live, runRow({ id: 90, program: 'prog-b', state: 'working' })] }));
    await flush();
    expect(api.plan).toHaveBeenCalledTimes(1);
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    await waitFor(() => expect(api.plan).toHaveBeenCalledTimes(2));
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging', stuck: { reason: 'overtaken', cause: null, since: Date.now(), closes: null } } as never] }));
    await waitFor(() => expect(api.plan).toHaveBeenCalledTimes(3));
  });

  it('an item of this programme moving re-reads the plan, and an item of another programme does not', async () => {
    answers(workView());
    const store = heard({ waiting: waitingView({ items: [itemView({ id: 7 })] }) });
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await mapDrawn();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 7 }), itemView({ id: 8, program: 'prog-b' })] }) }));
    await flush();
    expect(api.plan).toHaveBeenCalledTimes(1);
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 7, state: 'checking' } as never)] }) }));
    await waitFor(() => expect(api.plan).toHaveBeenCalledTimes(2));
  });

  it('an answer with no work (an older server) says the work map needs a newer server, and draws no map', async () => {
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    await waitFor(() => expect(api.plan).toHaveBeenCalledTimes(1));
    await flush();
    expect(card().getAttribute('data-work')).toBe('absent');
    expect(within(card()).getByText('The work map needs a newer server.')).toBeTruthy();
    expect(card().querySelector('.wk-headline, .pw-tree')).toBeNull();
  });

  it('nothing is drawn for the work until the first read answers', async () => {
    let answer: (v: never) => void = () => {};
    vi.spyOn(api, 'plan').mockReturnValue(new Promise((r) => { answer = r as never; }));
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    expect(card().getAttribute('data-work')).toBe('reading');
    expect(card().querySelector('.wk-headline, .wk-note')).toBeNull();
    await act(async () => { answer({ ok: true, plan: PLAN, work: workView() } as never); });
    expect(card().getAttribute('data-work')).toBe('card');
  });

  it('a slow answer that arrives after a newer read has answered is dropped', async () => {
    const pending: Array<(v: never) => void> = [];
    vi.spyOn(api, 'plan').mockImplementation(() => new Promise((r) => { pending.push(r as never); }));
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await waitFor(() => expect(pending.length).toBe(1));
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    await waitFor(() => expect(pending.length).toBe(2));
    await act(async () => { pending[1]!({ ok: true, plan: PLAN, work: workView({ counts: { ...ZERO, done: 2 } }) } as never); });
    expect(headlineOf()).toBe('2 of 2 done');
    await act(async () => { pending[0]!({ ok: true, plan: PLAN, work: workView() } as never); });
    expect(headlineOf()).toBe('2 of 2 done');
  });

  it('a view followed by an answer with no work draws no card, and a failed read after that has no last view to keep (review 2922 F4)', async () => {
    answers(workView());
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await mapDrawn();
    vi.spyOn(api, 'plan').mockResolvedValue({ ok: true, plan: PLAN });
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    await waitFor(() => expect(card().getAttribute('data-work')).toBe('absent'));
    vi.spyOn(api, 'plan').mockRejectedValue(new TypeError('offline'));
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'awaiting-review' }] }));
    await screen.findByText('The work could not be read: offline');
    expect(card().querySelector('.wk-headline')).toBeNull();
  });

  it('a slow failure that arrives after a newer read has answered is dropped (review 2922 F5)', async () => {
    const pending: Array<{ ok: (v: never) => void; fail: (e: unknown) => void }> = [];
    vi.spyOn(api, 'plan').mockImplementation(() => new Promise((ok, fail) => { pending.push({ ok: ok as never, fail }); }));
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await waitFor(() => expect(pending.length).toBe(1));
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    await waitFor(() => expect(pending.length).toBe(2));
    await act(async () => { pending[1]!.ok({ ok: true, plan: PLAN, work: workView({ counts: { ...ZERO, done: 2 } }) } as never); });
    expect(headlineOf()).toBe('2 of 2 done');
    await act(async () => { pending[0]!.fail(new ApiError(503, { ok: false, error: 'plan-store-down' })); });
    expect(headlineOf()).toBe('2 of 2 done');
    expect(within(card()).queryByRole('alert')).toBeNull();
  });

  it('a work with an unreadable word this build cannot word is a failed read, and a view missing a list does not throw (review 2922 F3)', async () => {
    answers({ unreadable: 'new-word' });
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    expect(await screen.findByText('The work could not be read: unreadable answer')).toBeTruthy();
    answers(workView());
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    await waitFor(() => expect(headlineOf()).toBe('1 of 2 done'));
    answers({ ...workView(), epics: undefined });
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'awaiting-review' }] }));
    expect((await within(card()).findByRole('alert')).textContent).toBe('The work could not be read: unreadable answer');
    expect(headlineOf()).toBe('1 of 2 done');
  });

  it('a failed read keeps the last view and says the read failed', async () => {
    answers(workView());
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await mapDrawn();
    expect(headlineOf()).toBe('1 of 2 done');
    vi.spyOn(api, 'plan').mockRejectedValue(new ApiError(503, { ok: false, error: 'plan-store-down' }));
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    const alert = await within(card()).findByRole('alert');
    expect(alert.textContent).toBe('The work could not be read: plan-store-down');
    expect(headlineOf()).toBe('1 of 2 done');
    expect(within(card()).getByText('Second ticket')).toBeTruthy();
    // The next good read clears the note and draws the new view.
    answers(workView({ counts: { ...ZERO, done: 2 } }));
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'done' }] }));
    await waitFor(() => expect(within(card()).queryByRole('alert')).toBeNull());
    expect(headlineOf()).toBe('2 of 2 done');
  });

  it('a failed read with no word of its own says what the transport said', async () => {
    answers(workView());
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await mapDrawn();
    vi.spyOn(api, 'plan').mockRejectedValue(new TypeError('offline'));
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    expect((await within(card()).findByRole('alert')).textContent).toBe('The work could not be read: offline');
  });

  it('an unreadable work keeps the last view and says so', async () => {
    answers(workView());
    const store = heard();
    render(<ProgrammeScreen slug="prog-a" store={store} />);
    await mapDrawn();
    answers({ unreadable: 'run-unreadable' });
    act(() => store.setState({ runs: [{ ...live[0]!, state: 'merging' }] }));
    expect((await within(card()).findByRole('alert')).textContent).toBe('The work could not be read: the runs could not be read');
    expect(headlineOf()).toBe('1 of 2 done');
  });

  it('an unreadable work on the first read draws the note alone', async () => {
    answers({ unreadable: 'read-failed' });
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    await mapDrawn();
    expect((await within(card()).findByRole('alert')).textContent).toBe('The work could not be read: a read failed');
    expect(within(card()).queryByText(/of \d+ done/)).toBeNull();
  });

  it('a failed first read says the work could not be read, with the refusal\'s word', async () => {
    vi.spyOn(api, 'plan').mockRejectedValue(new ApiError(503, { ok: false, error: 'plan-store-down' }));
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    const note = await screen.findByText('The work could not be read: plan-store-down');
    expect(card().contains(note)).toBe(true);
    expect(note.getAttribute('role')).toBe('alert');
    expect(within(card()).queryByText(/of \d+ done/)).toBeNull();
  });

  it('the plan read of a refused answer (ok false) is a failed read too', async () => {
    vi.spyOn(api, 'plan').mockResolvedValue({ ok: false, error: 'not-found' } as never);
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    expect(await screen.findByText('The work could not be read: not-found')).toBeTruthy();
  });

  it('a run link opens the run, an item link the held item, and an epic\'s checkpoint row links its epic page', async () => {
    answers(workView());
    render(<ProgrammeScreen slug="prog-a" store={heard({ waiting: waitingView({ items: [itemView({ id: 7 })] }) })} />);
    await mapDrawn();
    // The run is a pill (no fact of run 12 in the frame, so its number alone); the epic row links its page.
    expect(within(card()).getByRole('link', { name: '#12' }).getAttribute('href')).toBe(runPath(12));
    expect(within(card()).getByRole('link', { name: 'Item #7' }).getAttribute('href')).toBe(itemPath(7, { at: 'waiting', programme: 'prog-a', back: 'goals' }));
    expect(within(card()).getByRole('link', { name: 'Open the epic' }).getAttribute('href')).toBe(epicPath('prog-a', 'epic-a'));
  });

  it('an item the page does not hold is drawn as its number, with no link', async () => {
    answers(workView());
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    await mapDrawn();
    expect(within(card()).queryByRole('link', { name: 'Item #7' })).toBeNull();
    expect(within(card()).getByText('Item #7')).toBeTruthy();
  });

  it('the map writes neither Programme nor coordinator (the goals panel above it quotes the spec, which may)', async () => {
    answers(workView());
    render(<ProgrammeScreen slug="prog-a" store={heard()} />);
    await mapDrawn();
    const map = [...card().children].filter((c) => !c.classList.contains('pg-goals')).map((c) => c.textContent).join(' ');
    expect(map).toContain('1 of 2 done');
    expect(map).not.toMatch(/programme|coordinator/i);
  });

  it('a different slug\'s page asks for its own plan and draws no card until that answers', async () => {
    answers(workView());
    const store = heard();
    const view = render(<ProgrammeScreen key="prog-a" slug="prog-a" store={store} />);
    await mapDrawn();
    vi.spyOn(api, 'plan').mockReturnValue(new Promise(() => {}));
    view.rerender(<ProgrammeScreen slug="prog-b" store={store} />);
    expect(card().getAttribute('data-work')).toBe('reading');
    expect(api.plan).toHaveBeenLastCalledWith('prog-b');
  });
});

// What the page does with each answer is decided once, in `workRead.ts` (L1); the screen only holds its state and draws it.
describe('the work read: the page keeps the last view, and the time of the last good read', () => {
  const shape = { source: 'plan', counts: {}, phases: [], notInPhase: [], epics: [], initiatives: [], doneWhen: [], end: null, beforePlan: null, runs: null };
  const view = { ...shape, items: [] } as unknown as WorkMapView;
  const other = { ...shape, items: [{ key: 'x' }] } as unknown as WorkMapView;
  const T0 = 1_000;

  it('a view is the card\'s answer, with the time it was read', () => {
    const r = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0);
    expect(workCardOf(r, 'prog-a')).toEqual({ answer: view, readAt: T0 });
  });

  it('an absent work is no card, and drops the view the page held', () => {
    const r1 = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0);
    const r2 = workReadNext(r1, 'prog-a', { answer: { ok: true, plan: {} } }, T0 + 1);
    expect(workCardOf(r2, 'prog-a')).toBeNull();
  });

  it('an absent work drops the held view for good: a failed read after it has no last view (review 2922 F4)', () => {
    const r1 = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0);
    const r2 = workReadNext(r1, 'prog-a', { answer: { ok: true, plan: {} } }, T0 + 1);
    expect(r2.last).toBeNull();
    const r3 = workReadNext(r2, 'prog-a', { failed: 'plan-store-down' }, T0 + 2);
    expect(r3.last).toBeNull();
    expect(workCardOf(r3, 'prog-a')?.answer).toEqual({ readFailed: 'plan-store-down', last: null });
    const r4 = workReadNext(r2, 'prog-a', { answer: { ok: true, plan: {}, work: { unreadable: 'read-failed' } } }, T0 + 3);
    expect(workCardOf(r4, 'prog-a')?.answer).toEqual({ unreadable: 'read-failed', last: null });
  });

  it('a word the card cannot word, or a view missing a list the card walks, is a failed read (review 2922 F3)', () => {
    const unknownWord = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: { unreadable: 'new-word' } } }, T0);
    expect(workCardOf(unknownWord, 'prog-a')?.answer).toEqual({ readFailed: 'unreadable answer', last: null });
    for (const list of ['items', 'phases', 'notInPhase', 'epics', 'initiatives', 'doneWhen', 'counts']) {
      const partial = { ...shape, items: [] } as Record<string, unknown>;
      delete partial[list];
      const r = workReadNext(workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0), 'prog-a', { answer: { ok: true, plan: {}, work: partial } }, T0 + 1);
      expect(workCardOf(r, 'prog-a')?.answer, `no ${list}`).toEqual({ readFailed: 'unreadable answer', last: view });
    }
    const notList = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: { ...shape, items: [], epics: {} } } }, T0);
    expect(workCardOf(notList, 'prog-a')?.answer).toEqual({ readFailed: 'unreadable answer', last: null });
  });

  // Review 2956 F1: the card reads `end`, `beforePlan` and `runs` (and `runs.items`) when they are not null, so an answer where one is missing or
  // is not an object (a partial answer from a newer or broken server) is a failed read that keeps the last view, never a render that throws.
  it('a view whose end, beforePlan or runs is missing or is not an object is a failed read (review 2956 F1)', () => {
    const held = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0);
    const failedWith = (over: Record<string, unknown>) => workCardOf(workReadNext(held, 'prog-a', { answer: { ok: true, plan: {}, work: { ...shape, items: [], ...over } } }, T0 + 1), 'prog-a')?.answer;
    const FAILED = { readFailed: 'unreadable answer', last: view };
    for (const field of ['end', 'beforePlan', 'runs']) {
      expect(failedWith({ [field]: undefined }), `${field} missing`).toEqual(FAILED);
      expect(failedWith({ [field]: 'text' }), `${field} a string`).toEqual(FAILED);
    }
    expect(failedWith({ runs: {} }), 'runs without items').toEqual(FAILED);
    expect(failedWith({ runs: { items: {} } }), 'runs.items not a list').toEqual(FAILED);
    // The same answers read, drawn, when each is null or an object the card can walk.
    const ok = (over: Record<string, unknown>) => workCardOf(workReadNext(held, 'prog-a', { answer: { ok: true, plan: {}, work: { ...shape, items: [], ...over } } }, T0 + 1), 'prog-a')?.answer;
    expect(ok({ end: { outcome: 'done', why: null, at: 5 }, beforePlan: { runs: 2 }, runs: { items: [], waves: null } })).toMatchObject({ source: 'plan' });
    expect(ok({})).toMatchObject({ source: 'plan' });
  });

  it('nothing read yet is no card', () => {
    expect(workCardOf(null, 'prog-a')).toBeNull();
    expect(workMapReadOf(null, 'prog-a')).toEqual({ state: 'reading' });
  });

  // Desktop polish wave 234: the tree joins the read's `plan` with its `work`, so the page keeps the last good plan beside the last
  // good view, by the same rule: a good view replaces both, a failed read or an unreadable work keeps both.
  it('the page keeps the last good plan beside the last good view, and a plan it cannot walk is no plan', () => {
    const plan = { program: 'prog-a', planned: true, initiatives: [], epics: [{ key: 'e', tickets: [], checkpoints: [] }], doneWhen: [] };
    const r1 = workReadNext(null, 'prog-a', { answer: { ok: true, plan, work: view } }, T0);
    expect(r1.plan).toEqual(plan);
    expect(workReadNext(r1, 'prog-a', { failed: 'down' }, T0 + 1).plan).toEqual(plan);
    expect(workReadNext(r1, 'prog-a', { answer: { ok: true, plan: {}, work: { unreadable: 'read-failed' } } }, T0 + 1).plan).toEqual(plan);
    // A good view whose plan part cannot be walked (no epics list, or an epic with no tickets list) keeps the view and no plan.
    expect(workReadNext(r1, 'prog-a', { answer: { ok: true, plan: {}, work: other } }, T0 + 2).plan).toBeNull();
    const badEpic = { ...plan, epics: [{ key: 'e' }] };
    expect(workReadNext(r1, 'prog-a', { answer: { ok: true, plan: badEpic, work: other } }, T0 + 2).plan).toBeNull();
    expect(workReadNext(r1, 'prog-a', { answer: { ok: true, plan: { ...plan, doneWhen: 'x' }, work: other } }, T0 + 2).plan).toBeNull();
    // An absent work (an older server) drops both.
    expect(workReadNext(r1, 'prog-a', { answer: { ok: true, plan } }, T0 + 3).plan).toBeNull();
  });

  // The Work map tab tells "nothing read yet" from "an older server sends no work map" (it says the second), so the two are two
  // values, never one null.
  it('the tab\'s read answers reading, absent, or the map with its plan, never one null for two conditions', () => {
    const plan = { program: 'prog-a', planned: true, initiatives: [], epics: [], doneWhen: [] };
    expect(workMapReadOf(null, 'prog-a')).toEqual({ state: 'reading' });
    const r1 = workReadNext(null, 'prog-a', { answer: { ok: true, plan, work: view } }, T0);
    expect(workMapReadOf(r1, 'prog-a')).toEqual({ state: 'card', answer: view, readAt: T0, plan });
    expect(workMapReadOf(r1, 'prog-b')).toEqual({ state: 'reading' });
    expect(workMapReadOf(workReadNext(r1, 'prog-a', { answer: { ok: true, plan } }, T0 + 1), 'prog-a')).toEqual({ state: 'absent' });
    // Another programme's read, absent included, is never this programme's answer: it reads as not read yet (review 4952 C6:
    // the slug check here is not covered by the card's own, which an absent read never reaches).
    expect(workMapReadOf(workReadNext(r1, 'prog-a', { answer: { ok: true, plan } }, T0 + 1), 'prog-b')).toEqual({ state: 'reading' });
    expect(workMapReadOf(workReadNext(r1, 'prog-a', { failed: 'down' }, T0 + 1), 'prog-a'))
      .toEqual({ state: 'card', answer: { readFailed: 'down', last: view }, readAt: T0, plan });
  });

  it('an unreadable work keeps the last view and the time of the read that drew it', () => {
    const r1 = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0);
    const r2 = workReadNext(r1, 'prog-a', { answer: { ok: true, plan: {}, work: { unreadable: 'run-unreadable' } } }, T0 + 500);
    expect(workCardOf(r2, 'prog-a')).toEqual({ answer: { unreadable: 'run-unreadable', last: view }, readAt: T0 });
  });

  it('a failed read keeps the last view and the time of the last good read, and a good read after it replaces both', () => {
    const r1 = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0);
    const r2 = workReadNext(r1, 'prog-a', { failed: 'plan-store-down' }, T0 + 500);
    expect(workCardOf(r2, 'prog-a')).toEqual({ answer: { readFailed: 'plan-store-down', last: view }, readAt: T0 });
    const r3 = workReadNext(r2, 'prog-a', { answer: { ok: true, plan: {}, work: other } }, T0 + 900);
    expect(workCardOf(r3, 'prog-a')).toEqual({ answer: other, readAt: T0 + 900 });
  });

  it('a failed first read has no last view', () => {
    const r = workReadNext(null, 'prog-a', { failed: 'plan-store-down' }, T0);
    expect(workCardOf(r, 'prog-a')).toEqual({ answer: { readFailed: 'plan-store-down', last: null }, readAt: T0 });
  });

  it('an answer that is not ok is a failed read, worded by its error', () => {
    const r = workReadNext(null, 'prog-a', { answer: { ok: false, error: 'not-found' } }, T0);
    expect(workCardOf(r, 'prog-a')?.answer).toEqual({ readFailed: 'not-found', last: null });
    const odd = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: 'text' } }, T0);
    expect(workCardOf(odd, 'prog-a')?.answer).toEqual({ readFailed: 'unreadable answer', last: null });
  });

  it('a view held for another programme is never drawn for this one, nor carried into its next read', () => {
    const r1 = workReadNext(null, 'prog-a', { answer: { ok: true, plan: {}, work: view } }, T0);
    expect(workCardOf(r1, 'prog-b')).toBeNull();
    const r2 = workReadNext(r1, 'prog-b', { failed: 'x' }, T0 + 1);
    expect(workCardOf(r2, 'prog-b')?.answer).toEqual({ readFailed: 'x', last: null });
  });

  it('the key is this programme\'s runs as id:state:stuck and its items as id:state, nothing else', () => {
    const runs = [
      runRow({ id: 2, program: 'prog-a', state: 'working' }), runRow({ id: 1, program: 'prog-a', state: 'merging', stuck: { reason: 'overtaken' } } as never),
      runRow({ id: 9, program: 'prog-b', state: 'working' }),
    ];
    const items = [itemView({ id: 7, program: 'prog-a', state: 'open' }), itemView({ id: 8, program: 'prog-b' })];
    expect(planKey('prog-a', runs, waitingView({ items }))).toBe('1:merging:1,2:working:0|7:open');
    expect(planKey('prog-a', [], waitingView())).toBe('|');
    expect(planKey('prog-a', [], null)).toBe('|');
  });

  it('the items of the key are the open ones and the cleared ones of this programme, the list\'s choice and not the screen\'s (review 2922 A5)', () => {
    const open = itemView({ id: 7, program: 'prog-a', state: 'open' });
    const cleared = itemView({ id: 6, program: 'prog-a', state: 'done' });
    const otherCleared = itemView({ id: 5, program: 'prog-b', state: 'done' });
    expect(planKey('prog-a', [], waitingView({ items: [open], cleared: [cleared, otherCleared] }))).toBe('|6:done,7:open');
    expect(planKey('prog-a', [], waitingView({ items: [open] }))).toBe('|7:open');
  });
});
