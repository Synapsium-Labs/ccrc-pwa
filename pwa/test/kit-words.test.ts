// The Kit place's words (Kit W1 B1; `kit/kitWords.ts`, ring L1). Every expectation is derived from the vocabulary lists, so a word
// added to a list without its label is red here, and no raw wire or refusal word can reach the screen.
import { describe, expect, it } from 'vitest';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles';
import { KIT_REFUSALS, type DriftRow, type KitPackage, type KitLayer } from '../../shared/kit';
import { KIT_DOOR_REFUSALS } from '../../shared/refusal';
import { ApiError } from '../src/lib/apiError';
import {
  DRIFT_STATE_LABEL, DRIFT_UNMEASURED_WORDS, KIT_WORDS as W, addChoicesOf, driftAnswerOf, driftSummary, hookWarningOf, kitAnswerOf,
  KIT_PART_NAMES, kitReadWords, kitRefusalText, layerRowsOf, layerSavedWords, partsLine, readKitDrift, readKitSeed, readKitStore, doorWordText, seedAnswerOf, seedEmptyMajorityWords, seedLeftOutLines, seedRoleLayersHeldLine, sortDriftRows, unmeasuredWords,
} from '../src/kit/kitWords';

const row = (over: Partial<DriftRow> = {}): DriftRow => ({
  sessionId: 's1', account: 'acct-a', project: 'project-a', role: 'worker', state: 'same', why: null,
  kit: [], loadsNow: [], missing: [], extra: [],
  homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 }, userSourceLoads: false, ...over,
});
const pkg = (over: Partial<KitPackage> = {}): KitPackage => ({
  name: 'pkg-a@market-a', version: '1.0.0', source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: ['skill-a'], agents: [], mcpServers: [], hookEvents: [] }, ...over,
});

describe('every wire word has a sentence', () => {
  it('each unmeasured reason, each kit-refused:<word> included, reads in words and never as the wire word', () => {
    const base = ['role-unmeasured', 'account-unmeasured', 'home-unread', 'account-not-in-census', 'not-seeded'];
    expect([...DRIFT_UNMEASURED_WORDS].sort()).toEqual([...base, ...KIT_REFUSALS.map((r) => `kit-refused:${r}`)].sort());
    for (const why of DRIFT_UNMEASURED_WORDS) {
      const text = unmeasuredWords(why);
      expect(text.length, why).toBeGreaterThan(10);
      expect(text, why).not.toContain(why);
      expect(text, why).not.toContain('kit-refused');
    }
  });

  it('each kit refusal has its own sentence, and no two share one', () => {
    const texts = KIT_REFUSALS.map((r) => unmeasuredWords(`kit-refused:${r}`));
    expect(new Set(texts).size).toBe(KIT_REFUSALS.length);
  });

  it('each door refusal word and each account-gate word reads as a sentence, never the word', () => {
    const gate = ['auth-off', 'insecure-origin', 'unauthenticated', 'unsupported', 'step-up-required', 'step-up-locked', 'bad-request', 'bad-project', 'write-failed'];
    for (const word of [...Object.keys(KIT_DOOR_REFUSALS), ...gate]) {
      const text = kitRefusalText(new ApiError(409, { ok: false, error: word }));
      expect(text.length, word).toBeGreaterThan(10);
      expect(text, word).not.toContain(word);
      expect(text, word).not.toBe(W.refusedGeneric);
    }
  });

  it('an unknown word, a body with no word and a non-ApiError read as the generic sentence, never the raw text', () => {
    expect(kitRefusalText(new ApiError(409, { ok: false, error: 'brand-new-word' }))).toBe(W.refusedGeneric);
    expect(kitRefusalText(new ApiError(500, 'oops'))).toBe(W.refusedGeneric);
    expect(kitRefusalText(new Error('boom: tcp reset'))).toBe(W.refusedGeneric);
    expect(W.refusedGeneric).not.toContain('brand-new-word');
  });

  it('every drift state has a label', () => {
    expect(Object.keys(DRIFT_STATE_LABEL).sort()).toEqual(['differs', 'same', 'unmeasured']);
  });
});

