// The Kit place's words (Kit W1 B1; `kit/kitWords.ts`, ring L1). Every expectation is derived from the vocabulary lists, so a word
// added to a list without its label is red here, and no raw wire or refusal word can reach the screen.
import { describe, expect, expectTypeOf, it } from 'vitest';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles';
import { KIT_REFUSALS, KIT_SOURCE_KINDS, type DriftRow, type KitPackage, type KitLayer, type KitSource, type KitStoreAnswer, type KitSeedAnswer } from '../../shared/kit';
import { KIT_DOOR_REFUSALS, type KitDoorRefusal } from '../../shared/refusal';
import { ApiError } from '../src/lib/apiError';
import {
  DOOR_REFUSAL_WORDS, DRIFT_STATE_LABEL, DRIFT_UNMEASURED_WORDS, KIT_WORDS as W, SOURCE_KIND_LABEL, addChoicesOf, driftAnswerOf, driftLabelOf, driftRoleWords, driftSummary,
  hookWarningOf, homeOnlyLinesOf, kitAnswerOf, KIT_PART_NAMES, kitReadWords, kitRefusalText, layerNoticesOf, layerRowsOf, layerSavedWords, partsLine, readKitDrift,
  readKitSeed, readKitStore, doorWordText, roleRowWords, seedAnswerOf, seedEmptyMajorityWords, seedLeftOutLines, seedPartOf, seedRoleLayersHeldLine, sortDriftRows,
  trustNoticeOf, unmeasuredWords, heldRolesOf, sourceNameWords, pinLineOf, KIT_LAUNCH_WORD_TEXT, KIT_PIN_CHECK_TEXT,
  ccrcPackageLineOf, launchLineOf, gatewayLineOf,
} from '../src/kit/kitWords';
import { CCRC_PACKAGE_STATES, KIT_LAUNCH_WORDS, type KitPin, type KitPinView } from '../../shared/kit';

