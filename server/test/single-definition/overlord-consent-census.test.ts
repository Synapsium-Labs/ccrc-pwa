// The start consent and its actor have one writer each (Overlord spec §3.2.1, C83 to C87; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Task 14). Four censuses over `server/src`, each with a CONTROL
// that plants a violation and sees it:
//   (a) the consent actor is minted only by the consent adapter (`auth/attributionIdentity.ts`): its mark and its lane's subject
//       are spelled nowhere else, and one file under `server/src` calls the identity port's `consent()`: the start lane's pass
//       (`coord/overlordStartPass.ts`, auto-start PR 3 Task 8), which acts under the actor it mints;
//   (b) the consent's writers (`setConsent`, `requestTryAgain`, `applyConsentRestoreInTx`) and the start lane's
//       (`recordLaneBoot`, `armLaneUnderConsent…`, `liftStops…`) are called only from their own store, the `CoordStore` facade
//       that wraps them, and the one composer each (the Overlord door module, Confirm the restore, the boot, the start lane's
//       pass);
//   (c) every handler in the Overlord door module that calls a consent writer asks the account gate first, none of those
//       routes is in the gate's EXEMPT table, and the module never reads the box token: no box-token route and no
//       session-callable route writes the consent or starts the lane;
//   (d) SQL that writes `overlord_consent` sits only in `overlordConsentStore.ts`, and SQL that writes `overlord_autostart`
//       only in `overlordAutoStartStore.ts`.
// The census keys on writer NAMES, not on imports: several modules import the consent's READ (`consentRead`,
// `autoStartRowRead`), which is open to any reader. KNOWN WIDTH: a writer renamed on import, or an identity port held under a
// name that does not end in `identity`, is outside (a); the refusals suite pins the lane-arm and coordinator doors by text too.
import { describe, it, expect, afterAll } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { mkTmp, removeTmpFixtures } from '../tmpHelpers.js';
import path from 'node:path';
import { ALL, ccrcRoot, rel } from './helpers.js';
import { parseSource, type ParsedFile } from '../scan/parse.js';
import { parsedFile, sqlStatementsInFile } from '../scan/symbols.js';
import { EXEMPT } from '../../src/auth/gate.js';

afterAll(() => removeTmpFixtures());

const SERVER_SRC = ALL.map(rel).filter((f) => f.startsWith('server/src/'));
const ADAPTER = 'server/src/auth/attributionIdentity.ts';
const DOORS = 'server/src/coord/overlordRoutes.ts';
const PASS = 'server/src/coord/overlordStartPass.ts';

