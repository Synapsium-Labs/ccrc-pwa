// The console's one reader of a programme's lifecycle (desktop polish wave 234, under the name programme lifecycle W6 planned):
// a row's `lifecycle` as a word, and whether the programme's header offers Pause or Resume. An older server sends no
// lifecycle, and a newer one may send a word this build does not hold: neither offers a door, and neither is drawn as a state.
import { describe, expect, it } from 'vitest';
import { PROGRAMME_DOOR_REFUSALS, PROGRAMME_LIFECYCLES, type ProgrammeDoorRefusal, type ProgrammeLifecycle } from '../../shared/programmeLifecycle';
import { LEDGER_REFUSAL_TEXT } from '../src/lib/refusalWords';
import { RECLAIM_REFUSE_CODES } from '../../shared/api';
import {
  HAND_OVER_REFUSAL_TEXT, PROGRAMME_STATE_REFUSAL_TEXT, boundCoordinatorOf, handOverChoices, handOverOffered, handOverRefusalText,
  lifecycleOf, lifecycleOffer, lifecycleWord,
} from '../src/screens/programmeLifecycleWords';

describe('the lifecycle reader', () => {
  it('reads each lifecycle the shared list holds, and nothing else', () => {
    for (const l of PROGRAMME_LIFECYCLES) expect(lifecycleOf({ lifecycle: l })).toBe(l);
    expect(lifecycleOf({})).toBeNull();
    expect(lifecycleOf({ lifecycle: null })).toBeNull();
    expect(lifecycleOf({ lifecycle: 'retired' })).toBeNull();
    expect(lifecycleOf({ lifecycle: 7 })).toBeNull();
    expect(lifecycleOf(null)).toBeNull();
  });

  it('offers Pause on an open, active or idle programme and Resume on a paused one, and nothing on an ended or unknown one', () => {
    const offers = Object.fromEntries(PROGRAMME_LIFECYCLES.map((l) => [l, lifecycleOffer(l)]));
    expect(offers).toEqual({ open: 'pause', active: 'pause', idle: 'pause', paused: 'resume', done: null, abandoned: null, unknown: null });
    expect(lifecycleOffer(null)).toBeNull();
  });

  it('words every lifecycle, keyed by the shared type', () => {
    const words = Object.fromEntries(PROGRAMME_LIFECYCLES.map((l) => [l, lifecycleWord(l)]));
    expect(words).toEqual({ open: 'Open', active: 'Active', idle: 'Idle', paused: 'Paused', done: 'Done', abandoned: 'Abandoned', unknown: 'State unknown' });
  });

  it('a lifecycle a newer server adds reads as itself, never as undefined', () => {
    expect(lifecycleWord('retired' as ProgrammeLifecycle)).toBe('retired');
    expect(lifecycleWord('constructor' as ProgrammeLifecycle)).toBe('constructor');
  });
});

