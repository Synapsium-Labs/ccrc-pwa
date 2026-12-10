// The console's one reader of the Overlord (Overlord W1 home, Task 2; plan Global Constraints, "One reader per fact"): L4. It
// reads the server's capability words (`GET /health`'s `caps`), the designation, the ladder and the readiness word (home B,
// Task 4), and keeps each as a `ReadState`. The bars, the home route, the place and the Settings rows all read this store; none fetches on its own.
//
// WHEN IT READS. At start, when the page comes back to the front, every `OVERLORD_POLL_MS` while the page is visible, and at
// once after any of the Overlord's doors answers (`refreshOverlord`). Each visible tick reads the designation and the ladder
// (with the word); the capability words are read at start, on the page coming back to the front, and on a tick while their
// last read failed (`readFailed`), so a failed first read recovers with no reload and no second timer. An answer without the
// word is an answer, not a failure: it is read again only when the page comes back. A hidden page does not poll.
//
// NO OVERLORD READ WITHOUT THE WORD (plan question 9). While the server does not advertise `overlord-v1`, only the caps are
// read, so a server without the word sees none of the Overlord's reads.
//
// IT DECIDES NOTHING. Each answer becomes its next state through `nextReadState` (L1), and every hook below derives through
// the L1 deciders (`homePlace.ts`). A late answer of an earlier call never overwrites a later one (`seq`).
import { useMemo } from 'react';
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { ConsentAnswer } from '../../../shared/overlord-consent';
import type { DesignationView } from '../../../shared/overlord-designation';
import type { LadderWire } from '../../../shared/overlord-ladder';
import type { ReadinessWire } from '../../../shared/overlord-readiness';
import { api, ApiError, ApiTimeout } from '../lib/api';
import { onPageVisible } from '../lib/pageClock';
import {
  capReadOf, consentHomeOf, designationStateOf, homePlace, homeSettled, overlordShown, rungReadOf,
  type ConsentHome, type DesignationState, type HomeAnswer, type RungRead,
} from '../overlord/homePlace';
import { refusalWordOf } from '../overlord/placeWords';
import { nextReadState, readFailed, type ReadOutcome } from '../overlord/readOutcome';
import type { ReadState } from '../overlord/readState';
import type { ConsentRefusal } from '../overlord/startLine';

/** How often a visible page re-reads the designation and the ladder. */
export const OVERLORD_POLL_MS = 60_000;

type Absent = { readonly absent: true };
/** The three calls, injectable for tests; the default is `lib/api.ts`'s. */
export interface OverlordReads {
  caps(): Promise<{ readonly caps?: readonly string[] }>;
  designation(): Promise<{ readonly designation: DesignationView | null; readonly consent?: ConsentAnswer } | Absent>;
  ladder(): Promise<LadderWire | Absent>;
  readiness(): Promise<ReadinessWire | Absent>;
}

export interface OverlordStoreDeps {
  readonly reads?: OverlordReads;
  readonly now?: () => number;
}

export interface OverlordState {
  readonly caps: ReadState<readonly string[]>;
  readonly designation: ReadState<DesignationView | null>;
  /** The start consent from the designation read's answer (auto-start PR 4). Undefined is "not served": an older server, an
   *  `absent` 404, or no answer yet. A failed read keeps the last value, as `designation` keeps its own. */
  readonly consent: ConsentAnswer | undefined;
  /** Why the newest designation read served no consent, where the start line can speak to it: `auth-off` while the account
   *  gate refuses the read (sign-in dark), else null (`ConsentRefusal`, D-9441). Apart from `consent`, never folded into it. */
  readonly consentRefused: ConsentRefusal;
  readonly ladder: ReadState<LadderWire>;
  /** The readiness word (home B): its 503 `unavailable` is unmeasured, an older server's 404 `absent`. */
  readonly readiness: ReadState<ReadinessWire>;
  /** The number of the ladder call whose answer `ladder` holds, 0 before any (home C's carried 4d). Calls are numbered as they
   *  are ISSUED, so a door that answered after call N trusts only an answer of a call numbered above N: one issued after it. */
  readonly ladderSeq: number;
  /** The number of the newest ladder call issued so far. */
  ladderIssued(): number;
  /** Start reading; the answer stops it. Counted, so two starters share one poll and the last stop ends it. */
  start(): () => void;
  /** Re-read the designation, the ladder and the readiness word now (after a door answered), when the word is advertised. */
  refresh(): Promise<void>;
  /** Re-read everything now, the caps first. */
  readAll(): Promise<void>;
}

