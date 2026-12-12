// The coordination protocol's client. It exists because a repo may legitimately
// deny `Bash(curl:*)` — and on 2026-08-26 one did, which stopped a worker reading
// its mail entirely while the coordinator on the same programme kept working only
// because `resp=$(curl …)` slips past that matcher. The deny was doing its job on
// one session and being evaded by accident on the other.
//
// What makes this a client and not curl under another name is that its surface is
// CLOSED: no argument here is a URL, a host, or a path fragment. The address comes
// from config the agent does not supply; the route comes from a table; the only id
// that ever reaches a path template is one the table declared and the client
// validated. Those properties are the whole justification, so `ccrc-api-closed.test.ts`
// pins them as standing tests. THIS file pins the behaviour: the table's rows, the
// three-part output contract, and the refusals.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { hashLine } from '../src/auth/secret.js';
import { CCRC_API, ghContainedEnv, harnessBin } from './ccdWsHelpers.js';
import { clientRoutes } from './ccrcApiTable.js';
import { renderServerCaps, SERVER_CAPS, SERVER_CAPS_FILE } from '../../shared/api.js';
import { runClient, writeClientHome, type Run } from './ccrcApiClient.js';
import { OVERLORD_HISTORY_ARG_MAX_CHARS, OVERLORD_HISTORY_ARGS_MAX, OVERLORD_HISTORY_REQUEST_MAX_BYTES, readOverlordHistoryRequest } from '../../shared/overlordHistory.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { loopbackCurlFront } from './containedTools.js';

let home: string;
let server: Server;
let seen: { method: string; url: string; auth: string | undefined; body: string }[];
/** What the fake server answers next. A test sets it; the handler drains it. */
let reply: { code: number; body: string };

const TOKEN = 'z'.repeat(64);

beforeEach(async () => {
  home = mkTmp('ccrc-api-home-');
  seen = [];
  reply = { code: 200, body: '{"ok":true}' };
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({
        method: req.method ?? '', url: req.url ?? '',
        auth: req.headers['x-ccrc-mail-token'] as string | undefined, body,
      });
      res.writeHead(reply.code, { 'content-type': 'application/json' });
      res.end(reply.body);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;

  writeClientHome(home, `http://127.0.0.1:${port}`, TOKEN);
});

afterEach(async () => {
  await new Promise<void>((r) => { server.close(() => r()); });
  fs.rmSync(home, { recursive: true, force: true });
});

/** Runs the client in this file's fixture HOME (`ccrcApiClient.ts#runClient`, moved there, D-7320). */
const run = (args: string[], input?: string, overrides?: Record<string, string | undefined>): Promise<Run> =>
  runClient(home, args, input, overrides);

/** The two names this file used to have for one thing. `run` already captures
 *  both streams, so `runBoth` is the same call — kept as an alias only until the
 *  call sites below read as one vocabulary. */
const runBoth = run;

/** A tmux that ANSWERS, planted where `ghContainedEnv`'s poison cannot displace
 *  it: `ghContainedEnv` has `if (fs.existsSync(p)) continue;`, so the stub
 *  loop SKIPS a file already there, and `harnessBin` is the first PATH entry
 *  (`ghContainedEnv` prepends it to `PATH`). Every test plants before it
 *  calls `run`, so this is the tmux the client meets — NOT a vacuous fixture.
 *
 *  It logs argv to the SAME `$HOME/tmux-calls` the poison stub uses
 *  (`ghContainedEnv`'s `tmux` row), so `tmuxArgv()` reads one file whichever
 *  stub is in place, and a test can prove the pane was passed as an explicit
 *  target. */
const plantPane = (id: string, uuid = 'u-1234'): void => {
  fs.writeFileSync(path.join(harnessBin(home), 'tmux'),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/tmux-calls"\nprintf 'cc-${id}\\n'\n`,
    { mode: 0o755 });
  fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cc-sessions', `${id}.uuid`), `${uuid}\n`);
};

/** Every argv the tmux on PATH saw. Absent file == no calls. */
const tmuxArgv = (): string[] => {
  const p = path.join(home, 'tmux-calls');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [];
};

/** The repo root, taken from the client's own resolved path
 *  (`<root>/ccd/ccrc-api`) rather than from `import.meta.url` a second time. */
const root = path.resolve(CCRC_API, '../..');

/** One skill corpus's identity fence: the two parameter expansions a session
 *  runs against `whoami`'s stdout, EXTRACTED from `SKILL.md` rather than
 *  retyped here. Retyped they would be a second copy of the coupling; extracted
 *  they ARE it, so the case below reds on a drift on either side — this
 *  command's `printf` byte format, or the corpora's slicing of it.
 *
 *  D-1416, and the reason it needs its own case: the skills' dependency on this
 *  output is TEXTUAL, and the `JSON.parse(r.stdout)` case in the whoami describe
 *  below — the only other test of it — constrains neither whitespace nor
 *  punctuation. Measured: one space after each colon in `cmd_whoami`'s `printf`
 *  leaves every other assertion in this file GREEN while both corpora derive
 *  `id={` and `uuid={` — a malformed identity on every session on the fleet.
 *  (Key ORDER is safe without a pin: `"uuid":"` cannot satisfy `*"id":"`,
 *  because of the quote in front of it. It is the bytes between the keys that
 *  were unpinned.) */