// ── (a) the actor's one minter ────────────────────────────────────────────────────────────────────────────────────────────
const MARK = /\bCONSENT_MINTED\b|\bCONSENT_LANE\b|['"`]overlord-start['"`]/;
/** Code text with line and block comments removed, so a sentence ABOUT the mark is never counted as spelling it. */
const code = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const spellsMark = (text: string): boolean => MARK.test(code(text));
/** A call of the identity port's `consent()`: the callee ends in `identity.consent` (any case), `?.` included. */
const identityConsentCalls = (p: ParsedFile): number =>
  p.calls.filter((c) => c.name === 'consent' && /identity\??\.consent$/i.test(c.callee)).length;

describe('(a) the consent actor is minted only by the consent adapter', () => {
  it('the mark and the lane\'s subject are spelled only in attributionIdentity.ts', () => {
    const holders = SERVER_SRC.filter((f) => spellsMark(readFileSync(path.join(ccrcRoot, f), 'utf8')));
    expect(holders).toEqual([ADAPTER]);
  });

  it('one file under server/src calls the identity port\'s consent(), once: the start lane\'s pass (PR 3, Task 8)', () => {
    const callers = Object.fromEntries(SERVER_SRC.flatMap((f) => { const n = identityConsentCalls(parsedFile(f)); return n > 0 ? [[f, n] as const] : []; }));
    expect(callers).toEqual({ [PASS]: 1 });
  });

  it('CONTROL: a planted mint and a planted call are seen; a comment or the board\'s reader is not', () => {
    expect(spellsMark("const a = serverActorOf('overlord-start');")).toBe(true);
    expect(spellsMark('CONSENT_MINTED.set(a, k);')).toBe(true);
    expect(spellsMark("// serverActorOf('overlord-start') is the adapter's\nconst x = 1;")).toBe(false);
    const planted = 'server/src/planted.ts';
    expect(identityConsentCalls(parseSource('const a = deps.identity.consent();', planted))).toBe(1);
    expect(identityConsentCalls(parseSource('const a = callerIdentity?.consent();', planted))).toBe(1);
    expect(identityConsentCalls(parseSource('const x = r.consent();', planted))).toBe(0);
  });
});

// ── (b) the writers' callers ──────────────────────────────────────────────────────────────────────────────────────────────
const CONSENT_WRITERS = ['setConsent', 'requestTryAgain', 'applyConsentRestoreInTx'];
const LANE_WRITERS = ['recordLaneBoot', 'armLaneUnderConsent', 'armLaneUnderConsentInTx', 'liftStops', 'liftStopsInTx'];
const CONSENT_WRITER_HOMES = [
  'server/src/coord/overlordConsentStore.ts', 'server/src/coord/overlordRestoreState.ts', DOORS, 'server/src/coord/store.ts',
];
/** The lane's writers' homes: its store, the facade, the boot (`recordLaneBoot`), the Overlord doors (Retire's lift, PR 3 Task 7)
 *  and the start lane's pass (the arm under the consent, PR 3 Task 8). */
const LANE_WRITER_HOMES = ['server/src/coord/overlordAutoStartStore.ts', 'server/src/coord/store.ts', 'server/src/index.ts', DOORS, PASS];
/** Files that call (or define, as a method or a function) any of `names`. */
const callers = (files: readonly string[], names: readonly string[], parse: (f: string) => ParsedFile): string[] =>
  files.filter((f) => {
    const p = parse(f);
    return p.calls.some((c) => c.name !== null && names.includes(c.name))
      || p.symbols.some((s) => names.includes(s.name));
  }).sort();

describe('(b) the consent and the start lane each have their writers\' homes, and no other caller', () => {
  it('the consent\'s writers are named only in their store, the facade, Confirm the restore and the Overlord doors', () => {
    expect(callers(SERVER_SRC, CONSENT_WRITERS, parsedFile)).toEqual([...CONSENT_WRITER_HOMES].sort());
  });

  it('the start lane\'s writers are named only in their store, the facade, the boot, the Overlord doors and the pass', () => {
    expect(callers(SERVER_SRC, LANE_WRITERS, parsedFile)).toEqual([...LANE_WRITER_HOMES].sort());
  });

  it('CONTROL: a planted caller of each family is counted; a pwa-style local named the same outside server/src is not scanned', () => {
    const src: Record<string, string> = {
      'server/src/coord/routes.ts': 'coord.setConsent(j, { write, actor, at });',
      'server/src/continuity/quizRoutes.ts': 'coord.armLaneUnderConsent({ lane, actor, at });',
    };
    const parse = (f: string): ParsedFile => parseSource(src[f] ?? '', f);
    expect(callers(Object.keys(src), CONSENT_WRITERS, parse)).toEqual(['server/src/coord/routes.ts']);
    expect(callers(Object.keys(src), LANE_WRITERS, parse)).toEqual(['server/src/continuity/quizRoutes.ts']);
    expect(SERVER_SRC.some((f) => !f.startsWith('server/src/'))).toBe(false);
  });
});

// ── (c) the doors that write it ───────────────────────────────────────────────────────────────────────────────────────────
const ROUTE = /\bapp\.(get|post|put|delete|patch)\(\s*'([^']+)'/g;
const WRITER_CALL = /\bcoord\.(setConsent|requestTryAgain)\(/g;
interface Door { method: string; route: string; gatedFirst: boolean }
/** Each consent-writer call in `text`, with the route registration it sits under and whether `deps.gate(` is asked between
 *  that registration and the call. */
const writerDoors = (text: string): Door[] => {
  const routes = [...text.matchAll(ROUTE)].map((m) => ({ at: m.index, method: m[1]!.toUpperCase(), route: m[2]! }));
  return [...text.matchAll(WRITER_CALL)].map((w) => {
    const r = routes.filter((x) => x.at < w.index).at(-1);
    if (r === undefined) return { method: '?', route: '?', gatedFirst: false };
    return { method: r.method, route: r.route, gatedFirst: text.slice(r.at, w.index).includes('deps.gate(') };
  });
};
const BOX_TOKEN = /requireMailToken|checkMailToken|x-ccrc-mail-token/;

describe('(c) only session-gated Overlord doors write the consent; no box-token route does', () => {
  const text = readFileSync(path.join(ccrcRoot, DOORS), 'utf8');
  const doors = writerDoors(text);

  it('every consent-writer call sits under a route that asks the account gate first', () => {
    expect(doors.map((d) => `${d.method} ${d.route}`).sort()).toEqual([
      'DELETE /api/overlord/designate', 'POST /api/overlord/auto-start', 'POST /api/overlord/auto-start',
      // Start now records the consent once its body is made (auto-start PR 4, D-9429), behind the same account gate's step-up.
      'POST /api/overlord/designate',
    ]);
    expect(doors.filter((d) => !d.gatedFirst)).toEqual([]);
  });

  it('none of those routes is in the gate\'s EXEMPT table, and the Overlord door module never reads the box token', () => {
    expect(doors.filter((d) => EXEMPT.has(`${d.method} ${d.route}`))).toEqual([]);
    expect(BOX_TOKEN.test(code(text))).toBe(false);
  });

  it('CONTROL: an ungated writer, a writer outside a route and a box-token read are each seen', () => {
    const ungated = "app.post('/api/x', async (req, reply) => {\n  const r = coord.setConsent(j, w);\n});";
    expect(writerDoors(ungated)).toEqual([{ method: 'POST', route: '/api/x', gatedFirst: false }]);
    const gated = "app.post('/api/x', async (req, reply) => {\n  const g = deps.gate(req, reply, {});\n  coord.requestTryAgain(i);\n});";
    expect(writerDoors(gated)).toEqual([{ method: 'POST', route: '/api/x', gatedFirst: true }]);
    expect(writerDoors('coord.setConsent(j, w);')).toEqual([{ method: '?', route: '?', gatedFirst: false }]);
    expect(BOX_TOKEN.test(code('if (!requireMailToken(req, reply)) return;'))).toBe(true);
    expect(EXEMPT.has('GET /health')).toBe(true);
  });

  // Start now's consent write sits in a closure, `startNowConsentOf`, which the route-by-position scan above credits to the
  // designate door by where it is written. So the closure's callers are pinned too (review of #4358): one call, inside
  // `designate(` (the door's body, after the account gate's step-up), and none from any other route.
  const startNowCalls = (src: string): { inDesignate: number; elsewhere: number } => {
    const from = src.indexOf('async function designate(');
    const to = src.indexOf('function startNowConsentOf(');
    let inDesignate = 0; let elsewhere = 0;
    for (const m of src.matchAll(/(?<!function )\bstartNowConsentOf\(/g)) {
      if (from !== -1 && to !== -1 && m.index > from && m.index < to) inDesignate += 1; else elsewhere += 1;
    }
    return { inDesignate, elsewhere };
  };
  it('Start now\'s consent writer is called once, from the designate door\'s body, and from nowhere else', () => {
    expect(startNowCalls(code(text))).toEqual({ inDesignate: 1, elsewhere: 0 });
  });
  it('CONTROL: a call from another route is seen', () => {
    const planted = "async function designate(r) {\n  startNowConsentOf(a, b, c);\n}\nfunction startNowConsentOf(a, b, c) {}\n"
      + "app.post('/api/x', async () => { startNowConsentOf(a, b, c); });";
    expect(startNowCalls(planted)).toEqual({ inDesignate: 1, elsewhere: 1 });
  });
});

// ── (d) one SQL writer module per table ───────────────────────────────────────────────────────────────────────────────────
const WRITE_VERBS = new Set(['INSERT', 'REPLACE', 'UPDATE', 'DELETE']);
const OWNER: Record<string, string> = {
  overlord_consent: 'server/src/coord/overlordConsentStore.ts',
  overlord_autostart: 'server/src/coord/overlordAutoStartStore.ts',
};
/** `table -> files` holding a statement that writes it, from each file's statement list. */
const sqlWriters = (files: readonly string[], statementsOf: (f: string) => { verb: string; table: string | null }[]): Record<string, string[]> => {
  const out: Record<string, string[]> = { overlord_consent: [], overlord_autostart: [] };
  for (const f of files) {
    for (const s of statementsOf(f)) {
      if (s.table !== null && s.table in out && WRITE_VERBS.has(s.verb) && !out[s.table]!.includes(f)) out[s.table]!.push(f);
    }
  }
  return out;
};

describe('(d) overlord_consent and overlord_autostart each have one SQL writer module', () => {
  it('each table is written by its own store alone', () => {
    const w = sqlWriters(SERVER_SRC, sqlStatementsInFile);
    expect(w.overlord_consent).toEqual([OWNER.overlord_consent]);
    expect(w.overlord_autostart).toEqual([OWNER.overlord_autostart]);
  });

  it('CONTROL: a planted UPDATE and a planted DELETE elsewhere are seen; a SELECT is not', () => {
    const planted: Record<string, string> = {
      'server/src/coord/planted-a.ts': "db.prepare('UPDATE overlord_consent SET state = ? WHERE id = 1').run('on');",
      'server/src/coord/planted-b.ts': "db.prepare('DELETE FROM overlord_autostart').run();",
      'server/src/coord/planted-c.ts': "db.prepare('SELECT state FROM overlord_consent WHERE id = 1').get();",
    };
    // Planted as fixture files and read through the same classifier the census uses (`sqlStatementsInFile`).
    const dir = mkTmp('ccrc-consent-census-');
    const onDisk = (f: string): string => path.join(dir, path.basename(f));
    for (const [f, t] of Object.entries(planted)) writeFileSync(onDisk(f), t);
    const w = sqlWriters(Object.keys(planted), (f) => sqlStatementsInFile(onDisk(f)));
    expect(w.overlord_consent).toEqual(['server/src/coord/planted-a.ts']);
    expect(w.overlord_autostart).toEqual(['server/src/coord/planted-b.ts']);
  });
});
