// Build 9b, wave 1 — the L0 slice (spec §2 `shared/`, D9-D14). The peers/
// claims/ledger vocabulary: every name the unshipped half of build 9 speaks
// over the wire, declared once, derived once, narrowed at exactly one door.
//
// WHAT THIS PINS AND WHY:
//  - CLAIM_STATES is a TABLE the type derives from (MAIL_REJECT_CODES's
//    as-const idiom, api.ts:3671) — order included, because wave 7's
//    migration generates the `claims` CHECK constraint from this array and a
//    silent reorder is a silent schema rewrite.
//  - isPeerDeliverable's empty-reason arm: 'no:' with no reason is an
//    unexplained refusal — the overloaded-value defect at the one seam whose
//    whole job is the reason (D9/D12).
//  - PEER_ETIQUETTE is five rules, one per primitive, and quotable in BOTH
//    skill quoting styles (D17, D-104): no double-quote anywhere, no
//    straight apostrophe anywhere.
//  - L0 purity: shared/api.ts imports exactly one thing, a TYPE. The PWA
//    bundles this file, so a `node:*` import is a broken browser bundle —
//    vitest runs under node and cannot feel that breakage, which is exactly
//    why the assertion exists here.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CLAIM_STATES, isClaimState,
  isPeerDeliverable,
  PEER_ETIQUETTE,
  DEVIATION_ALLOC_STATES, isDeviationAllocState,
  CLAIM_LEASE_MS, CLAIM_HARD_CAP_MS, CLAIM_INTENT_MAX_BYTES,
  LEDGER_SEED_GAP, LEDGER_STALE_MS, LEDGER_TITLE_MAX_BYTES,
  PEER_MAIL_MAX_OUTSTANDING, PEER_MAIL_HOURLY,
  MAIL_REJECT_CODES,
} from '../../shared/api.js';
import type {
  ClaimState, PeerDeliverable,
  PeerSummary, ClaimSummary, ClaimConflict, DeviationAllocation,
} from '../../shared/api.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const apiPath = path.resolve(here, '../../shared/api.ts');

describe('claim states are a table the type derives from', () => {
  it('holds exactly the four states, in declaration order', () => {
    expect(CLAIM_STATES).toEqual(['live', 'released', 'lapsed', 'broken']);
  });

  it('is total in both directions at compile time', () => {
    // TS2741 here the day CLAIM_STATES gains a member this map lacks; TS2353
    // the day the map gains one the array does not have. typecheck-tests
    // compiles this file, so the guarantee is a gate, not a comment.
    const total: Record<ClaimState, true> = {
      live: true, released: true, lapsed: true, broken: true,
    };
    expect(Object.keys(total)).toEqual([...CLAIM_STATES]);
  });

  it('isClaimState is the only narrowing door, and it refuses the near-misses', () => {
    for (const s of CLAIM_STATES) expect(isClaimState(s), s).toBe(true);
    // 'expired' is the word a later edit reaches for; the state is 'lapsed'
    // (D12: lapse, do not delete — an ended claim is history, not garbage).
    expect(isClaimState('expired')).toBe(false);
    expect(isClaimState('')).toBe(false);
    expect(isClaimState(null)).toBe(false);
    expect(isClaimState(undefined)).toBe(false);
  });
});

describe('peer deliverability is three answers, not two', () => {
  it('accepts the two bare words and a reasoned no', () => {
    expect(isPeerDeliverable('yes')).toBe(true);
    // D9: registry-unmeasurable is 'unknown', and 'unknown' is NOT 'no' —
    // doubt about a peer is not evidence against it.
    expect(isPeerDeliverable('unknown')).toBe(true);
    const reasoned: PeerDeliverable = 'no:stopped';
    expect(isPeerDeliverable(reasoned)).toBe(true);
    expect(isPeerDeliverable('no:never-started')).toBe(true);
  });

  it('refuses no: with an empty reason — an unexplained no is the overloaded value, not a shorter one', () => {
    expect(isPeerDeliverable('no:')).toBe(false);
    expect(isPeerDeliverable('no')).toBe(false);
  });

  it('refuses non-strings and words outside the shape', () => {
    expect(isPeerDeliverable(null)).toBe(false);
    expect(isPeerDeliverable(true)).toBe(false);
    expect(isPeerDeliverable('maybe')).toBe(false);
    // Shape, not policy: the PRODUCER is held to sweepMail's structural
    // ladder by deliverability-parity.test.ts (wave 7), not by this guard.
  });
});