const identityFence = (skill: 'coordinator' | 'worker'): string => {
  const md = fs.readFileSync(path.join(root, `ccd/${skill}-skill/SKILL.md`), 'utf8');
  const lines = md.split('\n').filter((l) => /^(id|uuid)=\$\{who#/.test(l));
  expect(lines, `${skill}: expected exactly the two identity expansions`).toHaveLength(2);
  return lines.join('\n');
};

/** Runs a shell fragment under bash with `input` on stdin, answering its stdout.
 *  `who=$(cat)` at the call site is `who=$(… whoami)` in the corpora: command
 *  substitution strips the trailing newline on both sides. */
const sh = (script: string, input: string): Promise<string> =>
  new Promise<string>((resolve) => {
    const child = spawn('bash', ['-c', script]);
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stdin.on('error', (e: NodeJS.ErrnoException) => { if (e.code !== 'EPIPE') throw e; });
    child.stdin.end(input);
    child.on('close', () => resolve(out));
  });

/** The client's own ROUTES table, read from the client. Hoisted because the
 *  prose pin below needs the SAME derivation the row-set assertion uses — a
 *  second copy of this slice is exactly how the two would come to disagree,
 *  which is the fault the pin exists to catch one level up.
 *
 *  Read through `ccrcApiTable.ts#clientRoutes`, the one reader of the table
 *  (D-7320), whose key class allows a HYPHEN: `runs items-list` is the first
 *  two-word verb, and a `[a-z.]+` class silently DROPPED it (D-843) — that is
 *  the whole reason this reads the client instead of counting the `ROWS` table
 *  below. */
const routeKeys = (): string[] => clientRoutes().map((r) => r.key);

describe('the closed route table', () => {
  // One case per row of the table, method AND path, because a table is only a
  // table if every row is reachable and lands where it says. The ids here are
  // deliberately plain: the id-validation cases live in their own describe.
  // The four claimant rows carry a fourth element, the question door family's path the row names (D-7325), sent in
  // place of the third only while the server advertises `questions-v1` (the describe below); with no cap file, as
  // every row here runs, each row sends its own path.
  const ROWS: [string[], string, string, string?][] = [
    [['runs', 'list'], 'GET', '/api/runs'],
    [['runs', 'open'], 'POST', '/api/runs'],
    [['runs', 'dispatch', '12'], 'POST', '/api/runs/12/dispatch'],
    [['runs', 'advance', '12'], 'POST', '/api/runs/12/advance'],
    [['runs', 'close', '12'], 'POST', '/api/runs/12/close'],
    [['runs', 'items', '12'], 'POST', '/api/runs/12/items'],
    [['runs', 'items-list', '12'], 'GET', '/api/runs/12/items'],
    [['runs', 'end-request', '12'], 'POST', '/api/runs/12/end-request'],
    [['runs', 'signals', '12'], 'GET', '/api/runs/12/signals'],
    // The coordinator's escalation/demotion/manual-override door (routing
    // spec 2026-09-14 §5.3, slice 5, Task 4) — never `ccd route` directly.
    [['runs', 'route', '12'], 'POST', '/api/runs/12/route'],
    [['runs', 'review-rounds', '12'], 'POST', '/api/runs/12/review-rounds'],
    [['mail', 'list'], 'GET', '/api/mail'],
    [['mail', 'send'], 'POST', '/api/mail'],
    [['mail', 'fetch', '7'], 'GET', '/api/mail/7'],
    [['mail', 'ack', '7'], 'POST', '/api/mail/7/ack'],
    // The inbox read (D-6780): the pane's pair in the query, so it runs in a pane. The fixture's `{"ok":true}` is not an
    // inbox answer, so the run reads once and acks nothing (`ccrc-api-inbox.test.ts` drives the acks).
    [['mail', 'inbox'], 'GET', '/api/mail/inbox'],
    [['peers', 'list'], 'GET', '/api/peers'],
    [['lifecycle', 'list'], 'GET', '/api/lifecycle'],
    [['claims', 'list'], 'GET', '/api/claims'],
    [['claims', 'take'], 'POST', '/api/claims'],
    [['claims', 'release', '3'], 'POST', '/api/claims/3/release'],
    [['ledger', 'list'], 'GET', '/api/ledger'],
    [['ledger', 'allocate'], 'POST', '/api/ledger/deviations'],
    // The landing line's read (landing order wave 5e, D-7625).
    [['landing', 'show'], 'GET', '/api/landing'],
    [['landing', 'entries'], 'POST', '/api/landing/entries'],
    [['landing', 'order'], 'POST', '/api/landing/order'],
    [['asks', 'list'], 'GET', '/api/asks'],
    // The claimant's two ask rows: the question door family's path since the old doors retired (K5 Q3l, D-7324).
    [['asks', 'answer', '7'], 'POST', '/api/questions/ask-7/rule'],
    [['asks', 'release', '7'], 'POST', '/api/questions/ask-7/release'],
    // The durable feed, filterable by programme (cross-repo programmes §4). A
    // NEW ROW rather than a `--program` on some existing one: the table is the
    // client's own contract and grows by a row, never by a URL argument.
    [['feed', 'list'], 'GET', '/api/feed'],
    // The coordinator's explicit intent declaration (delegation broker wave 3, Task 15). The one row with a grammar of its
    // own, `coordinators intent <set|clear> --session <id>`; the id in the path is derived from the pane, never from the flag.
    [['coordinators', 'intent', 'set', '--session', 'demo-ws'], 'POST', '/api/coordinators/demo-ws/intent'],
    // The lease's retain door (delegation broker wave 5, PR8, W5-R15): the id in the path is the lease id, the body rides `--json`.
    [['leases', 'retain', 'lease-7'], 'POST', '/api/leases/lease-7/retain'],
    // The child's PermissionRequest hook's three rows (coordinator-first routing, plan Task 14, D-5297).
    [['approvals', 'request'], 'POST', '/api/approvals'],
    [['approvals', 'ruling', '41', '--nonce', '0123456789abcdef0123456789abcdef'], 'GET', '/api/approvals/41/ruling'],
    [['approvals', 'key'], 'GET', '/api/approvals/key'],
    // The claimant's three rows (coordinator-first routing, plan Task 16, D-5298).
    [['approvals', 'rule', '41'], 'POST', '/api/questions/approval-41/rule'],
    [['approvals', 'release', '41'], 'POST', '/api/questions/approval-41/release'],
    [['approvals', 'show', '41'], 'GET', '/api/approvals/41'],
    // The test box's two rows (test box plan TB9, D-7411, D-7554): its status block and the update lane's tools sync.
    [['testbox', 'status'], 'GET', '/api/testbox'],
    [['testbox', 'tools-sync'], 'POST', '/api/testbox/tools-sync'],
    // The box frames recipe's one read (Desktop polish wave 187).
    [['testbox', 'frames'], 'GET', '/api/testbox/frames'],
    // The programme ledgers' nine rows (plan PL3): items by programme slug, item moves by item id, Goals by slug.
    [['items', 'raise', 'prog-a'], 'POST', '/api/programmes/prog-a/items'],
    [['items', 'list', 'prog-a'], 'GET', '/api/programmes/prog-a/items'],
    [['items', 'confirm', '7'], 'POST', '/api/items/7/confirm'],
    [['items', 'return', '7'], 'POST', '/api/items/7/return'],
    [['items', 'withdraw', '7'], 'POST', '/api/items/7/withdraw'],
    [['items', 'block', '7'], 'POST', '/api/items/7/blocking'],
    // The three goals writes fill the pane's pair and refuse a body that names it (review 2240 F1), so each runs in a pane.
    [['goals', 'pin', 'prog-a', '--json', '-'], 'POST', '/api/programmes/prog-a/spec'],
    [['goals', 'modify', 'prog-a', '--json', '-'], 'POST', '/api/programmes/prog-a/modifications'],
    [['goals', 'merged', 'prog-a', '--json', '-'], 'POST', '/api/programmes/prog-a/modifications/merged'],
    // The goals read (autonomy-default wave A2, D-8126): the pin, `doneWhen` and the open items, behind `goals-read-v1`.
    [['goals', 'show', 'prog-a'], 'GET', '/api/programmes/prog-a/goals'],
    // The thirteen Linear rows (D-7669, #1444; `link` since D-8141): every one derives the pane's identity into its query, so each runs in a pane.
    // The coordinator's call record (autonomy-default wave A3, D-8126), behind `calls-v1`; it fills identity from the pane, so it runs in a pane.
    [['calls', 'record', 'prog-a', '--json', '-'], 'POST', '/api/coord/programmes/prog-a/calls'],
    // What a programme says is left (Overlord W2 remaining work A); it appends identity from the pane, so it runs in a pane.
    [['programme', 'remaining', 'prog-a', '--json', '-'], 'POST', '/api/coord/programmes/prog-a/remaining'],
    [['programme', 'outcome', 'prog-a', '--json', '-'], 'POST', '/api/coord/programmes/prog-a/flow-outcome'],
    // The coordinator's request doors (Overlord W2), behind `overlord-route-v1`; they append identity from the pane, so they run
    // in a pane. `ccrc-api-request-doors.test.ts` holds their gate and their splice.
    [['request', 'ack', '7', '--json', '-'], 'POST', '/api/requests/7/ack'],
    [['request', 'decline', '7', '--json', '-'], 'POST', '/api/requests/7/decline'],
    [['request', 'blocked', '7', '--json', '-'], 'POST', '/api/requests/7/blocked'],
    [['request', 'failed', '7', '--json', '-'], 'POST', '/api/requests/7/failed'],
    [['linear', 'workspaces'], 'GET', '/api/linear/proxy/workspaces'],
    [['linear', 'teams'], 'GET', '/api/linear/proxy/teams'],
    [['linear', 'issue', 'AAA-12'], 'GET', '/api/linear/proxy/issues/AAA-12'],
    [['linear', 'search'], 'POST', '/api/linear/proxy/search'],
    [['linear', 'comments', 'AAA-12'], 'GET', '/api/linear/proxy/issues/AAA-12/comments'],
    [['linear', 'statuses'], 'GET', '/api/linear/proxy/statuses'],
    [['linear', 'projects'], 'GET', '/api/linear/proxy/projects'],
    [['linear', 'labels'], 'GET', '/api/linear/proxy/labels'],
    [['linear', 'users'], 'GET', '/api/linear/proxy/users'],
    [['linear', 'create'], 'POST', '/api/linear/proxy/issues'],
    [['linear', 'update', 'AAA-12'], 'POST', '/api/linear/proxy/issues/AAA-12'],
    [['linear', 'comment', 'AAA-12'], 'POST', '/api/linear/proxy/issues/AAA-12/comments'],
    [['linear', 'link', 'AAA-12'], 'POST', '/api/linear/proxy/issues/AAA-12/links'],
    // The linking standard's read (D-8147): the pane's own project's team key, override and measured visibility. The identity
    // rides the query, as the Linear rows' does, so it runs in a pane.
    [['linking', 'show'], 'GET', '/api/linking'],
    // A coordinator's suggestion of a team (D-8808): a POST whose body the caller writes and whose identity this client fills, so it runs in a pane.
    [['linking', 'suggest', '--json', '-'], 'POST', '/api/linking/suggest'],
    // The Overlord's confirm of a team candidate (D-8809): the suggestion row's form; the door process sends it fenced.
    [['linking', 'confirm', '--json', '-'], 'POST', '/api/linking/confirm'],
    // The one attached-issues capture (linear-hierarchy wave 8): the suggestion row's form, taken once by a coordinator.
    [['linking', 'capture', '--json', '-'], 'POST', '/api/linking/attached-capture'],
    // The start report (Overlord W1a): the session hook's report of its own SessionStart.
    [['sessions', 'start', 'lane-a-project-a'], 'POST', '/api/sessions/lane-a-project-a/start'],
    [['sessions', 'loads', 'lane-a-project-a'], 'POST', '/api/sessions/lane-a-project-a/start/loads'],
    [['sessions', 'act-key', 'lane-a-project-a'], 'POST', '/api/sessions/lane-a-project-a/act-key'],
    [['sessions', 'report', 'lane-a-project-a'], 'POST', '/api/sessions/lane-a-project-a/report'],
    [['sessions', 'card', 'lane-a-project-a'], 'GET', '/api/sessions/lane-a-project-a/card'],
    // The replay quiz's record (Overlord W1a quiz record): the operator's `ccrc quiz-record` posts its body through this row.
    [['quiz', 'record'], 'POST', '/api/continuity/quiz-runs'],
    // The unattended confirmation and the coordinator's Live (run 3212).
    [['quiz', 'confirm', '12'], 'POST', '/api/continuity/quiz-runs/12/confirm'],
    [['quiz', 'live'], 'POST', '/api/continuity/quiz-baseline/live'],
    [['quiz', 'status'], 'POST', '/api/continuity/quiz-status'],
    // The note door (Overlord W1a, the notes piece): a session's own notes; every row fills the pane's pair, so each runs in a pane.
    [['note', 'add', 'lane-a-project-a', '--json', '-'], 'POST', '/api/sessions/lane-a-project-a/notes'],
    [['note', 'close', 'lane-a-project-a', '--json', '-'], 'POST', '/api/sessions/lane-a-project-a/notes'],
    [['note', 'list', 'lane-a-project-a'], 'GET', '/api/sessions/lane-a-project-a/notes'],
    [['note', 'handover', 'lane-a-project-a', '--json', '-'], 'POST', '/api/sessions/lane-a-project-a/handover'],
    // The probe door (Overlord, the probes piece): the raw page read takes the session id; `probe answer` takes none, its id is the
    // pane's, derived (`demo-ws` here). Both fill the pane's pair, so both run in a pane.
    [['sessions', 'probe', 'lane-a-project-a'], 'GET', '/api/sessions/lane-a-project-a/probe'],
    [['probe', 'answer', '--json', '-'], 'POST', '/api/sessions/demo-ws/probe'],
    // The plan verbs (D-8181): by programme slug; every one but `show` carries the pane's identity in the query, so runs in a pane.
    [['plan', 'put', 'prog-a'], 'POST', '/api/programmes/prog-a/plan'],
    [['plan', 'show', 'prog-a'], 'GET', '/api/programmes/prog-a/plan'],
    [['plan', 'met', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/met'],
    [['plan', 'ticket-add', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/tickets'],
    [['plan', 'ticket-move', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/tickets/move'],
    [['plan', 'epic-drop', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/epics/drop'],
    [['plan', 'close', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/close'],
    // `plan phase-ref` (programme work map WM0): like its siblings, the pane's identity in the query.
    [['plan', 'phase-ref', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/phases/refs'],
    // `plan ticket-done` (programme work map WM1): like its siblings, the pane's identity in the query.
    [['plan', 'ticket-done', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/tickets/done'],
    // The inbound path's two (D-8183): `take` by programme slug, `triage` by Linear team key; both carry the pane's identity in the query.
    [['plan', 'take', 'prog-a'], 'POST', '/api/programmes/prog-a/plan/take'],
    [['plan', 'triage', 'AAA'], 'POST', '/api/teams/AAA/plan/triage'],
    [['plan', 'map-propose', 'AAA'], 'POST', '/api/teams/AAA/plan/map'],
    // The timers (Overlord W1a, the timers piece): parsed whole by `parse_timer`, every one fills the pane's pair, so each runs in a pane.
    [['timer', 'set', '2h', 'check the checks'], 'POST', '/api/timers'],
    [['timer', 'list'], 'GET', '/api/timers'],
    [['timer', 'cancel', '12'], 'POST', '/api/timers/12/cancel'],
    // The Overlord's inbox (Overlord W1, the inbox piece): the pane's pair rides the query of the two reads and the body of the acknowledgement.
    [['overlord', 'inbox'], 'GET', '/api/overlord/inbox'],
    [['overlord', 'messages', '12'], 'GET', '/api/overlord/messages/12'],
    [['overlord', 'acknowledge', '12'], 'POST', '/api/overlord/messages/12/acknowledge'],
    // The Overlord's history read (Overlord W1, PR B1): parsed whole by `parse_overlord_history`, the pane's pair last in the body it builds.
    [['overlord', 'history', 'search', '--all', 'deploy'], 'POST', '/api/overlord/history'],
    // The Overlord's cursor read of the sequence (Overlord W1, sequence C): the pane's pair in the query, after the cursor's keys.
    [['overlord', 'sequence', '--after', '7'], 'GET', '/api/overlord/sequence'],
    // The Overlord's board (Overlord W1, PR B2): no keys of its own, the pane's pair in the query.
    [['overlord', 'board'], 'GET', '/api/overlord/board'],
    // The Overlord's reader doors (Overlord W2r PR 1, C94): the documents read's body gets the pane's pair last; the four GETs
    // carry it in the query, as the board.
    [['overlord', 'docs', '--json', '-'], 'POST', '/api/overlord/docs'],
    [['overlord', 'item', '12'], 'GET', '/api/overlord/items/12'],
    [['overlord', 'story', 'prog-a'], 'GET', '/api/overlord/programmes/prog-a/story'],
    [['overlord', 'landing', '--project', 'project-a'], 'GET', '/api/overlord/landing'],
    [['overlord', 'feed'], 'GET', '/api/overlord/feed'],
    // The name pool's two Overlord doors (delegated rulings PR 13): the read of one ask carries the pane's pair in the query, as the
    // inbox's reads; the door's batch gets it last in the body.
    [['overlord', 'name-pool-read', '12'], 'GET', '/api/overlord/name-pool/12'],
    [['overlord', 'name-pool', '--json', '-'], 'POST', '/api/overlord/name-pool'],
    // The Overlord's act read (Overlord W2 act reads A): the programme slug in the query, answered to the box token.
    [['acts', 'list', '--programme', 'prog-a'], 'GET', '/api/acts'],
    // The coordinator's comment doors (section comments SC3): each derives the pane's pair, so each runs in a pane.
    // `ccrc-api-comments.test.ts` holds their bodies, their refusals and the read's envelope print.
    [['comments', 'list', 'prog-a'], 'GET', '/api/programmes/prog-a/doc-comments'],
    [['comments', 'read', '7'], 'POST', '/api/doc-comments/7/read'],
    [['comments', 'answer', '7', '--json', '-'], 'POST', '/api/doc-comments/7/answer'],
    // The kit a hand run starts with (Kit W3 PR B): the role and the project in the query, answered to the box token.
    [['kit', 'route', '--role', 'plain', '--project', 'project-a'], 'GET', '/api/kit/route'],
    // The credential gateway's two rows (Kit W4, Task 11): `ccrc-mcp`'s calls. With no `CCRC_LAUNCH_ID` the launch is the pane's,
    // so each runs in a pane. `ccrc-mcp.test.ts` holds their bodies, the launch's rules and the credential header.
    [['gateway', 'tools'], 'POST', '/api/gateway/tools'],
    [['gateway', 'call', '--service', 'linear', '--tool', 'linear_issue', '--json', '-'], 'POST', '/api/gateway/call'],
    // The work state (collaboration section 3, Task 7): the pane's own id is derived, so each runs in a pane;
    // `ccrc-api-work-state.test.ts` holds the bodies, the query, the refusals and the gate.
    [['work-state', 'set', '--json', '-'], 'POST', '/api/sessions/demo-ws/work-state'],
    [['work-state', 'show'], 'GET', '/api/sessions/demo-ws/work-state'],
  ];

  it.each(ROWS)('%s -> %s %s', async (args, method, url, family) => {
    const paned = (args[0] === 'asks' && args[1] === 'list') || args[0] === 'coordinators'
      || (args[0] === 'approvals' && args[1] === 'show') || args[0] === 'linear' || args[0] === 'linking' || (args[0] === 'plan' && args[1] !== 'show') || (args[0] === 'runs' && args[1] === 'review-rounds')
      || args[0] === 'calls' || args[0] === 'programme' || (args[0] === 'goals' && args[1] !== 'show') || (args[0] === 'mail' && args[1] === 'inbox') || (args[0] === 'sessions' && (args[1] === 'card' || args[1] === 'probe')) || args[0] === 'note' || args[0] === 'probe' || args[0] === 'timer' || args[0] === 'overlord'
      || args[0] === 'request' || args[0] === 'comments' || args[0] === 'gateway' || args[0] === 'work-state';
    if (paned) plantPane('demo-ws');
    await run(args as string[], args.includes('--json') ? '{"class":"routine","text":"q"}' : undefined,
      paned ? { TMUX_PANE: '%7', CCRC_LAUNCH_ID: undefined } : undefined);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.method).toBe(method);
    // Query strings are the caller's (`mail list --to x` appends one); the path
    // is the table's, so compare the path half exactly.
    expect(seen[0]!.url.split('?')[0]).toBe(url);
    // The row's fifth field, read through the one reader of the table (D-7320): the family's template on the four
    // claimant rows from Q3j; none on any row since Q3l (D-7324), whose path is the family's own.
    const row = clientRoutes().find((r) => r.key === `${args[0]}.${args[1]}`)!;
    expect(row.family === null ? null : row.family.replace('{id}', args[2]!)).toBe(family ?? null);
  });

  it('has exactly the rows exercised above — the table is read from the client, not from here', () => {
    // Counting `ROWS` alone would be self-referential: adding a row to the
    // client and not to this file would pass. Measured while writing this —
    // planting an eighteenth row in `ccd/ccrc-api` left `expect(ROWS).toHaveLength(17)`
    // green. So the client's own table is the input, and this asserts the two
    // sets AGREE. A new row is now red until it is exercised.
    const keys = routeKeys();
    expect(keys.sort()).toEqual(ROWS.map(([a]) => `${a[0]}.${a[1]}`).sort());
    // Stated separately so the number itself is a claim someone has to edit.
    // D-688: `POST /api/coord/pause` was inferred from routes.ts rather than
    // measured from the callers, and coordinator clause 4 forbids a session
    // from touching that file at all. Its absence is a decision.
    //
    // Twenty-four since `runs.route` (routing slice 5, Task 4's escalation
    // door) landed.
    // Twenty-five since `coordinators.intent` (delegation broker wave 3, Task 15).
    // Twenty-eight since the approvals rows (coordinator-first routing, plan Task 14).
    // Thirty-one since the claimant's approvals rows (plan Task 16).
    // Thirty-three since the test box's status and tools-sync rows (test box plan TB9, D-7411).
    // Thirty-four since the landing line's read (landing order wave 5e, D-7625).
    // Forty-six since the twelve Linear rows (D-7669, #1444).
    // Fifty-five since the programme ledgers' nine (plan PL3).
    // Fifty-seven since the landing line's two attributed writes (landing order wave 5f).
    // Fifty-eight since `leases.retain` (delegation broker wave 5, PR8, W5-R15).
    // Fifty-nine since `runs.review-rounds` (the coordinator's review-cap extension, D-8125).
    // Sixty since `linear.link` (D-8141).
    // Sixty-one since `runs.end-request` (D-8076, the runs rebuild's wave B6).
    // Sixty-two since `linking.show` (D-8147).
    // Sixty-three since `goals.show` (autonomy-default wave A2, D-8126).
    // Sixty-four since `calls.record` (autonomy-default wave A3, D-8126).
    // Sixty-five since `mail.inbox` (mail inbox, D-6780).
    // Seventy-two since the seven `plan` rows (D-8181).
    // Seventy-three since `sessions.start` (Overlord W1a, the start report).
    // Seventy-four since `sessions.card` (Overlord W1a, the card piece).
    // Seventy-eight since the note door's four (Overlord W1a, the notes piece).
    // Eighty-one since the three `timer` rows (Overlord W1a, the timers piece); eighty-three since the probe door's two (Overlord,
    // the probes piece): `sessions.probe` and `probe.answer`.
    // Eighty-four since `sessions.loads` (Overlord W1 sandbox, the loads report).
    // Eighty-five since `programme.remaining` (Overlord W2 remaining work A).
    // Eighty-six since `plan.phase-ref` (programme work map WM0); eighty-eight since `plan.take` and `plan.triage` (D-8183).
    // Eighty-nine since `quiz.record` (Overlord W1a quiz record; coordinator ruling, slug quiz-record-posts-through-the-client).
    // Ninety since `sessions.act-key` (Overlord W1 door process A1); ninety-one since `plan.ticket-done` (programme work map WM1);
    // ninety-two since `sessions.report` (Overlord W1 door process B1).
    // Ninety-three since `plan.map-propose` (the per-team migration, D-8186); ninety-four since `linking.suggest` (D-8808);
    // ninety-five since `linking.confirm` (D-8809); ninety-eight since `quiz.confirm`, `quiz.live` and `quiz.status` (run 3212, the unattended quiz).
    // One hundred and one since `overlord.inbox`, `overlord.messages` and `overlord.acknowledge` (Overlord W1, the inbox piece).
    // One hundred and two since `overlord.history` (Overlord W1, PR B1, the history door).
    // One hundred and three since `overlord.sequence` (Overlord W1, sequence C, the cursor read).
    // One hundred and four since `overlord.board` (Overlord W1, PR B2, the board).
    // One hundred and five since `testbox.frames` (Desktop polish wave 187, the box frames read).
    // One hundred and ten with `acts.list` (Overlord W2 act reads A, the act read), beside the coordinator's request doors.
    // One hundred and eleven with `programme.outcome` (Flows wave 3b, shadow only).
    // One hundred and fourteen with `comments.list`, `comments.read` and `comments.answer` (section comments SC3, the
    // coordinator's side).
    // One hundred and fifteen with `kit.route` (Kit W3 PR B, the hand run's kit read).
    // One hundred and seventeen with `gateway.tools` and `gateway.call` (Kit W4, Task 11, the credential gateway's rows).
    // One hundred and twenty-two with `overlord.docs`, `overlord.item`, `overlord.story`, `overlord.landing` and `overlord.feed`
    // (Overlord W2r PR 1, the reader doors, C94).
    // One hundred and twenty-four with `overlord.name-pool-read` and `overlord.name-pool` (delegated rulings PR 13, the name pool).
    // One hundred and twenty-six with `work-state.set` and `work-state.show` (collaboration section 3, Task 7).
    // One hundred and twenty-seven with `linking.capture` (linear-hierarchy wave 8, the one attached-issues capture).
    expect(keys).toHaveLength(127);
  });

  it('states the row count in prose as the number the table actually holds', () => {
    const n = routeKeys().length;
    const WORDS: Record<number, string> = {
      15: 'fifteen', 16: 'sixteen', 17: 'seventeen', 18: 'eighteen',
      19: 'nineteen', 20: 'twenty', 21: 'twenty-one', 22: 'twenty-two',
      23: 'twenty-three', 24: 'twenty-four', 25: 'twenty-five', 26: 'twenty-six',
      27: 'twenty-seven', 28: 'twenty-eight', 29: 'twenty-nine', 30: 'thirty', 31: 'thirty-one',
      32: 'thirty-two', 33: 'thirty-three', 34: 'thirty-four', 35: 'thirty-five', 36: 'thirty-six',
      37: 'thirty-seven', 38: 'thirty-eight', 39: 'thirty-nine', 40: 'forty', 41: 'forty-one', 42: 'forty-two',
      43: 'forty-three', 44: 'forty-four', 45: 'forty-five', 46: 'forty-six', 47: 'forty-seven', 48: 'forty-eight',
      49: 'forty-nine', 50: 'fifty', 51: 'fifty-one', 52: 'fifty-two', 53: 'fifty-three', 54: 'fifty-four', 55: 'fifty-five',
      56: 'fifty-six', 57: 'fifty-seven', 58: 'fifty-eight', 59: 'fifty-nine', 60: 'sixty', 61: 'sixty-one', 62: 'sixty-two', 63: 'sixty-three', 64: 'sixty-four', 65: 'sixty-five', 66: 'sixty-six', 67: 'sixty-seven', 68: 'sixty-eight', 69: 'sixty-nine', 70: 'seventy', 71: 'seventy-one', 72: 'seventy-two', 73: 'seventy-three', 74: 'seventy-four', 75: 'seventy-five', 76: 'seventy-six', 77: 'seventy-seven', 78: 'seventy-eight',
      79: 'seventy-nine', 80: 'eighty', 81: 'eighty-one', 82: 'eighty-two', 83: 'eighty-three', 84: 'eighty-four', 85: 'eighty-five', 86: 'eighty-six', 87: 'eighty-seven', 88: 'eighty-eight', 89: 'eighty-nine', 90: 'ninety', 91: 'ninety-one', 92: 'ninety-two', 93: 'ninety-three', 94: 'ninety-four', 95: 'ninety-five', 96: 'ninety-six', 97: 'ninety-seven', 98: 'ninety-eight', 99: 'ninety-nine', 100: 'one-hundred', 101: 'one-hundred-and-one', 102: 'one-hundred-and-two', 103: 'one-hundred-and-three', 104: 'one-hundred-and-four', 105: 'one-hundred-and-five', 106: 'one-hundred-and-six', 107: 'one-hundred-and-seven', 108: 'one-hundred-and-eight', 109: 'one-hundred-and-nine', 110: 'one-hundred-and-ten', 111: 'one-hundred-and-eleven', 112: 'one-hundred-and-twelve', 113: 'one-hundred-and-thirteen',
      114: 'one-hundred-and-fourteen', 115: 'one-hundred-and-fifteen', 116: 'one-hundred-and-sixteen', 117: 'one-hundred-and-seventeen',
      118: 'one-hundred-and-eighteen', 119: 'one-hundred-and-nineteen', 120: 'one-hundred-and-twenty', 121: 'one-hundred-and-twenty-one',
      122: 'one-hundred-and-twenty-two', 123: 'one-hundred-and-twenty-three', 124: 'one-hundred-and-twenty-four', 125: 'one-hundred-and-twenty-five', 126: 'one-hundred-and-twenty-six',
      127: 'one-hundred-and-twenty-seven',
    };
    const want = WORDS[n];
    expect(want, `the ROUTES table outgrew this test's word list at ${n}`).toBeDefined();

    const src = fs.readFileSync(CCRC_API, 'utf8');
    // TWO ANCHORED SITES, not a sweep over every numeral in the file — and the
    // difference matters: `ccrc-api` opens with "twelve permission denials in one
    // wave", which is HISTORY and must stay exactly as written. A blanket scan
    // would demand that sentence say eighteen. Each regex fails loudly when its
    // own anchor moves, so a deleted sentence reds here rather than passing on an
    // empty match — `passage()`'s lesson, applied to two one-line slices.
    const SITES: [string, RegExp][] = [
      ['the closed-surface bullet', /The route comes from ROUTES below, ([A-Za-z-]+) rows/],
      ['the ROUTES table header', /\n#\s*([A-Za-z-]+) rows\b/],
    ];
    for (const [name, re] of SITES) {
      const m = src.match(re);
      expect(m, `${name}: the anchor this pin reads is gone from ccd/ccrc-api`).not.toBeNull();
      expect(m![1]!.toLowerCase(), `${name} states a row count this table does not have`).toBe(want);
    }
    // The header anchor is a FIRST-match read, so it is only honest while it is
    // unique. A second `# <word> rows` line anywhere in the client would make
    // this pin silently watch the wrong one.
    expect([...src.matchAll(/\n#\s*([A-Za-z-]+) rows\b/g)].length,
      'the ROUTES-table header anchor is no longer unique in ccd/ccrc-api').toBe(1);
  });

  it('W5-R15: leases.retain is a POST row with a path id the client checks against SAFE_RE, and sends nothing for a bad one', async () => {
    const row = clientRoutes().find((r) => r.key === 'leases.retain');
    expect(row, 'the table has no [leases.retain] row').toBeDefined();
    expect(row!.method).toBe('POST');
    expect(row!.path).toBe('/api/leases/{id}/retain');
    await run(['leases', 'retain', '../x', '--json', '-'], '{"byId":"coord-a-demo","byUuid":"u"}');
    expect(seen, 'a lease id that is not SAFE_RE-plain was sent').toHaveLength(0);
    await run(['leases', 'retain', 'lease-7', '--json', '-'], '{"byId":"coord-a-demo","byUuid":"u"}');
    expect(seen).toHaveLength(1);
    expect(seen[0]!.body).toBe('{"byId":"coord-a-demo","byUuid":"u"}');
  });

  it('has no verb that reaches the pause door', async () => {
    const r = await run(['coord', 'pause']);
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });
});

// Kit W5 (D-9274, review 4816 F3): `gateway call --tool` takes the gateway's tool grammar, a lowercase service then letters,
// digits, `_` and `-`, so a passthrough tool with a capital letter is sent; a name that is not a tool is refused unsent. The
// real client, so putting the lowercase-only check back reds the first case.
describe('gateway call --tool takes a passthrough tool name and refuses what is not one (D-9274)', () => {
  const pane = { TMUX_PANE: '%7', CCRC_LAUNCH_ID: undefined };
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('a tool with a capital letter (atlassian_getJiraIssue) is sent, its name in the body', async () => {
    plantPane('demo-ws');
    const r = await run(['gateway', 'call', '--service', 'atlassian', '--tool', 'atlassian_getJiraIssue', '--json', '-'], '{"issueIdOrKey":"AAA-1"}', pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url.split('?')[0]).toBe('/api/gateway/call');
    expect((JSON.parse(seen[0]!.body) as { tool: string }).tool).toBe('atlassian_getJiraIssue');
  });

  it('a tool name that starts with a hyphen (-x) is refused bad-args, unsent', async () => {
    plantPane('demo-ws');
    const r = await run(['gateway', 'call', '--service', 'atlassian', '--tool', '-x', '--json', '-'], '{}', pane);
    expect([r.status, errorOf(r)], r.stdout + r.stderr).toEqual([2, 'bad-args']);
    expect(seen).toEqual([]);
  });
});

describe('the four claimant rows send the question door family, and refuse locally only a current cap file without questions-v1 (D-7322, D-7324, D-7328)', () => {
  // `~/.ccrc/server-caps`, as `ccd-update-sync` writes it on a fleet node: `at`, the words, `end`. Only the four
  // claimant rows read it, through the one guarded call `census-w3/claimant.ts#capReaderCalls()` counts; no row here
  // puts a FIFO or any other blocking file at the path, because the reader's `<` open blocks on one (D-7339).
  const capFile = (): string => path.join(home, '.ccrc', SERVER_CAPS_FILE);
  const nowS = (): number => Math.floor(Date.now() / 1000);
  const writeCaps = (words: readonly string[] = SERVER_CAPS, at = nowS()): void => {
    fs.writeFileSync(capFile(), renderServerCaps(words, at));
  };
  const CLAIMANT: ReadonlyArray<readonly [string, string, string, 'ask' | 'approval', string]> = [
    ['asks', 'answer', '/api/questions/ask-7/rule', 'ask', '{"fromId":"parent","fromUuid":"u","optionIndexes":[0]}'],
    ['asks', 'release', '/api/questions/ask-7/release', 'ask', '{"fromId":"parent","fromUuid":"u"}'],
    ['approvals', 'rule', '/api/questions/approval-7/rule', 'approval', '{"fromId":"parent","fromUuid":"u","verdict":"allow","reason":"r"}'],
    ['approvals', 'release', '/api/questions/approval-7/release', 'approval', '{"fromId":"parent","fromUuid":"u"}'],
  ];

  it('the family rows are exactly the four claimant rows, read through clientRoutes(), the family their only path', () => {
    expect(clientRoutes().filter((r) => r.path.startsWith('/api/questions/')).map((r) => [r.key, r.path])).toEqual([
      ['asks.answer', '/api/questions/ask-{id}/rule'], ['asks.release', '/api/questions/ask-{id}/release'],
      ['approvals.rule', '/api/questions/approval-{id}/rule'], ['approvals.release', '/api/questions/approval-{id}/release'],
    ]);
    expect(clientRoutes().filter((r) => r.family !== null).map((r) => r.key), 'no row carries a second template').toEqual([]);
  });

  it.each(CLAIMANT)('%s %s, with a current cap file listing questions-v1, sends POST %s with the row\'s kind (%s) spliced first', async (group, verb, url, kind, body) => {
    writeCaps();
    const r = await run([group, verb, '7', '--json', '-'], body);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toEqual([{ method: 'POST', url, auth: TOKEN, body: `{"kind":"${kind}",${body.slice(1)}` }]);
  });

  it('the spliced kind is the row\'s: the same body is spliced ask on an asks row and approval on an approvals row', async () => {
    writeCaps();
    const body = '{"fromId":"parent","fromUuid":"u"}';
    await run(['asks', 'release', '7', '--json', '-'], body);
    await run(['approvals', 'release', '7', '--json', '-'], body);
    expect(seen.map((s) => [s.url, s.body])).toEqual([
      ['/api/questions/ask-7/release', '{"kind":"ask","fromId":"parent","fromUuid":"u"}'],
      ['/api/questions/approval-7/release', '{"kind":"approval","fromId":"parent","fromUuid":"u"}'],
    ]);
  });

  it('a body naming kind is left alone, so a contrary kind reaches the server (the byId fill\'s textual rule)', async () => {
    writeCaps();
    const bodies = ['{"fromId":"parent","fromUuid":"u","kind":"approval"}', '{ "kind" : "ask", "fromId":"parent","fromUuid":"u"}'];
    for (const b of bodies) await run(['asks', 'release', '7', '--json', '-'], b);
    expect(seen.map((s) => [s.url, s.body])).toEqual(bodies.map((b) => ['/api/questions/ask-7/release', b]));
  });

  it('a bodyless call is sent as the row\'s kind alone, and {} as the kind alone', async () => {
    writeCaps();
    await run(['approvals', 'rule', '7']);
    await run(['asks', 'answer', '7', '--json', '-'], ' { } ');
    expect(seen.map((s) => [s.url, s.body])).toEqual([
      ['/api/questions/approval-7/rule', '{"kind":"approval"}'], ['/api/questions/ask-7/rule', '{"kind":"ask"}'],
    ]);
  });

  it('a body that is not a JSON object is refused bad-body, exit 2, and nothing is sent', async () => {
    writeCaps();
    for (const b of ['[]', '"x"', '[{"kind":"ask"}]']) {
      const r = await run(['asks', 'answer', '7', '--json', '-'], b);
      expect([r.status, (JSON.parse(r.stdout) as { error: string }).error], b).toEqual([2, 'bad-body']);
    }
    expect(seen).toEqual([]);
  });

  // D-7328: the old doors are gone (K5 Q3l), so the fail direction is inverted on purpose. An absent, stale, torn or
  // future cap file sends the family, the only door left; only a current, well-formed file that omits questions-v1
  // is refused here, `no-questions-door`, and nothing is sent.
  it('an absent cap file sends the family, the kind spliced', async () => {
    const body = '{"fromId":"parent","fromUuid":"u","optionIndexes":[0]}';
    await run(['asks', 'answer', '7', '--json', '-'], body);
    expect(seen).toEqual([{ method: 'POST', url: '/api/questions/ask-7/rule', auth: TOKEN, body: `{"kind":"ask",${body.slice(1)}` }]);
  });

  it('a cap file 181 s old sends the family, the kind spliced', async () => {
    writeCaps(SERVER_CAPS, nowS() - 181);
    const body = '{"fromId":"parent","fromUuid":"u","verdict":"allow","reason":"r"}';
    await run(['approvals', 'rule', '7', '--json', '-'], body);
    expect(seen).toEqual([{ method: 'POST', url: '/api/questions/approval-7/rule', auth: TOKEN, body: `{"kind":"approval",${body.slice(1)}` }]);
  });

  it('a server that lists words without questions-v1 is refused locally, nothing sent', async () => {
    writeCaps(SERVER_CAPS.filter((w) => w !== 'questions-v1'));
    for (const [g, v, , , body] of CLAIMANT) {
      for (const b of [body, '[]']) {
        const r = await run([g, v, '7', '--json', '-'], b);
        expect([r.status, JSON.parse(r.stdout)], `${g} ${v} ${b}`).toEqual([2, { ok: false, error: 'no-questions-door',
          detail: 'the server this box talks to does not answer the question door family; update it before answering' }]);
      }
    }
    expect(seen).toEqual([]);
  });

  it('a current cap file listing no words, as a server older than the caps answer is recorded, is refused locally too', async () => {
    writeCaps([]);
    const r = await run(['asks', 'release', '7', '--json', '-'], '{"fromId":"parent","fromUuid":"u"}');
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'no-questions-door']);
    expect(seen).toEqual([]);
  });

  it('with that same current file, every non-claimant row sends a request byte-identical to its no-file request', async () => {
    // The coordinator's request doors (Overlord W2) are left out too: their word, `overlord-route-v1`, is not one of the defaults
    // yet, so a current file of the defaults refuses them; `ccrc-api-request-doors.test.ts` holds that gate.
    const keys = new Set([...CLAIMANT.map(([g, v]) => `${g}.${v}`), 'request.ack', 'request.decline', 'request.blocked', 'request.failed']);
    const rows: string[][] = [
      ['runs', 'list', '--closed', '1'], ['runs', 'open', '--json', '-'], ['runs', 'dispatch', '12'], ['runs', 'advance', '12'],
      ['runs', 'close', '12'], ['runs', 'items', '12'], ['runs', 'items-list', '12'], ['runs', 'end-request', '12'], ['runs', 'signals', '12'],
      ['runs', 'route', '12'], ['runs', 'review-rounds', '12', '--json', '-'], ['mail', 'list', '--to', 'x'], ['mail', 'send', '--json', '-'], ['mail', 'fetch', '7'],
      ['mail', 'ack', '7'], ['mail', 'inbox'], ['peers', 'list'], ['lifecycle', 'list'], ['claims', 'list'], ['claims', 'take', '--json', '-'],
      ['claims', 'release', '3'], ['ledger', 'list'], ['ledger', 'allocate', '--json', '-'], ['landing', 'show', '--project', 'project-a'],
      ['landing', 'entries', '--json', '-'], ['landing', 'order', '--json', '-'], ['asks', 'list'], ['feed', 'list'],
      ['coordinators', 'intent', 'set', '--session', 'demo-ws'], ['approvals', 'request', '--json', '-'],
      ['approvals', 'ruling', '41', '--nonce', '0123456789abcdef0123456789abcdef'], ['approvals', 'key'], ['approvals', 'show', '41'],
      ['testbox', 'status'], ['testbox', 'tools-sync'], ['testbox', 'frames', '--build', '2.1.332'], ['leases', 'retain', 'lease-7', '--json', '-'],
      ['items', 'raise', 'prog-a', '--json', '-'], ['items', 'list', 'prog-a', '--byId', 'demo-ws', '--byUuid', 'u-demo-ws'],
      ['items', 'confirm', '7', '--json', '-'], ['items', 'return', '7', '--json', '-'], ['items', 'withdraw', '7', '--json', '-'],
      ['items', 'block', '7', '--json', '-'], ['goals', 'pin', 'prog-a', '--json', '-'], ['goals', 'modify', 'prog-a', '--json', '-'],
      ['goals', 'merged', 'prog-a', '--json', '-'], ['goals', 'show', 'prog-a'], ['acts', 'list', '--programme', 'prog-a'],
      ['calls', 'record', 'prog-a', '--json', '-'],
      ['linear', 'workspaces'], ['linear', 'teams', '--workspace', 'ws-a'], ['linear', 'issue', 'AAA-12'],
      ['linear', 'search', '--json', '-'], ['linear', 'comments', 'AAA-12', '--limit', '5'], ['linear', 'statuses', '--team', 'AAA'],
      ['linear', 'projects'], ['linear', 'labels'], ['linear', 'users'], ['linear', 'create', '--json', '-'],
      ['linear', 'update', 'AAA-12', '--json', '-'], ['linear', 'comment', 'AAA-12', '--json', '-'],
      ['linear', 'link', 'AAA-12', '--json', '-'], ['linking', 'show'], ['linking', 'suggest', '--json', '-'], ['linking', 'confirm', '--json', '-'],
      ['linking', 'capture', '--json', '-'],
      ['plan', 'put', 'prog-a', '--json', '-'], ['plan', 'show', 'prog-a'], ['plan', 'met', 'prog-a', '--json', '-'],
      ['plan', 'ticket-add', 'prog-a', '--json', '-'], ['plan', 'ticket-move', 'prog-a', '--json', '-'],
      ['plan', 'epic-drop', 'prog-a', '--json', '-'], ['plan', 'close', 'prog-a', '--json', '-'],
      ['plan', 'phase-ref', 'prog-a', '--json', '-'], ['plan', 'ticket-done', 'prog-a', '--json', '-'],
      ['plan', 'take', 'prog-a', '--json', '-'], ['plan', 'triage', 'AAA', '--json', '-'], ['plan', 'map-propose', 'AAA', '--json', '-'],
      ['sessions', 'start', 'lane-a-project-a', '--json', '-'], ['sessions', 'loads', 'lane-a-project-a', '--json', '-'], ['sessions', 'act-key', 'lane-a-project-a', '--json', '-'], ['sessions', 'report', 'lane-a-project-a', '--json', '-'], ['sessions', 'card', 'lane-a-project-a'],
      ['note', 'add', 'lane-a-project-a', '--json', '-'], ['note', 'close', 'lane-a-project-a', '--json', '-'],
      ['note', 'list', 'lane-a-project-a'], ['note', 'handover', 'lane-a-project-a', '--json', '-'],
      ['timer', 'set', '2h', 'check the checks'], ['timer', 'list'], ['timer', 'cancel', '12'],
      ['overlord', 'inbox'], ['overlord', 'messages', '12'], ['overlord', 'acknowledge', '12'], ['overlord', 'history', 'search', '--all', 'deploy'],
      ['overlord', 'sequence', '--after', '7', '--limit', '50'], ['overlord', 'board'],
      ['overlord', 'docs', '--json', '-'], ['overlord', 'item', '7'], ['overlord', 'story', 'prog-a'],
      ['overlord', 'landing', '--project', 'project-a', '--pr', '12'], ['overlord', 'feed', '--program', 'prog-a', '--limit', '20'],
      ['overlord', 'name-pool-read', '12'], ['overlord', 'name-pool', '--json', '-'],
      ['sessions', 'probe', 'lane-a-project-a'], ['probe', 'answer', '--json', '-'],
      ['programme', 'remaining', 'prog-a', '--json', '-'],
      ['programme', 'outcome', 'prog-a', '--json', '-'],
      // Kit W3 PR B: the hand run's kit read.
      ['kit', 'route', '--role', 'plain', '--project', 'project-a'],
      // Kit W4, Task 11: the credential gateway's two rows.
      ['gateway', 'tools'], ['gateway', 'call', '--service', 'linear', '--tool', 'linear_issue', '--json', '-'],
      ['work-state', 'set', '--json', '-'], ['work-state', 'show'],
      ['quiz', 'record', '--json', '-'], ['quiz', 'confirm', '12', '--json', '-'], ['quiz', 'live', '--json', '-'], ['quiz', 'status', '--json', '-'],
      ['comments', 'list', 'prog-a'], ['comments', 'read', '7'], ['comments', 'answer', '7', '--json', '-'],
    ];
    expect(rows.map((a) => `${a[0]}.${a[1]}`).sort(), 'every non-claimant row, once').toEqual(routeKeys().filter((k) => !keys.has(k)).sort());
    plantPane('demo-ws');
    const pane = { TMUX_PANE: '%7' };
    const sendAll = async (): Promise<typeof seen> => {
      seen = [];
      for (const a of rows) await run(a, a.includes('--json') ? '{"title":"t","program":"p"}' : undefined, pane);
      return seen;
    };
    fs.rmSync(capFile(), { force: true });
    const without = await sendAll();
    // `work-state-v1` is advertised by the server's word line only from Task 9, so the current file here names it itself.
    writeCaps([...new Set([...SERVER_CAPS, 'work-state-v1'])]);
    const withFile = await sendAll();
    expect(without).toHaveLength(rows.length);
    expect(withFile).toEqual(without);
    // Two real client runs a row, about two hundred and forty in all: 14 s alone on a quiet box, and past the suite's 20 s
    // beside the rest of this file (measured when linear-hierarchy wave 8 added a row), so it carries a budget of its own.
  }, 60_000);
});

describe('goals show is gated on goals-read-v1 the way the claimant rows are gated on questions-v1 (D-8126)', () => {
  const capFile = (): string => path.join(home, '.ccrc', SERVER_CAPS_FILE);
  const nowS = (): number => Math.floor(Date.now() / 1000);
  const writeCaps = (words: readonly string[] = SERVER_CAPS, at = nowS()): void => {
    fs.writeFileSync(capFile(), renderServerCaps(words, at));
  };

  it('the row is a GET of the programme\'s goals that takes an id and no query key', () => {
    const row = clientRoutes().find((r) => r.key === 'goals.show');
    expect(row).toBeDefined();
    expect([row!.method, row!.path, row!.needsId, row!.query, row!.family]).toEqual(['GET', '/api/programmes/{id}/goals', true, [], null]);
  });

  it('the server advertises goals-read-v1', () => {
    expect(SERVER_CAPS).toContain('goals-read-v1');
  });

  it('sends GET with the box token header and prints the body, with a current file listing the word', async () => {
    writeCaps();
    reply = { code: 200, body: '{"ok":true,"goals":null,"openItems":[]}' };
    const r = await run(['goals', 'show', 'prog-a']);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('{"ok":true,"goals":null,"openItems":[]}');
    expect(seen).toEqual([{ method: 'GET', url: '/api/programmes/prog-a/goals', auth: TOKEN, body: '' }]);
  });

  it('a current cap file without goals-read-v1 refuses unsupported, exit 2, and sends nothing', async () => {
    writeCaps(SERVER_CAPS.filter((w) => w !== 'goals-read-v1'));
    const r = await run(['goals', 'show', 'prog-a']);
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'unsupported']);
    expect(seen).toEqual([]);
  });

  it('a current cap file listing no words refuses unsupported too', async () => {
    writeCaps([]);
    const r = await run(['goals', 'show', 'prog-a']);
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'unsupported']);
    expect(seen).toEqual([]);
  });

  it('an absent cap file sends', async () => {
    await run(['goals', 'show', 'prog-a']);
    expect(seen.map((s) => s.url)).toEqual(['/api/programmes/prog-a/goals']);
  });

  it('a stale cap file (181 s) sends, even one that omits the word', async () => {
    writeCaps(SERVER_CAPS.filter((w) => w !== 'goals-read-v1'), nowS() - 181);
    await run(['goals', 'show', 'prog-a']);
    expect(seen.map((s) => s.url)).toEqual(['/api/programmes/prog-a/goals']);
  });

  it('the other goals rows are not gated by the goals word', async () => {
    writeCaps(SERVER_CAPS.filter((w) => w !== 'goals-read-v1'));
    plantPane('demo-ws');
    await run(['goals', 'pin', 'prog-a', '--json', '-'], '{"specPath":"docs/superpowers/specs/2026-11-01-x-design.md"}', { TMUX_PANE: '%7' });
    expect(seen.map((s) => s.url)).toEqual(['/api/programmes/prog-a/spec']);
  });

  it('an id that is not SAFE_RE-plain is refused bad-id and nothing is sent', async () => {
    writeCaps();
    const r = await run(['goals', 'show', '../x']);
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'bad-id']);
    expect(seen).toEqual([]);
  });
});

describe('calls record fills identity from the pane, refuses a caller-named identity, and is gated on calls-v1 (D-8126)', () => {
  const capFile = (): string => path.join(home, '.ccrc', SERVER_CAPS_FILE);
  const nowS = (): number => Math.floor(Date.now() / 1000);
  const writeCaps = (words: readonly string[] = SERVER_CAPS, at = nowS()): void => {
    fs.writeFileSync(capFile(), renderServerCaps(words, at));
  };
  const pane = { TMUX_PANE: '%7' };
  const BODY = '{"class":"big","text":"which door?","options":["a","b"],"chosen":0,"why":"cheaper"}';
  const record = (body: string, env: Record<string, string | undefined> = pane): Promise<Run> =>
    run(['calls', 'record', 'prog-a', '--json', '-'], body, env);
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row is a POST by programme slug that takes an id and no query key', () => {
    const row = clientRoutes().find((r) => r.key === 'calls.record');
    expect(row).toBeDefined();
    expect([row!.method, row!.path, row!.needsId, row!.query, row!.family])
      .toEqual(['POST', '/api/coord/programmes/{id}/calls', true, [], null]);
  });

  it('the server advertises calls-v1', () => {
    expect(SERVER_CAPS).toContain('calls-v1');
  });

  it('sends the body with the pane\'s pair added and the box token header', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await record(BODY);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/coord/programmes/prog-a/calls', TOKEN]);
    expect(JSON.parse(seen[0]!.body)).toEqual({ byId: 'demo-ws', byUuid: 'uuid-7', ...JSON.parse(BODY) });
  });

  it('refuses a body that names byId, whitespace and all, bad-body, unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const b of ['{"byId":"someone-else","class":"routine"}', '{"class":"routine","byId" : ""}']) {
      const r = await record(b);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    expect(seen).toEqual([]);
  });

  it('refuses a body that names byUuid, bad-body, unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await record('{"class":"routine","byUuid":"forged"}');
    expect([r.status, errorOf(r)]).toEqual([2, 'bad-body']);
    expect(seen).toEqual([]);
  });

  it('a call whose prose merely mentions byId is not refused', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await record('{"class":"routine","text":"does byId matter"}');
    expect(r.status, r.stdout).toBe(0);
    expect(seen).toHaveLength(1);
  });

  it('refuses no body, a non-object body, and a pane with no identity, each unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    const none = await run(['calls', 'record', 'prog-a'], undefined, pane);
    expect([none.status, errorOf(none)]).toEqual([2, 'no-body']);
    for (const b of ['[]', '"x"']) {
      const r = await record(b);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    const noPane = await record(BODY, { TMUX_PANE: undefined, TMUX: undefined });
    expect(noPane.status).not.toBe(0);
    expect(noPane.stdout).toContain('no-pane');
    expect(seen).toEqual([]);
  });

  it('a current cap file without calls-v1 refuses unsupported, exit 2, and sends nothing', async () => {
    plantPane('demo-ws', 'uuid-7');
    writeCaps(SERVER_CAPS.filter((w) => w !== 'calls-v1'));
    const r = await record(BODY);
    expect([r.status, errorOf(r)]).toEqual([2, 'unsupported']);
    writeCaps([]);
    expect(errorOf(await record(BODY))).toBe('unsupported');
    expect(seen).toEqual([]);
  });

  it('a current file listing the word, an absent file and a stale file all send', async () => {
    plantPane('demo-ws', 'uuid-7');
    writeCaps();
    await record(BODY);
    fs.rmSync(capFile(), { force: true });
    await record(BODY);
    writeCaps(SERVER_CAPS.filter((w) => w !== 'calls-v1'), nowS() - 181);
    await record(BODY);
    expect(seen.map((s) => s.url)).toEqual(Array(3).fill('/api/coord/programmes/prog-a/calls'));
  });

  it('the goals read\'s gate does not gate the call record, nor the call record\'s the goals read', async () => {
    plantPane('demo-ws', 'uuid-7');
    writeCaps(SERVER_CAPS.filter((w) => w !== 'goals-read-v1'));
    await record(BODY);
    writeCaps(SERVER_CAPS.filter((w) => w !== 'calls-v1'));
    await run(['goals', 'show', 'prog-a']);
    expect(seen.map((s) => s.url)).toEqual(['/api/coord/programmes/prog-a/calls', '/api/programmes/prog-a/goals']);
  });

  it('an id that is not SAFE_RE-plain is refused bad-id and nothing is sent', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['calls', 'record', '../x', '--json', '-'], BODY, pane);
    expect([r.status, errorOf(r)]).toEqual([2, 'bad-id']);
    expect(seen).toEqual([]);
  });
});

describe('programme remaining appends identity from the pane, last, and refuses a caller-named identity (Overlord W2)', () => {
  const pane = { TMUX_PANE: '%7' };
  const BODY = '{"lo":2,"hi":3,"reason":"wave 4 of the plan, and its review","runId":123}';
  const state = (body: string | undefined, env: Record<string, string | undefined> = pane): Promise<Run> =>
    run(['programme', 'remaining', 'prog-a', ...(body === undefined ? [] : ['--json', '-'])], body, env);
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row is a POST by programme slug that takes an id and no query key', () => {
    const row = clientRoutes().find((r) => r.key === 'programme.remaining');
    expect([row!.method, row!.path, row!.needsId, row!.query, row!.family])
      .toEqual(['POST', '/api/coord/programmes/{id}/remaining', true, [], null]);
  });

  it('sends the body with the pane\'s pair appended after the body\'s own fields, and the box token header', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await state(BODY);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/coord/programmes/prog-a/remaining', TOKEN]);
    expect(Object.keys(JSON.parse(seen[0]!.body) as object)).toEqual(['lo', 'hi', 'reason', 'runId', 'byId', 'byUuid']);
    expect(JSON.parse(seen[0]!.body)).toEqual({ ...JSON.parse(BODY), byId: 'demo-ws', byUuid: 'uuid-7' });
  });

  it('a body-supplied byId or byUuid never wins: a plain one is refused unsent, and the pane\'s pair is the later key', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const b of ['{"byId":"someone-else","lo":1,"hi":1}', '{"lo":1,"hi":1,"byUuid" : "forged"}']) {
      const r = await state(b);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    expect(seen).toEqual([]);
    // A spelling the textual test misses reaches the server, where the later key, the pane's, is the one a parser keeps.
    const r = await state('{"lo":1,"hi":1,"reason":"r","\\u0062yId":"someone-else"}');
    expect(r.status, r.stdout).toBe(0);
    expect((JSON.parse(seen[0]!.body) as { byId: string }).byId).toBe('demo-ws');
  });

  it('refuses no body, a non-object body, and a pane with no identity, each unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    const none = await state(undefined);
    expect([none.status, errorOf(none)]).toEqual([2, 'no-body']);
    for (const b of ['[]', '"x"']) {
      const r = await state(b);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    const noPane = await state(BODY, { TMUX_PANE: undefined, TMUX: undefined });
    expect(noPane.status).not.toBe(0);
    expect(noPane.stdout).toContain('no-pane');
    expect(seen).toEqual([]);
  });
});

