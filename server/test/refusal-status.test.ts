// D-5381 (audit ticket #547, ARCH-11a): one status per route refusal word, held in
// `shared/refusal.ts`'s `REFUSAL_STATUS`, consulted by the typed refuse
// helpers instead of a status argument; every word a route sends as a literal
// declared there; and a may-only-shrink ratchet on inline literal sends.
//
// Every scan below reads the SHIPPED source text under `server/src`, so the
// predicates are written here, in the test, and nowhere else.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyReply } from 'fastify';
import { ADVANCE_REJECT_STATUS, GENERIC_REFUSALS, HIERARCHY_ITEM_REFUSALS, LANDING_REFUSAL_STATUS, LINEAR_PROXY_REFUSALS, PAGE_MEMORY_REFUSALS, PROJECT_ADD_REFUSALS, REFUSAL_STATUS, ROUTE_REFUSALS, type RouteRefusal } from '../../shared/refusal.js';
import { CLAIM_REFUSALS } from '../../shared/box-token.js';
import { ACCOUNT_ROUTE_REFUSALS } from '../../shared/api.js';
import { LANDING_INFRASTRUCTURE_CODES, LANDING_MUTATION_CODES } from '../../shared/landingLine.js';
import { refuseRoute } from '../src/refuse.js';
import { addedLines, mergeBaseDiff, mergeBaseText, removedLines } from './mergeBase.js';
import { parsedFile } from './scan/symbols.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '..', 'src');

function sources(): { rel: string; text: string }[] {
  const out: { rel: string; text: string }[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts')) out.push({ rel: path.relative(SRC, p).split(path.sep).join('/'), text: readFileSync(p, 'utf8') });
    }
  };
  walk(SRC);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

/** Index just past the `close` that balances the `open` at `i`, skipping
 *  string and template literals; -1 when it never balances. */
function balanced(t: string, i: number, open: string, close: string): number {
  let depth = 0; let quote: string | null = null;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (quote) { if (c === '\\') { j++; continue; } if (c === quote) quote = null; continue; }
    if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return j + 1;
  }
  return -1;
}

/** One refusal send: `.code(S)` or `.status(S)`, any `.header(…)` chain, then
 *  `.send({ … })` whose object literal holds `ok: false` at any key position.
 *  `status` is the literal number, or null when `S` is computed; `word` is the
 *  first `error: '<literal>'` anywhere in the body, or null. */
interface Send { line: number; arg: string; status: number | null; word: string | null; body: string }

/** THE RATCHET'S PREDICATE (D-5381), widened on review: the bare
 *  `.code(N).send({ ok: false, error: '…'` regex missed header chains,
 *  `.status(N)` and an `error` key that is not second. */
