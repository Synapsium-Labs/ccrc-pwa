// ARCH-62 (#797), the W0 census of the consolidation wave (spec 2026-10-19 §5.9, §5.1 rule 3): the server's run/session
// equality sites, and the store's binding readers, as NAMED queries over the tree. `run-session-census.test.ts` pins
// each count and shows each query against a fixture, so a later slice can only lower them.
//
// WHAT COUNTS AS AN EQUALITY SITE. A comparison (`===`, `!==`, `==`, `!=`) one of whose operands is a field or a bare
// name `sessionId`, `claimedBy` or `coordinatorId` (the three words the server uses for "which session is this run's
// worker or claimant"), in a `.ts` file under `server/src`; plus a store query (`db.prepare(...)`) that selects `runs`
// rows by one of the first two columns (through `prepare` or any local wrapper that is handed the SQL string) (`sessionId = ?`, `sessionId IN (...)`, `claimedBy = ?`, `OR` of the two, and the
// `seriesRows` template whose column rides in `${where}`). An `.includes` or `Set.has` test is not a comparison here.
// KNOWN WIDTH: a comparison through a differently named local (`const sid = run.sessionId; sid === x`), a destructured
// name and a call assembled from pieces are not seen; the census is a floor on the sites a reader of the code would
// find by searching those three words, not a proof that no other site exists.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { identifierReferences, parseSource } from './scan/parse.js';
import { BINDING_WRITER_VERBS } from '../src/coord/runBinding.js';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export interface EqualitySite { readonly file: string; readonly line: number; readonly kind: 'comparison' | 'query'; readonly text: string }

const WORDS = new Set(['sessionId', 'claimedBy', 'coordinatorId']);

/** Every `.ts` file under `dir` (relative to `root`), sorted; declaration files and `__`-prefixed mutants skipped. */
function tsFiles(root: string, dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d).sort()) {
      if (e.startsWith('__') || e === 'node_modules') continue;
      const p = path.join(d, e);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (/\.ts$/.test(e) && !/\.d\.ts$/.test(e)) out.push(p);
    }
  };
  walk(path.join(root, dir));
  return out;
}