describe('programme outcome reports in shadow as the pane', () => {
  const report = () => run(['programme', 'outcome', 'prog-a', '--json', '-'],
    '{"block":"build","outcome":"done"}', { TMUX_PANE: '%7' });

  it('sends one POST by programme slug and appends the pane pair after the outcome', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await report();
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/coord/programmes/prog-a/flow-outcome', TOKEN]);
    expect(seen[0]!.body).toBe('{"block":"build","outcome":"done","byId":"demo-ws","byUuid":"uuid-7"}');
  });

  it('carries an attested gate\'s evidence unchanged, the pane pair still last (Flows wave 4a)', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['programme', 'outcome', 'prog-a', '--json', '-'],
      '{"block":"merged","outcome":"merged","evidence":"suite: 412 passed, 0 failed"}', { TMUX_PANE: '%7' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.body).toBe('{"block":"merged","outcome":"merged","evidence":"suite: 412 passed, 0 failed","byId":"demo-ws","byUuid":"uuid-7"}');
  });

  it('passes through an older server’s unknown-route 404 unchanged', async () => {
    plantPane('demo-ws', 'uuid-7');
    reply = { code: 404, body: '{"message":"Route not found","error":"Not Found","statusCode":404}' };
    const r = await report();
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`${reply.body}\n`);
    expect(r.stderr).toContain('http 404');
    expect(seen).toHaveLength(1);
  });
});

