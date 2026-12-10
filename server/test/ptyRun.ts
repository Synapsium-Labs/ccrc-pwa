// A command on a real terminal (node-pty), driven by steps: the helper `ccrc-setup.test.ts` used inline (effortless install
// wave 9), moved here so its exit handling can be pinned on its own (`pty-run-drain.test.ts`, guards-fix-1). The caller
// builds the env, so its containment stays that file's to pin.
import * as pty from 'node-pty';
import { scaled } from './timeScale.js';

export interface PtyStep { expect: RegExp; send?: string; raw?: string; after?: () => Promise<void> }
export interface PtyRun { code: number; out: string; unmatched: string[]; ms: number }

/** The part of node-pty's terminal the driver uses, so a test can hand it a fake whose exit outruns its output. */
export interface PtyLike {
  onData(listener: (data: string) => void): unknown;
  onExit(listener: (e: { exitCode: number }) => void): unknown;
  write(data: string): void;
  kill(): void;
}

export interface DriveOpts { timeoutMs: number }

/** After the exit, the output is read until it has not grown for PTY_SETTLE_MS, for at most PTY_DRAIN_MAX_MS: node-pty
 *  can report an exit before its last output has been delivered (one merge-queue failure under load, call 3889). */
export const PTY_SETTLE_MS = 100;
export const PTY_DRAIN_MAX_MS = 2_000;
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** Drives `p`: each step waits for its pattern in the output AFTER the previous step's match, then types `send` and Enter
 *  (or `raw`), never once the exit is reported. A pty merges the two streams. `unmatched` lists the steps that never
 *  matched, read after the drain. */
export function drivePty(p: PtyLike, steps: PtyStep[], opts: DriveOpts): Promise<PtyRun> {
  const t0 = Date.now();
  return new Promise((resolve) => {
    let out = '';
    let pos = 0;
    let next = 0;
    let busy = false;
    let done = false;
    let exited = false;
    const finish = (code: number): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out, unmatched: steps.slice(next).map((s) => String(s.expect)), ms: Date.now() - t0 });
    };
    const timer = setTimeout(() => { p.kill(); finish(-1); }, opts.timeoutMs);
    const pump = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      while (next < steps.length) {
        const s = steps[next]!;
        const m = s.expect.exec(out.slice(pos));
        if (m === null) break;
        pos += m.index + m[0].length;
        next++;
        if (s.after) await s.after();
        if (exited) continue;
        if (s.raw !== undefined) p.write(s.raw); else if (s.send !== undefined) p.write(`${s.send}\r`);
      }
      busy = false;
    };
    const drain = async (code: number): Promise<void> => {
      exited = true;
      const end = Date.now() + PTY_DRAIN_MAX_MS;
      let seen = -1;
      while (out.length !== seen && Date.now() < end) { seen = out.length; await sleep(PTY_SETTLE_MS); }
      while (busy && Date.now() < end) await sleep(10);
      await pump();
      finish(code);
    };
    p.onData((d) => { out += d; void pump(); });
    p.onExit(({ exitCode }) => { void drain(exitCode); });
  });
}

/** `file args` on a pty of 300x40 in `cwd` with `env`, driven by `steps` for at most a scaled minute. */
export function runPtyIn(file: string, args: string[], steps: PtyStep[], cwd: string, env: Record<string, string>): Promise<PtyRun> {
  const p = pty.spawn(file, args, { name: 'xterm-color', cols: 300, rows: 40, cwd, env });
  return drivePty(p, steps, { timeoutMs: scaled(60_000) });
}
