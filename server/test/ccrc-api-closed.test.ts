// The guards that make `ccrc-api`'s closed table a mechanism rather than a
// docstring. Everything here is a standing property of the tree, not a property
// of one change: each one is something that would be true today and quietly
// false in a month, and each is the kind of thing whose loss is invisible until
// a session on a locked-down repo cannot talk to the server at all.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CCRC_API, harnessBin } from './ccdWsHelpers.js';
import { clientRoutes } from './ccrcApiTable.js';
import { runClient, writeClientHome, type Run } from './ccrcApiClient.js';
import { mkTmp } from './tmpHelpers.js';
import { FLOW_OUTCOME_SRC, registrationsIn } from './routeRegistrations.js';
import { waveLifecycleText } from './waveLifecycle.js';

const root = path.join(import.meta.dirname, '..', '..');
const corpusFiles = (): string[] => {
  const out: string[] = [];
  // `ccd/linear-skill` (#1444, spec 2026-10-31 §11): its worked examples are executable, so each must map to a row.
  for (const dir of ['ccd/coordinator-skill', 'ccd/worker-skill', 'ccd/reviewer-skill', 'ccd/history-skill', 'ccd/linear-skill', 'ccd/overlord-skill']) {
    const walk = (d: string): void => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.md')) out.push(p);
      }
    };
    walk(path.join(root, dir));
  }
  return out.sort();
};

const client = (): string => fs.readFileSync(CCRC_API, 'utf8');

const routeKeys = (): Set<string> => new Set(clientRoutes().map((r) => r.key));

// D-8076 (spec 2026-11-04 §10): the operator's act and decline of an end-request item are absent from the client, like the
// abandon door: a session asks with `end-request` and has no verb that ends a run or keeps one.
describe("the operator's act and decline are not in ccrc-api's table", () => {
  it('no client row reaches /api/items/:id/act or /decline, and the client text never spells them', () => {
    const paths = clientRoutes().map((r) => r.path);
    for (const door of ['/api/items/:id/act', '/api/items/:id/decline']) {
      expect(paths, `${door} is a row of the client: a session could end a run`).not.toContain(door);
    }
    // The coordinator's own decline of a request it owns (Overlord W2, `/api/requests/{id}/decline`) is another door: it ends no
    // run and keeps none, so its one row is taken out, by its whole path, before the text is read.
    const text = fs.readFileSync(CCRC_API, 'utf8').replaceAll('/api/requests/{id}/decline', '');
    // `(?![\w-])`, not `\b`: `/api/sessions/{id}/act-key` (the door process's claim, Overlord W1 door process A1) is another
    // word, and `\b` ends a word at its hyphen.
    expect(text).not.toMatch(/\/act(?![\w-])|\/decline(?![\w-])/);
  });
});

// D-8166 (test box connect spec §2.1, C14; plan TC12): the test box card's two routes are the console's alone. They put and pin
// credentials on the fleet host, so a session on the fleet gets no verb that reaches them.
describe("the test box connect routes are console-only: not in ccrc-api's table", () => {
  it('no client row reaches /api/testbox/admin, and the client text never spells it', () => {
    const paths = clientRoutes().map((r) => r.path);
    for (const door of ['/api/testbox/admin', '/api/testbox/admin/:sub']) {
      expect(paths, `${door} is a row of the client: a session could connect a test box`).not.toContain(door);
    }
    expect(paths.filter((p) => p.startsWith('/api/testbox/admin')), 'a client row reaches the test box admin routes').toEqual([]);
    expect(fs.readFileSync(CCRC_API, 'utf8')).not.toMatch(/\/api\/testbox\/admin/);
  });
});

/** The client with its comments stripped. The negative flag scans below MUST
 *  read this and not the raw file: `ccrc-api`'s own header names every flag it
 *  deliberately does not have ("no `--url`, no `--host`, no `--path`, no
 *  `--raw`"), so a scan over the whole text fails on the sentence promising the
 *  property it is checking. Measured while writing this file (D-741). */
const clientCode = (): string => client().split('\n')
  .filter((l) => !/^\s*#/.test(l))
  .join('\n');

/** Every executable Markdown block: backtick/tilde fences plus runs of
 *  four-space-indented code. The corpora deliberately use both forms. */
function executableBlocks(md: string): string[] {
  const out: string[] = [];
  const lines = md.split('\n');
  let fence: '`' | '~' | null = null;
  let buf: string[] = [];

  const flush = (): void => {
    if (buf.some((line) => line.trim() !== '')) out.push(buf.join('\n'));
    buf = [];
  };

  for (const line of lines) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== null) {
      if (marker?.[0] === fence) {
        flush();
        fence = null;
      } else {
        buf.push(line);
      }
      continue;
    }
    if (marker) {
      flush();
      fence = marker[0] as '`' | '~';
      continue;
    }
    if (/^(?: {4}|\t)/.test(line)) {
      buf.push(line.replace(/^(?: {4}|\t)/, ''));
      continue;
    }
    if (buf.length > 0 && line.trim() === '') {
      buf.push('');
      continue;
    }
    flush();
  }
  flush();
  return out;
}

