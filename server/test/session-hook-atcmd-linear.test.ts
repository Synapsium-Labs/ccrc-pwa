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
    'a\\b\\\\c\\\\\\d\\\\\\\\e\\', '\\\\\\\\\\\\\\\\\\x\\y\\\\\\', 'ab '.repeat(40), '\\ '.repeat(40), '\\\\x'.repeat(40),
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

describe('the setup and sizing rows add no super-linear cost on cut-dense text naming all four literals (guards-fix-1, final re-review 2, N1)', () => {
  // `atcmd` once cut the text with jq's regex `split`, which slices the string by code point for every piece: quadratic in the
  // number of cuts, and paid by every text that names a literal (a Markdown table in a PR body naming `setup` is one). The
  // payloads here are all cuts: a table row `| ab | cd |` per line, and `a;`. The reference is the same mode's cost on the same
  // payload naming none, which holds main's own cost (its regex splits are not this branch's); the bound is that cost
  // times 1.3, or plus 1.5 s of CPU where that is more. Measured on the previous head, 32 KB: the added cost was 20 to 40 s
  // (a factor of 2.5 to 4), so the bound fails it by a wide margin and a linear pass passes with room.
  const program = hookProgram();
  const LITS = 'setup sizing ccrc-setup ccrc-sizing ';
  const payload = (named: boolean, kb: number, unit: string): string => {
    const head = named ? LITS : 'ab cd ef gh ';
    return JSON.stringify({ tool_name: 'Bash', tool_input: { command: `${head}${unit.repeat(Math.floor((kb * 1024 - head.length) / unit.length))}` } });
  };
  const run = (named: boolean, mode: 'deny' | 'class' | 'account', kb: number, unit: string): number => {
    const r = childCpu(['jq', '-r', '--arg', 'q', "'", '--arg', 'mode', mode, program], payload(named, kb, unit));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim(), 'a text that names the literals and runs nothing is no verb').toBe('');
    return r.cpuMs;
  };
  for (const [unit, what] of [['| ab | cd |\n', 'table rows'], ['a;', 'semicolons']] as const) {
    for (const mode of ['class', 'deny', 'account'] as const) {
      it(`${mode}: 32 KB of ${what} behind the four literals stays within the bound of the same text naming none`, () => {
        const { referenceMs, measuredMs } = fasterOfInterleaved(mode === 'class' ? 2 : 1, false, true, (named) => run(named, mode, 32, unit));
        const bound = Math.max(1.3 * referenceMs, referenceMs + 1500);
        const measured = `${mode} 32 KB of ${what} naming the literals: ${measuredMs} cpu ms, naming none ${referenceMs} cpu ms, bound ${bound} cpu ms`;
        console.info(measured);
        expect(measuredMs, measured).toBeLessThanOrEqual(bound);
      }, scaled(1_800_000));
    }
  }
});

