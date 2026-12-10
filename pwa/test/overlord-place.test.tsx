// The Throne Room is the Overlord's session (Overlord wave 299, the operator's steer of 2026-12-02: "Overlord settings screen and
// the actual overlord session must be two separate screens surely?"). The place draws the chat as its main area under a slim header
// (the face, the name, the readiness word with its since, Pause and a gear to Settings › The Overlord), the report parts in a rail
// or a folding panel, and none of the controls that moved to Settings: Start, Open, Rebind, Restart, the rung buttons and a latch's
// Clear. Pause stays in every designation state, so the brake is one tap from where the operator watches. Neutral names only: the
// repository is public. The browser file `pwa/browser/overlord-place.browser.test.ts` measures the rail and the panel.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DesignationView, PendingKind } from '../../shared/overlord-designation';
import type { LadderWire } from '../../shared/overlord-ladder';
import { READINESS_WORDS, type ReadinessWire } from '../../shared/overlord-readiness';
import { DOOR_EVENT } from '../src/command/door';
import { CONSENT_LANES, type ConsentAnswer } from '../../shared/overlord-consent';
import type { ReadinessStart } from '../../shared/overlord-readiness';
import { ApiError, api } from '../src/lib/api';
import { CHARACTER_NAMES_STORAGE_KEY, initCharacter, resetCharacterForTests } from '../src/lib/character';
import { memoryStorage } from '../src/lib/storage';
import { OverlordPlace } from '../src/overlord/OverlordPlace';
import { DESIGNATION_WORDS } from '../src/overlord/homePlace';
import { causeWords } from '../src/overlord/ladderWords';
import {
  ATTEMPT_OUTCOME_TEXT, BOUND_READINESS_WORDS, DEAD_WHY_LINE, STOPPED_LINE_WORDS, THRONE_WORDS, pendingStoppedWords,
} from '../src/overlord/placeWords';
import type { ReadState } from '../src/overlord/readState';
import { REPORTS_FOLD_KEY, readReportsOpen, rememberReportsOpen } from '../src/overlord/reportsFold';
import { refreshOverlord, useOverlordStore } from '../src/stores/overlord';

vi.mock('../src/face/useMood', () => ({ useMood: () => ({ mood: 'sleeping', cause: 'nothing needs anyone' }) }));
vi.mock('../src/overlord/useOverlordSessionStream', () => ({ useOverlordSessionStream: () => undefined }));
vi.mock('../src/lib/witness', async (orig) => ({ ...(await orig<typeof import('../src/lib/witness')>()), nudgeWitness: vi.fn() }));
vi.mock('../src/stores/overlord', async (orig) => ({ ...(await orig<typeof import('../src/stores/overlord')>()), refreshOverlord: vi.fn(async () => {}) }));
// The step-up hook's one-instance rule (F3): every mounted instance is counted, so a second host on the screen reads as a peak of two.
const stepUpMounts = vi.hoisted(() => ({ live: 0, peak: 0 }));
vi.mock('../src/accounts/useStepUp', async (orig) => {
  const real = await orig<typeof import('../src/accounts/useStepUp')>();
  const { useEffect } = await import('react');
  return {
    ...real,
    useStepUp: (...args: Parameters<typeof real.useStepUp>) => {
      useEffect(() => {
        stepUpMounts.live += 1;
        stepUpMounts.peak = Math.max(stepUpMounts.peak, stepUpMounts.live);
        return () => { stepUpMounts.live -= 1; };
      }, []);
      return real.useStepUp(...args);
    },
  };
});