// The state door's own refusal table (review 4952 F3): a refusal from `POST /api/programmes/:slug/state` is said in a sentence
// written for a programme, never in the item doors' words (whose `programme-ended` says "Dismiss the item instead") and never
// as a bare code.
describe('the state door\'s refusals', () => {
  // `not-configured` and `bad-request` are the route's own (no coordination store; an edge the decider does not decide): wave
  // 234's second review, F7.
  const ROUTE_WORDS = ['programme-ended', 'auth-off', 'not-configured', 'bad-request'];
  const WORDS = ['programme-ended', 'not-paused', 'why-required', 'programme-provisional', 'programme-unknown', 'unknown-programme', 'auth-off',
    'not-configured', 'bad-request'];

  it('holds one sentence for each refusal word the door answers to Pause and Resume, and no other', () => {
    expect(Object.keys(PROGRAMME_STATE_REFUSAL_TEXT).sort()).toEqual([...WORDS].sort());
    // Each word is the door's own: its table's, the ledger's `programme-ended`, the account gate's `auth-off`, or the route's own.
    for (const w of WORDS) expect(Object.hasOwn(PROGRAMME_DOOR_REFUSALS, w) || ROUTE_WORDS.includes(w), w).toBe(true);
  });

  it.each(WORDS)('says %s as a plain sentence about the programme, never the code word or the item doors\' wording', (w) => {
    const text = PROGRAMME_STATE_REFUSAL_TEXT[w as keyof typeof PROGRAMME_STATE_REFUSAL_TEXT];
    expect(text).toMatch(/^[A-Z].*[.]$/);
    expect(text).not.toContain(w);
    expect(text).not.toMatch(/dismiss/i);
    expect(text).not.toBe(LEDGER_REFUSAL_TEXT[w as keyof typeof LEDGER_REFUSAL_TEXT]);
  });

  it('words each refusal as written', () => {
    expect(PROGRAMME_STATE_REFUSAL_TEXT).toEqual({
      'programme-ended': 'This programme has already ended, so there is nothing to pause. Refresh to see its state.',
      'not-paused': 'This programme is not paused, so there is nothing to resume. Refresh to see its state.',
      'why-required': 'Say in one line why, then try again.',
      'programme-provisional': 'This programme is still a placeholder: it is filed or withdrawn, never paused or resumed.',
      'programme-unknown': 'This programme\'s stored state cannot be read, so it cannot be paused until it is repaired.',
      'unknown-programme': 'There is no programme by this name any more. Go back to Fleet and open it again.',
      'auth-off': 'Resuming a programme needs sign-in, which is off on this console.',
      'not-configured': 'This console cannot change a programme\'s state: its coordination store is not running.',
      'bad-request': 'This console asked for a change the server does not make here. Refresh and try again.',
    });
  });
});

