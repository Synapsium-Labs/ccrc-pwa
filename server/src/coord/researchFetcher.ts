// The research fetcher (Overlord spec §3.9 C93; plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md, Task 6): the one
// adapter of `researchPorts.ts#PageFetcher`. Ring L3, context C5 (Coordination). It makes no decision of its own: at every hop
// it asks `researchFetchTarget.ts#fetchHostVerdict` before anything resolves, resolves the name once, asks
// `researchFetchTarget.ts#fetchTargetVerdict` of the URL and every address it got, and only then tells the fetch child
// (`researchFetchChild.ts`, a process of its own) to connect to the address that passed, with the name as its TLS server name and
// `Host`; the child's answer goes through `researchFetchHop.ts#fetchHopVerdict`, which follows a redirect (checked again from
// the top), keeps a page or fails. Built and tested here, composed by PR 5's body fetch door (D-9479).
//
// The facts are read once a fetch (the console's sign-in among them, so a fetch after sign-in went dark refuses), one child link
// is made a fetch, and only once a hop has passed, and the whole fetch, every hop, lookup and read included, is bounded by
// `RESEARCH_BOUNDS.pageReadMs`; the link is handed that deadline, so a child still running at the bound is killed there, and
// the answer is `timeout`. The deadline timer's handle is a local of the one call, so this is a deadline inside an adapter
// call, not a scheduler. It writes no row and no log line.
//
// THE REAL CHILD IS ONE PROCESS A HOP, through the one bounded stdin spawner (`shared/spawn.mjs#boundedStdinSpawn`, the plan's
// own precedent row): the request line on stdin, then EOF, one answer line on stdout, the process group killed at the
// fetch's deadline. The process spawners may only get fewer (`kernel-tail-spawn.test.ts`), so the fetch child adds none.
import { spawn } from 'node:child_process';
import { constants as osConstants } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boundedStdinSpawn } from '../../../shared/spawn.mjs';
import { RESEARCH_BOUNDS, RESEARCH_FETCH_USER_AGENT, type FetchFailReason } from '../../../shared/research.js';
import { fetchHostVerdict, fetchTargetVerdict, type FetchTargetFacts } from './researchFetchTarget.js';
import { fetchHopVerdict, readHopAnswer, type HopAnswer } from './researchFetchHop.js';
import type { NameResolver, PageFetchAnswer, PageFetcher } from './researchPorts.js';
import { FETCH_CHILD_FLAG, type ChildHopRequest } from './researchFetchChild.js';

/** One fetch's child link: one request a hop, one answer back. `hop` never rejects (a child that exits, fails to start or writes
 *  a line it should not answers `child-failed`; one still running at the fetch's deadline is killed and answers `timeout`);
 *  `kill` ends the link, so no later hop starts, and is safe to call twice. */
export interface FetchChildLink {
  hop(req: ChildHopRequest): Promise<HopAnswer>;
  kill(): void;
}

export interface ResearchFetcherDeps {
  /** The facts, read once a fetch. */
  readonly facts: () => Promise<FetchTargetFacts>;
  readonly resolver: NameResolver;
  /** Makes one fetch's child link (`processFetchChild` when composed), handed the fetch's deadline (epoch milliseconds). */
  readonly child: (deadlineAt: number) => FetchChildLink;
  /** The whole fetch's bound; `RESEARCH_BOUNDS.pageReadMs` unless a test names a shorter one. */
  readonly deadlineMs?: number;
}

const failed = (reason: FetchFailReason): PageFetchAnswer => ({ kind: 'failed', reason });

/** The fetcher over its three dependencies (see the header). */
export function researchFetcher(deps: ResearchFetcherDeps): PageFetcher {
  return { fetch: (url) => fetchOnce(url, deps) };
}

