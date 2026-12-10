// The manual: the README's full text, moved unchanged to `docs/manual/README.md` (spec 2026-12-09-readme-rewrite-design.md
// §2.1). An agent test that pins manual content reads it through this file, so the next move is a one-line change here.
//
// One helper per package, legitimately different: a package's tests cannot import another package's tests, and
// `shared/` is shipped L0 code that a test path does not belong in. `server/test/manualText.ts` is the one the
// readers' guard (`server/test/manual-readers.test.ts`) reads.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The manual's repository-relative path. */
export const MANUAL_PATH = 'docs/manual/README.md';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The manual's text, read fresh on each call. */
export function readManual(): string {
  return readFileSync(path.join(REPO, MANUAL_PATH), 'utf8');
}
