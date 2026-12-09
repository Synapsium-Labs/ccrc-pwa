// The manual: the README's full text, moved unchanged to `docs/manual/README.md` (spec 2026-12-09-readme-rewrite-design.md
// §2.1). A server test that pins manual content reads it through this file, so the next move is a one-line change here.
// The root README.md is the front page; a test that pins the front page reads it by name and is listed in
// `manual-readers.test.ts`'s FRONT_PAGE_READERS.
//
// One helper per package, legitimately different: a package's tests cannot import another package's tests, and
// `shared/` is shipped L0 code that a test path does not belong in. `pwa/test/manualText.ts` and
// `agent/test/manualText.ts` are the other two.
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