export type OverlordStore = UseBoundStore<StoreApi<OverlordState>>;

const DEFAULT_READS: OverlordReads = {
  caps: () => api.serverCaps(),
  designation: () => api.overlordDesignation(),
  ladder: () => api.overlordLadder(),
  readiness: () => api.overlordReadiness(),
};

/** A failure's words, as the place prints them: never a value. */
function failureWords(err: unknown): string {
  if (err instanceof ApiError) return `HTTP ${err.status}`;
  if (err instanceof ApiTimeout) return 'timeout';
  return err instanceof Error ? err.message : String(err);
}

const isAbsent = (v: object): v is Absent => 'absent' in v && (v as Absent).absent === true;
/** A 2xx body without the read's own field: not a value, so it is a failure the place prints, never a row read as nothing. */
const UNREADABLE = { kind: 'failed', error: 'unreadable answer' } as const;

export function createOverlordStore(deps: OverlordStoreDeps = {}): OverlordStore {
  const reads = deps.reads ?? DEFAULT_READS;
  const now = deps.now ?? Date.now;
  const seq = { caps: 0, designation: 0, ladder: 0, readiness: 0 };
  let starters = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopVisible: (() => void) | null = null;

  return create<OverlordState>()((set, get) => {
    /** One call, its outcome folded into its state; a later call's answer wins over an earlier one's. */
    async function read<K extends 'caps' | 'designation' | 'ladder' | 'readiness'>(
      key: K, call: () => Promise<ReadOutcome<OverlordState[K] extends ReadState<infer T> ? T : never>>,
      alongside?: () => Partial<OverlordState>,
    ): Promise<void> {
      const mine = ++seq[key];
      const outcome = await call().catch((err: unknown) => ({ kind: 'failed', error: failureWords(err) }) as const);
      if (mine !== seq[key]) return;
      // A stale read keeps its last answer, so `ladderSeq` moves only with an answer.
      const answeredSeq = key === 'ladder' && outcome.kind === 'value' ? { ladderSeq: mine } : {};
      // What rides on the same answer (the designation's consent) is set only once the answer is the newest one.
      set({ [key]: nextReadState(get()[key] as ReadState<never>, outcome as ReadOutcome<never>, now()), ...answeredSeq, ...alongside?.() } as Partial<OverlordState>);
    }
    const shown = (): boolean => overlordShown(capReadOf(get().caps));

    const refresh = async (): Promise<void> => {
      if (!shown()) return;
      // The consent rides on the designation's answer: an answer without it (an older server) or an `absent` 404 is "not served"
      // (undefined); a failed or unreadable answer sets nothing, so the last value stands.
      // A refusal `auth-off` (the account gate, sign-in dark) is kept apart, so the start line can draw the readiness read's own
      // wait on sign-in (D-9441); any other outcome clears it.
      let withConsent: Partial<OverlordState> = { consentRefused: null };
      await Promise.all([
        read('designation', async () => {
          const body = await reads.designation().catch((err: unknown) => {
            if (err instanceof ApiError && refusalWordOf(err.body) === 'auth-off') withConsent = { consentRefused: 'auth-off' };
            throw err;
          });
          if (isAbsent(body)) { withConsent = { consent: undefined, consentRefused: null }; return { kind: 'absent' }; }
          if (!('designation' in body)) return UNREADABLE;
          withConsent = { consent: body.consent, consentRefused: null };
          return { kind: 'value', value: body.designation };
        }, () => withConsent),
        read('ladder', async () => {
          const body = await reads.ladder();
          if (isAbsent(body)) return { kind: 'absent' };
          return typeof body.operatorRung === 'string' ? { kind: 'value', value: body } : UNREADABLE;
        }),
        read('readiness', async () => {
          const body = await reads.readiness();
          if (isAbsent(body)) return { kind: 'absent' };
          return typeof body.word === 'string' && typeof body.since === 'number' ? { kind: 'value', value: body } : UNREADABLE;
        }),
      ]);
    };
    const readAll = async (): Promise<void> => {
      // An older server's `/health` carries no `caps`: it advertises no word, which is an answer, not a failure.
      await read('caps', async () => ({ kind: 'value', value: (await reads.caps()).caps ?? [] }));
      await refresh();
    };

    return {
      caps: { state: 'loading' },
      designation: { state: 'loading' },
      consent: undefined,
      consentRefused: null,
      ladder: { state: 'loading' },
      readiness: { state: 'loading' },
      ladderSeq: 0,
      ladderIssued: () => seq.ladder,
      refresh,
      readAll,
      start: () => {
        starters += 1;
        if (starters === 1) {
          void readAll();
          timer = setInterval(() => {
            if (document.visibilityState === 'hidden') return;
            void (readFailed(get().caps) ? readAll() : refresh());
          }, OVERLORD_POLL_MS);
          stopVisible = onPageVisible(() => { void readAll(); });
        }
        let stopped = false;
        return () => {
          if (stopped) return;
          stopped = true;
          starters -= 1;
          if (starters > 0) return;
          if (timer !== null) clearInterval(timer);
          timer = null;
          stopVisible?.();
          stopVisible = null;
        };
      },
    };
  });
}