describe('the drift rows', () => {
  it('the summary says N of M sessions differ, K unmeasured', () => {
    const rows = [row({ sessionId: 'a', state: 'differs' }), row({ sessionId: 'b' }), row({ sessionId: 'c', state: 'unmeasured', why: 'home-unread' }), row({ sessionId: 'd', state: 'unmeasured', why: 'not-seeded' })];
    expect(driftSummary(rows)).toBe('1 of 4 sessions differ, 2 unmeasured');
    expect(driftSummary([])).toBe('0 of 0 sessions differ, 0 unmeasured');
    expect(driftSummary([row()])).toBe('0 of 1 sessions differ, 0 unmeasured');
  });

  it('the sort puts differing rows first, then unmeasured, then the rest, each by project, role, account and id', () => {
    const rows = [
      row({ sessionId: 'z', state: 'same' }),
      row({ sessionId: 'y', state: 'unmeasured', why: 'home-unread', account: null }),
      row({ sessionId: 'x', state: 'differs', project: 'project-b' }),
      row({ sessionId: 'w', state: 'differs', project: 'project-a' }),
    ];
    expect(sortDriftRows(rows).map((r) => r.sessionId)).toEqual(['w', 'x', 'y', 'z']);
    expect(rows.map((r) => r.sessionId)).toEqual(['z', 'y', 'x', 'w']);
  });
});

describe('the layers', () => {
  it('one row per role in FLEET_ROLE_NAMES order, a role with no stored layer empty, then the stored project layers sorted', () => {
    const layers: KitLayer[] = [
      { scope: 'project', key: 'project-b', packages: ['pkg-b@market-a'] },
      { scope: 'role', key: FLEET_ROLE_NAMES[1]!, packages: ['pkg-a@market-a'] },
      { scope: 'project', key: 'project-a', packages: [] },
    ];
    const rows = layerRowsOf(layers);
    expect(rows.slice(0, FLEET_ROLE_NAMES.length).map((r) => `${r.scope}:${r.key}`)).toEqual(FLEET_ROLE_NAMES.map((r) => `role:${r}`));
    expect(rows[1]!.packages).toEqual(['pkg-a@market-a']);
    expect(rows[0]!.packages).toEqual([]);
    expect(rows.slice(FLEET_ROLE_NAMES.length).map((r) => `${r.scope}:${r.key}`)).toEqual(['project:project-a', 'project:project-b']);
  });

  it('the add picker offers store packages not already in the layer, never ccrc, sorted', () => {
    const store = [pkg({ name: 'pkg-c@market-a' }), pkg({ name: 'ccrc' }), pkg({ name: 'pkg-a@market-a' }), pkg({ name: 'pkg-b@market-a' })];
    expect(addChoicesOf(store, ['pkg-b@market-a'])).toEqual(['pkg-a@market-a', 'pkg-c@market-a']);
  });

  it('a saved layer says Saved, and a widened one says the step-up was part of it', () => {
    expect(layerSavedWords({ ok: true, widened: false })).toEqual([W.saved]);
    expect(layerSavedWords({ ok: true, widened: true })).toEqual([W.saved]);
    expect(layerSavedWords('unreadable')).toEqual([]);
  });
});

describe('packages', () => {
  it('lists parts by name, and says none for a package with none', () => {
    expect(partsLine(pkg())).toBe('Skills: skill-a');
    expect(partsLine(pkg({ parts: { skills: [], agents: ['agent-a'], mcpServers: ['mcp-a'], hookEvents: [] } }))).toBe('Agents: agent-a; MCP servers: mcp-a');
    expect(partsLine(pkg({ parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } }))).toBe(W.noParts);
    expect(partsLine(pkg({ parts: 'unmeasured' }))).toBe(W.partsUnmeasured);
  });

  it('a hook gets a warning line, and unmeasured parts get one too, since they may conceal a hook', () => {
    expect(hookWarningOf(pkg())).toBeNull();
    const hooked = hookWarningOf(pkg({ parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['PreToolUse', 'Stop'] } }));
    expect(hooked).toContain('PreToolUse');
    expect(hooked).toContain('Stop');
    expect(hookWarningOf(pkg({ parts: 'unmeasured' }))).toBe(W.hookMayBeHidden);
  });
});

