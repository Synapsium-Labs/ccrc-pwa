// The research fetcher (Overlord spec §3.9 C93; plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md, Task 6): the one
// adapter of `researchPorts.ts#PageFetcher`. Ring L3, context C5 (Coordination). It makes no decision of its own: at every hop
// it asks `researchFetchTarget.ts#fetchHostVerdict` before anything resolves, resolves the name once, asks
// `researchFetchTarget.ts#fetchTargetVerdict` of the URL and every address it got, and only then tells the fetch child
// (`researchFetchChild.ts`, a process of its own) to connect to the address that passed, with the name as its TLS server name and
// `Host`; the child's answer goes through `researchFetchHop.ts#fetchHopVerdict`, which follows a redirect (checked again from
// the top), keeps a page or fails. Built and tested here, composed by PR 5's body fetch door (D-9479).
//
// The facts are read once a fetch (the console's sign-in among them, so a fetch after sign-in went dark refuses), one child is
// started a fetch, and only once a hop has passed, and the whole fetch, every hop, lookup and read included, is bounded by
// `RESEARCH_BOUNDS.pageReadMs`; at the bound the child is killed and the answer is `timeout`. The deadline timer's handle is a
// local of the one call, so this is a deadline inside an adapter call, not a scheduler. It writes no row and no log line.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESEARCH_BOUNDS, RESEARCH_FETCH_USER_AGENT, type FetchFailReason } from '../../../shared/research.js';
import { fetchHostVerdict, fetchTargetVerdict, type FetchTargetFacts } from './researchFetchTarget.js';
import { fetchHopVerdict, readHopAnswer, type HopAnswer } from './researchFetchHop.js';
import type { NameResolver, PageFetchAnswer, PageFetcher } from './researchPorts.js';
import { FETCH_CHILD_FLAG, type ChildHopRequest } from './researchFetchChild.js';

/** One fetch's child: one request line a hop, one answer back. `hop` never rejects (a child that exits, fails to start or writes
 *  a line it should not answers `child-failed`); `kill` ends it, and is safe to call twice. */
export interface FetchChildLink {
  hop(req: ChildHopRequest): Promise<HopAnswer>;
  kill(): void;
}

export interface ResearchFetcherDeps {
  /** The facts, read once a fetch. */
  readonly facts: () => Promise<FetchTargetFacts>;
  readonly resolver: NameResolver;
  /** Starts one fetch's child (`processFetchChild` when composed). */
  readonly child: () => FetchChildLink;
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
  const deadline = new Promise<PageFetchAnswer>((resolve) => {
    timer = setTimeout(() => resolve(failed('timeout')), deps.deadlineMs ?? RESEARCH_BOUNDS.pageReadMs);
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
      child ??= deps.child();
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

/** Starts the real child: this Node, its own file, an EMPTY environment (no proxy setting, no `NODE_OPTIONS`), three pipes and
 *  nothing else. One request at a time: the adapter awaits each hop before it sends the next. */
export function processFetchChild(): FetchChildLink {
  const proc = spawn(process.execPath, fetchChildArgv(), { env: {}, stdio: ['pipe', 'pipe', 'pipe'] });
  let dead = false;
  let buffered = '';
  let waiting: ((a: HopAnswer) => void) | null = null;
  const childFailed: HopAnswer = { kind: 'failed', reason: 'child-failed' };
  const answer = (a: HopAnswer): void => { const w = waiting; waiting = null; w?.(a); };
  const end = (): void => { dead = true; answer(childFailed); };
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (data: string) => {
    buffered += data;
    for (let i = buffered.indexOf('\n'); i !== -1; i = buffered.indexOf('\n')) {
      const line = buffered.slice(0, i);
      buffered = buffered.slice(i + 1);
      answer(readHopAnswer(line));
    }
    if (buffered.length > ANSWER_LINE_MAX) { proc.kill('SIGKILL'); end(); }
  });
  proc.stderr.resume();
  proc.stdin.on('error', end);
  proc.on('error', end);
  proc.on('exit', end);
  return {
    hop: (req) => new Promise((resolve) => {
      if (dead) { resolve(childFailed); return; }
      waiting = resolve;
      proc.stdin.write(`${JSON.stringify(req)}\n`);
    }),
    kill: () => { if (!dead) { dead = true; proc.kill('SIGKILL'); } answer(childFailed); },
  };
}
