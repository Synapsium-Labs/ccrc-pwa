// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md §2.1, §2.6): the console's words and its
// readers of the two doors' answers. L1: pure. The panel (`ProgrammeLimitsPanel.tsx`) and Advanced's mode row
// (`screens/ProgrammeLimitsModeSection.tsx`) render nothing these readers did not admit.
import {
  LIMIT_KEYS, LIMIT_REFUSAL_WORDS, LIMITS_MODES,
  type LimitRefusal, type LimitsMode, type ProgrammeLimits, type ProgrammeLimitsView,
} from '../../../shared/programme-limits';

export type LimitKey = (typeof LIMIT_KEYS)[number];

/** Each number's label, as the panel and the edit sheet show it. */
export const LIMIT_LABEL: Readonly<Record<LimitKey, string>> = {
  reviewSoft: 'Review rounds before an extension',
  reviewHard: 'Review rounds at most',
  parallelEpics: 'Epics in flight at once',
  idleWarnDays: 'Days idle before a warning',
  idleCloseDays: 'Days idle before a close',
};

export const LIMITS_MODE_WORD: Readonly<Record<LimitsMode, string>> = { off: 'Off', shadow: 'Shadow', on: 'On' };

/** What each mode means, in one sentence. */
export const LIMITS_MODE_NOTE: Readonly<Record<LimitsMode, string>> = {
  off: 'The limits refuse nothing and record nothing.',
  shadow: 'The limits refuse nothing new; each door records what it would have refused.',
  on: 'The limits refuse: review rounds, follow-ups and parallel epics are held to these numbers.',
};

/** Each refusal word, as last week's counts name it. */
export const LIMIT_REFUSAL_WORD: Readonly<Record<LimitRefusal, string>> = {
  'review-ceiling': 'A review round past the most allowed',
  'review-extension-needed': 'A review round with no extension',
  'review-lift-retired': 'An operator lift while the limits are on',
  'follow-up-needs-run': 'A follow-up that names no run',
  'follow-up-epic': 'A follow-up outside its run\'s programme',
  'epic-parallel-limit': 'A run that would start one epic too many',
};

export const LIMITS_WORDS = {
  title: 'Limits',
  default: 'default',
  mode: 'Mode',
  would: 'Would have refused, last 7 days',
  wouldNone: 'Nothing in the last 7 days.',
  edit: 'Edit',
  editTitle: 'Change this programme\'s limits',
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
  loading: 'Reading the limits…',
  failed: 'The limits could not be read.',
  tryAgain: 'Try again',
  notWhole: 'Each limit is a whole number.',
  operatorOnly: 'Only the operator can change limits',
  saveFailed: 'The limits could not be saved.',
  modeTitle: 'Programme limits',
  modeFailed: 'The limits mode could not be read.',
  modeWriteFailed: 'The limits mode could not be changed.',
  /** Its own words, not "Try again": Advanced draws it beside run-close's own retry, and two same-named buttons are ambiguous. */
  modeTryAgain: 'Read the mode again',
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isMode = (v: unknown): v is LimitsMode => (LIMITS_MODES as readonly unknown[]).includes(v);

/** `GET`/`POST /api/programmes/:slug/limits`' answer, or null for anything it cannot be. A refusal word this console does not
 *  know is dropped; one it knows that the answer left out reads zero. */
export function asLimitsView(raw: unknown): ProgrammeLimitsView | null {
  if (!isObject(raw) || raw.ok !== true || !isMode(raw.mode) || typeof raw.isDefault !== 'boolean') return null;
  const l = raw.limits;
  if (!isObject(l) || !LIMIT_KEYS.every((k) => isWhole(l[k]))) return null;
  const w = raw.wouldLast7d;
  if (!isObject(w)) return null;
  const wouldLast7d = Object.fromEntries(LIMIT_REFUSAL_WORDS.map((k) => [k, isWhole(w[k]) ? w[k] : 0])) as Record<LimitRefusal, number>;
  const limits = Object.fromEntries(LIMIT_KEYS.map((k) => [k, l[k] as number])) as unknown as ProgrammeLimits;
  return { ok: true, limits, mode: raw.mode, isDefault: raw.isDefault, wouldLast7d };
}

/** `GET`/`POST /api/coord/programme-limits`' answer, `{ok, choice}`, or null. */
export function asLimitsMode(raw: unknown): LimitsMode | null {
  return isObject(raw) && raw.ok === true && isMode(raw.choice) ? raw.choice : null;
}

/** The edit sheet's five fields as the door's body, or null when any is not a whole number. The ranges are the server's. */
export function limitsOfForm(form: Readonly<Record<LimitKey, string>>): ProgrammeLimits | null {
  const out: Partial<ProgrammeLimits> = {};
  for (const k of LIMIT_KEYS) {
    const t = form[k].trim();
    if (!/^\d+$/.test(t)) return null;
    out[k] = Number(t);
  }
  return out as ProgrammeLimits;
}

/** A save's answer in words: null for a 2xx; a 400's detail verbatim; a 403 names the operator; anything else, the save failed. */
export function limitsSaveWords(status: number, body: unknown): string | null {
  if (status >= 200 && status < 300) return null;
  if (status === 403) return LIMITS_WORDS.operatorOnly;
  if (status === 400 && isObject(body) && typeof body.detail === 'string' && body.detail.trim() !== '') return body.detail;
  return LIMITS_WORDS.saveFailed;
}

/** "2 times", "once", or null for none. */
export const timesWord = (n: number): string | null => (n <= 0 ? null : n === 1 ? 'once' : `${n} times`);
