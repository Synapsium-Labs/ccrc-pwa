// `hookReportOf`'s oracle and mutant set (Overlord W1 door process B1, plan `w1-door-process.md` Task 7 Step 4; its Global
// Constraints' "Mutation floors"). The cases are written ONCE here, as suite cases over a module: `continuity-hook-reports.test.ts`
// runs them against the real module, and `mutation-floors.test.ts` against each textual mutant. The mutants: each kind's
// check dropped (one per field), the length bounds loosened, the unknown-kind refusal removed.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { MutantSet, SuiteCase } from './mutate.js';
import { AGENT_TYPE_MAX, DOOR_TOOL_PREFIX, REPORT_MODEL_MAX } from '../../../shared/continuity-reports.js';
import { REPLY_ANSWERS_MAX, REPLY_CARRIES_MAX, REPLY_REPORT_MAX_BYTES } from '../../../shared/operatorMessages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export type HookReportsModule = typeof import('../../src/continuity/hookReports.js');

const KEY = 'ab'.repeat(32);
const W = { kind: 'witness', key: KEY, tool: 'mcp__door__card', agentId: 'agent-1', at: 5 };
const RS = { kind: 'reader-start', agentId: 'agent-1', agentType: 'reader', at: 5 };
const RP = { kind: 'reader-stop', agentId: 'agent-1', at: 5 };
const MS = { kind: 'model-switch', how: 'switched', from: 'model-a', to: 'model-b', at: 5 };
const PU = { kind: 'picked-up', messageId: 12, at: 5 };
/** The reply report (Overlord W1 chat, PR B): a fixture text, never one that looks like a secret. */
const RE_UUID = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0';
const RE = { kind: 'reply', entryUuid: RE_UUID, turnAt: 7, text: 'Done: project-a is green.', truncated: false, droppedBefore: null,
  answers: [3, 9], answersCut: false, opener: 'prompt', carries: [] as string[], at: 8 };
/** A second entry key, for a launching turn's reply (chat B carries, shape B). */
const RE_LAUNCH = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
/** Collaboration G's three kinds (design 2026-12-01 §2.2, §6.2, §6.3). */
const DN = { kind: 'deny', arm: 'forbidden-call', tool: 'Bash', rule: 'prune', at: 5 };
const LP = { kind: 'loop', fp: '0123456789abcdef', n: 3, source: 'deny', tool: 'Bash', firstAt: 2, lastAt: 4, at: 5 };
const TE = { kind: 'turn-end', word: 'text', text: 'Done: the suite is green.', truncated: false, stopAt: 4, tools: 3, plumb: 1, toolsCut: false, sinceAt: null, at: 5 };

