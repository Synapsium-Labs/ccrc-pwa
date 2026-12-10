import { constants as fsConstants, createReadStream, watch, type FSWatcher } from 'node:fs';
import { lstat, mkdir, open, readdir, readFile, realpath, stat, writeFile, type FileHandle } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ModelsAction, ModelsAsked, ReadFailure, TestboxAdminAsked, TestboxCaptureReply, TestboxOpReply, TestboxToolsSyncReply } from '../../shared/agent-protocol.js';
import type { TestboxAdminFields, TestboxAdminSub } from '../../shared/testbox-admin.js';
import type { DiskMeasured } from '../../shared/disk.js';
import { measureDisk } from '../../agent/src/disk.js';
import { measurePressure, measureSessions } from '../../agent/src/pressure.js';
import { measureTestQueue } from '../../agent/src/testQueue.js';
import { measureBackup } from '../../agent/src/backup.js';
import { readIdentOf } from '../../agent/src/fileops.js';
import type { BackupRead } from '../../shared/backup.js';
import { captureTestbox, measureTestbox, realTestboxSeams, syncTestboxTools } from '../../agent/src/testboxOp.js';
import { makeModelsSpawn, modelsEnv, runModelsOp } from '../../agent/src/modelsop.js';
import type { ModelClass } from '../../shared/models.js';
import type { OverlordHistoryRequest } from '../../shared/overlordHistory.js';
import type { OverlordHistoryAsked } from './coord/overlordHistory.js';
import { readHostMachine, type HostMachineReading, type HostPsi } from '../../shared/pressure.js';
import { isReadFromRange, LANE_STATE_DIR_NAME, laneStateOpenHolds } from '../../shared/agent-protocol.js';

/** Why a read couldn't produce content — and, since `MeasuredStat` below,
 *  why a `stat` couldn't produce {mtimeMs,size} either: ONE vocabulary for
 *  both, because they are the same two facts. `absent` means the path
 *  genuinely does not exist (ENOENT); `unreadable` means everything else — EACCES,
 *  EISDIR, ENOTDIR, ELOOP, a non-errno failure — the path IS there (or the
 *  box can't even tell) and this box just can't read it. Fail-shut on
 *  purpose: only a proven ENOENT is allowed to answer `absent`.
 *
 *  ONE RESIDUAL, stated rather than closed (wave-1 review minor m2,
 *  re-measured as D-2516): a DANGLING SYMLINK answers `absent`. `readFile`
 *  follows the link, the TARGET is missing, and the errno is ENOENT — so a
 *  name that IS in a registry listing reads measured-absent, which is the
 *  one crack in D-112's "a proven ENOENT can only come from a purge". No
 *  ccd verb writes a symlink into `$REG`, so the state is reachable only by
 *  hand. The direction is safe for holds and identity fields, but NOT for a
 *  pool marker: the server reports it untagged and lifts its API-side pool
 *  constraint while ccd correctly refuses it as unreadable. ccd remains the
 *  placement authority, so execution still fails shut. An `lstat` ladder
 *  would close the reporting divergence but is deliberately NOT built in
 *  this correction: it would put a second syscall on every field read of
 *  every session on every tick to distinguish a state no shipped writer
 *  produces.
 *
 *  DECLARED IN `shared/agent-protocol.ts`, not here (D-1438): the pair is
 *  wire-adjacent vocabulary both this file and `agent/src/fileops.ts` fold
 *  their read/stat outcomes into, and restating it here drifted into a
 *  second copy that `single-definition.test.ts` caught. Re-exported so
 *  every existing `from './io.js'` import (e.g. `registry.ts`'s
 *  `BranchEvidence`) keeps working unchanged. */
export type { ReadFailure };

/** A read that distinguishes ITS OWN two failure modes instead of collapsing
 *  both to `null`, unlike `readFile` below. See THE GOVERNING
 *  RULE in `docs/superpowers/plans/2026-08-20-fleetio-measured-read.md`
 *  (committed, not the session-scoped SDD scratch dir): the measured read is
 *  ADDITIONAL evidence, never a replacement for existing evidence — at every
 *  migrated call site, `ok:true`/`reason:'absent'` are POSITIVE answers that
 *  short-circuit, while `reason:'unreadable'` must fall back to exactly the
 *  evidence that site already used before this type existed, never replace
 *  it outright. */
export type MeasuredRead = { ok: true; content: string } | { ok: false; reason: ReadFailure };

/** A `stat` that distinguishes its own two failure modes instead of
 *  collapsing both to `null`, exactly as `MeasuredRead` does for reads — and
 *  for a sharper reason: the agent's `stat` op used to answer EACCES/ENOTDIR
 *  as `{missing:true}`, so the wire's absence marker was already a LIE for
 *  every non-ENOENT failure (D-114). `stat` derives from this. THE GOVERNING
 *  RULE applies unchanged: `ok`/`absent` are positive answers that
 *  short-circuit, `unreadable` falls back to exactly the evidence the site
 *  already used. */
export type MeasuredStat =
  | { ok: true; mtimeMs: number; size: number }
  | { ok: false; reason: ReadFailure };

