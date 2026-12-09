// Which page a value belongs to, and whether it may be kept here (design
// `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §5.1 the page key, §5.2 to §5.4 and Figure 3 the checks,
// §6.5 the bar's count, §5.5 and §6.3 the focus check; plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`
// Task M2b.1). Ring L1: every decision of the walls view about memory is a pure function here, and nothing here touches a
// DOM, a network, a timer or a port, reads a clock or draws a random number. The view (L4) feeds each function what it
// measured (the tree read, the page's show answer, the anchor read, the memory read's status and body, the nonce it drew)
// and acts on the answer; it decides nothing itself.
//
// What lives here, one home each:
//   * the page key (`memoryTargetOf`): the view is `:default` for the default view and `refs/heads/<branch>` for a branch
//     view, built from the branch the read RESOLVED, so `?ref=default` (a branch) and `?ref=main` (the default branch's own
//     name) never meet the default view's row;
//   * the memory read's one mapper (`memoryReadOutcomeOf`): a status and a body become held, no row, folder gone, or one of
//     five unchecked words, and a read that carries the masker's notice is a failed read, so nothing masked is seeded;
//   * the anchor read the view must make (`anchorReadOf`), what its answer means (`anchorAnswerOf`), Figure 3's verdict
//     (`memoryPlaceOf`), the sentence a `no-memory-here` answer shows (`noMemoryHereWhy`), and whether an answered read still
//     answers for the page shown (`memoryAnswerStands`);
//   * the opening M2a's frame takes (`memoryOpeningOf`), the count, bytes and handle of the bar's line 1 (`keptOf`), and the
//     focus check with the batches the console itself sent (`knownAfterAnswer`, `focusVerdictOf`);
//   * the Settings card's list read (`pageMemoryListOf`) and each row's page address (`cardRowHref`), plan M2b.5.
// A failed read is never an empty page: `unchecked` answers `none`, and only `no-row` seeds revision 0, epoch 0.
import {
  DEFAULT_VIEW, branchView, pageMemoryUtf8Bytes,
  type PageMemoryList, type PageMemoryListRow, type PageMemoryPlace, type PageMemoryRead, type PageMemorySeed,
} from '../../../../shared/pageMemory';
import {
  DOC_SECTION_SLUGS, DOCS_FOLDER_LABEL_RE, docsPageUrl, isDocsBareRef, isDocsProject, isDocsRelPath,
  type DocPin, type DocSectionSlug, type DocsPageLocation, type DocsShowOk,
} from '../../../../shared/docs';
import { hasSecretMaskNotice } from '../../../../shared/docsTracker';
import { isCount, isRecord } from '../../lib/wire';
import { docsLocation } from '../docLinkTarget';
import type { DocsFileAnswer } from '../failures';
import { wordOf, type MemoryOpening, type PageMemoryTarget } from './memoryWire';
import type { MockupContext } from './ports';

type Leaf = DocsPageLocation & { kind: 'path' };
type HeldRead = Extract<PageMemoryRead, { held: true }>;
type NoRowRead = Extract<PageMemoryRead, { held: false }>;

/** Why a page keeps nothing here, one per row of design §5.3's table, in its order. */
export type NoMemoryWhy = 'outside-host' | 'earlier-off-view' | 'earlier-branch' | 'draft' | 'local-default'
  | 'default-changed' | 'unmeasured' | 'folder-gone';

/** Figure 3's answer: keep (a port), read-only (an earlier version) or none with the reason. */
export type MemoryPlaceVerdict =
  | { readonly kind: 'keep'; readonly target: PageMemoryTarget; readonly place: PageMemoryPlace }
  | { readonly kind: 'read-only'; readonly target: PageMemoryTarget }
  | { readonly kind: 'none'; readonly why: NoMemoryWhy };

/** The memory read's outcome, one arm per outcome, never a null that means both "no row yet" and "the read failed". `folder-gone`
 *  is the read's own `no-memory-here` word (the folder is no longer the one registered); its sentence is `noMemoryHereWhy`'s. */
export type MemoryReadOutcome =
  | { readonly kind: 'held'; readonly read: HeldRead }
  | { readonly kind: 'no-row'; readonly read: NoRowRead }
  | { readonly kind: 'folder-gone' }
  | { readonly kind: 'unchecked'; readonly why: 'expired' | 'folder-dark' | 'folder-unmeasured' | 'server-error' | 'no-answer' };

// ===== The page key (design §5.1) =====

