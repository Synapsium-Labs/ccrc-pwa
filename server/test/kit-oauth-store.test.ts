// Kit W5, Task 3: the sign-in store (`server/src/kit/oauthStore.ts`) over a fresh `openCoordDb` and a tmp secret store. Each
// rule has a case that goes red without it: one refresh for two racing calls (Review Focus 1), a rotated refresh token never
// sent twice, the old refresh token kept when a refresh answers none, `invalid-grant` moving the row to `expired` and removing
// the refresh slot, the measured refusals (`service-signed-out`, `service-unmeasured`), a slot bound to another origin refused,
// sign-out leaving no file of the service, the write order (refresh slot, access slot, row), and no fixture token in any answer
// or console line. The fixture values are made here and are distinctive, so a leak is a plain substring.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import {
  OPERATOR_SECRETS_DIR, SERVER_SECRETS_DIR, readServerSecretMeta, readServerSecretValue, serverSecretLaneId, writeServerSecret,
  type RegisterSecret,
} from '../src/coord/ledgersSecrets.js';
import { OAuthStore, oauthSlotsOf, passthroughRowsOf, type OAuthStoreRows } from '../src/kit/oauthStore.js';
import type { TokenAnswer } from '../src/kit/oauthPolicy.js';
import { GATEWAY_SERVICES, type PassthroughGatewayTool } from '../../shared/gateway.js';
import { isSlotSlug } from '../../shared/ledgers.js';
import { mkTmp } from './tmpHelpers.js';

const ORIGIN = 'https://mcp.service-a.example';
const ROWS: OAuthStoreRows = { atlassian: { mcpUrl: `${ORIGIN}/v1/mcp`, issuer: ORIGIN } };
const SLOTS = oauthSlotsOf('atlassian');

// Fixture values, made here. Each is distinctive so a scan for it is a plain substring test.
const ACCESS_1 = 'fixture-access-one-6c1d0e9b2a';
const REFRESH_1 = 'fixture-refresh-one-a83f51c07d';
const ACCESS_2 = 'fixture-access-two-0b7e4d2f19';
const REFRESH_2 = 'fixture-refresh-two-5d9c3a8e60';
const ACCESS_3 = 'fixture-access-three-e2a7c4b915';
const CLIENT_SECRET = 'fixture-client-secret-3f08b6d1c4';
const FIXTURE_VALUES = [ACCESS_1, REFRESH_1, ACCESS_2, REFRESH_2, ACCESS_3, CLIENT_SECRET];

const T0 = 1_800_000_000_000;
const HOUR = 3_600_000;

interface Rig { db: DatabaseSync; ccrcDir: string; store: OAuthStore; registered: string[] }
function rig(o: { waitMs?: number; register?: RegisterSecret } = {}): Rig {
  const ccrcDir = path.join(mkTmp('ccrc-kit-oauth-store-'), '.ccrc');
  const db = openCoordDb(path.join(ccrcDir, 'coord.db'));
  const registered: string[] = [];
  const register: RegisterSecret = o.register ?? ((laneId) => { registered.push(laneId); return 'masked'; });
  const store = new OAuthStore({ ccrcDir, db, register, rows: ROWS, ...(o.waitMs === undefined ? {} : { waitMs: o.waitMs }) });
  return { db, ccrcDir, store, registered };
}