// A body that names the pane's own `byId` or `byUuid` is refused `bad-body`, unsent, on every door that carries the text test
// (the append-last census of `ccrc-api-closed.test.ts`): the test is a substring match over the whitespace-stripped body, so a key
// NESTED anywhere in the body and a key PADDED with whitespace (around the colon, or inside its quotes) are refused exactly as a
// top-level one is (D-8808, D-8809; review 3245 A2, fix round 2 of review 3271, which corrected the comment to say so). Nothing
// pins the nested and the padded spelling elsewhere. Red when the match runs over the unstripped body, or only at the top level.
describe('a nested or whitespace-padded byId or byUuid is refused on every door with the text test (D-8808, D-8809)', () => {
  const pane = { TMUX_PANE: '%7' };
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;
  const DOORS: ReadonlyArray<readonly [string, string[], string]> = [
    ['linking.suggest', ['linking', 'suggest', '--json', '-'], '/api/linking/suggest'],
    ['linking.confirm', ['linking', 'confirm', '--json', '-'], '/api/linking/confirm'],
    ['linking.capture', ['linking', 'capture', '--json', '-'], '/api/linking/attached-capture'],
    ['calls.record', ['calls', 'record', 'prog-a', '--json', '-'], '/api/coord/programmes/prog-a/calls'],
    ['note.add', ['note', 'add', 'lane-a-project-a', '--json', '-'], '/api/sessions/lane-a-project-a/notes'],
    ['note.close', ['note', 'close', 'lane-a-project-a', '--json', '-'], '/api/sessions/lane-a-project-a/notes'],
    ['note.handover', ['note', 'handover', 'lane-a-project-a', '--json', '-'], '/api/sessions/lane-a-project-a/handover'],
    ['goals.pin', ['goals', 'pin', 'prog-a', '--json', '-'], '/api/programmes/prog-a/spec'],
    ['goals.modify', ['goals', 'modify', 'prog-a', '--json', '-'], '/api/programmes/prog-a/modifications'],
    ['goals.merged', ['goals', 'merged', 'prog-a', '--json', '-'], '/api/programmes/prog-a/modifications/merged'],
    ['probe.answer', ['probe', 'answer', '--json', '-'], '/api/sessions/demo-ws/probe'],
    ['programme.remaining', ['programme', 'remaining', 'prog-a', '--json', '-'], '/api/coord/programmes/prog-a/remaining'],
    ['programme.outcome', ['programme', 'outcome', 'prog-a', '--json', '-'], '/api/coord/programmes/prog-a/flow-outcome'],
  ];
  const PLAIN = '{"text":"a plain body","n":1}';
  // Each spelling is a body the server's parse would read as naming the identity key somewhere other than the top level, or
  // with whitespace the stripped copy removes.
  const SPELLINGS: ReadonlyArray<readonly [string, string]> = [
    ['a nested byId', '{"text":"t","meta":{"byId":"lane-b-project-a"}}'],
    ['a nested byUuid', '{"text":"t","meta":{"byUuid":"u-other"}}'],
    ['a byId nested two deep', '{"text":"t","meta":{"deeper":{"byId":"lane-b-project-a"}}}'],
    ['a byUuid in an array of objects', '{"text":"t","rows":[{"n":1},{"byUuid":"u-other"}]}'],
    ['a byId padded around its colon', '{"text":"t","byId" : "lane-b-project-a"}'],
    ['a byUuid padded around its colon', '{"text":"t","byUuid"\t:\n"u-other"}'],
    ['a byId padded inside its quotes', '{"text":"t","byId ":"lane-b-project-a"}'],
    ['a byUuid padded inside its quotes', '{"text":"t","byUuid\t":"u-other"}'],
    ['a nested byId, padded', '{"text":"t","meta":{ "byId" :\n "lane-b-project-a" }}'],
  ];

  it.each(DOORS)('%s: every nested or padded spelling is refused bad-body, and nothing is sent', async (_key, args) => {
    plantPane('demo-ws', 'uuid-7');
    // Every spelling is run and compared at once, so a weakened test names each spelling it lets through, not only the first.
    const got: Array<readonly [string, number | null, string]> = [];
    for (const [what, body] of SPELLINGS) {
      const r = await run(args, body, pane);
      got.push([what, r.status, r.status === 0 ? 'sent' : errorOf(r)]);
    }
    expect(got).toEqual(SPELLINGS.map(([what]) => [what, 2, 'bad-body']));
    expect(seen, 'a refused body must never reach the server').toEqual([]);
  });

  it.each(DOORS)('%s: a plain body still arrives, with the pane\'s pair appended last', async (_key, args, url) => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(args, PLAIN, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect([seen[0]!.method, seen[0]!.url]).toEqual(['POST', url]);
    expect(seen[0]!.body).toBe(`${PLAIN.slice(0, -1)},"byId":"demo-ws","byUuid":"uuid-7"}`);
  });

  it.each(DOORS)('%s: prose that only mentions the words is not refused', async (_key, args) => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(args, '{"text":"does byId or byUuid matter","note":"a \\"byId\\" in prose"}', pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
  });
});

describe('the output contract', () => {
  it('puts the response body on stdout, verbatim and alone', async () => {
    reply = { code: 200, body: '{"ok":true,"runs":[]}' };
    const r = await runBoth(['runs', 'list']);
    expect(r.stdout.trim()).toBe('{"ok":true,"runs":[]}');
  });

  it('uses the fixture box token against an armed real feed route', async () => {
    const base = testDeps(home);
    fs.writeFileSync(
      path.join(home, '.ccrc', 'auth.scrypt'),
      `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`,
      { mode: 0o600 },
    );
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    let app: FastifyInstance | undefined;
    try {
      app = await buildServer({
        ...base,
        cfg: { ...base.cfg, authEnabled: true },
        mailToken: TOKEN,
        coord,
      });
      await app.listen({ host: '127.0.0.1', port: 0 });
      const address = app.server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      expect(port).toBeGreaterThan(0);
      fs.writeFileSync(path.join(home, '.ccrc', 'agent.env'),
        `CCRC_AGENT_TOKEN=irrelevant\nCCRC_SERVER_URL=http://127.0.0.1:${port}\n`);

      const authenticated = await run(['feed', 'list']);
      expect(authenticated.status).toBe(0);
      expect(JSON.parse(authenticated.stdout)).toEqual({ events: [] });
      expect(authenticated.stderr).toMatch(/^http 200$/m);

      // A handler refusal is still protocol output, not a transport failure.
      fs.writeFileSync(path.join(home, '.cc-secrets', 'ccrc-mail.token'), `${'x'.repeat(64)}\n`);
      const refused = await run(['feed', 'list']);
      expect(refused.status).toBe(0);
      expect(JSON.parse(refused.stdout)).toMatchObject({
        ok: false,
        error: 'unauthenticated',
        verdict: 'no-session',
      });
      expect(refused.stderr).toMatch(/^http 401$/m);
    } finally {
      try {
        if (app) await app.close();
      } finally {
        coord.db.close();
      }
    }
  });

  it('puts the status on stderr, so a caller never parses it back out of the body', async () => {
    reply = { code: 200, body: '{"ok":true}' };
    expect((await runBoth(['runs', 'list'])).stderr).toMatch(/^http 200$/m);
  });

  it('exits 0 on a 4xx and still prints the body — the refusal IS the protocol', async () => {
    // This is the whole reason the corpora say "never use `curl -f`": every
    // refusal these routes send arrives as a 4xx JSON body, and `-f` throws the
    // body away and exits 22. A client that exited non-zero here would rebuild
    // that trap for its callers.
    reply = { code: 409, body: '{"ok":false,"refused":"claimed-by-another"}' };
    const r = await runBoth(['runs', 'open']);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('{"ok":false,"refused":"claimed-by-another"}');
    expect(r.stderr).toMatch(/^http 409$/m);
  });

  it('exits 0 on a 500 too — a server fault is still an answer', async () => {
    reply = { code: 500, body: '{"ok":false,"stderr":"ccd blew up"}' };
    const r = await runBoth(['runs', 'list']);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('{"ok":false,"stderr":"ccd blew up"}');
  });

  it('exits non-zero when NO response happened, and still answers in JSON', async () => {
    // The one case that is not an answer. A caller must be able to tell it apart
    // without parsing a second shape, so the synthetic body is the same JSON
    // envelope every route uses.
    await new Promise<void>((r) => { server.close(() => r()); });
    const r = await runBoth(['runs', 'list']);
    expect(r.status).not.toBe(0);
    const body = JSON.parse(r.stdout.trim());
    expect(body).toMatchObject({ ok: false, error: 'transport' });
    expect(typeof body.detail).toBe('string');
    expect(r.stdout + r.stderr, 'the transport refusal echoed the token (R16)').not.toContain(TOKEN);
  });
});

describe('the body ends in exactly one newline, and the status line stays', () => {
  it('prints a 2xx body with no trailing newline with exactly one', async () => {
    reply = { code: 200, body: '{"ok":true}' };
    expect((await run(['runs', 'list'])).stdout).toBe('{"ok":true}\n');
  });

  it('gives a body that already ends in a newline no second one', async () => {
    reply = { code: 200, body: '{"ok":true}\n' };
    expect((await run(['runs', 'list'])).stdout).toBe('{"ok":true}\n');
  });

  it('prints nothing on stdout for an empty body', async () => {
    reply = { code: 200, body: '' };
    expect((await run(['runs', 'list'])).stdout).toBe('');
  });

  it('parses stdout as JSON with no cleanup, for a 200 and for a 409', async () => {
    reply = { code: 200, body: '{"ok":true}' };
    expect(JSON.parse((await run(['runs', 'list'])).stdout)).toEqual({ ok: true });
    reply = { code: 409, body: '{"ok":false,"refused":"x"}' };
    const r = await run(['runs', 'open']);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ ok: false, refused: 'x' });
  });

  it('ends stderr with `http <code>`, with and without CCRC_API_STATUS=line', async () => {
    for (const [code, body] of [[200, '{"ok":true}'], [409, '{"ok":false}']] as const) {
      reply = { code, body };
      for (const overrides of [{}, { CCRC_API_STATUS: 'line' }]) {
        const r = await run(['runs', 'list'], undefined, overrides);
        expect(r.stderr.trimEnd().split('\n').pop()).toBe(`http ${code}`);
      }
    }
  });

  it('still yields the code and a body jq reads from the merged output, as the approval hook parses it', async () => {
    reply = { code: 201, body: '{"id":7}' };
    const merged = await new Promise<string>((resolve) => {
      // The binary rides the environment, not argv: CodeQL reads every argv element of a `bash -c` as part of the
      // command (js/shell-command-injection-from-environment), so the script text stays constant.
      const child = spawn('bash', ['-c', '"$CCRC_API_UNDER_TEST" runs list 2>&1'],
        { env: { ...ghContainedEnv(home, { ...process.env, HOME: home }, { systemd: true, tmux: true }), CCRC_API_UNDER_TEST: CCRC_API } });
      let out = '';
      child.stdout.on('data', (c) => { out += c; });
      child.stdin.on('error', (e: NodeJS.ErrnoException) => { if (e.code !== 'EPIPE') throw e; });
      child.stdin.end();
      child.on('close', () => resolve(out));
    });
    const parsed = await sh('out=$(cat); code="${out##*http }"; body="${out%http *}"; printf "%s|" "$code"; jq -r .id <<<"$body"', merged.replace(/\n$/, ''));
    expect(parsed.trim()).toBe('201|7');
  });

  it('leaves the transport failure as it was: exit 3 and the transport envelope', async () => {
    await new Promise<void>((r) => { server.close(() => r()); });
    const r = await run(['runs', 'list']);
    expect(r.status).toBe(3);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, error: 'transport' });
  });

  it('never prints the token on either stream, on a 200 with the line on', async () => {
    reply = { code: 200, body: '{"ok":true}' };
    const r = await run(['runs', 'list'], undefined, { CCRC_API_STATUS: 'line' });
    expect(r.stdout + r.stderr).not.toContain(TOKEN);
  });
});

describe('the token', () => {
  it('sends the value line, not the document around it', async () => {
    await run(['runs', 'list']);
    expect(seen[0]!.auth).toBe(TOKEN);
  });

  it('never prints the token, on any path', async () => {
    reply = { code: 401, body: '{"ok":false,"error":"unauthenticated"}' };
    const r = await runBoth(['runs', 'list']);
    expect(r.stdout).not.toContain(TOKEN);
    expect(r.stderr).not.toContain(TOKEN);
  });

  it('refuses by name when the token file is absent, and sends nothing', async () => {
    fs.rmSync(path.join(home, '.cc-secrets', 'ccrc-mail.token'));
    const r = await runBoth(['runs', 'list']);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(/token/i);
    expect(seen).toHaveLength(0);
  });

  it('resolves with status and stderr when a refusal never reads a large stdin (EPIPE is the child leaving, not a failure)', async () => {
    fs.rmSync(path.join(home, '.cc-secrets', 'ccrc-mail.token'));
    const r = await run(['runs', 'list'], 'x'.repeat(1024 * 1024));
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/token/i);
    expect(typeof r.stdinEpipe).toBe('boolean');
  });

  it('refuses when the token file is all preamble and no value', async () => {
    fs.writeFileSync(path.join(home, '.cc-secrets', 'ccrc-mail.token'), '# only a comment\n\n');
    const r = await runBoth(['runs', 'list']);
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });
});

// R16 (centralised-update wave 13). A `-H` header value is readable in every
// process listing on the box (`ps`, /proc/<pid>/cmdline) for the life of the
// call, and the box token is one shared secret. So the client hands it to curl
// on STDIN as a `-K -` config line. A curl that RECORDS what it was given, one
// argv word per line plus its stdin, then execs the real curl with that stdin,
// so the listener above still measures what arrived. Asserting `-K -` in argv
// as well as the config on stdin is what tells "sent on stdin" from "a recorder
// that always captures stdin" (ccd-pool-sync.test.ts's warning about its stub).
describe('the token never rides curl\'s argv (R16)', () => {
  const REAL_CURL = spawnSync('/bin/sh', ['-c', 'command -v curl'], { encoding: 'utf8' }).stdout.trim() || '/usr/bin/curl';
  const plantRecorder = (): void => {
    fs.writeFileSync(path.join(harnessBin(home), 'curl'),
      `#!/bin/sh\nprintf '%s\\n' "$@" > "$HOME/curl.argv"\ncat > "$HOME/curl.stdin"\n`
      + `exec '${REAL_CURL}' "$@" < "$HOME/curl.stdin"\n`, { mode: 0o755 });
  };
  const argv = (): string[] => fs.readFileSync(path.join(home, 'curl.argv'), 'utf8').split('\n');
  const stdin = (): string => fs.readFileSync(path.join(home, 'curl.stdin'), 'utf8');
  const CONFIG = `header = "x-ccrc-mail-token: ${TOKEN}"\n`;
  /** The config as the client writes it for a body (Overlord W1 door process A1, ruled F1): the header line, then the body
   *  as one `data-raw` line, escaped as curl's config grammar needs. */
  const configWith = (body: string): string => body === '' ? CONFIG
    : `${CONFIG}data-raw = "${body.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"\n`;

  it.each([
    ['a GET', ['runs', 'list'], undefined, ''],
    // `claims take`, not `runs open`: the client fills `runs open`'s body
    // (`claimedByUuid`, D-5298), and this case measures a body sent as written.
    ['a POST whose body is a --json file', ['claims', 'take', '--json', 'BODYFILE'], undefined, '{"program":"p","wave":1}'],
    // THE COLLISION CASE: stdin is the body (read by `body=$(cat)`) AND curl's
    // config (the printf pipe). The mail envelope's own ack line is this shape. Since K5 Q3l (D-7324) the claimant row
    // always sends the family, so the body arrives with the row's kind spliced first.
    ['a POST whose body is --json - (stdin twice: the body, then curl\'s config)', ['asks', 'answer', '7', '--json', '-'],
      '{"fromId":"parent","fromUuid":"u","optionIndexes":[0]}', '{"kind":"ask","fromId":"parent","fromUuid":"u","optionIndexes":[0]}'],
  ])('%s: argv holds neither the token nor its header, stdin carries the config, and both arrive', async (_what, args, input, body) => {
    plantRecorder();
    if (args.includes('BODYFILE')) fs.writeFileSync(path.join(home, 'body.json'), body);
    const r = await run(args.map((a) => (a === 'BODYFILE' ? path.join(home, 'body.json') : a)), input);
    expect(r.status, r.stderr).toBe(0);
    const words = argv();
    expect(words.filter((w) => w.includes(TOKEN)), 'the token is on curl\'s argv').toEqual([]);
    expect(words.filter((w) => /x-ccrc-mail-token/i.test(w)), 'the token header is on curl\'s argv').toEqual([]);
    expect(words.some((w, i) => w === '-K' && words[i + 1] === '-'), `no \`-K -\` in argv: ${words.join(' ')}`).toBe(true);
    // The body rides the config too, never the argv (Overlord W1 door process A1, ruled F1).
    if (body !== '') expect(words.filter((w) => w.includes('fromUuid') || w.includes('program')), 'the body is on curl\'s argv').toEqual([]);
    expect(words).not.toContain('--data-binary');
    expect(stdin()).toBe(configWith(body));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.auth).toBe(TOKEN);
    expect(seen[0]!.body).toBe(body);
  });

  it('drives the client through the loopback curl front: the front admits its exact calls, and the header arrives', async () => {
    fs.writeFileSync(path.join(harnessBin(home), 'curl'), loopbackCurlFront(REAL_CURL), { mode: 0o755 });
    fs.writeFileSync(path.join(home, 'curl-allow-ports'), `${(server.address() as AddressInfo).port}\n`);
    const body = '{"fromId":"parent","fromUuid":"u","optionIndexes":[0]}';
    const a = await run(['asks', 'answer', '7', '--json', '-'], body);
    const b = await run(['runs', 'list']);
    expect([a.status, b.status], `${a.stderr}\n${b.stderr}`).toEqual([0, 0]);
    expect(fs.existsSync(path.join(home, 'curl-poison')), 'the front refused a call the client makes').toBe(false);
    expect(seen.map((x) => [x.method, x.url, x.auth, x.body])).toEqual([
      ['POST', '/api/questions/ask-7/rule', TOKEN, `{"kind":"ask",${body.slice(1)}`],
      ['GET', '/api/runs', TOKEN, ''],
    ]);
  });

  // THE OTHER DIRECTION OF THE COLLISION (wave 13, R16): the CALLER's stdin must
  // never reach curl's `-K -` parser. If it could, any caller could add a `url`,
  // `output` or `proxy` line, and the box token header would follow it. `runs
  // list` reads no stdin, so a hostile stdin is still there when curl starts.
  it('a caller\'s stdin never reaches curl\'s config: hostile config lines on stdin send nothing anywhere else', async () => {
    const elsewhere: string[] = [];
    const other = createServer((req: IncomingMessage, res: ServerResponse) => {
      elsewhere.push(`${req.method} ${req.url} ${String(req.headers['x-ccrc-mail-token'] ?? '')}`);
      res.writeHead(200); res.end('{}');
    });
    await new Promise<void>((r) => other.listen(0, '127.0.0.1', r));
    try {
      plantRecorder();
      const pwn = path.join(home, 'pwn');
      const hostile = `url = "http://127.0.0.1:${(other.address() as AddressInfo).port}/stolen"\n`
        + `output = "${pwn}"\nheader = "x-evil: 1"\n`;
      const r = await run(['runs', 'list'], hostile);
      expect(r.status, r.stderr).toBe(0);
      expect(stdin(), 'curl was handed something besides the client\'s one config line').toBe(CONFIG);
      expect(elsewhere, 'a URL from the caller\'s stdin was fetched').toEqual([]);
      expect(fs.existsSync(pwn), 'an output path from the caller\'s stdin was written').toBe(false);
      expect(seen.map((x) => [x.method, x.url, x.auth])).toEqual([['GET', '/api/runs', TOKEN]]);
    } finally {
      await new Promise<void>((r) => { other.close(() => r()); });
    }
  });

  // An error path is scanned too: with the server gone, curl fails (rc 7) and
  // the client answers its `transport` envelope. The token is on no argv, and on
  // no output.
  it('the transport refusal: argv holds no token, and neither stream echoes it', async () => {
    plantRecorder();
    await new Promise<void>((r) => { server.close(() => r()); });
    const r = await run(['runs', 'list']);
    expect(r.status).toBe(3);
    expect(JSON.parse(r.stdout.trim())).toMatchObject({ ok: false, error: 'transport' });
    const words = argv();
    expect(words.filter((w) => w.includes(TOKEN) || /x-ccrc-mail-token/i.test(w)), 'the token is on curl\'s argv').toEqual([]);
    expect(stdin()).toBe(CONFIG);
    expect(r.stdout + r.stderr, 'the transport refusal echoed the token').not.toContain(TOKEN);
  });

  // `set +x` (R16): an inherited xtrace — `bash -x`, or an exported
  // SHELLOPTS=xtrace — would trace `read_token` and the printf line to stderr,
  // which the calling session reads into its transcript.
  it('an inherited xtrace prints no token: SHELLOPTS=xtrace leaves stderr clean', async () => {
    const r = await run(['runs', 'list'], undefined, { SHELLOPTS: 'xtrace' });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr, 'an inherited xtrace printed the token').not.toContain(TOKEN);
    expect(seen.map((x) => x.auth)).toEqual([TOKEN]);
  });
});