/** The key of the page the walls view shows, or null when no key can be named safely. The default view needs a tree read
 *  resolved through a `default:` rung; a branch view needs the branch to have resolved as `local` or `origin` and is keyed by the
 *  resolved name, never the name as typed and never `origin/<b>`. An earlier version (`at`) keys its view's memory. */
export function memoryTargetOf(page: Leaf, context: MockupContext): PageMemoryTarget | null {
  const ref = context.tree.ref;
  let view: string;
  if (page.ref === null) {
    if (!ref.via.startsWith('default:')) return null;
    view = DEFAULT_VIEW;
  } else {
    if (ref.via !== 'local' && ref.via !== 'origin') return null;
    view = branchView(ref.name);
  }
  return { kind: 'project', project: page.project, view, section: page.section, path: page.path };
}

// ===== The memory read (design §6.2) =====

const refOrNull = (v: unknown): string | null | undefined => v === null || v === '' ? null : typeof v === 'string' ? v : undefined;

function roomOf(v: unknown): { page: number; project: number; box: number } | null {
  return isRecord(v) && isCount(v.page) && isCount(v.project) && isCount(v.box) ? { page: v.page, project: v.project, box: v.box } : null;
}

/** The read's two arms from a 200 body, or null when the body is not exactly the read's shape. */
function readOf(body: unknown): HeldRead | NoRowRead | null {
  if (!isRecord(body) || body.ok !== true) return null;
  const room = roomOf(body.room);
  if (room === null) return null;
  if (body.held === false) return { ok: true, held: false, room };
  if (body.held !== true) return null;
  const anchor = refOrNull(body.anchor);
  const defaultRef = refOrNull(body.defaultRef);
  if (!Array.isArray(body.values) || !isCount(body.revision) || !isCount(body.epoch) || typeof body.handle !== 'string') return null;
  if (anchor === undefined || defaultRef === undefined) return null;
  const values: { key: string; value: string; rev: number }[] = [];
  for (const row of body.values as unknown[]) {
    if (!isRecord(row) || typeof row.key !== 'string' || typeof row.value !== 'string' || !isCount(row.rev)) return null;
    values.push({ key: row.key, value: row.value, rev: row.rev });
  }
  return { ok: true, held: true, values, revision: body.revision, epoch: body.epoch, anchor, defaultRef, room, handle: body.handle };
}

/** THE one mapper from the memory read's status and body to its outcome. The word is `memoryWire`'s `wordOf`. A read that
 *  carries the masker's notice in a key or a value is a failed read ("a masked read is a failed read"): the notice would otherwise
 *  be seeded, and written back over the value it replaced. */
export function memoryReadOutcomeOf(status: number | null, body: unknown): MemoryReadOutcome {
  const word = wordOf(body);
  if (word === 'unauthenticated' || status === 401) return { kind: 'unchecked', why: 'expired' };
  if (word === 'auth-off') return { kind: 'unchecked', why: 'folder-dark' };
  if (word === 'folder-unmeasured') return { kind: 'unchecked', why: 'folder-unmeasured' };
  // Only the refusal word is the gone folder: a 409 with any other body is a server answer the console cannot read (fix round 1
  // of review 5332, F4).
  if (word === 'no-memory-here') return { kind: 'folder-gone' };
  if (status === null) return { kind: 'unchecked', why: 'no-answer' };
  if (status !== 200) return { kind: 'unchecked', why: 'server-error' };
  const read = readOf(body);
  if (read === null) return { kind: 'unchecked', why: 'server-error' };
  if (!read.held) return { kind: 'no-row', read };
  if (read.values.some((v) => hasSecretMaskNotice(v.key) || hasSecretMaskNotice(v.value))) return { kind: 'unchecked', why: 'server-error' };
  return { kind: 'held', read };
}

// ===== The checks (design §5.2, Figure 3) =====

/** The pin the view must read for the anchor check, or null when none is needed: a branch view whose row holds an anchor. The
 *  view reads it with the file loader, and `anchorAnswerOf` says what the loader's answer is. */
export function anchorReadOf(page: Leaf, context: MockupContext, memory: MemoryReadOutcome): DocPin | null {
  if (page.ref === null || memory.kind !== 'held' || memory.read.anchor === null) return null;
  return { kind: 'committed', commit: memory.read.anchor, servedRef: context.tree.ref.served, section: page.section, path: page.path };
}