export function hookReportCases(m: HookReportsModule): Record<string, SuiteCase> {
  const f = (b: Record<string, unknown>): string | null => { const v = m.hookReportOf(b); return v.ok ? null : v.field; };
  const each = (b: Record<string, unknown>, key: string, vals: unknown[], want: string): void => {
    for (const x of vals) expect(f({ ...b, [key]: x }), `${key}=${String(x)}`).toBe(want);
  };
  return {
    'each kind\'s good body is accepted, optional fields read null': () => {
      for (const b of [W, RS, RP, { kind: 'readers-clear', at: 5 }, MS, PU]) expect(m.hookReportOf(b)).toEqual({ ok: true, report: b });
      expect(m.hookReportOf({ kind: 'witness', key: KEY, tool: 'mcp__door__card', at: 0 })).toEqual({ ok: true, report: { kind: 'witness', key: KEY, tool: 'mcp__door__card', agentId: null, at: 0 } });
      expect(m.hookReportOf({ kind: 'model-switch', how: 'typed-refused', at: 0 })).toEqual({ ok: true, report: { kind: 'model-switch', how: 'typed-refused', from: null, to: null, at: 0 } });
      expect(m.hookReportOf({ kind: 'reader-start', agentId: 'a', at: 0 })).toEqual({ ok: true, report: { kind: 'reader-start', agentId: 'a', agentType: null, at: 0 } });
    },
    'an unknown or missing kind is refused': () => { each({ at: 1 }, 'kind', ['nope', 7, null, undefined, '__proto__', 'toString'], 'kind'); },
    'a witness key that is not 64 lowercase hex': () => { each(W, 'key', ['AB'.repeat(32), 'a'.repeat(63), 'a'.repeat(65), 5, null, `${KEY}\n`], 'key'); },
    'a witness tool outside the door prefix and name grammar': () => {
      each(W, 'tool', ['card', 'mcp__door__', 'mcp__door__Card', 'mcp__door__1a', `mcp__door__${'a'.repeat(65)}`, 'mcp__other__card', 7, 'mcp__door__a-b', `${'x'.repeat(DOOR_TOOL_PREFIX.length)}card`], 'tool');
      expect(f({ ...W, tool: `mcp__door__${'a'.repeat(64)}` })).toBeNull();
    },
    'a witness agent id outside the roster shape': () => { each(W, 'agentId', ['a b', '', 'a'.repeat(65), 'a/b', 7], 'agentId'); },
    'a reader start: agent id and type': () => {
      each(RS, 'agentId', ['a.b', '', undefined, 7, 'a'.repeat(65)], 'agentId');
      each(RS, 'agentType', ['a'.repeat(AGENT_TYPE_MAX + 1), '', 'a\nb', 7], 'agentType');
      expect(f({ ...RS, agentType: 'a'.repeat(AGENT_TYPE_MAX) })).toBeNull();
    },
    'a reader stop: agent id': () => { each(RP, 'agentId', ['a.b', '', undefined, 7, 'a'.repeat(65)], 'agentId'); },
    'a model switch: how, from and to': () => {
      each(MS, 'how', ['other', 7, null, undefined], 'how');
      each(MS, 'from', ['a'.repeat(REPORT_MODEL_MAX + 1), 5, '', 'a\u0000b'], 'from');
      each(MS, 'to', ['a'.repeat(REPORT_MODEL_MAX + 1), 5, '', 'a\u0007b'], 'to');
      expect(f({ ...MS, from: 'a'.repeat(REPORT_MODEL_MAX) })).toBeNull();
    },
    'a picked-up messageId that is not a positive safe integer': () => {
      each(PU, 'messageId', [1.5, 0, -1, '12', null, undefined, Number.MAX_SAFE_INTEGER + 2, NaN], 'messageId');
    },
    'an `at` that is not a non-negative safe integer, for every kind': () => {
      for (const b of [W, RS, RP, { kind: 'readers-clear', at: 5 }, MS, PU, RE, DN, LP, TE]) each(b, 'at', [-1, 1.5, '5', null, undefined, Number.MAX_SAFE_INTEGER + 2], 'at');
      expect(f({ ...PU, at: 0 })).toBeNull();
    },
    // Collaboration G: deny, loop and turn-end.
    'a deny: the good body, an absent rule reads null, and no other key is kept': () => {
      expect(m.hookReportOf(DN)).toEqual({ ok: true, report: DN });
      expect(m.hookReportOf({ ...DN, rule: undefined })).toEqual({ ok: true, report: { ...DN, rule: null } });
      expect(m.hookReportOf({ ...DN, command: 'git worktree prune' })).toEqual({ ok: true, report: DN });
    },
    'a deny: arm, tool and rule': () => {
      each(DN, 'arm', ['no-such-arm', 7, null, undefined, 'toString'], 'arm');
      each(DN, 'tool', ['', 'x'.repeat(129), 'a\nb', 7, null, undefined], 'tool');
      expect(f({ ...DN, tool: 'x'.repeat(128) })).toBeNull();
      each(DN, 'rule', ['Prune', 'a b', '', 'x'.repeat(41), 7], 'rule');
      expect(f({ ...DN, rule: 'x'.repeat(40) })).toBeNull();
    },
    'a loop: the good body, and n from 2': () => {
      expect(m.hookReportOf(LP)).toEqual({ ok: true, report: LP });
      expect(f({ ...LP, n: 2 })).toBeNull();
      expect(f({ ...LP, firstAt: 4 })).toBeNull();
    },
    'a loop: fp, n, source, tool and the two times': () => {
      each(LP, 'fp', ['0123456789ABCDEF', '0123', '0123456789abcdef0', 7, null], 'fp');
      each(LP, 'n', [1, 0, -1, 2.5, '3', null], 'n');
      each(LP, 'source', ['other', 7, null], 'source');
      each(LP, 'tool', ['', 'x'.repeat(129), null], 'tool');
      each(LP, 'firstAt', [-1, 1.5, null], 'firstAt');
      each(LP, 'lastAt', [-1, 1.5, null, 1], 'lastAt');
    },
    'a turn-end: the good body, and the optional fields read null or false': () => {
      expect(m.hookReportOf(TE)).toEqual({ ok: true, report: TE });
      expect(m.hookReportOf({ kind: 'turn-end', word: 'start-not-in-tail', stopAt: 4, at: 5 }))
        .toEqual({ ok: true, report: { kind: 'turn-end', word: 'start-not-in-tail', text: null, truncated: false, stopAt: 4, tools: null, plumb: null, toolsCut: false, sinceAt: null, at: 5 } });
      expect(m.hookReportOf({ ...TE, truncated: undefined })).toEqual({ ok: true, report: TE });
      expect(m.hookReportOf({ ...TE, toolsCut: undefined })).toEqual({ ok: true, report: TE });
      expect(f({ ...TE, text: 'é'.repeat(8192) })).toBeNull();
    },
    'a turn-end: word, stopAt, text, truncated and the counts': () => {
      each(TE, 'word', ['empty', 7, null], 'word');
      each(TE, 'stopAt', [-1, 1.5, '4', null], 'stopAt');
      each(TE, 'text', ['', null, 7, `${'é'.repeat(8192)}a`], 'text');
      each({ ...TE, word: 'no-text' }, 'text', ['x'], 'text');
      each(TE, 'truncated', ['yes', 0], 'truncated');
      each(TE, 'tools', [-1, 1.5, '3'], 'tools');
      each(TE, 'plumb', [-1, 1.5, '1'], 'plumb');
      expect(f({ ...TE, tools: null, plumb: null })).toBeNull();
      const unmeasured = { ...TE, word: 'start-not-in-tail', text: null, tools: null, plumb: null };
      expect(f(unmeasured)).toBeNull();
      each(unmeasured, 'tools', [0, 3], 'tools');
      each(unmeasured, 'plumb', [0], 'tools');
    },
    'a turn-end: counts cut at the hook\'s budget say so, and a cut needs counts (review 4958 F1)': () => {
      expect(m.hookReportOf({ ...TE, toolsCut: true })).toEqual({ ok: true, report: { ...TE, toolsCut: true } });
      each(TE, 'toolsCut', ['yes', 1, 0], 'toolsCut');
      each({ ...TE, word: 'start-not-in-tail', text: null, tools: null, plumb: null }, 'toolsCut', [true], 'toolsCut');
    },
    // The previous Stop's stamp the verdict's span opens at (collaboration section 2, X5c, D-9413): absent reads null, never 0.
    'a turn-end: sinceAt is a count up to stopAt, absent reads null, and anything else is refused': () => {
      const { sinceAt: _s, ...noSince } = TE;
      expect(m.hookReportOf(noSince)).toEqual({ ok: true, report: TE });
      expect(m.hookReportOf({ ...TE, sinceAt: 0 })).toEqual({ ok: true, report: { ...TE, sinceAt: 0 } });
      expect(m.hookReportOf({ ...TE, sinceAt: 3 })).toEqual({ ok: true, report: { ...TE, sinceAt: 3 } });
      expect(m.hookReportOf({ ...TE, sinceAt: 4 })).toEqual({ ok: true, report: { ...TE, sinceAt: 4 } });
      each(TE, 'sinceAt', ['x', -1, 1.5, '3', 5], 'sinceAt');
    },
    // The reply report (PR B): a good body, an absent `droppedBefore` read as null, the text bound in UTF-8 bytes, each field.
    'a reply: the good body, and an absent droppedBefore reads null': () => {
      expect(m.hookReportOf(RE)).toEqual({ ok: true, report: RE });
      const { droppedBefore: _d, ...noDrop } = RE;
      expect(m.hookReportOf(noDrop)).toEqual({ ok: true, report: RE });
      expect(m.hookReportOf({ ...RE, droppedBefore: 3, truncated: true })).toEqual({ ok: true, report: { ...RE, droppedBefore: 3, truncated: true } });
      expect(f({ ...RE, text: 'line one\n\nline two\twith a tab' })).toBeNull();
    },
    'a reply text one byte past REPLY_REPORT_MAX_BYTES is refused, and one at it is accepted': () => {
      expect(f({ ...RE, text: 'a'.repeat(REPLY_REPORT_MAX_BYTES) })).toBeNull();
      expect(f({ ...RE, text: 'a'.repeat(REPLY_REPORT_MAX_BYTES + 1) })).toBe('text');
      // Bytes, not characters: a three-byte character makes a text of fewer characters than the bound one byte too long.
      expect(f({ ...RE, text: `${'a'.repeat(REPLY_REPORT_MAX_BYTES - 2)}€` })).toBe('text');
      each(RE, 'text', ['', 7, null, undefined], 'text');
    },
    'a reply entryUuid that is not a lowercase uuid, a non-integer turnAt, a non-boolean truncated': () => {
      each(RE, 'entryUuid', [RE_UUID.toUpperCase(), RE_UUID.slice(1), `${RE_UUID}\n`, 'not-a-uuid', 7, null, undefined], 'entryUuid');
      each(RE, 'turnAt', [-1, 1.5, '7', null, undefined], 'turnAt');
      each(RE, 'truncated', ['false', 0, null, undefined], 'truncated');
    },
    'a reply droppedBefore that is not a positive integer': () => {
      each(RE, 'droppedBefore', [0, -1, 1.5, '1'], 'droppedBefore');
    },
    // The answered ids (call 1953 condition 2): required, possibly empty, each a positive safe integer, at most REPLY_ANSWERS_MAX.
    'a reply\'s answers are required, may be empty, and are each a positive safe integer within the bound': () => {
      expect(m.hookReportOf({ ...RE, answers: [] })).toEqual({ ok: true, report: { ...RE, answers: [] } });
      const full = Array.from({ length: REPLY_ANSWERS_MAX }, (_v, i) => i + 1);
      expect(f({ ...RE, answers: full })).toBeNull();
      expect(f({ ...RE, answers: [...full, REPLY_ANSWERS_MAX + 1] })).toBe('answers');
      each(RE, 'answers', [undefined, null, 3, '3', [0], [-1], [1.5], ['3'], [Number.MAX_SAFE_INTEGER + 2]], 'answers');
    },
    'a reply\'s answersCut is a boolean; absent it reads false': () => {
      const { answersCut: _c, ...noCut } = RE;
      expect(m.hookReportOf(noCut)).toEqual({ ok: true, report: { ...RE, answersCut: false } });
      expect(m.hookReportOf({ ...RE, answersCut: true })).toEqual({ ok: true, report: { ...RE, answersCut: true } });
      each(RE, 'answersCut', ['true', 1, 0], 'answersCut');
    },
    // Chat B carries: what opened the turn (rule 1, rule 5) and the launching turns' keys (shape B).
    'a reply\'s opener: only the word prompt is a prompt; absent (an older hook) or any other value reads other, never a refusal': () => {
      expect(m.hookReportOf({ ...RE, opener: 'other' })).toEqual({ ok: true, report: { ...RE, opener: 'other' } });
      const { opener: _o, ...noOpener } = RE;
      expect(m.hookReportOf(noOpener), 'an older hook').toEqual({ ok: true, report: { ...RE, opener: 'other' } });
      for (const v of ['Prompt', 'prompt ', 'notice', '', true, 1, null, ['prompt'], { prompt: true }]) {
        expect(m.hookReportOf({ ...RE, opener: v }), String(v)).toEqual({ ok: true, report: { ...RE, opener: 'other' } });
      }
    },
    'a reply\'s carries: absent (an older hook) is none; else at most REPLY_CARRIES_MAX lowercase entry keys': () => {
      const { carries: _k, ...noCarries } = RE;
      expect(m.hookReportOf(noCarries), 'an older hook').toEqual({ ok: true, report: RE });
      expect(m.hookReportOf({ ...RE, carries: null })).toEqual({ ok: true, report: RE });
      expect(m.hookReportOf({ ...RE, carries: [RE_LAUNCH] })).toEqual({ ok: true, report: { ...RE, carries: [RE_LAUNCH] } });
      const full = Array.from({ length: REPLY_CARRIES_MAX }, () => RE_LAUNCH);
      expect(f({ ...RE, carries: full })).toBeNull();
      expect(f({ ...RE, carries: [...full, RE_LAUNCH] })).toBe('carries');
      each(RE, 'carries', [RE_LAUNCH, 3, [RE_LAUNCH.toUpperCase()], [''], [7], [`${RE_LAUNCH}\n`]], 'carries');
    },
    'a reply\'s doubt reads no key list at all: keys beside it (an older hook\'s truncated list, or a malformed one) are dropped, never refused (ruling 2161)': () => {
      const doubt = { ...RE, answersCut: true };
      expect(m.hookReportOf({ ...doubt, carries: [RE_LAUNCH] }), 'keys beside a doubt').toEqual({ ok: true, report: doubt });
      const full = Array.from({ length: REPLY_CARRIES_MAX }, () => RE_LAUNCH);
      expect(m.hookReportOf({ ...doubt, carries: [...full, RE_LAUNCH] }), 'past the bound').toEqual({ ok: true, report: doubt });
      expect(m.hookReportOf({ ...doubt, carries: [7] }), 'a malformed list').toEqual({ ok: true, report: doubt });
    },
  };
}

