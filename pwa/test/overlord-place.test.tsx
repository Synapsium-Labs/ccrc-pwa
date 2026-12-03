// The Throne Room is the Overlord's session (Overlord wave 299, the operator's steer of 2026-12-02: "Overlord settings screen and
// the actual overlord session must be two separate screens surely?"). The place draws the chat as its main area under a slim header
// (the face, the name, the readiness word with its since, Pause and a gear to Settings › The Overlord), the report parts in a rail
// or a folding panel, and none of the controls that moved to Settings: Start, Open, Rebind, Restart, the rung buttons and a latch's
// Clear. Pause stays in every designation state, so the brake is one tap from where the operator watches. Neutral names only: the
// repository is public. The browser file `pwa/browser/overlord-place.browser.test.ts` measures the rail and the panel.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import type { DesignationView } from '../../shared/overlord-designation';
import type { LadderWire } from '../../shared/overlord-ladder';
import type { ReadinessWire } from '../../shared/overlord-readiness';
import { DOOR_EVENT } from '../src/command/door';
import { api } from '../src/lib/api';
import { memoryStorage } from '../src/lib/storage';
import { OverlordPlace } from '../src/overlord/OverlordPlace';
import { DESIGNATION_WORDS } from '../src/overlord/homePlace';
import { causeWords } from '../src/overlord/ladderWords';
import { ATTEMPT_OUTCOME_TEXT, BOUND_READINESS_WORDS, THRONE_WORDS } from '../src/overlord/placeWords';
import type { ReadState } from '../src/overlord/readState';
import { REPORTS_FOLD_KEY, readReportsOpen, rememberReportsOpen } from '../src/overlord/reportsFold';
import { refreshOverlord, useOverlordStore } from '../src/stores/overlord';

vi.mock('../src/face/useMood', () => ({ useMood: () => ({ mood: 'sleeping', cause: 'nothing needs anyone' }) }));
vi.mock('../src/overlord/useOverlordSessionStream', () => ({ useOverlordSessionStream: () => undefined }));
vi.mock('../src/lib/witness', async (orig) => ({ ...(await orig<typeof import('../src/lib/witness')>()), nudgeWitness: vi.fn() }));
vi.mock('../src/stores/overlord', async (orig) => ({ ...(await orig<typeof import('../src/stores/overlord')>()), refreshOverlord: vi.fn(async () => {}) }));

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
  const OWN_SOURCES = ['OverlordPlace.tsx', 'ThroneParts.tsx'] as const;
  const withoutComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  it.each(OWN_SOURCES)('%s names none of the moved parts and keeps no step-up of its own, in any import form', (file) => {
    const src = withoutComments(readFileSync(path.join(__dirname, '../src/overlord', file), 'utf8'));
    for (const name of ['BodyPart', 'LadderPart', 'useStepUp', 'ConfirmItsYou', 'useCardStepUp']) expect(src, name).not.toContain(name);
  });

  it('the scan sees a wrapped import and a lazy one, and not a name in a comment', () => {
    expect(withoutComments("import {\n  BodyPart,\n} from './BodyPart';")).toContain('BodyPart');
    expect(withoutComments("const L = lazy(() => import('./LadderPart'));")).toContain('LadderPart');
    expect(withoutComments('// BodyPart moved to Settings\n/* LadderPart too */ const x = 1;')).not.toMatch(/BodyPart|LadderPart/);
  });
});

describe('the header', () => {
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
const DEAD_REPEATEDLY = readinessOf({ word: 'dead', why: 'restart-bound', restartable: false });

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

  it.each(['ready', 'unproved', 'degraded', 'wedged', 'deaf', 'dialog-open', 'unmeasured'] as const)(
    'bound, the readiness word %s: it is running', (word) => {
      show('bound', 'answered', readinessOf({ word }));
      expect(head().querySelector('[data-designation-word]')?.textContent).toBe(DESIGNATION_WORDS.bound);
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
    expect(line.textContent).toBe(`${THRONE_WORDS.stoppedLead} ${THRONE_WORDS.restartLink}.`);
    expect(line.textContent).toBe('It has stopped: Restart it in Settings › The Overlord.');
    const link = within(line).getByRole('link', { name: THRONE_WORDS.restartLink });
    expect(link.getAttribute('href')).toBe('/settings/overlord');
    fireEvent.click(link);
    expect(location.pathname).toBe('/settings/overlord');
    expect(line.closest('[data-throne-slot]')?.getAttribute('data-throne-slot'), 'under the header, with the latch lines').toBe('notes');
  });

  it('dead and restarting repeatedly (Restart not offered): the line names Rebind instead', () => {
    show('bound', 'answered', DEAD_REPEATEDLY);
    const line = place().querySelector<HTMLElement>('[data-throne-stopped="rebind"]')!;
    expect(line.textContent).toBe(`${THRONE_WORDS.repeatedLead} ${THRONE_WORDS.rebindLink}.`);
    expect(within(line).getByRole('link', { name: THRONE_WORDS.rebindLink }).getAttribute('href')).toBe('/settings/overlord');
    expect(place().querySelector('[data-throne-stopped="restart"]')).toBeNull();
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