/** The anchor check's measurement: the anchored commit's show answer; `pruned`, the loader's definite answer that the commit is not
 *  in this box's clone (design §5.3, "anchor commit can no longer be read (pruned)"); `unmeasured`, any other failure or no answer;
 *  null, no anchor read was needed. */
export type AnchorRead = DocsShowOk | 'pruned' | 'unmeasured' | null;

/** What the anchor read's loader answer means (fix round 1 of review 5332, F3). Only the loader's `unknown-commit` word is the pruned
 *  anchor, whose sentence is the earlier branch's with Clear; a read that failed in any other way, or brought no answer (the view
 *  passes `undefined` for a loader that threw or is absent), could not be checked, whose sentence carries Reload. */
export function anchorAnswerOf(file: DocsFileAnswer | undefined): Exclude<AnchorRead, null> {
  if (file === undefined) return 'unmeasured';
  if (file.s === 'ok') return file.value.show;
  if (file.s === 'failed' && file.body.failure === 'unknown-commit') return 'pruned';
  return 'unmeasured';
}

/** Which §5.3 sentence a `no-memory-here` answer shows (the read's, or the port's refusal of a batch), from the kind of the target the
 *  opening was built for (fix round 1 of review 5332, F4, ruled). A folder target: its folder is no longer in Settings. A project's
 *  default view: the store keeps a default view's memory only while the served default branch is the one it was kept on, so the
 *  default-changed sentence, with Clear. Any other target the walls view builds, or none: could not be checked, with Reload. */
export function noMemoryHereWhy(target: PageMemoryTarget | null): NoMemoryWhy {
  if (target === null) return 'unmeasured';
  if (target.kind === 'folder') return 'folder-gone';
  return target.view === DEFAULT_VIEW ? 'default-changed' : 'unmeasured';
}

/** Whether an answered read still answers for the page shown (fix round 1 of review 5332, F1; M2b review 2, carry 4): it was read
 *  for the target the page and context now name, while the tree read served a ref of the same NAME (`ref.served`, such as
 *  `refs/remotes/origin/main`). Any other answer is another page's, another view's, or one whose place came from another served
 *  ref (the default view's `defaultRef`, a branch view's side or its anchor read), and the view reads again.
 *  What it does not compare: the commit that name points at. A re-list that only moves the commit (a push to the branch, a
 *  fetch, a rebase) keeps the answer, so a page whose bytes are unchanged keeps its running frame and its port, and the anchor
 *  and the default ref are checked again at the next Run scripts or Reload. A branch place's `servedAt` is the commit read when
 *  the answer was taken. */
export function memoryAnswerStands(
  readFor: { readonly target: PageMemoryTarget | null; readonly served: string },
  page: Leaf, context: MockupContext,
): boolean {
  if (readFor.served !== context.tree.ref.served) return false;
  return sameTarget(readFor.target, memoryTargetOf(page, context));
}

/** Two targets are the same page key, field by field. */
export function sameTarget(a: PageMemoryTarget | null, b: PageMemoryTarget | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === 'project' && b.kind === 'project') {
    return a.project === b.project && a.view === b.view && a.section === b.section && a.path === b.path;
  }
  if (a.kind === 'folder' && b.kind === 'folder') return a.label === b.label && a.section === b.section && a.path === b.path;
  return false;
}

type ViewCheck = { readonly ok: true; readonly place: PageMemoryPlace } | { readonly ok: false; readonly why: NoMemoryWhy };

/** The view's own check, Figure 3 below the earlier-version box. `draftRule` is off for an earlier version, which is committed. */
function viewCheck(
  page: Leaf, context: MockupContext, anchorRead: AnchorRead, memory: MemoryReadOutcome, draftRule: boolean,
): ViewCheck {
  const ref = context.tree.ref;
  const row = memory.kind === 'held' ? memory.read : null;
  if (page.ref === null) {
    if (ref.via === 'default:local-main' || ref.via === 'default:local-master') return { ok: false, why: 'local-default' };
    if (ref.via !== 'default:origin-head' && ref.via !== 'default:origin-main' && ref.via !== 'default:origin-master') {
      return { ok: false, why: 'unmeasured' };
    }
    if (row !== null && row.defaultRef !== null && row.defaultRef !== ref.served) return { ok: false, why: 'default-changed' };
    return { ok: true, place: { kind: 'default', servedRef: ref.served, servedVia: ref.via } };
  }
  const pin = context.pin;
  const servedAt = pin.kind === 'committed' ? { servedAt: pin.commit } : {};
  if (row === null || row.anchor === null) {
    if (draftRule && pin.kind === 'draft') return { ok: false, why: 'draft' };
    return { ok: true, place: { kind: 'branch', ...servedAt } };
  }
  if (anchorRead === 'pruned') return { ok: false, why: 'earlier-branch' };
  if (anchorRead === null || anchorRead === 'unmeasured') return { ok: false, why: 'unmeasured' };
  if (anchorRead.onRef === 'not-contained') return { ok: false, why: 'earlier-branch' };
  if (anchorRead.onRef !== 'contains') return { ok: false, why: 'unmeasured' };
  return { ok: true, place: { kind: 'branch', ...servedAt } };
}