// Hand over (D-9495): the header's door to the hand-over, offered while the programme has not
// ended, listing the sessions that are there and starting on the bound coordinator only when it is one of them.
describe('Hand over', () => {
  it('is offered on every lifecycle but an ended one, and never on a row with none', () => {
    const offers = Object.fromEntries(PROGRAMME_LIFECYCLES.map((l) => [l, handOverOffered(l)]));
    expect(offers).toEqual({ open: true, active: true, idle: true, paused: true, unknown: true, done: false, abandoned: false });
    expect(handOverOffered(null)).toBe(false);
    expect(handOverOffered('constructor' as ProgrammeLifecycle)).toBe(false);
  });

  it('reads the bound coordinator from a row, and none from a row that names none', () => {
    expect(boundCoordinatorOf({ coordinator: 'lane-a-project-a' })).toBe('lane-a-project-a');
    expect(boundCoordinatorOf({ coordinator: null })).toBeNull();
    expect(boundCoordinatorOf({ coordinator: '' })).toBeNull();
    expect(boundCoordinatorOf({})).toBeNull();
    expect(boundCoordinatorOf(null)).toBeNull();
  });

  it('reads the stored binding first (`boundSession`, D-9495): a renewed coordinator\'s line reads no-coordinator, yet the sheet starts on it', () => {
    // The row as `GET /api/programmes` sends a programme whose binding is on an earlier conversation of its session.
    const renewed = { slug: 'prog-a', lifecycle: 'idle', coordinatorLine: 'no-coordinator', coordinator: null, boundSession: 'lane-a-project-a' };
    expect(boundCoordinatorOf(renewed)).toBe('lane-a-project-a');
    expect(boundCoordinatorOf({ coordinatorLine: 'no-coordinator', coordinator: null, boundSession: null })).toBeNull();
    expect(boundCoordinatorOf({ coordinator: 'lane-a', boundSession: '' })).toBe('lane-a');
  });

  it('lists the sessions not dead and not archived, by id, and starts on the coordinator only when it is listed', () => {
    const sessions = [
      { id: 'lane-b', bucket: 'working' as const, presence: 'alive' as const },
      { id: 'lane-a', bucket: 'idle' as const, presence: 'unknown' as const },
      { id: 'lane-c', bucket: 'dead' as const, presence: 'dead' as const },
      { id: 'lane-d', bucket: 'archived' as const, presence: 'asleep' as const },
      { id: 'lane-f', bucket: 'cleanup' as const, presence: 'alive' as const },
      { id: 'lane-e', bucket: 'idle' as const },
    ];
    expect(handOverChoices(sessions, 'lane-a')).toEqual({ ids: ['lane-a', 'lane-b', 'lane-e'], initial: 'lane-a' });
    expect(handOverChoices(sessions, 'lane-c')).toEqual({ ids: ['lane-a', 'lane-b', 'lane-e'], initial: null });
    expect(handOverChoices(sessions, null).initial).toBeNull();
  });

  it('lists only the programme\'s project\'s sessions when its project is known (the door refuses another project-mismatch)', () => {
    const sessions = [
      { id: 'lane-a-project-a', bucket: 'idle' as const, presence: 'alive' as const, project: 'project-a' },
      { id: 'lane-b-project-b', bucket: 'idle' as const, presence: 'alive' as const, project: 'project-b' },
      { id: 'lane-c-project-a', bucket: 'working' as const, presence: 'alive' as const, project: 'project-a' },
    ];
    expect(handOverChoices(sessions, 'lane-a-project-a', 'project-a')).toEqual({ ids: ['lane-a-project-a', 'lane-c-project-a'], initial: 'lane-a-project-a' });
    expect(handOverChoices(sessions, 'lane-b-project-b', 'project-a').initial).toBeNull();
    expect(handOverChoices(sessions, null, null).ids).toEqual(['lane-a-project-a', 'lane-b-project-b', 'lane-c-project-a']);
  });

  it('holds a sentence for every heir-ladder word, and reads a refusal under error or refused', () => {
    for (const w of RECLAIM_REFUSE_CODES) expect(Object.hasOwn(HAND_OVER_REFUSAL_TEXT, w), w).toBe(true);
    for (const text of Object.values(HAND_OVER_REFUSAL_TEXT)) expect(text).toMatch(/^[A-Z].*[.]$/);
    expect(handOverRefusalText({ ok: false, error: 'owns-another-programme' })).toBe(HAND_OVER_REFUSAL_TEXT['owns-another-programme']);
    expect(handOverRefusalText({ ok: false, refused: 'heir-is-a-worker' })).toBe(HAND_OVER_REFUSAL_TEXT['heir-is-a-worker']);
    expect(handOverRefusalText({ ok: false, error: 'step-up-required' })).toBeNull();
    expect(handOverRefusalText({ ok: false, error: 'toString' })).toBeNull();
    expect(handOverRefusalText(null)).toBeNull();
  });

  it('holds a sentence for every word the hand-over door itself answers: its own, and the lifecycle edge\'s (`edgeDecision`)', () => {
    // The door (`programmeLifecycleRoutes.ts#handOver`): why-required, unknown-programme and not-configured; the edge's decider
    // for `hand-over` (`programmeEdgePolicy.ts#edgeDecision`): a placeholder's programme-provisional and programme-ended.
    const DOOR_WORDS = ['why-required', 'unknown-programme', 'not-configured', 'programme-provisional', 'programme-ended'] as const satisfies
      readonly (ProgrammeDoorRefusal | 'programme-ended' | 'not-configured')[];
    for (const w of DOOR_WORDS) expect(Object.hasOwn(HAND_OVER_REFUSAL_TEXT, w), w).toBe(true);
    expect(handOverRefusalText({ ok: false, error: 'programme-provisional' })).toBe(HAND_OVER_REFUSAL_TEXT['programme-provisional']);
  });

  it('says the session a refusal names (`by`) after the sentence, as the resume sheet does', () => {
    expect(handOverRefusalText({ ok: false, error: 'owns-another-programme', by: 'prog-b' }))
      .toBe(`${HAND_OVER_REFUSAL_TEXT['owns-another-programme']} — prog-b`);
    expect(handOverRefusalText({ ok: false, refused: 'claimant-alive', by: '' })).toBe(HAND_OVER_REFUSAL_TEXT['claimant-alive']);
    expect(handOverRefusalText({ ok: false, refused: 'claimant-alive', by: 7 })).toBe(HAND_OVER_REFUSAL_TEXT['claimant-alive']);
  });
});