// D-2724, D-2725. Two properties this file PROMISES in its own header — "stdout
// stays machine-readable on every path", and "a caller never parses two shapes" —
// and neither was pinned, so both were false. The existing refusal cases assert
// `stdout + stderr`, a CONCATENATION that the stderr copy alone satisfies, and
// `toContain` substrings rather than a parse. These parse.
describe('every refusal leaves as one parseable envelope on stdout', () => {
  /** The three refusals a caller meets before a request is ever built. They ran
   *  inside `$(server_url)` / `$(read_token)`, so their envelope was captured
   *  into a variable and discarded — the caller saw an EMPTY stdout. */
  const CONFIG_REFUSALS: readonly (readonly [string, () => void, string])[] = [
    ['the token file is absent',
      () => fs.rmSync(path.join(home, '.cc-secrets', 'ccrc-mail.token')), 'no-token'],
    ['the token file is all preamble',
      () => fs.writeFileSync(path.join(home, '.cc-secrets', 'ccrc-mail.token'),
        '# only a comment\n\n'), 'no-token'],
    ['agent.env is absent',
      () => fs.rmSync(path.join(home, '.ccrc', 'agent.env')), 'no-agent-env'],
    ['CCRC_SERVER_URL is unset',
      () => fs.writeFileSync(path.join(home, '.ccrc', 'agent.env'),
        'CCRC_AGENT_TOKEN=irrelevant\n'), 'no-server-url'],
  ];

  it.each(CONFIG_REFUSALS)('answers a parseable envelope when %s', async (_what, break_, code) => {
    break_();
    const r = await runBoth(['runs', 'list']);
    expect(r.status, 'a config refusal must not exit 0').not.toBe(0);
    expect(seen, 'a config refusal must send nothing').toHaveLength(0);
    // The whole point: stdout ALONE, parsed — not `stdout + stderr`, and not a
    // substring. An empty stdout throws here, which is the regression.
    const body = JSON.parse(r.stdout) as { ok: boolean; error: string; detail: string };
    expect(body.ok).toBe(false);
    expect(body.error, `${_what} no longer refuses ${code}`).toBe(code);
    expect(typeof body.detail).toBe('string');
    expect(body.detail, 'the refusal detail must never carry the token').not.toContain(TOKEN);
  });

  /** D-2725: `detail` embeds caller argv verbatim at four sites. Every one of
   *  these used to emit an envelope that does not parse. */
  it.each([
    ['a double quote', '/tmp/a"b'],
    ['a backslash', '/tmp/a\\b'],
    ['a trailing backslash', '/tmp/a\\'],
    ['a newline', '/tmp/a\nb'],
    ['a tab', '/tmp/a\tb'],
  ])('keeps the envelope parseable when an argument carries %s', async (_what, arg) => {
    const r = await runBoth(['runs', 'open', '--json', arg]);
    expect(r.status).not.toBe(0);
    const body = JSON.parse(r.stdout) as { ok: boolean; error: string; detail: string };
    expect(body.ok).toBe(false);
    expect(body.error).toBe('no-body');
    // Escaped, not dropped: the caller still learns which path failed.
    expect(body.detail).toContain(arg);
  });
});

// D-2726. `-` means "this row declares no query keys" AND is a string the
// membership test matches, so `--- value` satisfied the guard and rode onto the
// wire as `?-=value` for every such row. The value was still SAFE_RE-checked, so
// nothing could be injected — but an UNDECLARED key reached the request, which is
// the one property the closed table exists to state.
describe('the no-query sentinel is not itself a query key', () => {
  it('refuses `---` on a row that declares no query keys, and sends nothing', async () => {
    const r = await runBoth(['runs', 'open', '---', 'smuggle']);
    expect(r.status).not.toBe(0);
    expect(seen, 'an undeclared query key reached the wire').toHaveLength(0);
    const body = JSON.parse(r.stdout) as { ok: boolean; error: string };
    expect(body.error).toBe('unknown-query');
  });

  it('still accepts a real declared query key on a row that has one', async () => {
    // The control: the fix must not refuse the keys the table really declares.
    reply = { code: 200, body: '{"ok":true,"mail":[]}' };
    const r = await runBoth(['mail', 'list', '--to', 'someone']);
    expect(r.status).toBe(0);
    expect(seen.at(-1)!.url).toContain('to=someone');
  });
});

describe('the address is config, never a guess', () => {
  it('refuses when CCRC_SERVER_URL is absent instead of guessing a host', async () => {
    // A worker guessed a host on 2026-08-25 and reported success against
    // nothing. Refusing by name is the whole point.
    fs.writeFileSync(path.join(home, '.ccrc', 'agent.env'), 'CCRC_AGENT_TOKEN=irrelevant\n');
    const r = await runBoth(['runs', 'list']);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(/CCRC_SERVER_URL/);
  });

  it('refuses when agent.env itself is absent', async () => {
    fs.rmSync(path.join(home, '.ccrc', 'agent.env'));
    expect((await runBoth(['runs', 'list'])).status).not.toBe(0);
  });

  it('accepts the ws:// spelling agent.env may carry and speaks http to it', async () => {
    // `ccrc install --role fleet` writes either form; the corpora already
    // document the swap. Doing it here is what stops each caller doing it.
    const port = (server.address() as AddressInfo).port;
    fs.writeFileSync(path.join(home, '.ccrc', 'agent.env'), `CCRC_SERVER_URL=ws://127.0.0.1:${port}\n`);
    await run(['runs', 'list']);
    expect(seen).toHaveLength(1);
  });
});

describe('an id reaches a path template only if the table declared one', () => {
  it('refuses a verb that needs an id when none is given', async () => {
    const r = await runBoth(['runs', 'dispatch']);
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });

  it('refuses an id that is not a plain run/mail id', async () => {
    // The id is the ONLY caller-supplied thing that ever reaches a URL, so it is
    // the only place a path could be smuggled in. Anything but a conservative
    // token is refused before a request is built, never escaped and sent.
    for (const bad of ['../peers', '1/../../admin', 'a b', '12?x=1', '12#f', '']) {
      seen = [];
      const r = await runBoth(['mail', 'ack', bad]);
      expect(r.status, `id ${JSON.stringify(bad)} must be refused`).not.toBe(0);
      expect(seen, `id ${JSON.stringify(bad)} must not reach the wire`).toHaveLength(0);
    }
  });

  it('refuses an approvals ruling id or nonce that is not SAFE_RE-plain, and sends nothing (plan Task 14)', async () => {
    for (const [id, nonce] of [['../key', 'abc'], ['41', '../x'], ['41', 'a b'], ['41', 'ab?c=1'], ['41', '']]) {
      seen = [];
      const r = await runBoth(['approvals', 'ruling', id as string, '--nonce', nonce as string]);
      expect(r.status, `${id} --nonce ${JSON.stringify(nonce)} must be refused`).not.toBe(0);
      expect(seen, `${id} --nonce ${JSON.stringify(nonce)} must not reach the wire`).toHaveLength(0);
    }
    seen = [];
    await runBoth(['approvals', 'ruling', '41', '--nonce', '0123456789abcdef0123456789abcdef']);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('/api/approvals/41/ruling?nonce=0123456789abcdef0123456789abcdef');
  });

  it('refuses an id on a verb that declares none, rather than ignoring it', async () => {
    const r = await runBoth(['runs', 'list', '12']);
    expect(r.status).not.toBe(0);
  });
});

describe('a query key rides only if its row declared it', () => {
  // Every key any row declares, today: `closed` (runs list), `to`, `program`,
  // `all`, `limit` (mail list), `of`/`project` (peers), `session` (lifecycle),
  // `project`/`all` (claims), `project` (ledger), `program`/`limit` (feed list).
  // Anything else is refused rather than appended, for the same reason the path
  // is a template and not an argument — a client that forwarded arbitrary query
  // keys would be a URL builder with extra steps.
  it('the landing read carries its project', async () => {
    await run(['landing', 'show', '--project', 'project-a']);
    expect(seen[0]!.url).toBe('/api/landing?project=project-a');
  });

  // Desktop polish wave 187: the box frames read's two values are checked against their own closed grammars, never SAFE_RE.
  it('the frames read carries a build and a frame id, the @ percent-encoded', async () => {
    await run(['testbox', 'frames', '--build', '2.1.332', '--frame', 'rows-3@220x50']);
    expect(seen[0]!.url).toBe('/api/testbox/frames?build=2.1.332&frame=rows-3%40220x50');
  });
  it.each([
    ['--build', 'latest'], ['--build', '2.1.332&x=1'], ['--build', '2.1'], ['--frame', 'rows-3'], ['--frame', 'Rows@220x50'], ['--frame', 'rows-3@220x50#x'],
  ])('the frames read refuses %s %s locally, unsent', async (k, v) => {
    const r = await run(['testbox', 'frames', '--build', '2.1.332', k, v]);
    expect(seen).toHaveLength(0);
    expect(r.stdout).toContain('bad-query');
  });
  // The read's one caller is this row. A box with no coordination store answers the table's 501 for `not-configured`
  // (D-5381): the session reading a frame gets the body, the status line and exit 0, as for every answer, and takes the word.
  it('the frames read on a box with no store: the 501 body as it came, its status line, exit 0', async () => {
    reply = { code: 501, body: '{"ok":false,"error":"not-configured"}' };
    const r = await run(['testbox', 'frames', '--build', '2.1.332']);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('{"ok":false,"error":"not-configured"}');
    expect(r.stderr).toMatch(/^http 501$/m);
  });
  it('another row keeps SAFE_RE: a dot in its value is refused', async () => {
    const r = await run(['landing', 'show', '--project', 'a.b']);
    expect(seen).toHaveLength(0);
    expect(r.stdout).toContain('bad-query');
  });

  it('the landing read carries its pr', async () => {
    await run(['landing', 'show', '--project', 'project-a', '--pr', '41']);
    expect(seen[0]!.url).toBe('/api/landing?project=project-a&pr=41');
  });

  // Landing order wave 5f: the two attributed writes send the caller's own body, identity included, and never fill one.
  it.each([['entries', '/api/landing/entries'], ['order', '/api/landing/order']] as const)(
    'landing %s passes an explicit attributed body unchanged', async (verb, url) => {
      const body = '{"byId":"lane-b","byUuid":"u-lane-b","project":"project-a","pr":11,"afterIds":[]}';
      plantPane('demo-ws');
      await run(['landing', verb, '--json', '-'], body, { TMUX_PANE: '%7' });
      expect(seen).toHaveLength(1);
      expect(seen[0]!.method).toBe('POST');
      expect(seen[0]!.url).toBe(url);
      expect(seen[0]!.body).toBe(body);
    });

  it('appends a declared key', async () => {
    await run(['mail', 'list', '--to', 'a-workspace']);
    expect(seen[0]!.url).toBe('/api/mail?to=a-workspace');
  });

  it('lists closed runs through the route table instead of hiding the query in prose', async () => {
    await run(['runs', 'list', '--closed', '1']);
    expect(seen[0]!.url).toBe('/api/runs?closed=1');
  });

  it('appends two declared keys on a row that takes two', async () => {
    await run(['peers', 'list', '--of', 'me', '--project', 'ccrc-pwa']);
    expect(seen[0]!.url).toBe('/api/peers?of=me&project=ccrc-pwa');
  });

  it('refuses a key the row does not declare, rather than passing it through', async () => {
    const r = await run(['mail', 'list', '--project', 'ccrc-pwa']);
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });

  it('refuses a key no row declares anywhere', async () => {
    for (const k of ['--url', '--host', '--path', '--raw', '--as', '--from-id']) {
      seen = [];
      const r = await run(['mail', 'list', k, 'x']);
      expect(r.status, `${k} must be refused`).not.toBe(0);
      expect(seen, `${k} must not reach the wire`).toHaveLength(0);
    }
  });

  it('refuses a query VALUE that could smuggle a second parameter or a path', async () => {
    for (const bad of ['a&b=c', 'a b', '../x', 'a#f', 'a?b', '']) {
      seen = [];
      const r = await run(['mail', 'list', '--to', bad]);
      expect(r.status, `value ${JSON.stringify(bad)} must be refused`).not.toBe(0);
      expect(seen, `value ${JSON.stringify(bad)} must not reach the wire`).toHaveLength(0);
    }
  });

  it('appends the programme filter on mail list', async () => {
    await run(['mail', 'list', '--program', 'build4']);
    expect(seen[0]!.url).toBe('/api/mail?program=build4');
  });

  it('exercises `all` and `limit` on mail list together — neither is a bare flag', async () => {
    // The generic `--*` arm (`:279`–`:287`) always consumes a VALUE — there is
    // no bare-flag form on this client — so `--all` rides as `--all 1`, exactly
    // like `GET /api/mail?to=`'s existing `all` key.
    await run(['mail', 'list', '--program', 'build4', '--all', '1', '--limit', '20']);
    expect(seen[0]!.url).toBe('/api/mail?program=build4&all=1&limit=20');
  });

  it('reaches the feed, filtered and limited', async () => {
    await run(['feed', 'list', '--program', 'build4', '--limit', '50']);
    expect(seen[0]!.url).toBe('/api/feed?program=build4&limit=50');
  });

  it('refuses a key feed list does not declare', async () => {
    const r = await run(['feed', 'list', '--to', 'demo-quiet-mesa']);
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });

  it('derives the ask-list parent and uuid from this pane', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['asks', 'list'], undefined, { TMUX_PANE: '%7' });
    expect(r.status).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('/api/asks?parent=demo-ws&fromUuid=uuid-7&state=held');
  });

  it('accepts only the derived parent when asks list is given --parent', async () => {
    plantPane('demo-ws', 'uuid-7');
    const same = await run(['asks', 'list', '--parent', 'demo-ws'], undefined,
      { TMUX_PANE: '%7' });
    expect(same.status).toBe(0);
    expect(seen[0]!.url).toBe('/api/asks?parent=demo-ws&fromUuid=uuid-7&state=held');

    seen = [];
    const other = await run(['asks', 'list', '--parent', 'someone-else'], undefined,
      { TMUX_PANE: '%7' });
    expect(other.status).not.toBe(0);
    expect(other.stdout).toContain('parent-mismatch');
    expect(seen, 'a caller-selected parent reached the wire').toHaveLength(0);
  });

  it('does not expose fromUuid as a caller-supplied ask-list query', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['asks', 'list', '--fromUuid', 'forged'], undefined,
      { TMUX_PANE: '%7' });
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });

  it('refuses ask listing with no pane or a non-URL-safe derived uuid', async () => {
    plantPane('demo-ws', 'uuid-7');
    const noPane = await run(['asks', 'list'], undefined, { TMUX_PANE: undefined, TMUX: undefined });
    expect(noPane.status).not.toBe(0);
    expect(noPane.stdout).toContain('no-pane');
    expect(seen).toHaveLength(0);

    plantPane('demo-ws', 'uuid?forged=1');
    const badUuid = await run(['asks', 'list'], undefined, { TMUX_PANE: '%7' });
    expect(badUuid.status).not.toBe(0);
    expect(badUuid.stdout).toContain('bad-uuid');
    expect(seen).toHaveLength(0);
  });
});

describe('the body comes from --json, and only from there', () => {
  // `claims take` is the plain POST here: `runs open` and `ledger allocate` are
  // the two rows whose body the client fills (their own describes below), so a
  // "sent verbatim" case on either would measure the fill, not the transport.
  it('sends a file body verbatim', async () => {
    const f = path.join(home, 'body.json');
    fs.writeFileSync(f, '{"program":"p","wave":1}');
    await run(['claims', 'take', '--json', f]);
    expect(seen[0]!.body).toBe('{"program":"p","wave":1}');
  });

  it('reads stdin for --json -', async () => {
    await run(['claims', 'take', '--json', '-'], '{"program":"from-stdin"}');
    expect(seen[0]!.body).toBe('{"program":"from-stdin"}');
  });

  it('refuses a --json file that does not exist rather than sending an empty body', async () => {
    const r = await runBoth(['runs', 'open', '--json', path.join(home, 'nope.json')]);
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });

  it('sets content-type on a POST that carries a body', async () => {
    const f = path.join(home, 'body.json');
    fs.writeFileSync(f, '{}');
    await run(['claims', 'take', '--json', f]);
    expect(seen).toHaveLength(1);
  });

  it.each([
    ['answer', '/api/questions/ask-7/rule'],
    ['release', '/api/questions/ask-7/release'],
  ])('carries only the declared ask %s id and JSON body (the row\'s kind spliced first)', async (verb, url) => {
    const body = verb === 'answer'
      ? '{"fromId":"parent","fromUuid":"u","optionIndexes":[0]}'
      : '{"fromId":"parent","fromUuid":"u"}';
    await run(['asks', verb, '7', '--json', '-'], body);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: 'POST', url, body: `{"kind":"ask",${body.slice(1)}` });
  });
});

describe('unknown verbs refuse rather than improvise', () => {
  it.each([[['runs']], [['nope', 'list']], [['runs', 'nope']], [[]]])('%s', async (args) => {
    const r = await runBoth(args as string[]);
    expect(r.status).not.toBe(0);
    expect(seen).toHaveLength(0);
  });
});

describe('whoami: the pane is the proof', () => {
  it('answers for THIS pane, and names it as an explicit target', async () => {
    plantPane('demo-ws');
    const r = await run(['whoami'], undefined, { TMUX_PANE: '%7' });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ id: 'demo-ws', uuid: 'u-1234' });
    expect(tmuxArgv()[0], 'tmux was asked about the BOX, not about this pane')
      .toContain('-t %7');
  });

  it('refuses with NO pane even though tmux would gladly answer', async () => {
    // THE PRESENCE THE ABSENCE NEEDS: the stub SUCCEEDS and names a session that
    // is not the caller's, which is exactly what the real binary does — measured
    // 2026-09-02 from `env -i`, exit 0, another project's session.
    plantPane('someone-else');
    const r = await run(['whoami'], undefined, { TMUX_PANE: undefined, TMUX: undefined });
    // ASSERTED FIRST, deliberately: this is the live defect, and a mutation that
    // reopens it should red with the leaked identity in the message rather than
    // with `expected 0 not to be 0`.
    expect(r.stdout + r.stderr, 'it answered with another session identity')
      .not.toContain('someone-else');
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('no-pane');
    expect(tmuxArgv(), 'tmux was shelled before the gate decided').toEqual([]);
  });

  it('refuses a TMUX_PANE that is not a pane id — the forgery door', async () => {
    // `-t` accepts a SESSION name, so an unvalidated `TMUX_PANE=cc-other` asks
    // tmux about someone else's session and is believed.
    plantPane('demo-ws');
    const r = await run(['whoami'], undefined, { TMUX_PANE: 'cc-someone-else' });
    expect(tmuxArgv(), 'a session NAME reached -t as though it were a pane').toEqual([]);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('bad-pane');
  });

  it('says tmux could not answer FOR THIS PANE, not that there is no session', async () => {
    // No plantPane: the harness's own poisoned tmux answers rc 97 and prints
    // nothing (`ghContainedEnv`'s `tmux` row and the stub loop that writes it),
    // which is the "tmux refused" case.
    const r = await run(['whoami'], undefined, { TMUX_PANE: '%7' });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('could not answer for this pane');
    expect(r.stdout, 'the measured-false detail is back')
      .not.toContain('not inside a tmux session');
  });

  it('refuses when the registry has no uuid for the derived id', async () => {
    // A REGRESSION PIN CARRIED ACROSS THE REWRITE, not a new guard: today's
    // client already refuses here, so this case is green before and after. It is
    // written down because the rewrite moves the check into a new function, and
    // its mutation (Step 5 (iv)) is what makes it more than decoration.
    plantPane('demo-ws');
    fs.rmSync(path.join(home, '.cc-sessions', 'demo-ws.uuid'));
    const r = await run(['whoami'], undefined, { TMUX_PANE: '%7' });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('no-uuid');
  });

  it('is sliced correctly by the corpora that slice it — their expansions, this stdout', async () => {
    plantPane('demo-ws');
    const r = await run(['whoami'], undefined, { TMUX_PANE: '%7' });
    expect(r.status).toBe(0);
    const fence = identityFence('worker');
    // Byte-identical across the two corpora is a standing property (a skill
    // reaches a home only once its installer has run there, so the block is
    // duplicated on purpose); asserting it here is what lets ONE run below
    // speak for both.
    expect(identityFence('coordinator'), 'the two corpora have drifted apart').toBe(fence);
    const got = await sh(`who=$(cat)\n${fence}\nprintf '%s|%s' "$id" "$uuid"`, r.stdout);
    expect(got, 'the corpora slice this stdout into a malformed identity')
      .toBe('demo-ws|u-1234');
  });
});