/** Figure 3: where this page's memory stands, from what the view measured. The order is the design's: an outside host loaded
 *  first, then a failed or gone read, then the key, then an earlier version, then the view's own check. */
export function memoryPlaceOf(
  page: Leaf, context: MockupContext,
  reads: { readonly show: DocsShowOk | null; readonly anchorRead: AnchorRead },
  memory: MemoryReadOutcome, outsideHostLoaded: boolean,
): MemoryPlaceVerdict {
  if (outsideHostLoaded) return { kind: 'none', why: 'outside-host' };
  const target = memoryTargetOf(page, context);
  if (memory.kind === 'folder-gone') return { kind: 'none', why: noMemoryHereWhy(target) };
  if (memory.kind === 'unchecked') return { kind: 'none', why: 'unmeasured' };
  if (target === null) return { kind: 'none', why: 'unmeasured' };
  const earlier = page.at !== null;
  if (earlier) {
    const onRef = reads.show?.onRef;
    if (onRef === 'not-contained') return { kind: 'none', why: 'earlier-off-view' };
    if (onRef !== 'contains') return { kind: 'none', why: 'unmeasured' };
  }
  const check = viewCheck(page, context, reads.anchorRead, memory, !earlier);
  if (!check.ok) {
    return { kind: 'none', why: earlier && check.why !== 'unmeasured' ? 'earlier-off-view' : check.why };
  }
  return earlier ? { kind: 'read-only', target } : { kind: 'keep', target, place: check.place };
}

// ===== The opening, the bar's count, the focus check =====

function seedOf(memory: MemoryReadOutcome, nonce: string): PageMemorySeed {
  if (memory.kind !== 'held') return { nonce, epoch: 0, revision: 0, values: [] };
  const r = memory.read;
  return { nonce, epoch: r.epoch, revision: r.revision, values: r.values.map((v) => [v.key, v.value, v.rev] as const) };
}

/** The opening M2a's frame takes: a seed from a held read, an empty one (revision 0, epoch 0) from `no-row`, none for `none`. */
export function memoryOpeningOf(verdict: MemoryPlaceVerdict, memory: MemoryReadOutcome, nonce: string): MemoryOpening {
  if (verdict.kind === 'none') return { mode: 'none' };
  const seed = seedOf(memory, nonce);
  if (verdict.kind === 'read-only') return { mode: 'read-only', seed };
  return { mode: 'keep', target: verdict.target, place: verdict.place, seed };
}

/** The bar's line 1: how many things the page keeps, their bytes (key and value in UTF-8, design §4.2 "One page") and the
 *  handle Clear posts. */
export function keptOf(memory: MemoryReadOutcome): { readonly count: number; readonly bytes: number; readonly handle: string | null } {
  if (memory.kind !== 'held') return { count: 0, bytes: 0, handle: null };
  let bytes = 0;
  for (const v of memory.read.values) bytes += pageMemoryUtf8Bytes(v.key) + pageMemoryUtf8Bytes(v.value);
  return { count: memory.read.values.length, bytes, handle: memory.read.handle };
}

/** What the console knows of a page's memory: the revision and epoch it last saw. */
export interface Known { readonly revision: number; readonly epoch: number }

/** After a batch's answer: the revision becomes the answer's, and it is "elsewhere" when the answer's `prev` is not what was known
 *  (another device wrote between). The console's own batches do not trip it. */
export function knownAfterAnswer(known: Known, a: { readonly prev: number; readonly revision: number }): { readonly known: Known; readonly elsewhere: boolean } {
  return { known: { revision: a.revision, epoch: known.epoch }, elsewhere: a.prev !== known.revision };
}

/** The focus check's verdict from the revision door's status and body: `same`, `moved` (either number differs), or `unchecked`
 *  (anything else, which shows nothing). */