const row = (over: Partial<DriftRow> = {}): DriftRow => ({
  sessionId: 's1', account: 'acct-a', project: 'project-a', role: 'worker', state: 'same', why: null,
  kit: [], loadsNow: [], missing: [], extra: [],
  homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 }, userSourceLoads: false, ccrcPackage: 'read', ...over,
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

  // M6: the door map is typed over the kit doors' own words, so a refusal word without a sentence is a compile error (`tsc`).
  it('the door words map is keyed by every kit door refusal: a word added without a sentence does not compile', () => {
    expectTypeOf<KitDoorRefusal>().toExtend<keyof typeof DOOR_REFUSAL_WORDS>();
    expectTypeOf<string>().not.toExtend<keyof typeof DOOR_REFUSAL_WORDS>();
    for (const word of Object.keys(KIT_DOOR_REFUSALS)) expect(Object.hasOwn(DOOR_REFUSAL_WORDS, word), word).toBe(true);
  });

  // M5: no raw wire word: a source's kind and a drift row's unmeasured role go through words.
  it('each source kind has a label that is not the wire word, and the unmeasured role reads in words', () => {
    expect(Object.keys(SOURCE_KIND_LABEL).sort()).toEqual([...KIT_SOURCE_KINDS].sort());
    for (const k of KIT_SOURCE_KINDS) { expect(SOURCE_KIND_LABEL[k], k).not.toBe(k); expect(SOURCE_KIND_LABEL[k].length).toBeGreaterThan(2); }
    expect(driftRoleWords('unmeasured')).toBe('role not measured');
    expect(driftRoleWords('unmeasured')).not.toContain('unmeasured');
    expect(driftRoleWords('worker')).toBe('worker');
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

describe('the pin line (Kit W2)', () => {
  const PIN: KitPin = { mode: 'shadow', role: 'reviewer', digest: 'ab12cd34ef56'.padEnd(64, '0'),
    entries: [{ name: 'ccrc', version: 'builtin', builtin: true }, { name: 'pkg-a@market-a', version: '1.0.0', builtin: false }, { name: 'pkg-b@market-a', version: '2.0.0', builtin: false }],
    ccrcVersion: '0123456789ab', at: 1, record: 'ok', recordDetail: null };
  const pinned = (over: Partial<KitPin> = {}, check: Extract<KitPinView, { state: 'pinned' }>['check'] = 'holds'): KitPinView => ({ state: 'pinned', pin: { ...PIN, ...over }, check });

  it('no pin, or none, draws no line', () => {
    expect(pinLineOf(undefined)).toBeNull();
    expect(pinLineOf({ state: 'none' })).toBeNull();
  });
  it('a pin that holds and launched clean is quiet: mode, package count and the first 12 of its digest', () => {
    expect(pinLineOf(pinned())).toEqual({ text: 'Pinned (shadow) · 3 packages · ab12cd34ef56', tone: 'quiet' });
    expect(pinLineOf(pinned({ entries: [PIN.entries[0]!], mode: 'live' }))).toEqual({ text: 'Pinned (live) · 1 package · ab12cd34ef56', tone: 'quiet' });
  });
  it('every launch word has its sentence, a missing package names itself, and each warns', () => {
    for (const w of KIT_LAUNCH_WORDS) expect(KIT_LAUNCH_WORD_TEXT[w], w).toMatch(/\w/);
    expect(pinLineOf(pinned({ record: 'package-absent', recordDetail: 'pkg-a@market-a' })))
      .toEqual({ text: 'Pinned (shadow): a package is not on the fleet box (pkg-a@market-a)', tone: 'warn' });
    expect(pinLineOf(pinned({ record: 'lane-env-unreadable' }))).toEqual({ text: 'Pinned (shadow): its lane\'s settings could not be read', tone: 'warn' });
  });
  it('a check that does not hold warns, before any launch word, and no wire word reaches the screen raw', () => {
    for (const c of ['digest-differs', 'route-differs', 'route-absent', 'route-unmeasured'] as const) {
      const line = pinLineOf(pinned({ record: 'package-absent', recordDetail: 'x' }, c))!;
      expect(line).toEqual({ text: `Pinned (shadow): ${KIT_PIN_CHECK_TEXT[c]}`, tone: 'warn' });
      expect(line.text).not.toContain(c);
    }
    expect(pinLineOf(pinned({}, 'route-differs'))!.text).toBe('Pinned (shadow): The pinned kit differs from the kit it was minted with');
  });
  it('an unreadable pin says so with its detail', () => {
    expect(pinLineOf({ state: 'unreadable', detail: 'the pin on the fleet box is not of its grammar' }))
      .toEqual({ text: 'Pin could not be read: the pin on the fleet box is not of its grammar', tone: 'warn' });
  });
  it('the drift answer keeps a pin it can read, and drops one it cannot (an older server sends none)', () => {
    const answer = (pin: unknown) => ({ ok: true, census: { homesRead: 1, homesUnread: 0 }, rolesAt: null, rows: [{ ...row(), ...(pin === undefined ? {} : { pin }) }] });
    expect(driftAnswerOf(answer(pinned()))!.rows[0]!.pin).toEqual(pinned());
    expect(driftAnswerOf(answer({ state: 'pinned', pin: { ...PIN, digest: 'x' }, check: 'holds' }))!.rows[0]).not.toHaveProperty('pin');
    expect(driftAnswerOf(answer(undefined))!.rows[0]).not.toHaveProperty('pin');
  });
});

describe('the launch line (Kit W2 fix round 1, review 4464 F2)', () => {
  it('a pin that composes, or a row with no launch, draws no line', () => {
    expect(launchLineOf(undefined)).toBeNull();
    expect(launchLineOf({ state: 'composes' })).toBeNull();
  });
  it('a refused launch says so in words, with ccd\'s word as its sentence and a package named in brackets, and warns', () => {
    expect(launchLineOf({ state: 'refused', word: 'package-absent:pkg-b' })).toEqual({ text: 'Its launch is refused: a package is not on the fleet box (pkg-b)', tone: 'warn' });
    expect(launchLineOf({ state: 'refused', word: 'kit-pin-mismatch' })).toEqual({ text: 'Its launch is refused: its pin no longer matches the kit it was minted with', tone: 'warn' });
    expect(launchLineOf({ state: 'refused', word: 'kit-pin-unreadable' })!.text).toBe('Its launch is refused: the pin that holds its kit could not be read');
  });
  it('every launch word reads in words under a refusal, never raw', () => {
    for (const w of KIT_LAUNCH_WORDS) {
      const line = launchLineOf({ state: 'refused', word: w })!;
      expect(line.text, w).toMatch(/^Its launch is refused: \w/);
      expect(line.text).not.toContain(w);
    }
  });
  it('a word this console does not list reads generically, never raw', () => {
    expect(launchLineOf({ state: 'refused', word: 'a-newer-word' })).toEqual({ text: 'Its launch is refused: for a reason this console does not list', tone: 'warn' });
  });
  it('an unmeasured launch says it could not be measured, and warns', () => {
    expect(launchLineOf({ state: 'unmeasured' })).toEqual({
      text: 'Whether its pin can launch could not be measured: the kit it was minted with could not be read', tone: 'warn' });
  });
  it('the drift answer keeps a launch it can read, and drops one it cannot (an older server sends none)', () => {
    const answer = (launch: unknown) => ({ ok: true, census: { homesRead: 1, homesUnread: 0 }, rolesAt: null, rows: [{ ...row(), ...(launch === undefined ? {} : { launch }) }] });
    expect(driftAnswerOf(answer({ state: 'refused', word: 'kit-pin-mismatch' }))!.rows[0]!.launch).toEqual({ state: 'refused', word: 'kit-pin-mismatch' });
    expect(driftAnswerOf(answer({ state: 'unmeasured' }))!.rows[0]!.launch).toEqual({ state: 'unmeasured' });
    expect(driftAnswerOf(answer({ state: 'refused' }))!.rows[0]).not.toHaveProperty('launch');
    expect(driftAnswerOf(answer({ state: 'maybe' }))!.rows[0]).not.toHaveProperty('launch');
    expect(driftAnswerOf(answer(undefined))!.rows[0]).not.toHaveProperty('launch');
  });
});

describe('the ccrc package line (review 4421 F4)', () => {
  it('each state that is not read maps to exactly its line, and read to none', () => {
    expect(ccrcPackageLineOf('absent')).toBe('ccrc\'s own skills are not told apart: their package is not installed on the fleet box.');
    expect(ccrcPackageLineOf('unreadable')).toBe('ccrc\'s own skills are not told apart: their package could not be read on the fleet box.');
    expect(ccrcPackageLineOf('unmeasured')).toBe('ccrc\'s own skills are not told apart: the fleet box did not report their package.');
    expect(ccrcPackageLineOf('read')).toBeNull();
    expect(ccrcPackageLineOf(undefined)).toBeNull();
  });
  it('every state of the wire list has its line or is read, and no raw wire word reaches the text', () => {
    for (const s of CCRC_PACKAGE_STATES) {
      const line = ccrcPackageLineOf(s);
      if (s === 'read') { expect(line).toBeNull(); continue; }
      expect(line, s).not.toBeNull();
      expect(line!).not.toContain(s);
      expect(line!).toMatch(/^[^.]+\.$/);
    }
  });
  it('the drift answer reads the field: a known word stays, an absent or unknown one is unmeasured', () => {
    const answer = (extra: Record<string, unknown>) => ({ ok: true, census: { homesRead: 1, homesUnread: 0 }, rolesAt: null, rows: [{ ...row(), ...extra }] });
    expect(driftAnswerOf(answer({ ccrcPackage: 'unreadable' }))!.rows[0]!.ccrcPackage).toBe('unreadable');
    expect(driftAnswerOf(answer({ ccrcPackage: 'read' }))!.rows[0]!.ccrcPackage).toBe('read');
    expect(driftAnswerOf(answer({ ccrcPackage: undefined }))!.rows[0]!.ccrcPackage).toBe('unmeasured');
    expect(driftAnswerOf(answer({ ccrcPackage: 'a-newer-word' }))!.rows[0]!.ccrcPackage).toBe('unmeasured');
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

  const trustedA: KitSource = { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true };
  const untrustedB: KitSource = { name: 'market-b', kind: 'git', location: '', trusted: false };
  const noName: KitSource = { name: '', kind: 'other', location: '', trusted: false };

  it('the add picker offers store packages not already in the layer, never ccrc, sorted', () => {
    const store = [pkg({ name: 'pkg-c@market-a' }), pkg({ name: 'ccrc' }), pkg({ name: 'pkg-a@market-a' }), pkg({ name: 'pkg-b@market-a' })];
    expect(addChoicesOf(store, ['pkg-b@market-a'], [trustedA]).map((c) => c.name)).toEqual(['ccrc-linear', 'pkg-a@market-a', 'pkg-c@market-a']);
  });

  // Task 10: a gateway service's package is built in, so the picker offers it beside the store's, marked, and once.
  it('the picker offers each gateway service package, labelled "gateway service", unless the layer holds it, and once if the store holds a row of its name', () => {
    const svc = addChoicesOf([], [], [trustedA]);
    expect(svc).toEqual([{ name: 'ccrc-linear', label: 'ccrc-linear (gateway service)' }]);
    expect(addChoicesOf([], ['ccrc-linear'], [trustedA])).toEqual([]);
    expect(addChoicesOf([pkg({ name: 'ccrc-linear' })], [], [trustedA]).map((c) => c.label)).toEqual(['ccrc-linear (gateway service)']);
  });

  // F4: an untrusted package is marked in the picker, and a package that names no marketplace is never offered.
  it('the picker marks a package of an untrusted source and never offers one whose key names no marketplace', () => {
    const store = [pkg({ name: 'pkg-a@market-a' }), pkg({ name: 'pkg-b@market-b', source: 'market-b' }), pkg({ name: 'pkg-q', source: '' }), pkg({ name: 'pkg-u@market-u', source: 'market-u' })];
    const choices = addChoicesOf(store, [], [trustedA, untrustedB, noName]);
    expect(choices.map((c) => c.name)).toEqual(['ccrc-linear', 'pkg-a@market-a', 'pkg-b@market-b', 'pkg-u@market-u']);
    expect(choices[1]!.label).toBe('pkg-a@market-a');
    expect(choices[2]!.label).toContain('not trusted');
    expect(choices[3]!.label, 'a source the store does not list is not trusted').toContain('not trusted');
  });

  it('one sentence marks an untrusted package and points at the source\'s Trust control; a nameless source says it cannot be trusted here', () => {
    expect(trustNoticeOf(pkg({ source: 'market-a' }), [trustedA])).toBeNull();
    const n = trustNoticeOf(pkg({ name: 'pkg-b@market-b', source: 'market-b' }), [trustedA, untrustedB])!;
    expect(n).toContain('market-b');
    expect(n).toContain('Trust');
    expect(n.match(/\./g)).toHaveLength(1);
    const none = trustNoticeOf(pkg({ name: 'pkg-q', source: '' }), [noName])!;
    expect(none).toContain('no marketplace');
    expect(none).not.toContain('press Trust');
    expect(layerNoticesOf(['pkg-a@market-a', 'pkg-b@market-b', 'gone'], [pkg(), pkg({ name: 'pkg-b@market-b', source: 'market-b' })], [trustedA, untrustedB]))
      .toEqual([{ name: 'pkg-b@market-b', text: n }]);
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
    expect(seedLeftOutLines([{ name: 'pkg-z@market-z', reason: 'untrusted-source' }], [pkg({ name: 'pkg-z@market-z', source: 'market-z' })])).toEqual(['pkg-z@market-z: its source is not trusted yet.']);
    expect(seedLeftOutLines([], [])).toEqual([]);
    expect(seedRoleLayersHeldLine([])).toBeNull();
    const line = seedRoleLayersHeldLine(['worker', 'reviewer']);
    expect(line).toContain('worker, reviewer');
    expect(line).toContain('does not run over stored role layers');
    expect(line).toContain('cannot remove a stored layer');
    expect(line).not.toMatch(/clear/i);
    expect(doorWordText('role-layers-exist')).not.toMatch(/clear/i);
    expect(doorWordText('role-layers-exist')).toContain('cannot remove a stored layer');
  });
  // M8: the preview's own `packages[].source === ''` decides, not a copy of the seed's key rule.
  it('a package whose preview source is empty says it names no marketplace; one with a source never does, whatever its key looks like', () => {
    const q = pkg({ name: 'pkg-q', source: '' });
    expect(seedLeftOutLines([{ name: 'pkg-q', reason: 'untrusted-source' }], [q])).toEqual(['pkg-q: the package names no marketplace.']);
    expect(seedLeftOutLines([{ name: 'odd@', reason: 'untrusted-source' }], [pkg({ name: 'odd@', source: 'market-x' })])).toEqual(['odd@: its source is not trusted yet.']);
    expect(seedLeftOutLines([{ name: 'pkg-z@market-z', reason: 'untrusted-source' }], [pkg({ name: 'pkg-z@market-z', source: '' })])).toEqual(['pkg-z@market-z: the package names no marketplace.']);
  });

  // M7: a drift row draws its home-only names, and a row with some never reads plain "Same".
  it('home-only names are lines, and a same row that carries some does not read Same', () => {
    const plain = row();
    expect(homeOnlyLinesOf(plain)).toEqual([]);
    expect(driftLabelOf(plain)).toBe('Same');
    const own = row({ homeOnly: { skills: ['skill-h'], agents: ['agent-h', 'agent-i'], mcpServers: ['mcp-h'], foreignHooks: 2 } });
    const lines = homeOnlyLinesOf(own);
    expect(lines).toHaveLength(4);
    expect(lines.join('|')).toContain('skill-h');
    expect(lines.join('|')).toContain('agent-h, agent-i');
    expect(lines.join('|')).toContain('mcp-h');
    expect(lines.join('|')).toMatch(/2 hooks/);
    expect(homeOnlyLinesOf(row({ homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 1 } }))).toHaveLength(1);
    expect(driftLabelOf(own)).not.toBe('Same');
    expect(driftLabelOf(own)).toContain('own');
    expect(driftLabelOf(row({ state: 'differs', homeOnly: own.homeOnly }))).toBe('Differs');
    expect(driftLabelOf(row({ state: 'unmeasured' }))).toBe('Unmeasured');
    expect(homeOnlyLinesOf(row({ state: 'unmeasured', why: 'home-unread', homeOnly: own.homeOnly })), 'an unmeasured row answers no lines').toEqual([]);
  });

  // M3: the held role says the held sentence.
  it('a role row says the held sentence when its role is held, and the seed-first one otherwise', () => {
    expect(roleRowWords('worker', ['worker'])).toContain('already stored');
    expect(roleRowWords('worker', ['worker'])).not.toContain('Apply the seed first');
    expect(roleRowWords('worker', [])).toBe(W.rolesFromSeed);
  });

  // A4: with any role layer held Apply is disabled for the whole store, so every role row says the held sentence.
  it('with any role held, every role row says the held store\'s sentence', () => {
    expect(roleRowWords('reviewer', ['reviewer'])).toBe(W.roleHeld);
    const other = roleRowWords('worker', ['reviewer', 'plain']);
    expect(other).toContain('stored for reviewer, plain');
    expect(other).not.toContain('Apply the seed first');
    expect(other).not.toBe(W.roleHeld);
    expect(other).not.toContain('A layer for this role');
  });

  it('the held set is the preview\'s when it is in hand, else the stored role layers while unseeded, else none', () => {
    const layers: KitLayer[] = [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }, { scope: 'project', key: 'project-a', packages: [] }];
    expect(heldRolesOf(['reviewer'], layers, false)).toEqual(['reviewer']);
    expect(heldRolesOf([], layers, false), 'a preview that holds nothing wins over the stored layers').toEqual([]);
    expect(heldRolesOf(null, layers, false)).toEqual(['worker']);
    expect(heldRolesOf(null, layers, true)).toEqual([]);
  });

  // A6: the unnamed-source predicate lives here.
  it('a source with no name says so, and a named one is its name', () => {
    expect(sourceNameWords('')).toBe(W.unnamedSource);
    expect(sourceNameWords('market-a')).toBe('market-a');
  });

  // M9: whether the Seed part shows is decided here, from the two reads.
  it('the Seed part: shown for a preview or a failed seed read of an unseeded or unread store, a words-only note when seeded, hidden while reading', () => {
    const storeView = (seeded: boolean) => ({ kind: 'view', view: { ok: true, seeded, seededAt: null, packages: [], sources: [], layers: [] } as KitStoreAnswer }) as const;
    const seedView = (seeded: boolean) => ({ kind: 'view', view: (seeded ? { ok: true, seeded: true } : { ok: true, seeded: false, plan: {}, expect: {}, roleLayersHeld: [] }) as KitSeedAnswer }) as const;
    const failed = { kind: 'refused', word: 'ccd-too-old' } as const;
    expect(seedPartOf(storeView(false), seedView(false))).toBe('show');
    expect(seedPartOf(storeView(true), seedView(true))).toBe('seeded');
    expect(seedPartOf(storeView(true), failed)).toBe('seeded');
    expect(seedPartOf(storeView(false), null), 'unseeded store, preview in flight').toBe('show');
    expect(seedPartOf(storeView(false), failed)).toBe('show');
    expect(seedPartOf(failed, failed), 'both reads failed: the seed failure is said').toBe('show');
    expect(seedPartOf(null, null)).toBe('hidden');
    expect(seedPartOf(failed, null)).toBe('hidden');
    expect(seedPartOf(null, seedView(false))).toBe('show');
  });
  it('an empty majority reads by whether anything was left out', () => {
    const p = { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] };
    expect(seedEmptyMajorityWords(p)).toContain('No package is enabled in more than half');
    expect(seedEmptyMajorityWords({ ...p, leftOut: [{ name: 'a@b', reason: 'untrusted-source' }] })).toContain('is left out');
  });
});

describe('the gateway record line (Kit W4)', () => {
  const NOW = new Date(2026, 11, 2, 12, 0, 0);
  const SINCE = new Date(2026, 11, 2, 9, 5, 0).getTime();
  const r = (outcome: string, lane: 'live' | 'shadow' = 'shadow') => ({ at: 1, launch: { kind: 'fleet' as const, id: 'launch-a' }, service: 'service-a', tool: 'tool-a', lane, outcome });

  it('absent record draws nothing', () => {
    expect(gatewayLineOf(undefined, NOW)).toBeNull();
  });

  it('an empty ring says so, and claims no start time it does not have', () => {
    expect(gatewayLineOf({ counts: { live: {}, shadow: {} }, last: [], since: SINCE }, NOW)).toBe('Gateway: no call recorded yet (a restart empties the record)');
  });

  it('shadow: sums the counts, says would pass, lists refusals most frequent first, at most three', () => {
    const last = [r('a-word'), r('b-word'), r('b-word'), r('c-word'), r('pass'), r('d-word'), r('b-word')];
    expect(gatewayLineOf({ counts: { live: {}, shadow: { pass: 4, 'a-word': 1, 'b-word': 3, 'c-word': 1, 'd-word': 1 } }, last, since: SINCE }, NOW))
      .toBe('Gateway (shadow): 10 calls since 09:05, 4 would pass; last refusals: b-word ×3, a-word ×1, c-word ×1');
  });

  it('live with no refusals says passed and leaves the refusals out', () => {
    expect(gatewayLineOf({ counts: { live: { pass: 1 }, shadow: {} }, last: [r('pass', 'live')], since: SINCE }, NOW)).toBe('Gateway (live): 1 call since 09:05, 1 passed');
  });

  it('after a flip to live, the line counts the live lane only: shadow would-passes never read as passed (review 4650 m2)', () => {
    const last = [r('bad-field', 'live'), r('pass', 'live'), r('pass'), r('a-word'), r('pass')];
    expect(gatewayLineOf({ counts: { live: { pass: 1, 'bad-field': 1 }, shadow: { pass: 5, 'a-word': 1 } }, last, since: SINCE }, NOW))
      .toBe('Gateway (live): 2 calls since 09:05, 1 passed; last refusals: bad-field ×1');
  });

  it('a count with no pass key reads as zero passed', () => {
    expect(gatewayLineOf({ counts: { live: {}, shadow: { 'a-word': 2 } }, last: [r('a-word')], since: SINCE }, NOW)).toContain(', 0 would pass; last refusals: a-word ×1');
  });

  it('kitAnswerOf keeps a readable record and drops an unreadable one', () => {
    const body = { ok: true, seeded: true, seededAt: null, packages: [], sources: [], layers: [] };
    const g = { counts: { live: {}, shadow: { pass: 1 } }, last: [r('pass')], since: 5 };
    expect(kitAnswerOf({ ...body, gateway: g })?.gateway).toEqual(g);
    expect(kitAnswerOf({ ...body, gateway: { counts: 'x' } })?.gateway).toBeUndefined();
    // Counts not kept per lane are not this record's shape: no line rather than a mixed one.
    expect(kitAnswerOf({ ...body, gateway: { ...g, counts: { pass: 1 } } })?.gateway).toBeUndefined();
    expect(kitAnswerOf(body)?.gateway).toBeUndefined();
  });
});