async function fetchOnce(raw: string, deps: ResearchFetcherDeps): Promise<PageFetchAnswer> {
  let over = false;
  let child: FetchChildLink | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const boundMs = deps.deadlineMs ?? RESEARCH_BOUNDS.pageReadMs;
  const deadlineAt = Date.now() + boundMs;
  const deadline = new Promise<PageFetchAnswer>((resolve) => {
    timer = setTimeout(() => resolve(failed('timeout')), boundMs);
  });

  const walk = async (): Promise<PageFetchAnswer> => {
    const facts = await deps.facts();
    let url = raw;
    for (let redirects = 0; ; redirects += 1) {
      const host = fetchHostVerdict(url, facts);
      if (host.verdict !== 'ok') return { kind: 'refused', reason: host.reason };
      const addresses = await deps.resolver.lookup(host.host);
      if (over) return failed('timeout');
      if (addresses === 'failed') return failed('resolve-failed');
      const target = fetchTargetVerdict(url, addresses, facts);
      if (target.verdict !== 'ok') return { kind: 'refused', reason: target.reason };
      child ??= deps.child(deadlineAt);
      const answer = await child.hop({
        connect: target.addresses[0]!, servername: target.host, url: target.url, userAgent: RESEARCH_FETCH_USER_AGENT,
        readBytes: RESEARCH_BOUNDS.pageReadBytes, keptBytes: RESEARCH_BOUNDS.pageKeptBytes,
      });
      const step = fetchHopVerdict({ url: target.url, redirects }, answer);
      if (step.step === 'failed') return failed(step.reason);
      if (step.step === 'page') return { kind: 'page', url: target.url, host: target.host, status: step.status, text: step.text, sha256: step.sha256, cut: step.cut };
      url = step.url;
    }
  };

  try {
    // A throw anywhere in the walk (facts unreadable, a child that cannot start) is a fetch that failed, closed: never a page.
    return await Promise.race([walk().catch(() => failed('child-failed')), deadline]);
  } finally {
    over = true;
    clearTimeout(timer);
    (child as FetchChildLink | null)?.kill();
  }
}

/** An answer line longer than this is no answer the child writes (its kept text is at most 64 KiB, escaped). */
const ANSWER_LINE_MAX = 1024 * 1024;

/** The child's file beside this one: `.ts` under the test runner, `.js` once compiled. Under type stripping on a Node that does
 *  not strip by default, the flag is passed. Read when a child starts, never at import. */
export const fetchChildArgv = (): string[] => {
  const here = fileURLToPath(import.meta.url);
  const ext = path.extname(here);
  const file = path.join(path.dirname(here), `researchFetchChild${ext}`);
  const strips = (process.features as { typescript?: unknown }).typescript;
  return [...(ext === '.ts' && !strips ? ['--experimental-strip-types', '--no-warnings'] : []), file, FETCH_CHILD_FLAG];
};

/** The grace between the group's TERM and its KILL at the deadline, and the one drain bound after it: the child holds no state
 *  worth a clean exit, so both are short. */
const FETCH_CHILD_KILL_GRACE_MS = 200;
const FETCH_CHILD_DRAIN_MS = 200;

/** The real child link: a hop starts this Node on the child's own file through `boundedStdinSpawn`, as its own process group,
 *  with an EMPTY environment (no proxy setting, no `NODE_OPTIONS`) and three pipes; the request line goes on stdin, then EOF,
 *  and the first line of its stdout (capped) is the answer, read by `readHopAnswer`. Each hop is bounded by what is left of
 *  the fetch's deadline, so a child still running there is killed (TERM to the group, KILL after the grace) and answers
 *  `timeout`. A child that cannot start, exits other than 0 or writes past the cap answers `child-failed`. */
export function processFetchChild(deadlineAt: number): FetchChildLink {
  let dead = false;
  const childFailed: HopAnswer = { kind: 'failed', reason: 'child-failed' };
  return {
    hop: async (req) => {
      const left = deadlineAt - Date.now();
      if (dead) return childFailed;
      if (left <= 0) return { kind: 'failed', reason: 'timeout' };
      const out = await boundedStdinSpawn({ spawn, signals: osConstants.signals }, process.execPath, fetchChildArgv(),
        Buffer.from(`${JSON.stringify(req)}\n`, 'utf8'), {
          env: {}, timeoutMs: left, killGraceMs: FETCH_CHILD_KILL_GRACE_MS, maxOutputBytes: ANSWER_LINE_MAX, drainMs: FETCH_CHILD_DRAIN_MS,
        });
      if (out.kind === 'timeout') return { kind: 'failed', reason: 'timeout' };
      if (out.kind !== 'exited' || out.code !== 0) return childFailed;
      const nl = out.stdout.indexOf('\n');
      return nl === -1 ? childFailed : readHopAnswer(out.stdout.slice(0, nl));
    },
    kill: () => { dead = true; },
  };
}
