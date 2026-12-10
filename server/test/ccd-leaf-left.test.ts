// Temp-root cleanup spec 2026-12-02 §4.5: a removal that fails on what this uid does not own (root-owned files a
// container wrote into a bind-mounted temp folder) says how much is left, whose it is and how big, so the kept slot is
// shown once with its count, owner and size. ccd cannot make a file another uid owns in a fixture, so the helper is asked
// with a uid that owns nothing here, and the call site is reached through `find` and `rm` stubs, shell FUNCTIONS that
// shadow the binaries for that one call. FIXTURE HOME ONLY.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-leaf-left-'); });
afterEach(() => { h.cleanup(); });

const ID = 'demo-dry-cove';
const ME = String(process.getuid?.() ?? 0);
/** A uid no fixture file has: every entry under the leaf reads as another uid's to the helper. Below 2^31: GNU findutils
 *  4.9 refuses `-user 4294967294` ("Numerical result out of range"), so the helper's `find` answered nothing there. */
const NOBODY = '2147483646';
const leafOf = (): string => path.join(h.home, 'root', ID);
const plant = (): void => {
  fs.mkdirSync(path.join(leafOf(), '__pycache__'), { recursive: true });
  fs.writeFileSync(path.join(leafOf(), '__pycache__', 'a.pyc'), 'x'.repeat(4096));
  fs.writeFileSync(path.join(leafOf(), 'b'), 'b');
};

describe('_ws_leaf_left', () => {
  it('names the count of what the uid does not own, the first entry’s owner, and the size', () => {
    plant();
    const out = h.sh(`_ws_leaf_left "${leafOf()}" ${NOBODY}`);
    // The leaf itself, `__pycache__`, `a.pyc` and `b`: four entries, none the fake uid's.
    expect(out).toMatch(new RegExp(`^, leaving 4 entries uid ${NOBODY} does not own \\(the first owned by uid ${ME}\\), [0-9]+ KiB in all$`));
  }, 60_000);

  it('says nothing when the uid owns everything left', () => {
    plant();
    expect(h.sh(`_ws_leaf_left "${leafOf()}" ${ME}`)).toBe('');
  }, 60_000);
});

describe('_ws_leaf_remove carries it when rm fails', () => {
  it('an rm that fails leaves its reason with what is left, whose and how big: UNMEASURED, the tree kept', () => {
    plant();
    const left = path.join(leafOf(), 'b');
    // `find` answers one path for the helper's `! -user` question (an entry another uid owns, as the box measured), and
    // runs as itself for every other question; `rm` of the tree fails as it does on root-owned files.
    const pre = `find() { if [[ " $* " == *" ! -user "* ]]; then printf '%s\\n' "${left}"; return 0; fi; command find "$@"; };`
      + ` rm() { if [[ "$1" == -rf* ]]; then echo "rm: cannot remove '${left}': Permission denied" >&2; return 1; fi; command rm "$@"; };`;
    const [rc = '', why = ''] = h.sh(`${pre} _ws_leaf_remove "${path.join(h.home, 'root')}" "${ID}"; rc=$?;`
      + ' printf \'%s\\x1f%s\' "$rc" "$_WS_LEAF_WHY"').split('\x1f');
    expect(rc, why).toBe('2');
    expect(why).toContain('Permission denied');
    expect(why).toMatch(new RegExp(`, leaving 1 entry uid ${ME} does not own \\(the first owned by uid ${ME}\\), [0-9]+ KiB in all$`));
    expect(fs.existsSync(left)).toBe(true);
  }, 60_000);
});