describe('the answers are read whole or not at all', () => {
  const store = { ok: true, seeded: true, seededAt: 5, packages: [pkg()], sources: [{ name: 'market-a', kind: 'github', location: 'org/market-a', trusted: true }], layers: [], events: [] };
  it('the store read', () => {
    expect(kitAnswerOf(store)?.packages).toHaveLength(1);
    expect(kitAnswerOf({ ...store, packages: 'x' })).toBeNull();
    expect(kitAnswerOf({ ...store, ok: false })).toBeNull();
    expect(kitAnswerOf(null)).toBeNull();
    expect(kitAnswerOf({ ...store, packages: [{ name: 1 }] })).toBeNull();
    // One off-shape field each: a source kind outside the list, a layer scope, a seededAt that is no time.
    expect(kitAnswerOf({ ...store, sources: [{ ...store.sources[0], kind: 'ftp' }] })).toBeNull();
    expect(kitAnswerOf({ ...store, layers: [{ scope: 'galaxy', key: 'k', packages: [] }] })).toBeNull();
    expect(kitAnswerOf({ ...store, seededAt: 'yesterday' })).toBeNull();
    expect(kitAnswerOf({ ...store, seeded: 'yes' })).toBeNull();
    expect(Object.keys(kitAnswerOf(store)!).sort()).toEqual(['layers', 'ok', 'packages', 'seeded', 'seededAt', 'sources']);
  });
  it('the drift read checks every field of a row it returns', () => {
    const full = { ...row(), kit: [{ name: 'pkg-a@market-a', version: '1', builtin: false }] };
    const ok = (r: unknown) => ({ ok: true, rows: [r], census: { homesRead: 2, homesUnread: 1 }, rolesAt: null });
    expect(driftAnswerOf(ok(full))?.rows[0]).toEqual(full);
    for (const bad of [
      { ...full, kit: 'x' }, { ...full, kit: [{ name: 'a' }] }, { ...full, loadsNow: [1] }, { ...full, missing: 'x' }, { ...full, extra: [null] },
      { ...full, homeOnly: undefined }, { ...full, homeOnly: { ...full.homeOnly, foreignHooks: -1 } },
      { ...full, homeOnly: { ...full.homeOnly, skills: 'x' } }, { ...full, userSourceLoads: 'no' }, { ...full, account: 7 }, { ...full, sessionId: 3 },
    ]) expect(driftAnswerOf(ok(bad)), JSON.stringify(bad)).toBeNull();
    expect(driftAnswerOf({ ...ok(full), rolesAt: 'x' })).toBeNull();
  });
  it('a drift reason this console does not list reads as none, so the row says the generic unmeasured sentence', () => {
    const got = driftAnswerOf({ ok: true, rows: [{ ...row({ state: 'unmeasured' }), why: 'a-newer-reason' }], census: { homesRead: 1, homesUnread: 0 }, rolesAt: null });
    expect(got?.rows[0]?.why).toBeNull();
    expect(unmeasuredWords(null)).toBe(unmeasuredWords('a-newer-reason'));
  });
  it('every read is an answer: a view, absent on a 404, a refused word, or unreadable; no status or raw word survives into the words', () => {
    const view = { ok: true, rows: [], census: { homesRead: 0, homesUnread: 0 }, rolesAt: null };
    expect(readKitDrift(200, view)).toEqual({ kind: 'view', view });
    expect(readKitDrift(200, { ok: true })).toEqual({ kind: 'unreadable' });
    expect(readKitDrift(200, null)).toEqual({ kind: 'unreadable' });
    expect(readKitDrift(404, { error: 'Not Found' })).toEqual({ kind: 'absent' });
    expect(readKitDrift(503, { ok: false, error: 'census-unreadable' })).toEqual({ kind: 'refused', word: 'census-unreadable' });
    expect(readKitSeed(409, { ok: false, error: 'no-homes-read' })).toEqual({ kind: 'refused', word: 'no-homes-read' });
    expect(readKitStore(500, 'oops')).toEqual({ kind: 'refused', word: null });
    expect(readKitSeed(200, { ok: true, seeded: 'maybe' })).toEqual({ kind: 'unreadable' });
    for (const [part, read] of [['drift', readKitDrift(503, { error: 'census-unreadable' })], ['seed', readKitSeed(503, { error: 'ccd-too-old' })], ['store', readKitStore(503, { error: 'store-unreadable' })]] as const) {
      const text = kitReadWords(part, read)!;
      expect(text).toContain(KIT_PART_NAMES[part]);
      expect(text).not.toMatch(/census-unreadable|ccd-too-old|store-unreadable|HTTP|503/);
    }
    expect(kitReadWords('drift', { kind: 'view', view })).toBeNull();
    expect(kitReadWords('drift', readKitDrift(404, null))).toContain('no kit read');
    expect(kitReadWords('drift', readKitDrift(200, null))).toContain('could not read');
    expect(kitReadWords('drift', { kind: 'no-answer' })).toContain('no answer');
  });
  it('the drift read', () => {
    const ok = { ok: true, rows: [row()], census: { homesRead: 2, homesUnread: 1 }, rolesAt: null };
    expect(driftAnswerOf(ok)?.census).toEqual({ homesRead: 2, homesUnread: 1 });
    expect(driftAnswerOf({ ...ok, rows: [{ ...row(), state: 'weird' }] })).toBeNull();
    expect(driftAnswerOf({ ...ok, census: null })).toBeNull();
  });
  it('the seed read: seeded, or a preview with its expectation and its held roles', () => {
    expect(seedAnswerOf({ ok: true, seeded: true })).toEqual({ ok: true, seeded: true });
    const plan = { homesRead: 3, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: ['pkg-a@market-a'], leftOut: [] };
    const preview = { ok: true, seeded: false, plan, expect: { homesRead: 3, homesUnread: 0, digest: 'a'.repeat(64) }, roleLayersHeld: ['worker'] };
    const got = seedAnswerOf(preview);
    expect(got?.seeded === false && got.roleLayersHeld).toEqual(['worker']);
    expect(seedAnswerOf({ ...preview, expect: { homesRead: 3 } })).toBeNull();
    expect(seedAnswerOf({ ...preview, roleLayersHeld: 'worker' })).toBeNull();
    expect(seedAnswerOf({ ...preview, plan: { ...plan, leftOut: [{ name: 'pkg-z', reason: 'who-knows' }] } })).toBeNull();
    expect(seedAnswerOf({ ...preview, plan: { ...plan, homesRead: -1 } })).toBeNull();
    expect(seedAnswerOf({ ...preview, seeded: 'maybe' })).toBeNull();
  });
  it('the seed part words: left-out packages with their reason, and the held roles', () => {
    expect(seedLeftOutLines([{ name: 'pkg-z@market-z', reason: 'untrusted-source' }])).toEqual(['pkg-z@market-z: its source is not trusted yet.']);
    expect(seedLeftOutLines([])).toEqual([]);
    expect(seedRoleLayersHeldLine([])).toBeNull();
    const line = seedRoleLayersHeldLine(['worker', 'reviewer']);
    expect(line).toContain('worker, reviewer');
    expect(line).toContain('does not run over stored role layers');
    expect(line).toContain('cannot remove a stored layer');
    expect(line).not.toMatch(/clear/i);
    expect(doorWordText('role-layers-exist')).not.toMatch(/clear/i);
    expect(doorWordText('role-layers-exist')).toContain('cannot remove a stored layer');
  });
  it('a package that names no marketplace says so, not that its source is untrusted', () => {
    expect(seedLeftOutLines([{ name: 'pkg-q', reason: 'untrusted-source' }])).toEqual(['pkg-q: the package names no marketplace.']);
    expect(seedLeftOutLines([{ name: 'pkg-q@', reason: 'untrusted-source' }])).toEqual(['pkg-q@: the package names no marketplace.']);
  });
  it('an empty majority reads by whether anything was left out', () => {
    const p = { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] };
    expect(seedEmptyMajorityWords(p)).toContain('No package is enabled in more than half');
    expect(seedEmptyMajorityWords({ ...p, leftOut: [{ name: 'a@b', reason: 'untrusted-source' }] })).toContain('is left out');
  });
});
