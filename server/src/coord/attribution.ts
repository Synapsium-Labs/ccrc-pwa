import type { CcrcConfig } from '../config.js';
import type { FleetIO } from '../io.js';
import { measuredIdentity, readSessionRecord } from '../registry.js';
import type { AttributionRead } from './openRun.js';
import type { IncarnationRead, RegistryUuidRead } from './incarnationRebindPolicy.js';
import { childReclaimGenerationRead } from './childReclaim.js';
import { isRegistryId } from '../../../shared/api.js';

/**
 * The box-token lanes' sender check: is `{whoId, whoUuid}` a session the registry knows, with its current uuid?
 * Moved whole out of `registerCoordRoutes` (#1444, spec §6.2), where it was a closure over `deps.io` and
 * `deps.cfg`; those two are its first parameters now, and nothing else changed. Its callers: the routes'
 * `requireAttribution` and `POST /api/runs`' `attribute` gate in `coord/routes.ts`.
 *
 * The claim lanes' attribution gate — the mail ingress's checks 5/5.5/6, with
 * a transient-vs-terminal split (D-37) that no longer matches the ingress's on
 * one edge: since console speed S2 this gate reads the sender's one row, so a
 * row retired between two listings mid-read answers `unknown-sender`, while
 * `POST /api/mail` and its ack still read the whole registry and answer
 * `registry-unmeasurable` there (spec D10; carrying it into the ingress is a
 * follow-up). Factored because both claim writes are new in this build and
 * share it. NOT `refuse()`: a claim
 * refusal is answered synchronously to a live caller and replayed by
 * nothing, so there is no delivery lane needing a recorded rejection to
 * explain itself — the claims table itself is the record of every
 * acquisition that happened.
 *
 * `uuidField` (Task 9 fix round 1) names the body field THIS CALLER's
 * request actually carries — `'byUuid'` for the claim lanes, `'fromUuid'`
 * for `POST /api/questions/ask-<n>/rule` — so the `stale-uuid` detail can tell a
 * caller which of ITS OWN fields to re-read. Before this, the prose was a
 * literal `'byUuid does not match...'` no matter who called it: an ask
 * caller, whose body has no `byUuid` field at all, was told to fix a field
 * it never sent. The wording is ALSO caller-agnostic now ("sender", not
 * "claimant") — this gate has two callers with two different verbs for
 * what they are doing, and "claimant" is only true of one of them.
 */
export async function attributionVerdict(
  io: FleetIO, cfg: CcrcConfig,
  whoId: string, whoUuid: string, uuidField: 'byUuid' | 'fromUuid' | 'claimedByUuid' | 'sessionUuid',
): Promise<AttributionRead> {
  // Console speed S2: the sender's ONE row (a listing plus that row's field reads), not the whole registry's.
  // `readSessionRecord` keeps the three-way split `readRegistryMeasured` drew, narrowed to one id; a `found` row may
  // still carry an unmeasured identity, which `measuredIdentity` below reads as unmeasurable, never as a stale uuid.
  const read = await readSessionRecord(io, cfg, whoId);
  switch (read.kind) {
    case 'unlistable':
      return { ok: false, error: 'registry-unmeasurable',
        detail: 'the registry directory could not be listed — transient, not a fact about the sender' };
    case 'unmeasurable':
      return { ok: false, error: 'registry-unmeasurable',
        detail: `registry row for ${whoId} is listed but unreadable — transient, not a fact about the sender` };
    case 'absent':
      return { ok: false, error: 'unknown-sender', detail: `no registry row for ${whoId}` };
    case 'bad-id': {
      // An id the registry refuses is never read as a row. One listing keeps the two answers this check always gave
      // for it: a file named `<id>.uuid` that IS listed is a row the registry will not hand out (unmeasurable), and
      // an unlisted one is no sender at all.
      // The measured listing (the plain `io.readdir` call sites may only shrink, D-5969). Both of its failures, an
      // absent registry directory and an unreadable one, answer what the plain read's `null` always did here:
      // `registry-unmeasurable`, since neither proves anything about the sender. They are two words in the read and
      // stay two, folded only because this check's answer for them is the same.
      const listing = await io.readdirMeasured(cfg.registryDir);
      if (!listing.ok) {
        return { ok: false, error: 'registry-unmeasurable',
          detail: 'the registry directory could not be listed — transient, not a fact about the sender' };
      }
      const names = listing.entries;
      if (names.includes(`${whoId}.uuid`)) {
        return { ok: false, error: 'registry-unmeasurable',
          detail: `registry row for ${whoId} is listed but unreadable — transient, not a fact about the sender` };
      }
      return { ok: false, error: 'unknown-sender', detail: `no registry row for ${whoId}` };
    }
    case 'found':
      break;
  }
  const row = read.record;
  const identity = measuredIdentity(row);
  if (identity === null) {
    return { ok: false, error: 'registry-unmeasurable',
      detail: `registry row for ${whoId} is listed but its identity could not be measured — transient` };
  }
  if (identity.uuid !== whoUuid) {
    return { ok: false, error: 'stale-uuid',
      detail: `${uuidField} does not match the registry — stale sender; re-read your own .uuid` };
  }
  return { ok: true };
}

