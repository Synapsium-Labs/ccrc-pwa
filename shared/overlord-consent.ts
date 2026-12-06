// The start consent's words (Overlord spec §3.2.1, C84; plan `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`
// Task 1). Ring L0, context C5: the PWA bundles this file, so it imports only `shared/` modules.
//
// The consent is one switch, "Start the Overlord by itself": on by default, effective once the operator confirms it behind
// the step-up, with the model class, the account set and the lanes ticked under "Set these live too". Its stored states are
// `on` and `off`; its read adds `unconfirmed` (never confirmed, or an `on` record held after a roll forward over a build that
// did not record its boots) and `unmeasured` (a read that failed, never folded into a wait).
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE } from './lane-arm.js';
import type { OverlordModelClass } from './overlord-designation.js';
import type { PoolSet } from './poolset.js';

/** The two stored states, and the record's `state`. `on` widens, `off` narrows. */
export const CONSENT_STATE_MAP = { on: true, off: true } as const;
export type ConsentState = keyof typeof CONSENT_STATE_MAP;
export const CONSENT_STATES = Object.keys(CONSENT_STATE_MAP) as ConsentState[];
export const isConsentState = (v: unknown): v is ConsentState => typeof v === 'string' && Object.hasOwn(CONSENT_STATE_MAP, v);

/** The words a read of the consent answers. */
export const CONSENT_READ_WORD_MAP = { on: true, off: true, unconfirmed: true, unmeasured: true } as const;
export type ConsentReadWord = keyof typeof CONSENT_READ_WORD_MAP;
export const CONSENT_READ_WORDS = Object.keys(CONSENT_READ_WORD_MAP) as ConsentReadWord[];

/** Why a consent reads `unconfirmed`: no record was ever confirmed here, or the `on` record is held after a foreign boot. */
export const CONSENT_UNCONFIRMED_WHY_MAP = { never: true, held: true } as const;
export type ConsentUnconfirmedWhy = keyof typeof CONSENT_UNCONFIRMED_WHY_MAP;

/** The lanes the confirm may tick under "Set these live too": the three lanes the Overlord's start needs (Table 3.2a, row 7),
 *  in their order. The same three rows as the replay quiz's (`server/src/continuity/quiz.ts#W1A_ARM_ROWS`), which a census
 *  holds equal. */
export const CONSENT_LANES = [CONTINUITY_LANE, LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE] as const;
export type ConsentLane = (typeof CONSENT_LANES)[number];
export const isConsentLane = (v: unknown): v is ConsentLane => typeof v === 'string' && (CONSENT_LANES as readonly string[]).includes(v);

/** A list of ticked lanes in canonical form: each a consent lane, sorted, none twice. */
export function isConsentLaneList(v: unknown): v is readonly ConsentLane[] {
  if (!Array.isArray(v)) return false;
  for (let i = 0; i < v.length; i += 1) {
    if (!isConsentLane(v[i])) return false;
    if (i > 0 && !((v[i - 1] as string) < (v[i] as string))) return false;
  }
  return true;
}

/** The consent door's three bodies (`POST /api/overlord/auto-start`), exactly one of them. `on` asks the step-up. */
export type ConsentDoorBody =
  | {
    readonly state: 'on'; readonly model: OverlordModelClass;
    readonly accountPools: PoolSet;
    readonly lanes: readonly ConsentLane[];
  }
  | { readonly state: 'off' }
  | { readonly tryAgain: true };

/** An account set as the consent's wire spells it: `PoolSet` itself (review 5093 F8), named here for the wire's readers. */
export type ConsentPoolsWire = PoolSet;

/** One confirmed record's values as the console reads them: the server's `ConsentValues` without its `opKey`, which stays on
 *  the server (auto-start PR 4, D-9424). */
export interface ConsentValuesWire {
  readonly model: OverlordModelClass;
  readonly accountPools: ConsentPoolsWire;
  readonly lanes: readonly ConsentLane[];
}

/** The consent's read on the wire, one arm per read word. `tryAgainPending` is true while the operator's Try again waits for the
 *  lane to consume it. `unmeasured` carries the reader's detail and is never folded into a wait or into `off`. */
export type ConsentWire =
  | { readonly word: 'on'; readonly values: ConsentValuesWire; readonly tryAgainPending: boolean }
  | { readonly word: 'off'; readonly values: ConsentValuesWire }
  | { readonly word: 'unconfirmed'; readonly why: 'never' }
  | { readonly word: 'unconfirmed'; readonly why: 'held'; readonly values: ConsentValuesWire }
  | { readonly word: 'unmeasured'; readonly detail: string };

/** What the product proposes on the confirm (C84): `opus`, and every pool that holds a counted account, with untagged accounts
 *  only where no pool is tagged (D-9428). */
export interface ConsentProposal { readonly model: 'opus'; readonly accountPools: ConsentPoolsWire }

/** The class and set a start will use (review 4869 R1, C83): the row's once a designate has gone live (`row`), else the
 *  consent's while it reads `on` or `held` (`consent`), else the proposal (`proposal`). */
export interface ConsentStartsWith {
  readonly model: OverlordModelClass;
  readonly accountPools: ConsentPoolsWire;
  readonly from: 'row' | 'consent' | 'proposal';
}

/** The designation read's `consent` field (`GET /api/overlord/designation`, both arms; D-9424). Additive: an older server sends
 *  none, and a reader treats that as "not served". `proposal` is null when the account facts could not be read; `startsWith`
 *  is null when nothing is known. */
export interface ConsentAnswer {
  readonly read: ConsentWire;
  readonly proposal: ConsentProposal | null;
  readonly startsWith: ConsentStartsWith | null;
}

/** What Start now's answer says of the consent it records (D-9292, D-9429): recorded, or refused with the writer's word and
 *  detail while the start stands. Absent when the body carried no `lanes`. */
export type StartNowConsent =
  | { readonly recorded: true }
  | { readonly recorded: false; readonly word: string; readonly detail: string };