describe('the setup and sizing rows cost no more on a quote-dense line naming all four literals than on one naming none (guards-fix-1, C1)', () => {
  // The reference is the hook's own program on the same line without the literals, where every row exits at its literal
  // gate: the program's start-up and the inherited deny-path cost cancel, and what is left is the cost of the rows' reading.
  // (The gate's program cannot be the reference here: the hook's program is a larger program to compile, which the prune
  // suite's cost rows already bound, and that fixed cost would eat the class floor.)
  const program = hookProgram();
  const LITS = 'setup sizing ccrc-setup ccrc-sizing ';
  // The dense run is a unit repeated. `'"` is all DROPPED by `lnorm`; `ab ` and `\x` are all KEPT, which is the run that
  // exercises how `lnorm` builds its output (final re-review B1: an append per kept character is quadratic, and plain
  // text naming `setup` is an ordinary command, so a heredoc, a PR body or a doc write pays it).
  const payload = (named: boolean, kb: number, unit: string): string => {
    const head = named ? LITS : 'ab cd ef gh ';
    const dense = unit.repeat(Math.floor((kb * 1024 - head.length) / unit.length));
    return JSON.stringify({ tool_name: 'Bash', tool_input: { command: `${head}${dense}` } });
  };
  // The floors are 300 for deny (was 25) and 200 for class (was 100): the emitting `lnorm` itself costs about 90 CPU ms over the
  // gate on 64 KB of kept text in class mode and about 180 in deny mode, which runs it twice, and the old floors left no margin
  // under load. The quadratic form measured 4.9 to 33 s here, so the bounds still separate them by 15x or more.
  const COST_FLOOR_MS = { deny: 300, class: 200 } as const;
  const run = (named: boolean, mode: 'deny' | 'class', kb: number, unit: string): number => {
    const r = childCpu(['jq', '-r', '--arg', 'q', "'", '--arg', 'mode', mode, program], payload(named, kb, unit));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim(), 'a line that names the literals and runs nothing is no verb').toBe('');
    return r.cpuMs;
  };
  for (const [unit, what] of [['\'"', 'quotes'], ['ab ', 'kept text'], ['\\x', 'kept escapes']] as const) {
    for (const [mode, pairs] of [['class', 3], ['deny', 2]] as const) {
      // The deny arm's own whole-text `norm` is quadratic on a run of escapes (41 s of CPU at 64 KB with no literal named, the
      // reference itself), so a bound over it measures that shared cost, not `lnorm`: the class row holds the escapes.
      if (mode === 'deny' && unit === '\\x') continue;
      it(`${mode}: 64 KB of ${what} behind the four literals stays within the bound of the same line naming none`, () => {
        const { referenceMs, measuredMs } = fasterOfInterleaved(pairs, false, true, (named) => run(named, mode, 64, unit));
        const bound = Math.max(1.5 * referenceMs, referenceMs + COST_FLOOR_MS[mode]);
        const measured = `${mode} 64 KB of ${what} naming the literals: ${measuredMs} cpu ms, naming none ${referenceMs} cpu ms, bound ${bound} cpu ms`;
        console.info(measured);
        expect(measuredMs, measured).toBeLessThanOrEqual(bound);
      }, scaled(900_000));
    }
  }
});

describe('the quote-aware pipe scan adds no super-linear cost on quote-dense and pipe-dense text naming all four literals (guards-fix-1, final fix 4)', () => {
  // `fedpipe` reads the raw text once, left to right, to find the pipes outside quotes (`realpipes`: one explode and one foreach
  // that emits), then judges each segment between real pipes once. The payloads are all quotes and pipes: `'|` alternates a quote
  // and a pipe (half of them real), `|a` is a real pipe every two characters (the most segments), `"|a` opens and closes double
  // quotes around pipes, and `'a|b'` holds only quoted pipes. The reference is the same mode's cost on the same payload naming
  // none of the four literals, where the program exits at the literal gate, so what is bounded is the cost of reading.
  const program = hookProgram();
  const LITS = 'setup sizing ccrc-setup ccrc-sizing ';
  const payload = (named: boolean, kb: number, unit: string): string => {
    const head = named ? LITS : 'ab cd ef gh ';
    return JSON.stringify({ tool_name: 'Bash', tool_input: { command: `${head}${unit.repeat(Math.floor((kb * 1024 - head.length) / unit.length))}` } });
  };
  const run = (named: boolean, mode: 'deny' | 'class' | 'account', kb: number, unit: string): number => {
    const r = childCpu(['jq', '-r', '--arg', 'q', "'", '--arg', 'mode', mode, program], payload(named, kb, unit));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim(), 'a line that names the literals and runs nothing is no verb').toBe('');
    return r.cpuMs;
  };
  for (const [unit, what] of [["'|", 'quote and pipe'], ['|a', 'real pipes'], ['"|a', 'double quotes round pipes'], ["'a|b'", 'quoted pipes']] as const) {
    for (const mode of ['class', 'deny', 'account'] as const) {
      // 16 KB, not 64: the reference itself is main's own quadratic on pipe text (measured at 64 KB of `'|`: 46 s of CPU in class
      // mode and 117 s in deny mode with no literal named), so 64 KB would measure that and take minutes a row.
      it(`${mode}: 16 KB of ${what} behind the four literals stays within the bound of the same text naming none`, () => {
        const { referenceMs, measuredMs } = fasterOfInterleaved(mode === 'class' ? 2 : 1, false, true, (named) => run(named, mode, 16, unit));
        const bound = Math.max(1.3 * referenceMs, referenceMs + 1500);
        const measured = `${mode} 16 KB of ${what} naming the literals: ${measuredMs} cpu ms, naming none ${referenceMs} cpu ms, bound ${bound} cpu ms`;
        console.info(measured);
        expect(measuredMs, measured).toBeLessThanOrEqual(bound);
      }, scaled(1_800_000));
    }
  }
});

