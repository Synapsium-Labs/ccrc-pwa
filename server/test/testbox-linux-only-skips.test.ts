// The census of the server test cases that skip on a Mac because they run the test box's programs, which are Linux by design
// (issue #3607): the test box admin verb answers unsupported-os off Linux (ccd/ccrc-testbox-admin's "LINUX ONLY" header), and
// the programs it sends run on the test box, whose preflight needs systemd, nftables and XFS (connect spec 2026-11-07 section
// 2.4). Such a case is spelled `itLinuxOnly('test-box')`, and a block whose every case is one `describeLinuxOnly('test-box')`
// (platformFixtures.ts); each names that reason in its title.
//
// This file counts every such call, by file, and pins the counts: a new skip, a skip moved or a skip removed changes a count
// and goes red here, so it is seen and its reason is read in review. The history store's skips have their own census, the
// history spec's O24 rule in history-sweep.test.ts; this one counts the test box's only.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeOnly } from './sourceScan.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SELF = path.basename(fileURLToPath(import.meta.url));
const CALL = /\b(?:it|describe)LinuxOnly\('test-box'[,)]/g;

/** Every `.ts` file under server/test, by its path relative to it, fixtures and this file aside. */
function testFiles(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel === '' ? e.name : `${rel}/${e.name}`;
    if (e.isDirectory()) { if (e.name !== 'fixtures' && e.name !== 'node_modules') out.push(...testFiles(path.join(dir, e.name), r)); }
    else if (e.isFile() && e.name.endsWith('.ts') && r !== SELF) out.push(r);
  }
  return out.sort();
}

/** The test box skips in one text: code only, so a sentence that names a skip is no skip. */
const countSkips = (text: string): number => [...codeOnly(text).matchAll(CALL)].length;

describe('the test box\'s Linux-only skips, counted (issue #3607)', () => {
  it('every case that skips on a Mac because it runs a test box program is here, by file; a new one changes a count', () => {
    const by: Record<string, number> = {};
    for (const f of testFiles(HERE)) {
      const n = countSkips(fs.readFileSync(path.join(HERE, f), 'utf8'));
      if (n > 0) by[f] = n;
    }
    expect(by).toEqual({
      'testbox-admin-acts.test.ts': 11,
      'testbox-admin-connect-retry.test.ts': 1,
      'testbox-admin-key-rotate.test.ts': 13,
      'testbox-admin-user-writes.test.ts': 15,
    });
  });

  it('CONTROL: the counter counts a case, a .each and a block, and not a comment, another reason or another helper', () => {
    const text = [
      "itLinuxOnly('test-box')('a', () => {});",
      "itLinuxOnly('test-box').each([1])('b %s', () => {});",
      "describeLinuxOnly('test-box', !HAS_KEYGEN)('e', () => {});",
      "// itLinuxOnly('test-box')('a comment', () => {});",
      "itLinuxOnly('another-reason')('c', () => {});",
      "itLinux('d', () => {});",
    ].join('\n');
    expect(countSkips(text)).toBe(3);
  });
});
