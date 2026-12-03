// L3 adapter, context C12 (Kit): the console sign-in's store (Kit W5, Task 3; plan open choices 2 and 12). What a sign-in to a
// remote OAuth MCP service yields is kept in two places, and this file is the one writer of both:
// - THE SECRET STRINGS in the server's own slots (`coord/ledgersSecrets.ts`, `operator-secrets/.server/`), one string per slot
//   so the masker fingerprints each alone: `kit-<service>-access`, `kit-<service>-refresh` and, only when a service issues one,
//   `kit-<service>-client-secret`. Every slot is written `tail: 'none'` and `bound` to the service's MCP origin, and every read
//   of a value checks the slot's record names that origin before and after the value is read (as the decision model's key
//   reader does), so a token is never paired with another origin: a slot bound elsewhere answers `service-unmeasured`.
// - THE FACTS THAT ARE NOT SECRET in `coord.db`'s `kit_service_sign_ins` (migration 153), one row per service: the registered
//   client's id, the redirect it was registered for, the issuer, the state (`registered` before the first token, `signed-in`,
//   `expired`), the times and the tool catalog. Synchronous `node:sqlite`, one `tx()` per write, as `kitStore.ts` is.
// Rules it keeps:
// - SECRETS BEFORE THE ROW. A save writes the refresh slot, then the access slot, then the row; a removal (sign-out, a new
//   client) removes the slots, then changes the row. A row never claims a token that is not yet in its slot.
// - ONE ACT OF A SERVICE AT A TIME (open choice 12): every act that touches a service's slots runs on that service's chain
//   (`slotChains`), so two calls racing a due refresh refresh once and both get the new token, and a refresh token the service
//   rotates is never sent twice (Review Focus 1). An act that waits past the chain's deadline answers without acting.
// - MEASURED. A missing row, or one with no token yet, is `service-signed-out`; an expired one `service-sign-in-expired`; a row
//   or slot that cannot be read, or a signed-in row whose slot is gone or bound elsewhere, `service-unmeasured`. An unmeasured
//   read never passes and never reads as signed out.
// - NEVER ANSWER, LOG OR THROW A VALUE. Values go to the refresher the caller passed, back to the caller of `accessFor`, and to
//   the revocation callbacks a caller hands `signOut` and `saveClient` (the tokens a sign-out or a client change drops), and
//   nowhere else; `view`, `client` and `catalog` answer facts only, and nothing here writes a console line.
import type { DatabaseSync } from 'node:sqlite';
import { tx } from '../coord/tx.js';
import {
  SLOT_WAIT_MS, readServerSecretMeta, readServerSecretValue, removeServerSecret, slotChains, writeServerSecret, type RegisterSecret,
} from '../coord/ledgersSecrets.js';
import { tokenRefreshDue, type TokenAnswer } from './oauthPolicy.js';
import { isSlotSlug } from '../../../shared/ledgers.js';
import type { GatewayService, GatewayServiceRow, PassthroughGatewayTool } from '../../../shared/gateway.js';
import type { SignInService } from '../../../shared/kit.js';

/** What the store needs of a passthrough service's row: its MCP URL (whose origin every slot is bound to) and its issuer. */
export interface OAuthStoreRow { readonly mcpUrl: string; readonly issuer: string }
/** The passthrough services the store keeps sign-ins for, by service. */
export type OAuthStoreRows = Readonly<Partial<Record<GatewayService, OAuthStoreRow>>>;

/** The passthrough rows of the gateway's service table (`GATEWAY_SERVICES`): the store's production `rows`. */
export function passthroughRowsOf(services: Readonly<Record<GatewayService, GatewayServiceRow>>): OAuthStoreRows {
  const out: Partial<Record<GatewayService, OAuthStoreRow>> = {};
  for (const s of Object.keys(services) as GatewayService[]) {
    const r = services[s];
    if (r.kind === 'passthrough') out[s] = { mcpUrl: r.mcpUrl, issuer: r.issuer };
  }
  return out;
}

/** A service's three slot names. */
export const oauthSlotsOf = (service: string): { access: string; refresh: string; clientSecret: string } => ({
  access: `kit-${service}-access`, refresh: `kit-${service}-refresh`, clientSecret: `kit-${service}-client-secret`,
});