export function focusVerdictOf(known: Known, status: number | null, body: unknown): 'same' | 'moved' | 'unchecked' {
  if (status !== 200 || !isRecord(body) || body.ok !== true || !isCount(body.revision) || !isCount(body.epoch)) return 'unchecked';
  return body.revision === known.revision && body.epoch === known.epoch ? 'same' : 'moved';
}

// ===== §6.5: the Settings card's list and each row's page =====

const isStr = (v: unknown): v is string => typeof v === 'string';
/** A branch view's prefix, from the one spelling of a branch view. */
const BRANCH_VIEW_PREFIX = branchView('');

/** One row of the list, carrying on only the fields the card draws, or null when it is not a row of the list's shape (a row with
 *  neither a project nor a label is no page of the card's list). */
function listRowOf(v: unknown): PageMemoryListRow | null {
  if (!isRecord(v)) return null;
  if (!isStr(v.handle) || !isStr(v.view) || !isStr(v.section) || !isStr(v.path) || !isCount(v.keys) || !isCount(v.bytes)) return null;
  if (!(v.savedAt === null || isCount(v.savedAt))) return null;
  if (v.project !== undefined && !isStr(v.project)) return null;
  if (v.label !== undefined && !isStr(v.label)) return null;
  if (v.earlierFolder !== undefined && typeof v.earlierFolder !== 'boolean') return null;
  if (v.project === undefined && v.label === undefined) return null;
  return {
    handle: v.handle, view: v.view, section: v.section, path: v.path, keys: v.keys, bytes: v.bytes, savedAt: v.savedAt as number | null,
    ...(v.project !== undefined ? { project: v.project as string } : {}),
    ...(v.label !== undefined ? { label: v.label as string } : {}),
    ...(v.earlierFolder !== undefined ? { earlierFolder: v.earlierFolder as boolean } : {}),
  };
}

/** The list door's answer, or null for a failed read: anything but a 200 with the list's exact shape. A failed read is never an
 *  empty list, which would say "no page remembers anything", a claim about the box. Only the fields the card draws are carried. */
export function pageMemoryListOf(status: number | null, body: unknown): PageMemoryList | null {
  if (status !== 200 || !isRecord(body) || body.ok !== true || !Array.isArray(body.rows)) return null;
  const rows: PageMemoryListRow[] = [];
  for (const raw of body.rows as unknown[]) {
    const r = listRowOf(raw);
    if (r === null) return null;
    rows.push(r);
  }
  const { folderPages, foldersUnchecked } = body;
  if (folderPages !== undefined && !isCount(folderPages)) return null;
  return {
    ok: true, rows,
    ...(folderPages !== undefined ? { folderPages } : {}),
    ...(foldersUnchecked === true ? { foldersUnchecked: true as const } : {}),
  };
}

/** Whether the clear door cleared: a 200 whose body says ok. Anything else is a refused clear, and the card keeps its list. */
export function pageMemoryClearedOf(status: number | null, body: unknown): boolean {
  return status === 200 && isRecord(body) && body.ok === true;
}

/** The Docs reader address of a row's page ("A row's page name opens the page"), or null when the console can name none: a
 *  project's page by its view (the default view, or a branch as `?ref=`), an outside folder's by its label. An EARLIER folder's
 *  label now names another folder, so a link by label would open that folder's page: none. */
export function cardRowHref(row: PageMemoryListRow): string | null {
  if (!(DOC_SECTION_SLUGS as readonly string[]).includes(row.section) || !isDocsRelPath(row.path)) return null;
  const section = row.section as DocSectionSlug;
  if (row.project !== undefined) {
    if (!isDocsProject(row.project)) return null;
    const branch = row.view.startsWith(BRANCH_VIEW_PREFIX) ? row.view.slice(BRANCH_VIEW_PREFIX.length) : null;
    if (row.view !== DEFAULT_VIEW && !(branch !== null && isDocsBareRef(branch))) return null;
    const ref = branch === null ? null : { kind: 'bare' as const, name: branch };
    return docsPageUrl(docsLocation({ kind: 'project', project: row.project, ref }, { kind: 'path', section, path: row.path, dirSlash: false }));
  }
  if (row.earlierFolder === true || row.label === undefined || !DOCS_FOLDER_LABEL_RE.test(row.label)) return null;
  return docsPageUrl({ kind: 'folder-path', label: row.label, section, path: row.path, dirSlash: false });
}