// Delegation broker wave 3, Task 15 (plan steps 2 and 7). `coordinators intent <set|clear> --session <id>` is the one row whose grammar
// is not the generic `<group> <verb> [<id>] [--json] [--key value]` one: a focused special case, run before the generic parser, that
// accepts EXACTLY those words. The session and its uuid come from the PANE (`derive_identity`); `--session` is only an assertion that
// must equal the derived id, so it can never select another session. The body is synthesized here, never read from a file or stdin.
describe('coordinators intent: a focused grammar, identity from the pane', () => {
  const INTENT = '/api/coordinators/demo-ws/intent';
  const pane = { TMUX_PANE: '%7' };

  it.each(['set', 'clear'])('%s posts {action, byId, byUuid} for THIS pane, to the path derived from it', async (action) => {
    plantPane('demo-ws', 'u-1234');
    const r = await run(['coordinators', 'intent', action, '--session', 'demo-ws'], undefined, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.method).toBe('POST');
    expect(seen[0]!.url).toBe(INTENT);
    expect(seen[0]!.body).toBe(`{"action":"${action}","byId":"demo-ws","byUuid":"u-1234"}`);
    expect(seen[0]!.auth, 'the box token still rides curl\'s stdin config').toBe(TOKEN);
    expect(tmuxArgv()[0], 'the pane was passed as an explicit tmux target').toContain('-t %7');
  });

  it('prints the server\'s answer verbatim and never the token', async () => {
    plantPane('demo-ws');
    reply = { code: 200, body: '{"ok":true,"changed":true}' };
    const r = await run(['coordinators', 'intent', 'set', '--session', 'demo-ws'], undefined, pane);
    expect(r.stdout.trim()).toBe('{"ok":true,"changed":true}');
    expect(r.stderr).toMatch(/^http 200$/m);
    expect(r.stdout + r.stderr, 'the token reached an output stream').not.toContain(TOKEN);
  });

  it('refuses --session that is not the pane-derived session, and sends nothing (it asserts; it never selects)', async () => {
    plantPane('demo-ws');
    const r = await run(['coordinators', 'intent', 'set', '--session', 'someone-else'], undefined, pane);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('session-mismatch');
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, error: 'session-mismatch' });
    expect(seen, 'a declaration for another session reached the wire').toHaveLength(0);
    expect(r.stdout + r.stderr).not.toContain('someone-else"');
  });

  it('refuses with no pane even when tmux would answer, and sends nothing', async () => {
    plantPane('someone-else');
    const r = await run(['coordinators', 'intent', 'set', '--session', 'someone-else'], undefined, { TMUX_PANE: undefined, TMUX: undefined });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('no-pane');
    expect(seen).toHaveLength(0);
    expect(tmuxArgv(), 'tmux was shelled before the gate decided').toEqual([]);
  });

  it.each<[string, string[]]>([
    ['no action', ['coordinators', 'intent']],
    ['an unknown action', ['coordinators', 'intent', 'toggle', '--session', 'demo-ws']],
    ['an upper-case action', ['coordinators', 'intent', 'SET', '--session', 'demo-ws']],
    ['the action after the flag', ['coordinators', 'intent', '--session', 'demo-ws', 'set']],
    ['a missing --session', ['coordinators', 'intent', 'set']],
    ['a --session without a value', ['coordinators', 'intent', 'set', '--session']],
    ['a DUPLICATE --session', ['coordinators', 'intent', 'set', '--session', 'demo-ws', '--session', 'demo-ws']],
    ['an extra flag', ['coordinators', 'intent', 'set', '--session', 'demo-ws', '--by', 'demo-ws']],
    ['--json', ['coordinators', 'intent', 'set', '--session', 'demo-ws', '--json', '-']],
    ['a query key', ['coordinators', 'intent', 'set', '--session', 'demo-ws', '--all', '1']],
    ['a trailing word', ['coordinators', 'intent', 'set', '--session', 'demo-ws', 'extra']],
    ['a positional id', ['coordinators', 'intent', 'demo-ws', 'set', '--session', 'demo-ws']],
    ['a --session that is not a plain id', ['coordinators', 'intent', 'set', '--session', 'demo/../ws']],
  ])('refuses %s, with one parseable envelope, and sends nothing', async (_name, args) => {
    plantPane('demo-ws');
    const r = await run(args, '{"action":"set"}', pane);
    expect(r.status).not.toBe(0);
    expect(JSON.parse(r.stdout.trim().split('\n')[0]!)).toMatchObject({ ok: false });
    expect(seen, 'a malformed intent command reached the wire').toHaveLength(0);
  });

  it('is the only row that takes --session: every other row refuses it by name', async () => {
    plantPane('demo-ws');
    const r = await run(['runs', 'list', '--session', 'demo-ws'], undefined, pane);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('unknown-query');
    expect(seen).toHaveLength(0);
    // …and the generic rows are untouched by the special case: no action word, no derived body.
    seen.length = 0;
    await run(['runs', 'list'], undefined, pane);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.body).toBe('');
  });

  it('the usage text names the grammar, and `coordinators` alone says what is missing', async () => {
    const r = await run(['coordinators']);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('no-verb');
    const h = await run(['--help']);
    expect(h.stderr).toContain('coordinators intent');
    expect(h.stderr).toContain('--session');
  });
});

describe('ledger allocate carries an identity, or refuses', () => {
  const BODY = '{"project":"p","count":2,"title":"t"}';

  it('fills byId from this pane when the body names none', async () => {
    plantPane('demo-ws');
    await run(['ledger', 'allocate', '--json', '-'], BODY, { TMUX_PANE: '%7' });
    expect(seen).toHaveLength(1);
    expect(JSON.parse(seen[0]!.body))
      .toEqual({ byId: 'demo-ws', project: 'p', count: 2, title: 't' });
  });

  it('an EMPTY object body gets a whole object back, not a trailing comma', async () => {
    // The splice's OTHER arm, and the one no other case here reaches: every
    // body above has at least one key, so the general form `{"byId":"x",<rest>`
    // is always well-formed and the empty-object branch could be deleted with
    // the whole file green — while `{"byId":"demo-ws",}` went on the wire as
    // something no JSON parser accepts.
    for (const body of ['{}', '{ }']) {
      seen.length = 0;
      plantPane('demo-ws');
      const r = await run(['ledger', 'allocate', '--json', '-'], body, { TMUX_PANE: '%7' });
      expect(r.status, `an empty object body (${body}) refused`).toBe(0);
      expect(seen).toHaveLength(1);
      expect(() => JSON.parse(seen[0]!.body), `${body} spliced into invalid JSON`)
        .not.toThrow();
      expect(seen[0]!.body).toBe('{"byId":"demo-ws"}');
    }
  });

  it('sends NOTHING when there is a body and no derivable identity', async () => {
    plantPane('someone-else');                       // tmux WOULD answer
    const r = await run(['ledger', 'allocate', '--json', '-'], BODY,
      { TMUX_PANE: undefined, TMUX: undefined });
    expect(seen, 'an unattributed allocate reached the wire').toHaveLength(0);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('no-pane');
  });

  it('refuses a present-but-BLANK byId rather than laundering it into the column', async () => {
    // What a derivation that failed on the caller's side produces. The route
    // stores '' with the same confidence as a real id, so the refusal has to
    // happen here or not at all.
    plantPane('demo-ws');
    const r = await run(['ledger', 'allocate', '--json', '-'],
      '{"byId":"","project":"p"}', { TMUX_PANE: '%7' });
    expect(seen).toHaveLength(0);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('bad-body');
  });

  it('the SPACED spelling of that blank is the same refusal', async () => {
    // What the whitespace-stripped copy buys, measured rather than asserted in
    // a comment: `{"byId" : ""}` is one keystroke away from the case above and
    // reaches the wire without the strip, splice and all.
    plantPane('demo-ws');
    const r = await run(['ledger', 'allocate', '--json', '-'],
      '{"byId" : "","project":"p"}', { TMUX_PANE: '%7' });
    expect(seen, 'a spaced blank byId reached the wire').toHaveLength(0);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('bad-body');
  });

  it('refuses a body that is not a JSON object rather than splicing into it', async () => {
    plantPane('demo-ws');
    const r = await run(['ledger', 'allocate', '--json', '-'], '[1,2]', { TMUX_PANE: '%7' });
    expect(seen, 'a spliced non-object reached the wire').toHaveLength(0);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('bad-body');
  });

  it('leading whitespace is not what "not a JSON object" means', async () => {
    // A heredoc or a pretty-printer indents; the object-check has to look past
    // that or it refuses a body that is fine. Pinned because the refusal it
    // would produce is `bad-body` — the same word a real non-object gets, so
    // the case above cannot tell the two apart.
    plantPane('demo-ws');
    const r = await run(['ledger', 'allocate', '--json', '-'],
      '\n  {"project":"p"}', { TMUX_PANE: '%7' });
    expect(r.status, r.stdout).toBe(0);
    expect(JSON.parse(seen[0]!.body)).toEqual({ byId: 'demo-ws', project: 'p' });
  });

  it('--by is the door for a caller with no pane', async () => {
    await run(['ledger', 'allocate', '--by', 'ci-runner', '--json', '-'], BODY,
      { TMUX_PANE: undefined, TMUX: undefined });
    expect(seen).toHaveLength(1);
    expect(JSON.parse(seen[0]!.body).byId).toBe('ci-runner');
  });

  it('--by outranks the pane it is standing next to', async () => {
    // The case above runs --by with NO pane, so it measures the door and not
    // the precedence: with both present, either order satisfies it. An explicit
    // flag has to win, because the caller who typed it is the one who knows the
    // pane is the wrong answer — a coordinator allocating on a worker's behalf.
    plantPane('demo-ws');
    await run(['ledger', 'allocate', '--by', 'ci-runner', '--json', '-'], BODY,
      { TMUX_PANE: '%7' });
    expect(seen).toHaveLength(1);
    expect(JSON.parse(seen[0]!.body).byId, 'the pane outranked an explicit --by')
      .toBe('ci-runner');
  });

  it('--by is refused on every other row, and its value must be a plain id', async () => {
    const a = await run(['claims', 'take', '--by', 'x', '--json', '-'], '{}');
    expect(a.status).not.toBe(0);
    expect(seen).toHaveLength(0);
    const b = await run(['ledger', 'allocate', '--by', 'a b', '--json', '-'], BODY);
    expect(b.status).not.toBe(0);
    expect(b.stdout).toContain('bad-by');
    expect(seen).toHaveLength(0);
  });

  // GREEN BEFORE AND AFTER — pins on the new code's restraint, reddable only by
  // Step 5's mutations (ii) and (v). Written down because without them the two
  // decisions they record would be true by accident.
  it('leaves a caller-supplied byId exactly as written', async () => {
    plantPane('demo-ws');
    await run(['ledger', 'allocate', '--json', '-'],
      '{"byId":"chosen","project":"p"}', { TMUX_PANE: '%7' });
    expect(seen[0]!.body).toBe('{"byId":"chosen","project":"p"}');
  });

  it('a BODYLESS allocate is untouched — there is nothing to attribute', async () => {
    // The scope decision, pinned: the rule is about a body THIS CLIENT SENDS,
    // and the closed-table row above already exercises the path with none.
    // That row reds under Step 5's (v) too, so it is a real pin and not a
    // silent one; this case is what states the reason it holds.
    const r = await run(['ledger', 'allocate'], undefined,
      { TMUX_PANE: undefined, TMUX: undefined });
    expect(r.status).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.body).toBe('');
  });
});

// D-5298 (coordinator-first routing, spec §6.4; plan Task 11a). `POST /api/runs`
// is where a coordinator becomes a child's parent, and the server half (Task 11b)
// will refuse a claimant it cannot attribute. This half ships first, on the fleet
// box: the client fills `claimedByUuid` from the caller's own `$REG/<id>.uuid`
// (the pane, then the registry, exactly as `whoami` and `asks list` derive it),
// so no coordinator's documented body has to change. An older server reads the
// extra field as nothing. The fixture body is the coordinator skill's executable
// `runs open` example and its review-run form, with neutral ids.
describe('runs open carries its claimant\'s identity (D-5298)', () => {
  const CLAIMANT = 'project-a-calm-mesa';
  const CLAIMANT_UUID = 'u-calm-mesa-0001';
  const WAVE = {
    program: 'program-a', title: 'Wave 1', project: 'project-a', homeProject: 'project-a',
    wave: 1, waveOf: null, claimedBy: CLAIMANT,
  };
  const REVIEW = {
    program: 'program-a', title: 'Review wave 1', kind: 'review', reviews: 12,
    claimedBy: CLAIMANT, homeProject: 'project-a',
  };

  it.each([
    ['a wave run', WAVE],
    ['a review run', REVIEW],
  ])('fills claimedByUuid from this pane\'s own .uuid on %s', async (_what, body) => {
    plantPane(CLAIMANT, CLAIMANT_UUID);
    // Another session's .uuid beside it: the fill reads the PANE's, not any row.
    fs.writeFileSync(path.join(home, '.cc-sessions', 'project-a-open-dune.uuid'), 'u-open-dune-0002\n');
    const r = await run(['runs', 'open', '--json', '-'], JSON.stringify(body), { TMUX_PANE: '%7' });
    expect(r.status, r.stdout).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.method).toBe('POST');
    expect(seen[0]!.url).toBe('/api/runs');
    expect(JSON.parse(seen[0]!.body)).toEqual({ ...body, claimedByUuid: CLAIMANT_UUID });
    expect(tmuxArgv().some((a) => a.includes('-t %7')), 'the pane was not the tmux target').toBe(true);
  });

  it('an EMPTY object body gets a whole object back, not a trailing comma', async () => {
    for (const body of ['{}', '{ }']) {
      seen.length = 0;
      plantPane(CLAIMANT, CLAIMANT_UUID);
      const r = await run(['runs', 'open', '--json', '-'], body, { TMUX_PANE: '%7' });
      expect(r.status, `an empty object body (${body}) refused`).toBe(0);
      expect(seen).toHaveLength(1);
      expect(seen[0]!.body).toBe(`{"claimedByUuid":"${CLAIMANT_UUID}"}`);
    }
  });

  it('leading whitespace (a heredoc, a pretty-printer) is still an object', async () => {
    plantPane(CLAIMANT, CLAIMANT_UUID);
    const r = await run(['runs', 'open', '--json', '-'], `\n  ${JSON.stringify(WAVE)}`, { TMUX_PANE: '%7' });
    expect(r.status, r.stdout).toBe(0);
    expect(JSON.parse(seen[0]!.body)).toEqual({ ...WAVE, claimedByUuid: CLAIMANT_UUID });
  });

  it('sends NOTHING when there is a body and no derivable identity', async () => {
    plantPane('project-b-far-ridge', 'u-far-ridge-0003');   // tmux WOULD answer
    const r = await run(['runs', 'open', '--json', '-'], JSON.stringify(WAVE),
      { TMUX_PANE: undefined, TMUX: undefined });
    expect(seen, 'an unattributed runs open reached the wire').toHaveLength(0);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('no-pane');
  });

  it('sends NOTHING when the pane\'s session has no .uuid', async () => {
    plantPane(CLAIMANT, CLAIMANT_UUID);
    fs.rmSync(path.join(home, '.cc-sessions', `${CLAIMANT}.uuid`));
    const r = await run(['runs', 'open', '--json', '-'], JSON.stringify(WAVE), { TMUX_PANE: '%7' });
    expect(seen).toHaveLength(0);
    expect(r.stdout).toContain('no-uuid');
  });

  it.each([
    ['a blank claimedByUuid', '{"claimedByUuid":"","claimedBy":"project-a-calm-mesa"}'],
    ['its spaced spelling', '{"claimedByUuid" : "","claimedBy":"project-a-calm-mesa"}'],
    ['a body that is not a JSON object', '[1,2]'],
  ])('refuses %s rather than sending it', async (_what, body) => {
    plantPane(CLAIMANT, CLAIMANT_UUID);
    const r = await run(['runs', 'open', '--json', '-'], body, { TMUX_PANE: '%7' });
    expect(seen).toHaveLength(0);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('bad-body');
  });

  it('leaves a caller-supplied claimedByUuid exactly as written, and needs no pane for it', async () => {
    // Never an override: the server re-measures it against the registry
    // (`requireAttribution`), so the caller who spoke owns the answer.
    const body = '{"claimedBy":"project-a-calm-mesa","claimedByUuid":"u-chosen"}';
    const r = await run(['runs', 'open', '--json', '-'], body, { TMUX_PANE: undefined, TMUX: undefined });
    expect(r.status, r.stdout).toBe(0);
    expect(seen[0]!.body).toBe(body);
  });

  it('a BODYLESS runs open is untouched — there is nothing to attribute', async () => {
    const r = await run(['runs', 'open'], undefined, { TMUX_PANE: undefined, TMUX: undefined });
    expect(r.status).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.body).toBe('');
  });

  it.each([
    ['dispatch', '{"brief":"b"}'],
    ['advance', '{"to":"running","fingerprint":"f"}'],
    ['close', '{"state":"failed"}'],
    ['route', '{"target":"worker"}'],
  ])('runs %s sets no claimant, so its body is sent as written', async (verb, body) => {
    plantPane(CLAIMANT, CLAIMANT_UUID);
    await run(['runs', verb, '12', '--json', '-'], body, { TMUX_PANE: '%7' });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.body).toBe(body);
  });
});