/** Thrown when a method names a service the store holds no row for: the doors check the service first, so this is a defect. */
export class OAuthServiceUnknown extends Error {
  constructor() { super('the sign-in store holds no passthrough row for this service'); this.name = 'OAuthServiceUnknown'; }
}

/** What the refresher a caller passes to `accessFor` answers: new tokens, the service's `invalid_grant`, its refusal of the
 *  registered client (`invalid_client` or `unauthorized_client`), its refusal of the request with another RFC 6749 §5.2 code
 *  (`refresh-refused`, review 4749 m2 and review 4756 F2), or no answer (`unreachable`, a rate limit included). */
export type RefreshAnswer = TokenAnswer | 'invalid-grant' | 'client-refused' | 'refresh-refused' | 'unreachable';

/** The `client_id` a row keeps once the service refused its registered client (`client-refused`): the column is NOT NULL, and
 *  no service issues an empty id (`registrationAnswerOf` refuses one), so the empty string can mean only "forgotten". `client`
 *  reads such a row's client as absent, so the next sign-in registers again; the row stands, `expired`, for the console. */
const FORGOTTEN_CLIENT_ID = '';
/** `accessFor`'s refusal words (`shared/refusal.ts`). */
export type AccessWord = 'service-signed-out' | 'service-sign-in-expired' | 'service-unmeasured' | 'service-unreachable';
export type AccessAnswer = { token: string } | { word: AccessWord };

/** A bound slot's read: the value only when the slot's record names the service's origin before and after the read. */
export type BoundSecretRead = { state: 'value'; value: string } | { state: 'absent' } | { state: 'unreadable' } | { state: 'not-bound' };

/** The tokens a sign-out finds held, read on the service's chain (`OAuthStore.signOut` with its `revoke`): values for the
 *  revocation alone, never answered. */
export interface SignOutHeld {
  refresh: BoundSecretRead;
  access: { state: 'value'; value: string } | { state: 'none' } | { state: 'unmeasured' };
}

/** The registered client's facts, as `client` reads them. */
export type OAuthClientRead =
  | { kind: 'read'; clientId: string; redirectUri: string; issuer: string; state: SignInRowState }
  | { kind: 'absent' }
  | { kind: 'unreadable'; detail: string };

/** The stored catalog, as `catalog` reads it. A stored catalog that does not parse is `unreadable`, never an empty list. */
export type OAuthCatalogRead =
  | { kind: 'read'; tools: readonly PassthroughGatewayTool[]; at: number }
  | { kind: 'absent' }
  | { kind: 'unreadable'; detail: string };

/** What the Kit page's sign-in view takes from the store (`SignInService` less the parts the door adds). Never a value. */
export type OAuthSignInView = Omit<SignInService, 'service' | 'host' | 'adapter' | 'homes'>;

export type SignInRowState = 'registered' | 'signed-in' | 'expired';
const ROW_STATES: readonly SignInRowState[] = ['registered', 'signed-in', 'expired'];

interface SignInRow {
  clientId: string; redirectUri: string; issuer: string; state: SignInRowState;
  signedInAt: number | null; expiresAt: number | null; catalogJson: string | null; catalogAt: number | null; dropped: number;
}
type RowRead = { kind: 'read'; row: SignInRow } | { kind: 'absent' } | { kind: 'unreadable'; detail: string };

class RowUnreadable extends Error {}
const intOrNull = (field: string, v: unknown): number | null => {
  if (v === null) return null;
  if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
  throw new RowUnreadable(`${field} is not an integer`);
};
const textOf = (field: string, v: unknown): string => {
  if (typeof v === 'string') return v;
  throw new RowUnreadable(`${field} is not text`);
};