/** A PATH's OWN type, which `MeasuredStat` structurally cannot carry because
 *  `stat` follows the link and answers about the target. Three positive kinds,
 *  so `other` never borrows one of the two that decide anything.
 *
 *  `unmeasured` IS A FOURTH FAILURE REASON HERE AND NOT ON THE WIRE, and the
 *  asymmetry is the point: it means this io cannot answer the question at all
 *  — an agent too old to implement the `lstat` op, which rejects the request
 *  rather than guessing. Folding it into `unreadable` would be an adapter
 *  narrowing a distinction it received, and the narrowing would be the
 *  dangerous direction: a caller that may act only on `regular` must be able
 *  to tell "this box says not a plain file" from "nobody asked". */
export type MeasuredPathKind =
  | { ok: true; kind: 'regular' | 'symlink' | 'other' }
  | { ok: false; reason: ReadFailure | 'unmeasured' };

/** The `disk` measurement as a seam answers it: what the work filesystems read (`DiskMeasured`, the decider's input),
 *  or why nothing was read. `unmeasured` is an agent too old to answer the op or any fault on the wire; `unreadable`
 *  is a local fault. Neither is ever evidence of a healthy disk, and `absent` has no meaning here. */
export type MeasuredDisk =
  | { ok: true; measured: DiskMeasured }
  | { ok: false; reason: 'unreadable' | 'unmeasured' };

/** A binary read that distinguishes its THREE failure modes. `too-large` is
 *  not a fault and not an absence: the file is there and this transport
 *  cannot carry it (the agent's `MAX_READ_B64_BYTES`, a property of the WS
 *  frame). `localIO` has no cap and therefore never answers it — the
 *  divergence is REPORTED at the seam rather than equalised, because capping
 *  `localIO` would start refusing clips this server serves today. `size` is
 *  `number | null`: null when the marker arrived without one, never a
 *  manufactured 0. */
export type MeasuredB64Read =
  | { ok: true; dataB64: string }
  | { ok: false; reason: ReadFailure }
  | { ok: false; reason: 'too-large'; size: number | null };

/** A range read that distinguishes its two failure modes. The EOF answer —
 *  `{ok: true, data: '', size}` — is a MEASUREMENT (the cursor is at the end)
 *  and never joins them. */
export type MeasuredRangeRead =
  | { ok: true; data: string; size: number }
  | { ok: false; reason: ReadFailure };

/** A directory listing that distinguishes its two failure modes instead of
 *  collapsing both to `null`, as `readdir` below does. An EMPTY listing is a
 *  positive answer, never a failure: `ok: true` with no entries means "the
 *  directory is there and holds nothing". `absent` is a proven ENOENT and
 *  nothing else; anything this io cannot tell from a missing directory — an
 *  older agent that sends a bare `names: null`, a malformed answer, a refusal,
 *  a timeout, a disconnect — is `unreadable`. `readdir` derives from this. */
export type MeasuredDirectoryRead =
  | { ok: true; entries: readonly string[] }
  | { ok: false; reason: ReadFailure };

/** A bounded BYTE-range read: the bytes themselves, never text. `bytes` is
 *  exactly `min(maxBytes, size - offset)` long (empty at EOF, which is a
 *  positive answer), `size` the file's measured size. A split multibyte
 *  character stays split — decoding is the caller's job, after it has framed
 *  complete lines — and an answer that cannot prove those bytes (an older
 *  peer's decoded `data`, malformed or non-canonical base64, a length that
 *  disagrees with `size`, a size that has regressed below `offset`) is
 *  `unreadable`, never reconstructed.
 *
 *  `ident`, ADDITIVE and server-internal: an opaque token naming the regular
 *  file whose bytes these are, measured on the handle that read them
 *  (`agent/src/fileops.ts#readIdentOf`, on both adapters), for equality
 *  between reads through one adapter only; never sent to a browser. Only an
 *  answer that carries bytes may have one (never EOF). Absent is UNMEASURED
 *  (EOF, an older agent, a failed fstat, no usable birth time, a malformed
 *  token), never "the same file". */
export type MeasuredByteRangeRead =
  | { ok: true; bytes: Uint8Array; size: number; ident?: string }
  | { ok: false; reason: ReadFailure };

/**
 * Fs-facade seam every fleet-fs access goes through. `local` (this module)
 * hits node:fs against this box's disk; a `remote` implementation (T3) proxies
 * the same ops over the agent WS to a REMOTE fleet host — no other module may
 * import node:fs directly for fleet paths once threaded through this.
 */
export interface FleetIO {
  // D-5969 (ARCH-08b): every member states its failure contract on a `Failure contract:` line, where a caller reads it
  // (`fleetio-contract.test.ts` requires one). A `*Measured` member never rejects and tells its failures apart; its
  // collapsing sibling is a convenience whose `null` folds them, and a read whose failure decides anything uses the
  // measured one.

