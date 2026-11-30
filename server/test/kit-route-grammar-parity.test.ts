// Kit W2 PR B, Task 2 (plan 2026-11-30-kit-w2-live-arm.md; D-9193): ccd's check of the route field `kit` is the grammar
// `parseKitRoute` reads, not a shape alone. One table of values goes through both: the server's parser (null or not) and ccd's
// own `_route_valid kit` (the check the `ws-add --route kit=…` mint dies on before any side effect, `ccd-kit-route.test.ts`),
// and the two verdicts must be equal for every row. A hand-composed value that ccd took and the server read as malformed was
// the defect: unsorted or repeated entries, no `ccrc=builtin`, a role outside FLEET_ROLES. Fixture HOME only; one sourced ccd.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { parseKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { KIT_ROUTE_MAX_BYTES, type KitEntry } from '../../shared/kit.js';

let h: CcdHarness;
beforeAll(() => { h = makeCcdHarness('ccrc-kit-grammar-parity-'); });
afterAll(() => { h.cleanup(); });

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const D = kitDigestOf([CCRC]);
const PKG = 'pkg-a@market-a=1.2.0';
const route = (list: string, o: { tag?: string; mode?: string; role?: string; digest?: string } = {}): string =>
  `${o.tag ?? 'v1'}:${o.mode ?? 'shadow'}:${o.role ?? 'reviewer'}:${o.digest ?? D}:${list}`;
const BASE = 'ccrc=builtin';
// A list padded with entries of the grammar, in order, to land the whole value on exactly `n` bytes.
const padTo = (n: number): string => {
  let list = BASE;
  // Whole entries (23 bytes with their comma) while 30 or more bytes remain, so the rest is 7 to 29 bytes ...
  for (let k = 0; n - route(list).length >= 30; k += 1) list += `,pkg-${String(k).padStart(3, '0')}@market-a=1.0.0`;
  // ... which one last entry (`,zz=` and a version of 3 to 25 chars) takes up exactly.
  return route(`${list},zz=${'1'.repeat(n - route(list).length - 4)}`);
};

const ROWS: Array<[string, string]> = [
  ['valid minimal, ccrc=builtin only', route(BASE)],
  ['valid with two packages', route(`${BASE},${PKG},zz-pkg=2.0.0`)],
  ['valid, live mode', route(BASE, { mode: 'live' })],
  ['valid, worker role', route(BASE, { role: 'worker' })],
  ['unsorted entries', route(`${PKG},${BASE}`)],
  ['unsorted, package after a later name', route(`${BASE},zz-pkg=2.0.0,${PKG}`)],
  ['a duplicated name', route(`${BASE},${PKG},${PKG}`)],
  ['a duplicated name at another version', route(`${BASE},${PKG},pkg-a@market-a=1.3.0`)],
  ['no ccrc=builtin entry', route(PKG)],
  ['ccrc at another version', route('ccrc=1.0.0')],
  ['exactly 1024 bytes, valid', padTo(KIT_ROUTE_MAX_BYTES)],
  ['1025 bytes, every entry of the grammar', padTo(KIT_ROUTE_MAX_BYTES + 1)],
  ['name of 96 chars', route(`${BASE},${'d'.repeat(96)}=1`)],
  ['name of 97 chars', route(`${BASE},${'d'.repeat(97)}=1`)],
  ['version of 64 chars', route(`${BASE},pkg-a=${'1'.repeat(64)}`)],
  ['version of 65 chars', route(`${BASE},pkg-a=${'1'.repeat(65)}`)],
  ['name with every allowed punctuation', route(`${BASE},d._@-0=1`)],
  ['byte order: a hyphen before a dot', route(`${BASE},d-b=1,d.b=1`)],
  ['byte order: a dot before a hyphen', route(`${BASE},d.b=1,d-b=1`)],
  ['byte order: a prefix before its longer name', route(`${BASE},d=1,d-b=1`)],
  ['byte order: a longer name before its prefix', route(`${BASE},d-b=1,d=1`)],
  ['a name of two dots, sorted before ccrc', route(`..=1,${BASE}`)],
  ['a name of one dot, sorted before ccrc', route(`.=1,${BASE}`)],
  ['a version of two dots', route(`${BASE},pkg=..`)],
  ['a version of one dot', route(`${BASE},pkg=.`)],
  ['a name of three dots is a name', route(`...=1,${BASE}`)],
  ['a version of three dots is a version', route(`${BASE},pkg=...`)],
  ['a version holding two dots inside', route(`${BASE},pkg=a..b`)],
  ['name with an uppercase letter', route(`${BASE},Pkg-a=1`)],
  ['name with a plus', route(`${BASE},pkg+a=1`)],
  ['version with every allowed punctuation', route(`${BASE},pkg-a=A._+-9`)],
  ['version with an at sign', route(`${BASE},pkg-a=1@2`)],
  ['an empty name', route(`${BASE},=1`)],
  ['an empty version', route(`${BASE},pkg-a=`)],
  ['an entry with no equals sign', route(`${BASE},pkg-a`)],
  ['an entry with two equals signs', route(`${BASE},pkg-a=1=2`)],
  ['a wrong version tag (v2)', route(BASE, { tag: 'v2' })],
  ['an unknown mode', route(BASE, { mode: 'dark' })],
  ['a role outside FLEET_ROLES, of the right shape', route(BASE, { role: 'janitor' })],
  ['an uppercase role', route(BASE, { role: 'Reviewer' })],
  ['a 63-hex digest', route(BASE, { digest: D.slice(0, 63) })],
  ['a 65-hex digest', route(BASE, { digest: `${D}0` })],
  ['an uppercase hex digest', route(BASE, { digest: D.toUpperCase() })],
  ['an empty entry list', route('')],
  ['a trailing comma', route(`${BASE},`)],
  ['a leading comma', route(`,${BASE}`)],
  ['a doubled comma', route(`${BASE},,${PKG}`)],
  ['too few fields', `v1:shadow:reviewer:${D}`],
  ['an extra field', `${route(BASE)}:x`],
];

