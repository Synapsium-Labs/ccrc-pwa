// THE REQUEST MOVE'S CALL SITES (Overlord W2, plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md Task A3, F8).
// Every call of `planRequestMoveInTx` or `planRequestInsertInTx` in `server/src` passes its `actor` as a LITERAL, and that literal is
// the one its file's door group may pass: the Overlord's routes only `'overlord'`, the coordinator doors only `'owner'`, the
// operator's doors only `'operator'`, the lane modules only `'server'`. An actor that is not a literal is red, and so is a call
// from a file with no row. Today nothing calls either (the record writes no row until a door exists), so the census holds with
// an empty map; each later piece adds its file's row in its own pull request. The store's own apply re-runs its plan with the
// input it was given, so the store file is the one exemption.
import { describe, expect, it } from 'vitest';
import { ALL, rel } from './helpers.js';
import { parseSource, type CallSite, type ParsedFile } from '../scan/parse.js';
import { parsedFile } from '../scan/symbols.js';
import type { RequestActor } from '../../../shared/overlordRequests.js';

const STORE = 'server/src/coord/overlordRequestStore.ts';
const PLANNERS = ['planRequestMoveInTx', 'planRequestInsertInTx'] as const;

/** Each calling file's allowed literal actors. Request record A shipped it empty: the doors and lanes add their rows. */
export const REQUEST_MOVE_CALLERS: Readonly<Record<string, readonly RequestActor[]>> = {
  // Done tests B (plan w2-done-tests.md §8, F4): the done-test lane, a lane file, moves as the server only. The move writer's own
  // follow-on step lives in the store, the one exempt file, and passes the literal `'server'` too.
  'server/src/coord/doneTestLane.ts': ['server'],
  // Overlord W2, the follow-up (plan w2-follow-up.md Task 5, F3, F4): a lane file, whose one move is the server's `needs-you`.
  'server/src/coord/followUpLane.ts': ['server'],
  // The coordinator's request doors (Overlord W2 coordinator doors): the owner, with one recorded carve-out below.
  'server/src/coord/requestRoutes.ts': ['owner'],
};

/** A recorded carve-out: a file whose row does not allow an actor, but which may make EXACTLY `count` calls that pass it, for the
 *  stated reason. A call past the count is red, like a call with an actor the row never allowed; a carve-out no call uses is red
 *  too, so a removed call cannot leave the allowance standing. */
export interface RequestMoveCarveOut { readonly actor: RequestActor; readonly count: number; readonly reason: string }
export const REQUEST_MOVE_CARVE_OUTS: Readonly<Record<string, RequestMoveCarveOut>> = {
  'server/src/coord/requestRoutes.ts': {
    actor: 'server', count: 1,
    reason: "the owner's second counter's `needs-you` move is the server's, not the owner's (plan RD7): one call in the file passes 'server'",
  },
};

const ACTOR = /\bactor\s*:\s*'([a-z-]+)'/;

const plannerCalls = (parsed: Pick<ParsedFile, 'calls'>): CallSite[] =>
  parsed.calls.filter((x: CallSite) => (PLANNERS as readonly string[]).includes(x.name ?? ''));

/** How many planner calls of one parsed file pass `actor` as a literal. */
const callsPassing = (parsed: Pick<ParsedFile, 'calls'>, actor: string): number =>
  plannerCalls(parsed).filter((c) => ACTOR.exec(c.args[1]?.text ?? '')?.[1] === actor).length;

/** Every problem with the planner calls of one parsed file, as one line each. */
function callerProblems(file: string, parsed: Pick<ParsedFile, 'calls'>, callers: typeof REQUEST_MOVE_CALLERS,
  carveOuts: typeof REQUEST_MOVE_CARVE_OUTS = REQUEST_MOVE_CARVE_OUTS): string[] {
  if (file === STORE) return [];
  const problems: string[] = [];
  const carve = carveOuts[file];
  let carved = 0;
  for (const c of plannerCalls(parsed)) {
    const allowed = callers[file];
    if (allowed === undefined) { problems.push(`${file} calls ${c.name} and has no REQUEST_MOVE_CALLERS row`); continue; }
    const arg = c.args[1]?.text ?? '';
    const m = ACTOR.exec(arg);
    if (m === null) { problems.push(`${file}: ${c.name}'s actor is not a literal: ${arg}`); continue; }
    if ((allowed as readonly string[]).includes(m[1]!)) continue;
    if (carve !== undefined && m[1] === carve.actor) {
      carved += 1;
      if (carved > carve.count) problems.push(`${file}: ${c.name} passes actor '${m[1]}' beyond its recorded carve-out of ${carve.count}`);
      continue;
    }
    problems.push(`${file}: ${c.name} passes actor '${m[1]}', its row allows [${allowed.join(', ')}]`);
  }
  return problems;
}