const AT = 1_700_000_000_000;
const ROW: DesignationView = {
  bound: { sessionId: 'lane-a-overlord', generation: 'g1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
  accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [],
};
const READY: ReadinessWire = { word: 'ready', since: AT - 60_000, why: null, until: null, questionsGo: 'operator', restartable: true, strandCause: null };

/** Every designation state the place can be in, as the store's read holds it. */
const DESIGNATIONS: Readonly<Record<string, ReadState<DesignationView | null>>> = {
  bound: { state: 'answered', at: AT, value: ROW },
  pending: {
    state: 'answered', at: AT,
    value: { ...ROW, bound: null, pending: { sessionId: 'lane-a-overlord', kind: 'designate', deadlineAt: AT + 600_000, since: AT, actor: 'operator', generation: null } } as DesignationView,
  },
  none: { state: 'answered', at: AT, value: null },
  'failed-start': {
    state: 'answered', at: AT,
    value: { ...ROW, bound: null, lastAttempt: { sessionId: 'lane-a-overlord', outcome: 'create-failed', at: AT - 600_000 } } as DesignationView,
  },
  loading: { state: 'loading' },
  unmeasured: { state: 'unmeasured', error: 'HTTP 503' },
  absent: { state: 'absent' },
};

/** A ladder read with one latch that holds the rung, one condition that also binds, and every rung row. */
const LADDER: LadderWire = {
  ok: true, operatorRung: 'chat', operatorRungSource: 'set', effectiveRung: 'chat',
  binding: [
    { cause: 'unwitnessed-third', kind: 'latch', cap: 'advise', reading: 'standing', known: true },
    { cause: 'shared-user', kind: 'condition', cap: 'advise', reading: 'standing', known: true },
  ],
  latches: [{ cause: 'unwitnessed-third', cap: 'advise', raisedAt: AT - 600_000, detail: '', known: true, narrowing: { state: 'done' } }],
  conditions: [{ cause: 'shared-user', reading: 'standing', effect: { kind: 'cap', cap: 'advise' } }],
  readBy: [], lastChange: null,
  rungs: [
    { rung: 'off', available: true, needs: null }, { rung: 'chat', available: true, needs: null },
    { rung: 'advise', available: false, needs: 'overlord-route-v1' }, { rung: 'full', available: false, needs: 'overlord-answer-v1' },
  ],
} as unknown as LadderWire;
const LADDERS: Readonly<Record<string, ReadState<LadderWire>>> = {
  answered: { state: 'answered', at: AT, value: LADDER },
  unmeasured: { state: 'unmeasured', error: 'HTTP 503' },
  loading: { state: 'loading' },
};

const never = <T,>(): Promise<T> => new Promise<T>(() => {});

beforeEach(() => {
  window.localStorage.removeItem(REPORTS_FOLD_KEY);
  history.replaceState(null, '', '/overlord');
  // The report parts and the chat read on their own: held unanswered, so each draws its loading state and nothing leaves jsdom.
  vi.spyOn(api, 'waiting').mockImplementation(never);
  vi.spyOn(api, 'programmes').mockImplementation(never);
  vi.spyOn(api, 'portfolio').mockImplementation(never);
  // The capacity line draws nothing while its read loads (`runwayWords.ts`), so its read fails here: it is drawn, as unmeasured.
  vi.spyOn(api, 'poolRunway').mockRejectedValue(new Error('offline'));
  vi.spyOn(api, 'overlordRestore').mockImplementation(never);
  vi.spyOn(api, 'overlordActHead').mockImplementation(never);
  vi.spyOn(api, 'overlordChat').mockImplementation(never);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.localStorage.removeItem(REPORTS_FOLD_KEY); });

function show(designation: string, ladder = 'answered', readiness: ReadState<ReadinessWire> = { state: 'answered', at: AT, value: READY }): void {
  act(() => useOverlordStore.setState({
    caps: { state: 'answered', value: ['overlord-v1'], at: AT },
    designation: DESIGNATIONS[designation]!,
    ladder: LADDERS[ladder]!,
    readiness,
  }));
  render(<OverlordPlace />);
}
const place = (): HTMLElement => document.querySelector<HTMLElement>('[data-overlord-place]')!;
const head = (): HTMLElement => document.querySelector<HTMLElement>('[data-throne-head]')!;

describe('the census: the place draws none of the controls that moved to Settings', () => {
  for (const d of Object.keys(DESIGNATIONS)) {
    for (const l of Object.keys(LADDERS)) {
      it(`${d}, the ladder ${l}: no Start, Open, Rebind, Restart, rung or Clear, and Pause in the header`, () => {
        show(d, l);
        const p = place();
        expect(p.querySelectorAll('[data-overlord-control]'), 'no body control').toHaveLength(0);
        expect(p.querySelector('[data-overlord-body]'), 'no body part').toBeNull();
        expect(p.querySelector('[data-overlord-start-form]'), 'no Start form').toBeNull();
        expect(p.querySelector('[data-ladder-part]'), 'no ladder part').toBeNull();
        expect(p.querySelectorAll('[data-rung]'), 'no rung control').toHaveLength(0);
        // No step-up is drawn on the place: its acts that need one are in Settings, under that section's one (review 4713 F3).
        expect(p.querySelector('[data-step-up]'), 'no step-up').toBeNull();
        const names = within(p).queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');
        for (const n of names) expect(n, `"${n}" is not a moved control`).not.toMatch(/^(Start|Open The|Rebind|Restart|Clear)/);
        // The brake stays one tap from where the operator watches, in every state, the rung unread included.
        expect(within(head()).getByRole('button', { name: /^pause$/i })).toBeTruthy();
        expect(head().querySelector('[data-throne-settings]'), 'the gear').not.toBeNull();
      });
    }
  }

  // Review 4713 F3: the whole text of every file the place draws from its own folder for this split (the place and its parts),
  // comments stripped, so a wrapped import, a `lazy(() => import(…))` or a re-export is caught as surely as a one-line import.
  // The parts it keeps from before (`RestoreBanner` with its own step-up, `ReadinessPart` with its door lines) are not its own.
  // Auto-start PR 4 (F3): the place keeps the screen's ONE step-up, so `OverlordPlace.tsx` alone may name `useStepUp`; the parts it
  // draws mount none and draw no step of their own. The place draws that one handle's step once, too (`ConfirmItsYou`), and the
  // banner and the prompt leave the draw to it (`hostDrawsStep`), so two parts sharing the handle never draw two steps.
  const OWN_SOURCES = ['OverlordPlace.tsx', 'ThroneParts.tsx'] as const;
  const withoutComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  it.each(OWN_SOURCES)('%s names none of the moved parts and mounts no step-up beyond the place\'s one, in any import form', (file) => {
    const src = withoutComments(readFileSync(path.join(__dirname, '../src/overlord', file), 'utf8'));
    const moved = ['BodyPart', 'LadderPart', 'useCardStepUp'];
    for (const name of file === 'OverlordPlace.tsx' ? moved : [...moved, 'useStepUp', 'ConfirmItsYou']) expect(src, name).not.toContain(name);
    if (file === 'OverlordPlace.tsx') {
      expect(src.match(/useStepUp\(/g) ?? []).toHaveLength(1);
      expect(src.match(/<ConfirmItsYou\b/g) ?? []).toHaveLength(1);
    }
  });

  it('the scan sees a wrapped import and a lazy one, and not a name in a comment', () => {
    expect(withoutComments("import {\n  BodyPart,\n} from './BodyPart';")).toContain('BodyPart');
    expect(withoutComments("const L = lazy(() => import('./LadderPart'));")).toContain('LadderPart');
    expect(withoutComments('// BodyPart moved to Settings\n/* LadderPart too */ const x = 1;')).not.toMatch(/BodyPart|LadderPart/);
  });
});

describe('the header', () => {
  // Review 4858 F3: the saved name in the heading is isolated by a `bdi` (review 4849 F9).
  it('a saved name is drawn inside a bdi in the name heading', () => {
    window.localStorage.setItem(CHARACTER_NAMES_STORAGE_KEY, JSON.stringify({ 'dark-lord': 'Lumirel', orb: 'Lumirel' }));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    try {
      resetCharacterForTests();
      act(() => { initCharacter(); });
      show('bound');
      const bdi = head().querySelector('[data-overlord-name] > bdi');
      expect(bdi?.textContent).toBe('Lumirel');
    } finally {
      resetCharacterForTests();
      window.localStorage.removeItem(CHARACTER_NAMES_STORAGE_KEY);
      vi.unstubAllGlobals();
    }
  });

  it('draws the face, the name, the designation word, the readiness word with its since, Pause and the gear, in that order', () => {
    show('bound');
    const h = head();
    expect(h.querySelector('.ov-face')).not.toBeNull();
    expect(h.querySelector('[data-overlord-name]')?.textContent).toBe(THRONE_WORDS.name);
    expect(h.querySelector('[data-designation-word]')?.textContent).toBe('The Overlord is running.');
    expect(h.querySelector('[data-readiness-word]')?.textContent).toBe('ready');
    expect(h.querySelector('[data-readiness-since]')).not.toBeNull();
    const order = ['.ov-face', '[data-overlord-name]', '[data-readiness-word]', '.ovl-pause', '[data-throne-settings]']
      .map((s) => h.querySelector(s)!);
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${i}`).toBeTruthy();
    }
  });

  it('the gear is a door to Settings › The Overlord: it runs the registry\'s command, never a handler of its own', () => {
    show('bound');
    const gear = head().querySelector<HTMLElement>('[data-throne-settings]')!;
    expect(gear.getAttribute('data-command')).toBe('go-settings-overlord');
    expect(gear.getAttribute('aria-label')).toBe(THRONE_WORDS.gear);
    const ran: string[] = [];
    const hear = (e: Event): void => { ran.push((e as CustomEvent<string>).detail); };
    window.addEventListener(DOOR_EVENT, hear);
    try { fireEvent.click(gear); } finally { window.removeEventListener(DOOR_EVENT, hear); }
    expect(ran).toEqual(['go-settings-overlord']);
  });
});

// Review 4713 C, taken by the coordinator: a bound Overlord that has stopped never reads "running" beside a stopped readiness word,
// and the place says where its restart lives.
const readinessOf = (over: Partial<ReadinessWire>): ReadState<ReadinessWire> => ({ state: 'answered', at: AT, value: { ...READY, ...over } });
const DEAD_RESTARTABLE = readinessOf({ word: 'dead', why: 'asleep', restartable: true });
// Review 4725 F1: "repeatedly" is a third restart in the hour; a body down past its bound is one restart that ran long.
const DEAD_REPEATEDLY = readinessOf({ word: 'dead', why: 'third-restart', restartable: false });
const DEAD_PAST_BOUND = readinessOf({ word: 'dead', why: 'restart-bound', restartable: false });
/** The same answer, kept beside a failed refresh: the place reads it as it reads an answer (review 4725 F4). */
const staleOf = (r: ReadState<ReadinessWire>): ReadState<ReadinessWire> =>
  (r.state === 'answered' ? { state: 'stale', at: r.at, value: r.value, error: 'HTTP 503' } : r);
/** A bound Overlord with a rebind pending on its slot, its deadline `inMs` from now (the line reads the real clock). */
const rebindingIn = (inMs: number): ReadState<DesignationView | null> => ({
  state: 'answered', at: AT,
  value: { ...ROW, pending: { sessionId: 'lane-a-overlord-2', kind: 'rebind', deadlineAt: Date.now() + inMs, since: AT, actor: 'operator', generation: null } } as DesignationView,
});
function showWith(designation: ReadState<DesignationView | null>, readiness: ReadState<ReadinessWire>): void {
  act(() => useOverlordStore.setState({
    caps: { state: 'answered', value: ['overlord-v1'], at: AT }, designation, ladder: LADDERS.answered!, readiness,
  }));
  render(<OverlordPlace />);
}

describe('the state word agrees with the readiness word', () => {
  it.each([
    ['dead', 'The Overlord has stopped.'],
    ['stranded', 'The Overlord cannot run.'],
    ['restarting', 'The Overlord is restarting.'],
    ['renewing', 'The Overlord is renewing.'],
    ['off', 'The Overlord is off.'],
    ['absent', 'No session is bound to The Overlord.'],
  ] as const)('bound, the readiness word %s: "%s"', (word, said) => {
    expect(BOUND_READINESS_WORDS[word]).toBe(said);
    show('bound', 'answered', readinessOf({ word, restartable: word === 'dead' }));
    expect(head().querySelector('[data-designation-word]')?.textContent).toBe(said);
  });

  it.each(['ready', 'unproved', 'degraded', 'wedged', 'deaf', 'dialog-open', 'saturated', 'unmeasured'] as const)(
    'bound, the readiness word %s: it is running', (word) => {
      expect(BOUND_READINESS_WORDS[word], 'its row keeps the designation\'s word').toBeNull();
      show('bound', 'answered', readinessOf({ word }));
      expect(head().querySelector('[data-designation-word]')?.textContent).toBe(DESIGNATION_WORDS.bound);
    });

  it('every readiness word has a row (review 4725 F6: a full record, so a new word is never a silent "running")', () => {
    expect(Object.keys(BOUND_READINESS_WORDS).sort()).toEqual([...READINESS_WORDS].sort());
  });

  it('a stale readiness read (an answer kept beside a failed refresh) still decides the word (review 4725 F4)', () => {
    show('bound', 'answered', staleOf(readinessOf({ word: 'dead', why: 'asleep', restartable: true })));
    expect(head().querySelector('[data-designation-word]')?.textContent).toBe('The Overlord has stopped.');
  });

  it.each([
    ['loading', { state: 'loading' }],
    ['unread', { state: 'unmeasured', error: 'HTTP 503' }],
  ] as const)('bound, the readiness read %s: the designation\'s own word', (_, readiness) => {
    show('bound', 'answered', readiness as ReadState<ReadinessWire>);
    expect(head().querySelector('[data-designation-word]')?.textContent).toBe(DESIGNATION_WORDS.bound);
  });

  it.each(['pending', 'none', 'failed-start'])('%s: the designation\'s own word, whatever the readiness says', (d) => {
    show(d, 'answered', DEAD_RESTARTABLE);
    const kind = d as keyof typeof DESIGNATION_WORDS;
    expect(head().querySelector('[data-designation-word]')?.textContent).toBe(DESIGNATION_WORDS[kind]);
  });
});

describe('an Overlord that has stopped: one line under the header, with a link to its restart', () => {
  it('dead and restartable: "It has stopped: Restart it in Settings › The Overlord", linking there', () => {
    show('bound', 'answered', DEAD_RESTARTABLE);
    const line = place().querySelector<HTMLElement>('[data-throne-stopped="restart"]')!;
    expect(line, 'the line is drawn').not.toBeNull();
    expect(line.textContent).toBe(`${STOPPED_LINE_WORDS.restart.lead} ${STOPPED_LINE_WORDS.restart.link}.`);
    expect(line.textContent).toBe('It has stopped: Restart it in Settings › The Overlord.');
    const link = within(line).getByRole('link', { name: STOPPED_LINE_WORDS.restart.link });
    expect(link.getAttribute('href')).toBe('/settings/overlord');
    fireEvent.click(link);
    expect(location.pathname).toBe('/settings/overlord');
    expect(line.closest('[data-throne-slot]')?.getAttribute('data-throne-slot'), 'under the header, with the latch lines').toBe('notes');
  });

  // Review 4725 F1: the line is decided by the readiness `why`, through a table, never by `restartable` alone.
  it.each([
    ['a third restart in the hour', DEAD_REPEATEDLY, 'repeated', 'It has stopped, restarting repeatedly: Rebind it in Settings › The Overlord.'],
    ['down past its restart bound (its supervisor still restarting it)', DEAD_PAST_BOUND, 'bound',
      'It has been down past its restart bound, and is still being restarted: Follow it in Settings › The Overlord.'],
    ['a cause Restart would not act on', readinessOf({ word: 'dead', why: 'stopped', restartable: false }), 'stopped',
      'It has stopped: See what can be done in Settings › The Overlord.'],
    ['a why this build does not know, restartable', readinessOf({ word: 'dead', why: 'some-new-why', restartable: true }), 'restart',
      'It has stopped: Restart it in Settings › The Overlord.'],
    ['a why this build does not know, not restartable', readinessOf({ word: 'dead', why: 'some-new-why', restartable: false }), 'stopped',
      'It has stopped: See what can be done in Settings › The Overlord.'],
    ['no why', readinessOf({ word: 'dead', why: null, restartable: true }), 'restart', 'It has stopped: Restart it in Settings › The Overlord.'],
  ] as const)('dead, %s: its own words', (_, readiness, kind, said) => {
    show('bound', 'answered', readiness);
    const line = place().querySelector<HTMLElement>(`[data-throne-stopped="${kind}"]`)!;
    expect(line, `the ${kind} line`).not.toBeNull();
    expect(line.textContent).toBe(said);
    expect(within(line).getByRole('link').getAttribute('href')).toBe('/settings/overlord');
    expect(place().querySelectorAll('[data-throne-stopped]')).toHaveLength(1);
  });

  it('only a third restart says "repeatedly", and only it advises Rebind', () => {
    for (const [why, kind] of Object.entries(DEAD_WHY_LINE)) {
      cleanup();
      show('bound', 'answered', readinessOf({ word: 'dead', why, restartable: false }));
      const text = place().querySelector('[data-throne-stopped]')?.textContent ?? '';
      expect(text.includes('repeatedly'), why).toBe(kind === 'repeated');
      expect(text.includes('Rebind'), why).toBe(kind === 'repeated');
    }
  });

  it.each([
    ['a third restart', DEAD_REPEATEDLY], ['restartable', DEAD_RESTARTABLE], ['past its bound', DEAD_PAST_BOUND],
  ] as const)('dead (%s) while a rebind is pending inside its deadline: it says one is under way and advises neither', (_, readiness) => {
    showWith(rebindingIn(600_000), readiness);
    const line = place().querySelector<HTMLElement>('[data-throne-stopped="pending"]')!;
    expect(line, 'the pending line').not.toBeNull();
    expect(line.textContent).toBe('It has stopped, and a rebind is under way: Follow it in Settings › The Overlord.');
    expect(line.textContent).not.toMatch(/Rebind it|Restart it/);
  });

  it('a pending attempt past its deadline is over: the line goes back to the cause', () => {
    showWith(rebindingIn(-1_000), DEAD_RESTARTABLE);
    expect(place().querySelector('[data-throne-stopped="pending"]')).toBeNull();
    expect(place().querySelector('[data-throne-stopped="restart"]')).not.toBeNull();
  });

  // Review 4741 F2: Rebind refuses on any standing pending record, overdue or not, so a third restart with one past its deadline
  // never advises Rebind; the line reads as a cause, by Restart's own verdict.
  it.each([
    [true, 'restart', 'It has stopped: Restart it in Settings › The Overlord.'],
    [false, 'stopped', 'It has stopped: See what can be done in Settings › The Overlord.'],
  ] as const)('a third restart with a pending record past its deadline (restartable %s) never says Rebind', (restartable, kind, text) => {
    showWith(rebindingIn(-1_000), readinessOf({ word: 'dead', why: 'third-restart', restartable }));
    const lines = place().querySelectorAll<HTMLElement>('[data-throne-stopped]');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.dataset.throneStopped).toBe(kind);
    expect(lines[0]!.textContent).toBe(text);
    expect(lines[0]!.textContent).not.toMatch(/Rebind|repeatedly/);
  });

  it('a body down past its restart bound with a pending record past its deadline still says it is being restarted', () => {
    showWith(rebindingIn(-1_000), DEAD_PAST_BOUND);
    expect(place().querySelector('[data-throne-stopped="bound"]')).not.toBeNull();
  });

  it('the pending line names a start, and an attempt this build does not know', () => {
    expect(pendingStoppedWords('designate').lead).toBe('It has stopped, and a start is under way:');
    expect(pendingStoppedWords('reseat' as PendingKind).lead).toBe('It has stopped, and an attempt is under way:');
  });

  it('a stale readiness read still draws the line (review 4725 F4)', () => {
    show('bound', 'answered', staleOf(DEAD_REPEATEDLY));
    expect(place().querySelector('[data-throne-stopped="repeated"]')).not.toBeNull();
  });

  it('its line comes before the latch lines', () => {
    show('bound', 'answered', DEAD_RESTARTABLE);
    const stopped = place().querySelector('[data-throne-stopped]')!;
    const latch = place().querySelector('[data-latch-hold]')!;
    expect(stopped.compareDocumentPosition(latch) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ['ready', readinessOf({})], ['stranded', readinessOf({ word: 'stranded' })], ['restarting', readinessOf({ word: 'restarting' })],
    ['unread', { state: 'unmeasured', error: 'HTTP 503' }],
  ] as const)('bound, the readiness %s: no such line', (_, readiness) => {
    show('bound', 'answered', readiness as ReadState<ReadinessWire>);
    expect(place().querySelector('[data-throne-stopped]')).toBeNull();
  });

  it.each(['pending', 'none', 'failed-start', 'loading'])('%s: no such line, whatever the readiness says', (d) => {
    show(d, 'answered', DEAD_RESTARTABLE);
    expect(place().querySelector('[data-throne-stopped]')).toBeNull();
  });
});

describe('Pause on the place: the one door its no-step-up host runs (review 4713 m11)', () => {
  it('one tap is one call, and no step-up is drawn', async () => {
    const pause = vi.spyOn(api, 'overlordPause').mockResolvedValue({ changed: true, rung: 'off', narrowing: null });
    show('bound');
    fireEvent.click(within(head()).getByRole('button', { name: /^pause$/i }));
    await waitFor(() => expect(refreshOverlord).toHaveBeenCalled());
    expect(pause).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-step-up]')).toBeNull();
  });
});

describe('where Start lives', () => {
  it('no Overlord designated: one sentence, with a link to the settings screen, and never Start itself', () => {
    show('none');
    const note = place().querySelector<HTMLElement>('[data-throne-start-note]')!;
    expect(note.textContent).toBe(`${THRONE_WORDS.noneLead} ${THRONE_WORDS.settingsLink}.`);
    const link = within(note).getByRole('link', { name: THRONE_WORDS.settingsLink });
    expect(link.getAttribute('href')).toBe('/settings/overlord');
    fireEvent.click(link);
    expect(location.pathname).toBe('/settings/overlord');
  });

  it('a first start failed: its outcome, and the same link', () => {
    show('failed-start');
    const note = place().querySelector<HTMLElement>('[data-throne-start-note]')!;
    expect(note.textContent).toBe(`${ATTEMPT_OUTCOME_TEXT['create-failed']} ${THRONE_WORDS.failedLead} ${THRONE_WORDS.settingsLink}.`);
    expect(within(note).getByRole('link', { name: THRONE_WORDS.settingsLink }).getAttribute('href')).toBe('/settings/overlord');
  });

  it.each(['bound', 'pending', 'loading', 'unmeasured'])('%s: no such sentence', (d) => {
    show(d);
    expect(place().querySelector('[data-throne-start-note]')).toBeNull();
  });
});

describe('a latch that holds the rung shows on the readiness line', () => {
  it('names the latch by its cause, the rung it holds, and links to its card in Settings', () => {
    show('bound');
    const line = place().querySelector<HTMLElement>('[data-latch-hold="unwitnessed-third"]')!;
    expect(line, 'the latch is drawn').not.toBeNull();
    expect(line.textContent).toContain(causeWords('unwitnessed-third').text);
    expect(line.textContent).toContain('Advise');
    const link = within(line).getByRole('link', { name: THRONE_WORDS.latchLink });
    expect(link.getAttribute('href')).toBe('/settings/overlord');
    fireEvent.click(link);
    expect(location.pathname).toBe('/settings/overlord');
  });

  it('a condition that binds is not a latch: no line for it, and no Clear anywhere', () => {
    show('bound');
    expect(place().querySelector('[data-latch-hold="shared-user"]')).toBeNull();
    expect(within(place()).queryByRole('button', { name: /^Clear/ })).toBeNull();
  });

  it.each(['unmeasured', 'loading'])('the ladder %s: no latch line, and Pause stays', (l) => {
    show('bound', l);
    expect(place().querySelector('[data-latch-hold]')).toBeNull();
    expect(within(head()).getByRole('button', { name: /^pause$/i })).toBeTruthy();
  });
});

describe('the report parts beside the chat', () => {
  it('Since, the portfolio and the capacity, in Table 4a\'s order, in the reports; the chat after them and outside them', async () => {
    show('bound');
    // The capacity line's failed read lands after the first render.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const reports = place().querySelector<HTMLElement>('[data-throne-reports]')!;
    const parts = ['[data-overlord-since]', '[data-overlord-portfolio]', '[data-overlord-capacity]'].map((s) => reports.querySelector(s));
    for (const p of parts) expect(p).not.toBeNull();
    expect(parts[0]!.compareDocumentPosition(parts[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(parts[1]!.compareDocumentPosition(parts[2]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const chat = place().querySelector('.oc-chat')!;
    expect(reports.contains(chat)).toBe(false);
    expect(reports.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the restore banner and the act head line sit above the chat', () => {
    show('bound');
    const chat = place().querySelector('.oc-chat')!;
    const head = place().querySelector('[data-throne-head]')!;
    expect(head.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const order = [...place().children].map((c) => c.getAttribute('data-throne-slot') ?? '');
    expect(order.filter((s) => s !== '')).toEqual(['head', 'notes', 'banners', 'body']);
  });

  it('the panel starts folded, opens and folds, and the device remembers the choice across a remount', () => {
    show('bound');
    const toggle = (): HTMLElement => place().querySelector<HTMLElement>('[data-throne-reports-toggle]')!;
    const reports = (): HTMLElement => place().querySelector<HTMLElement>('[data-throne-reports]')!;
    // Review 4713 D, taken by the coordinator: the session is the chat, so a phone opens on the chat and its composer.
    expect(toggle().getAttribute('aria-expanded'), 'folded by default: the chat comes first').toBe('false');
    expect(reports().getAttribute('data-open')).toBe('false');
    expect(toggle().getAttribute('aria-controls')).toBe(reports().querySelector('[data-throne-reports-body]')!.id);
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(reports().getAttribute('data-open')).toBe('true');
    expect(window.localStorage.getItem(REPORTS_FOLD_KEY)).toBe('open');
    cleanup();
    show('bound');
    expect(toggle().getAttribute('aria-expanded'), 'the choice is remembered').toBe('true');
    fireEvent.click(toggle());
    expect(window.localStorage.getItem(REPORTS_FOLD_KEY)).toBe('folded');
    expect(reports().getAttribute('data-open')).toBe('false');
  });
});

// Review 4748 F4: the chat's fill observes the box that scrolls the place (the shell's detail pane on a desk, the window on a
// phone), and the width decides which box that is. jsdom lays nothing out, so the pane is a wrapper whose overflow the case
// sets, a window resize stands in for the width crossing the breakpoint, and a recording ResizeObserver says what is watched.
// The browser file measures the fill itself.
describe('the chat fill follows the box that scrolls the place', () => {
  class RecordingObserver {
    static live: RecordingObserver[] = [];
    readonly watched = new Set<Element>();
    readonly log: string[] = [];
    constructor(_cb: ResizeObserverCallback) { RecordingObserver.live.push(this); }
    observe(el: Element): void { this.watched.add(el); this.log.push(`observe ${el.getAttribute('data-box') ?? el.className}`); }
    unobserve(el: Element): void { this.watched.delete(el); this.log.push(`unobserve ${el.getAttribute('data-box') ?? el.className}`); }
    disconnect(): void { this.watched.clear(); this.log.push('disconnect'); }
  }
  beforeEach(() => { RecordingObserver.live = []; vi.stubGlobal('ResizeObserver', RecordingObserver); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('watches the pane while it scrolls, lets it go when the window scrolls instead, and takes it back', () => {
    const pane = document.body.appendChild(document.createElement('div'));
    pane.setAttribute('data-box', 'pane');
    pane.style.overflowY = 'auto'; // a desk: the shell's detail pane scrolls the place
    act(() => useOverlordStore.setState({
      caps: { state: 'answered', value: ['overlord-v1'], at: AT },
      designation: DESIGNATIONS.bound!, ladder: LADDERS.answered!, readiness: { state: 'answered', at: AT, value: READY },
    }));
    const { unmount } = render(<OverlordPlace />, { container: pane });
    // The chat keeps an observer of its own (its pin); the fill's is the one that watches the place.
    const observer = RecordingObserver.live.find((o) => o.watched.has(place()));
    expect(observer, 'an observer watches the place itself').toBeDefined();
    expect(observer!.watched.has(pane), 'the pane that scrolls it').toBe(true);
    // The pane's height in jsdom is 0; the window's is its innerHeight, so the published height says which box was measured.
    expect(place().style.getPropertyValue('--ov-port-h')).toBe('0px');

    pane.style.overflowY = 'visible'; // a phone: the pane no longer scrolls, the window does
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(observer!.watched.has(pane), 'the pane is let go').toBe(false);
    expect(observer!.watched.has(place()), 'the place is still watched').toBe(true);
    expect(place().style.getPropertyValue('--ov-port-h')).toBe(`${window.innerHeight}px`);

    pane.style.overflowY = 'auto'; // back to a desk
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(observer!.watched.has(pane), 'the pane is watched again').toBe(true);
    expect(place().style.getPropertyValue('--ov-port-h')).toBe('0px');
    expect(observer!.log.filter((l) => l.endsWith(' pane'))).toEqual(['observe pane', 'unobserve pane', 'observe pane']);

    unmount();
    expect(observer!.log.at(-1), 'unmounting lets everything go').toBe('disconnect');
    pane.remove();
  });
});

describe('reportsFold: the one reader and writer of the panel\'s per-device fold', () => {
  it('the key\'s form is pinned (review 4713 m6): a rename would lose every device\'s choice', () => {
    expect(REPORTS_FOLD_KEY).toBe('ccrc:overlord-reports:v1');
  });

  it('absent, malformed or unreadable storage reads folded; only "open" opens', () => {
    const store = memoryStorage();
    const from = () => store;
    expect(readReportsOpen(from)).toBe(false);
    store.setItem(REPORTS_FOLD_KEY, 'sideways');
    expect(readReportsOpen(from)).toBe(false);
    store.setItem(REPORTS_FOLD_KEY, 'open');
    expect(readReportsOpen(from)).toBe(true);
    store.setItem(REPORTS_FOLD_KEY, 'folded');
    expect(readReportsOpen(from)).toBe(false);
    const throwing = () => { throw new Error('blocked'); };
    expect(readReportsOpen(throwing)).toBe(false);
  });

  it('a write answers whether the store took it', () => {
    const store = memoryStorage();
    expect(rememberReportsOpen(false, () => store)).toBe(true);
    expect(store.getItem(REPORTS_FOLD_KEY)).toBe('folded');
    expect(rememberReportsOpen(true, () => store)).toBe(true);
    expect(store.getItem(REPORTS_FOLD_KEY)).toBe('open');
    expect(rememberReportsOpen(true, () => null)).toBe(false);
  });
});

// Auto-start PR 4, Task 10: the start line, Try again, the consent's prompt and the place's one step-up.
describe('the start line and the consent prompt (auto-start PR 4)', () => {
  const POOLS = { pools: ['pool-a'], untagged: false };
  const VALUES = { model: 'opus', accountPools: POOLS, lanes: [...CONSENT_LANES] } as const;
  const consentOf = (read: ConsentAnswer['read']): ConsentAnswer => ({
    read, proposal: { model: 'opus', accountPools: POOLS }, startsWith: { model: 'opus', accountPools: POOLS, from: 'proposal' },
  });
  const ON = consentOf({ word: 'on', values: VALUES, tryAgainPending: false });
  const ON_QUEUED = consentOf({ word: 'on', values: VALUES, tryAgainPending: true });
  const OFF = consentOf({ word: 'off', values: VALUES });
  const NEVER = consentOf({ word: 'unconfirmed', why: 'never' });
  const startOf = (over: Partial<Extract<ReadinessStart, { gate: unknown }>>): ReadinessStart =>
    ({ cause: 'live', gate: null, until: null, stop: null, ...over });
  const laneRow = (lane: string) => ({ lane, stored: 'shadow', detail: null, live: false, updatedAt: null, imported: null, marker: null });
  const LANE_ARM = {
    lanes: CONSENT_LANES.map(laneRow),
    quizBaseline: { baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' } },
  };
  let laneArm: ReturnType<typeof vi.spyOn>;
  let autoStart: ReturnType<typeof vi.spyOn>;

  function showStart(designation: string, consent: ConsentAnswer | undefined, start: ReadinessStart | null | undefined,
    readiness: Partial<ReadinessWire> = {}): void {
    act(() => useOverlordStore.setState({
      caps: { state: 'answered', value: ['overlord-v1'], at: AT },
      designation: DESIGNATIONS[designation]!, ladder: LADDERS.answered!, consent,
      readiness: { state: 'answered', at: AT, value: { ...READY, ...readiness, ...(start === undefined ? {} : { start }) } },
    }));
    render(<OverlordPlace />);
  }
  const line = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-throne-start-line]');
  const tryAgainButton = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-start-line-control="try-again"]');

  beforeEach(() => {
    stepUpMounts.live = 0;
    stepUpMounts.peak = 0;
    laneArm = vi.spyOn(api, 'laneArm').mockResolvedValue(LANE_ARM as never);
    autoStart = vi.spyOn(api, 'overlordAutoStart').mockResolvedValue({ ok: true });
    vi.mocked(refreshOverlord).mockClear();
  });
  afterEach(() => { act(() => useOverlordStore.setState({ consent: undefined, consentRefused: null })); });

  it('a stopped lane: the line says the stop, Try again posts {tryAgain:true} with no step-up and reads the designation again', async () => {
    showStart('failed-start', ON, startOf({ cause: 'failed', stop: 'third' }));
    expect(line()?.getAttribute('data-throne-start-line')).toBe('failed');
    expect(line()?.textContent).toContain(`Could not start: ${ATTEMPT_OUTCOME_TEXT['create-failed']}`);
    expect(line()?.textContent).toContain('Stopped after three failed starts in a row.');
    expect(document.querySelector('[data-throne-start-note]'), 'the failed-start note yields to the line').toBeNull();
    fireEvent.click(tryAgainButton()!);
    await waitFor(() => expect(refreshOverlord).toHaveBeenCalledTimes(1));
    expect(autoStart.mock.calls).toEqual([[{ tryAgain: true }]]);
    expect(document.querySelector('[data-step-up]')).toBeNull();
  });

  it('a refused Try again says the door\'s word', async () => {
    autoStart.mockRejectedValue(new ApiError(409, { ok: false, error: 'unmeasured' }));
    showStart('failed-start', ON, startOf({ cause: 'failed', stop: 'ceiling' }));
    fireEvent.click(tryAgainButton()!);
    await waitFor(() => expect(document.querySelector('[data-start-line-refusal]')?.textContent).toBe('Refused: unmeasured'));
  });

  it('a backing-off line draws no Try again: the lane makes the next try itself', () => {
    showStart('failed-start', ON, startOf({ cause: 'backing-off', until: AT + 600_000 }));
    expect(line()?.getAttribute('data-throne-start-line')).toBe('backing-off');
    expect(tryAgainButton()).toBeNull();
  });

  it('a Try again already queued draws no second one', () => {
    showStart('failed-start', ON_QUEUED, startOf({ cause: 'failed', stop: 'third' }));
    expect(tryAgainButton()).toBeNull();
    expect(document.querySelector('[data-start-line-queued]')).not.toBeNull();
  });

  it('with the lane recovering a bound dead body the slot says "Bringing the Overlord back" and no stopped note', () => {
    showStart('bound', ON, startOf({ cause: 'recovering', recoveries: 2 }), { word: 'dead', why: 'asleep', restartable: true });
    expect(line()?.textContent).toContain('Bringing the Overlord back: 2 restarts or rebinds in the last 24 hours.');
    expect(document.querySelector('[data-throne-stopped]')).toBeNull();
  });

  it('a wait on the baseline reads the Shadow lanes card, says the baseline wait, and links the one place that fixes it', async () => {
    showStart('none', ON, startOf({ cause: 'waiting', gate: 'baseline-missing' }));
    await waitFor(() => expect(document.querySelector('[data-start-line-baseline="slot"]')).not.toBeNull());
    expect(laneArm).toHaveBeenCalled();
    expect(line()?.textContent).toContain('Waiting on the baseline');
    expect(within(line()!).getByRole('link', { name: /Shadow lanes card/ }).getAttribute('href')).toBe('/settings/debug');
  });

  it('a wait on sign-in links Settings › Security and reads no card', () => {
    showStart('none', ON, startOf({ cause: 'waiting', gate: 'auth-off' }));
    expect(within(line()!).getByRole('link', { name: 'Settings › Security' }).getAttribute('href')).toBe('/settings/security');
    expect(laneArm).not.toHaveBeenCalled();
  });

  it('the consent off or not served draws no line and reads no card', () => {
    showStart('none', OFF, startOf({ cause: 'consent-off' }));
    expect(line()).toBeNull();
    cleanup();
    showStart('none', undefined, undefined);
    expect(line()).toBeNull();
    expect(laneArm).not.toHaveBeenCalled();
  });

  it('with the consent unconfirmed the notes slot holds the confirm, "Confirm" and "Not by itself", and no Start control', async () => {
    showStart('none', NEVER, null);
    const prompt = document.querySelector<HTMLElement>('[data-throne-consent-prompt]')!;
    expect(prompt).not.toBeNull();
    expect(line()?.getAttribute('data-throne-start-line')).toBe('confirm-once');
    expect(within(prompt).getByRole('button', { name: 'Confirm' })).toBeTruthy();
    expect(within(prompt).getByRole('button', { name: 'Not by itself' })).toBeTruthy();
    const names = within(place()).queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');
    for (const n of names) expect(n, `"${n}" is not a moved control`).not.toMatch(/^(Start|Open The|Rebind|Restart|Clear)/);
    await waitFor(() => expect(laneArm).toHaveBeenCalled());
  });

  it.each([['on', ON], ['off', OFF], ['not served', undefined]] as const)('the consent %s draws no prompt', (_n, consent) => {
    showStart('none', consent, null);
    expect(document.querySelector('[data-throne-consent-prompt]')).toBeNull();
  });

  describe('the console\'s sign-in, read once at the place', () => {
    const signInIs = (mode: string | null): void => {
      vi.stubGlobal('fetch', vi.fn(async () => {
        if (mode === null) throw new TypeError('offline');
        return { ok: true, json: async () => ({ mode }) };
      }));
    };
    afterEach(() => { vi.unstubAllGlobals(); });

    it('sign-in off: no prompt (C84 asks an armed box), and the line is a wait on sign-in with its link, not a confirm', async () => {
      signInIs('off');
      showStart('none', NEVER, null);
      await waitFor(() => expect(line()?.getAttribute('data-throne-start-line')).toBe('waiting'));
      expect(line()?.getAttribute('data-throne-start-gate')).toBe('auth-off');
      expect(line()?.textContent).toContain('Waiting on sign-in');
      expect(within(line()!).getByRole('link', { name: 'Settings › Security' }).getAttribute('href')).toBe('/settings/security');
      expect(document.querySelector('[data-throne-consent-prompt]')).toBeNull();
    });

    it('a fresh load with sign-in off: the designation read is refused, no consent is served, and the line still waits on sign-in from the readiness read (review 5093 C2)', async () => {
      signInIs('off');
      act(() => useOverlordStore.setState({ consentRefused: 'auth-off' }));
      showStart('unmeasured', undefined, startOf({ cause: 'waiting', gate: 'auth-off' }));
      await waitFor(() => expect(line()?.getAttribute('data-throne-start-line')).toBe('waiting'));
      expect(line()?.getAttribute('data-throne-start-gate')).toBe('auth-off');
      expect(line()?.textContent).toContain('Waiting on sign-in');
      expect(within(line()!).getByRole('link', { name: 'Settings › Security' }).getAttribute('href')).toBe('/settings/security');
    });

    it.each([['armed', 'passphrase'], ['locked out', 'locked-out'], ['unread (offline)', null]] as const)('sign-in %s: the prompt and the confirm line', async (_n, mode) => {
      signInIs(mode);
      showStart('none', NEVER, null);
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      expect(document.querySelector('[data-throne-consent-prompt]')).not.toBeNull();
      expect(line()?.getAttribute('data-throne-start-line')).toBe('confirm-once');
    });

    it('a bound Overlord with its consent unconfirmed: the prompt still confirms, no line, and the stopped note says a dead body', async () => {
      signInIs('passphrase');
      showStart('bound', NEVER, null, { word: 'dead', why: 'asleep', restartable: true });
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      expect(line()).toBeNull();
      expect(document.querySelector('[data-throne-stopped]')).not.toBeNull();
      expect(document.querySelector('[data-throne-consent-prompt]')).not.toBeNull();
    });
  });

  it('Confirm in the prompt posts the consent on through the place\'s step-up and reads the designation again', async () => {
    showStart('none', NEVER, null);
    await waitFor(() => expect(document.querySelector('[data-consent-baseline-wait="slot"]')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(refreshOverlord).toHaveBeenCalledTimes(1));
    expect(autoStart.mock.calls).toEqual([[{ state: 'on', model: 'opus', accountPools: POOLS, lanes: ['anchor-slot', 'continuity', 'launch-profile'] }]]);
  });

  it('the banner and the prompt share ONE step-up instance (F3)', async () => {
    vi.mocked(api.overlordRestore).mockResolvedValue({ ok: true, authority: { kind: 'rolled-back', cause: 'witness-epoch' } });
    showStart('none', NEVER, null);
    await waitFor(() => expect(document.querySelector('[data-restore-banner]')).not.toBeNull());
    expect(document.querySelector('[data-throne-consent-prompt]')).not.toBeNull();
    expect(stepUpMounts.peak).toBe(1);
  });

  it('with the banner and the prompt both drawn, a step-up-required refusal draws ONE step (the place\'s)', async () => {
    vi.mocked(api.overlordRestore).mockResolvedValue({ ok: true, authority: { kind: 'rolled-back', cause: 'witness-epoch' } });
    autoStart.mockRejectedValue(new ApiError(403, { ok: false, error: 'step-up-required' }));
    showStart('none', NEVER, null);
    await waitFor(() => expect(document.querySelector('[data-restore-banner]')).not.toBeNull());
    expect(document.querySelectorAll('[data-step-up]')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(document.querySelectorAll('[data-step-up]').length).toBeGreaterThan(0));
    expect(document.querySelectorAll('[data-step-up]')).toHaveLength(1);
  });
});
