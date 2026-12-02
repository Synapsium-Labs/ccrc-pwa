// A fixture `.git` no longer keeps a whole temp root (temp-root cleanup spec §4.1, classes D and E; D-9258).
// Characterization: today's answers of `_ws_leaf_checkouts` for the fixture shapes the fleet's kept roots hold,
// pinned before the rule changes. FIXTURE HOME only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-leaf-newclass-'); });
afterEach(() => { h.cleanup(); });

const ID = 'demo-soft-cove';
const rootOf = (): string => path.join(h.home, 'root');
const leafOf = (): string => path.join(rootOf(), ID);
const ask = (leaf: string, pre = ''): { rc: string; why: string } => {
  const [rc = '', why = ''] = h.sh(`${pre} _ws_leaf_checkouts "${leaf}"; rc=$?;`
    + ' printf \'%s\\x1f%s\' "$rc" "$_WS_CHECKOUTS_WHY"').split('\x1f');
  return { rc, why };
};
/** A `.git` FILE at `<leaf>/<rel>/.git` holding `gitdir: <spelling>`, whose target is not created. */
const gitfile = (rel: string, spelling: string): string => {
  const d = path.join(leafOf(), rel);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, '.git'), `gitdir: ${spelling}\n`);
  return d;
};

describe('today: the fixture shapes the kept roots hold', () => {
  it('a relative `gitdir: elsewhere` naming an absent place refuses', () => {
    gitfile('lift-in-check-x/vendor/pkg', 'elsewhere');
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('1');
    expect(a.why).toContain('no longer exists');
  });

  it('a DANGLING `.git` link refuses', () => {
    const d = path.join(leafOf(), 'repo-x', 'vendor', 'dangling-link');
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(leafOf(), 'nowhere'), path.join(d, '.git'));
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('1');
    expect(a.why).toContain('symbolic link');
  });

  it('a `.git` link to a git directory INSIDE the leaf refuses', () => {
    const real = path.join(leafOf(), 'r');
    fs.mkdirSync(real, { recursive: true });
    h.git(real, 'init', '-q', '-b', 'main');
    const d = path.join(leafOf(), 'sticky', 'r');
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(real, '.git'), path.join(d, '.git'));
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('1');
    expect(a.why).toContain('symbolic link');
  });
});
