// No user-facing text sends the reader to a README section (spec 2026-12-09-readme-rewrite-design.md §2.1). The
// README's full text moved to the manual (`docs/manual/README.md`), and the root README is becoming a short front page
// that will not have those sections. So a remedy, a refusal or a help line that says "the README's 'The session gate'"
// says "the manual's 'The session gate'" instead, in the shipped trees: the scripts under ccd/ and deploy/, install.sh,
// and the source of pwa, ui, shared, server and agent.
//
// A pointer is "README" in one of the forms those lines use: the possessive before a quoted section or a named route
// (`the README's 'X'`, `the README's hand route`, `the README's going-dark route`), a comma or colon before a section
// (`README, "X"`, `README: Fleet coordination, …`), or `See README`. A line that is wholly a comment is not read: a
// comment is for the next engineer, not the person at the console.
//
// D-9520: wider than ccd/ccrc and pwa/src, and wider than the possessive alone. The doctor's remedies
// (ccd/ccrc-doctor-checks) and a Settings row's words (shared/api.ts) pointed at README sections too, in the comma and
// colon forms, and so did two of ccd/ccrc's help lines.
//
// KNOWN WIDTH: a pointer split across a line, one in a trailing comment's form on a code line, and any other phrasing
// ("as the README says") are not caught.
import { describe, it, expect } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHIPPED = ['ccd', 'deploy', 'install.sh', 'pwa/src', 'ui/src', 'shared', 'server/src', 'agent/src'] as const;

const POINTER = /README(?:\\?'s|,|:)\s*(?:hand route|going-dark route|['"\\(]|[A-Z][a-z]+ [a-z])|\bSee README\b/;
const COMMENT_LINE = /^\s*(?:#|\/\/|\*|\/\*)/;

/** Each line of one file that points at a README section, as `<file>:<line>`. */
function pointerHits(file: string, text: string): string[] {
  return text.split('\n').flatMap((l, i) => !COMMENT_LINE.test(l) && POINTER.test(l) ? [`${file}:${i + 1}`] : []);
}

const FILES: readonly { readonly file: string; readonly text: string }[] = execFileSync('git', ['ls-files', '-z', '--',
  ...SHIPPED], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean).flatMap((file) => {
  const abs = path.join(ROOT, file);
  if (!statSync(abs, { throwIfNoEntry: false })?.isFile()) return [];
  const bytes = readFileSync(abs);
  return bytes.includes(0) ? [] : [{ file, text: bytes.toString('utf8') }];
});

describe('user-facing text points at the manual, never at a README section', () => {
  it('the scan read the shipped trees, ccd/ccrc and the account words among them', () => {
    expect(FILES.length, 'git ls-files listed the shipped trees').toBeGreaterThan(1000);
    for (const f of ['ccd/ccrc', 'ccd/ccrc-doctor-checks', 'pwa/src/fleet/accountWords.ts', 'shared/api.ts']) {
      expect(FILES.some((x) => x.file === f), f).toBe(true);
    }
  });

  it('no shipped line names a README section', () => {
    expect(FILES.flatMap((f) => pointerHits(f.file, f.text))).toEqual([]);
  });

  it('each pointer form is a hit, its manual form and a comment are not (the guard on the guard)', () => {
    const hits = [
      'AUO_FIX="set the keys by hand (the README\'s \'The session gate\')"',
      '  + \'~/.ccrc/ccrc.env, as the README\\\'s "The session gate" says, and restart the server.\',',
      'echo "then use the README\'s hand route (\'The session gate\')"',
      '"${fst}to keep this box dark, finish the README\'s going-dark route: $way"',
      '"touch each file named to arm its lane (README, \'Install (single box)\'), or leave it absent"',
      'part="make its roster row exec.kind \\"codex\\" (README, \\"A ChatGPT/Codex lane\\"), or leave it"',
      '    \'            See README, "Test containment"\'',
      'does: "use the fleet box\'s kill switch (README: Fleet coordination, The stall watch)."',
    ];
    for (const l of hits) expect(pointerHits('f', l), l).toEqual(['f:1']);
    const passes = [
      'AUO_FIX="set the keys by hand (the manual\'s \'The session gate\')"',
      'echo "then use the manual\'s hand route (\'The session gate\')"',
      '"touch each file named to arm its lane (the manual, \'Install (single box)\'), or leave it absent"',
      '    \'            See the manual, "Test containment"\'',
      '  # the README\'s hand route alone: set the passphrase',
      ' *  A credential only ever arrives on a pipe (README, "A credential only ever arrives on a pipe"). */',
      '    tok="$(_box_env_value "$F" X)"   # README\'s override; the state files sit beside it',
    ];
    for (const l of passes) expect(pointerHits('f', l), l).toEqual([]);
  });
});