const SERVER_SRC = ALL.filter((f) => rel(f).startsWith('server/src/'));

describe('the request move\'s call sites (W2 request record A, F8)', () => {
  it('every planner call in server/src passes a literal actor its file\'s row allows', () => {
    const problems = SERVER_SRC.flatMap((f) => callerProblems(rel(f), parsedFile(f), REQUEST_MOVE_CALLERS));
    expect(problems).toEqual([]);
  });

  it('every row names a file that exists', () => {
    const files = new Set(SERVER_SRC.map(rel));
    for (const f of Object.keys(REQUEST_MOVE_CALLERS)) expect(files.has(f), f).toBe(true);
  });

  it('every carve-out is used by exactly its recorded number of calls, and names an actor its row does not already allow', () => {
    for (const [f, c] of Object.entries(REQUEST_MOVE_CARVE_OUTS)) {
      const used = SERVER_SRC.filter((g) => rel(g) === f).reduce((n, g) => n + callsPassing(parsedFile(g), c.actor), 0);
      expect(used, `${f}'s carve-out for '${c.actor}' is not used by exactly ${c.count} call(s): ${c.reason}`).toBe(c.count);
      expect(REQUEST_MOVE_CALLERS[f], `${f} has a carve-out but no row`).toBeDefined();
      expect(REQUEST_MOVE_CALLERS[f] as readonly string[], `${f}'s row already allows '${c.actor}': the carve-out is dead`).not.toContain(c.actor);
    }
  });

  const F = 'server/src/coord/overlordRoutes.ts';
  const CONTROLS: readonly [string, string, typeof REQUEST_MOVE_CALLERS, RegExp | null, typeof REQUEST_MOVE_CARVE_OUTS?][] = [
    ['a caller with no row', "planRequestMoveInTx(db, { id, move: 'drop', actor: 'overlord' });", {}, /has no REQUEST_MOVE_CALLERS row/],
    ['an actor that is not a literal', 'planRequestMoveInTx(db, { id, move, actor: who });', { [F]: ['overlord'] }, /actor is not a literal/],
    ['the wrong literal', "planRequestInsertInTx(db, { summary, actor: 'operator' });", { [F]: ['overlord'] }, /passes actor 'operator'/],
    ['the right literal holds', "planRequestMoveInTx(db, { id, move: 'drop', actor: 'overlord' });", { [F]: ['overlord'] }, null],
    ['one carved-out actor call passes', "planRequestMoveInTx(db, { id, move: 'needs-you', actor: 'server' });", { [F]: ['overlord'] }, null,
      { [F]: { actor: 'server', count: 1, reason: 'control' } }],
    ['a second carved-out actor call is red',
      "planRequestMoveInTx(db, { id, move: 'needs-you', actor: 'server' }); planRequestMoveInTx(db, { id, move: 'needs-you', actor: 'server' });",
      { [F]: ['overlord'] }, /beyond its recorded carve-out of 1/, { [F]: { actor: 'server', count: 1, reason: 'control' } }],
    ['an actor call in a file with no carve-out is red', "planRequestMoveInTx(db, { id, move: 'needs-you', actor: 'server' });",
      { [F]: ['overlord'] }, /passes actor 'server', its row allows \[overlord\]/, {}],
    ['a carve-out does not widen another actor', "planRequestMoveInTx(db, { id, move: 'drop', actor: 'operator' });",
      { [F]: ['overlord'] }, /passes actor 'operator'/, { [F]: { actor: 'server', count: 1, reason: 'control' } }],
  ];
  it.each(CONTROLS)('CONTROL: %s', (_name, src, callers, red, carveOuts) => {
    const problems = callerProblems(F, parseSource(`function f() { ${src} }`), callers, carveOuts ?? {});
    if (red === null) expect(problems).toEqual([]);
    else expect(problems.some((p) => red.test(p)), problems.join('\n')).toBe(true);
  });
});