// One ccd process answers every row: the values go in as a file, read back line by line, each through `_route_valid kit`.
const ccdVerdicts = (values: readonly string[]): boolean[] => {
  const file = `${h.home}/values.txt`;
  fs.writeFileSync(file, `${values.join('\n')}\n`);
  const out = h.sh(`while IFS= read -r v; do _route_valid kit "$v"; echo "$?"; done < '${file}'`, { LC_ALL: 'en_US.utf8' });   // a non-C collation: the check pins its own
  return out.split('\n').filter((l) => l !== '').map((l) => {
    if (l !== '0' && l !== '1') throw new Error(`_route_valid answered ${l}: neither accepted nor refused`);
    return l === '0';
  });
};

describe('ccd and parseKitRoute: one grammar for the route field kit', () => {
  it('has at least 24 rows, and both verdicts appear', () => {
    expect(ROWS.length).toBeGreaterThanOrEqual(24);
    expect(ROWS.some(([, v]) => parseKitRoute(v) !== null)).toBe(true);
    expect(ROWS.some(([, v]) => parseKitRoute(v) === null)).toBe(true);
  });

  it('the padded rows are the lengths they claim', () => {
    expect(padTo(KIT_ROUTE_MAX_BYTES).length).toBe(KIT_ROUTE_MAX_BYTES);
    expect(padTo(KIT_ROUTE_MAX_BYTES + 1).length).toBe(KIT_ROUTE_MAX_BYTES + 1);
  });

  it('a name or a version of `.` or `..` is refused by both, and a run of three dots or a dot pair inside is accepted by both (a plugin directory is built from them)', () => {
    const labelled = (re: RegExp): Array<[string, string]> => ROWS.filter(([l]) => re.test(l));
    const refused = labelled(/^a (name|version) of (one|two) dots?/);
    const accepted = labelled(/^a (name|version) of three dots|holding two dots inside/);
    expect(refused).toHaveLength(4);
    expect(accepted).toHaveLength(3);
    const verdicts = ccdVerdicts([...refused, ...accepted].map(([, v]) => v));
    expect(verdicts).toEqual([false, false, false, false, true, true, true]);
    expect([...refused, ...accepted].map(([, v]) => parseKitRoute(v) !== null)).toEqual(verdicts);
  });

  it('every row: ccd accepts exactly what the parser reads', () => {
    const verdicts = ccdVerdicts(ROWS.map(([, v]) => v));
    expect(verdicts).toHaveLength(ROWS.length);
    const rows = ROWS.map(([label, v], k) => ({ label, parser: parseKitRoute(v) !== null, ccd: verdicts[k]! }));
    expect(rows.filter((r) => r.parser !== r.ccd)).toEqual([]);
  });
});