  /** Distinguishes "genuinely does not exist" from "exists but unreadable" —
   *  see `MeasuredRead`/`ReadFailure` above. `readFile` derives from this.
   *  `timeoutMs` overrides the remote client's ordinary request timeout; it can
   *  shorten or lengthen that adapter-level timer. `localIO` ignores the
   *  argument itself, so a consumer needing a strict aggregate bound must also
   *  race its own deadline around local and remote reads. `signal` is forwarded
   *  by local `readFileMeasured` and by remote request-table entries. The derived
   *  `readFile` member has no cancellation parameter. Local `readdir` ignores
   *  both optional arguments because the Node API used by this adapter accepts
   *  neither; Node also cannot interrupt every local
   *  filesystem syscall after dispatch.
   *  Failure contract: never rejects; `absent` only for a proven ENOENT, every other failure `unreadable`. */
  readFileMeasured(path: string, timeoutMs?: number, signal?: AbortSignal): Promise<MeasuredRead>;
  /** The collapsing convenience over `readFileMeasured`.
   *  Failure contract: never rejects; `null` on ANY failure — absent and unreadable both collapse here; use
   *  `readFileMeasured` to tell them apart. */
  readFile(path: string): Promise<string | null>;
  /** Distinguishes absence from unreadability for a range read; the EOF arm
   *  is a positive answer. `readFileFrom` derives from this.
   *  Failure contract: never rejects; `absent` only for a proven ENOENT, every other failure `unreadable`. */
  readFileFromMeasured(path: string, offset: number): Promise<MeasuredRangeRead>;
  /** The collapsing convenience over `readFileFromMeasured`.
   *  Failure contract: never rejects; `null` on ANY failure; use `readFileFromMeasured` to tell absent from
   *  unreadable. */
  readFileFrom(path: string, offset: number): Promise<{ data: string; size: number } | null>;
  /** The BYTE-exact sibling of `readFileFromMeasured`: at most `maxBytes` bytes
   *  from `offset`, as a `Uint8Array`, with the file's `size`. `maxBytes` is
   *  `1..READ_FROM_MAX_BYTES` and `offset` a non-negative safe integer; anything
   *  else is `unreadable` before the disk or the wire is touched. An offset past
   *  `size` is a size regression and `unreadable` — the same answer on both
   *  adapters. The remote adapter reads only the agent's `dataB64`; an older
   *  agent that ignores `maxBytes` answers decoded `data` alone and is
   *  `unreadable`, because bytes are never rebuilt from text. `timeoutMs` and
   *  `signal` are forwarded by the remote adapter; `localIO` ignores both, as
   *  `readdir` does. `readFileFromMeasured` is unchanged and keeps its decoded
   *  string.
   *  Failure contract: never rejects; `absent` only for a proven ENOENT, every other failure `unreadable`. */
  readFileFromBytesMeasured(
    path: string,
    offset: number,
    maxBytes: number,
    timeoutMs?: number,
    signal?: AbortSignal,
  ): Promise<MeasuredByteRangeRead>;
  /** Distinguishes absence, unreadability and over-cap. Binary-safe; `localIO`
   *  has no cap. Its collapsing sibling `readFileB64` had no callers and is gone
   *  (D-5969): its `null` folded all three.
   *  Failure contract: never rejects; `absent` only for a proven absence, `too-large` for a file the agent will not
   *  send (agent/src/fileops.ts's MAX_READ_B64_BYTES), every other failure `unreadable`. */
  readFileB64Measured(path: string): Promise<MeasuredB64Read>;
  /** Distinguishes an empty listing, a missing directory and an unlistable
   *  one — see `MeasuredDirectoryRead`. `readdir` derives from this. The
   *  optional arguments are forwarded by the remote adapter and ignored by
   *  `localIO`, exactly as for `readdir`.
   *  Failure contract: never rejects; `absent` only for a proven ENOENT. An older agent's bare `names: null`, a
   *  malformed answer, a refusal, a timeout and a disconnect are all `unreadable`, never `absent`. */
  readdirMeasured(path: string, timeoutMs?: number, signal?: AbortSignal): Promise<MeasuredDirectoryRead>;
  /** The collapsing convenience over `readdirMeasured`. Its call sites may only shrink (the ratchet in
   *  `fleetio-contract.test.ts`, D-5969): a listing whose failure decides anything reads `readdirMeasured`.
   *  Failure contract: never rejects; `null` on ANY failure — absent and unreadable both collapse here; use
   *  `readdirMeasured` to tell them apart. */
  readdir(path: string, timeoutMs?: number, signal?: AbortSignal): Promise<string[] | null>;
  /** `readdirMeasured` plus each entry's modification time (ms), when this io can report them (console speed S1).
   *  OPTIONAL: an io without it answers names only, and a caller falls back to `readdir`. `localIO` deliberately
   *  does NOT implement it: a test fake that spreads `...localIO` and overrides `readdir` would otherwise have the
   *  cached registry read list the real filesystem through the inherited member. Local mode keeps names-only keys. A missing `times` is
   *  "names only", never an error, and an entry missing from `times` has an unknown time (never 0).
   *  Failure contract: never rejects; `absent` only for a proven ENOENT, every other failure `unreadable`; an agent
   *  without the `readdir-mtimes` word, or one whose `times` answer is malformed, still answers the listing, without `times`. */
  readdirWithTimesMeasured?(path: string, timeoutMs?: number, signal?: AbortSignal): Promise<MeasuredDirectoryRead & { times?: ReadonlyMap<string, number> }>;
  /** Distinguishes "genuinely does not exist" from "could not be measured".
   *  `stat` derives from this; see `MeasuredStat` above for why the wire's
   *  own absence marker could not be trusted before this existed.
   *  Failure contract: never rejects; `absent` only for a proven absence, every other failure `unreadable`. */
  statMeasured(path: string): Promise<MeasuredStat>;
  /** The collapsing convenience over `statMeasured`.
   *  Failure contract: never rejects; `null` on ANY failure — absent and unreadable both collapse here; use
   *  `statMeasured` to tell them apart. */
  stat(path: string): Promise<{ mtimeMs: number; size: number } | null>;
  /** The path's own type, NOT its target's — the question every other read
   *  on this interface answers about the resolved file. Declared here because
   *  a CONSUMER needs it (`limits.ts`'s `authDead` gate, which must agree with
   *  two bash bodies that refuse a symlinked marker), and it has no
   *  collapsing convenience sibling on purpose: the whole value of this member
   *  is the distinction a `| null` would destroy.
   *  Failure contract: never rejects; `absent` only for a proven absence; locally every other failure is
   *  `unreadable`, and remotely an agent too old to answer, or any fault on the wire, is `unmeasured`. */
  lstatMeasured(path: string): Promise<MeasuredPathKind>;
  /** Physical path for `path`, or null when it cannot be resolved (missing
   *  path, permission, or an implementation with no resolver — the remote io
   *  answers null unconditionally, so callers degrade to the unresolved
   *  path). Exists for transcript resolution: Claude Code munges its PHYSICAL
   *  cwd, the registry keeps the path ccd wrote, and on a symlinked projects
   *  root the two disagree.
   *  Failure contract: never rejects; `null` on ANY failure, and always `null` remotely — never evidence of absence. */
  realpath(path: string): Promise<string | null>;
  /** Writes `dataB64`'s bytes to `path`, creating the parent (`mkdir -p`).
   *  Failure contract: REJECTS on any failure (the local errno, or the agent's refusal or a dropped connection); it
   *  resolves only once the write is done. */
  writeFileB64(path: string, dataB64: string): Promise<void>;
  /** Follows `path` from `offset`, calling `onData` with each new chunk and `onReset` when the file shrinks under it;
   *  answers its idempotent `close()`.
   *  Failure contract: a read fault after it opens is retried on the next watch or poll (remotely, on the next
   *  connection), never surfaced through the callbacks; opening the subscription may reject, so a caller guards the
   *  call. */
  tailFile(
    path: string,
    offset: number,
    onData: (chunk: Buffer) => void,
    onReset: (size: number) => void,
  ): Promise<() => void>;
  /** The filesystems the fleet's work roots (`DISK_WORK_ROOTS`) live on, with their sizes, free space and inodes, and
   *  the expected mounts. Takes no path: the adapter resolves the roots itself, against ITS box's home.
   *  Failure contract: never rejects; locally a fault is `unreadable`, and remotely an agent too old to answer the
   *  op, a malformed reply, or any fault on the wire is `unmeasured`; never a measurement of zero. */
  statfsMeasured(): Promise<MeasuredDisk>;
  /** The host's memory and io PSI (#1170). Takes nothing: the adapter reads ITS box's /proc/pressure.
   *  Failure contract: never rejects. `unsupported` is a box that cannot answer at all (an agent too old to list the
   *  op, a kernel with no PSI): never a stall. `unanswered` is an ask the link or the agent failed (a timeout, a
   *  disconnect, an error reply, a malformed one): the evidence of a stall. Neither is ever a reading of zero. */
  pressureMeasured(): Promise<MeasuredPressure>;
  /** The backup state files (D-7858), as the `backup` op reads them. Takes nothing: the adapter reads the directory ITS
   *  box's reader is configured with (D-7859). Failure contract: never rejects. A read fault is not a failure here: it
   *  is a `BackupRead` of `unreadable`, which the decider judges. `unsupported` is an agent too old to list the op
   *  (never sent it); `unanswered` an ask the link or the agent failed, or a reply in no shape `readBackupRead` knows.
   *  Neither is ever a read. */
  backupMeasured(): Promise<MeasuredBackup>;
  /** The fleet host's `testbox` op (test box plan TB9, D-7411): its measured tools and the box's status answer, or the
   *  op's typed failure. Takes nothing: the adapter reads ITS box's test box settings.
   *  Failure contract: never rejects. `no-op` is an agent too old to list the op (never sent it); `unanswered` is an
   *  ask the link or the agent failed, or a reply in no shape the one reader knows. Neither is ever `ok`. */
  testboxMeasured(): Promise<MeasuredTestbox>;
  /** The `testbox-tools-sync` op, the `testbox` op's one write: the box is sent the fleet host's own release and
   *  versions. Takes nothing. Failure contract: as `testboxMeasured`. */
  testboxToolsSync(): Promise<TestboxSyncAsked>;
  /** The `testbox-capture` op (build capture runner spec 2026-11-22 §2.5): one capture job for `build`, a Claude Code
   *  version the caller has already read, sent to the test box, answered with the op's outcome. The adapter does not read
   *  the outcome: `server/src/testboxCapture.ts` maps it onto the capture lane's port.
   *  Failure contract: never rejects. Three answers say no job went out: `no-op` is an agent too old to list the op (never
   *  sent it), `not-started` a frame that never left (the link was down), and `busy` the agent's one capture gate held by
   *  another capture. `unanswered` is an ask that failed after the send, the deadline, or a reply in no shape
   *  `readTestboxCaptureReply` knows (a job may have gone out). None is ever `ok`. `recipe: 'delivery'` with its `part`
   *  (Desktop polish wave 178) asks for one part of the paste delivery recipe and reads the reply as one; absent, the job is
   *  a build-trust capture; `recipe: 'frames'` (wave 187) asks one part of the box frames recipe the same way. One member whose arguments are either ask, so a delivery ask with no part cannot be written
   *  (call 1253); an untyped caller's is never sent, and answers `not-started`: no job went out. */
  testboxCapture(...ask: [build: string] | [build: string, recipe: 'delivery' | 'frames', part: number]): Promise<CaptureAsked>;
  /** The `testbox-admin` op (test box connect spec §2.1, plan TC12, D-8166): runs `ccrc testbox-admin <sub>` on ITS box with
   *  the builder's argv and the agent's own `--from agent`. Failure contract: never rejects. The builder's refusal is
   *  `refused` (nothing sent), an agent that does not list the op is `unsupported` (never sent it), a frame that never left
   *  is `not-started`, and a fault after the send, a deadline or a reply off `readTestboxAdminOpAnswer`'s grammar is `lost`
   *  (the outcome is UNKNOWN: the caller says so and never retries). A local fleet's adapter answers `unsupported`: the
   *  server's local arm (`testboxAdmin.ts`) spawns the verb itself there and never asks this member. */
  testboxAdmin(sub: TestboxAdminSub, fields: TestboxAdminFields): Promise<TestboxAdminAsked>;
  /** The `models` op (auto-advance spec 2026-10-13 §2.7; plan W4 as re-planned, D-8687, D-8693):
   *  runs `ccrc models <lane> show`, or `hold|release|revert <class>`, on ITS box, and answers how it ended.
   *  Failure contract: never rejects. The builder's refusal is `refused` (nothing ran or was sent); an agent that does not
   *  list the op, an older agent answering `bad-request`, and the bare `localIO` (no configured home) are `unsupported`;
   *  a frame that never left, or a launcher that could not start, is `not-started`; a held agent gate is `busy`; a fault
   *  after the send, the deadline, or a reply off `readModelsOpAnswer`'s grammar is `lost` (UNKNOWN). */
  models(lane: string, action: ModelsAction, cls?: ModelClass): Promise<ModelsAsked>;
  /** The `overlord-history` op (Overlord W1, PR B1; plan w1-board-history.md Task 5): one read of `ccrc history`'s read
   *  verbs over every project, answered by the agent's worker thread. Failure contract: never rejects; `OverlordHistoryAsked`
   *  (`coord/overlordHistory.ts`, the door's port) is the whole of it: `unsupported` (an agent that does not list the op, an
   *  older agent's `bad-request`, and every local fleet, which has no agent link), `not-started`, `timeout` (this server's
   *  own wait), `lost` (anything after the send, an abort, the agent's own `timeout`, or a reply off
   *  `readOverlordHistoryAnswer`'s grammar), or the agent's answer. */
  overlordHistory(req: OverlordHistoryRequest, signal?: AbortSignal): Promise<OverlordHistoryAsked>;
}