function refusalSends(text: string): Send[] {
  const out: Send[] = [];
  for (const m of text.matchAll(/\.(?:code|status)\(/g)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    const argEnd = balanced(text, open, '(', ')');
    if (argEnd < 0) continue;
    let k = argEnd;
    for (;;) {
      const h = /^\s*\.header\(/.exec(text.slice(k, k + 200));
      if (!h) break;
      const end = balanced(text, k + h[0].length - 1, '(', ')');
      if (end < 0) break;
      k = end;
    }
    const s = /^\s*\.send\(\s*\{/.exec(text.slice(k, k + 200));
    if (!s) continue;
    const bodyAt = k + s[0].length - 1;
    const bodyEnd = balanced(text, bodyAt, '{', '}');
    if (bodyEnd < 0) continue;
    const body = text.slice(bodyAt, bodyEnd);
    if (!/\bok:\s*false\b/.test(body)) continue;
    const arg = text.slice(open + 1, argEnd - 1).trim();
    out.push({
      line: text.slice(0, m.index).split('\n').length,
      arg,
      status: /^\d{3}$/.test(arg) ? Number(arg) : null,
      word: /\berror:\s*'([^']+)'/.exec(body)?.[1] ?? null,
      body,
    });
  }
  return out;
}
/** A computed status that IS a table: the helpers' own one send each —
 *  `refuseRun`'s `RUN_REFUSAL_STATUS` (D-5384), `refuseAdvance`'s `ADVANCE_REJECT_STATUS` (ARCH-33) and `refuseReclaim`'s
 *  `RECLAIM_REFUSAL_STATUS` (programme lifecycle W2) included. */
const TABLE_STATUS = /^(?:(?:RUN_|RECLAIM_)?REFUSAL_STATUS|ADVANCE_REJECT_STATUS)\[/;
/** A `refuseRoute` call naming its word as a literal. */
const HELPER_WORD = /\brefuseRoute\(\s*reply\s*,\s*'([^']+)'/g;
/** A word a pure decider answers as `refused('<word>'` (`coord/route.ts`): the route sends it through `refuseRoute(reply, decision.refused, …)`. */
const DECIDER_WORD = /\brefused\('([^']+)'/g;

/** CEILINGS (D-5381), measured on landing day. A file's count may not rise
 *  above its ceiling; a count that falls prints "can lower to N" (a lowering
 *  is optional, so two PRs that each remove a send never race a baseline).
 *  What slack cannot absorb is caught on the change itself: the lines a
 *  branch ADDS may hold no literal-status refusal send (see the added-lines
 *  rule below). Counts every literal-status refusal send, whatever its
 *  body's key order or headers. */
const INLINE_SEND_PINS: Readonly<Record<string, number>> = {
  // ARCH-36 (#559): the archive door's two 502 `{stderr}` sends, MOVED from server.ts with the act (server.ts fell by five: those two, and the door's gate sends, now `refuseRoute` calls)
  'archiveAct.ts': 2,
  'auth/gate.ts': 2,
  // ARCH-20 (#546): the route door's 18 inline sends answer through `decideRoute`'s typed refusal and `refuseRoute`
  // ARCH-33 (D-6733): the advance route's gate refusals answer through refuseAdvance, so only its verifyDone and advance rejects stay inline
  // D-5384: the open route's 24 precondition, child-gate, openRun-conflict and hold-verb sends answer through refuseRoute/refuseRun
  // D-5298: requireAttribution's 5 through refuseRoute; path identity W1a's stored-id reject is a `refuseAdvance` row since ARCH-33
  'coord/routes.ts': 119,
  // ARCH-36 (#559): the archive door's gate and plan refusals answer through refuseRoute, its two 502 `{stderr}` sends moved to archiveAct.ts
  // D-5971 (#549, ARCH-11b): the eight 503 `registry-unmeasurable` sends answer through refuseRoute
  // D-5242: the swap route's three 409s (session-busy, status-unknown and the new hibernated) answer through refuseRoute
  // path identity W1a: its `readSessionRecord` `kind` switches' four literal 503s are refuseRoute calls since D-5971
  'server.ts': 118,
  // the rotate route's 501, a `RotateAnswer`; the claim door's oversized-body 413
  'token/routes.ts': 2,
};

/** Refusal sends whose status is computed and is not the table: ceilings
 *  like the literal ones, so a ternary status is no escape hatch. */
const COMPUTED_SEND_PINS: Readonly<Record<string, number>> = {
  'coord/routes.ts': 2,
  // path identity W1a: the four 503/404 ternaries became `kind` switches
  'server.ts': 2,
};

/** The measured disagreements with the table, each counted (D-5381).
 *  `registry-unmeasurable` left this list with D-5971 (#549, ARCH-11b): it has
 *  one status everywhere, the table's, held by its own scan below. */
const ALLOWED_SPLITS: readonly { file: string; word: string; status: number; count: number }[] = [
  // The lockout: `unauthenticated` with verdict `locked-out` and a retry-after header.
  { file: 'server.ts', word: 'unauthenticated', status: 429, count: 3 },
  // Fastify's own oversized-body 413, reshaped into the small claim body (spec 4.6).
  { file: 'token/routes.ts', word: 'bad-request', status: 413, count: 1 },
];
describe('REFUSAL_STATUS (D-5381)', () => {
  it('maps every route refusal word to exactly one HTTP error status', () => {
    expect(new Set(ROUTE_REFUSALS).size).toBe(ROUTE_REFUSALS.length);
    for (const w of ROUTE_REFUSALS) {
      const s = REFUSAL_STATUS[w];
      expect(Number.isInteger(s) && s >= 400 && s <= 599, `${w} → ${s}`).toBe(true);
    }
    // Spot rows the helpers' callers rely on — one per helper family.
    expect(REFUSAL_STATUS['stale-uuid']).toBe(403);         // mail
    expect(REFUSAL_STATUS['code-expired']).toBe(410);       // claim door
    expect(REFUSAL_STATUS['auto-needs-rollback-gate']).toBe(409);   // update
    expect(REFUSAL_STATUS['unknown-session']).toBe(404);    // generic
    expect(REFUSAL_STATUS['write-failed']).toBe(503);       // collect lane
    expect(REFUSAL_STATUS['sign-in-unarmed']).toBe(403);    // collect lane
  });

  it('holds every claim refusal (the claim door answers each one through the table)', () => {
    for (const w of CLAIM_REFUSALS) expect(ROUTE_REFUSALS).toContain(w);
  });

  it('every literal inline refusal still answers its word\'s status — the two measured splits excepted, counted', () => {
    const splits = new Map<string, number>();
    const wrong: string[] = [];
    for (const { rel, text } of sources()) {
      for (const { status, word } of refusalSends(text)) {
        if (status === null || word === null) continue;
        if (!(ROUTE_REFUSALS as string[]).includes(word)) { wrong.push(`${rel}: '${word}' is declared in no RouteRefusal`); continue; }
        if (REFUSAL_STATUS[word as RouteRefusal] === status) continue;
        const allowed = ALLOWED_SPLITS.find((a) => a.file === rel && a.word === word && a.status === status);
        if (allowed) { const k = `${rel}|${word}`; splits.set(k, (splits.get(k) ?? 0) + 1); continue; }
        wrong.push(`${rel}: '${word}' answered ${status}, the table says ${REFUSAL_STATUS[word as RouteRefusal]}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(Object.fromEntries(splits)).toEqual(Object.fromEntries(ALLOWED_SPLITS.map((a) => [`${a.file}|${a.word}`, a.count])));
  });

  it('every GenericRefusal is still sent by some route — a dead word leaves the list', () => {
    const sent = new Set<string>();
    for (const { text } of sources()) {
      for (const { word } of refusalSends(text)) if (word !== null) sent.add(word);
      for (const m of text.matchAll(HELPER_WORD)) sent.add(m[1]);
      for (const m of text.matchAll(DECIDER_WORD)) sent.add(m[1]);
    }
    expect(GENERIC_REFUSALS.filter((w) => !sent.has(w))).toEqual([]);
  });
});

/** ONE STATUS FOR `registry-unmeasurable` (D-5971, #549, ARCH-11b): server.ts
 *  answered it 503 while `coord/routes.ts` and the table answered 502, so a
 *  reader could not branch on the status. Every send of the word, in any file
 *  and in any shape, now answers the table's status: a literal-status send
 *  answers `REFUSAL_STATUS['registry-unmeasurable']`, a computed one IS the
 *  table, and no route passes the word with a status of its own.
 *
 *  LIMIT: the scan spots the word only as a quoted literal in the send body. A
 *  literal-status send whose word arrives through an identifier (say
 *  `error: r.kind` at 503) would slip past it; none exists today, and such a
 *  send belongs in refuseRoute, which the table governs. */
describe('registry-unmeasurable has one status (D-5971)', () => {
  const WORD = 'registry-unmeasurable';
  /** Every send whose body names the word, literal or computed. */
  const sendsOfWord = (text: string): Send[] =>
    refusalSends(text).filter((s) => s.word === WORD || new RegExp(`['"\`]${WORD}['"\`]`).test(s.body));
  /** THE PREDICATE: a send of the word whose status is neither the table's
   *  literal value nor the table itself. The live case below runs it too. */
  const offTable = (text: string): Send[] =>
    sendsOfWord(text).filter((s) => s.status !== REFUSAL_STATUS[WORD] && !(s.status === null && TABLE_STATUS.test(s.arg)));

  it('the table says 502', () => {
    expect(REFUSAL_STATUS[WORD]).toBe(502);
  });

  it('no send of registry-unmeasurable, in any file, answers a status other than the table\'s', () => {
    const wrong = sources().flatMap(({ rel, text }) => offTable(text).map((s) => `${rel}:${s.line}: .code(${s.arg})`));
    expect(wrong).toEqual([]);
  });

  it('server.ts answers it through refuseRoute, never inline', () => {
    const text = sources().find((s) => s.rel === 'server.ts')!.text;
    expect(sendsOfWord(text).map((s) => s.line)).toEqual([]);
    expect([...text.matchAll(/\brefuseRoute\(\s*reply\s*,\s*'registry-unmeasurable'/g)].length).toBeGreaterThanOrEqual(5); // ARCH-36 (#559): the archive door's three moved to `admitArchive`, whose word the route sends through refuseRoute
  });

  it('the scan is live — it catches a 503 send, a ternary, a header chain and any quote style of the word', () => {
    const sample = [
      "reply.code(503).send({ ok: false, error: 'registry-unmeasurable' });",
      "reply.code(x ? 503 : 404).send({ ok: false, error: x ? 'registry-unmeasurable' : 'unknown-session' });",
      "reply.code(503).header('retry-after', '1').send({ ok: false, error: 'registry-unmeasurable' });",
      "reply.code(502).send({ ok: false, error: 'registry-unmeasurable' });",
      "reply.code(REFUSAL_STATUS[code]).send({ ok: false, error: code, detail: 'registry-unmeasurable' });",
      'reply.code(503).send({ ok: false, error: "registry-unmeasurable" });',
      'reply.code(504).send({ ok: false, error: `registry-unmeasurable` });',
    ].join('\n');
    expect(offTable(sample).map((s) => s.line)).toEqual([1, 2, 3, 6, 7]);
  });
});

describe('the typed refuse helpers take no status (D-5381)', () => {
  const read = (rel: string): string => readFileSync(path.join(SRC, rel), 'utf8');

  it('no helper call passes a status, literal or computed', () => {
    const hits: string[] = [];
    for (const rel of ['token/routes.ts', 'update/routes.ts', 'coord/routes.ts']) {
      for (const m of read(rel).matchAll(/\b(refuse|collectRefuse)\(\s*reply\s*,\s*([^,)]+)/g)) {
        const arg = m[2].trim();
        if (/^\d/.test(arg) || /(^|\.)(status|code)$/.test(arg) || /\?/.test(arg)) hits.push(`${rel}: ${m[1]}(reply, ${arg}, …)`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('update/routes.ts\'s refusal builders carry no status of their own', () => {
    expect(read('update/routes.ts').match(/\bcode:\s*\d{3}\b/g) ?? []).toEqual([]);
  });

  it('the mail refuse still records the rejection before it answers', () => {
    const text = read('coord/routes.ts');
    const at = text.indexOf('const refuse = (');
    expect(at).toBeGreaterThan(-1);
    const body = text.slice(at, text.indexOf('};', at));
    expect(body).toMatch(/recordRejection\(\{ \.\.\.ctx, code, detail \}\)[\s\S]*REFUSAL_STATUS\[code\]/);
  });
});

describe('refuseRoute (D-5381)', () => {
  function fakeReply(): { reply: FastifyReply; sent: { code?: number; body?: unknown } } {
    const sent: { code?: number; body?: unknown } = {};
    const reply = {
      code(n: number) { sent.code = n; return reply; },
      send(b: unknown) { sent.body = b; return reply; },
    } as unknown as FastifyReply;
    return { reply, sent };
  }

  it('answers the table\'s status with the body an inline send wrote, key order included', () => {
    const { reply, sent } = fakeReply();
    refuseRoute(reply, 'unknown-session', { detail: 'x' });
    expect(sent.code).toBe(404);
    expect(JSON.stringify(sent.body)).toBe(JSON.stringify({ ok: false, error: 'unknown-session', detail: 'x' }));
    const bare = fakeReply();
    refuseRoute(bare.reply, 'not-configured');
    expect(bare.sent.code).toBe(501);
    expect(JSON.stringify(bare.sent.body)).toBe('{"ok":false,"error":"not-configured"}');
  });

  it('refuses a word outside RouteRefusal at compile time (typecheck-tests holds the directive)', () => {
    const { reply } = fakeReply();
    // @ts-expect-error — 'no-such-refusal' is not a RouteRefusal
    refuseRoute(reply, 'no-such-refusal');
    // @ts-expect-error — an extra may not overwrite the word
    refuseRoute(reply, 'gone', { error: 'internal' });
    expect(true).toBe(true);
  });
});

/** Ceiling check: every file's count is at most its ceiling (none: zero). Returns the
 *  files over, and the files whose count fell below (the "can lower to N" notes). */
function againstCeilings(counts: Record<string, number>, ceilings: Readonly<Record<string, number>>):
  { over: string[]; lower: string[] } {
  const over: string[] = []; const lower: string[] = [];
  for (const [rel, n] of Object.entries(counts)) {
    const cap = ceilings[rel] ?? 0;
    if (n > cap) over.push(`${rel}: ${n} sends, ceiling ${cap}`);
  }
  for (const [rel, cap] of Object.entries(ceilings)) {
    const n = counts[rel] ?? 0;
    if (n < cap) lower.push(`${rel} can lower to ${n}`);
  }
  return { over, lower };
}

/** An inline send that bypasses the typed helpers: literal status, or a computed one that is not the table. */
const isInline = (s: Send): boolean => s.status !== null || !TABLE_STATUS.test(s.arg);
/** A send's identity for cancelling: its status argument and its word, so a body edit still matches its old self. */
const sendKey = (s: Send): string => `.code(${s.arg}) ${s.word ?? '?'}`;

/** Inline refusal sends the diff NETS in: each send starting on an added line is cancelled against one
 *  starting on a removed line with the same status and word (any file), so an edit, a re-indent, a
 *  move between files or a wrap in a helper passes, and only a send with no removed twin is named. */
function addedInlineSends(diff: string, textOf: (rel: string) => string | null, baseTextOf: (rel: string) => string | null): string[] {
  const sendsOn = (text: string | null, lines: Set<number>): Send[] =>
    text === null ? [] : refusalSends(text).filter((s) => isInline(s) && lines.has(s.line));
  const inSrc = (f: string): boolean => f.startsWith('server/src/') && f.endsWith('.ts');
  const removedPool = new Map<string, number>();
  for (const [file, lines] of removedLines(diff)) {
    if (!inSrc(file)) continue;
    for (const s of sendsOn(baseTextOf(file), lines)) removedPool.set(sendKey(s), (removedPool.get(sendKey(s)) ?? 0) + 1);
  }
  const out: string[] = [];
  for (const [file, lines] of addedLines(diff)) {
    if (!inSrc(file)) continue;
    for (const s of sendsOn(textOf(file), lines)) {
      const k = sendKey(s); const left = removedPool.get(k) ?? 0;
      if (left > 0) { removedPool.set(k, left - 1); continue; }
      out.push(`${file} line ${s.line}: .code(${s.arg})`);
    }
  }
  return out;
}

describe('the inline-send ratchet (D-5381) — ceilings, and none added', () => {
  it('each file\'s count of inline refusal sends is at most its ceiling', () => {
    const counts: Record<string, number> = {};
    for (const { rel, text } of sources()) {
      const n = refusalSends(text).filter((s) => s.status !== null).length;
      if (n > 0) counts[rel] = n;
    }
    const { over, lower } = againstCeilings(counts, INLINE_SEND_PINS);
    for (const l of lower) console.warn(`refusal-status: ${l}`);
    expect(over, 'a count over its ceiling is a new inline send — use refuseRoute').toEqual([]);
  });

  it('each file\'s count of computed-status refusal sends (the table\'s own excepted) is at most its ceiling', () => {
    const counts: Record<string, number> = {};
    for (const { rel, text } of sources()) {
      const n = refusalSends(text).filter((s) => s.status === null && !TABLE_STATUS.test(s.arg)).length;
      if (n > 0) counts[rel] = n;
    }
    const { over, lower } = againstCeilings(counts, COMPUTED_SEND_PINS);
    for (const l of lower) console.warn(`refusal-status: ${l}`);
    expect(over, 'a computed status is still an inline send — use refuseRoute').toEqual([]);
  });

  it('the ceiling check fails a rise and a send in a file with no ceiling, and names a fall', () => {
    expect(againstCeilings({ 'a.ts': 3, 'b.ts': 1 }, { 'a.ts': 2 }).over).toEqual(['a.ts: 3 sends, ceiling 2', 'b.ts: 1 sends, ceiling 0']);
    expect(againstCeilings({ 'a.ts': 1 }, { 'a.ts': 2, 'c.ts': 1 }).lower).toEqual(['a.ts can lower to 1', 'c.ts can lower to 0']);
    expect(againstCeilings({ 'a.ts': 2 }, { 'a.ts': 2 })).toEqual({ over: [], lower: [] });
  });

  it('the added-lines rule fails a net-new send, literal or computed, and passes an edit, a re-indent, a move or a wrap', () => {
    const hdr = (f: string, g = f): string[] => [`--- a/${f}`, `+++ b/${g}`];
    const lit = (w: string, extra = ''): string => `reply.code(409).send({ ok: false, error: '${w}'${extra} });`;
    const none = (): null => null;
    // One literal-status send added.
    const text = ['const a = 1;', lit('gone'), 'const b = 2;'].join('\n');
    const add = [...hdr('server/src/x.ts'), '@@ -1,0 +2 @@', `+${lit('gone')}`].join('\n');
    expect(addedInlineSends(add, () => text, none)).toEqual(['server/src/x.ts line 2: .code(409)']);
    // The same send already on the base side (the diff touches another line) is slack, not an addition.
    const other = [...hdr('server/src/x.ts'), '@@ -3 +3 @@', '+const b = 2;'].join('\n');
    expect(addedInlineSends(other, () => text, none)).toEqual([]);
    // A computed status that is not the table is an addition too; a refuseRoute call and a table send are not.
    const comp = "reply.code(x ? 409 : 404).send({ ok: false, error: 'gone' });";
    const addComp = [...hdr('server/src/x.ts'), '@@ -0,0 +1 @@', `+${comp}`].join('\n');
    expect(addedInlineSends(addComp, () => comp, none)).toEqual(['server/src/x.ts line 1: .code(x ? 409 : 404)']);
    const ok = ["refuseRoute(reply, 'gone');", 'reply.code(REFUSAL_STATUS[e]).send({ ok: false, error: e });'].join('\n');
    const diff2 = [...hdr('server/src/y.ts'), '@@ -0,0 +1,2 @@'].join('\n');
    expect(addedInlineSends(diff2, () => ok, none)).toEqual([]);
    // An edited send (a body field added), a re-indented one and a wrapped one cancel against their removed selves.
    const before = ['function f() {', lit('gone'), '}'].join('\n');
    const edited = ['function f() {', lit('gone', ', detail: 1'), '}'].join('\n');
    const editDiff = [...hdr('server/src/x.ts'), '@@ -2 +2 @@', `-${lit('gone')}`, `+${lit('gone', ', detail: 1')}`].join('\n');
    expect(addedInlineSends(editDiff, () => edited, () => before)).toEqual([]);
    const wrapped = ['function f() {', '  if (c) {', '    ' + lit('gone'), '  }', '}'].join('\n');
    const wrapDiff = [...hdr('server/src/x.ts'), '@@ -2 +2,3 @@', `-${lit('gone')}`, '+  if (c) {', `+    ${lit('gone')}`, '+  }'].join('\n');
    expect(addedInlineSends(wrapDiff, () => wrapped, () => before)).toEqual([]);
    // A send moved between files cancels; a second copy of it does not.
    const moveDiff = [...hdr('server/src/a.ts'), '@@ -2 +1,0 @@', `-${lit('gone')}`, ...hdr('server/src/b.ts'), '@@ -0,0 +1 @@', `+${lit('gone')}`].join('\n');
    expect(addedInlineSends(moveDiff, () => lit('gone'), () => before)).toEqual([]);
    const copyDiff = [moveDiff, ...hdr('server/src/c.ts'), '@@ -0,0 +1 @@', `+${lit('gone')}`].join('\n');
    expect(addedInlineSends(copyDiff, () => lit('gone'), () => before)).toEqual(['server/src/c.ts line 1: .code(409)']);
  });

  it('the lines this branch adds hold no net-new inline refusal send', (ctx) => {
    const root = path.resolve(SRC, '..', '..');
    const diff = mergeBaseDiff(root, ['server/src']);
    if (diff === null) {
      console.warn('refusal-status: skipped the added-lines rule, no origin/main or merge-base in this checkout');
      ctx.skip();
      return;
    }
    const added = addedInlineSends(diff, (f) => { try { return readFileSync(path.join(root, f), 'utf8'); } catch { return null; } }, (f) => mergeBaseText(root, f));
    expect(added, 'an inline refusal send was added without a removed twin; answer it with refuseRoute (or the file\'s typed helper)').toEqual([]);
  });

  it('the predicate is live — it counts a send split across lines', () => {
    const sample = "return reply.code(404)\n  .send({\n    ok: false, error: 'gone' });";
    expect(refusalSends(sample).map((s) => [s.status, s.word])).toEqual([[404, 'gone']]);
  });

  it('the predicate is live — a header chain, `.status()`, a later `error` key and a computed status all count', () => {
    const sample = [
      "reply.code(400).header('x-a', 'b').send({ ok: false, error: 'brand-new-word' });",
      "reply.code(429).header('retry-after', String(n))\n  .header('x-b', 'c').send({ ok: false, error: 'unauthenticated', verdict: 'locked-out' });",
      "reply.status(418).send({ ok: false, error: 'unknown-session' });",
      "reply.code(400).send({ error: 'another-new-word', ok: false });",
      "reply.code(cond ? 400 : 409).send({ ok: false, error: 'x' });",
      "reply.code(200).send({ ok: true, error: 'not-a-refusal' });",
      "reply.code(REFUSAL_STATUS[error]).send({ ok: false, error });",
    ].join('\n');
    expect(refusalSends(sample).map((s) => [s.status, s.word])).toEqual([
      [400, 'brand-new-word'], [429, 'unauthenticated'], [418, 'unknown-session'], [400, 'another-new-word'],
      [null, 'x'], [null, null],
    ]);
    expect(refusalSends(sample).filter((s) => s.status === null && !TABLE_STATUS.test(s.arg)).length).toBe(1);
  });
});

describe('the Linear proxy\'s words (#1444, spec §6.8; plan task LK9)', () => {
  it('each is a route refusal at the status spec §6.8 gives it', () => {
    expect(Object.fromEntries(LINEAR_PROXY_REFUSALS.map((w) => [w, REFUSAL_STATUS[w]]))).toEqual({
      'bad-field': 400, 'team-unknown': 404, 'workspace-unknown': 404, 'name-unknown': 404, 'team-ambiguous': 409,
      'workspace-required': 409, 'name-ambiguous': 409, 'issue-moved': 409, 'policy-denied': 403, 'policy-unavailable': 503,
      'journal-unavailable': 503, 'linear-unauthorised': 502, 'linear-forbidden': 403, 'linear-invalid': 422, 'plan-owned': 409,
    });
    for (const w of LINEAR_PROXY_REFUSALS) expect(ROUTE_REFUSALS).toContain(w);
    // A typed vocabulary of its own, not GenericRefusals: the proxy sends them computed, through refuseRoute.
    for (const w of LINEAR_PROXY_REFUSALS) expect(GENERIC_REFUSALS as readonly string[]).not.toContain(w);
  });

  it('the proxy answers every refusal through refuseRoute: no inline send in linear/proxyRoutes.ts', () => {
    const file = path.join(SRC, 'linear', 'proxyRoutes.ts');
    expect(refusalSends(readFileSync(file, 'utf8'))).toEqual([]);
    expect(parsedFile(file).calls.filter((c) => c.name === 'refuseRoute').length, 'the scan sees no refusal at all').toBeGreaterThan(10);
  });
});

describe('the Settings add\'s word (#1444, spec §10.1; plan task LK11)', () => {
  it('workspace-exists is a route refusal at 409, a GenericRefusal the add sends as a literal', () => {
    expect(REFUSAL_STATUS['workspace-exists']).toBe(409);
    expect(GENERIC_REFUSALS as readonly string[]).toContain('workspace-exists');
    const routes = readFileSync(path.join(SRC, 'linear', 'routes.ts'), 'utf8');
    expect([...routes.matchAll(HELPER_WORD)].map((m) => m[1])).toContain('workspace-exists');
  });
});

describe('the project add\'s words (add-project spec 2026-11-04 §4)', () => {
  it('each is a route refusal at its chosen status, a typed group rather than GenericRefusals', () => {
    expect(Object.fromEntries(PROJECT_ADD_REFUSALS.map((w) => [w, REFUSAL_STATUS[w]])))
      .toEqual({ 'bad-source': 400, 'project-exists': 409, 'outcome-unknown': 502 });
    for (const w of PROJECT_ADD_REFUSALS) expect(GENERIC_REFUSALS as readonly string[]).not.toContain(w);
    // `outcome-unknown` is the account routes' word too (`ACCOUNT_ROUTE_REFUSALS`, `shared/api.ts`): one meaning, one row.
    expect(ACCOUNT_ROUTE_REFUSALS as readonly string[]).toContain('outcome-unknown');
    // The two words it reuses keep their one row elsewhere in the table.
    expect([REFUSAL_STATUS['bad-request'], REFUSAL_STATUS['bad-project'], REFUSAL_STATUS.unsupported]).toEqual([400, 400, 501]);
  });
});

describe("the landing line's words (landing order wave 5f, shared contract §5)", () => {
  const INFRA = ['landing-journal-unavailable', 'landing-journal-unreadable', 'landing-journal-invalid', 'landing-journal-missing',
    'landing-journal-cursor', 'landing-journal-changed', 'landing-journal-durability', 'landing-journal-append', 'landing-db-unavailable',
    'landing-db-apply', 'landing-db-commit', 'landing-fenced', 'landing-projection-unreadable'] as const;
  const MUTATION: Record<string, number> = { 'landing-entry-exists': 409, 'landing-entry-missing': 404, 'landing-after-missing': 409,
    'landing-after-cross-project': 409, 'landing-cycle': 409, 'landing-dependencies-unreadable': 503, 'landing-recovery-unresolved': 409,
    'landing-identity-conflict': 409, 'landing-id-overflow': 409, 'landing-sequence-overflow': 409,
    // The operator's doors (landing order wave 5j-b, D-9049): CHOSEN, not measured, new words.
    'landing-entry-terminal': 409, 'landing-entry-moved': 409, 'landing-project-unknown': 404, 'landing-record-unparseable': 500 };
  it('every infrastructure word is 503 and each mutation word has its one status, in one submap', () => {
    for (const w of INFRA) expect(LANDING_REFUSAL_STATUS[w], w).toBe(503);
    for (const [w, status] of Object.entries(MUTATION)) expect(LANDING_REFUSAL_STATUS[w as keyof typeof LANDING_REFUSAL_STATUS], w).toBe(status);
    expect(Object.keys(LANDING_REFUSAL_STATUS).sort()).toEqual([...INFRA, ...Object.keys(MUTATION)].sort());
    // the L0 runtime lists (wire totality) name exactly the submap's words, each family on its own side
    expect([...LANDING_INFRASTRUCTURE_CODES].sort()).toEqual([...INFRA].sort());
    expect([...LANDING_MUTATION_CODES].sort()).toEqual(Object.keys(MUTATION).sort());
  });
  it('the submap is spread into both status tables, with the same status', () => {
    for (const [w, status] of Object.entries(LANDING_REFUSAL_STATUS)) {
      expect(REFUSAL_STATUS[w as RouteRefusal], w).toBe(status);
      expect(ADVANCE_REJECT_STATUS[w as keyof typeof ADVANCE_REJECT_STATUS], w).toBe(status);
    }
    expect(ROUTE_REFUSALS).toEqual(expect.arrayContaining(Object.keys(LANDING_REFUSAL_STATUS) as RouteRefusal[]));
  });
  it('refuseRoute answers a landing word at its status and keeps recovery, mayApply and invalid beside it', () => {
    const sent: { code?: number; body?: unknown } = {};
    const reply = { code: (n: number) => { sent.code = n; return reply; }, send: (b: unknown) => { sent.body = b; return reply; } };
    refuseRoute(reply as unknown as FastifyReply, 'landing-db-commit', { recovery: 'replay', mayApply: true });
    expect(sent).toEqual({ code: 503, body: { ok: false, error: 'landing-db-commit', recovery: 'replay', mayApply: true } });
    refuseRoute(reply as unknown as FastifyReply, 'landing-journal-invalid', { recovery: 'replay', invalid: { reason: 'torn', record: 2 } });
    expect(sent.body).toEqual({ ok: false, error: 'landing-journal-invalid', recovery: 'replay', invalid: { reason: 'torn', record: 2 } });
  });
});

// D-8736 (review 2394 A-7): Hand on a drift item with no usable Linear owner is refused, a state of the world.
describe('the hierarchy item acts\' own word (D-8736)', () => {
  it('no-linear-owner is a RouteRefusal with status 409, and refuseRoute answers it so', () => {
    expect(HIERARCHY_ITEM_REFUSALS.noLinearOwner).toBe('no-linear-owner');
    expect(ROUTE_REFUSALS).toContain(HIERARCHY_ITEM_REFUSALS.noLinearOwner);
    expect(REFUSAL_STATUS[HIERARCHY_ITEM_REFUSALS.noLinearOwner]).toBe(409);
    const sent: { code?: number; body?: unknown } = {};
    const reply = { code: (n: number) => { sent.code = n; return reply; }, send: (b: unknown) => { sent.body = b; return reply; } };
    refuseRoute(reply as unknown as FastifyReply, HIERARCHY_ITEM_REFUSALS.noLinearOwner);
    expect(sent).toEqual({ code: 409, body: { ok: false, error: 'no-linear-owner' } });
  });
});

// Pages that remember (Docs interactive pages, plan M1.4 and M1.5): the doors' own words, declared once in
// `PAGE_MEMORY_REFUSALS`, each at its chosen status and spread into the one table.
describe('page memory\'s words (Docs interactive pages M1)', () => {
  it('bad-batch is 400, folder-unmeasured 503 and no-memory-here 409, each a route refusal and none a generic one', () => {
    expect(PAGE_MEMORY_REFUSALS).toEqual({ 'bad-batch': 400, 'folder-unmeasured': 503, 'no-memory-here': 409 });
    for (const [w, status] of Object.entries(PAGE_MEMORY_REFUSALS)) {
      expect(REFUSAL_STATUS[w as RouteRefusal], w).toBe(status);
      expect(ROUTE_REFUSALS, w).toContain(w);
      expect(GENERIC_REFUSALS as readonly string[], w).not.toContain(w);
    }
  });
});
