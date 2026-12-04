// The console's ONE reader of a programme's lifecycle (programme lifecycle spec §15: "read by one PWA reader (W6)"; built
// early by desktop polish wave 234 under the name and home W6 planned, by the coordinator's ruling). Ring L1: pure, no store,
// no component. It holds only what the programme screen's header needs: the shown state as a word, and whether Pause or
// Resume is offered. W6 extends this file (End, Reopen, Repair, Hand over, History); nothing else reads `lifecycle`.
//
// `GET /api/programmes` adds `lifecycle` to a row additively, so an older server sends none: that, and a word this build does
// not hold, read as null, which offers no door and draws no state word. Never folded into a lifecycle.
import { PROGRAMME_LIFECYCLES, type ProgrammeLifecycle, type ProgrammeStateEdge } from '../../../shared/programmeLifecycle';
import { isOneOf, isRecord } from '../lib/wire';

/** A row's shown lifecycle, or null when it carries none this build can read (an older server, or a newer word). */
export function lifecycleOf(row: unknown): ProgrammeLifecycle | null {
  return isRecord(row) && isOneOf(PROGRAMME_LIFECYCLES, row.lifecycle) ? row.lifecycle : null;
}

/** The door the header offers for a lifecycle (spec §5's pause and resume rows): Pause while the programme can still run, Resume
 *  while it is paused, nothing once it has ended or while its stored state is unreadable (repair is W6's). */
const OFFER: Readonly<Record<ProgrammeLifecycle, Extract<ProgrammeStateEdge, 'pause' | 'resume'> | null>> = {
  open: 'pause', active: 'pause', idle: 'pause', paused: 'resume', done: null, abandoned: null, unknown: null,
};
export const lifecycleOffer = (l: ProgrammeLifecycle | null): Extract<ProgrammeStateEdge, 'pause' | 'resume'> | null =>
  l === null || !Object.hasOwn(OFFER, l) ? null : OFFER[l];

/** The state word, one per lifecycle; a word a newer server adds reads as itself. */
const WORD: Readonly<Record<ProgrammeLifecycle, string>> = {
  open: 'Open', active: 'Active', idle: 'Idle', paused: 'Paused', done: 'Done', abandoned: 'Abandoned', unknown: 'State unknown',
};
export const lifecycleWord = (l: ProgrammeLifecycle): string => (Object.hasOwn(WORD, l) ? WORD[l] : l);