export const useOverlordStore: OverlordStore = createOverlordStore();

/** Re-read the designation, the ladder and the readiness word now: every Overlord door calls it after its answer. */
export function refreshOverlord(): Promise<void> {
  return useOverlordStore.getState().refresh();
}

/** Whether the server advertises `overlord-v1` (an answered read naming it). */
export function useOverlordShown(): boolean {
  return useOverlordStore((s) => overlordShown(capReadOf(s.caps)));
}

export function useDesignationState(): DesignationState {
  const read = useOverlordStore((s) => s.designation);
  return useMemo(() => designationStateOf(read), [read]);
}

export function useLadder(): ReadState<LadderWire> {
  return useOverlordStore((s) => s.ladder);
}

/** The readiness word's read, as the place and the two readiness lines draw it. */
export function useReadiness(): ReadState<ReadinessWire> {
  return useOverlordStore((s) => s.readiness);
}

export function useRungRead(): RungRead {
  const read = useOverlordStore((s) => s.ladder);
  return useMemo(() => rungReadOf(read), [read]);
}

/** The start consent as the designation read last answered it; undefined is "not served" (`ConsentAnswer`). */
export function useConsent(): ConsentAnswer | undefined {
  return useOverlordStore((s) => s.consent);
}

/** Why the newest designation read served no consent, where the start line can speak to it (`ConsentRefusal`, D-9441). */
export function useConsentRefused(): ConsentRefusal {
  return useOverlordStore((s) => s.consentRefused);
}

/** The consent as the home and the places read it (`consentHomeOf`). */
export function useConsentHome(): ConsentHome {
  return useOverlordStore((s) => consentHomeOf(s.consent));
}

/** Where the console's home is, from the reads through `homePlace` alone. */
export function useHome(): HomeAnswer {
  const caps = useOverlordStore((s) => s.caps);
  const designation = useOverlordStore((s) => s.designation);
  const ladder = useOverlordStore((s) => s.ladder);
  const consent = useConsentHome();
  return useMemo(
    () => homePlace(capReadOf(caps), designationStateOf(designation), rungReadOf(ladder), consent),
    [caps, designation, ladder, consent],
  );
}

/** Whether no read the home depends on is still loading (`homeSettled`). */
export function useHomeSettled(): boolean {
  return useOverlordStore((s) => homeSettled(s.caps, s.designation, s.ladder, consentHomeOf(s.consent)));
}
