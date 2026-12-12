// Linear-hierarchy wave 8 (the one attached-issues capture, #3123): the durable record that the capture was taken. ONE file in
// the ccrc home, `linking-attached-capture.json` (0600), and this module is its one writer. A file, not a `coord.db` table: the
// record is one row written at most twice in the life of a box, so a table would cost a schema migration for nothing, and the
// file's exclusive create (`wx`) is the once-only lock itself (two calls racing both read "absent"; only one creates the file).
//
// Its two writes, in order: `reserveCapture` creates the file as `{state:'taking', at, projectKey}` BEFORE Linear is asked, so a
// second call, a crash mid-capture and a restart all read a capture as taken; `completeCapture` replaces it with
// `{state:'taken', at, projectKey, capture}`, the capture already scrubbed by the door, through the box-token module's atomic
// writer (`writeValueFileAtomic`: a 0600 temp file, fsynced, renamed over the record, the directory fsynced, the temp removed on a
// failure). Nothing here scrubs, and nothing unscrubbed is ever handed to it. A failed completion leaves the `taking` record: still
// taken. The project is kept as `projectKey` (`captureProjectKey`, a digest), never its name: the once-only rule compares the
// caller's key with it, and no real value is in the record.
//
// Known limit, accepted (review 5751's F14): the `wx` create is not fsynced. A process crash cannot lose it (the file is written
// before Linear is asked), and a record left empty or torn reads `unreadable`, which refuses `unavailable`: never a second capture
// over it. A power loss of the box while the capture is being taken can lose the create itself; the record then reads `absent`
// and the box allows the capture once more. Once completed, the record is fsynced.
//
// L3 ADAPTER: file I/O only, no decision (`captureOnceVerdict`, `attachedCapturePolicy.ts`, reads what `readCapture` answers).
// It never throws: a failure is a word.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AttachedCapture } from '../../../shared/linking.js';
import { valueDigestHex, writeValueFileAtomic } from '../token/files.js';
import type { CaptureRecordRead } from './attachedCapturePolicy.js';

/** The record's file name, in the ccrc home. */
export const ATTACHED_CAPTURE_FILE = 'linking-attached-capture.json';
const MODE = 0o600;
const KEY_RE = /^[0-9a-f]{64}$/;

const fileOf = (ccrcDir: string): string => path.join(ccrcDir, ATTACHED_CAPTURE_FILE);
const errCode = (e: unknown): string => (typeof e === 'object' && e !== null && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : 'error');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The digest the record keeps in place of the project's name: what the once-only rule compares, and nothing a reader of the
 *  record can take for the name itself. */
export const captureProjectKey = (project: string): string => valueDigestHex(`linking-attached-capture\0${project}`);

/** The record, read: absent told apart from a file it cannot read or parse (never folded to absent, which would allow a second
 *  capture). A `taken` record's capture is the door's own scrubbed answer; only its head is checked here. */
export async function readCapture(ccrcDir: string): Promise<CaptureRecordRead> {
  let text: string;
  try {
    text = await readFile(fileOf(ccrcDir), 'utf8');
  } catch (e) {
    return errCode(e) === 'ENOENT' ? { kind: 'absent' } : { kind: 'unreadable', detail: `the capture record could not be read (${errCode(e)})` };
  }
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { kind: 'unreadable', detail: 'the capture record is not JSON' }; }
  if (!isObj(v) || typeof v['at'] !== 'number' || typeof v['projectKey'] !== 'string' || !KEY_RE.test(v['projectKey'])) {
    return { kind: 'unreadable', detail: 'the capture record has no head' };
  }
  if (v['state'] === 'taking') return { kind: 'taking', at: v['at'], projectKey: v['projectKey'] };
  if (v['state'] === 'taken' && isObj(v['capture'])) return { kind: 'taken', at: v['at'], projectKey: v['projectKey'], capture: v['capture'] as unknown as AttachedCapture };
  return { kind: 'unreadable', detail: 'the capture record names no state' };
}

/** Creates the record as `taking`, exclusively: `reserved`, `taken` when a record already exists (a racing call won), or `failed`. */
export async function reserveCapture(ccrcDir: string, head: { projectKey: string; at: number }):
  Promise<'reserved' | 'taken' | { failed: string }> {
  try {
    await writeFile(fileOf(ccrcDir), `${JSON.stringify({ state: 'taking', at: head.at, projectKey: head.projectKey })}\n`, { mode: MODE, flag: 'wx' });
    return 'reserved';
  } catch (e) {
    return errCode(e) === 'EEXIST' ? 'taken' : { failed: errCode(e) };
  }
}

/** Replaces the `taking` record with the finished one (the scrubbed capture): `written`, or `failed`, when the `taking` record
 *  stays, or (the directory's fsync after the rename failed) the record was replaced but its durability is unproven: either way
 *  the answer says not stored, and the caller's copy is the one to keep. */
export async function completeCapture(ccrcDir: string, projectKey: string, capture: AttachedCapture): Promise<'written' | { failed: string }> {
  try {
    await writeValueFileAtomic(fileOf(ccrcDir), `${JSON.stringify({ state: 'taken', at: capture.at, projectKey, capture })}\n`);
    return 'written';
  } catch (e) {
    return { failed: errCode(e) };
  }
}