/** The `testbox` op as a seam answers it, or why there is none (D-7411). */
export type MeasuredTestbox =
  | { ok: true; reply: TestboxOpReply }
  | { ok: false; reason: 'no-op' | 'unanswered' };

/** The `testbox-tools-sync` op as a seam answers it, or why there is none (D-7411). */
export type TestboxSyncAsked =
  | { ok: true; reply: TestboxToolsSyncReply }
  | { ok: false; reason: 'no-op' | 'unanswered' };

/** The `testbox-capture` op as a seam answers it, or why there is none (build capture runner spec §2.5). */
export type CaptureAsked =
  | { readonly ok: true; readonly reply: TestboxCaptureReply }
  | { readonly ok: false; readonly reason: 'no-op' | 'not-started' | 'busy' | 'unanswered' };

/** The `backup` read as a seam answers it (D-7858), or why there is none. */
export type MeasuredBackup =
  | { ok: true; read: BackupRead }
  | { ok: false; reason: 'unsupported' | 'unanswered' };

/** The `pressure` reading as a seam answers it (#1170), or why there is none. `machine` is the host's size
 *  (D-8920) as its one reader answered it: measured, or unmeasured WITH ITS REASON, which an adapter
 *  keeps (no ready frame yet, an agent with no size to give, a read that failed). It rides BOTH members, because a size
 *  does not depend on the PSI: a box with no PSI (a local server on a Mac, an old kernel) still has memory and cores.
 *  ABSENT is one condition only, an answerer that knows no size (a double written before the field): `agent-older` to
 *  the lane, its one reader (`pressure.ts#machineAfter`).
 *
 *  D-9334: `testQueue` is the test slots' queue exactly as the answerer sent it: CARRIED, never read here (an adapter
 *  keeps every distinction it receives, and the one reader is L0's `readTestQueue`, called by `pressure.ts#testQueueAfter`).
 *  The KEY is present when the answer carried the field (its value may be `null`, a failed read) and absent when it did
 *  not: an older agent, or a failed ask. It rides both members, because the agent's size-only reply carries it too. */
