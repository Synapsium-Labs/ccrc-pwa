/**
 * The hook's setup and sizing rows read the command position through `atcmd` (guards-fix-1). `atcmd` must stay linear in
 * the text, because the approval route's forbidden check (`class` mode) and the child and account arms (`deny`, `account`)
 * run the same jq program on text a child chooses (D-5299), and a jq error or a timeout there denies nothing.
 *
 * Two things are held here (final whole-branch review, C1):
 *  - `lnorm`, the linear normalisation `atcmd` uses, is EXACTLY equal to `norm` (and so to the classifier's `pruneNorm`):
 *    the same text out for every input, over the whole corpus, the prune fixtures, adversarial strings and every string of
 *    up to five characters over the alphabet that matters (backslash, both quotes, `$`, newline, a letter, a space).
 *  - a quote-dense line of 64 KB that NAMES all four literals (`setup`, `sizing`, `ccrc-setup`, `ccrc-sizing`), so `atcmd`
 *    passes its literal gate and runs its normalisation, costs what the hook's program at the gate cost on the same line:
 *    bounded as `session-hook-prune-deny.test.ts` bounds its cost rows (1.5x the baseline, or the baseline plus the mode's
 *    floor where that is more; CPU time, never wall time; the faster of interleaved samples).
 * The suite's own quote-dense inputs name no verb, so before this file no cost row ever ran `norm` in the setup rows.
 */
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { childCpu, fasterOfInterleaved } from './cpuRun.js';
import { scaled } from './timeScale.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const FIX = path.resolve(__dirname, 'fixtures');
const hookProgram = (): string => {
  const m = /^APPROVAL_FORBIDDEN_JQ='([^']*)'$/m.exec(fs.readFileSync(HOOK, 'utf8'));
  if (m === null) throw new Error('APPROVAL_FORBIDDEN_JQ is not one single-quoted assignment in the hook');
  return m[1] as string;
};
const defOf = (name: string): string => {
  const m = new RegExp(`^def ${name}:[\\s\\S]*?(?=^def )`, 'm').exec(hookProgram());
  expect(m, `def ${name} in the hook's program`).not.toBeNull();
  return (m as RegExpExecArray)[0];
};

describe('lnorm is exactly norm (guards-fix-1, C1)', () => {
  const corpus = (JSON.parse(fs.readFileSync(path.join(FIX, 'approvals/guard-corpus.json'), 'utf8')) as Array<{ input: { command?: unknown } }>)
    .flatMap((r) => (typeof r.input.command === 'string' ? [r.input.command] : []));
  const prune = ['must-deny', 'must-allow'].flatMap((k) => JSON.parse(fs.readFileSync(path.join(FIX, `prune-deny/${k}.json`), 'utf8')) as string[]);
  const adversarial = [
    '', '\\', '\\\\', '\\\\\\', '\\\\\\\\', '\\\n', '\\\\\n', '\\\\\\\n', '$', '$$', '$\'', '$"', '$$\'', '$$"', '$\'"', '$"\'', '$\\\'', '$\\"',
    '\\\'', '\\"', '\\\\\'', '\\\n\'', '\\\n"', '\'\\\n\'', 'a\\\nb', '\'"', '"\'', '\'\'', '""', '\'a\'"b"\\c', '$\'a\\\'b\'', '$"a\\"b"',
    'x $\'se\\\'tup\' y', 'ccrc se\'tu\'p', 'ccrc sizing a\\pply', '\\$\'', '\\\\$\'', '$\\\n\'', '\\$"x"', 'a\\', 'a\\\\', 'a\\\\\\',
    '\'\\\'\'', '"\\""', '$\'$\'$\'', '$$$\'\'', '\\\n\\\n\\\n', '\n\\\n\n', 'é\\é$\'é', '\u{1F600}\\\u{1F600}\'',
    "'\"".repeat(40), '\\x'.repeat(40), '$\''.repeat(40), '\\\n\''.repeat(40), '\\\\\\\''.repeat(30),
  ];
  const alphabet = ['\\', '\'', '"', '$', '\n', 'a', ' '];
  const exhaustive: string[] = [];
  const grow = (prefix: string, left: number): void => {
    exhaustive.push(prefix);
    if (left > 0) for (const c of alphabet) grow(prefix + c, left - 1);
  };
  grow('', 5);
  it('gives the same text for the corpus, the prune fixtures, adversarial strings and every string of up to five characters over the alphabet', () => {
    const all = [...corpus, ...prune, ...adversarial, ...exhaustive];
    expect(corpus.length, 'the corpus is read').toBeGreaterThan(900);
    const program = `${defOf('norm')}\n${defOf('lnorm')}\n.[] | [norm, lnorm]`;
    const r = spawnSync('jq', ['-c', '--arg', 'q', "'", program], { input: JSON.stringify(all), encoding: 'utf8', maxBuffer: 1 << 28 });
    expect(r.status, r.stderr).toBe(0);
    const lines = r.stdout.split('\n');
    lines.pop();
    expect(lines).toHaveLength(all.length);
    const bad = lines.flatMap((l, i) => {
      const [n, ln] = JSON.parse(l) as [string, string];
      return n === ln ? [] : [`${JSON.stringify(all[i])}: norm ${JSON.stringify(n)}, lnorm ${JSON.stringify(ln)}`];
    });
    expect(bad.slice(0, 20)).toEqual([]);
  }, scaled(300_000));
});

describe('the setup and sizing rows cost no more than the gate\'s program on a quote-dense line naming all four literals (guards-fix-1, C1)', () => {
  const gate = fs.readFileSync(path.join(FIX, 'prune-deny/forbidden-jq-06aed21ff.jq'), 'utf8');
  const current = hookProgram();
  const LITS = 'setup sizing ccrc-setup ccrc-sizing ';
  const payload = (kb: number): string => {
    const dense = '\'"'.repeat(Math.floor((kb * 1024 - LITS.length) / 2));
    return JSON.stringify({ tool_name: 'Bash', tool_input: { command: `${LITS}${dense}` } });
  };
  const COST_FLOOR_MS = { deny: 25, class: 100 } as const;
  const run = (program: string, mode: 'deny' | 'class', kb: number): number => {
    const r = childCpu(['jq', '-r', '--arg', 'q', "'", '--arg', 'mode', mode, program], payload(kb));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim(), 'a line that names the literals and runs nothing is no verb').toBe('');
    return r.cpuMs;
  };
  for (const [mode, pairs] of [['class', 3], ['deny', 2]] as const) {
    it(`${mode}: 64 KB of quotes behind the four literals stays within the gate's bound`, () => {
      const { referenceMs, measuredMs } = fasterOfInterleaved(pairs, gate, current, (p) => run(p, mode, 64));
      const bound = Math.max(1.5 * referenceMs, referenceMs + COST_FLOOR_MS[mode]);
      const measured = `${mode} 64 KB naming the literals: current ${measuredMs} cpu ms, gate ${referenceMs} cpu ms, bound ${bound} cpu ms`;
      console.info(measured);
      expect(measuredMs, measured).toBeLessThanOrEqual(bound);
    }, scaled(900_000));
  }
});
