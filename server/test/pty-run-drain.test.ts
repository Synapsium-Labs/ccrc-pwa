// The pty driver drains after the exit (guards-fix-1, the coordinator's call 3889): `ccrc-setup.test.ts` failed once in the
// merge queue because its driver resolved on node-pty's exit before the trailing output (`Signed in.`) was delivered,
// although the stubbed sign-in had exited 0 in 175 ms. node-pty waits for its socket to close before it reports an exit,
// and on an idle box the race did not fire in 160 real runs, so the red case is a fake terminal whose exit is reported
// before its last line: deterministic, where a real fast-exiting child is not. The real case beside it is the shape that
// failed, a child that prints and exits at once.
import { describe, expect, it } from 'vitest';
import { drivePty, runPtyIn, type PtyLike } from './ptyRun.js';
import { scaled } from './timeScale.js';

/** A terminal the test scripts: `emit` delivers output, `exit` reports the exit, and every write is recorded. */
class FakePty implements PtyLike {
  private data: Array<(d: string) => void> = [];
  private exits: Array<(e: { exitCode: number }) => void> = [];
  readonly writes: string[] = [];
  killed = false;
  onData(listener: (d: string) => void): void { this.data.push(listener); }
  onExit(listener: (e: { exitCode: number }) => void): void { this.exits.push(listener); }
  write(d: string): void { this.writes.push(d); }
  kill(): void { this.killed = true; }
  emit(d: string): void { for (const l of this.data) l(d); }
  exit(code: number): void { for (const l of this.exits) l({ exitCode: code }); }
}
const later = (ms: number, f: () => void): void => { setTimeout(f, ms); };
const TIMEOUT = scaled(10_000);

describe('the pty driver drains the output that arrives after the exit', () => {
  it('an exit reported before the last line: the line still matches its step', async () => {
    const p = new FakePty();
    const run = drivePty(p, [{ expect: /Opening the sign-in/ }, { expect: /Signed in\./ }], { timeoutMs: TIMEOUT });
    p.emit('Opening the sign-in page\r\n');
    p.exit(0);
    later(30, () => p.emit('Signed in.\r\n'));
    const r = await run;
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Signed in.');
  });

  it('a step matched after the exit types nothing into the exited terminal', async () => {
    const p = new FakePty();
    const run = drivePty(p, [{ expect: /Name:/, send: 'lane-a' }], { timeoutMs: TIMEOUT });
    p.exit(0);
    later(30, () => p.emit('Name: '));
    const r = await run;
    expect(r.unmatched).toEqual([]);
    expect(p.writes).toEqual([]);
  });

  it('a quiet exit resolves after one short settle, not a long wait', async () => {
    const p = new FakePty();
    const run = drivePty(p, [{ expect: /never/ }], { timeoutMs: TIMEOUT });
    p.emit('done\r\n');
    p.exit(3);
    const r = await run;
    expect(r.code).toBe(3);
    expect(r.unmatched).toEqual(['/never/']);
    expect(r.ms).toBeLessThan(scaled(1_000));
  });

  it('the drain is bounded: output that never stops after the exit does not hold the run', async () => {
    const p = new FakePty();
    const run = drivePty(p, [{ expect: /never/ }], { timeoutMs: TIMEOUT });
    p.exit(0);
    const tick = setInterval(() => p.emit('x'), 10);
    const r = await run;
    clearInterval(tick);
    expect(r.code).toBe(0);
    expect(p.killed).toBe(false);
    expect(r.ms).toBeLessThan(scaled(4_000));
  });

  it('a real child that prints and exits at once: every line is matched', async () => {
    const lines = Array.from({ length: 200 }, (_, i) => `line-${i}`);
    const r = await runPtyIn('/bin/bash', ['-c', `printf '%s\\n' ${lines.join(' ')}; echo Signed in.`],
      [{ expect: /line-199/ }, { expect: /Signed in\./ }], process.cwd(), { PATH: '/usr/bin:/bin', TERM: 'xterm-color' });
    expect(r.unmatched, r.out).toEqual([]);
    expect(r.code).toBe(0);
  }, TIMEOUT);
});