export type MeasuredPressure =
  | { ok: true; psi: HostPsi; headroomBytes?: number | null; machine?: HostMachineReading; testQueue?: unknown }
  | { ok: false; reason: 'unsupported' | 'unanswered'; machine?: HostMachineReading; testQueue?: unknown };

/** Read byte range [start, end) of `file` (createReadStream `end` is inclusive). */
function readRange(file: string, start: number, end: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    createReadStream(file, { start, end: end - 1 })
      .on('data', (c) => chunks.push(c as Buffer))
      .on('end', () => resolve(Buffer.concat(chunks)))
      .on('error', reject);
  });
}

const TAIL_POLL_MS = 1500;

/** The ONE place an errno becomes a `ReadFailure` (D-1397 closed the other two
 *  copies this file used to carry). Only a proven ENOENT may
 *  answer `absent`; every other errno — and a non-errno throw, which carries
 *  no `code` at all — is `unreadable`. */
const failureFor = (err: unknown): ReadFailure =>
  (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'unreadable';

/** The local arm's `pressure` answer on `home` (#1170, D-8920, D-9334): this box's PSI, size and headroom through the
 *  agent's own readers, and the test slots' queue under `home`. A box with no PSI is `unsupported`, carrying the size and
 *  the queue too. Never throws (`measureSessions` and `measureTestQueue` answer `null` for what they cannot read). */
function localPressure(home: string): MeasuredPressure {
  const sessions = measureSessions();
  const machine = readHostMachine({ machine: sessions.machine });
  const testQueue = measureTestQueue(home);
  try { return { ok: true, psi: measurePressure(), headroomBytes: sessions.headroomBytes, machine, testQueue }; } catch { return { ok: false, reason: 'unsupported', machine, testQueue }; }
}

/** node:fs implementation preserving today's exact behavior. */
export const localIO: FleetIO = {
  // The agent's `read` op's rule, on this arm too (D-6058; accounts plan Task A12): open with `O_NONBLOCK`, so a FIFO
  // never waits for a writer, and answer anything that is not a regular file `unreadable`, closed unread; a name
  // directly in `~/.cc-sessions/.accounts` (a lane-state file) is opened with `O_NOFOLLOW`, so a symlink planted at
  // a lane's name is `unreadable`, never its target's bytes (D-5755 (13d)), and so is a hardlink there or a `.accounts`
  // that is a symlink (`laneStateOpenHolds`, D-6058 (5)). Both arms answer one path alike.
  async readFileMeasured(p, _timeoutMs, signal) {
    const laneState = path.basename(path.dirname(p)) === LANE_STATE_DIR_NAME
      && path.basename(path.dirname(path.dirname(p))) === '.cc-sessions';
    let fh: Awaited<ReturnType<typeof open>>;
    try {
      fh = await open(p, fsConstants.O_RDONLY | fsConstants.O_NONBLOCK | (laneState ? fsConstants.O_NOFOLLOW : 0));
    } catch (err) {
      return { ok: false, reason: failureFor(err) };
    }
    try {
      const st = await fh.stat();
      if (!st.isFile()) return { ok: false, reason: 'unreadable' };
      // A lane-state file is the one file at its name, with no second name, in a real directory (D-6058 (5)).
      if (laneState && !laneStateOpenHolds(st, await lstat(p), await lstat(path.dirname(p)))) {
        return { ok: false, reason: 'unreadable' };
      }
      return { ok: true, content: await fh.readFile({ encoding: 'utf8', signal }) };
    } catch (err) {
      return { ok: false, reason: failureFor(err) };
    } finally {
      await fh.close().catch(() => {});
    }
  },

  async readFile(p) {
    const r = await this.readFileMeasured(p);
    return r.ok ? r.content : null;
  },

  async readFileFromMeasured(p, offset) {
    // Stream only [offset, size) — never load the whole file. Transcripts reach
    // tens of MB; the old read-whole-then-slice bloated the agent's RSS and
    // blocked its event loop (base64 + JSON.stringify of the full buffer).
    let size: number;
    try { size = (await stat(p)).size; } catch (err) { return { ok: false, reason: failureFor(err) }; }
    const from = Math.max(0, Math.min(offset, size));
    if (from >= size) return { ok: true, data: '', size };
    try { return { ok: true, data: (await readRange(p, from, size)).toString('utf8'), size }; }
    catch (err) { return { ok: false, reason: failureFor(err) }; }
  },

  async readFileFrom(p, offset) {
    const r = await this.readFileFromMeasured(p, offset);
    return r.ok ? { data: r.data, size: r.size } : null;
  },

  async readFileFromBytesMeasured(p, offset, maxBytes) {
    if (!isReadFromRange(offset, maxBytes)) return { ok: false, reason: 'unreadable' };
    let size: number;
    try { size = (await stat(p)).size; } catch (err) { return { ok: false, reason: failureFor(err) }; }
    // A cursor beyond the file is a file that SHRANK under it — the remote
    // reader answers the same, from the same arithmetic, so the two adapters
    // cannot disagree about a regression.
    if (offset > size) return { ok: false, reason: 'unreadable' };
    const owed = Math.min(maxBytes, size - offset);
    if (owed === 0) return { ok: true, bytes: new Uint8Array(0), size };   // EOF: a measurement, not a miss
    // Bytes are owed: ONE handle for the size, the identity and the bytes, as the agent reads. The path stat above only
    // decided that a read is owed; nothing it measured stamps these bytes. O_NONBLOCK, so a FIFO the stat raced cannot
    // hang the open, and a regular file on the handle is required before a byte is read (the path stat's directory or
    // device would have failed at its read, or been read, before).
    let fh: FileHandle;
    try { fh = await open(p, fsConstants.O_RDONLY | fsConstants.O_NONBLOCK); } catch (err) { return { ok: false, reason: failureFor(err) }; }
    try {
      const st = await fh.stat({ bigint: true });
      if (!st.isFile()) return { ok: false, reason: 'unreadable' };
      const now = Number(st.size);
      // Shrank since the path stat, so the bytes it promised are not all there: `unreadable`, never the short bytes (R99).
      // A file that grew answers the handle's size and its bytes, `min(maxBytes, size − offset)` exactly.
      if (now < offset + owed) return { ok: false, reason: 'unreadable' };
      const due = Math.min(maxBytes, now - offset);
      const ident = readIdentOf(st);
      const buf = Buffer.alloc(due);
      let got = 0;
      while (got < due) {
        const { bytesRead } = await fh.read(buf, got, due - got, offset + got);
        if (bytesRead === 0) break;
        got += bytesRead;
      }
      // Fewer bytes than the handle's size promised means the file shrank between the
      // fstat and the read: not a measurement of this range.
      if (got !== due) return { ok: false, reason: 'unreadable' };
      // a copy: a plain Uint8Array, not a pooled Buffer view
      return { ok: true, bytes: new Uint8Array(buf), size: now, ...(ident !== undefined ? { ident } : {}) };
    } catch (err) {
      return { ok: false, reason: failureFor(err) };
    } finally {
      await fh.close().catch(() => {});
    }
  },

  async readFileB64Measured(p) {
    try { return { ok: true, dataB64: (await readFile(p)).toString('base64') }; }
    catch (err) { return { ok: false, reason: failureFor(err) }; }
  },

  async readdirMeasured(p) {
    try { return { ok: true, entries: await readdir(p) }; }
    catch (err) { return { ok: false, reason: failureFor(err) }; }
  },

  async readdir(p, timeoutMs, signal) {
    const r = await this.readdirMeasured(p, timeoutMs, signal);
    return r.ok ? [...r.entries] : null;
  },

  async statMeasured(p) {
    try {
      const s = await stat(p);
      return { ok: true, mtimeMs: s.mtimeMs, size: s.size };
    } catch (err) {
      return { ok: false, reason: failureFor(err) };
    }
  },

  async stat(p) {
    const r = await this.statMeasured(p);
    return r.ok ? { mtimeMs: r.mtimeMs, size: r.size } : null;
  },

  async lstatMeasured(p) {
    try {
      const s = await lstat(p);
      return { ok: true, kind: s.isSymbolicLink() ? 'symlink' : s.isFile() ? 'regular' : 'other' };
    } catch (err) {
      return { ok: false, reason: failureFor(err) };
    }
  },

  async realpath(p) {
    try { return await realpath(p); } catch { return null; }
  },

  async writeFileB64(p, dataB64) {
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, Buffer.from(dataB64, 'base64'));
  },

  /**
   * Mirrors the transcript tailer's original mechanics: fs.watch on the file's
   * directory (rename-safe) plus a poll fallback; a single in-flight read loop
   * (re-triggered watch/poll events during a read just re-run it once more).
   * Reset (file shrank under us — truncation/rotation) stops the internal
   * watch/poll before calling `onReset`; the returned close() is idempotent.
   */
  async tailFile(filePath, fromOffset, onData, onReset) {
    let offset = fromOffset;
    let watcher: FSWatcher | null = null;
    let poll: NodeJS.Timeout | null = null;
    let inFlight = false;
    let pending = false;
    let stopped = false;

    const stopWatching = (): void => {
      watcher?.close();
      watcher = null;
      if (poll) clearInterval(poll);
      poll = null;
    };

    const readOnce = async (): Promise<void> => {
      let size: number;
      try {
        size = (await stat(filePath)).size;
      } catch {
        return; // file missing (not created yet) — keep waiting
      }
      if (size < offset) {
        stopped = true;
        stopWatching();
        onReset(size);
        return;
      }
      if (size === offset) return;
      let chunk: Buffer;
      try {
        chunk = await readRange(filePath, offset, size);
      } catch {
        return; // transient read failure — retry on next trigger
      }
      offset = size;
      if (!stopped) onData(chunk);
    };

    const loop = async (): Promise<void> => {
      inFlight = true;
      try {
        do {
          pending = false;
          await readOnce();
        } while (pending && !stopped);
      } finally {
        inFlight = false;
      }
    };

    const trigger = (): void => {
      if (stopped) return;
      if (inFlight) { pending = true; return; }
      void loop();
    };

    try {
      watcher = watch(path.dirname(filePath), (_event, filename) => {
        if (!filename || filename.toString() === path.basename(filePath)) trigger();
      });
    } catch {
      // directory may not exist yet — the poll fallback keeps checking
    }
    poll = setInterval(trigger, TAIL_POLL_MS);
    trigger();

    return () => {
      stopped = true;
      stopWatching();
    };
  },

  // The process home by default; a server with a configured home wires `localIOFor(cfg.home)` instead.
  statfsMeasured: () => measureLocalDisk(os.homedir()),

  // The agent's own reader on this box's /proc (#1170): a box with no PSI (not Linux, or an old kernel) is
  // `unsupported`, never a stall, so a local fleet never reads its own missing /proc as host pressure.
  // D-8920: in local mode this box IS the fleet host, so its own size is the machine's. Measured outside
  // the PSI's `try` (it never throws), so the `unsupported` member carries it too; a size that could not be measured
  // is `read-failed`, through the wire's own reader.
  // D-9334: the test slots' queue is measured on this process's home (`localIOFor` measures the configured one), with the
  // agent's own `measureTestQueue`, and rides both members like the size.
  pressureMeasured: async () => localPressure(os.homedir()),

  // The agent's own `backup` body on this box (D-7858): this process's `CCRC_BACKUP_STATE_DIR` (D-7859). It never throws.
  backupMeasured: async () => {
    try { return { ok: true, read: measureBackup() }; } catch { return { ok: false, reason: 'unanswered' }; }
  },

  // The agent's own op bodies on this box (D-7411), as `statfsMeasured` calls `measureDisk`; neither ever rejects.
  testboxMeasured: () => localTestbox(os.homedir()),
  testboxToolsSync: () => localTestboxSync(os.homedir()),
  testboxCapture: (build: string, recipe?: 'delivery' | 'frames', part?: number) => localTestboxCapture(build, os.homedir(), recipe, part),
  // The server's local arm spawns the verb itself (`testboxAdmin.ts#localTestboxAdminOps`); this seam is the agent arm's.
  testboxAdmin: async () => ({ kind: 'unsupported' }),
  // The bare localIO has no configured home: `localIOFor(home)` runs the local arm, so nothing here ever spawns against
  // the process home.
  models: async () => ({ kind: 'unsupported' }),
  // A local fleet has no agent link, so no Overlord history in W1 (question 10): a stated re-check the door never reaches,
  // because `historyAgentFor` reads local mode's fleet state, which carries no agent ops, and answers `no-agent` first.
  overlordHistory: async () => ({ kind: 'unsupported' }),
};

