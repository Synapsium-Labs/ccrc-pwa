// times.mjs merge <dir> <out-file> — merges the one-command legs' install times into one file (effortless install
// wave 11, call 5008, D-9450).
//
// What it does: reads every `install-times-*.json` under <dir> (the directory itself and one level below it, which is
// how download-artifact lays out per-artifact folders), checks each is exactly the four keys
// `{"platform": string, "seconds": number, "shaped": boolean, "bytes": integer >= 0}`, and writes <out-file> as a JSON
// array sorted by platform, one object per platform.
//
// Who calls it: install-e2e.yml's `times` job; release-stable.yml uploads its output to the release it promotes as
// install-times.json.
//
// What it refuses (exit 1, one line naming the file): an unreadable or non-JSON file, an extra or missing key, a wrong
// type, a negative or fractional `bytes`, and two files for one platform. With no file at all (or no directory) it
// writes nothing, says so, and exits 0: a red leg's times may simply be missing, and the legs' own results are what
// gate.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const KEYS = ['bytes', 'platform', 'seconds', 'shaped'];
const NAME = /^install-times-.+\.json$/;

class Refusal extends Error {}

/** Every matching file in `dir` and in its direct subdirectories, sorted by path. A missing `dir` has none. */
export function findTimeFiles(dir) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw new Refusal(`times.mjs: cannot read ${dir}: ${error.message}`);
  }
  const found = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && NAME.test(entry.name)) found.push(full);
    else if (entry.isDirectory()) {
      let inners;
      try { inners = readdirSync(full, { withFileTypes: true }); } catch (error) {
        throw new Refusal(`times.mjs: cannot read ${full}: ${error.message}`);
      }
      for (const inner of inners) {
        if (inner.isFile() && NAME.test(inner.name)) found.push(path.join(full, inner.name));
      }
    }
  }
  return found.sort();
}

/** One file's record, or a Refusal naming the file and what is wrong with it. */
export function readRecord(file) {
  let value;
  try { value = JSON.parse(readFileSync(file, 'utf8')); } catch (error) {
    throw new Refusal(`times.mjs: ${file} is not readable JSON: ${error.message}`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Refusal(`times.mjs: ${file} is not a JSON object`);
  }
  const keys = Object.keys(value).sort();
  if (keys.join(',') !== KEYS.join(',')) {
    throw new Refusal(`times.mjs: ${file} has the keys [${keys.join(', ')}], expected exactly [${KEYS.join(', ')}]`);
  }
  if (typeof value.platform !== 'string' || value.platform === '') throw new Refusal(`times.mjs: ${file}: platform must be a non-empty string`);
  if (typeof value.seconds !== 'number' || !Number.isFinite(value.seconds) || value.seconds < 0) throw new Refusal(`times.mjs: ${file}: seconds must be a finite number >= 0`);
  if (typeof value.shaped !== 'boolean') throw new Refusal(`times.mjs: ${file}: shaped must be a boolean`);
  if (typeof value.bytes !== 'number' || !Number.isInteger(value.bytes) || value.bytes < 0) throw new Refusal(`times.mjs: ${file}: bytes must be an integer >= 0`);
  return { platform: value.platform, seconds: value.seconds, shaped: value.shaped, bytes: value.bytes };
}

/** The merged array for `dir`, or null when it holds no file. */
export function merge(dir) {
  const files = findTimeFiles(dir);
  if (files.length === 0) return null;
  const seen = new Map();
  for (const file of files) {
    const record = readRecord(file);
    const first = seen.get(record.platform);
    if (first !== undefined) throw new Refusal(`times.mjs: ${file} repeats the platform ${record.platform}, already in ${first.file}`);
    seen.set(record.platform, { file, record });
  }
  return [...seen.values()].map((entry) => entry.record).sort((a, b) => (a.platform < b.platform ? -1 : a.platform > b.platform ? 1 : 0));
}

function main(argv) {
  if (argv[0] !== 'merge' || argv.length !== 3) {
    console.error('usage: node times.mjs merge <dir> <out-file>');
    return 2;
  }
  try {
    const merged = merge(argv[1]);
    if (merged === null) {
      console.log(`times.mjs: no install-times-*.json under ${argv[1]}; nothing written`);
      return 0;
    }
    if (!statSync(path.dirname(path.resolve(argv[2])), { throwIfNoEntry: false })) mkdirSync(path.dirname(path.resolve(argv[2])), { recursive: true });
    writeFileSync(argv[2], `${JSON.stringify(merged, null, 2)}\n`);
    console.log(`times.mjs: wrote ${merged.length} platform(s) to ${argv[2]}`);
    return 0;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(error.message);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