describe('the etiquette is five rules, one per primitive, quotable in both skill styles', () => {
  it('is exactly five rules — the tuple type pins it at compile time too', () => {
    const five: readonly [string, string, string, string, string] = PEER_ETIQUETTE;
    expect(five).toHaveLength(5);
  });

  it('each rule names its mechanism', () => {
    expect(PEER_ETIQUETTE[0]).toContain('409');            // claims
    expect(PEER_ETIQUETTE[1]).toContain('/api/peers');     // discovery
    expect(PEER_ETIQUETTE[2]).toContain('/api/lifecycle'); // history
    expect(PEER_ETIQUETTE[2]).toContain('archive stamp');
    expect(PEER_ETIQUETTE[3]).toContain('human-timescale');// mail
    expect(PEER_ETIQUETTE[4]).toContain('deviation');      // ledger
  });

  it('carries no double-quote and no straight apostrophe (D17/D-104: both skill quoting styles must quote a rule verbatim)', () => {
    for (const rule of PEER_ETIQUETTE) {
      expect(rule, rule).not.toContain('"');
      expect(rule, rule).not.toContain("'");
    }
  });

  it('stays a card, not an essay — it rides every /api/peers answer', () => {
    expect(PEER_ETIQUETTE.join('\n').length).toBeLessThanOrEqual(1200);
  });
});

describe('the numbers are the spec numbers, and the lease sits under the cap', () => {
  it('claims: a 45-minute lease under an 8-hour hard cap', () => {
    expect(CLAIM_LEASE_MS).toBe(45 * 60_000);
    expect(CLAIM_HARD_CAP_MS).toBe(8 * 60 * 60_000);
    // The ordering is the invariant, not a restatement: renewal extends the
    // lease and NEVER the cap, so doubt cannot hold forever (D12). Swapping
    // the two constants would invert that silently.
    expect(CLAIM_LEASE_MS).toBeLessThan(CLAIM_HARD_CAP_MS);
  });

  it('intent is capped at 512 bytes', () => {
    expect(CLAIM_INTENT_MAX_BYTES).toBe(512);
  });

  it('ledger: a 50-number seed gap, staleness at 7 days, the title one subject line', () => {
    expect(LEDGER_SEED_GAP).toBe(50);
    expect(LEDGER_STALE_MS).toBe(7 * 24 * 60 * 60_000);
    // The mail subject's number ON PURPOSE, but a separate constant: the log
    // repeats the title once per allocated number, so this cap's real bound
    // is title x LEDGER_ALLOC_MAX per request (fix round, cluster 2).
    expect(LEDGER_TITLE_MAX_BYTES).toBe(200);
  });

  it('peer mail: 3 outstanding per pair, 12 per sender-hour', () => {
    expect(PEER_MAIL_MAX_OUTSTANDING).toBe(3);
    expect(PEER_MAIL_HOURLY).toBe(12);
  });
});

describe('the mail table carries the two peer-lane codes (landed with wave 0)', () => {
  it('declares duplicate and peer-quota', () => {
    expect(MAIL_REJECT_CODES).toContain('duplicate');
    expect(MAIL_REJECT_CODES).toContain('peer-quota');
  });
});