const QUERY_COLUMN = /\b(?:r\.)?(?:sessionId|claimedBy)\s*(?:=|IN)\s*[?(]/;

/** A `prepare(...)` argument that selects `runs` rows by the session or claimant column. The one query whose column rides
 *  in a template (`seriesRows`' `WHERE ${where}`) is told by that token, and only the site census counts it. */
const isRunsQuery = (arg: string, templated = false): boolean =>
  /\bruns\b/.test(arg) && /\bSELECT\b/.test(arg) && (QUERY_COLUMN.test(arg) || (templated && /WHERE \$\{where\}/.test(arg)));

/** An argument that STARTS with a quote or backtick: the SQL itself (a literal, a template, a concatenation), not a lambda or a
 *  call that merely holds it, which would count one site twice. */
const isLiteralArg = (a: { kind: string; text: string }): boolean => a.kind === 'string' || /^['"`]/.test(a.text.trimStart());

/** The equality sites of one source text, `file` being the label they carry. */
export function equalitySitesOf(text: string, file: string): EqualitySite[] {
  const parsed = parseSource(text, file);
  const out: EqualitySite[] = [];
  for (const c of parsed.comparisons) {
    const named = (c.leftLeaf !== null && WORDS.has(c.leftLeaf)) || (c.rightLeaf !== null && WORDS.has(c.rightLeaf));
    if (named && !c.absent) out.push({ file, line: c.line, kind: 'comparison', text: c.text.slice(0, 120) });
  }
  for (const c of parsed.calls) {
    // Any call, not only `prepare`: a local wrapper (`t(sql)`) that runs the query is the same site. The first argument that
    // is a runs query by the session columns is the site.
    const q = c.args.find((a) => isLiteralArg(a) && isRunsQuery(a.text, true));
    if (q !== undefined) out.push({ file, line: c.line, kind: 'query', text: q.text.slice(0, 120) });
  }
  return out.sort((a, b) => a.line - b.line);
}

/** Every equality site under `server/src` of `root`, by file then line. */
export function equalitySites(root: string = REPO): EqualitySite[] {
  const out: EqualitySite[] = [];
  for (const f of tsFiles(root, 'server/src')) {
    const file = path.relative(root, f).split(path.sep).join('/');
    out.push(...equalitySitesOf(readFileSync(f, 'utf8'), file));
  }
  return out;
}

/** A site the census sees that is NOT a decision about which run a session works: named with the reason, so a new one is a
 *  deliberate entry and a stale one is red. `text` is the site's own text (`EqualitySite.text`); `count` the number of sites
 *  with that text in `file` (default 1). ARCH-62 slice 3: the exit's "all through `bindingOf`/`childrenOf`" is about the
 *  sites that ask which run is a session's; a comparison of a registry row's id, a verb's reported id, the claimant of one
 *  run row (a compare-and-set or a reviewed run's own coordinator) or a checkpoint row asks something else. */
export interface NotBindingSite { readonly file: string; readonly text: string; readonly count?: number; readonly why: string }

export const NOT_BINDING_SITES: readonly NotBindingSite[] = [
  { file: 'server/src/coord/envelope.ts', text: 'designated.sessionId === m.toId',
    why: 'a mail\'s recipient against the designated Overlord\'s session, read once a mail sweep (the fixed-line table, Overlord W1 inbox): no run is read' },
  { file: 'server/src/continuity/placeMark.ts', text: 'i.bound.sessionId !== i.frameSessionId',
    why: 'a session socket frame\'s session against the designation row\'s bound session, for the place mark (`placeMarkDue`, Overlord W1 home B): the row\'s own column, no run is read' },
  { file: 'server/src/continuity/routes.ts', text: 'd.sessionId === id',
    why: 'the designation row\'s bound session against a timer door\'s caller or the operator read\'s session, for the designated term (`termOf`, Overlord W1 timers): the row\'s own columns, no run is read' },
  { file: 'server/src/coord/questions.ts', text: 'r.id === sessionId',
    why: 'a lookup of a REGISTRY record by its id (the approval raise\'s child gate, moved from coord/routes.ts with raiseApproval, W3 Q3e): no run is read' },
  { file: 'server/src/continuity/renewalReadingsWiring.ts', text: 'r.id === g.sessionId',
    why: 'a lookup of a REGISTRY record by a generation\'s session id, for the session\'s identity that `notLocal` asks the transcript resolver with (renewal readings PR B): no run is read' },
  { file: 'server/src/coord/renewedBinding.ts', text: 'g.sessionId === binding.coordinator',
    why: 'the renewal decider keeps the continuity generations run in the programme\'s bound coordinator session (#4537): a generation row against the programmes row, no run is read' },
  { file: 'server/src/coord/routes.ts', text: 's.sessionId === byId',
    why: 'a row of the intent checkpoint\'s own session list, matched to the id the intent was declared for: no run is read' },
  { file: 'server/src/coord/openRun.ts', text: 'c.target!.claimedBy !== c.b.claimedBy',
    why: 'a review run names the coordinator of the run it reviews: one run row\'s claimant against the request\'s, no session is asked about' },
  { file: 'server/src/coord/openRun.ts', text: 'x !== c.b.claimedBy',
    why: 'drops the opener itself from claimantsOfSession\'s answer (a self-claimed run is admitted, D-3012): the binding is decided in claimantsOf' },
  { file: 'server/src/coord/planRunFacts.ts', text: 'r.run.claimedBy === claimedBy',
    why: 'the claimant of the ONE run that holds a ticket against the claimant of this open request (D-8181): a retried open of the same claimant sees its own planned run\'s ticket as free; no session is asked which run is its' },
  { file: 'server/src/coord/dispatchDecide.ts', text: 'run.claimedBy !== by',
    why: 'the in-place bind (decideInPlaceRequest) compares the claimant of the ONE planned run it was handed with the caller: an attribute of one run row, no session is asked which run is its (D-8126)' },
  { file: 'server/src/coord/dispatchDecide.ts', text: 'run.sessionId !== by',
    why: 'the in-place bind (decideInPlaceRequest) refuses a planned run already bound to another session: it reads the one run row it holds, and no session is asked which run is its (D-8126)' },
  { file: 'server/src/coord/rundefs.ts', text: 'run.sessionId === run.claimedBy',
    why: 'actsOnClaimant compares two fields of the ONE run being closed or watched (bound to its own claimant, as an in-place run reads after a rebuild): no session is asked which run is its (D-6096)' },
  { file: 'server/src/coord/dispatchDecide.ts', text: 'run.sessionId === run.claimedBy',
    why: 'the self-dispatch refusal compares two fields of the ONE run being dispatched (bound to its own claimant): no session is asked which run is its (D-6096, D-8126)' },
  { file: 'server/src/coord/dispatchDecide.ts', text: 'r.id === f.sessionId',
    why: 'a lookup of a REGISTRY record by its id, to measure the wrapper and identity of the session: no run is read' },
  { file: 'server/src/coord/landingWrites.ts', text: 'c.claimedBy === command.setBy',
    why: 'the attributed landing setter against the claimant of the ONE run the entry is bound to, read by the store in the write (landing order wave 5f): an attribute of one run, no session is asked which run is its' },
  { file: 'server/src/coord/closeDecide.ts', text: 'fresh.run.claimedBy === f.claimedBy',
    why: 'the sweep\'s compare-and-set: the claimant of ONE re-read run must still be the one the sweep measured, whichever session works it' },
  { file: 'server/src/coord/runCloseFacts.ts', text: 'l.id === sessionId',
    why: 'a line of the ccd PR listing matched to the session the lane asked about (D-8077): a lookup of an adapter reply by its id, no run is read' },
  { file: 'server/src/coord/runCloseLane.ts', text: 'r.claimedBy !== a.claimant',
    why: 'the run-close lane\'s compare-and-set (D-8077): the claimant of ONE re-read run must still be the one the pass measured, whichever session works it' },
  { file: 'server/src/coord/runCloseLane.ts', text: 'r.sessionId !== c.run.sessionId',
    why: 'the same compare-and-set (D-8077): the session of ONE re-read run must still be the one the pass measured; no session is asked which run is its' },
  { file: 'server/src/coord/childReclaim.ts', text: 'v.id !== sessionId', count: 2,
    why: 'a ccd verb\'s JSON answer must name the session the server asked about: validation of an adapter reply, no run is read' },
  { file: 'server/src/childReclaimSweep.ts', text: 'a.sessionId === sessionId',
    why: 'an attention row of the feed names the session it is about: an alert\'s subject, no run is read' },
  { file: 'server/src/coord/childReclaim.ts', text: 'v.reclaimed !== sessionId',
    why: 'the reclaim verb\'s JSON answer must name the session the server asked it to reclaim: validation of an adapter reply, no run is read' },
  // ARCH-62 slice 4 (#797): the rest of the tree, named by what the site compares. Nothing below asks which run is a session's
  // that `bindingOf`/`childrenOf` could answer: each is the decider itself, a binding writer or counted reader of the store, an
  // attribute read, or a comparison of a record that is no run (mail, a path claim, a hook, a delegation checkpoint row, a transcript line).
  { file: 'server/src/archivedExpiry.ts', text: 'v.session !== sessionId',
    why: "a ccd verb's JSON answer must name the session the server asked about: validation of an adapter reply, no run is read" },
  { file: 'server/src/archivedExpiry.ts', text: 'v.expired !== sessionId',
    why: "a ccd verb's JSON answer must name the session the server asked about: validation of an adapter reply, no run is read" },
  { file: 'server/src/collectLane.ts', text: 'v.session !== sessionId',
    why: "a ccd verb's JSON answer must name the session the server asked about: validation of an adapter reply, no run is read" },
  { file: 'server/src/collectLane.ts', text: 'v.collected !== sessionId',
    why: "a ccd verb's JSON answer must name the session the server asked about: validation of an adapter reply, no run is read" },
  { file: 'server/src/coord/childSpent.ts', text: 'read.run.sessionBornFor !== read.run.sessionId',
    why: "one run's two own columns against each other (a birth recorded for another session is unplaceable): no session is asked which run is its" },
  { file: 'server/src/coord/claims.ts', text: 'c.heldBy === req.sessionId',
    why: "a path claim's holder against the requesting session: the claims table, no run is read" },
  { file: 'server/src/coord/claims.ts', text: 'r.heldBy === sessionId',
    why: "a lapsed path claim's holder against the session re-taking its paths (D-8392): the claims table, no run is read" },
  { file: 'server/src/coord/close.ts', text: 'verifiedLine.id === sessionId',
    why: "a registry line's id against the session it was fetched for: a registry record, no run is read" },
  { file: 'server/src/coord/delegation-correlation.ts', text: 'a.parentId === e.sessionId',
    why: "a delegation checkpoint row or transcript event against the owner session it was read for: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/delegation-correlation.ts', text: 'w.sessionId === mine.sessionId',
    why: "a delegation checkpoint row or transcript event against the owner session it was read for: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/delegation-correlation.ts', text: 'a.parentId === mine.sessionId',
    why: "a delegation checkpoint row or transcript event against the owner session it was read for: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/delegation-correlation.ts', text: 'event.sessionId === mine.sessionId',
    why: "a delegation checkpoint row or transcript event against the owner session it was read for: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/delegation-ingest.ts', text: 'sessionId !== owner.sessionId',
    why: "a delegation checkpoint row or transcript event against the owner session it was read for: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/delegation-ingest.ts', text: 'r.sessionId === id.sessionId',
    why: "a delegation checkpoint row or transcript event against the owner session it was read for: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/delegation-model.ts', text: 's.sessionId === request.sessionId',
    why: "a delegation checkpoint row against the session of the request: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/fingerprint.ts', text: 'r.id === run.sessionId',
    why: 'a lookup of a REGISTRY record by the id the run names: the run is the one in hand and the record is what is read' },
  { file: 'server/src/coord/heldFor.ts', text: 'minting.run.claimedBy !== parent',
    why: "the minting run's claimant against the parent childParentRead already decided: two claimants compared, no session is asked which run is its" },
  { file: 'server/src/coord/runBinding.ts', text: 'run.sessionId === sessionId',
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (the id-string test of bindsRun)" },
  { file: 'server/src/coord/runBinding.ts', text: 'run.sessionBornFor === incarnation.sessionId',
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (the birth test of bindsRun)" },
  { file: 'server/src/coord/runBinding.ts', text: 'run.claimedBy !== mint.claimedBy',
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (the open minting run wins, D-7877: a run another coordinator claims than the open minting run's)" },
  { file: 'server/src/coord/runBinding.ts', text: 'run.sessionBornFor === sessionId',
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (the open minting run wins, D-7877: a birth recorded for this session)" },
  { file: 'server/src/coord/runBinding.ts', text: 'minting.sessionBornFor === sessionId',
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (the open minting run wins, D-7877: the minting run's own earlier birth, recorded for this session)" },
  { file: 'server/src/coord/runBinding.ts', text: 'r.claimedBy === minter',
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (parentOrMinter: an undecided run of the minting claimant)" },
  { file: 'server/src/coord/runBinding.ts', text: 'r.claimedBy === sessionId',
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (claimantAt: a run the session claims itself is no coordinator of its own)" },
  { file: 'server/src/coord/runBinding.ts', text: 'r.claimedBy === coordinatorId', count: 2,
    why: "the binding module's own rule, the one place a run is told to bind a session: this is the decider the other sites route through (childrenOf and runsClaimedBy: the runs a coordinator claims)" },
  { file: 'server/src/coord/stall.ts', text: "hook.sessionId === ''",
    why: "a hook fact's session id tested for empty: a Claude Code hook record, no run is read" },
  { file: 'server/src/coord/stall.ts', text: "hook.sessionId !== ''",
    why: "a hook fact's session id tested for empty: a Claude Code hook record, no run is read" },
  { file: 'server/src/coord/stall.ts', text: 'm.toId === input.sessionId',
    why: "a mail row or delivery addressed to the session under judgement: the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/stall.ts', text: "r.claimedBy === ''",
    why: 'an empty claimant skipped when runs are grouped by claimant: the run rows are the input, nothing is bound by this test' },
  { file: 'server/src/coord/stall.ts', text: 'x.toId === input.sessionId',
    why: "a mail row or delivery addressed to the session under judgement: the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/stall.ts', text: 'd.toId === input.sessionId',
    why: "a mail row or delivery addressed to the session under judgement: the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/stall.ts', text: 'd.toId !== input.sessionId',
    why: "a delivery not addressed to the coordinator under judgement is skipped (the coord-blocked arm's held mail): the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/stall.ts', text: 'x.toId === who.sessionId',
    why: "a mail row or delivery addressed to the session under judgement: the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/stopFailure.ts', text: 'm.toId === input.sessionId',
    why: "the failed arm's own self-mail, found in the judged session's mail (moved out of stall.ts): the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/providerRetry.ts', text: 'm.toId === input.sessionId',
    why: "a provider-retry mail addressed to the session under judgement: the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/providerRetry.ts', text: 'd.toId === input.sessionId',
    why: "a provider-retry delivery addressed to the session under judgement: the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/coordBall.ts', text: 'd.toId === si.sessionId',
    why: "a delivery addressed to the coordinator under judgement (the coord-ball rung holds on held mail, D-8126): the mail ledger's recipient, no run is read" },
  { file: 'server/src/coord/coordBall.ts', text: 'm.fromId === si.sessionId',
    why: "a mail row the coordinator under judgement sent itself (its newest wait: mail, D-8126): the mail ledger's sender, no run is read" },
  // Programme lifecycle W1 (R11, D-8993): the open path's claimant decision moved from the run row to the programme's
  // coordinator binding (`openRunOwnershipOf`), so `existing.claimedBy !== input.claimedBy` is gone and these three take its place.
  { file: 'server/src/coord/programmeLifecycleStore.ts', text: 'row.coordinator !== claimedBy',
    why: "openRunOwnershipOf (R11, D-8993): the programme row's bound coordinator against the opening claimant, inside the open path's transaction: which coordinator owns a PROGRAMME, no session is asked which run is its" },
  { file: 'server/src/coord/programmeLifecycleStore.ts', text: 'row.coordinator !== sessionId',
    why: "coordinatesProgramme, which claimsProgramme delegates to (D-8985, D-8993): the programme row's bound coordinator against the writing session, so an Idle programme keeps its owner: the programme binding, no session is asked which run is its" },
  { file: 'server/src/coord/programmeLifecycleStore.ts', text: '`SELECT r.program FROM runs r JOIN programs p ON p.slug = r.program WHERE r.claimedBy = ? AND r.state NOT IN ${TERMINAL_',
    why: "foreignOpenClaimOf (R11 rule 4, D-8993), asked by the start, the open and the reclaim heir: whether a claimant holds an open run in a programme it does not own, naming that programme: a programme ownership refusal, no run is returned or bound" },
  { file: 'server/src/coord/programmeLifecycleStore.ts', text: '`SELECT 1 AS x FROM runs WHERE program = ? AND claimedBy = ? AND state NOT IN ${TERMINAL_SQL} LIMIT 1`',
    why: "heirOwnsAnotherOf (R11 rule 4's one exception, spec §13, W3): whether a hand-over's heir holds an open run of the programme it is given, so a conflict's party may keep it: a yes/no programme ownership read, no run is returned or bound" },
  { file: 'server/src/coord/programmeLifecycleActs.ts', text: '`SELECT 1 AS x FROM runs WHERE claimedBy = ? AND state NOT IN ${TERMINAL_SQL} LIMIT 1`',
    why: "coordinatorsWithoutProgrammeOf (R11, W2): whether a coordinator that owns no programme still claims ANY open run, to leave it off the 'Coordinators with no programme' list: a yes/no read, no run is returned or bound" },
  { file: 'server/src/coord/store.ts', text: '"SELECT CAST(id AS TEXT) AS idText, state FROM runs " +"WHERE program = ? AND wave = ? AND (waveOf IS ?) " +"AND claimed',
    why: "the open path's own duplicate and claimant decision inside its transaction: a binding WRITER (BINDING_WRITER_VERBS), not a reader (the planned-run dup arm)" },
  { file: 'server/src/coord/store.ts', text: 'SELECT project FROM runs WHERE sessionId = ? ORDER BY id LIMIT 1',
    why: 'an attribute read (ATTRIBUTE_READS): the project of the first run naming a session, no run is returned' },
  { file: 'server/src/coord/store.ts', text: "'SELECT CAST(id AS TEXT) AS idText, program, CAST(wave AS TEXT) AS waveText, ' +'CAST(waveOf AS TEXT) AS waveOfText, CAS",
    why: 'the series fetch itself (bindingRunsOf, one of the four counted readers): it selects the rows bindingOf and childrenOf decide over' },
  { file: 'server/src/coord/dispatch.ts', text: 'run.claimedBy !== b.claimedBy',
    why: "bindReturnedChild's compare-and-set (D-7563): the claimant of ONE re-read run against the one the dead-dispatch pass measured, whichever session works it" },
  { file: 'server/src/coord/abandonDeadDispatch.ts', text: 'v.sessionId !== gated',
    why: "the returned-child bind's re-measure (D-7563): the REGISTRY row the re-measured verdict names against the row the child bind gate passed, two row ids compared, no run is asked which session is its" },
  { file: 'server/src/coord/store.ts', text: 'row.claimedBy !== input.expectClaimedBy',
    why: "closeRun's compare-and-set: the claimant of ONE re-read run against the one the caller measured, whichever session works it" },
  { file: 'server/src/coord/store.ts', text: 'predecessor !== sessionId',
    why: "the open path's own duplicate and claimant decision inside its transaction: a binding WRITER (BINDING_WRITER_VERBS), not a reader (bindSession: whether the bind replaces the occupant, asked once and reused by the birth clear and the occupant stamp)" },
  { file: 'server/src/coord/store.ts', text: 'UPDATE runs SET hadChild = 1 WHERE id = ? AND EXISTS (SELECT 1 FROM runs m WHERE m.sessionId = ? AND m.hadChild = 1)',
    why: "bindSession passing a run's hadChild attribute on (D-8068): one UPDATE inside a binding WRITER (BINDING_WRITER_VERBS), which asks whether any row naming this session holds the flag and returns no run. Not routed through runsNamingSession or bindingRunsOf: neither row carries the column, and both answer failure on one unrepresentable row, which must not fail a bind over a flag that costs one spare archive read" },
  { file: 'server/src/coord/store.ts', text: 'predecessor === sessionId',
    why: "the open path's own duplicate and claimant decision inside its transaction: a binding WRITER (BINDING_WRITER_VERBS), not a reader (bindSession: a same-session re-statement)" },
  { file: 'server/src/coord/store.ts', text: "'SELECT 1 AS x FROM run_events e JOIN runs r ON r.id = e.runId ' +`WHERE r.sessionId = ? AND e.detail = ? AND r.state NO",
    why: 'an attribute read (ATTRIBUTE_READS): strandedClear answers a boolean about the runs, no run is returned' },
  { file: 'server/src/coord/store.ts', text: 'SELECT MAX(at) AS t FROM run_events WHERE runId = ? OR runId IN (SELECT id FROM runs WHERE sessionId = ?)',
    why: 'an attribute read (ATTRIBUTE_READS): childStaleActivity answers a time, no run is returned' },
  { file: 'server/src/coord/store.ts', text: "'SELECT CAST(r.id AS TEXT) AS idText, r.sessionId, r.state, r.program, p.title AS programTitle, ' +'r.claimedBy, CAST(r.",
    why: "lastRunBySession's newest-run query, one of the four counted readers (last closed, any state): its own query, not a caller's decision" },
  { file: 'server/src/coord/store.ts', text: '`SELECT DISTINCT sessionId FROM runs WHERE sessionId IN (${ph}) AND state NOT IN ` +(activeOnly ? INACTIVE_RUN_STATES_SQ',
    why: "lastRunBySession's open-worker set, part of the counted last-closed reader: its own query, not a caller's decision" },
  { file: 'server/src/coord/store.ts', text: '`SELECT DISTINCT sessionId FROM runs WHERE sessionId IN (${ph}) AND state IN ${IDLE_RUN_STATES_SQL} AND state <> ?`',
    why: "lastRunBySession's parked-worker set, part of the counted last-closed reader: its own query, not a caller's decision" },
  { file: 'server/src/coord/store.ts', text: "`SELECT DISTINCT r.sessionId FROM runs r WHERE r.sessionId IN (${ph}) AND r.state NOT IN ${INACTIVE_RUN_STATES_SQL} ` +'",
    why: "lastRunBySession's other-open-worker set (D-8790), part of the counted last-closed reader: its own query, not a caller's decision" },
  { file: 'server/src/coord/store.ts', text: "`SELECT ${MAIL_ROW_COLUMNS} FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ` +'JOIN runs rr ON rr.id = m.runId ' ",
    why: "mail of a PROGRAM, joined to its runs by the mail's run id: the detector reads the templated WHERE, and no session or claimant is asked" },
  { file: 'server/src/coord/store.ts', text: 'c.heldBy === input.sessionId',
    why: "a path claim's holder against the declaring session: the claims table, no run is read" },
  { file: 'server/src/hookstate.ts', text: 'sessionId === currentUuid',
    why: "a hook record's Claude Code session uuid against the pane's current uuid: pane identity, no run is read" },
  { file: 'server/src/sleepLane.ts', text: 'l.sessionId === id',
    why: 'indexes the batched answer of lastRunBySession by the session it was asked about (the store did the last-closed decision): a keyed row, no series is decided' },
  { file: 'server/src/tmpSweepLane.ts', text: 'read.id !== sessionId',
    why: 'excludes a self-claimed run from the coordinators to mail: a claimant against the session whose coordinator is asked, the run having been chosen by survivorOf' },
  { file: 'server/src/transcript/parse.ts', text: "r['sessionId'] === ofUuid",
    why: "a transcript line's session uuid against the transcript's own: transcript parsing, no run is read" },
  { file: 'server/src/turnmark.ts', text: 'sessionId !== currentUuid',
    why: "a turn marker's Claude Code session uuid against the pane's current uuid: pane identity, no run is read" },
  { file: 'server/src/watch.ts', text: 'r.sessionId === s.id',
    why: "a delegation checkpoint row (observation interval, bucket cursor or activity) against the owner session of the pass: the delegation lane's own records, no run is read" },
  { file: 'server/src/watch.ts', text: 'r.sessionId === id', count: 5,
    why: "a delegation checkpoint row (observation interval, bucket cursor or activity) against the owner session of the pass: the delegation lane's own records, no run is read" },
  { file: 'server/src/watch.ts', text: 'r.sessionId !== p.id',
    why: "a delegation checkpoint row (observation interval, bucket cursor or activity) against the owner session of the pass: the delegation lane's own records, no run is read" },
  { file: 'server/src/watch.ts', text: 'r.sessionId !== owner.id',
    why: "a delegation checkpoint row (observation interval, bucket cursor or activity) against the owner session of the pass: the delegation lane's own records, no run is read" },
  { file: 'server/src/watch.ts', text: 'r.sessionId === owner.id',
    why: "a delegation checkpoint row (observation interval, bucket cursor or activity) against the owner session of the pass: the delegation lane's own records, no run is read" },
  { file: 'server/src/watch.ts', text: 'a.parentId === event.sessionId',
    why: "a delegation checkpoint row (observation interval, bucket cursor or activity) against the owner session of the pass: the delegation lane's own records, no run is read" },
  { file: 'server/src/coord/overlordDesignationStore.ts', text: 'p.sessionId !== sessionId', count: 3,
    why: "the designation row's pending session against the session a bind, go-live or fail names: the one row's own columns (Overlord §3.3), no run is read" },
  { file: 'server/src/coord/overlordDesignation.ts', text: 'settle.sessionId === p.sessionId',
    why: "the deadline sweep's settle fact against the designation row's pending session (designation B, `pendingDeadlineOf`): the row's own column and a start report's session, no run is read" },
  { file: 'server/src/coord/overlordDesignation.ts', text: 'read.sessionId === saw.sessionId',
    why: "the designation's bound session against the session a forced rebind was offered on (home C, `rebindMovedDetail`): the row's own column and the console's pair, no run is read" },
  { file: 'server/src/coord/overlordDesignation.ts', text: 'read.sessionId !== sessionId',
    why: "the designation's bound session against the session a renewal is for (designation B, `renewalSetOf`): the row's own column, no run is read" },
  { file: 'server/src/coord/overlordDesignationStore.ts', text: 'x !== sessionId',
    why: "the designation row's owed-stop list with one session taken out when its stop is confirmed: the row's own list, no run is read" },
  { file: 'server/src/coord/overlordDesignationStore.ts', text: 'row.bound.sessionId !== r.binding.sessionId',
    why: "Confirm the restore's kept binding against the designation row's bound session, a re-check inside its one transaction: the row's own columns (Overlord §7.6), no run is read" },
  { file: 'server/src/coord/overlordRestore.ts', text: 'journal.binding.sessionId === db.binding.sessionId',
    why: "the designation row's bound session against the authority journal's last binding, Confirm the restore's stricter-of for the binding (Overlord §7.6): the designation fact's two sides, no run is read" },
  { file: 'server/src/coord/overlordAutoStart.ts', text: 'la.sessionId === attemptId',
    why: "the start lane's fold (`autoStartRecordOf`, Overlord §3.2.1): the last start report's session against the lane row's own attempt, so only the lane's own failed start counts; the row's column and a start report, no run is read" },
  { file: 'server/src/coord/overlordAutoStart.ts', text: 'f.binding.sessionId !== liveSessionId',
    why: "the start lane's went-live observation (`autoStartRecordOf`, D-9312): the designation's bound session against the lane row's last seen live session; the two designation-fact columns, no run is read" },
  { file: 'server/src/coord/overlordAutoStart.ts', text: 'f.binding.sessionId === was.attemptId',
    why: "the same observation clears a stop only when the new live binding is the lane's own attempt (`autoStartRecordOf`, C86): the designation's bound session against the lane row's attempt, no run is read" },
  { file: 'server/src/coord/overlordAutoStart.ts', text: 'f.binding.sessionId === liveSessionId',
    why: "the start lane's early death (`autoStartRecordOf`, C86, review 4891 F3): the designation's bound session against the lane row's last seen live session, so only that body's death counts; the two designation-fact columns, no run is read" },
  { file: 'server/src/coord/invariants.ts', text: 'binding.sessionId === l.id',
    why: "I5's walk of the kept designation line and the window's designation lines (the invariant monitor, Overlord W1 sequence B2): a retire ends the binding it names, the sequence's own lines, no run is read" },
  { file: 'server/src/coord/invariants.ts', text: 'j.binding.sessionId !== db.binding.sessionId',
    why: "I7's comparison of Confirm the restore's two sides (the invariant monitor, Overlord W1 sequence B2): the designation row's bound session against the authority journal's last binding, no run is read" },
  { file: 'server/src/coord/overlordReadinessLane.ts', text: 's.id === sessionId',
    why: "the readiness lane finds the designated session's assembled row in this tick's fleet (Overlord §6.4): the designation's subject against the fleet listing, no run is read" },
  { file: 'server/src/coord/overlordReadinessLane.ts', text: 'r.id === sessionId',
    why: "the readiness lane finds the designated session's registry record in this tick's listing (Overlord §6.4): the designation's subject against the registry, no run is read" },
  { file: 'server/src/coord/overlordReadinessStore.ts', text: '(newest.sessionId ?? null) === a.sessionId',
    why: "a readiness row is a change of word only when the word or the session it concerns changed (Overlord §6.4, H20): the table's own column, no run is read" },
  { file: 'server/src/coord/overlordRestoreState.ts', text: 'r.sessionId === d.sessionId',
    why: "the continuity generation row of the designation's bound session, read for termRaised (Overlord §7.6): the generation table and the designation row, no run is read" },
  { file: 'server/src/roleOf.ts', text: 'd.pending === sessionId', count: 2,
    why: "the designation row's pending session against the session whose role or identity is asked (Overlord §3.3.9): the designation fact's own read, no run is read" },
  { file: 'server/src/roleOf.ts', text: 'd.live === sessionId', count: 2,
    why: "the designation row's bound session against the session whose role or identity is asked (Overlord §3.3.9): the designation fact's own read, no run is read" },
  { file: 'server/src/operatorModel/messages.ts', text: 'designation.sessionId === sessionId',
    why: "the designation's bound session against the session a console prompt names (promptTargetVerdict, private store B): the designation read, no run is read" },
  { file: 'server/src/operatorModel/store.ts', text: 'row.sessionId !== r.sessionId',
    why: "a message id a reply's turn names against the session that reply is recorded for (recordReply's verification, chat PR B fix round 1, call 1953): the message row's own column, no run is read" },
  { file: 'server/src/operatorModel/replies.ts', text: 'designation.sessionId === sessionId',
    why: "the designation's bound session against the session a reply report names (replyTargetVerdict, Overlord W1 chat B): the designation read, no run is read" },
  { file: 'server/src/operatorModel/messages.ts', text: 'designation.sessionId === row.sessionId',
    why: "the designation's bound session against the session an operator message was recorded for (nudgeRecovery, the boot pass): the designation read and the message row, no run is read" },
  { file: 'server/src/coord/urgentMail.ts', text: 'd.sessionId === f.senderId',
    why: "the designation's bound session against the sender an urgent mail names (urgentSenderVerdict, mid-turn mail PR 2): the designation read, no run is read" },
  { file: 'server/src/continuity/generationsLane.ts', text: 'g.sessionId === id',
    why: 'the compactions read cache pruned to the generations the gather still reads: a cache key, no run is read' },
  { file: 'server/src/continuity/generationStart.ts', text: 'n.sessionId !== s.sessionId',
    why: 'two reported starts of the same identity, for which is its newest (review 2006 R6): no run is read' },
  { file: 'server/src/continuity/sandboxCheck.ts', text: 'p.sessionId !== newest.sessionId',
    why: "the designation row's pending session against the session of the newest reported start (sandboxSettle, Overlord W1 sandbox B): the designation read and one start row, no run is read" },
  { file: 'server/src/continuity/continuityStore.ts', text: 'g.sessionId === sessionId',
    why: 'a session\'s newest live generation row among those the store read (the renewal hand-offs\' sessionLiveGeneration): a generation row\'s own session, no run is read' },
  { file: 'server/src/continuity/renewalReadings.ts', text: 'd.sessionId === sessionId',
    why: "the designation's bound session against the session an Overlord generation runs in (the renewal readings PR C, termRaisedOf and classChangedOf): the designation read, no run is read" },
  { file: 'server/src/turnverdict.ts', text: "live.state.sessionId !== ''",
    why: "the live process file's conversation id, unread when empty (Overlord W2 forecasts B, F3's conversationAfterClearFor): Claude Code's conversation, no run is read" },
  { file: 'server/src/turnverdict.ts', text: 'live.state.sessionId !== prior',
    why: "the live process file's conversation id against the one before the /clear, until it rotates (Overlord W2 forecasts B, F3): Claude Code's conversation, no run is read" },
  { file: 'server/src/continuity/routes.ts', text: 'owner.value.sessionId !== id',
    why: "the private store's addressee of an operator message against the session reporting it picked up (Overlord W1 door process B1, the report door's picked-up arm): a message's recipient, no run is read" },
  { file: 'server/src/coord/admissionWake.ts', text: 'w.claimedBy === b.madeBy',
    why: 'a capacity block is matched to an admission waiter of the coordinator that recorded it (capacity follow-ups, T4 F3): one waiter row\'s claimant against one call row\'s maker, no session is asked about' },
];

/** The sites that still decide a binding by hand: every site but the `NOT_BINDING_SITES` ones. */
export function unroutedSites(sites: readonly EqualitySite[], notBinding: readonly NotBindingSite[] = NOT_BINDING_SITES): EqualitySite[] {
  const budget = new Map(notBinding.map((n) => [`${n.file}\u0000${n.text}`, n.count ?? 1]));
  return sites.filter((s) => {
    const k = `${s.file}\u0000${s.text}`;
    const left = budget.get(k) ?? 0;
    if (left === 0) return true;
    budget.set(k, left - 1);
    return false;
  });
}

/** The count per file, files with no site left out. */
export function countsByFile(sites: readonly EqualitySite[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sites) out[s.file] = (out[s.file] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The store's BINDING READERS: the public methods of `CoordStore` that return runs, claimants or a parent selected by a
 * session or claimant id (a method whose body reads `seriesRows`, or holds a `runs` query on the columns above, and
 * whose answer is a run, a list of runs or the id of a coordinator). Not counted: a binding WRITER (`BINDING_WRITER_VERBS`,
 * whose own duplicate-run read is a decision inside its transaction) and a method that answers an attribute of the runs
 * (a project, a boolean), named in `ATTRIBUTE_READS`: it decides nothing about which run is a session's.
 */
export function storeBindingReaders(text: string, file = 'server/src/coord/store.ts'): string[] {
  const parsed = parseSource(text, file);
  const methods = parsed.symbols.filter((s) => s.kind === 'method' && s.name.startsWith('CoordStore.'));
  const hits = new Set<string>();
  const inside = (pos: number) => methods.filter((m) => m.start <= pos && pos < m.end);
  for (const m of methods) {
    if (!text.slice(m.start, m.end).startsWith('private') && /\bseriesRows\b/.test(text.slice(m.start, m.end))) hits.add(m.name);
  }
  for (const c of parsed.calls) {
    if (!c.args.some((a) => isLiteralArg(a) && isRunsQuery(a.text))) continue;
    const m = inside(c.start).sort((a, b) => (b.start - a.start))[0];
    if (m !== undefined && !text.slice(m.start, m.end).startsWith('private')) hits.add(m.name);
  }
  return [...hits].map((n) => n.slice('CoordStore.'.length))
    .filter((n) => !ATTRIBUTE_READS.includes(n) && !BINDING_WRITER_VERBS.includes(n)).sort();
}

/** The store methods that read the runs by session or claimant for an ATTRIBUTE, not for a run (see above). Named, so a
 *  new one is a deliberate entry. */
export const ATTRIBUTE_READS: readonly string[] = ['sessionProject', 'strandedClear', 'childStaleActivity'];

/** The store binding readers the spec's reader list (K10) names that select by a RUN id, not by a session or claimant, were
 *  `resolveCoordinator` and `resolveWorker` (they read one run's own `claimedBy` / `sessionId` column, which the raw detector
 *  never saw). ARCH-62 slice 4 (orchestrator ruling: they count) folded them onto `run(id)` (`coordinatorOfRun`,
 *  `workerOfRun`, `coord/bindingReads.ts`), and `FOLDED_RUN_KEYED_READS` names them so the census can show they are gone
 *  from the store: the exit's number is the detector's alone. */
export const FOLDED_RUN_KEYED_READS: readonly string[] = ['resolveCoordinator', 'resolveWorker'];

/** A caller of `runNamesSession` outside `runBinding.ts`. The helper is `run.sessionId === id` behind a name, which the
 *  equality detector cannot see, so wrapping a site in it must not lower the census silently: each caller is pinned here with
 *  its exact count and a reason. A call counts under the helper's name, a local alias of its import or a namespace; any
 *  other reference (a re-export, a copy, a value passed on) is red in `runNamesSessionEscapes`, so no name can hide a call. These are id-string decisions by name, NOT routing through `bindingOf`/`childrenOf`; the
 *  exit measurement of the final routing slice accounts for them. */
export interface NamesSessionCaller { readonly file: string; readonly count: number; readonly why: string }

export const RUN_NAMES_SESSION_CALLERS: readonly NamesSessionCaller[] = [
  { file: 'server/src/coord/childReclaim.ts', count: 1,
    why: 'the minting run of a child marker is ONE run with no series in hand: it names the session or it does not (not-a-child)' },
  { file: 'server/src/coord/childSpent.ts', count: 1,
    why: 'the minting run is ONE run with no series in hand: childBirthOf asks only whether it names the session before it places a birth' },
  { file: 'server/src/childReclaimSweep.ts', count: 2,
    why: 'a hold candidate and a minting run are single runs with no series in hand: the sweep asks only whether the run names the session' },
  { file: 'server/src/sleepLane.ts', count: 1,
    why: 'the run a hold names is ONE run with no series in hand: heldKindOf asks only whether that run names this session (run-own)' },
];

const HELPER = 'runNamesSession';

/** Every reference to the helper in one source text, sorted into the CALLS (`runNamesSession(…)`, a call through a local
 *  alias of an aliased import `import { runNamesSession as n }`, or `ns.runNamesSession(…)` through a namespace import)
 *  and the ESCAPES: any other reference (a re-export under any name, a copy into a local, a destructure, a value passed
 *  on), each of which would let a call be made under a name the call count cannot see. An import specifier is neither. */
function runNamesSessionUsesOf(text: string, file: string): { calls: number; escapes: string[] } {
  const refs = identifierReferences(text, file, new Set([HELPER]));
  return {
    calls: refs.filter((r) => r.role === 'call').length,
    escapes: refs.filter((r) => r.role === 'other').map((r) => `${file}:${r.line}: ${r.context.slice(0, 120)}`),
  };
}

/** The calls of `runNamesSession` in one source text, under its own name, a local alias or a namespace (an import is not a call). */
export function runNamesSessionCallsOf(text: string, file: string): number {
  return runNamesSessionUsesOf(text, file).calls;
}

/** The references to `runNamesSession` in one source text that are neither its import nor a call (see `runNamesSessionUsesOf`). */
export function runNamesSessionEscapesOf(text: string, file: string): string[] {
  return runNamesSessionUsesOf(text, file).escapes;
}

/** Every escaping reference to `runNamesSession` under `server/src` outside `runBinding.ts`: the census of its callers is
 *  every way the helper is reached only while this is empty. */
export function runNamesSessionEscapes(root: string = REPO): string[] {
  const out: string[] = [];
  for (const f of tsFiles(root, 'server/src')) {
    const file = path.relative(root, f).split(path.sep).join('/');
    if (file === 'server/src/coord/runBinding.ts') continue;
    out.push(...runNamesSessionEscapesOf(readFileSync(f, 'utf8'), file));
  }
  return out;
}

/** The callers of `runNamesSession` under `server/src` outside `runBinding.ts`: file -> count. */
export function runNamesSessionCallers(root: string = REPO): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of tsFiles(root, 'server/src')) {
    const file = path.relative(root, f).split(path.sep).join('/');
    if (file === 'server/src/coord/runBinding.ts') continue;
    const n = runNamesSessionCallsOf(readFileSync(f, 'utf8'), file);
    if (n > 0) out[file] = n;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}