describe('the match-anywhere sizing rows bound their flag run (guards-fix-1, review 5564 F3)', () => {
  // `SIZEANY` and `SIZERUNANY` run over the whole text once a shell is fed by a pipe. Their flag run was unbounded
  // (`(?:-NS+SP+)*`), so a run of `-=<script name> ` units, each a fresh start for the word edge and the script name, cost
  // quadratic time: measured at 16, 32, 64 and 128 KB, 286, 653, 1815 and 6096 CPU ms before the bound (a ratio of 6.3 from
  // 16 to 64 KB), 208, 349, 631 and 1179 after (a ratio of 3.0). The row bounds the ratio of the cost at 64 KB to the cost at
  // 16 KB, each the faster of two samples: a linear pass reads about 3.0 (at most 4 on a loaded box), against a bound of 4.5,
  // and the quadratic one 6.3. This recipe names the script, so it pins `SIZERUNANY`'s bound; the verb recipe below pins `SIZEANY`'s.
  const program = hookProgram();
  const NAME = "ccrc-si'zing";
  const payload = (kb: number): string => {
    const unit = `-=${NAME} `;
    return JSON.stringify({ tool_name: 'Bash', tool_input: { command: `echo x | bash; ${NAME} ${unit.repeat(Math.ceil((kb * 1024) / unit.length))}` } });
  };
  const cpu = (kb: number): number => {
    const r = childCpu(['jq', '-r', '--arg', 'q', "'", '--arg', 'mode', 'class', program], payload(kb));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim(), 'flags and no apply is no verb').toBe('');
    return r.cpuMs;
  };
  it('class: the cost at 64 KB of flag units behind a fed shell is at most 4.5 times the cost at 16 KB', () => {
    const small = Math.min(cpu(16), cpu(16));
    const large = Math.min(cpu(64), cpu(64));
    const measured = `class: 16 KB ${small} cpu ms, 64 KB ${large} cpu ms, ratio ${(large / small).toFixed(2)}`;
    console.info(measured);
    expect(large, measured).toBeLessThanOrEqual(4.5 * small);
  }, scaled(900_000));

  // The verb recipe (review 5574, M1) pins `SIZEANY`'s bound. The verb's own text is `ccrc`, which older rows with an unbounded
  // flag run also read, so the unit starts after a `<` (`-<ccrc `): the word edge `WBA` takes a `<` and those rows' edge does not,
  // and the text names no `setup`, so the unbounded setup row never runs. `sizing` stands last, so the prefilter fires and no
  // start finds the verb after its flags. Measured at 64 KB against 16 KB (CPU time, the faster of two): 3.53 with the bound
  // (212 and 749 ms) and 8.81 with `SIZEANY`'s bound dropped on a scratch copy (364 and 3208 ms); against the bound 4.5 below. Dropping the bound on `SIZERUNANY`
  // alone leaves it green (that is the script recipe above).
  const verbPayload = (kb: number): string => {
    const unit = '-<ccrc ';
    return JSON.stringify({ tool_name: 'Bash', tool_input: { command: `echo x | bash; ccrc ${unit.repeat(Math.ceil((kb * 1024) / unit.length))}sizing` } });
  };
  const verbCpu = (kb: number): number => {
    const r = childCpu(['jq', '-r', '--arg', 'q', "'", '--arg', 'mode', 'class', program], verbPayload(kb));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim(), 'flags and no apply is no verb').toBe('');
    return r.cpuMs;
  };
  it('class: the cost at 64 KB of flag units behind a fed shell and the verb is at most 4.5 times the cost at 16 KB', () => {
    const small = Math.min(verbCpu(16), verbCpu(16));
    const large = Math.min(verbCpu(64), verbCpu(64));
    const measured = `class, verb recipe: 16 KB ${small} cpu ms, 64 KB ${large} cpu ms, ratio ${(large / small).toFixed(2)}`;
    console.info(measured);
    expect(large, measured).toBeLessThanOrEqual(4.5 * small);
  }, scaled(900_000));
});
