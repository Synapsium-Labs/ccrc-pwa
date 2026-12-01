// L1 policy, context Coordination (C5): who owns a document, and who receives a comment on it (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §5; plan SC1.3). Pure: no I/O, no clock, no registry
// read. The facts come from `docCommentsStore.ts#ownerFactsOf` (L3) and one registry reading the route makes (L4).
//
// Each filter has ONE home (plan, the review's A5):
//   * `tiesOf`        which ties a document asks: the run tie on a branch view only (a branch other than the project's
//                     resolved default), the spec tie for the `specs` section only;
//   * the store's SQL the run tie's open (non-terminal) and not-in-place runs (D-9220: only a branch the server's dispatch
//                     minted is ownership evidence), and the spec tie's byte-for-byte `specPath` and `homeProject`;
//   * `ownerOf`       the candidates, live, ambiguity over distinct live programmes, and the order of the non-live words;
//   * `recipientOf`   the uuid rule, through `coordinatorLineOf` (`shared/programmeLifecycle.ts`), never a second copy.
// `defaultBranchOf` reads the project's resolved default from the server's own read of the Docs index (`docs-index`'s
// `default.name`), never from a client; anything it cannot read is unmeasured, and the route answers `owner-unmeasured`.
import {
  docRepoPath, isDocsBareRef, isDocsProject, isDocsRelPath, isDocsSection, type DocPin, type DocSectionSlug, type DocsIndexOk,
} from '../../../shared/docs.js';
import {
  coordinatorLineOf, lifecycleOf, type CoordinatorBinding, type CoordinatorRegistryReading, type ProgrammeDoorRefusal,
  type ProgrammeLifecycle, type ProgrammeRunFacts,
} from '../../../shared/programmeLifecycle.js';
import type { DocCommentRefusal } from '../../../shared/refusal.js';

/** What the owner read is asked: the document's place, the pin's branch (null when the pin names none), and the
 *  project's resolved default branch (measured before the read; the route answers `owner-unmeasured` without one). */
export interface DocOwnerQuery {
  readonly project: string;
  readonly section: DocSectionSlug;
  readonly path: string;
  readonly branch: string | null;
  readonly defaultBranch: string;
}

/** The ties a document asks: a branch for the run tie (null: none), a repository path for the spec tie (null: none). */
export interface DocTies {
  readonly runBranch: string | null;
  readonly specPath: string | null;
}

/** Spec §5: the run tie applies on a branch view only, and the spec tie to the `specs` section only. */
export function tiesOf(q: DocOwnerQuery): DocTies {
  return {
    runBranch: q.branch !== null && q.branch !== q.defaultBranch ? q.branch : null,
    specPath: q.section === 'specs' ? docRepoPath('specs', q.path) : null,
  };
}

/** One candidate programme's facts, as `lifecycleOf` and `coordinatorLineOf` read them. */
export interface DocOwnerCandidate {
  readonly slug: string;
  readonly state: string;
  readonly placeholder: string | null;
  readonly runs: ProgrammeRunFacts;
  readonly binding: CoordinatorBinding;
}

/** The owner read's answer: the programmes each tie names (distinct, sorted) and every named programme's facts; or a
 *  store that could not be read (doubt, never absence). */
export type DocOwnerFacts =
  | { readonly ok: true; readonly runTie: readonly string[]; readonly specTie: readonly string[]; readonly programmes: readonly DocOwnerCandidate[] }
  | { readonly ok: false };

/** The words the owner decision answers; each keeps its one status in `shared/refusal.ts`. */
export type DocOwnerRefusal =
  | Extract<DocCommentRefusal, 'document-unowned' | 'owner-ambiguous' | 'owner-unmeasured'>
  | Extract<ProgrammeDoorRefusal, 'programme-unknown' | 'programme-provisional'>
  | 'programme-ended';

export type DocOwner =
  | { readonly ok: true; readonly programme: string; readonly binding: CoordinatorBinding }
  | { readonly ok: false; readonly why: Exclude<DocOwnerRefusal, 'owner-ambiguous'> }
  | { readonly ok: false; readonly why: 'owner-ambiguous'; readonly programmes: readonly string[] };

const LIVE: ReadonlySet<ProgrammeLifecycle> = new Set(['open', 'active', 'idle', 'paused']);
const ENDED: ReadonlySet<ProgrammeLifecycle> = new Set(['done', 'abandoned']);

/** A real programme (no placeholder) whose shown lifecycle is Open, Active, Idle or Paused. */
const isLive = (c: DocOwnerCandidate): boolean =>
  c.placeholder === null && LIVE.has(lifecycleOf(c.state, c.placeholder, c.runs) as ProgrammeLifecycle);

/** Spec §5's one rule. The candidates are the run tie's programmes; when it names none (or was not asked), the spec tie's.
 *  Among them only live ones count: one is the owner, two or more are ambiguous; with none live, the first word that
 *  applies, ended before unknown before provisional; with no candidate at all, no programme owns the document. */
