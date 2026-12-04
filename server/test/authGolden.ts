// Wave 204 (ticket auth-readers-one-reader): "a box in order prints byte for byte what main printed" (the coordinator's
// condition). A transcript, the fixture home normalised, against a file recorded from main's `ccd/ccrc` and
// `ccd/ccrc-doctor-checks` at e81212c826 over the same fixture, except the four `install-*.txt` files: the rebrand's
// phase 3 (C2.4 PR B) moved their gate line's command from `ccrc` to `overlord`, edited by hand and not recorded again,
// because an install that places the second names names them after its spine. To record again, run the row with
// CCRC_AUTH_GOLDEN_RECORD=1 against the code whose output is the reference, and say so in the PR. A transcript holds only
// what the tool prints (the auth lines, the gate line, passwd's note), never a passphrase, a hash or a file's contents.
// `ccrc-auth.test.ts` uses it for the `ccrc auth` verb, putting its port token in first.
import { expect } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const GOLDEN_DIR = join(here, 'fixtures', 'auth-in-order');

/** The fixture home becomes `<home>`, CRLF becomes LF, a line's trailing blanks go (a prompt ends in one, and the file
 *  tools that write a fixture trim them), and a trailing newline ends the text. */
export const normalGolden = (home: string, out: string): string => {
  const t = out.replace(/\r\n/g, '\n').split(home).join('<home>').replace(/[ \t]+$/gm, '');
  return t.endsWith('\n') ? t : `${t}\n`;
};

export function golden(name: string, home: string, out: string): void {
  const f = join(GOLDEN_DIR, `${name}.txt`);
  const got = normalGolden(home, out);
  if (process.env['CCRC_AUTH_GOLDEN_RECORD'] === '1') { mkdirSync(GOLDEN_DIR, { recursive: true }); writeFileSync(f, got); return; }
  expect(got).toBe(readFileSync(f, 'utf8'));
}