const MUTANTS = [
  { id: 'R1 the unknown-kind refusal removed', old: "  if (!isHookReportKind(kind)) return no('kind');\n", new: '' },
  { id: 'R2 the at check removed', old: "  if (!isCount(at)) return no('at');\n", new: '' },
  { id: 'R3 witness: the key check removed', old: "      if (!isKey(key)) return no('key');\n", new: '' },
  { id: 'R4 witness: the tool check removed', old: "      if (!isTool(tool)) return no('tool');\n", new: '' },
  { id: 'R5 witness: the agent id check removed', old: "      if (agentId === undefined) return no('agentId');\n", new: '' },
  { id: 'R6 reader-start: the agent id check removed', old: "      if (!isAgentId(agentId)) return no('agentId');\n      const agentType", new: '      const agentType' },
  { id: 'R7 reader-start: the type check removed', old: "      if (agentType === undefined) return no('agentType');\n", new: '' },
  { id: 'R8 reader-stop: the agent id check removed', old: "      if (!isAgentId(agentId)) return no('agentId');\n      return { ok: true, report: { kind, agentId, at } };",
    new: '      return { ok: true, report: { kind, agentId: agentId as string, at } };' },
  { id: 'R9 model-switch: the how check removed', old: "      if (!isModelSwitchHow(how)) return no('how');\n", new: '' },
  { id: 'R10 model-switch: the from check removed', old: "      if (from === undefined) return no('from');\n", new: '' },
  { id: 'R11 model-switch: the to check removed', old: "      if (to === undefined) return no('to');\n", new: '' },
  { id: 'R12 picked-up: the messageId check removed', old: "      if (!isPos(messageId)) return no('messageId');\n", new: '' },
  { id: 'R13 the length upper bound loosened', old: 'v.length <= max', new: 'v.length <= max + 1000' },
  { id: 'R14 the length lower bound loosened', old: 'v.length >= 1 &&', new: 'v.length >= 0 &&' },
  { id: 'R15 control characters admitted', old: ' && !/[\\x00-\\x1f\\x7f]/.test(v)', new: '' },
  { id: 'R16 a messageId of zero admitted', old: 'Number.isSafeInteger(v) && v > 0;', new: 'Number.isSafeInteger(v) && v >= 0;' },
  { id: 'R17 a negative at admitted', old: 'Number.isSafeInteger(v) && v >= 0;', new: 'Number.isSafeInteger(v) && v >= -5;' },
  { id: 'R18 the door prefix not required', old: 'v.startsWith(DOOR_TOOL_PREFIX) && ', new: '' },
  { id: 'R19 the tool name grammar not applied', old: ' && DOOR_TOOL_NAME_RE.test(v.slice(DOOR_TOOL_PREFIX.length))', new: '' },
  { id: 'R20 the key shape not applied', old: 'WITNESS_KEY_SHAPE.test(v)', new: 'v.length > 0' },
  // The reply arm (Overlord W1 chat, PR B).
  { id: 'R21 reply: the entryUuid check removed', old: "      if (!isEntryUuid(entryUuid)) return no('entryUuid');\n", new: '' },
  { id: 'R22 reply: the turnAt check removed', old: "      if (!isCount(turnAt)) return no('turnAt');\n", new: '' },
  { id: 'R23 reply: the text check removed', old: "      if (!isReplyText(text)) return no('text');\n", new: '' },
  { id: 'R24 reply: the length bound dropped', old: ' && utf8Bytes(v) <= REPLY_REPORT_MAX_BYTES', new: '' },
  { id: 'R25 reply: the bound counted in characters', old: 'utf8Bytes(v) <= REPLY_REPORT_MAX_BYTES', new: 'v.length <= REPLY_REPORT_MAX_BYTES' },
  { id: 'R26 reply: an empty text admitted', old: "typeof v === 'string' && v !== '' && utf8Bytes(v)", new: "typeof v === 'string' && utf8Bytes(v)" },
  { id: 'R27 reply: the truncated check removed', old: "      if (typeof truncated !== 'boolean') return no('truncated');\n", new: '' },
  { id: 'R28 reply: the droppedBefore check removed', old: "      if (droppedBefore === undefined) return no('droppedBefore');\n", new: '' },
  { id: 'R30 reply: the answers check removed', old: "      if (!Array.isArray(answers) || answers.length > REPLY_ANSWERS_MAX || !answers.every(isPos)) return no('answers');\n", new: '' },
  { id: 'R31 reply: the answers bound dropped', old: ' || answers.length > REPLY_ANSWERS_MAX', new: '' },
  { id: 'R32 reply: an answer of 0 admitted', old: '!answers.every(isPos)', new: '!answers.every(isCount)' },
  { id: 'R33 reply: the answersCut check removed', old: "      if (answersCut === undefined) return no('answersCut');\n", new: '' },
  { id: 'R34 reply: an absent answersCut read as cut', old: 'answersCut: answersCut === true', new: 'answersCut: answersCut !== false' },
  // Chat B carries: the opener's one reader and the launching keys.
  { id: 'R35 reply: an absent opener read as a prompt', old: "const opener = body['opener'] === 'prompt' ? 'prompt' : 'other';", new: "const opener = body['opener'] === 'other' ? 'other' : 'prompt';" },
  { id: 'R36 reply: any truthy opener read as a prompt', old: "const opener = body['opener'] === 'prompt' ? 'prompt' : 'other';", new: "const opener = body['opener'] ? 'prompt' : 'other';" },
  { id: 'R37 reply: the carries check removed', old: "      if (carries === undefined) return no('carries');\n", new: '' },
  { id: 'R38 reply: the carries bound dropped', old: ' && x.length <= REPLY_CARRIES_MAX', new: '' },
  { id: 'R39 reply: a carried key of any shape', old: '&& x.every(isEntryUuid)', new: '' },
  { id: 'R40 reply: the carried keys not handed on', old: 'carries: carries ?? []', new: 'carries: []' },
  { id: 'R41 reply: a key list read beside a doubt', old: 'const carries = answersCut === true ? []\n        : opt(', new: 'const carries = opt(' },
  { id: 'R29 reply: the uuid shape loosened to any case', old: 'const ENTRY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;', new: 'const ENTRY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;' },
  // Collaboration G (plan 2026-12-04 Task 3's mutation rows, and one per field).
  { id: 'G1 deny: the arm check widened to any string', old: "      if (!isHookDenyArm(arm)) return no('arm');\n", new: "      if (typeof arm !== 'string') return no('arm');\n" },
  { id: 'G2 deny: the tool check removed', old: "      if (!isToolName(tool)) return no('tool');\n      const rule", new: '      const rule' },
  { id: 'G3 deny: the rule check removed', old: "      if (rule === undefined) return no('rule');\n", new: '' },
  { id: 'G4 deny: the rule grammar not applied', old: 'DENY_RULE_RE.test(v)', new: 'v.length > 0' },
  { id: 'G5 loop: the fp check removed', old: "      if (!isLoopFp(fp)) return no('fp');\n", new: '' },
  { id: 'G6 loop: n of 1 admitted', old: '!isCount(n) || n < 2', new: '!isCount(n) || n < 1' },
  { id: 'G7 loop: the source check removed', old: "      if (!isLoopSource(source)) return no('source');\n", new: '' },
  { id: 'G8 loop: the tool check removed', old: "      if (!isToolName(tool)) return no('tool');\n      const firstAt", new: '      const firstAt' },
  { id: 'G9 loop: the firstAt check removed', old: "      if (!isCount(firstAt)) return no('firstAt');\n", new: '' },
  { id: 'G10 loop: firstAt after lastAt admitted', old: ' || lastAt < firstAt', new: '' },
  { id: 'G11 turn-end: the word check removed', old: "      if (!isTurnEndWord(word)) return no('word');\n", new: '' },
  { id: 'G12 turn-end: the stopAt check removed', old: "      if (!isCount(stopAt)) return no('stopAt');\n", new: '' },
  { id: 'G13 turn-end: text beside another word admitted', old: " || (word === 'text') !== (text !== null)", new: '' },
  { id: 'G14 turn-end: the text cut dropped', old: ' && utf8Bytes(v) <= TURN_END_TEXT_MAX_BYTES', new: '' },
  { id: 'G15 turn-end: the truncated check removed', old: "      if (truncated === undefined) return no('truncated');\n", new: '' },
  { id: 'G16 turn-end: the tools check removed', old: "      if (tools === undefined) return no('tools');\n", new: '' },
  { id: 'G17 turn-end: the plumb check removed', old: "      if (plumb === undefined) return no('plumb');\n", new: '' },
  { id: 'G18 turn-end: tools admitted on a start not in the tail', old: "word === 'start-not-in-tail' && (tools !== null || plumb !== null)", new: "word === 'start-not-in-tail' && plumb !== null" },
  { id: 'G19 turn-end: plumb admitted on a start not in the tail', old: "word === 'start-not-in-tail' && (tools !== null || plumb !== null)", new: "word === 'start-not-in-tail' && tools !== null" },
  { id: 'G20 deny: the tool length bound loosened', old: 'const isToolName = text(TOOL_NAME_MAX);', new: 'const isToolName = text(TOOL_NAME_MAX + 1);' },
  { id: 'G21 turn-end: a cut admitted with no counts', old: ' || (toolsCut === true && tools === null)', new: '' },
  { id: 'G23 turn-end: a cut flag of any type admitted', old: 'if (toolsCut === undefined || ', new: 'if (' },
  { id: 'G22 turn-end: the cut flag dropped', old: 'toolsCut: toolsCut === true, sinceAt, at }', new: 'toolsCut: false, sinceAt, at }' },
  // Collaboration section 2, X5c (plan 2026-12-05 Task 2): the previous Stop's stamp.
  { id: 'G24 turn-end: an absent sinceAt read as 0', old: 'const sinceAt = opt(body[\'sinceAt\'], isCount);', new: 'const sinceAt = opt(body[\'sinceAt\'], isCount) ?? 0;' },
  { id: 'G25 turn-end: the sinceAt > stopAt check dropped', old: ' || (sinceAt !== null && sinceAt > stopAt)', new: '' },
] as const;

const HOOK_REPORT_SET: MutantSet<HookReportsModule> = {
  modulePath: path.join(ROOT, 'server/src/continuity/hookReports.ts'),
  mutants: MUTANTS,
  suite: hookReportCases,
};

/** This piece's sets, keyed as `mutation-floors.json` keys them (`<file>#<decider>`). */
export const HOOK_REPORT_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'server/src/continuity/hookReports.ts#hookReportOf': HOOK_REPORT_SET as MutantSet<never>,
};