export function ownerOf(facts: DocOwnerFacts): DocOwner {
  if (!facts.ok) return { ok: false, why: 'owner-unmeasured' };
  const names = facts.runTie.length > 0 ? facts.runTie : facts.specTie;
  const bySlug = new Map(facts.programmes.map((p) => [p.slug, p]));
  const candidates = names.map((n) => bySlug.get(n)).filter((c): c is DocOwnerCandidate => c !== undefined);
  if (candidates.length !== names.length) return { ok: false, why: 'owner-unmeasured' };
  const live = candidates.filter(isLive);
  if (live.length === 1) return { ok: true, programme: live[0]!.slug, binding: live[0]!.binding };
  if (live.length > 1) return { ok: false, why: 'owner-ambiguous', programmes: live.map((c) => c.slug).sort() };
  if (candidates.length === 0) return { ok: false, why: 'document-unowned' };
  const shown = candidates.map((c) => (c.placeholder === null ? lifecycleOf(c.state, c.placeholder, c.runs) : null));
  if (shown.some((s) => s !== null && ENDED.has(s))) return { ok: false, why: 'programme-ended' };
  if (shown.some((s) => s === 'unknown')) return { ok: false, why: 'programme-unknown' };
  return { ok: false, why: 'programme-provisional' };
}

/** Who receives a comment on a document the live programme owns (spec §5's coordinator table), from one registry reading
 *  of its bound session. `coordinatorLineOf` decides: `led` delivers, with the uuid the registry read; `no-coordinator`
 *  and `unmeasured` refuse, never folded into each other. */
export type DocRecipient =
  | { readonly ok: true; readonly session: string; readonly uuid: string }
  | { readonly ok: false; readonly why: Extract<DocCommentRefusal, 'coordinator-unmeasured'> | Extract<ProgrammeDoorRefusal, 'no-coordinator'> };

export function recipientOf(owner: Extract<DocOwner, { ok: true }>, reading: CoordinatorRegistryReading): DocRecipient {
  const line = coordinatorLineOf(owner.binding, reading);
  if (line === 'unmeasured') return { ok: false, why: 'coordinator-unmeasured' };
  if (line === 'no-coordinator') return { ok: false, why: 'no-coordinator' };
  // `led` holds only for a present reading with a readable uuid and a bound session.
  if (reading.kind !== 'present' || reading.uuid === null || owner.binding.session === null) return { ok: false, why: 'coordinator-unmeasured' };
  return { ok: true, session: owner.binding.session, uuid: reading.uuid };
}

/** The destination read's query as Fastify hands it over (an own key per name, an array for a repeated key). */
export type DocDestinationQuery = Readonly<Record<string, unknown>>;

/** The four keys the destination read takes. No other key is read, so no recipient can come from the query (T3). */
const DESTINATION_KEYS: readonly string[] = ['project', 'section', 'path', 'branch'];

/** The path check (spec §4's table, §5's preview), before any read: every key known and a single string; the project, the
 *  section and the path admitted by the Docs reader's own grammar; the branch, when given, a bare branch name; then a path
 *  not ending in `.md` is `not-markdown`. A malformed query is `bad-request`. No branch means no run tie is asked. */
export function parseDestinationQuery(query: DocDestinationQuery):
  | { readonly ok: true; readonly project: string; readonly section: DocSectionSlug; readonly path: string; readonly branch: string | null }
  | { readonly ok: false; readonly why: Extract<DocCommentRefusal, 'not-markdown'> | 'bad-request' } {
  const keys = Object.keys(query);
  if (keys.some((k) => !DESTINATION_KEYS.includes(k))) return { ok: false, why: 'bad-request' };
  const { project, section, path, branch } = query;
  if (typeof project !== 'string' || !isDocsProject(project)) return { ok: false, why: 'bad-request' };
  if (typeof section !== 'string' || !isDocsSection(section)) return { ok: false, why: 'bad-request' };
  if (typeof path !== 'string' || !isDocsRelPath(path)) return { ok: false, why: 'bad-request' };
  if (branch !== undefined && (typeof branch !== 'string' || !isDocsBareRef(branch))) return { ok: false, why: 'bad-request' };
  if (!path.endsWith('.md')) return { ok: false, why: 'not-markdown' };
  return { ok: true, project, section, path, branch: typeof branch === 'string' ? branch : null };
}

/** A committed pin's served ref with exactly one qualified prefix removed, or a draft pin's branch. A served ref with
 *  neither prefix (a tag, a bare name) names no branch: null, and the run tie is not asked. */
export function branchOfPin(pin: DocPin): string | null {
  if (pin.kind === 'draft') return pin.branch;
  for (const prefix of ['refs/heads/', 'refs/remotes/origin/']) {
    if (pin.servedRef.startsWith(prefix)) {
      const rest = pin.servedRef.slice(prefix.length);
      return rest === '' ? null : rest;
    }
  }
  return null;
}

/** The project's resolved default branch from the Docs index the server read itself: the one `ready` row of the project
 *  with a `default`. A failed read, no row, two rows, a row in another state or a row with no default is unmeasured. */
export function defaultBranchOf(index: { readonly ok: true; readonly answer: DocsIndexOk } | { readonly ok: false }, project: string):
  { readonly ok: true; readonly name: string } | { readonly ok: false } {
  if (!index.ok) return { ok: false };
  const rows = index.answer.projects.filter((r) => r.project === project);
  if (rows.length !== 1) return { ok: false };
  const row = rows[0]!;
  if (row.state !== 'ready' || row.default === undefined || row.default.name === '') return { ok: false };
  return { ok: true, name: row.default.name };
}
