// The session's generation, in words (Overlord wave 355, the operator's request: "add Generation to the side panel for the
// session where generation is a property - we can add it next to the renew button perhaps", and how close it is to its
// renewal). Pure, no React: L1. The overview card's Overview section draws what this answers and decides nothing.
//
//   * `generationLineOf` reads the row through the field's one reader (`sessionGenerationOf`) and answers the words, or null
//     when there is nothing to say: no generation, or a server that did not say.
//   * `generationPlaceOf` answers where the section draws them: after the Renew now row's label when that row is drawn, else a
//     read-only line in its place.
import type { FleetSession } from '../../../shared/api';
import { isRenewalTrigger, renewalTriggerWords } from '../../../shared/continuity';
import { sessionGenerationOf, type GenerationPhase, type SessionGenerationView } from '../../../shared/sessionGeneration';
import type { SessionMenuEntry } from './sessionMenu';

/** What the section draws: the muted words, the title the pointer shows (null: none), and `spoken`, the words and the title's
 *  reason together, which the section gives a screen reader as the row's description, so touch and keyboard users hear what
 *  the hover title shows (review 5490, lens 2). */
export interface GenerationLine {
  readonly text: string;
  readonly title: string | null;
  readonly spoken: string;
}

const lineOf = (text: string, title: string | null, spoken?: string): GenerationLine =>
  ({ text, title, spoken: spoken ?? (title === null ? `${text}.` : `${text}. ${title}`) });

/** A generation that could not be read: a dash, its reason in the title. */
export const GENERATION_UNREAD_TEXT = '—';

const PHASE_WORDS: Readonly<Record<GenerationPhase, string>> = { renewing: 'renewing', degraded: 'renewal stopped' };
const PHASE_TITLES: Readonly<Record<GenerationPhase, string>> = {
  renewing: 'A renewal is in flight: the session is handing over to a fresh conversation.',
  degraded: 'The renewal stopped and waits on you: an item says why.',
};

/** The generation's name: its number, and its term only when it is above 1. */
function generationName(term: number, n: number): string {
  return term > 1 ? `Term ${term} · generation ${n}` : `Generation ${n}`;
}

/** Float error a whole percent must not lose to: 0.58 × 100 is 57.99999999999999 in binary floating point (review 5490 F6). */
const PERCENT_EPSILON = 1e-9;

/** The whole percent a fraction reaches, never past 100 (a renewal past its threshold is due, and says so instead). */
const percentOf = (fraction: number): number => Math.min(100, Math.floor(fraction * 100 + PERCENT_EPSILON));

/** The words for one reading of the field. A phase speaks before a due, and a due before the gauge; a due or a gauge that is
 *  not measured says nothing, never a guess. The gauge's title names the row that is nearest, in its trigger's own words. */
export function generationLine(view: SessionGenerationView): GenerationLine | null {
  if (view.kind === 'none' || view.kind === 'unknown') return null;
  if (view.kind === 'unmeasured') return lineOf(GENERATION_UNREAD_TEXT, `The generation could not be read: ${view.what}.`);
  const name = generationName(view.term, view.n);
  if (view.phase !== null) return lineOf(`${name} · ${PHASE_WORDS[view.phase]}`, PHASE_TITLES[view.phase]);
  if (view.due?.kind === 'due') {
    return lineOf(`${name} · renewal due`, isRenewalTrigger(view.due.why) ? `Renewal due: ${renewalTriggerWords(view.due.why)}.` : null);
  }
  if (view.due?.kind !== 'unmeasured' && view.headroom?.kind === 'measured') {
    const pct = percentOf(view.headroom.fraction);
    const row = renewalTriggerWords(view.headroom.row);
    // Spoken once: the words and the row, without the title's repeat of the percent (wave 357, fix E, F3).
    return lineOf(`${name} · ${pct}% to renewal`, `${pct}% to renewal (${row}).`, `${name} · ${pct}% to renewal (${row}).`);
  }
  return lineOf(name, null);
}

/** The session's generation words, or null when its row says nothing (or there is no row yet). */
export function generationLineOf(session: FleetSession | null): GenerationLine | null {
  return session === null ? null : generationLine(sessionGenerationOf(session));
}

/** Where the Overview section draws the words: on the Renew now row when it draws one, else a read-only line in its place. */
export function generationPlaceOf(acts: readonly Pick<SessionMenuEntry, 'id'>[]): 'renew-row' | 'line' {
  return acts.some((a) => a.id === 'session-renew') ? 'renew-row' : 'line';
}