describe('L0 stays import-free: the PWA bundles this file', () => {
  it('shared/api.ts has exactly twenty-eight import lines: twenty-two types, and six values from import-free L0 siblings (D-3021)', () => {
    // Account-pool membership, release rollout, the box-token console card and
    // the node role each added an L0 sibling shape, and the session's workflow
    // rows (D-5560) a sixth, and the lane state's wire words (D-6058 (3)) a seventh, and the fleet health's disk block (D-6615) an eighth, and the landing checks mail token (a type-only import, `typeof import(...)` being forbidden) a tenth: no duplicate wire types.
    // The reaping breadcrumb (ARCH-25, #531) a ninth, its parser a value: the rule this pin defends still
    // holds, shared/api.ts pulls nothing into the PWA but L0, because reapcrumb.ts imports nothing
    // (`reapcrumb.test.ts` pins that). The fleet health's host-pressure block (#1170) an
    // eleventh, a type from the import-free pressure.ts. The landing line's wire answer (landing order wave 5e, its type moved here in 5f) a twelfth,
    // `LandingWrite`, a type from the import-free landingLine.ts. The operator's waiting frame (programme ledgers PL4) a thirteenth, a type from
    // ledgers.ts, which imports from api.ts only types and the run-state list: the import is erased, so nothing cycles.
    // The fleet health's backup block (D-7858) a fourteenth, a type from the import-free backup.ts. The box settings' failure
    // words (D-6916) a fifteenth, the `ReadFailure` type from agent-protocol.ts, which does import values from api.ts at run
    // time: no cycle forms because this file's import is `import type`, erased at compile; and single-definition forbids
    // restating the absent/unreadable pair.
    // The test box connect routes (D-8166) a sixteenth, the verb's act and status types from testbox-admin.ts, which imports
    // values from api.ts: the same `import type`, erased at compile, so again no cycle forms.
    // The hook event union (D-8613) an eighteenth, `HookEvent` and its compare `hookEventIs`, a value from the import-free
    // hook-events.ts (`single-definition/hook-events.test.ts` pins that it imports nothing).
    // The list of what ccrc types (Overlord W1, the vocabulary piece) a nineteenth, `IDLE_COMPACT_NUDGE_PROMPT` and
    // `RESUME_PROMPT_PREFIX`, values from the import-free injected-prompts.mjs, which `shared/api.ts` re-exports so no
    // importer changes (`single-definition/injected-prompts.test.ts` and `time-ports.test.ts` hold that it reads nothing).
    // The account facts (Overlord W1 serviceability A) a twentieth, `RosterFactsWire`, a type from the import-free
    // rosterFacts.ts, which `RosterWire` extends as it extends `RosterKindWire`.
    // The park (approvals PR 3) a twenty-first, its word and the v2 record's authority and family, types from the
    // import-free approval-park.ts (it imports nothing), beside the record they type.
    // The team-link vocabulary (linear-hierarchy wave 8, D-8635) a twenty-second, a type-only import from linking.ts, which
    // imports from api.ts: erased at compile, so no cycle forms.
    const lines = readFileSync(apiPath, 'utf8').split('\n');
    const imports = lines.filter((l) => /^import\s/.test(l));
    expect(imports).toEqual([
      "import type { Hue, RosterKindWire } from './roster.js';",
      "import type { RosterFactsWire } from './rosterFacts.js';",
      "import type { AccountPoolWire } from './poolrule.js';",
      "import type { BuildInfo } from './buildinfo.js';",
      "import type { BoxTokenView } from './box-token.js';",
      "import type { ReadFailure } from './agent-protocol.js';",
      "import type { PerfHealth } from './perf.js';",
      "import type { HelperFrameMembers, HelperReportAnswer, HelperReportRequest, WorkflowView } from './workflows.js';",
      // The session socket's older chat pages (desktop polish wave 171) a twenty-fifth line, a type-only import from
      // olderPage.ts, which holds that vocabulary because this file is growth-capped: it imports only types (`ChatEvent`
      // from this file, `ReadFailure` from agent-protocol.ts), so the import is erased at compile and nothing cycles.
      "import type { OlderPageAnswer, OlderPageRequest } from './olderPage.js';",
      "import type { WaitingView } from './ledgers.js';",
      "import type { CHECKS_MAIL_TOKEN } from './landing.js';",
      // The coordinator advisor (D-8967), a twenty-first type: `shared/coordinatorAdvisor.ts` holds the vocabulary because
      // this file is growth-capped. Type-only, so erased at compile; its one import is `isRegistryId` from this file, so
      // nothing cycles at run time.
      "import type { AdvisorApplyPath, AdvisorSpawnRecord, AdvisorState, FleetAdvisor } from './coordinatorAdvisor.js';",
      // The cap in force (D-8920), a twentieth type: `shared/runCap.ts` holds the vocabulary because this file is
      // growth-capped. Type-only, so erased at compile, and its own imports are L0 (a type from this file, and
      // `pressure.ts`'s list of reasons).
      "import type { CoordCapNow } from './runCap.js';",
      "import type { ApprovalParkWord, ApprovalRulingAuthority, ApprovalRulingFamily } from './approval-park.js';",
      "import type { LandingWrite } from './landingLine.js';",
      "import { hookEventIs, type HookEvent } from './hook-events.js';",
      // The provider retry (D-9100) a fifth value line: the session's wire field and its one reader, from the import-free
      // `provider-retry-wire.ts` (below).
      "import { providerRetryOf, type ProviderRetryWire } from './provider-retry-wire.js';",
      // The session's generation (Overlord wave 355) a sixth value line: the wire field's shape and the revive's one reader, from
      // the import-free `sessionGeneration.ts` (below).
      "import { sessionGenerationKey, type SessionGeneration } from './sessionGeneration.js';",
      // The programme lifecycle (W1, D-8983, D-8993) a fourth value line: the stored states and the open refusals from the
      // import-free `programmeLifecycle.ts` (it imports nothing), held there because this file is growth-capped.
      "import { PROGRAMME_RUN_REFUSAL_MAP, PROGRAMME_STORED_STATES, type ProgrammeLifecycleFields, type ProgrammeRunRefuseCode, type ProgrammesLifecycleAnswer, type ProgrammesWindowAnswer, type ProgrammeStoredState } from './programmeLifecycle.js';",
      "import { IDLE_COMPACT_NUDGE_PROMPT, RESUME_PROMPT_PREFIX } from './injected-prompts.mjs';",
      "import type { NodeRole } from './node-role.js';",
      // The sign-in's state words (accounts plan Task A21) join the same import-free `accounts.ts` line: no new import.
      "import type { AccountStateAnswer, AuthMethod, AuthStatusState, LaneState } from './accounts.js';",
      "import type { DiskHealth } from './disk.js';",
      "import { parseReapCrumb, type ReapCrumb } from './reapcrumb.js';",
      "import type { HostPressureHealth } from './pressure.js';",
      "import type { BackupHealth } from './backup.js';",
      "import type { TestboxAct, TestboxActOutcome, TestboxAdminCode, TestboxAdminStatus, TestboxSettingChange } from './testbox-admin.js';",
      "import type { TeamCandidateWire, TeamLinkWire } from './linking.js';",
    ]);
    const retry = readFileSync(apiPath.replace(/api\.ts$/, 'provider-retry-wire.ts'), 'utf8');
    expect(retry.split('\n').filter((l) => /^\s*(import|export .* from)\b/.test(l)), 'provider-retry-wire.ts imports nothing').toEqual([]);
    const generation = readFileSync(apiPath.replace(/api\.ts$/, 'sessionGeneration.ts'), 'utf8');
    expect(generation.split('\n').filter((l) => /^\s*(import|export .* from)\b/.test(l)), 'sessionGeneration.ts imports nothing').toEqual([]);
  });
});