describe('the corpora no longer invoke curl', () => {
  it('no fenced block in either corpus runs curl', () => {
    // The test that would have caught the original defect class. A repo may
    // deny `Bash(curl:*)`, and one did on 2026-08-26 — the worker on that
    // programme could not read its mail at all, while the coordinator kept
    // going only because `resp=$(curl …)` slips past that matcher.
    //
    // DEVIATION from the plan's wording, deliberately: the plan asked for "zero
    // `curl ` occurrences in both corpora", but the same plan's Task 4 requires
    // KEEPING the prose that explains why the client exits 0 on a 4xx — "an
    // invariant that loses its stated reason is how it gets re-broken" — and
    // that prose necessarily says the word. So the guard is about INVOCATIONS,
    // which is what the deny rule is about too. Prose may discuss curl; no
    // block a reader would run may call it. (D-739.)
    for (const f of corpusFiles()) {
      const bad = executableBlocks(fs.readFileSync(f, 'utf8'))
        .filter((b) => /(^|[|;&(`$]\s*)curl\s/m.test(b));
      expect(bad, `${path.relative(root, f)} still runs curl in a code block`).toEqual([]);
    }
  });

  it('the corpora that call the API name the client', () => {
    const callers = corpusFiles().filter((f) => /```[\s\S]*?\$\("?\$?API/.test(fs.readFileSync(f, 'utf8')));
    expect(callers.length, 'no corpus file calls the client — the rewrite went missing').toBeGreaterThan(0);
  });

  it('every executable corpus client command maps to the closed route table', () => {
    const declared = routeKeys();
    const invoked = new Set<string>();
    // D-2727: harvest on the BINARY NAME, not on the two spellings that already
    // comply. The old alternation recognised only `$API`/`"$API"` and the fully
    // quoted `"$HOME/.local/bin/ccrc-api"`, so a bare on-PATH `ccrc-api <group>
    // <verb>` — the spelling the corpora themselves use elsewhere — entered no
    // census at all: an undeclared verb written that way stayed green. A census
    // assembled only from compliant forms cannot see its own next violation.
    const command = /(?:"?(?:\$HOME\/\.local\/bin\/)?ccrc-api"?|"?\$API"?)\s+([a-z][a-z0-9-]*)(?:\s+([a-z][a-z0-9-]*))?/g;
    for (const file of corpusFiles()) {
      for (const block of executableBlocks(fs.readFileSync(file, 'utf8'))) {
        for (const match of block.matchAll(command)) {
          if (match[1] === 'whoami') continue;
          expect(match[2], `${path.relative(root, file)} has an incomplete client command`)
            .toBeDefined();
          invoked.add(`${match[1]}.${match[2]}`);
        }
      }
    }
    expect(invoked.size, 'the executable corpus no longer calls a routed operation')
      .toBeGreaterThan(0);
    expect([...invoked].sort()).toEqual([
      'asks.answer',
      'asks.list',
      'asks.release',
      'claims.release',
      'claims.take',
      'items.withdraw',
      'landing.entries',
      'landing.order',
      'landing.show',
      'leases.retain',
      'ledger.allocate',
      'linear.comment',
      'linear.create',
      'linear.issue',
      'linear.labels',
      'linear.link',
      'linear.search',
      'linear.statuses',
      'linear.update',
      'linking.show',
      'linking.suggest',
      'mail.inbox',
      'mail.send',
      'peers.list',
      'plan.close',
      'plan.epic-drop',
      'plan.map-propose',
      'plan.met',
      'plan.phase-ref',
      'plan.put',
      'plan.show',
      'plan.take',
      'plan.ticket-add',
      'plan.ticket-done',
      'plan.ticket-move',
      'plan.triage',
      'programme.remaining',
      'runs.end-request',
      'runs.list',
      'runs.open',
      'runs.route',
      'runs.signals',
    ]);
    expect([...invoked].filter((key) => !declared.has(key)),
      'an executable corpus command has no ccrc-api route row').toEqual([]);
  });

  it('W5-R16: the delegated-worktrees reference calls `ccrc-api leases retain`, and the table has that row', () => {
    const file = path.join(root, 'ccd/coordinator-skill/references/delegated-worktrees.md');
    expect(fs.existsSync(file), 'the coordinator reference on delegated worktrees is missing').toBe(true);
    const text = fs.readFileSync(file, 'utf8');
    const calls = executableBlocks(text).flatMap((b) => [...b.matchAll(/ccrc-api\s+leases\s+retain\b/g)]);
    expect(calls.length, 'the reference has no executable `ccrc-api leases retain` call').toBeGreaterThan(0);
    expect(routeKeys().has('leases.retain'), 'no [leases.retain] row').toBe(true);
  });

  it('the wave-boundary reference teaches `ccrc-api programme remaining` with an example that is a call of the row (Overlord W2)', () => {
    const file = path.join(root, 'ccd/coordinator-skill/references/wave-lifecycle-5-boundary.md');
    const blocks = executableBlocks(fs.readFileSync(file, 'utf8')).filter((b) => /"\$API"\s+programme\s+remaining\b/.test(b));
    expect(blocks, 'the boundary reference has no executable `programme remaining` call').toHaveLength(1);
    expect(routeKeys().has('programme.remaining'), 'no [programme.remaining] row').toBe(true);
    const m = /"\$API" programme remaining (\S+) --json - <<'JSON'\n([\s\S]*?)\nJSON/.exec(blocks[0]!);
    expect(m, 'the example is not a `--json -` heredoc call').not.toBeNull();
    const body = JSON.parse(m![2]!) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['hi', 'lo', 'reason', 'runId']);
    expect(body).not.toHaveProperty('byId');
  });

  it('the outcome command taught by the coordinator reference reaches the registered Flows route', () => {
    const reference = fs.readFileSync(path.join(root, 'ccd/coordinator-skill/references/api.md'), 'utf8');
    expect(reference).toContain('`ccrc-api programme outcome <slug> --json -`');
    // Flows wave 4a: an attested gate's outcome rides the same row with its evidence; the client forwards the body whole.
    expect(reference).toContain('`"evidence":"<what you checked and what it showed>"`');
    const row = clientRoutes().find(({ key }) => key === 'programme.outcome');
    expect(row, 'no [programme.outcome] row').toBeDefined();
    const route = `${row!.method} ${row!.path.replace('{id}', ':slug')}`;
    expect(registrationsIn(FLOW_OUTCOME_SRC).map(({ key }) => key)).toEqual([route]);
  });

  it('executes ask examples with no valid default and exact expanded calls', () => {
    // The lifecycle is one file or one per step: `waveLifecycleText` reads either.
    const lifecycle = waveLifecycleText();
    const askBlocks = executableBlocks(lifecycle)
      .filter((block) => /"\$API"\s+asks\s+(?:answer|release)\b/.test(block));
    expect(askBlocks, 'the lifecycle must carry answer and release examples').toHaveLength(2);

    for (const block of askBlocks) {
      const operation = /"\$API"\s+asks\s+(answer|release)\b/.exec(block)?.[1];
      expect(operation).toBeDefined();
      expect(block, `${operation}: a copied example must not default to a valid ask id`)
        .not.toMatch(/(?:^|\n)\s*ask_id=\d+/);
      expect(block, `${operation}: the ask id must fail closed before client invocation`)
        .toContain(': "${ask_id:?set ask_id to the held ask row positive decimal id}"');
      expect(block, `${operation}: the client receives one quoted ask id`)
        .toMatch(/asks\s+(?:answer|release)\s+"\$ask_id"\s+--json/);

      const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ccrc-ask-example-${operation}-`));
      const calls = path.join(dir, 'calls');
      const client = path.join(dir, 'client');
      fs.writeFileSync(client,
        '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$CALLS"\ncat >> "$CALLS"\n', { mode: 0o755 });
      try {
        const baseEnv = { ...process.env, API: client, id: 'parent-id', uuid: 'parent-uuid', CALLS: calls };
        const missing = spawnSync('bash', ['-c', block], { env: baseEnv, encoding: 'utf8' });
        expect(missing.status, `${operation}: an absent ask_id must stop the example`).not.toBe(0);
        expect(fs.existsSync(calls), `${operation}: the client ran before ask_id was supplied`).toBe(false);

        const supplied = spawnSync('bash', ['-c', block], {
          env: { ...baseEnv, ask_id: '37' }, encoding: 'utf8',
        });
        expect(supplied.status, `${operation}: supplied example stderr: ${supplied.stderr}`).toBe(0);
        // The ask list (overlord wave 320): a release names its class. The example's `O<n>` is a placeholder the server
        // refuses `bad-class`, so a release copied without its class leaves the ask held.
        const expected = operation === 'answer'
          ? 'asks answer 37 --json -\n{"fromId":"parent-id","fromUuid":"parent-uuid","optionIndexes":[0]}\n'
          : 'asks release 37 --json -\n{"fromId":"parent-id","fromUuid":"parent-uuid","class":"O<n>"}\n';
        expect(fs.readFileSync(calls, 'utf8')).toBe(expected);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});

describe('the client stays closed', () => {
  it('takes no URL, host, path or raw argument', () => {
    // Any one of these would make it curl with a different name, and would
    // retroactively make every install of it an evasion rather than a client.
    for (const flag of ['--url', '--host', '--path', '--raw', '--endpoint', '--base']) {
      expect(clientCode(), `ccrc-api grew a ${flag} argument`)
        .not.toMatch(new RegExp(`['"\`\\s]\\${flag}\\b`));
    }
  });

  it('has exactly ONE identity flag, and it declares rather than forges', () => {
    // Identity here is attribution, not authentication — one UNIX user, no
    // caller auth. `--by` exists because CONTRIBUTING.md:66-70 sends outside
    // contributors to this allocator and auth/gate.ts:256-259 keeps that route
    // EXEMPT so the door stays open: it is a DECLARATION by a caller with no
    // pane, refused on every other row, while a session in a pane is filled from
    // its pane. These spellings would be something else — a way to answer AS
    // another session on a route that checks attribution.
    for (const flag of ['--as', '--from-id', '--from-uuid', '--impersonate',
                        '--as-session', '--identity', '--who']) {
      expect(clientCode(), `ccrc-api grew a ${flag} argument`)
        .not.toMatch(new RegExp(`['"\`\\s]\\${flag}\\b`));
    }
    // DERIVED from the client's own case labels, not a hand-kept list: a second
    // identity-bearing flag reds here the day it lands. (`--*)` is not matched —
    // `*` is outside the class.)
    const cases = [...clientCode().matchAll(/^\s*(--[a-z-]+)\)/gm)].map((m) => m[1]!);
    // `--session` (delegation broker wave 3, Task 15) is the third label and is NOT a second identity-bearing flag: it belongs to
    // `parse_intent`, the focused grammar of `coordinators intent`, where it is an ASSERTION that must equal the pane-derived id
    // (the next test holds that), the shape `asks list --parent` already has. `--key` (Overlord wave 164) carries no identity
    // either: it is `mail send`'s idempotency key, refused on every other row, and `ccrc-api-mail-key.test.ts` holds it.
    // `--hook` (collaboration section 3, Task 7) carries no identity either: it is `work-state show`'s bare flag, `form=hook`,
    // refused on every other row, and `ccrc-api-work-state.test.ts` holds it.
    expect(cases.sort()).toEqual(['--by', '--hook', '--json', '--key', '--session']);
  });

  it('`coordinators intent` takes its identity from the pane: --session is compared with it and never builds anything (Task 15)', () => {
    // The whole focused grammar is one function, read here as TEXT so a mutation that lets the flag SELECT the session reds by its line.
    const code = clientCode();
    const start = code.indexOf('parse_intent() {');
    expect(start, 'the focused intent grammar is gone').toBeGreaterThan(-1);
    const fn = code.slice(start, code.indexOf('\n}', start));
    // ONE flag, and it is the only case label in the function.
    expect([...fn.matchAll(/^\s*(--[a-z-]+)\)/gm)].map((m) => m[1])).toEqual(['--session']);
    // The identity is derived BEFORE the comparison, and the comparison refuses.
    const derive = fn.indexOf('derive_identity');
    const compare = fn.indexOf('[[ "$session" == "$DERIVED_ID" ]]');
    expect(derive, 'parse_intent no longer derives the pane identity').toBeGreaterThan(-1);
    expect(compare, 'parse_intent no longer compares --session with the derived id').toBeGreaterThan(derive);
    expect(fn.slice(compare, compare + 160)).toContain("refuse 'session-mismatch'");
    // The id and the body come from the derived pair; the flag's value is read into `session` and reaches nothing else.
    const body = /^\s*INTENT_BODY=(.*)$/m.exec(fn)?.[1] ?? '';
    expect(body).toContain('$DERIVED_ID');
    expect(body).toContain('$DERIVED_UUID');
    expect(body, 'the body is built from the --session value').not.toContain('$session');
    expect(/^\s*INTENT_ID="\$DERIVED_ID"$/m.test(fn), 'the path id is not the derived id').toBe(true);
    expect([...fn.matchAll(/\$\{?session\b/g)].length, '--session is used for something besides the one comparison').toBe(1);
    // And the generic parser is told nothing: it runs on an emptied argument list for this row.
    expect(code).toMatch(/if \[\[ "\$key" == 'coordinators\.intent' \]\]; then\n\s+parse_intent "\$@"\n[^\n]*\n\s+set --\n/);
  });

  it('never hands the token to anything that prints', () => {
    // Not a style rule: the token is one shared box secret, and a session's
    // scrollback is captured, mailed and rendered in a PWA.
    //
    // The variable names are DERIVED from the client, not guessed. The first
    // version of this guard looked for `$token`/`$TOKEN` and was inert:
    // `read_token`'s local is `$t`, so planting `echo "token=$t"` in the client
    // left this green. Measured (D-740). Anything the client assigns from the token
    // file, or passes as the header, counts — and `read_token`'s own `printf`
    // is the one allowed printer, because returning the value IS how a bash
    // function returns.
    const src = client();
    const names = new Set(['t', 'token', 'TOKEN']);
    for (const m of src.matchAll(/^\s*(?:local\s+)?([A-Za-z_][A-Za-z0-9_]*)=\$\((?:cat|grep)[^)]*TOKEN_FILE/gm)) {
      names.add(m[1]!);
    }
    const inReadToken = (i: number): boolean => {
      const fn = src.indexOf('read_token() {');
      const end = src.indexOf('\n}', fn);
      return fn > -1 && i > fn && i < end;
    };
    const offenders: string[] = [];
    let at = 0;
    for (const line of src.split('\n')) {
      const start = at; at += line.length + 1;
      const l = line.trim();
      if (l.startsWith('#')) continue;
      if (!/^(echo|printf|logger|>&2)\b/.test(l)) continue;
      if (![...names].some((n) => new RegExp(`\\$\\{?${n}\\b`).test(l))) continue;
      if (inReadToken(start)) continue;   // the function's own return value
      offenders.push(l);
    }
    expect(offenders).toEqual([]);
  });

  it('hands the token to curl on stdin, as one `-K -` config line, and on no argv (R16)', () => {
    // A `-H` value is readable in every process listing on the box for the
    // life of the call. The behaviour is pinned in ccrc-api.test.ts (a curl
    // that records its argv and stdin); this pins the one sink in the source,
    // so a second header site, or the old `-H "x-ccrc-mail-token: $TOKEN"`,
    // reds here by its line.
    const code = clientCode();
    const mentions = code.split('\n').filter((l) => /x-ccrc-mail-token/i.test(l)).map((l) => l.trim());
    // Since the door process (Overlord W1 door process A1, ruled F1) the header is the config's first line and a body its
    // `data-raw` line after it, both on curl's stdin; `--data-binary` is on no argv.
    expect(mentions).toEqual([`cfg=$(printf 'header = "x-ccrc-mail-token: %s"' "$TOKEN")`]);
    expect(code).toContain(`\n  code=$(printf '%s\\n' "$cfg" | curl "\${args[@]}" "$url" 2>/dev/null)\n`);
    expect(code).toContain(`cfg+=$'\\n'"data-raw = \\"$esc\\""`);
    expect(code).not.toMatch(/--data-binary "\$body"/);
    expect(code).toMatch(/^\s*local -a args=\(-sS -K - /m);
  });

  it('validates every caller-supplied fragment before it can reach a URL', () => {
    // The id and the query value are the ONLY caller-supplied text that ever
    // lands in a path or a query string, so they are the only places a path
    // could be smuggled in. Both are checked against one pattern, and the
    // pattern admits no dot — so `..` cannot survive it.
    const src = clientCode();
    expect(src).toMatch(/SAFE_RE='\^\[A-Za-z0-9_-\]\+\$'/);
    expect((src.match(/=~ \$SAFE_RE/g) ?? []).length,
      'both the id and the query value must be checked').toBeGreaterThanOrEqual(3);
  });

  it('fills a body on exactly two rows and splices the family\'s kind on the four claimant rows, and the census of rows is unchanged (D-5298, D-7322)', () => {
    // A body fill is one of the two ways this client writes words its caller did not.
    // `ledger.allocate` fills `byId`; `runs.open` fills `claimedByUuid`, the
    // claimant's own `.uuid` (coordinator-first routing, plan Task 11a). A third
    // row, or `runs.open`'s fill moved onto a row that sets no claimant, is a
    // decision this census makes someone take on purpose. Neither fill is a new
    // row, a new route or a passthrough. The other way is `coordinators.intent`
    // (delegation broker wave 3, Task 15), whose body `parse_intent` builds whole
    // from the pane's identity: it fills nothing, so the scan below does not see
    // it, and its row took the table from twenty-four to twenty-five on the merge.
    // The three approvals rows (coordinator-first routing, plan Task 14) took it to
    // twenty-eight; they fill nothing either: the hook builds its request body whole.
    // The claimant's three (plan Task 16) took it to thirty-one: `rule` and `release` carry the caller's own body,
    // and `show` derives its query from the pane as `asks list` does — a query, not a body fill.
    // The test box's two (test box plan TB9, D-7411) took it to thirty-three; neither takes a body or fills one.
    // The landing line's read (landing order wave 5e, D-7625) took it to thirty-four; it takes no body and fills none.
    // The twelve Linear rows (D-7669, #1444) took it to forty-six; they fill no body: their identity rides the query
    // (the describe at the end of this file).
    // The programme ledgers' nine (plan PL3) took it to fifty-five; each takes the caller's own body, and none fills one.
    // The landing line's two attributed writes (landing order wave 5f: `landing.entries`, `landing.order`) took it to fifty-seven;
    // each takes the caller's own body, `byId` and `byUuid` included, and fills none, so the two fills below stay two.
    // `leases.retain` (delegation broker wave 5, PR8) took it to fifty-eight; it takes the caller's own body and fills none.
    // `runs.review-rounds` (the coordinator's review-cap extension, D-8125) took it to fifty-nine; it takes the caller's own body and fills none.
    // `linear.link` (D-8141) took it to sixty; it takes the caller's own body and fills none.
    // `runs.end-request` (D-8076) took it to sixty-one; it takes the caller's own body, `byId` and `byUuid` included, and fills none.
    // `linking.show` (D-8147) took it to sixty-two.
    // `goals.show` (autonomy-default wave A2, D-8126) took it to sixty-three; a GET by id, it fills nothing.
    // The seven `plan` rows (D-8181) took it to seventy; each takes the caller's own body and fills none (the identity rides the query).
    // The third fill is the question door family's `kind` (K5 Q3j): on the four claimant rows only, the client splices a
    // `kind` read from the row's family template, never from the caller, so it is counted by its own scan below rather
    // than by the two keyed fills' spelling. Since Q3l (D-7324) the template is the row's path and is always sent, so
    // the scan reads the `$claimant` test Q3l writes (named exception).
    const code = clientCode();
    const filled = [...code.matchAll(/^\s*if \[\[ "\$key" == '([a-z.-]+)' && -n "\$body" \]\]; then$/gm)]
      .map((m) => m[1]!).sort();
    expect(filled).toEqual(['ledger.allocate', 'runs.open']);
    // `calls.record` (autonomy-default wave A3, D-8126) took it to sixty-four; it is the one body fill that REFUSES a caller's byId
    // and byUuid, so it is counted by its own scan (`calls.record` below), not by the keyed fills' spelling.
    // `mail.inbox` (D-6780) took it to sixty-five; its read takes no body, and the ack body it synthesizes is pinned below.
    // The seven `plan` rows (D-8181) took it to seventy-two; `sessions.start` (Overlord W1a, the start report, no body fill) to seventy-three.
    // `sessions.card` (Overlord W1a, the card piece, no body fill) took it to seventy-four, and the note door's four (the notes
    // piece) to seventy-eight: the three POSTs take the `calls.record` fill's rule, pinned below. The three `timer` rows (the
    // timers piece) took it to eighty-one: `parse_timer` builds each body whole from the pane's pair, no splice and no fill.
    // The probe door's two (Overlord, the probes piece: `sessions.probe`, a read, and `probe.answer`, which takes the note door's
    // rule) to eighty-three. The loads door's `sessions.loads` (Overlord W1 sandbox, Task 4; a POST of the hook's spooled body,
    // no splice and no fill) to eighty-four. `programme.remaining` (Overlord W2 remaining work A, which takes the probe answer's
    // rule: refuse a body naming either key, then append the pane's pair LAST, review 2265 F9) to eighty-five. `plan.phase-ref` (programme work map WM0) to eighty-six; it takes the caller's
    // own body and fills none (the identity rides the query, as for the other `plan` rows).
    // `plan.take` and `plan.triage` (D-8183; the caller's own body, the identity in the query, no fill) to eighty-eight. `quiz.record` (Overlord W1a quiz record:
    // the operator's `ccrc quiz-record` posts its body through it, no splice and no fill; coordinator ruling, slug
    // quiz-record-posts-through-the-client) to eighty-nine.
    // `sessions.act-key` (Overlord W1 door process A1; the door process's own body, carrying the nonce, no splice and no fill)
    // to ninety. `plan.ticket-done` (programme work map WM1) to ninety-one, the way `plan.phase-ref` does it. `sessions.report`
    // (Overlord W1 door process B1; the hook's own report body, no splice and no fill) to ninety-two.
    // `plan.map-propose` (the per-team migration, D-8186; the caller's own body, the identity in the query, no fill) to ninety-three.
    // `linking.suggest` (D-8808) to ninety-four: it takes the `calls.record` fill's rule, pinned below. `linking.confirm` (D-8809)
    // to ninety-five: the suggestion row's fill, on one condition with it. `quiz.confirm`, `quiz.live` and `quiz.status` (run 3212, the
    // unattended quiz: the timer's verb and runner, and the coordinator's own body, no splice and no fill) to ninety-eight.
    // `overlord.inbox`, `overlord.messages` and `overlord.acknowledge` (Overlord W1, the inbox piece: the pane's pair in the
    // query of the two reads, and the acknowledge body built from it alone) to one hundred and one. `overlord.history` (Overlord W1,
    // PR B1: a body built whole by its own grammar, the pane's pair appended last) to one hundred and two. `overlord.sequence`
    // (Overlord W1, sequence C: the pane's pair in the query after the cursor's keys, no body) to one hundred and three.
    // `overlord.board` (Overlord W1, PR B2: no keys, the pane's pair in the query, no body) to one hundred and four.
    // `testbox.frames` (Desktop polish wave 187: a read with two query values held to their own grammars, no body, no splice,
    // no fill) to one hundred and five. `request.ack`, `request.decline`, `request.blocked` and `request.failed` (Overlord W2, the
    // coordinator's request doors: the `calls.record` fill's rule, the pane's pair appended last) to one hundred and nine.
    // `acts.list` (Overlord W2 act reads A: the act read, the slug in the query, no body, no splice, no fill) to one hundred
    // and ten.
    // `programme.outcome` (Flows wave 3b, shadow only) to one hundred and eleven. `comments.list`, `comments.read` and
    // `comments.answer` (section comments SC3: the list's pair in the query, the read's body built over `{}` and the answer's
    // the `calls.record` rule, each pair appended last) to one hundred and fourteen. `kit.route` (Kit W3 PR B: the hand run's kit
    // read, two query keys, no body, no splice, no fill) to one hundred and fifteen. `gateway.tools` and `gateway.call` (Kit W4,
    // Task 11: `parse_gateway` builds each body whole with jq from the launch, no splice and no fill) to one hundred and seventeen.
    // The reader doors (Overlord W2r PR 1, C94) to one hundred and twenty-two: `overlord.docs` takes the call record's rule (a
    // body naming either key refused, the pane's pair appended last), and `overlord.item`, `overlord.story`, `overlord.landing`
    // and `overlord.feed` the board's (the pane's pair in the query after any declared key, no body). The name pool's two
    // (delegated rulings PR 13) to one hundred and twenty-four: `overlord.name-pool-read` takes the inbox reads' rule (the pane's
    // pair in the query, no body) and `overlord.name-pool` the documents read's (a body naming either key refused, the pane's pair
    // appended last).
    // The work state's two (collaboration section 3, Task 7) to one hundred and twenty-six: `work-state.set` takes the note
    // door's rule (a body naming either key refused, the pane's pair appended last) and `work-state.show` the pair in its query.
    // The one attached-issues capture's row (linear-hierarchy wave 8) to one hundred and twenty-seven: `linking.capture` takes the
    // linking doors' rule (a body naming either key refused, the pane's pair appended last).
    expect(routeKeys().size).toBe(127);
    // The call record's fill is the one that REFUSES a caller's identity (D-8126): it tests the stripped copy for both keys and
    // refuses, then derives the pair from the pane and appends it LAST, byId then byUuid (review 2039 F7, review 3245 A2). Each
    // slice below ends at its own block's closing `fi`, so a later block's splice (`runs.review-rounds`) cannot satisfy it
    // (review 3266 F1).
    const blockOf = (head: string): string => {
      const at = code.indexOf(head);
      return at < 0 ? '' : code.slice(at, code.indexOf('\n  fi\n', at));
    };
    const pairLast = (fill: string): void => {
      expect(fill).toMatch(/\*'"byId":'\*\|\*'"byUuid":'\*\)\s+refuse 'bad-body'/);
      expect(fill).not.toMatch(/splice_body_field/);
      expect(fill).toMatch(/append_body_field 'byId' "\$DERIVED_ID"/);
      expect(fill.indexOf("append_body_field 'byId'")).toBeLessThan(fill.indexOf("append_body_field 'byUuid' \"$DERIVED_UUID\""));
    };
    expect(code.match(/if \[\[ "\$key" == 'calls\.record' \]\]; then/g) ?? []).toHaveLength(1);
    pairLast(blockOf("if [[ \"$key\" == 'calls.record' ]]; then"));
    // The note door's fill (Overlord W1a, the notes piece) is the call record's rule on its three POST rows: it refuses a body
    // naming either key, then appends the pane's pair last; `note list` fills the query.
    expect(code.match(/if \[\[ "\$key" == 'note\.add' \|\| "\$key" == 'note\.close' \|\| "\$key" == 'note\.handover' \]\]; then/g) ?? []).toHaveLength(1);
    pairLast(blockOf("if [[ \"$key\" == 'note.add' || \"$key\" == 'note.close' || \"$key\" == 'note.handover' ]]; then"));
    // The probe answer's fill is the note door's rule on one row: refuse a body naming either key, then append the pane's pair.
    expect(code.match(/if \[\[ "\$key" == 'probe\.answer' \]\]; then\n    \[\[ -n/g) ?? []).toHaveLength(1);
    pairLast(blockOf("if [[ \"$key\" == 'probe.answer' ]]; then\n    [[ -n"));
    // THE APPEND-LAST FILLS, derived from the client's own blocks: every `if [[ "$key" == …` block that fills the pane's pair
    // with `append_body_field` (the pair LAST, so a parser keeping the later of two keys keeps the pane's, review 2039 F7), and
    // no such block that splices it. The goals writes (review 2240 F1) and the remaining-work door (Overlord W2, review 2265 F9)
    // joined the note and probe rows; the call record and the linking suggest and confirm doors joined them (review 3245 A2).
    // The Overlord's `acknowledge` (the inbox piece) joined them: it refuses any body and builds one from the pane's pair alone.
    const blocks = [...code.matchAll(/^  if \[\[ ("\$key" == '[a-z.-]+'(?: \|\| "\$key" == '[a-z.-]+')*) \]\]; then\n([\s\S]*?)^  fi$/gm)];
    const keysOf = (head: string): string[] => [...head.matchAll(/'([a-z.-]+)'/g)].map((m) => m[1]!);
    const appendLast = blocks.filter((b) => /append_body_field 'byId'/.test(b[2]!)).flatMap((b) => keysOf(b[1]!)).sort();
    // The coordinator's comment doors (section comments SC3) joined them: `comments.answer` takes the call record's rule and
    // `comments.read` the acknowledgement's (no body taken, one built from the pane's pair alone).
    // The Overlord's documents read (the reader doors, C94) joined them with the call record's rule, and the name pool door
    // (delegated rulings PR 13) with the documents read's.
    // The one attached-issues capture's door (linear-hierarchy wave 8) joined the linking doors' block with their rule.
    expect(appendLast).toEqual(['calls.record', 'comments.answer', 'comments.read', 'goals.merged', 'goals.modify', 'goals.pin', 'linking.capture', 'linking.confirm', 'linking.suggest', 'note.add', 'note.close', 'note.handover', 'overlord.acknowledge', 'overlord.docs', 'overlord.name-pool', 'probe.answer', 'programme.outcome', 'programme.remaining', 'work-state.set']);
    const lastFirst = ['programme.outcome', 'programme.remaining', 'calls.record', 'linking.suggest', 'overlord.docs', 'overlord.name-pool'];
    expect(blocks.filter((x) => keysOf(x[1]!).some((k) => lastFirst.includes(k)))).toHaveLength(5);
    for (const b of blocks.filter((x) => keysOf(x[1]!).some((k) => lastFirst.includes(k)))) {
      expect(b[2]).toMatch(/\*'"byId":'\*\|\*'"byUuid":'\*\)\s+refuse 'bad-body'/);
      expect(b[2]).not.toMatch(/splice_body_field/);
      expect(b[2]!.indexOf("append_body_field 'byId'")).toBeLessThan(b[2]!.indexOf("append_body_field 'byUuid'"));
    }
    // The claimant's identity is the PANE's, derived, never a value the caller
    // passes as a flag: the runs.open fill splices `$DERIVED_UUID` and nothing else.
    expect(code).toMatch(/splice_body_field 'claimedByUuid' "\$DERIVED_UUID"/);
    // The family's splice: one guard line, one `kind` splice, its value the variable read from the row template's
    // prefix (`$claimant`), and the rows whose template is the family's are exactly the four claimant rows.
    expect([...code.matchAll(/^\s*if \[\[ -n "\$claimant" \]\] && _api_server_cap "\$want"; then$/gm)], 'the family guard line').toHaveLength(1);
    const kindSplices = [...code.matchAll(/splice_body_field 'kind' "\$([a-z_]+)"/g)].map((m) => m[1]!);
    expect(kindSplices, 'the kind splice').toEqual(['claimant']);
    expect(code, 'the spliced kind is derived from the family template\'s prefix').toMatch(
      /^\s*claimant="\$\{tmpl#\/api\/questions\/\}"\n\s*claimant="\$\{claimant%%-\*\}"$/m);
    expect(clientRoutes().filter((r) => r.path.startsWith('/api/questions/')).map((r) => r.key))
      .toEqual(['asks.answer', 'asks.release', 'approvals.rule', 'approvals.release']);
  });
});

// D-6780 (mail inbox, plan MI-6): the fifth body this client writes is the inbox's ack body, synthesized whole from the
// pane's pair, as `parse_intent`'s is. It reaches the `mail.ack` row's own template, and every request of a run goes
// through the one request function, which never exits, never clears the token and never arms a trap.
describe('the inbox\'s ack body and the one request function (D-6780)', () => {
  const fnBody = (code: string, name: string): string => {
    const start = code.indexOf(`${name}() {`);
    expect(start, `${name} is gone from the client`).toBeGreaterThan(-1);
    return code.slice(start, code.indexOf('\n}', start));
  };

  it('the ack body is the pane-derived pair and nothing else, sent to the mail.ack row\'s template', () => {
    const fn = fnBody(clientCode(), 'inbox_ack');
    const sends = [...fn.matchAll(/send_request POST "([^"]*)" "((?:[^"\\]|\\.)*)"/g)];
    expect(sends.map((m) => [m[1], m[2]])).toEqual([
      ['$SERVER_URL${tmpl/\\{id\\}/$id}', '{\\"fromId\\":\\"$DERIVED_ID\\",\\"fromUuid\\":\\"$DERIVED_UUID\\"}'],
    ]);
    expect(fn).toMatch(/IFS='\|' read -r _ tmpl _ _ <<< "\$\{ROUTES\[mail\.ack\]\}"/);
  });

  it('send_request is the one place curl runs, and it never exits, clears the token or arms a trap', () => {
    const code = clientCode();
    const fn = fnBody(code, 'send_request');
    expect(fn).toContain('| curl "${args[@]}" "$url" 2>/dev/null)');
    expect(fn).not.toMatch(/\bexit\b|\btrap\b|TOKEN=/);
    expect(code.match(/\| curl /g) ?? [], 'a second curl site').toHaveLength(1);
    expect(code.match(/^\s*trap /gm) ?? [], 'a second trap').toHaveLength(1);
  });
});

describe('the client is not on the exec surface', () => {
  it('EXEC_COMMANDS is exactly tmux and ccd, and names no client', () => {
    // `ccrc-api` is a SESSION-side client. The PWA -> server -> agent path has
    // no business reaching it, and the temptation to add it will be real now
    // that the binary exists — the exec whitelist is the one gate between the
    // PWA and a shell on the fleet box, and `gh` is kept off it for exactly
    // this reason.
    //
    // Read as TEXT rather than imported: `EXEC_COMMANDS` lives in
    // `agent/src/whitelist.ts`, a different package with its own tsconfig, and
    // this file belongs to the slice that could add the entry. A textual pin is
    // what the tree's other cross-package guards use.
    const wl = fs.readFileSync(path.join(root, 'agent', 'src', 'whitelist.ts'), 'utf8');
    expect(wl).toContain("export const EXEC_COMMANDS = ['tmux', 'ccd'] as const;");
    const decl = /export const EXEC_COMMANDS = \[([^\]]*)\]/.exec(wl);
    expect(decl, 'EXEC_COMMANDS is no longer a literal array — re-read this guard').not.toBeNull();
    expect(decl![1]).not.toMatch(/ccrc-api/);
  });
});

describe('the Linear rows: identity in the query on every row, the body as the caller gave it (D-7669, #1444)', () => {
  // Spec §14 row 15. The client derives the pane's identity on every `linear.*` row and appends it to the QUERY, after
  // the row's declared keys, GETs and POSTs alike; it never reads or edits a body for identity. The loopback server
  // below stands in for the proxy's closed body validators (spec §5.3): it parses the body as JSON, so it sees keys
  // as JSON defines them, `\u`-escaped ones included, and refuses `byId`, `byUuid` and `workspace` as `bad-field`
  // with the field named. A body the client had spliced would arrive with a key the caller never wrote.
  const BODY_ONLY_REFUSED = ['byId', 'byUuid', 'workspace'];
  const TOKEN = 'y'.repeat(64);
  let home: string;
  let server: Server;
  let seen: { method: string; url: string; body: string }[];

  beforeEach(async () => {
    home = mkTmp('ccrc-api-linear-');
    seen = [];
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        seen.push({ method: req.method ?? '', url: req.url ?? '', body });
        let answer: { code: number; json: unknown } = { code: 200, json: { ok: true } };
        if (body !== '') {
          let parsed: unknown;
          try { parsed = JSON.parse(body); } catch { parsed = undefined; }
          if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
            answer = { code: 400, json: { ok: false, error: 'bad-request', detail: 'body' } };
          } else {
            const named = BODY_ONLY_REFUSED.find((k) => Object.hasOwn(parsed as object, k));
            if (named !== undefined) answer = { code: 400, json: { ok: false, error: 'bad-field', detail: named } };
          }
        }
        res.writeHead(answer.code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(answer.json));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    writeClientHome(home, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, TOKEN);
    // A tmux that answers for the pane, planted first on PATH (`ccrc-api.test.ts#plantPane`'s shape).
    fs.writeFileSync(path.join(harnessBin(home), 'tmux'), "#!/bin/sh\nprintf 'cc-demo-ws\\n'\n", { mode: 0o755 });
    fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    fs.writeFileSync(path.join(home, '.cc-sessions', 'demo-ws.uuid'), 'u-1234\n');
  });

  afterEach(async () => {
    await new Promise<void>((r) => { server.close(() => r()); });
    fs.rmSync(home, { recursive: true, force: true });
  });

  const PANE = { TMUX_PANE: '%7' };
  const ID = 'byId=demo-ws&byUuid=u-1234';
  const run = (args: string[], input?: string, env: Record<string, string | undefined> = PANE): Promise<Run> =>
    runClient(home, args, input, env);
  const envelope = (r: Run): { ok: boolean; error?: string; detail?: string } =>
    JSON.parse(r.stdout) as { ok: boolean; error?: string; detail?: string };

  // [verb args, method, path, the declared query the call sends before the identity pair ('' for none)].
  const CALLS: ReadonlyArray<readonly [string[], string, string, string]> = [
    [['linear', 'workspaces'], 'GET', '/api/linear/proxy/workspaces', ''],
    [['linear', 'teams', '--workspace', 'ws-a'], 'GET', '/api/linear/proxy/teams', 'workspace=ws-a'],
    [['linear', 'issue', 'AAA-12'], 'GET', '/api/linear/proxy/issues/AAA-12', ''],
    [['linear', 'search', '--json', '-'], 'POST', '/api/linear/proxy/search', ''],
    [['linear', 'comments', 'AAA-12', '--limit', '5', '--after', 'Y3Vyc29y'], 'GET', '/api/linear/proxy/issues/AAA-12/comments', 'limit=5&after=Y3Vyc29y'],
    [['linear', 'statuses', '--team', 'AAA', '--workspace', 'ws-a'], 'GET', '/api/linear/proxy/statuses', 'team=AAA&workspace=ws-a'],
    [['linear', 'projects', '--team', 'BBB', '--limit', '10'], 'GET', '/api/linear/proxy/projects', 'team=BBB&limit=10'],
    [['linear', 'labels', '--team', 'AAA'], 'GET', '/api/linear/proxy/labels', 'team=AAA'],
    [['linear', 'users', '--after', 'Y3Vyc29y'], 'GET', '/api/linear/proxy/users', 'after=Y3Vyc29y'],
    [['linear', 'create', '--json', '-'], 'POST', '/api/linear/proxy/issues', ''],
    [['linear', 'update', 'AAA-12', '--json', '-'], 'POST', '/api/linear/proxy/issues/AAA-12', ''],
    [['linear', 'comment', 'AAA-12', '--json', '-'], 'POST', '/api/linear/proxy/issues/AAA-12/comments', ''],
    [['linear', 'link', 'AAA-12', '--json', '-'], 'POST', '/api/linear/proxy/issues/AAA-12/links', ''],
  ];
  const linearRows = (): ReturnType<typeof clientRoutes> => clientRoutes().filter((r) => r.key.startsWith('linear.'));
  const POSTS = CALLS.filter(([, m]) => m === 'POST');

  it('the thirteen Linear rows are exactly the calls below, read through clientRoutes()', () => {
    expect(linearRows().map((r) => r.key).sort()).toEqual(CALLS.map(([a]) => `${a[0]}.${a[1]}`).sort());
    expect(linearRows()).toHaveLength(13);
  });

  it.each(CALLS)('%s sends %s %s with the pane\'s identity last in the query', async (args, method, p, q) => {
    const r = await run(args, args.includes('--json') ? '{"team":"AAA","title":"t"}' : undefined);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.url])).toEqual([[method, `${p}?${q === '' ? '' : `${q}&`}${ID}`]]);
  });

  it.each(POSTS)('%s puts the body on the wire byte for byte, and splices nothing into it', async (args) => {
    const bodies = ['{"team":"AAA","title":"t"}', ' { "body" : "a\\nb" }\n', '{}'];
    for (const b of bodies) await run(args, b);
    // `$(cat)` strips a trailing newline, as every `--json -` row has always sent it; nothing else changes.
    expect(seen.map((s) => s.body)).toEqual(bodies.map((b) => b.replace(/\n+$/, '')));
    expect(seen.every((s) => s.url.endsWith(`?${ID}`))).toBe(true);
  });

  it.each(POSTS)('%s sends a body naming byId as given, the escaped spelling included, and the server refuses it bad-field', async (args) => {
    const bodies = [
      '{"\\u0062yId":"x","team":"AAA","title":"t"}',
      '{"byId":"neighbour","byUuid":"u-other","team":"AAA","title":"t"}',
      '{"workspace":"ws-b","team":"AAA","title":"t"}',
    ];
    const answers: [number, string | undefined, string | undefined][] = [];
    for (const b of bodies) {
      const r = await run(args, b);
      answers.push([r.status, envelope(r).error, envelope(r).detail]);
    }
    expect(seen.map((s) => s.body)).toEqual(bodies);
    expect(seen.every((s) => s.url.endsWith(`?${ID}`)), 'the query carries the pane\'s pair, never the body\'s').toBe(true);
    expect(answers).toEqual([[0, 'bad-field', 'byId'], [0, 'bad-field', 'byId'], [0, 'bad-field', 'workspace']]);
  });

  it('a caller cannot name byId or byUuid on any Linear row: unknown-query, exit 2, nothing sent', async () => {
    for (const [args] of CALLS) {
      for (const k of ['--byId', '--byUuid']) {
        const r = await run([...args, k, 'neighbour'], args.includes('--json') ? '{}' : undefined);
        expect([r.status, envelope(r).error], `${args.join(' ')} ${k}`).toEqual([2, 'unknown-query']);
      }
    }
    expect(seen).toEqual([]);
  });

  it('free text has no query key: every Linear row declares only workspace, team, limit and after', async () => {
    const allowed = new Set(['workspace', 'team', 'limit', 'after']);
    for (const row of linearRows()) {
      expect(row.query.filter((k) => !allowed.has(k)), row.key).toEqual([]);
    }
    for (const k of ['--text', '--title', '--description', '--body', '--q', '--query']) {
      const r = await run(['linear', 'search', k, 'x', '--json', '-'], '{}');
      expect([r.status, envelope(r).error], k).toEqual([2, 'unknown-query']);
    }
    expect(seen).toEqual([]);
  });

  it('workspace is declared on all eleven rows but workspaces, which takes no query key at all', () => {
    for (const row of linearRows()) {
      expect(row.query.includes('workspace'), row.key).toBe(row.key !== 'linear.workspaces');
    }
    expect(linearRows().find((r) => r.key === 'linear.workspaces')?.query).toEqual([]);
  });

  it('linking show sends GET /api/linking with the pane\'s byId and byUuid', async () => {
    const r = await run(['linking', 'show']);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.url, s.body])).toEqual([['GET', `/api/linking?${ID}`, '']]);
  });

  it('linking show takes no id and no query key, and a caller cannot name the identity', async () => {
    expect(clientRoutes().find((r) => r.key === 'linking.show')).toMatchObject({ method: 'GET', path: '/api/linking', query: [] });
    for (const extra of [['AAA-12'], ['--workspace', 'x'], ['--byId', 'neighbour'], ['--byUuid', 'u-other'], ['--project', 'other']]) {
      const r = await run(['linking', 'show', ...extra]);
      expect(r.status, extra.join(' ')).not.toBe(0);
    }
    expect(seen).toEqual([]);
  });

  it('the issue verbs take --workspace and send workspace=x', async () => {
    const f = path.join(home, 'comment.json');
    fs.writeFileSync(f, '{"body":"b"}');
    const calls: string[][] = [
      ['linear', 'issue', 'AAA-12', '--workspace', 'x'],
      ['linear', 'comments', 'AAA-12', '--workspace', 'x'],
      ['linear', 'comment', 'AAA-12', '--workspace', 'x', '--json', f],
    ];
    for (const a of calls) {
      const r = await run(a);
      expect(r.status, r.stdout + r.stderr).toBe(0);
    }
    expect(seen.map((s) => [s.method, s.url, s.body])).toEqual([
      ['GET', `/api/linear/proxy/issues/AAA-12?workspace=x&${ID}`, ''],
      ['GET', `/api/linear/proxy/issues/AAA-12/comments?workspace=x&${ID}`, ''],
      ['POST', `/api/linear/proxy/issues/AAA-12/comments?workspace=x&${ID}`, '{"body":"b"}'],
    ]);
  });

  it('search posts to its own path, never under /issues/', async () => {
    const row = linearRows().find((r) => r.key === 'linear.search');
    expect([row?.method, row?.path, row?.needsId]).toEqual(['POST', '/api/linear/proxy/search', false]);
    await run(['linear', 'search', '--json', '-'], '{"text":"a b"}');
    expect(seen.map((s) => s.url.split('?')[0])).toEqual(['/api/linear/proxy/search']);
    expect(seen[0]!.url).not.toContain('/issues');
  });

  it('a <REF> that fails the identifier grammar is refused locally as bad-ref (D-7685), exit 2, and nothing is sent', async () => {
    const refs = ['AAA12', 'AAA-', 'search', '-12', '1AA-12', 'AAA-1234567890', 'AAA-12-3'];
    for (const verb of ['issue', 'comments', 'update', 'comment']) {
      for (const ref of refs) {
        const r = await run(['linear', verb, ref, ...(verb === 'update' || verb === 'comment' ? ['--json', '-'] : [])], '{}');
        expect([r.status, envelope(r).error], `${verb} ${ref}`).toEqual([2, 'bad-ref']);
      }
    }
    expect(seen).toEqual([]);
    // The grammar's edges that pass: one letter, an underscore, nine digits.
    for (const ref of ['A-1', 'a_B9-123456789']) await run(['linear', 'issue', ref]);
    expect(seen.map((s) => s.url.split('?')[0])).toEqual(['/api/linear/proxy/issues/A-1', '/api/linear/proxy/issues/a_B9-123456789']);
  });

  it('a pane with no identity is refused locally on every Linear row, and nothing is sent', async () => {
    for (const [args] of CALLS) {
      const r = await run(args, args.includes('--json') ? '{}' : undefined, { TMUX_PANE: undefined, TMUX: undefined });
      expect([r.status, envelope(r).error], args.join(' ')).toEqual([2, 'no-pane']);
    }
    fs.rmSync(path.join(home, '.cc-sessions', 'demo-ws.uuid'));
    const r = await run(['linear', 'workspaces']);
    expect([r.status, envelope(r).error]).toEqual([2, 'no-uuid']);
    expect(seen).toEqual([]);
  });

  it('the identity is appended to the query and nowhere else: the Linear block never names the body', () => {
    const code = clientCode();
    const at = code.indexOf('if [[ "$key" == linear.* || "$key" == linking.show ]]; then');
    expect(at, 'the Linear identity block is gone').toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('\n  fi\n', at));
    expect(block).toContain('derive_identity');
    expect(block).toContain('query+="${query:+&}byId=$DERIVED_ID&byUuid=$DERIVED_UUID"');
    expect(block, 'the Linear block reads or edits the body').not.toMatch(/\$\{?body\b|splice_body_field/);
  });
});