describe('runs review-rounds: the coordinator\'s cap extension refuses locally only on a current cap file without review-rounds-v1 (D-8125)', () => {
  const capFile = (): string => path.join(home, '.ccrc', SERVER_CAPS_FILE);
  const nowS = (): number => Math.floor(Date.now() / 1000);
  const writeCaps = (words: readonly string[] = SERVER_CAPS, at = nowS()): void => {
    fs.writeFileSync(capFile(), renderServerCaps(words, at));
  };
  const REASON = 'two real majors open, down from four';
  const BODY = `{"reason":"${REASON}"}`;
  const PANE = { TMUX_PANE: '%7' };
  const sent = { method: 'POST', url: '/api/runs/7/review-rounds', auth: TOKEN,
    body: `{"byId":"demo-ws","byUuid":"u-1234",\"reason\":\"${REASON}\"}` };
  beforeEach(() => { plantPane('demo-ws'); });

  it('is a POST row on /api/runs/{id}/review-rounds that takes the id', () => {
    const row = clientRoutes().find((r) => r.key === 'runs.review-rounds');
    expect(row, 'the table has no [runs.review-rounds] row').toBeDefined();
    expect([row!.method, row!.path]).toEqual(['POST', '/api/runs/{id}/review-rounds']);
  });

  it('fills byId and byUuid from the pane and posts with no cap file', async () => {
    fs.rmSync(capFile(), { force: true });
    await run(['runs', 'review-rounds', '7', '--json', '-'], BODY, PANE);
    expect(seen).toEqual([sent]);
  });

  it('fills the pane identity with a current cap file listing review-rounds-v1', async () => {
    writeCaps();
    await run(['runs', 'review-rounds', '7', '--json', '-'], BODY, PANE);
    expect(seen).toEqual([sent]);
  });

  it.each([
    ['a typed byId', '{"byId":"coord-a","reason":"x"}'],
    ['a typed byUuid', '{"byUuid":"u","reason":"x"}'],
    ['a padded key', '{"byId ":"coord-a","reason":"x"}'],
    ['a nested key', '{"reason":"x","meta":{"byId":"coord-a"}}'],
    ['an escaped key', '{"\\u0062yId":"coord-a","reason":"x"}'],
    ['a differently-cased key', '{"BYID":"coord-a","reason":"x"}'],
  ])('refuses %s as bad-body and sends nothing', async (_n, body) => {
    const r = await run(['runs', 'review-rounds', '7', '--json', '-'], body, PANE);
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'bad-body']);
    expect(seen).toEqual([]);
  });

  it.each([
    ['by id in prose', '2 majors open: lookup by id returns a stale row'],
    ['nearby identifiers', 'two majors open in nearby identifiers handling'],
    ['standby identity', 'one major open: standby identity is wrong'],
    ['a backslash before a u', 'major open in C:\\\\users\\\\x path handling'],
  ])('sends a reason with %s, since only object keys are checked, not prose', async (_n, reason) => {
    const body = JSON.stringify({ reason });
    const r = await run(['runs', 'review-rounds', '7', '--json', '-'], body, PANE);
    expect(r.status).toBe(0);
    expect(seen).toEqual([{ method: 'POST', url: '/api/runs/7/review-rounds', auth: TOKEN,
      body: `{"byId":"demo-ws","byUuid":"u-1234",${body.slice(1)}` }]);
  });

  it('refuses a body that is not an object, sending nothing', async () => {
    const r = await run(['runs', 'review-rounds', '7', '--json', '-'], '["x"]', PANE);
    expect((JSON.parse(r.stdout) as { error: string }).error).toBe('bad-body');
    expect(seen).toEqual([]);
  });

  it('refuses outside a tmux pane (no identity to derive), sending nothing', async () => {
    const r = await run(['runs', 'review-rounds', '7', '--json', '-'], BODY, { TMUX_PANE: undefined, TMUX: undefined });
    expect((JSON.parse(r.stdout) as { error: string }).error).toBe('no-pane');
    expect(seen).toEqual([]);
  });

  it('a current cap file with questions-v1 only is refused no-review-rounds-door, nothing sent', async () => {
    writeCaps(['questions-v1']);
    const r = await run(['runs', 'review-rounds', '7', '--json', '-'], BODY, PANE);
    expect([r.status, JSON.parse(r.stdout)]).toEqual([2, { ok: false, error: 'no-review-rounds-door',
      detail: "this box's server predates the coordinator's review-rounds door; the cap is the operator's to lift" }]);
    expect(seen).toEqual([]);
  });

  it('a current cap file listing no words is refused too', async () => {
    writeCaps([]);
    const r = await run(['runs', 'review-rounds', '7', '--json', '-'], BODY, PANE);
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'no-review-rounds-door']);
    expect(seen).toEqual([]);
  });

  it('a cap file older than the lease sends (the server\'s 404 is then the answer)', async () => {
    writeCaps(['questions-v1'], nowS() - 181);
    await run(['runs', 'review-rounds', '7', '--json', '-'], BODY, PANE);
    expect(seen).toEqual([sent]);
  });
});

describe('the plan rows: identity in the query, the body as the caller gave it, gated on plan-v1 (D-8181)', () => {
  const capFile = (): string => path.join(home, '.ccrc', SERVER_CAPS_FILE);
  const nowS = (): number => Math.floor(Date.now() / 1000);
  const writeCaps = (words: readonly string[] = SERVER_CAPS, at = nowS()): void => {
    fs.writeFileSync(capFile(), renderServerCaps(words, at));
  };
  const ID = 'byId=demo-ws&byUuid=u-1234';

  it('the server advertises plan-v1', () => {
    expect(SERVER_CAPS).toContain('plan-v1');
  });

  it('plan put sends byId and byUuid in the query and the body unchanged', async () => {
    plantPane('demo-ws');
    const b = '{"home":"project-a","epics":[]}';
    const r = await run(['plan', 'put', 'prog-a', '--json', '-'], b, { TMUX_PANE: '%7' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.url, s.body])).toEqual([['POST', `/api/programmes/prog-a/plan?${ID}`, b]]);
  });

  it('plan triage names the team key in the path and plan take the programme; both send the identity in the query and the body unchanged (D-8183)', async () => {
    plantPane('demo-ws');
    const triage = '{"issue":"AAA-12","decision":"upkeep"}';
    const take = '{"issue":"AAA-12","epic":"e1"}';
    const calls: [string[], string][] = [[['plan', 'triage', 'AAA', '--json', '-'], triage], [['plan', 'take', 'prog-a', '--json', '-'], take]];
    for (const [args, b] of calls) {
      const r = await run(args, b, { TMUX_PANE: '%7' });
      expect(r.status, r.stdout + r.stderr).toBe(0);
    }
    expect(seen.map((s) => [s.method, s.url, s.body])).toEqual([
      ['POST', `/api/teams/AAA/plan/triage?${ID}`, triage], ['POST', `/api/programmes/prog-a/plan/take?${ID}`, take],
    ]);
  });

  it('a team key that is not SAFE_RE-plain is refused before anything is sent (D-8183)', async () => {
    plantPane('demo-ws');
    const r = await run(['plan', 'triage', 'AAA/../x', '--json', '-'], '{}', { TMUX_PANE: '%7' });
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'bad-id']);
    expect(seen).toEqual([]);
  });

  it('plan show sends no identity', async () => {
    const r = await run(['plan', 'show', 'prog-a']);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.url])).toEqual([['GET', '/api/programmes/prog-a/plan']]);
  });

  it('a current cap file without plan-v1 refuses no-plan-door and sends nothing', async () => {
    writeCaps(SERVER_CAPS.filter((w) => w !== 'plan-v1'));
    plantPane('demo-ws');
    for (const args of [['plan', 'show', 'prog-a'], ['plan', 'put', 'prog-a', '--json', '-'], ['plan', 'close', 'prog-a', '--json', '-'],
      ['plan', 'take', 'prog-a', '--json', '-'], ['plan', 'triage', 'AAA', '--json', '-'], ['plan', 'map-propose', 'AAA', '--json', '-']]) {
      const r = await run(args, '{}', { TMUX_PANE: '%7' });
      expect([r.status, (JSON.parse(r.stdout) as { error: string }).error], args.join(' ')).toEqual([2, 'no-plan-door']);
    }
    expect(seen).toEqual([]);
  });

  it('plan phase-ref sends the pane\'s identity in the query and the body unchanged (programme work map WM0)', async () => {
    plantPane('demo-ws');
    const b = '{"op":"carry","from":"p1","to":"p2","ticket":"t1"}';
    const r = await run(['plan', 'phase-ref', 'prog-a', '--json', '-'], b, { TMUX_PANE: '%7' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.url, s.body])).toEqual([['POST', `/api/programmes/prog-a/plan/phases/refs?${ID}`, b]]);
  });

  it('the phase-ref row is refused locally without plan-phases-v1', async () => {
    expect(SERVER_CAPS).toContain('plan-phases-v1');
    writeCaps(SERVER_CAPS.filter((w) => w !== 'plan-phases-v1'));
    plantPane('demo-ws');
    const r = await run(['plan', 'phase-ref', 'prog-a', '--json', '-'], '{"op":"add","phase":"p1","ref":{"kind":"epic","key":"e1"}}', { TMUX_PANE: '%7' });
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'capability-missing']);
    expect((JSON.parse(r.stdout) as { detail: string }).detail).toContain('plan-phases-v1');
    // the other plan rows still send: the word gates phase-ref alone
    await run(['plan', 'show', 'prog-a']);
    expect(seen.map((s) => s.url)).toEqual(['/api/programmes/prog-a/plan']);
  });

  it('the take and triage rows are refused locally without plan-inbound-v1, and no other row is (D-8736, round 4 A1)', async () => {
    expect(SERVER_CAPS).toContain('plan-inbound-v1');
    writeCaps(SERVER_CAPS.filter((w) => w !== 'plan-inbound-v1'));
    plantPane('demo-ws');
    for (const args of [['plan', 'take', 'prog-a', '--json', '-'], ['plan', 'triage', 'AAA', '--json', '-']]) {
      const r = await run(args, '{}', { TMUX_PANE: '%7' });
      expect([r.status, (JSON.parse(r.stdout) as { error: string }).error], args.join(' ')).toEqual([2, 'capability-missing']);
      expect((JSON.parse(r.stdout) as { detail: string }).detail).toContain('plan-inbound-v1');
    }
    expect(seen).toEqual([]);
    // the other plan rows still send: the word gates take and triage alone
    await run(['plan', 'show', 'prog-a']);
    expect(seen.map((s) => s.url)).toEqual(['/api/programmes/prog-a/plan']);
  });

  it('take and triage send when the cap file is current and carries plan-inbound-v1, or is absent (D-8736)', async () => {
    plantPane('demo-ws');
    const b = '{"issue":"AAA-12","decision":"upkeep"}';
    let r = await run(['plan', 'triage', 'AAA', '--json', '-'], b, { TMUX_PANE: '%7' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    writeCaps(SERVER_CAPS);
    r = await run(['plan', 'triage', 'AAA', '--json', '-'], b, { TMUX_PANE: '%7' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen.map((s) => s.url.split('?')[0])).toEqual(['/api/teams/AAA/plan/triage', '/api/teams/AAA/plan/triage']);
  });

  it('plan ticket-done sends the pane\'s identity in the query and the body unchanged (programme work map WM1)', async () => {
    plantPane('demo-ws');
    const b = '{"ticket":"t1","evidence":{"runId":12}}';
    const r = await run(['plan', 'ticket-done', 'prog-a', '--json', '-'], b, { TMUX_PANE: '%7' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.url, s.body])).toEqual([['POST', `/api/programmes/prog-a/plan/tickets/done?${ID}`, b]]);
  });

  it('the ticket-done row is refused locally without plan-ticket-done-v1', async () => {
    expect(SERVER_CAPS).toContain('plan-ticket-done-v1');
    writeCaps(SERVER_CAPS.filter((w) => w !== 'plan-ticket-done-v1'));
    plantPane('demo-ws');
    const r = await run(['plan', 'ticket-done', 'prog-a', '--json', '-'], '{"ticket":"t1","evidence":{"pr":7}}', { TMUX_PANE: '%7' });
    expect([r.status, (JSON.parse(r.stdout) as { error: string }).error]).toEqual([2, 'capability-missing']);
    expect((JSON.parse(r.stdout) as { detail: string }).detail).toContain('plan-ticket-done-v1');
    // the other plan rows still send, phase-ref included: the word gates ticket-done alone
    await run(['plan', 'phase-ref', 'prog-a', '--json', '-'], '{"op":"add","phase":"p1","ref":{"kind":"epic","key":"e1"}}', { TMUX_PANE: '%7' });
    expect(seen.map((s) => s.url)).toEqual([`/api/programmes/prog-a/plan/phases/refs?${ID}`]);
  });

  it('an absent or stale cap file sends', async () => {
    await run(['plan', 'show', 'prog-a']);
    writeCaps(SERVER_CAPS.filter((w) => w !== 'plan-v1'), nowS() - 181);
    await run(['plan', 'show', 'prog-a']);
    expect(seen.map((s) => s.url)).toEqual(['/api/programmes/prog-a/plan', '/api/programmes/prog-a/plan']);
  });
});

describe('linking confirm fills identity from the pane and refuses a caller-named identity (D-8809)', () => {
  const pane = { TMUX_PANE: '%7' };
  const BODY = '{"project":"project-a","team":"AAA","workspace":null}';
  const confirm = (body?: string): Promise<Run> => run(['linking', 'confirm', ...(body === undefined ? [] : ['--json', '-'])], body, pane);
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row is a POST that takes no id and no query key', () => {
    const row = clientRoutes().find((r) => r.key === 'linking.confirm');
    expect([row!.method, row!.path, row!.needsId, row!.query]).toEqual(['POST', '/api/linking/confirm', false, []]);
  });

  it('sends the body with the pane\'s pair added and the box token, and nothing in the query', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await confirm(BODY);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/linking/confirm', TOKEN]);
    expect(JSON.parse(seen[0]!.body)).toEqual({ byId: 'demo-ws', byUuid: 'uuid-7', ...JSON.parse(BODY) });
  });

  it('refuses a body naming byId or byUuid, no body, and a non-object, each unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const b of ['{"byId":"someone-else","team":"AAA"}', '{"team":"AAA","byUuid" : "x"}']) {
      const r = await confirm(b);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    expect(errorOf(await confirm())).toBe('no-body');
    expect(errorOf(await confirm('[]'))).toBe('bad-body');
    expect(seen).toEqual([]);
  });
});

describe('linking suggest fills identity from the pane and refuses a caller-named identity (D-8808)', () => {
  const pane = { TMUX_PANE: '%7' };
  const BODY = '{"project":"project-a","team":"AAA","why":"the branches name it"}';
  const suggest = (body?: string): Promise<Run> => run(['linking', 'suggest', ...(body === undefined ? [] : ['--json', '-'])], body, pane);
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row is a POST that takes no id and no query key', () => {
    const row = clientRoutes().find((r) => r.key === 'linking.suggest');
    expect([row!.method, row!.path, row!.needsId, row!.query]).toEqual(['POST', '/api/linking/suggest', false, []]);
  });

  it('sends the body with the pane\'s pair added and the box token, and nothing in the query', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await suggest(BODY);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/linking/suggest', TOKEN]);
    expect(JSON.parse(seen[0]!.body)).toEqual({ byId: 'demo-ws', byUuid: 'uuid-7', ...JSON.parse(BODY) });
  });

  it('refuses a body naming byId or byUuid, no body, and a non-object, each unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const b of ['{"byId":"someone-else","team":"AAA"}', '{"team":"AAA","byUuid" : "x"}']) {
      const r = await suggest(b);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    expect(errorOf(await suggest())).toBe('no-body');
    expect(errorOf(await suggest('[]'))).toBe('bad-body');
    expect(seen).toEqual([]);
  });
});

describe('linking capture fills identity from the pane and refuses a caller-named identity (linear-hierarchy wave 8)', () => {
  const pane = { TMUX_PANE: '%7' };
  const BODY = '{"project":"project-a","programme":"prog-a"}';
  const capture = (body?: string): Promise<Run> => run(['linking', 'capture', ...(body === undefined ? [] : ['--json', '-'])], body, pane);
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row is a POST that takes no id and no query key', () => {
    const row = clientRoutes().find((r) => r.key === 'linking.capture');
    expect([row!.method, row!.path, row!.needsId, row!.query]).toEqual(['POST', '/api/linking/attached-capture', false, []]);
  });

  it('sends the body with the pane\'s pair added and the box token, and nothing in the query', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await capture(BODY);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/linking/attached-capture', TOKEN]);
    expect(JSON.parse(seen[0]!.body)).toEqual({ ...JSON.parse(BODY), byId: 'demo-ws', byUuid: 'uuid-7' });
  });

  it('refuses a body naming byId or byUuid, no body, and a non-object, each unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const b of ['{"byId":"someone-else","project":"project-a"}', '{"project":"project-a","byUuid" : "x"}']) {
      const r = await capture(b);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    expect(errorOf(await capture())).toBe('no-body');
    expect(errorOf(await capture('[]'))).toBe('bad-body');
    expect(seen).toEqual([]);
  });
});

// The pane's pair goes LAST on the linking and call doors (review 3245 A2, the note doors' rule of review 2039 F7): the server's
// JSON parse keeps the later of two duplicate keys, so a spelling of `byId` or `byUuid` the textual refusal misses (a `\u` escape)
// never outranks the pane's. Red when the client splices the pair first.
describe('the linking and call doors put the pane\'s pair last (review 3245 A2, D-8808, D-8809)', () => {
  const pane = { TMUX_PANE: '%7' };
  it.each([
    [['linking', 'suggest', '--json', '-'], '/api/linking/suggest', '{"project":"project-a","team":"AAA","why":"w"}'],
    [['linking', 'confirm', '--json', '-'], '/api/linking/confirm', '{"project":"project-a","team":"AAA","workspace":null}'],
    [['linking', 'capture', '--json', '-'], '/api/linking/attached-capture', '{"project":"project-a","programme":"prog-a"}'],
    [['calls', 'record', 'prog-a', '--json', '-'], '/api/coord/programmes/prog-a/calls', '{"class":"routine","text":"t","options":["a"],"chosen":0,"why":"w"}'],
  ])('%j: an escaped byId or byUuid key cannot outrank the pane\'s pair', async (args, url, plain) => {
    plantPane('demo-ws', 'uuid-7');
    const forged = `{"by\\u0049d":"lane-b-project-a","by\\u0055uid":"u-other",${plain.slice(1)}`;
    const r = await run(args, forged, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect([seen[0]!.method, seen[0]!.url]).toEqual(['POST', url]);
    expect(JSON.parse(seen[0]!.body)).toMatchObject({ byId: 'demo-ws', byUuid: 'uuid-7' });
    expect(seen[0]!.body.endsWith(',"byId":"demo-ws","byUuid":"uuid-7"}')).toBe(true);
    seen = [];
    expect((await run(args, plain, pane)).status).toBe(0);
    expect(seen[0]!.body).toBe(`${plain.slice(0, -1)},"byId":"demo-ws","byUuid":"uuid-7"}`);
  });
});

describe('the Overlord inbox rows fill identity from the pane and send nothing else of it (Overlord W1, the inbox piece)', () => {
  const pane = { TMUX_PANE: '%7' };
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the rows: the two reads are GETs, the acknowledgement a POST, the message id on the last two', () => {
    const at = (k: string) => { const r = clientRoutes().find((x) => x.key === k)!; return [r.method, r.path, r.needsId, r.query]; };
    expect(at('overlord.inbox')).toEqual(['GET', '/api/overlord/inbox', false, []]);
    expect(at('overlord.messages')).toEqual(['GET', '/api/overlord/messages/{id}', true, []]);
    expect(at('overlord.acknowledge')).toEqual(['POST', '/api/overlord/messages/{id}/acknowledge', true, []]);
  });

  it.each([
    [['overlord', 'inbox'], '/api/overlord/inbox'],
    [['overlord', 'messages', '12'], '/api/overlord/messages/12'],
  ])('%j: GET with the pane\'s pair in the query, the token off argv, no body', async (args, p) => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(args, undefined, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth, seen[0]!.body]).toEqual(['GET', `${p}?byId=demo-ws&byUuid=uuid-7`, TOKEN, '']);
    expect(args.join(' ')).not.toContain(TOKEN);
  });

  it('acknowledge: POST with exactly the pane\'s pair as its body, byId then byUuid, and no query', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['overlord', 'acknowledge', '12'], undefined, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/overlord/messages/12/acknowledge', TOKEN]);
    expect(seen[0]!.body).toBe('{"byId":"demo-ws","byUuid":"uuid-7"}');
  });

  it('acknowledge: a --json of any body is refused bad-body, unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const b of ['{}', '{"note":"x"}', '{"byId":"someone-else"}']) {
      const r = await run(['overlord', 'acknowledge', '12', '--json', '-'], b, pane);
      expect([r.status, errorOf(r)], b).toEqual([2, 'bad-body']);
    }
    expect(seen).toEqual([]);
  });

  it('a typed identity or query key is refused unsent on all three', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const a of [['overlord', 'inbox', '--byId', 'x'], ['overlord', 'messages', '12', '--byUuid', 'x'], ['overlord', 'acknowledge', '12', '--byId', 'x']]) {
      const r = await run(a, undefined, pane);
      expect([r.status, errorOf(r)], a.join(' ')).toEqual([2, 'unknown-query']);
    }
    expect(seen).toEqual([]);
  });

  it('a message id that is not positive digits is refused bad-id, unsent; inbox takes no id', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const v of ['messages', 'acknowledge']) {
      for (const bad of ['0', '012', 'abc', '-1', '1.5', '../x', '12345678901']) {
        const r = await run(['overlord', v, bad], undefined, pane);
        expect([r.status, errorOf(r)], `${v} ${bad}`).toEqual([2, 'bad-id']);
      }
      expect(errorOf(await run(['overlord', v], undefined, pane))).toBe('no-id');
    }
    expect(errorOf(await run(['overlord', 'inbox', '12'], undefined, pane))).toBe('unexpected-id');
    expect(seen).toEqual([]);
  });

  it('a pane with no identity is refused, nothing sent', async () => {
    for (const a of [['overlord', 'inbox'], ['overlord', 'messages', '12'], ['overlord', 'acknowledge', '12']]) {
      const r = await run(a);
      expect(r.status, a.join(' ')).not.toBe(0);
    }
    expect(seen).toEqual([]);
  });
});

