// Writes the worst-case page into a directory (interactive pages plan, Task LIB.8; AP-R's lab branch uses it): both forms of
// `worst-case-page.mjs`'s page, `worst-case.html` (every listed file, the memory filled) and `worst-case-plain.html` (no listed
// file, no memory), and the 64 sibling images both name, side by side. Nothing else is written, and nothing is removed.
//
// Run: `node pwa/browser/write-worst-case-page.mjs <directory>` (the directory must exist).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORST_CASE_PAGE_NAME, WORST_CASE_PLAIN_NAME, worstCaseAssets, worstCasePage } from './worst-case-page.mjs';

/** Writes the two pages and the assets into `dir`, and answers the file names written, the pages first. */
export function writeWorstCasePage(dir) {
  const written = [];
  const put = (name, data) => {
    writeFileSync(path.join(dir, name), data);
    written.push(name);
  };
  put(WORST_CASE_PAGE_NAME, worstCasePage());
  put(WORST_CASE_PLAIN_NAME, worstCasePage({ listed: false, seed: false }));
  for (const [name, bytes] of Object.entries(worstCaseAssets())) put(name, bytes);
  return written;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (dir === undefined) {
    process.stderr.write('usage: node write-worst-case-page.mjs <directory>\n');
    process.exit(2);
  }
  for (const name of writeWorstCasePage(dir)) process.stdout.write(`${name}\n`);
}