function readRow(db: DatabaseSync, service: string): RowRead {
  try {
    const r = db.prepare(
      'SELECT client_id, redirect_uri, issuer, state, signed_in_at, expires_at, catalog_json, catalog_at, dropped '
      + 'FROM kit_service_sign_ins WHERE service = ?',
    ).get(service) as Record<string, unknown> | undefined;
    if (r === undefined) return { kind: 'absent' };
    const state = r['state'];
    if (!(ROW_STATES as readonly unknown[]).includes(state)) throw new RowUnreadable(`state '${String(state)}' is unknown`);
    const catalogJson = r['catalog_json'] === null ? null : textOf('catalog_json', r['catalog_json']);
    const dropped = intOrNull('dropped', r['dropped']);
    return {
      kind: 'read',
      row: {
        clientId: textOf('client_id', r['client_id']), redirectUri: textOf('redirect_uri', r['redirect_uri']), issuer: textOf('issuer', r['issuer']),
        state: state as SignInRowState, signedInAt: intOrNull('signed_in_at', r['signed_in_at']), expiresAt: intOrNull('expires_at', r['expires_at']),
        catalogJson, catalogAt: intOrNull('catalog_at', r['catalog_at']), dropped: dropped ?? 0,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { kind: 'unreadable', detail: err instanceof RowUnreadable ? `sign-in row '${service}': ${message}` : `sign-in query failed: ${message}` };
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One stored tool, checked field by field; null for anything this build does not read. */
function toolOf(service: string, v: unknown): PassthroughGatewayTool | null {
  if (!isRecord(v)) return null;
  const { service: s, name, remoteName, write, description, inputSchema } = v;
  if (s !== service || typeof name !== 'string' || typeof remoteName !== 'string' || typeof write !== 'boolean'
    || typeof description !== 'string' || !isRecord(inputSchema)) return null;
  return { service: s as PassthroughGatewayTool['service'], name, remoteName, write, description, inputSchema };
}

function catalogOf(service: string, row: SignInRow): OAuthCatalogRead {
  if (row.catalogJson === null) return { kind: 'absent' };
  let raw: unknown;
  try { raw = JSON.parse(row.catalogJson) as unknown; } catch { return { kind: 'unreadable', detail: 'the stored catalog is not JSON' }; }
  if (!Array.isArray(raw)) return { kind: 'unreadable', detail: 'the stored catalog is not a list' };
  const tools: PassthroughGatewayTool[] = [];
  for (const t of raw) {
    const tool = toolOf(service, t);
    if (tool === null) return { kind: 'unreadable', detail: 'a stored catalog entry is not a tool' };
    tools.push(tool);
  }
  if (row.catalogAt === null) return { kind: 'unreadable', detail: 'the stored catalog has no time' };
  return { kind: 'read', tools, at: row.catalogAt };
}

export interface OAuthStoreDeps {
  ccrcDir: string;
  db: DatabaseSync;
  /** The masker's registration (`SecretMasker.ingestSecret` in the routes), passed to every slot write. */
  register: RegisterSecret;
  rows: OAuthStoreRows;
  /** How long an act waits for the service's previous act before it answers without acting (`SLOT_WAIT_MS`). */
  waitMs?: number;
}

export class OAuthStore {
  private readonly ccrcDir: string;
  private readonly db: DatabaseSync;
  private readonly register: RegisterSecret;
  private readonly origins = new Map<string, { origin: string; issuer: string }>();
  private readonly chain: <T>(key: string, act: () => Promise<T>, busy: () => T) => Promise<T>;

  constructor(deps: OAuthStoreDeps) {
    this.ccrcDir = deps.ccrcDir;
    this.db = deps.db;
    this.register = deps.register;
    this.chain = slotChains(deps.waitMs ?? SLOT_WAIT_MS);
    for (const s of Object.keys(deps.rows) as GatewayService[]) {
      const row = deps.rows[s];
      if (row === undefined) continue;
      // A row whose slot names fail the slot shape, or whose MCP URL does not parse, is a defect of the table: refused here,
      // before any path is built.
      if (!Object.values(oauthSlotsOf(s)).every(isSlotSlug)) throw new OAuthServiceUnknown();
      this.origins.set(s, { origin: new URL(row.mcpUrl).origin, issuer: row.issuer });
    }
  }

  private rowFor(service: GatewayService): { origin: string; issuer: string } {
    const r = this.origins.get(service);
    if (r === undefined) throw new OAuthServiceUnknown();
    return r;
  }

  /** A slot's value, only when its record names `origin` before and after the read. */
  private readBound(slot: string, origin: string): BoundSecretRead {
    const boundAt = (): number | 'none' | 'unreadable' | 'not-bound' => {
      const m = readServerSecretMeta(this.ccrcDir, slot);
      if (m === null) return 'none';
      if ('unreadable' in m) return 'unreadable';
      return m.setAt !== null && m.bound === origin ? m.setAt : 'not-bound';
    };
    const before = boundAt();
    if (before === 'none') {
      // No regular value file: the value read tells absent from unreadable (a directory or a link there).
      const r = readServerSecretValue(this.ccrcDir, slot);
      return r.state === 'unreadable' ? { state: 'unreadable' } : r.state === 'absent' ? { state: 'absent' } : { state: 'not-bound' };
    }
    if (before === 'unreadable') return { state: 'unreadable' };
    if (before === 'not-bound') return { state: 'not-bound' };
    const r = readServerSecretValue(this.ccrcDir, slot);
    if (r.state !== 'value') return { state: r.state };
    return boundAt() === before ? { state: 'value', value: r.value } : { state: 'not-bound' };
  }

  private writeSlot(slot: string, value: string, origin: string, now: number): Promise<unknown> {
    return writeServerSecret(this.ccrcDir, slot, value, now, this.register, { tail: 'none', bound: origin });
  }

  // ─── Reads ──────────────────────────────────────────────────────────────────────────────────────────────────────────

  /** The registered client's facts (never its secret). A client the service refused and the store forgot reads as absent: every
   *  caller treats it as none registered (a sign-in registers again; an exchange or a refresh with it is refused). */
  client(service: GatewayService): OAuthClientRead {
    this.rowFor(service);
    const r = readRow(this.db, service);
    if (r.kind !== 'read') return r;
    if (r.row.clientId === FORGOTTEN_CLIENT_ID) return { kind: 'absent' };
    return { kind: 'read', clientId: r.row.clientId, redirectUri: r.row.redirectUri, issuer: r.row.issuer, state: r.row.state };
  }

  /** The client secret a service issued at registration, bound-checked. A value: for the token exchange alone, never answered. */
  clientSecret(service: GatewayService): BoundSecretRead {
    return this.readBound(oauthSlotsOf(service).clientSecret, this.rowFor(service).origin);
  }

  /** The refresh token a sign-in holds, bound-checked: a read of the slot as it stands, never answered and never in the view.
   *  Off the chain, as `clientSecret` is, so a read that races a refresh reads either token: the sign-out's revocation does not
   *  use it, and reads the tokens on the chain instead (`signOut` with its `revoke`, final review M9). */
  refreshToken(service: GatewayService): BoundSecretRead {
    return this.readBound(oauthSlotsOf(service).refresh, this.rowFor(service).origin);
  }

  /** The stored tool catalog and when it was fetched. */
  catalog(service: GatewayService): OAuthCatalogRead {
    this.rowFor(service);
    const r = readRow(this.db, service);
    if (r.kind === 'unreadable') return r;
    if (r.kind === 'absent') return { kind: 'absent' };
    return catalogOf(service, r.row);
  }

  /** Where the sign-in stands, its times, its tool count and dropped count. Reads the access slot's record, never its value. */
  view(service: GatewayService): OAuthSignInView {
    const { origin } = this.rowFor(service);
    const blank = { signedInAt: null, expiresAt: null, tools: null, dropped: 0 };
    const r = readRow(this.db, service);
    if (r.kind === 'unreadable') return { state: 'unmeasured', detail: r.detail, ...blank };
    if (r.kind === 'absent') return { state: 'signed-out', ...blank };
    const cat = catalogOf(service, r.row);
    const facts = {
      signedInAt: r.row.signedInAt, expiresAt: r.row.expiresAt, tools: cat.kind === 'read' ? cat.tools.length : null, dropped: r.row.dropped,
    };
    if (r.row.state === 'registered') return { state: 'signed-out', ...facts };
    if (r.row.state === 'expired') return { state: 'expired', ...facts };
    const m = readServerSecretMeta(this.ccrcDir, oauthSlotsOf(service).access);
    if (m === null) return { state: 'unmeasured', detail: 'the access token\'s slot holds no value', ...facts };
    if ('unreadable' in m) return { state: 'unmeasured', detail: 'the access token\'s slot could not be read', ...facts };
    if (m.setAt === null || m.bound !== origin) {
      return { state: 'unmeasured', detail: 'the access token\'s slot is not bound to the service\'s origin', ...facts };
    }
    return { state: 'signed-in', ...facts };
  }

  // ─── Writes ─────────────────────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Records a registered client: its secret's slot first (written when the service issued one, removed when not), then the row.
   * A client whose id or redirect differs from the stored one drops the stored tokens (slots first, then the row back to
   * `registered`): they were issued to the other client, so they are never paired with this one. The same client again keeps
   * the sign-in. `unmeasured` when the row or a slot could not be read or written.
   * With `o.dropped` (review 4749 F7), the tokens a client change drops are read on the chain before their slots are removed and
   * handed to it with the old client's id, for the caller's best-effort revocation: values for that alone, never answered. It is
   * called and not awaited, and a throw from it is swallowed, so a revocation never changes this answer.
   */
  saveClient(service: GatewayService, clientId: string, redirectUri: string, clientSecret: string | null, now: number,
    o: { dropped?: (held: { clientId: string; tokens: string[] }) => void } = {}): Promise<'saved' | 'busy' | 'unmeasured'> {
    const { origin, issuer } = this.rowFor(service);
    const slots = oauthSlotsOf(service);
    return this.chain(service, async () => {
      const r = readRow(this.db, service);
      if (r.kind === 'unreadable') return 'unmeasured' as const;
      try {
        if (clientSecret !== null) await this.writeSlot(slots.clientSecret, clientSecret, origin, now);
        else await removeServerSecret(this.ccrcDir, slots.clientSecret);
        if (r.kind === 'absent') {
          tx(this.db, () => this.db.prepare(
            "INSERT INTO kit_service_sign_ins (service, client_id, redirect_uri, issuer, state, updated_at) VALUES (?, ?, ?, ?, 'registered', ?)",
          ).run(service, clientId, redirectUri, issuer, now));
          return 'saved' as const;
        }
        if (r.row.clientId !== clientId || r.row.redirectUri !== redirectUri) {
          if (o.dropped !== undefined && r.row.clientId !== FORGOTTEN_CLIENT_ID) {
            const tokens = [slots.refresh, slots.access].map((s) => this.readBound(s, origin))
              .flatMap((b) => (b.state === 'value' ? [b.value] : []));
            if (tokens.length > 0) {
              try { o.dropped({ clientId: r.row.clientId, tokens }); } catch { /* best effort: the revocation is the caller's */ }
            }
          }
          await removeServerSecret(this.ccrcDir, slots.access);
          await removeServerSecret(this.ccrcDir, slots.refresh);
          tx(this.db, () => this.db.prepare(
            "UPDATE kit_service_sign_ins SET client_id = ?, redirect_uri = ?, issuer = ?, state = 'registered', signed_in_at = NULL, "
            + 'expires_at = NULL, updated_at = ? WHERE service = ?',
          ).run(clientId, redirectUri, issuer, now, service));
          return 'saved' as const;
        }
        tx(this.db, () => this.db.prepare('UPDATE kit_service_sign_ins SET issuer = ?, updated_at = ? WHERE service = ?').run(issuer, now, service));
        return 'saved' as const;
      } catch {
        return 'unmeasured' as const;
      }
    }, () => 'busy' as const);
  }

  /**
   * Records a sign-in's tokens: the refresh slot (removed when the answer carried none: it belonged to an older grant), then the
   * access slot, then the row (`signed-in`, signed in `now`). `no-client` when no client is registered or the registered one was
   * forgotten, and nothing is written.
   */
  saveTokens(service: GatewayService, tokens: TokenAnswer, now: number): Promise<'saved' | 'no-client' | 'busy' | 'unmeasured'> {
    const { origin } = this.rowFor(service);
    const slots = oauthSlotsOf(service);
    return this.chain(service, async () => {
      const r = readRow(this.db, service);
      if (r.kind === 'unreadable') return 'unmeasured' as const;
      // A forgotten client is no client (review 4749 m1): an exchange that read the client before a refresh forgot it never stores
      // tokens under the forgotten id; it answers `no-client`, and the exchange revokes what it obtained.
      if (r.kind === 'absent' || r.row.clientId === FORGOTTEN_CLIENT_ID) return 'no-client' as const;
      try {
        if (tokens.refresh !== null) await this.writeSlot(slots.refresh, tokens.refresh, origin, now);
        else await removeServerSecret(this.ccrcDir, slots.refresh);
        await this.writeSlot(slots.access, tokens.access, origin, now);
        tx(this.db, () => this.db.prepare(
          "UPDATE kit_service_sign_ins SET state = 'signed-in', signed_in_at = ?, expires_at = ?, updated_at = ? WHERE service = ?",
        ).run(now, tokens.expiresAt, now, service));
        return 'saved' as const;
      } catch {
        return 'unmeasured' as const;
      }
    }, () => 'busy' as const);
  }

  /** Records the tool catalog the sign-in's check fetched, and how many remote tools it dropped. Facts only, so no chain. */
  saveCatalog(service: GatewayService, tools: readonly PassthroughGatewayTool[], dropped: number, now: number): 'saved' | 'no-row' {
    this.rowFor(service);
    return tx(this.db, () => {
      const res = this.db.prepare('UPDATE kit_service_sign_ins SET catalog_json = ?, catalog_at = ?, dropped = ?, updated_at = ? WHERE service = ?')
        .run(JSON.stringify(tools), now, dropped, now, service);
      return Number(res.changes) > 0 ? 'saved' : 'no-row';
    });
  }

  /** Signs a service out: every slot of it removed, then the row. `none` when there was nothing; `unmeasured` (the row kept)
   *  when a slot could not be removed. With `revoke`, first, on the same chain: the tokens held are read (`SignOutHeld`, the
   *  access token only while it lives at `revoke.now`) and handed to `revoke.act`, the caller's best-effort revocation, before
   *  any slot is removed (final review M9). So a refresh that races the sign-out either ran before the read, and its rotated
   *  token is the one revoked, or waits for the removal and finds the service signed out: a new token is never left unrevoked.
   *  A throw from `act` is swallowed (the caller records its own outcome), and the removal goes on. */
  signOut(service: GatewayService, revoke?: { now: number; act: (held: SignOutHeld) => Promise<void> }):
    Promise<'signed-out' | 'none' | 'busy' | 'unmeasured'> {
    const { origin } = this.rowFor(service);
    const slots = oauthSlotsOf(service);
    return this.chain(service, async () => {
      if (revoke !== undefined) {
        try { await revoke.act(this.held(service, origin, revoke.now)); } catch { /* best effort: the caller's own outcome stands */ }
      }
      let had = false;
      try {
        for (const s of [slots.access, slots.refresh, slots.clientSecret]) {
          if ((await removeServerSecret(this.ccrcDir, s)) === 'removed') had = true;
        }
      } catch {
        return 'unmeasured' as const;
      }
      const res = tx(this.db, () => this.db.prepare('DELETE FROM kit_service_sign_ins WHERE service = ?').run(service));
      return had || Number(res.changes) > 0 ? 'signed-out' as const : 'none' as const;
    }, () => 'busy' as const);
  }

  /** What a sign-out finds held, read on the chain (`signOut`): the refresh slot as it stands, and the access token only while the
   *  row is signed in and the token lives at `now` (a spent or never-issued one is `none`, as is a row with no sign-in); a row
   *  or an access slot that cannot be read, or is bound elsewhere, is `unmeasured`. Never a refresh: nothing is asked of the
   *  service here. */
  private held(service: GatewayService, origin: string, now: number): SignOutHeld {
    const refresh = this.readBound(oauthSlotsOf(service).refresh, origin);
    const r = readRow(this.db, service);
    if (r.kind === 'unreadable') return { refresh, access: { state: 'unmeasured' } };
    if (r.kind === 'absent' || r.row.state !== 'signed-in') return { refresh, access: { state: 'none' } };
    const access = this.readBound(oauthSlotsOf(service).access, origin);
    if (access.state !== 'value') return { refresh, access: { state: 'unmeasured' } };
    const lives = r.row.expiresAt === null || r.row.expiresAt > now;
    return { refresh, access: lives ? { state: 'value', value: access.value } : { state: 'none' } };
  }

  /**
   * The access token for one call to the service, refreshed on demand on the service's chain (open choice 12). It refreshes when
   * the token has under a minute left (`tokenRefreshDue`), or when `o.refused` names the token the service just refused (a 401):
   * then a caller whose refused token was already replaced by another caller's refresh gets the new one without a refresh.
   * - `invalid-grant` and `refresh-refused` move the row to `expired` and remove both token slots (nothing it cannot use is
   *   kept); the client stays registered;
   * - `client-refused` does the same and also forgets the registered client and its secret's slot (the next sign-in registers);
   * - `unreachable` (or a refresher that throws) answers the held token while it still lives and was not refused, else
   *   `service-unreachable`; the row stands;
   * - a refresh answer without a refresh token keeps the old one;
   * - no refresh token held: the held token while it lives and was not refused, else the row moves to `expired`.
   * A wait past the chain's deadline answers `service-unreachable`: the act ahead is a call to the service that has not ended.
   */
  accessFor(service: GatewayService, now: number, refresh: (refreshToken: string) => Promise<RefreshAnswer>, o: { refused?: string } = {}):
    Promise<AccessAnswer> {
    const { origin } = this.rowFor(service);
    return this.chain(service, () => this.access(service, origin, now, refresh, o.refused),
      (): AccessAnswer => ({ word: 'service-unreachable' }));
  }

  private async access(service: GatewayService, origin: string, now: number, refresh: (refreshToken: string) => Promise<RefreshAnswer>,
    refused: string | undefined): Promise<AccessAnswer> {
    const slots = oauthSlotsOf(service);
    const word = (w: AccessWord): AccessAnswer => ({ word: w });
    const r = readRow(this.db, service);
    if (r.kind === 'unreadable') return word('service-unmeasured');
    if (r.kind === 'absent' || r.row.state === 'registered') return word('service-signed-out');
    if (r.row.state === 'expired') return word('service-sign-in-expired');
    const access = this.readBound(slots.access, origin);
    if (access.state !== 'value') return word('service-unmeasured');
    const forced = refused !== undefined;
    if (forced && access.value !== refused) return { token: access.value };
    if (!forced && !tokenRefreshDue(r.row.expiresAt, now)) return { token: access.value };
    const stillLives = !forced && r.row.expiresAt !== null && r.row.expiresAt > now;
    const held = this.readBound(slots.refresh, origin);
    if (held.state === 'absent') {
      if (stillLives) return { token: access.value };
      return this.expire(service, now);
    }
    if (held.state !== 'value') return word('service-unmeasured');
    let answer: RefreshAnswer;
    try { answer = await refresh(held.value); } catch { answer = 'unreachable'; }
    if (answer === 'unreachable') return stillLives ? { token: access.value } : word('service-unreachable');
    if (answer === 'invalid-grant' || answer === 'refresh-refused') return this.expire(service, now);
    if (answer === 'client-refused') return this.expire(service, now, { forgetClient: true });
    try {
      if (answer.refresh !== null) await this.writeSlot(slots.refresh, answer.refresh, origin, now);
      await this.writeSlot(slots.access, answer.access, origin, now);
      tx(this.db, () => this.db.prepare('UPDATE kit_service_sign_ins SET expires_at = ?, updated_at = ? WHERE service = ?')
        .run(answer.expiresAt, now, service));
    } catch {
      return word('service-unmeasured');
    }
    return { token: answer.access };
  }

  /** The row to `expired`, then both token slots removed. With `forgetClient` (the service refused the registered client), the
   *  row's client is forgotten in the same write and the client secret's slot removed too, so the next sign-in registers again.
   *  A slot that cannot be removed stays; the row refuses it anyway. */
  private async expire(service: GatewayService, now: number, o: { forgetClient?: boolean } = {}): Promise<AccessAnswer> {
    const slots = oauthSlotsOf(service);
    const forget = o.forgetClient === true;
    try {
      tx(this.db, () => (forget
        ? this.db.prepare("UPDATE kit_service_sign_ins SET state = 'expired', client_id = ?, updated_at = ? WHERE service = ?").run(FORGOTTEN_CLIENT_ID, now, service)
        : this.db.prepare("UPDATE kit_service_sign_ins SET state = 'expired', updated_at = ? WHERE service = ?").run(now, service)));
    } catch {
      return { word: 'service-unmeasured' };
    }
    for (const s of forget ? [slots.refresh, slots.access, slots.clientSecret] : [slots.refresh, slots.access]) {
      await removeServerSecret(this.ccrcDir, s).catch(() => 'none');
    }
    return { word: 'service-sign-in-expired' };
  }
}
