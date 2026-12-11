// Temp-root cleanup spec 2026-12-02 §7: `ws-audit --collect` names a leaf only the relaxed checkout rule (classes D and E)
// released, `"newClass":true` at the top of its document, so the server's half of the stop can hold it. The key is absent
// otherwise, and while the box latch stands D and E refuse as before, so it never appears then. The document's printer is
// asked directly (any platform); the audit end to end is Linux only, as every collector audit is. FIXTURE HOME ONLY.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { AGED, COL_ID, collectAudit, makeOrphan, regDir, verdictOf } from './collectFixture.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-collect-newclass-'); });
afterEach(() => { h.cleanup(); });

const LINUX = process.platform === 'linux';
const TOKEN = 'a'.repeat(64);
const printed = (pre: string): Record<string, unknown> => JSON.parse(h.sh(
  `_ws_collect_reset; ${pre} REAP_VERDICT=collectable; REAP_TOKEN=${TOKEN}; _ws_collect_audit_doc ${COL_ID}`)) as Record<string, unknown>;

describe('_ws_collect_audit_doc', () => {
  it('prints newClass only when the evaluation set it, and a reset clears it', () => {
    expect(printed('_WS_COLLECT_NEWCLASS=1;')['newClass']).toBe(true);
    expect(printed('')).not.toHaveProperty('newClass');
    expect(printed('_WS_COLLECT_NEWCLASS=1; _ws_collect_reset;')).not.toHaveProperty('newClass');
  }, 60_000);
});

describe.skipIf(!LINUX)('ws-audit --collect, end to end', () => {
  /** A class D fixture: a relative `gitdir:` naming a place that does not exist, no `..` in it. */
  const plantD = (leaf: string): void => {
    fs.mkdirSync(path.join(leaf, 'fixture', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(leaf, 'fixture', 'pkg', '.git'), 'gitdir: elsewhere\n');
  };

  it('a leaf only class D releases is collectable with newClass; a plain leaf has no key', () => {
    const { leaf } = makeOrphan(h);
    const plain = collectAudit(h, { pre: AGED });
    expect(verdictOf(plain), plain.stderr).toBe('collectable');
    expect(plain.doc).not.toHaveProperty('newClass');
    plantD(leaf);
    const a = collectAudit(h, { pre: AGED });
    expect(verdictOf(a), a.stderr).toBe('collectable');
    expect(a.doc!['newClass']).toBe(true);
  }, 60_000);

  it('while the box latch stands the same leaf refuses as before, with no key', () => {
    const { leaf } = makeOrphan(h);
    plantD(leaf);
    fs.writeFileSync(path.join(regDir(h), 'leaf-newclass-stop'), '1 x\n');
    const a = collectAudit(h, { pre: AGED });
    expect(verdictOf(a)).toBe('containment-unproven');
    expect(a.doc).not.toHaveProperty('newClass');
  }, 60_000);
});