describe('the Overlord sequence row: the cursor\'s two integers, then the pane\'s pair (Overlord W1, sequence C)', () => {
  const pane = { TMUX_PANE: '%7' };
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row: a GET with no id, taking after and limit', () => {
    const r = clientRoutes().find((x) => x.key === 'overlord.sequence')!;
    expect([r.method, r.path, r.needsId, r.query]).toEqual(['GET', '/api/overlord/sequence', false, ['after', 'limit']]);
  });

  it.each([
    [['overlord', 'sequence'], '/api/overlord/sequence?byId=demo-ws&byUuid=uuid-7'],
    [['overlord', 'sequence', '--after', '0'], '/api/overlord/sequence?after=0&byId=demo-ws&byUuid=uuid-7'],
    [['overlord', 'sequence', '--after', '1200', '--limit', '50'], '/api/overlord/sequence?after=1200&limit=50&byId=demo-ws&byUuid=uuid-7'],
    [['overlord', 'sequence', '--limit', '500', '--after', '9'], '/api/overlord/sequence?limit=500&after=9&byId=demo-ws&byUuid=uuid-7'],
  ])('%j: GET with the cursor keys, then the pane\'s pair, the token off argv, no body', async (args, url) => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(args, undefined, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth, seen[0]!.body]).toEqual(['GET', url, TOKEN, '']);
  });

  it('a cursor or limit that is not a canonical non-negative integer is refused bad-query, unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const [k, v] of [['after', '-1'], ['after', '01'], ['after', 'x'], ['limit', '1_0'], ['limit', 'all'], ['after', '12345678901234567']]) {
      const r = await run(['overlord', 'sequence', `--${k}`, v!], undefined, pane);
      expect([r.status, errorOf(r)], `${k} ${v}`).toEqual([2, 'bad-query']);
    }
    expect(seen).toEqual([]);
  });

  it('an undeclared flag, a typed identity, an id or a body is refused, unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const a of [['overlord', 'sequence', '--cursor', '1'], ['overlord', 'sequence', '--byId', 'x'], ['overlord', 'sequence', '--byUuid', 'x']]) {
      const r = await run(a, undefined, pane);
      expect([r.status, errorOf(r)], a.join(' ')).toEqual([2, 'unknown-query']);
    }
    expect(errorOf(await run(['overlord', 'sequence', '12'], undefined, pane))).toBe('unexpected-id');
    expect(errorOf(await run(['overlord', 'sequence', '--after'], undefined, pane))).toBe('bad-args');
    expect(seen).toEqual([]);
  });

  it('a pane with no identity is refused, nothing sent', async () => {
    const r = await run(['overlord', 'sequence', '--after', '3']);
    expect(r.status).not.toBe(0);
    expect(seen).toEqual([]);
  });
});

describe('the Overlord board row: no keys, the pane\'s pair in the query (Overlord W1, PR B2)', () => {
  const pane = { TMUX_PANE: '%7' };
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row: a GET with no id and no query key', () => {
    const r = clientRoutes().find((x) => x.key === 'overlord.board')!;
    expect([r.method, r.path, r.needsId, r.query]).toEqual(['GET', '/api/overlord/board', false, []]);
  });

  it('a GET with the pane\'s pair in the query, the token off argv, no body', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['overlord', 'board'], undefined, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth, seen[0]!.body]).toEqual(['GET', '/api/overlord/board?byId=demo-ws&byUuid=uuid-7', TOKEN, '']);
  });

  it('a typed identity, a flag, an id or a body is refused, unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const a of [['overlord', 'board', '--byId', 'x'], ['overlord', 'board', '--byUuid', 'x'], ['overlord', 'board', '--project', 'project-a']]) {
      const r = await run(a, undefined, pane);
      expect([r.status, errorOf(r)], a.join(' ')).toEqual([2, 'unknown-query']);
    }
    expect(errorOf(await run(['overlord', 'board', '12'], undefined, pane))).toBe('unexpected-id');
    expect(seen).toEqual([]);
  });

  it('a pane with no identity is refused, nothing sent', async () => {
    const r = await run(['overlord', 'board'], undefined, { TMUX_PANE: undefined, TMUX: undefined });
    expect(r.status).not.toBe(0);
    expect(seen).toEqual([]);
  });
});

describe('the Overlord reader rows: the pane\'s pair in the query, the documents read\'s pair last in its body (W2r PR 1, C94)', () => {
  const pane = { TMUX_PANE: '%7' };
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the rows: one POST with no id, a GET by item id, a GET by programme slug, two GETs with their own query keys', () => {
    const rows = Object.fromEntries(clientRoutes().filter((x) => ['overlord.docs', 'overlord.item', 'overlord.story', 'overlord.landing', 'overlord.feed'].includes(x.key))
      .map((r) => [r.key, [r.method, r.path, r.needsId, r.query]]));
    expect(rows).toEqual({
      'overlord.docs': ['POST', '/api/overlord/docs', false, []],
      'overlord.item': ['GET', '/api/overlord/items/{id}', true, []],
      'overlord.story': ['GET', '/api/overlord/programmes/{id}/story', true, []],
      'overlord.landing': ['GET', '/api/overlord/landing', false, ['project', 'pr']],
      'overlord.feed': ['GET', '/api/overlord/feed', false, ['program', 'limit']],
    });
  });

  it('the four GETs: the pane\'s pair in the query after the declared keys, the token off argv, no body', async () => {
    plantPane('demo-ws', 'uuid-7');
    const pair = 'byId=demo-ws&byUuid=uuid-7';
    for (const [a, url] of [
      [['overlord', 'item', '12'], `/api/overlord/items/12?${pair}`],
      [['overlord', 'story', 'prog-a'], `/api/overlord/programmes/prog-a/story?${pair}`],
      [['overlord', 'landing', '--project', 'project-a', '--pr', '12'], `/api/overlord/landing?project=project-a&pr=12&${pair}`],
      [['overlord', 'feed', '--program', 'prog-a', '--limit', '20'], `/api/overlord/feed?program=prog-a&limit=20&${pair}`],
      [['overlord', 'feed'], `/api/overlord/feed?${pair}`],
    ] as const) {
      seen = [];
      const r = await run([...a], undefined, pane);
      expect(r.status, r.stdout + r.stderr).toBe(0);
      expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth, seen[0]!.body], a.join(' ')).toEqual(['GET', url, TOKEN, '']);
    }
  });

  it('the documents read: the caller\'s request with the pane\'s pair appended last', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['overlord', 'docs', '--json', '-'], '{"view":"tree","project":"project-a"}', pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect([seen[0]!.method, seen[0]!.url]).toEqual(['POST', '/api/overlord/docs']);
    const body = JSON.parse(seen[0]!.body) as Record<string, string>;
    expect(Object.entries(body)).toEqual([['view', 'tree'], ['project', 'project-a'], ['byId', 'demo-ws'], ['byUuid', 'uuid-7']]);
  });

  it('a typed identity, an undeclared flag, a bad item id, a body naming the pair or no body is refused, unsent', async () => {
    plantPane('demo-ws', 'uuid-7');
    for (const a of [['overlord', 'feed', '--byId', 'x'], ['overlord', 'landing', '--project', 'project-a', '--byUuid', 'x'], ['overlord', 'item', '12', '--project', 'project-a']]) {
      const r = await run(a, undefined, pane);
      expect([r.status, errorOf(r)], a.join(' ')).toEqual([2, 'unknown-query']);
    }
    const bad = await run(['overlord', 'item', 'abc'], undefined, pane);
    expect([errorOf(bad), (JSON.parse(bad.stdout) as { detail: string }).detail]).toEqual(['bad-id', 'the item id is not a positive number']);
    expect(errorOf(await run(['overlord', 'messages', 'abc'], undefined, pane))).toBe('bad-id');
    expect(errorOf(await run(['overlord', 'docs', '--json', '-'], '{"view":"projects","byId":"other"}', pane))).toBe('bad-body');
    expect(errorOf(await run(['overlord', 'docs', '--json', '-'], '{"view":"projects", "byUuid" : "u"}', pane))).toBe('bad-body');
    expect(errorOf(await run(['overlord', 'docs'], undefined, pane))).toBe('no-body');
    expect(seen).toEqual([]);
  });

  it('a pane with no identity is refused, nothing sent', async () => {
    for (const a of [['overlord', 'item', '12'], ['overlord', 'feed']]) {
      const r = await run(a, undefined, { TMUX_PANE: undefined, TMUX: undefined });
      expect(r.status, a.join(' ')).not.toBe(0);
    }
    expect(seen).toEqual([]);
  });
});

// The Overlord's history read (Overlord W1, PR B1; plan w1-board-history.md Task 5, ruled R7): `overlord history` is the second
// grammar of one request, so the shared corpus runs through both readers and each case gets one verdict. The pane's pair goes
// LAST, and a request the reader refuses is refused here, unsent, with the reader's own word.
type CorpusArg = string | { $repeat: string; times: number } | { $list: string; times: number } | { $pad: string };
interface CorpusCase { name: string; verdict: string; clientVerdict?: string; bytes?: number; request: { verb: string; target?: Record<string, string>; agents: boolean; args: CorpusArg[] } }
const CORPUS = (JSON.parse(fs.readFileSync(path.join(root, 'server/test/fixtures/overlord-history-requests.json'), 'utf8')) as { cases: CorpusCase[] }).cases;
/** A case's request, its compact args expanded: `$repeat` is one argument, `$list` that many, `$pad` fills to `bytes`. */
function expandCase(c: CorpusCase): { verb: string; target?: Record<string, string>; agents: boolean; args: string[] } {
  const args: string[] = [];
  for (const a of c.request.args) {
    if (typeof a === 'string') args.push(a);
    else if ('$repeat' in a) args.push(a.$repeat.repeat(a.times));
    else if ('$list' in a) for (let i = 1; i <= a.times; i += 1) args.push(`${a.$list}${i}`);
    else args.push('');
  }
  const req = { ...c.request, args };
  const pad = c.request.args.findIndex((a) => typeof a === 'object' && '$pad' in a);
  if (pad >= 0) {
    const fill = (c.request.args[pad] as { $pad: string }).$pad;
    args[pad] = fill.repeat(c.bytes! - Buffer.byteLength(JSON.stringify(req)));
    expect(Buffer.byteLength(JSON.stringify(req)), c.name).toBe(c.bytes);
  }
  return req;
}
/** The argv a case is typed as: the verb, the target's flag, `--agents`, then the arguments. */
const argvOf = (r: ReturnType<typeof expandCase>): string[] => [
  'overlord', 'history', r.verb,
  ...(r.target === undefined ? [] : r.target.kind === 'all' ? ['--all'] : [`--${r.target.kind}`, r.target[r.target.kind]!]),
  ...(r.agents ? ['--agents'] : []), ...r.args,
];

describe('overlord history: one request, two grammars (the shared corpus, ruled R7)', () => {
  const pane = { TMUX_PANE: '%7' };
  const errorOf = (r: Run): string => (JSON.parse(r.stdout) as { error: string }).error;

  it('the row: a POST to the history door, no id, no query key', () => {
    const r = clientRoutes().find((x) => x.key === 'overlord.history')!;
    expect([r.method, r.path, r.needsId, r.query]).toEqual(['POST', '/api/overlord/history', false, []]);
  });

  it("the client's three bounds are shared/overlordHistory.ts's", () => {
    const src = fs.readFileSync(CCRC_API, 'utf8');
    const lit = (k: string): number => Number(new RegExp(`^${k}=(\\d+)`, 'm').exec(src)![1]);
    expect(lit('OVERLORD_HISTORY_REQUEST_MAX_BYTES')).toBe(OVERLORD_HISTORY_REQUEST_MAX_BYTES);
    expect(lit('OVERLORD_HISTORY_ARGS_MAX')).toBe(OVERLORD_HISTORY_ARGS_MAX);
    expect(lit('OVERLORD_HISTORY_ARG_MAX_CHARS')).toBe(OVERLORD_HISTORY_ARG_MAX_CHARS);
  });

  it('the corpus covers every verdict the grammar can type (a corpus of one word would make the rest vacuous)', () => {
    expect(new Set(CORPUS.map((c) => c.verdict))).toEqual(new Set(['ok', 'oversize', 'bad-verb', 'bad-target', 'bad-project', 'bad-session', 'bad-args', 'regex', 'separator']));
  });

  it.each(CORPUS.map((c) => [c.name, c] as const))('%s', async (_n, c) => {
    const req = expandCase(c);
    const read = readOverlordHistoryRequest(req);
    expect(read.ok ? 'ok' : read.refusal, 'the server reader').toBe(c.verdict);
    plantPane('demo-ws', 'uuid-7');
    const r = await run(argvOf(req), undefined, pane);
    // A known difference (`clientVerdict`) pins what the client does today, beside the reader's verdict.
    const client = c.clientVerdict ?? c.verdict;
    if (client === 'ok') {
      expect(r.status, r.stdout + r.stderr).toBe(0);
      expect(seen).toHaveLength(1);
      expect([seen[0]!.method, seen[0]!.url, seen[0]!.auth]).toEqual(['POST', '/api/overlord/history', TOKEN]);
      expect(seen[0]!.body.endsWith(',"byId":"demo-ws","byUuid":"uuid-7"}'), seen[0]!.body.slice(-80)).toBe(true);
      const { byId: _i, byUuid: _u, ...sent } = JSON.parse(seen[0]!.body) as Record<string, unknown>;
      // The request the client sent is the case's, byte for byte, so the server's reader reads what the agent will read.
      expect(JSON.stringify(sent)).toBe(JSON.stringify(req));
      expect(readOverlordHistoryRequest(sent)).toEqual({ ok: true, request: { ...req, target: req.target } });
    } else {
      expect([r.status, errorOf(r)], 'the client').toEqual([2, client]);
      expect(seen).toEqual([]);
    }
  }, 30_000);

  it('a --json is an argument the reader refuses, so it is refused unsent; a pane with no identity sends nothing', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['overlord', 'history', 'search', '--all', '--json', '-'], '{"verb":"search"}', pane);
    expect([r.status, errorOf(r)]).toEqual([2, 'bad-args']);
    // No pane: both pane variables cleared at the call, as the file's other no-pane cases do, so a run inside a fleet pane
    // measures the fixture, not the runner's own terminal (review 3730 F1).
    expect((await run(['overlord', 'history', 'search', '--all', 'x'], undefined, { TMUX_PANE: undefined, TMUX: undefined })).status).not.toBe(0);
    expect(seen).toEqual([]);
  });

  // Review 3749 F1, then issue #3607: an argument that is not valid UTF-8 cannot reach the server as typed (jq, which builds the
  // body, changes it to U+FFFD), so it is refused bad-args, unsent. The check asks jq itself whether it would send the argument
  // byte for byte, so the refusal no longer rests on a platform's iconv: the Mac's converted a code point past U+10FFFF and the
  // old five-byte form to UTF-16LE without complaint, and the client sent them there while Linux refused them.
  const NOT_UTF8: [string, string][] = [
    ['a lone FF byte', String.raw`\xff`],
    ['a truncated sequence', String.raw`\xe2\x82`],
    ['an overlong form', String.raw`\xc0\xaf`],
    ['a lone surrogate half', String.raw`\xed\xa0\x80`],
    ['the old five-byte form', String.raw`\xf8\x88\x80\x80\x80`],
    ['the old six-byte form', String.raw`\xfc\x84\x80\x80\x80\x80`],
    ['a code point past U+10FFFF', String.raw`\xf4\x90\x80\x80`],
  ];
  /** Node writes argv as UTF-8, so the raw bytes ride a driver script that passes them to the client, between x and y unless bare. */
  const historyDriver = (bytes: string, bare = false): string => {
    const driver = path.join(home, 'history-non-utf8');
    const arg = bare ? bytes : `x${bytes}y`;
    fs.writeFileSync(driver, `#!/bin/bash\nexec ${JSON.stringify(CCRC_API)} overlord history search --all $'${arg}'\n`, { mode: 0o755 });
    return driver;
  };
  it.each(NOT_UTF8)('%s: refused bad-args here, unsent, on every platform (review 3730 F5, review 3749 F1, issue #3607)', async (_n, bytes) => {
    plantPane('demo-ws', 'uuid-7');
    const r = await runClient(home, [], undefined, pane, historyDriver(bytes));
    expect([r.status, errorOf(r)], r.stdout + r.stderr).toEqual([2, 'bad-args']);
    expect(seen).toEqual([]);
  });

  it.each(NOT_UTF8)('%s: still refused bad-args, unsent, under an iconv that takes every byte, as the Mac\'s took two (issue #3607)', async (_n, bytes) => {
    plantPane('demo-ws', 'uuid-7');
    fs.writeFileSync(path.join(harnessBin(home), 'iconv'), '#!/bin/sh\ncat\n', { mode: 0o755 });
    const r = await runClient(home, [], undefined, pane, historyDriver(bytes));
    expect([r.status, errorOf(r)], r.stdout + r.stderr).toEqual([2, 'bad-args']);
    expect(seen).toEqual([]);
  });

  it.each([['a valid four-byte character (U+1F600)', String.raw`\xf0\x9f\x98\x80`, 'x\u{1F600}y'], ['a typed U+FFFD', String.raw`\xef\xbf\xbd`, 'x\ufffdy']])
  ('%s is sent byte for byte (issue #3607)', async (_n, bytes, sent) => {
    plantPane('demo-ws', 'uuid-7');
    const r = await runClient(home, [], undefined, pane, historyDriver(bytes));
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect((JSON.parse(seen[0]!.body) as { args: string[] }).args).toEqual([sent]);
  });

  // The check reads jq's answer through a command substitution, which strips trailing newlines; the `printf .` after jq, cut
  // off again before the comparison, keeps them, so a valid argument that ends in a newline is not read as changed (review
  // 4299 F1).
  const FINAL_NEWLINE: [string, string, string][] = [
    ['an argument ending in one newline', String.raw`abc\n`, 'abc\n'],
    ['a newline alone', String.raw`\n`, '\n'],
  ];
  it.each(FINAL_NEWLINE)('%s is valid UTF-8 and is sent unchanged, its final newline kept (review 4299 F1)', async (_n, bytes, sent) => {
    plantPane('demo-ws', 'uuid-7');
    const r = await runClient(home, [], undefined, pane, historyDriver(bytes, true));
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect((JSON.parse(seen[0]!.body) as { args: string[] }).args).toEqual([sent]);
  });

  it('jq, which the UTF-8 check relies on, keeps valid UTF-8 byte for byte and changes every form the check refuses (issue #3607)', () => {
    // The check is `jq -jn --arg a "$x" '$a'` compared with "$x". A jq that sent an invalid form unchanged, or changed a valid
    // one, would make the check refuse or pass the wrong arguments: this pins that behaviour of the jq on this host's PATH.
    const script = path.join(home, 'jq-keeps-utf8');
    const forms = [...NOT_UTF8.map(([, b]) => `x${b}y`), String.raw`x\xf0\x9f\x98\x80y`, String.raw`x\xef\xbf\xbdy`, ...FINAL_NEWLINE.map(([, b]) => b)];
    fs.writeFileSync(script, [
      '#!/bin/bash',
      ...forms.map((b) => `a=$'${b}'; s=$(jq -jn --arg a "$a" '$a'; printf .); if [ "\${s%.}" = "$a" ]; then echo same; else echo changed; fi`),
    ].join('\n') + '\n', { mode: 0o755 });
    const version = spawnSync('jq', ['--version'], { encoding: 'utf8' }).stdout.trim();
    const r = spawnSync('bash', [script], { encoding: 'utf8' });
    expect(r.stdout.trim().split('\n'), `${version}: ${r.stderr}`)
      .toEqual([...NOT_UTF8.map(() => 'changed'), 'same', 'same', ...FINAL_NEWLINE.map(() => 'same')]);
  });

  it('a typed byId is a search word, never the identity: the pane\'s pair goes last', async () => {
    plantPane('demo-ws', 'uuid-7');
    const r = await run(['overlord', 'history', 'search', '--all', '--byId', 'lane-b-project-a'], undefined, pane);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(JSON.parse(seen[0]!.body)).toEqual({ verb: 'search', target: { kind: 'all' }, agents: false, args: ['--byId', 'lane-b-project-a'], byId: 'demo-ws', byUuid: 'uuid-7' });
  });

  // A mutant that loosens the bash side must red (R7): the same corpus over a copy of the client with one refusal cut out
  // sends a request the server's reader refuses.
  it.each([
    ['the separator check', /\n\s*elif any\(\$a\[\]; \. == "--"\) then "separator"/, 'a bare separator'],
    ['the --regex check', /\n\s*elif any\(\$a\[\]; \. == "--regex" or startswith\("--regex="\)\) then "regex"/, '--regex as an argument'],
    ['the byte bound', /if \(\$req \| tojson \| utf8bytelength\) > \$maxBytes then "oversize"\n\s*elif/, 'a request one byte past its bound'],
  ])('CONTROL: a client without %s disagrees with the reader on its case', async (_n, cut, name) => {
    const src = fs.readFileSync(CCRC_API, 'utf8');
    expect(cut.test(src), String(cut)).toBe(true);
    const mutant = path.join(home, 'ccrc-api-mutant');
    fs.writeFileSync(mutant, src.replace(cut, name === 'a request one byte past its bound' ? 'if false then "oversize"\n      elif' : ''), { mode: 0o755 });
    const c = CORPUS.find((x) => x.name === name)!;
    plantPane('demo-ws', 'uuid-7');
    const r = await runClient(home, argvOf(expandCase(c)), undefined, pane, mutant);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
  });
});