/** A rig with a registered client and a first sign-in whose access token expires an hour after T0. */
async function signedIn(o: { waitMs?: number } = {}): Promise<Rig> {
  const r = rig(o);
  expect(await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', null, T0)).toBe('saved');
  expect(await r.store.saveTokens('atlassian', { access: ACCESS_1, refresh: REFRESH_1, expiresAt: T0 + HOUR }, T0)).toBe('saved');
  return r;
}

const rowOf = (db: DatabaseSync): Record<string, unknown> | undefined =>
  db.prepare("SELECT * FROM kit_service_sign_ins WHERE service = 'atlassian'").get() as Record<string, unknown> | undefined;
const serverDir = (ccrcDir: string): string => path.join(ccrcDir, OPERATOR_SECRETS_DIR, SERVER_SECRETS_DIR);
const serviceFiles = (ccrcDir: string): string[] =>
  (existsSync(serverDir(ccrcDir)) ? readdirSync(serverDir(ccrcDir)) : []).filter((n) => n.includes('kit-atlassian-'));

/** A refresher the test resolves by hand, counting its calls and the refresh tokens it was sent. */
function heldRefresher(): { fn: (rt: string) => Promise<TokenAnswer | 'invalid-grant' | 'unreachable'>; sent: string[]; resolve: (a: TokenAnswer | 'invalid-grant' | 'unreachable') => void } {
  const sent: string[] = [];
  let resolve!: (a: TokenAnswer | 'invalid-grant' | 'unreachable') => void;
  const answer = new Promise<TokenAnswer | 'invalid-grant' | 'unreachable'>((res) => { resolve = res; });
  return { fn: (rt) => { sent.push(rt); return answer; }, sent, resolve: (a) => resolve(a) };
}
const never = (): Promise<never> => { throw new Error('the refresher was called'); };

let lines: string[] = [];
beforeEach(() => {
  lines = [];
  for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  // No fixture token reaches any console line, in any case of this file.
  for (const v of FIXTURE_VALUES) expect(lines.filter((l) => l.includes(v))).toEqual([]);
});

describe('migration 153', () => {
  it('makes the sign-in table and seeds the kit-gateway-oauth row shadow', () => {
    const { db } = rig();
    const cols = (db.prepare('PRAGMA table_info(kit_service_sign_ins)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(['service', 'client_id', 'redirect_uri', 'issuer', 'state', 'signed_in_at', 'expires_at', 'catalog_json',
      'catalog_at', 'dropped', 'updated_at']);
    expect(db.prepare("SELECT choice, updatedAt FROM lane_arm_settings WHERE lane = 'kit-gateway-oauth'").get())
      .toEqual({ choice: 'shadow', updatedAt: 0 });
    db.close();
  });
});

describe('the slots', () => {
  it('are named kit-<service>-access, -refresh and -client-secret, and each passes the slot shape', () => {
    expect(SLOTS).toEqual({ access: 'kit-atlassian-access', refresh: 'kit-atlassian-refresh', clientSecret: 'kit-atlassian-client-secret' });
    for (const s of Object.values(SLOTS)) expect(isSlotSlug(s)).toBe(true);
  });

  it('the production rows are the passthrough services of GATEWAY_SERVICES, with their MCP URL and issuer', () => {
    expect(passthroughRowsOf(GATEWAY_SERVICES)).toEqual({
      atlassian: { mcpUrl: 'https://mcp.atlassian.com/v1/mcp', issuer: 'https://mcp.atlassian.com' },
    });
  });

  it('saveTokens writes the refresh slot, then the access slot, then the row; each tail none and bound to the MCP origin', async () => {
    const order: string[] = [];
    let rowAtAccess: unknown = 'unset';
    const r = rig({
      register: (laneId) => {
        order.push(laneId);
        if (laneId === serverSecretLaneId(SLOTS.access)) rowAtAccess = rowOf(r.db)?.['state'];
        return 'masked';
      },
    });
    await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', null, T0);
    expect(await r.store.saveTokens('atlassian', { access: ACCESS_1, refresh: REFRESH_1, expiresAt: T0 + HOUR }, T0)).toBe('saved');
    expect(order).toEqual([serverSecretLaneId(SLOTS.refresh), serverSecretLaneId(SLOTS.access)]);
    // The row still said `registered` while the access slot was written: the row is the last write.
    expect(rowAtAccess).toBe('registered');
    for (const s of [SLOTS.access, SLOTS.refresh]) {
      expect(readServerSecretMeta(r.ccrcDir, s)).toMatchObject({ tail: '', masked: true, bound: ORIGIN });
    }
    expect(rowOf(r.db)).toMatchObject({ state: 'signed-in', signed_in_at: T0, expires_at: T0 + HOUR, client_id: 'client-a', issuer: ORIGIN });
    r.db.close();
  });

  it('refreshToken reads the held refresh token bound-checked, for the sign-out alone; the view never carries it', async () => {
    const empty = rig();
    expect(empty.store.refreshToken('atlassian')).toEqual({ state: 'absent' });
    empty.db.close();
    const r = await signedIn();
    expect(r.store.refreshToken('atlassian')).toEqual({ state: 'value', value: REFRESH_1 });
    expect(JSON.stringify(r.store.view('atlassian'))).not.toContain(REFRESH_1);
    expect(await r.store.signOut('atlassian')).toBe('signed-out');
    expect(r.store.refreshToken('atlassian')).toEqual({ state: 'absent' });
    r.db.close();
  });

  it('a client secret is kept in its own bound slot, and a later registration without one removes it', async () => {
    const r = rig();
    await r.store.saveClient('atlassian', 'client-a', 'https://console.example/api/kit/oauth/callback', CLIENT_SECRET, T0);
    expect(readServerSecretMeta(r.ccrcDir, SLOTS.clientSecret)).toMatchObject({ tail: '', bound: ORIGIN });
    expect(r.store.clientSecret('atlassian')).toEqual({ state: 'value', value: CLIENT_SECRET });
    expect(r.store.client('atlassian')).toEqual({
      kind: 'read', clientId: 'client-a', redirectUri: 'https://console.example/api/kit/oauth/callback', issuer: ORIGIN, state: 'registered',
    });
    await r.store.saveClient('atlassian', 'client-b', 'http://127.0.0.1:53682/callback', null, T0 + 1);
    expect(r.store.clientSecret('atlassian')).toEqual({ state: 'absent' });
    r.db.close();
  });

  it('a new client drops the tokens the old one was issued: the row is registered and both token slots are gone', async () => {
    const r = await signedIn();
    await r.store.saveClient('atlassian', 'client-b', 'https://console.example/api/kit/oauth/callback', null, T0 + 1);
    expect(rowOf(r.db)).toMatchObject({ state: 'registered', client_id: 'client-b', signed_in_at: null, expires_at: null });
    expect(readServerSecretValue(r.ccrcDir, SLOTS.access)).toEqual({ state: 'absent' });
    expect(readServerSecretValue(r.ccrcDir, SLOTS.refresh)).toEqual({ state: 'absent' });
    expect(await r.store.accessFor('atlassian', T0 + 2, never)).toEqual({ word: 'service-signed-out' });
    r.db.close();
  });

  it('the same client again keeps the sign-in', async () => {
    const r = await signedIn();
    await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', null, T0 + 1);
    expect(await r.store.accessFor('atlassian', T0 + 2, never)).toEqual({ token: ACCESS_1 });
    r.db.close();
  });

  it('saveTokens without a registered client writes nothing and answers no-client', async () => {
    const r = rig();
    expect(await r.store.saveTokens('atlassian', { access: ACCESS_1, refresh: REFRESH_1, expiresAt: null }, T0)).toBe('no-client');
    expect(serviceFiles(r.ccrcDir)).toEqual([]);
    r.db.close();
  });
});

describe('accessFor', () => {
  it('a missing row is service-signed-out, and a registered row with no tokens is too', async () => {
    const r = rig();
    expect(await r.store.accessFor('atlassian', T0, never)).toEqual({ word: 'service-signed-out' });
    await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', null, T0);
    expect(await r.store.accessFor('atlassian', T0, never)).toEqual({ word: 'service-signed-out' });
    r.db.close();
  });

  it('answers the held token while it is not due, and never calls the refresher', async () => {
    const r = await signedIn();
    expect(await r.store.accessFor('atlassian', T0 + HOUR - 61_000, never)).toEqual({ token: ACCESS_1 });
    r.db.close();
  });

  it('REVIEW FOCUS 1: two calls racing a due refresh call the refresher once, and both get the new token', async () => {
    const r = await signedIn();
    const h = heldRefresher();
    const due = T0 + HOUR - 30_000;
    const a = r.store.accessFor('atlassian', due, h.fn);
    const b = r.store.accessFor('atlassian', due, h.fn);
    await new Promise((res) => setTimeout(res, 20));
    h.resolve({ access: ACCESS_2, refresh: REFRESH_2, expiresAt: due + HOUR });
    expect(await Promise.all([a, b])).toEqual([{ token: ACCESS_2 }, { token: ACCESS_2 }]);
    expect(h.sent).toEqual([REFRESH_1]);
    expect(readServerSecretValue(r.ccrcDir, SLOTS.refresh)).toEqual({ state: 'value', value: REFRESH_2 });
    expect(rowOf(r.db)).toMatchObject({ state: 'signed-in', signed_in_at: T0, expires_at: due + HOUR });
    // The rotated token is the one sent next: the old one is never sent twice.
    const next = heldRefresher();
    const c = r.store.accessFor('atlassian', due + HOUR - 30_000, next.fn);
    next.resolve({ access: ACCESS_3, refresh: null, expiresAt: due + 2 * HOUR });
    expect(await c).toEqual({ token: ACCESS_3 });
    expect(next.sent).toEqual([REFRESH_2]);
    r.db.close();
  });

  it('a refresh answer without a refresh token keeps the old one', async () => {
    const r = await signedIn();
    const h = heldRefresher();
    const p = r.store.accessFor('atlassian', T0 + HOUR, h.fn);
    h.resolve({ access: ACCESS_2, refresh: null, expiresAt: T0 + 2 * HOUR });
    expect(await p).toEqual({ token: ACCESS_2 });
    expect(readServerSecretValue(r.ccrcDir, SLOTS.refresh)).toEqual({ state: 'value', value: REFRESH_1 });
    expect(readServerSecretValue(r.ccrcDir, SLOTS.access)).toEqual({ state: 'value', value: ACCESS_2 });
    r.db.close();
  });

  it('invalid-grant leaves the row expired and the refresh slot removed; the next call is refused without a refresh', async () => {
    const r = await signedIn();
    const h = heldRefresher();
    const p = r.store.accessFor('atlassian', T0 + HOUR, h.fn);
    h.resolve('invalid-grant');
    expect(await p).toEqual({ word: 'service-sign-in-expired' });
    expect(rowOf(r.db)).toMatchObject({ state: 'expired' });
    expect(readServerSecretValue(r.ccrcDir, SLOTS.refresh)).toEqual({ state: 'absent' });
    expect(readServerSecretValue(r.ccrcDir, SLOTS.access)).toEqual({ state: 'absent' });
    expect(await r.store.accessFor('atlassian', T0 + HOUR + 1, never)).toEqual({ word: 'service-sign-in-expired' });
    r.db.close();
  });

  it('an unreachable token endpoint: the held token while it still lives, service-unreachable once it has expired; the row stands', async () => {
    const r = await signedIn();
    expect(await r.store.accessFor('atlassian', T0 + HOUR - 30_000, async () => 'unreachable' as const)).toEqual({ token: ACCESS_1 });
    expect(await r.store.accessFor('atlassian', T0 + HOUR + 1, async () => 'unreachable' as const)).toEqual({ word: 'service-unreachable' });
    expect(await r.store.accessFor('atlassian', T0 + HOUR + 2, async () => { throw new Error(`boom ${REFRESH_1}`); }))
      .toEqual({ word: 'service-unreachable' });
    expect(rowOf(r.db)).toMatchObject({ state: 'signed-in' });
    expect(readServerSecretValue(r.ccrcDir, SLOTS.refresh)).toEqual({ state: 'value', value: REFRESH_1 });
    r.db.close();
  });

  it('a token the service refused is refreshed though not due, and a caller whose refused token was already replaced gets the new one', async () => {
    const r = await signedIn();
    const h = heldRefresher();
    const first = r.store.accessFor('atlassian', T0 + 1, h.fn, { refused: ACCESS_1 });
    const second = r.store.accessFor('atlassian', T0 + 1, never, { refused: ACCESS_1 });
    h.resolve({ access: ACCESS_2, refresh: REFRESH_2, expiresAt: T0 + 2 * HOUR });
    expect(await Promise.all([first, second])).toEqual([{ token: ACCESS_2 }, { token: ACCESS_2 }]);
    expect(h.sent).toEqual([REFRESH_1]);
    r.db.close();
  });

  it('no refresh token held: a due token that still lives is answered, an expired one moves the row to expired', async () => {
    const r = rig();
    await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', null, T0);
    await r.store.saveTokens('atlassian', { access: ACCESS_1, refresh: null, expiresAt: T0 + HOUR }, T0);
    expect(readServerSecretValue(r.ccrcDir, SLOTS.refresh)).toEqual({ state: 'absent' });
    expect(await r.store.accessFor('atlassian', T0 + HOUR - 30_000, never)).toEqual({ token: ACCESS_1 });
    expect(await r.store.accessFor('atlassian', T0 + HOUR, never)).toEqual({ word: 'service-sign-in-expired' });
    expect(rowOf(r.db)).toMatchObject({ state: 'expired' });
    r.db.close();
  });

  it('an unreadable slot record is service-unmeasured, never a pass and never signed out', async () => {
    const r = await signedIn();
    writeFileSync(path.join(serverDir(r.ccrcDir), `${SLOTS.access}.json`), '{not json');
    expect(await r.store.accessFor('atlassian', T0 + 1, never)).toEqual({ word: 'service-unmeasured' });
    r.db.close();
  });

  it('a store directory that cannot be searched is service-unmeasured', async () => {
    if (process.getuid?.() === 0) return; // root searches any directory
    const r = await signedIn();
    chmodSync(serverDir(r.ccrcDir), 0o000);
    try {
      expect(await r.store.accessFor('atlassian', T0 + 1, never)).toEqual({ word: 'service-unmeasured' });
      expect(r.store.view('atlassian')).toMatchObject({ state: 'unmeasured' });
    } finally {
      chmodSync(serverDir(r.ccrcDir), 0o700);
    }
    r.db.close();
  });

  it('a signed-in row whose access slot is gone is service-unmeasured', async () => {
    const r = await signedIn();
    const { removeServerSecret } = await import('../src/coord/ledgersSecrets.js');
    await removeServerSecret(r.ccrcDir, SLOTS.access);
    expect(await r.store.accessFor('atlassian', T0 + 1, never)).toEqual({ word: 'service-unmeasured' });
    r.db.close();
  });

  it('a slot bound to another origin is refused service-unmeasured, and its value is never answered', async () => {
    const r = await signedIn();
    await writeServerSecret(r.ccrcDir, SLOTS.access, ACCESS_2, T0 + 1, () => 'masked', { tail: 'none', bound: 'https://elsewhere.example' });
    expect(await r.store.accessFor('atlassian', T0 + 2, never)).toEqual({ word: 'service-unmeasured' });
    r.db.close();
  });

  it('a call waiting past the chain deadline answers service-unreachable and does not refresh', async () => {
    const r = await signedIn({ waitMs: 30 });
    const h = heldRefresher();
    const first = r.store.accessFor('atlassian', T0 + HOUR, h.fn);
    expect(await r.store.accessFor('atlassian', T0 + HOUR, never)).toEqual({ word: 'service-unreachable' });
    h.resolve({ access: ACCESS_2, refresh: REFRESH_2, expiresAt: T0 + 2 * HOUR });
    expect(await first).toEqual({ token: ACCESS_2 });
    expect(h.sent).toEqual([REFRESH_1]);
    r.db.close();
  });
});

describe('the catalog and the view', () => {
  const tool = (name: string, write: boolean): PassthroughGatewayTool => ({
    service: 'atlassian', name: `atlassian_${name}`, remoteName: name, write, description: `${name} tool`, inputSchema: { type: 'object' },
  });

  it('a saved catalog is read back with its time, and the view counts its tools and the dropped ones', async () => {
    const r = await signedIn();
    expect(r.store.catalog('atlassian')).toEqual({ kind: 'absent' });
    expect(r.store.saveCatalog('atlassian', [tool('getIssue', false), tool('editIssue', true)], 3, T0 + 5)).toBe('saved');
    expect(r.store.catalog('atlassian')).toEqual({ kind: 'read', tools: [tool('getIssue', false), tool('editIssue', true)], at: T0 + 5 });
    expect(r.store.view('atlassian')).toEqual({ state: 'signed-in', signedInAt: T0, expiresAt: T0 + HOUR, tools: 2, dropped: 3 });
    r.db.close();
  });

  it('a catalog for a service with no row answers no-row and writes nothing', () => {
    const r = rig();
    expect(r.store.saveCatalog('atlassian', [tool('getIssue', false)], 0, T0)).toBe('no-row');
    expect(rowOf(r.db)).toBeUndefined();
    r.db.close();
  });

  it('a stored catalog that does not parse is unreadable, never an empty catalog', async () => {
    const r = await signedIn();
    r.db.prepare("UPDATE kit_service_sign_ins SET catalog_json = '[{\"name\":1}]', catalog_at = 1 WHERE service = 'atlassian'").run();
    expect(r.store.catalog('atlassian')).toMatchObject({ kind: 'unreadable' });
    expect(r.store.view('atlassian')).toMatchObject({ state: 'signed-in', tools: null });
    r.db.close();
  });

  it('the view: signed-out for no row and a registered row, expired for an expired row, unmeasured for a missing access slot', async () => {
    const r = rig();
    expect(r.store.view('atlassian')).toEqual({ state: 'signed-out', signedInAt: null, expiresAt: null, tools: null, dropped: 0 });
    await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', null, T0);
    expect(r.store.view('atlassian')).toMatchObject({ state: 'signed-out' });
    await r.store.saveTokens('atlassian', { access: ACCESS_1, refresh: REFRESH_1, expiresAt: T0 + HOUR }, T0);
    const { removeServerSecret } = await import('../src/coord/ledgersSecrets.js');
    await removeServerSecret(r.ccrcDir, SLOTS.access);
    expect(r.store.view('atlassian')).toMatchObject({ state: 'unmeasured' });
    const h = heldRefresher();
    await r.store.saveTokens('atlassian', { access: ACCESS_1, refresh: REFRESH_1, expiresAt: T0 + HOUR }, T0);
    const p = r.store.accessFor('atlassian', T0 + HOUR, h.fn);
    h.resolve('invalid-grant');
    await p;
    expect(r.store.view('atlassian')).toMatchObject({ state: 'expired' });
    r.db.close();
  });

  it('no fixture token appears in any view, client or catalog answer', async () => {
    const r = await signedIn();
    await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', CLIENT_SECRET, T0);
    r.store.saveCatalog('atlassian', [tool('getIssue', false)], 0, T0);
    const answers = JSON.stringify([r.store.view('atlassian'), r.store.client('atlassian'), r.store.catalog('atlassian')]);
    for (const v of FIXTURE_VALUES) expect(answers.includes(v)).toBe(false);
    r.db.close();
  });
});

describe('signOut', () => {
  it('removes every slot of the service, then the row: no file of the service is left under the store', async () => {
    const r = await signedIn();
    await r.store.saveClient('atlassian', 'client-a', 'http://127.0.0.1:53682/callback', CLIENT_SECRET, T0);
    expect(serviceFiles(r.ccrcDir).length).toBeGreaterThan(0);
    expect(await r.store.signOut('atlassian')).toBe('signed-out');
    expect(serviceFiles(r.ccrcDir)).toEqual([]);
    expect(rowOf(r.db)).toBeUndefined();
    expect(await r.store.accessFor('atlassian', T0 + 1, never)).toEqual({ word: 'service-signed-out' });
    expect(await r.store.signOut('atlassian')).toBe('none');
    r.db.close();
  });

  it('with a revoke, hands it the tokens read on the chain before any slot goes; a spent access token is none (final review M9)', async () => {
    const r = await signedIn();
    const seenHeld: unknown[] = [];
    expect(await r.store.signOut('atlassian', {
      now: T0 + 1,
      act: async (held) => { seenHeld.push(held); expect(serviceFiles(r.ccrcDir).length).toBeGreaterThan(0); },
    })).toBe('signed-out');
    expect(seenHeld).toEqual([{ refresh: { state: 'value', value: REFRESH_1 }, access: { state: 'value', value: ACCESS_1 } }]);
    expect(serviceFiles(r.ccrcDir)).toEqual([]);
    const spent = await signedIn();
    const late: unknown[] = [];
    await spent.store.signOut('atlassian', { now: T0 + HOUR, act: async (held) => { late.push(held.access); } });
    expect(late).toEqual([{ state: 'none' }]);
    r.db.close();
    spent.db.close();
  });

  it('with a revoke, a refresh racing the sign-out runs first and its rotated refresh token is the one handed over', async () => {
    const r = await signedIn();
    const h = heldRefresher();
    const racing = r.store.accessFor('atlassian', T0 + 1, h.fn, { refused: ACCESS_1 });
    const handed: string[] = [];
    const signing = r.store.signOut('atlassian', {
      now: T0 + 1, act: async (held) => { if (held.refresh.state === 'value') handed.push(held.refresh.value); },
    });
    h.resolve({ access: ACCESS_2, refresh: REFRESH_2, expiresAt: T0 + 2 * HOUR });
    expect(await racing).toEqual({ token: ACCESS_2 });
    expect(await signing).toBe('signed-out');
    expect(handed).toEqual([REFRESH_2]);
    r.db.close();
  });

  it('a revoke that throws still signs out', async () => {
    const r = await signedIn();
    expect(await r.store.signOut('atlassian', { now: T0 + 1, act: async () => { throw new Error('fixture: the revocation threw'); } })).toBe('signed-out');
    expect(serviceFiles(r.ccrcDir)).toEqual([]);
    r.db.close();
  });
});

describe('a forgotten client (review 4749 m1)', () => {
  it('saveTokens refuses it no-client, as it refuses a missing row: an exchange that read the client before a refresh forgot it stores nothing', async () => {
    const r = await signedIn();
    // A refresh past the access token's expiry, which the service answers by refusing the client: the store expires the sign-in
    // and forgets the client, on the service's chain.
    const refused = await r.store.accessFor('atlassian', T0 + 2 * HOUR, async () => 'client-refused');
    expect(refused).toEqual({ word: 'service-sign-in-expired' });
    expect(r.store.client('atlassian')).toEqual({ kind: 'absent' });
    // The exchange that read the client before that refresh now stores its tokens: refused, and nothing written.
    expect(await r.store.saveTokens('atlassian', { access: ACCESS_2, refresh: REFRESH_2, expiresAt: T0 + 3 * HOUR }, T0 + 2 * HOUR)).toBe('no-client');
    expect(rowOf(r.db)).toMatchObject({ state: 'expired', client_id: '' });
    expect(serviceFiles(r.ccrcDir)).toEqual([]);
    expect(r.store.view('atlassian').state).toBe('expired');
    r.db.close();
  });
});