/**
 * The registry's reading of one session's conversation uuid, NOW (D-9495): the rebind's one
 * registry read, the same row read as `attributionVerdict`'s (`readSessionRecord`, then `measuredIdentity`), kept as three
 * words. A row that is listed but cannot be measured, an unlistable registry and an id the registry refuses are
 * `unmeasured`; no row is `absent`; an empty uuid is `unmeasured`, never a uuid to bind.
 */
export async function registryUuidOf(io: FleetIO, cfg: CcrcConfig, id: string): Promise<RegistryUuidRead> {
  const read = await readSessionRecord(io, cfg, id);
  switch (read.kind) {
    case 'absent': return { kind: 'absent' };
    case 'unlistable': return { kind: 'unmeasured', detail: 'the registry directory could not be listed' };
    case 'unmeasurable': return { kind: 'unmeasured', detail: `registry row for ${id} is listed but unreadable` };
    case 'bad-id': return { kind: 'unmeasured', detail: `${id} is not a registry id` };
    case 'found': break;
  }
  const identity = measuredIdentity(read.record);
  if (identity === null || identity.uuid === '') return { kind: 'unmeasured', detail: `registry row for ${id}: its uuid could not be measured` };
  return { kind: 'measured', uuid: identity.uuid };
}

/**
 * The registry row's incarnation, NOW (D-9495, review A3): `$REG/<id>.generation`, through its one reader
 * (`childReclaim.ts#childReclaimGenerationRead`), as three words. The tick of a degraded renewal's item compares it with the
 * incarnation of the generation the item is about, so an item ticked after the id was reused binds nothing. An id the
 * registry refuses is `unmeasured`, answered before any read.
 */
export async function registryIncarnationOf(io: FleetIO, cfg: CcrcConfig, id: string): Promise<IncarnationRead> {
  if (!isRegistryId(id)) return { kind: 'unmeasured', detail: `${id} is not a registry id` };
  const read = await childReclaimGenerationRead(io, cfg.registryDir, id);
  if (read.kind === 'value') return { kind: 'measured', incarnation: read.v };
  return read.kind === 'absent' ? { kind: 'absent' } : { kind: 'unmeasured', detail: `${id}'s registry incarnation could not be read` };
}

/**
 * The registry row's conversation uuid and its incarnation as ONE reading (D-9495, review F3). They live in two files (`$REG/<id>`
 * and `$REG/<id>.generation`), so the uuid is read between two reads of the incarnation: when those two differ, the row was
 * recreated during the reading, and the incarnation answers `unmeasured`, so one row's incarnation is never paired with
 * another's uuid. (A row recreated twice to the same incarnation between the reads is not seen; an incarnation is a fresh uuid.)
 */
export async function registryRowOf(io: FleetIO, cfg: CcrcConfig, id: string):
  Promise<{ readonly registry: RegistryUuidRead; readonly registryIncarnation: IncarnationRead }> {
  const before = await registryIncarnationOf(io, cfg, id);
  const registry = await registryUuidOf(io, cfg, id);
  const after = await registryIncarnationOf(io, cfg, id);
  const same = before.kind === after.kind
    && (before.kind !== 'measured' || (after.kind === 'measured' && before.incarnation === after.incarnation));
  return { registry, registryIncarnation: same ? before
    : { kind: 'unmeasured', detail: `${id}'s registry row changed while it was read (its incarnation moved), so its uuid is not that row's` } };
}