/** The `testbox` op's body on `home` (D-7411): the one implementation, so the two adapters cannot disagree. */
export async function localTestbox(home: string): Promise<MeasuredTestbox> {
  try { return { ok: true, reply: await measureTestbox(home) }; } catch { return { ok: false, reason: 'unanswered' }; }
}
/** The `testbox-tools-sync` op's body on `home` (D-7411). */
export async function localTestboxSync(home: string): Promise<TestboxSyncAsked> {
  try { return { ok: true, reply: await syncTestboxTools(home) }; } catch { return { ok: false, reason: 'unanswered' }; }
}

/** The `testbox-capture` op's body on `home` (build capture runner spec §2.5): the agent's own `captureTestbox` with the
 *  real seams, as `localTestbox` runs the `testbox` op's; it reads the host's settings through `home`'s launcher. No gate
 *  here: the capture lane sends one job at a time. */
export async function localTestboxCapture(build: string, home: string, recipe?: 'delivery' | 'frames', part?: number): Promise<CaptureAsked> {
  if (recipe !== undefined && part === undefined) return { ok: false, reason: 'not-started' };
  try { return { ok: true, reply: await captureTestbox(build, realTestboxSeams(), home, recipe ?? 'build-trust', part) }; } catch { return { ok: false, reason: 'unanswered' }; }
}