describe('the wire shapes compile as declared (typecheck-tests carries the real teeth)', () => {
  it('a PeerSummary literal is total', () => {
    const peer: PeerSummary = {
      id: 'ccrc-pwa-quiet-river', uuid: null, project: 'ccrc-pwa',
      workspace: 'quiet-river', branch: 'feat/mirror-lens', wrapper: null,
      lifecycle: 'running', deliverable: 'yes',
      archivedAt: null, archivedStale: false, hibernatedAt: null,
      held: null, intent: null,
    };
    expect(peer.deliverable).toBe('yes');
  });

  it('a ClaimSummary literal is total, and a ClaimConflict carries the envelope', () => {
    const claim: ClaimSummary = {
      id: 7, project: 'ccrc-pwa', paths: ['server/src/coord/store.ts'],
      heldBy: 'ccrc-pwa-quiet-river', heldByUuid: null,
      intent: 'wave 2: store methods for the mirror', runId: null,
      state: 'live', createdAt: 1_756_000_000_000, renewedAt: 1_756_000_000_000,
      expiresAt: 1_756_000_000_000 + CLAIM_LEASE_MS,
      hardExpiresAt: 1_756_000_000_000 + CLAIM_HARD_CAP_MS,
      endedAt: null, endedBy: null, chainedFrom: null,
    };
    const conflict: ClaimConflict = {
      path: 'server/src/coord/store.ts', claimedPath: 'server/src/coord',
      claimId: claim.id, heldBy: claim.heldBy, heldByUuid: null,
      intent: claim.intent, runId: null,
      expiresAt: claim.expiresAt, deliverable: 'yes',
      mailHint: { toId: claim.heldBy, subject: 'claim conflict: server/src/coord/store.ts' },
    };
    expect(conflict.claimId).toBe(7);
  });

  it('a DeviationAllocation literal is total, and stale is derived, never stored', () => {
    expect(DEVIATION_ALLOC_STATES).toEqual(['allocated', 'landed']);
    // D13 says landed rows are MARKED and stale rows are REPORTED — the D4
    // doctrine: a fact about a row and a clock is derived by the reader,
    // never stored, so it cannot disagree with its own inputs.
    expect(DEVIATION_ALLOC_STATES as readonly string[]).not.toContain('stale');
    for (const s of DEVIATION_ALLOC_STATES) expect(isDeviationAllocState(s), s).toBe(true);
    expect(isDeviationAllocState('stale')).toBe(false);
    const row: DeviationAllocation = {
      project: 'ccrc-pwa', n: 999, title: 'mirror cursor is an optimisation',
      allocatedTo: 'ccrc-pwa-quiet-river', runId: null,
      allocatedAt: 1_756_000_000_000, state: 'allocated',
      landedAt: null, landedIn: null, stale: false,
    };
    expect(row.n).toBe(999);
  });
});
