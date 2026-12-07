// Overlord W2r PR 4, Task 7 (plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md; spec §3.9 C93): the fetch child,
// its `hop` in this process (the cases in `researchChildCases.ts`, which the mutant set runs too), and the real child process
// started as the fetcher starts it, against servers on the loopback address. Nothing here resolves a name or reaches another host.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as child from '../src/coord/researchFetchChild.js';
import { fetchChildArgv, processFetchChild } from '../src/coord/researchFetcher.js';
import { CHILD_CASES, request, serve } from './researchChildCases.js';
import { mkTmp } from './tmpHelpers.js';

describe('the fetch child\'s hop, in process (W2r PR 4, Task 7)', () => {
  for (const c of CHILD_CASES) it(c.name, () => c.run(child), 20_000);
});

describe('the fetch child as its own process (W2r PR 4, Task 7)', () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  });

  it('answers a hop over its pipes, one child a hop, and after a kill answers child-failed', async () => {
    const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('from the child'); });
    const link = processFetchChild(Date.now() + 15_000);
    try {
      expect(await link.hop(request(s.port))).toMatchObject({ kind: 'response', status: 200, text: 'from the child', cut: false });
      expect(await link.hop(request(s.port, { path: '/second' }))).toMatchObject({ kind: 'response', status: 200 });
      link.kill();
      expect(await link.hop(request(s.port))).toEqual({ kind: 'failed', reason: 'child-failed' });
      expect(s.seen.length).toBe(2);
    } finally { link.kill(); await s.close(); }
  }, 20_000);

  it('delivers its largest bounded answer whole: 64 KiB of control characters (six bytes each once escaped) reaches the parent', async () => {
    // The kept text is at most 64 KiB, so this is the longest answer line the child can write (about 393 KB, past a pipe's
    // buffer): the child must flush it before it exits, or the parent finds no newline and answers child-failed.
    const body = '\u0001'.repeat(64 * 1024);
    const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(body); });
    const link = processFetchChild(Date.now() + 15_000);
    try {
      for (let run = 0; run < 3; run += 1) {
        expect(await link.hop(request(s.port)), `run ${run}`).toMatchObject({ kind: 'response', status: 200, text: body, cut: false });
      }
    } finally { link.kill(); await s.close(); }
  }, 30_000);

  it('starts with an empty environment: a preload named in the parent\'s NODE_OPTIONS never runs in it', async () => {
    const dir = mkTmp('ccrc-research-child-');
    const marker = path.join(dir, 'leaked');
    const preload = path.join(dir, 'preload.cjs');
    writeFileSync(preload, `require('node:fs').appendFileSync(${JSON.stringify(marker)}, 'ran\\n');\n`);
    process.env.NODE_OPTIONS = `--require ${preload}`;
    const runs = (): number => (existsSync(marker) ? readFileSync(marker, 'utf8').split('\n').filter((l) => l !== '').length : 0);
    // CONTROL: the preload runs in a child that does inherit the parent's environment.
    await new Promise<void>((resolve) => spawn(process.execPath, ['-e', ''], { stdio: 'ignore' }).on('exit', () => resolve()));
    expect(runs()).toBe(1);
    const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); });
    const link = processFetchChild(Date.now() + 15_000);
    try {
      expect(await link.hop(request(s.port))).toMatchObject({ kind: 'response', status: 200, text: 'ok' });
      expect(runs()).toBe(1);
    } finally { link.kill(); await s.close(); }
  }, 20_000);

  it('a child still running at the fetch\'s deadline is killed there and answers timeout; a hop past it starts none', async () => {
    let closed = 0;
    const s = await serve((req) => { req.socket.on('close', () => { closed += 1; }); });
    const link = processFetchChild(Date.now() + 1_500);
    try {
      const started = Date.now();
      expect(await link.hop(request(s.port))).toEqual({ kind: 'failed', reason: 'timeout' });
      // Answered at the deadline, the kill's grace and drain after it, never at a bound of the child's own.
      expect(Date.now() - started).toBeLessThan(5_000);
      expect(s.seen.length).toBe(1);
      // The killed child's connection closes: nothing of it is left talking to the server.
      await new Promise<void>((resolve) => { const t = setInterval(() => { if (closed > 0) { clearInterval(t); resolve(); } }, 20); });
      expect(await link.hop(request(s.port))).toEqual({ kind: 'failed', reason: 'timeout' });
      expect(s.seen.length).toBe(1);
    } finally { link.kill(); await s.close(); }
  }, 20_000);

  it('a request line it cannot read answers child-failed, and it ends with its input', async () => {
    const proc = spawn(process.execPath, fetchChildArgv(), { env: {}, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d: string) => { out += d; });
    const exited = new Promise<number | null>((resolve) => proc.on('exit', (code) => resolve(code)));
    proc.stdin.end(`not json\n${JSON.stringify({ connect: 'x' })}\n`);
    expect(await exited).toBe(0);
    expect(out.trim().split('\n').map((l) => JSON.parse(l))).toEqual([
      { kind: 'failed', reason: 'child-failed' }, { kind: 'failed', reason: 'child-failed' },
    ]);
  }, 20_000);
});