/** The `models` op's local arm on `home` (D-8687, D-8693): the agent's own body (`runModelsOp`, the builder again, the
 *  absolute `<home>/.local/bin/ccrc`, the bounded port with `{HOME, PATH, LANG}` and no stdin), as `localTestbox` runs
 *  the `testbox` op's. `modelsEnv` copies PATH and LANG only, so the server's own environment (its tokens) never reaches
 *  the child. No gate here: the lane-files lock guards every writer, and `readLaneModels` coalesces a lane's concurrent
 *  reads. Never rejects: a throw answers `not-started`. */
export async function localModels(home: string, lane: string, action: ModelsAction, cls?: ModelClass): Promise<ModelsAsked> {
  try { return await runModelsOp(makeModelsSpawn(modelsEnv(home)), home, lane, action, cls); } catch { return { kind: 'not-started' }; }
}

/** The agent's own measurer on `home`: the one implementation of the `disk` op's arithmetic, so the two adapters
 *  cannot disagree about a root (D-6615). It never throws for a disk fault (a fault is a `missing` row). */
export async function measureLocalDisk(home: string): Promise<MeasuredDisk> {
  try { return { ok: true, measured: await measureDisk(home) }; }
  catch { return { ok: false, reason: 'unreadable' }; }
}

/** `localIO` measuring the server's CONFIGURED home (`cfg.home`: `CCRC_HOME` or the process home), as every other
 *  local-mode path does, never the process home behind its back. */
export function localIOFor(home: string): FleetIO {
  return {
    ...localIO, statfsMeasured: () => measureLocalDisk(home), pressureMeasured: async () => localPressure(home),
    testboxMeasured: () => localTestbox(home), testboxToolsSync: () => localTestboxSync(home),
    testboxCapture: (build: string, recipe?: 'delivery' | 'frames', part?: number) => localTestboxCapture(build, home, recipe, part),
    models: (lane, action, cls) => localModels(home, lane, action, cls),
  };
}
