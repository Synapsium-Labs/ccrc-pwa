/**
 * The linking standard's vocabulary (D-8147): how a project's pull requests reach their Linear ticket, decided by the
 * repository's visibility.
 *
 * L0. Types and words only; every decision lives in `server/src/linking/policy.ts`. The team key's grammar is
 * `LINEAR_TEAM_KEY_SHAPE` in `./linear.ts`; there is no second one.
 *
 * The facts a project row carries (`ProjectLinkingWire` and the four words under it) are declared in `./api.ts`, beside
 * `ProjectRepoWire`: `ProjectRow.linking` names them. They are re-exported from here, so every reader of the linking
 * vocabulary names one module. The team-link vocabulary (the evidence kinds, the link sources, the candidate shape and
 * their guards) is declared here (D-8635, wave 8); `./api.ts` takes only a type-only import of it, for the row's fields.
 */
import type { LinkingOverride, ProjectLinkingWire } from './api.js';
export type {
  RepoVisibility, LinkingOverride, LinkingMode, TemplateState, ProjectLinkingWire,
} from './api.js';
export { REPO_VISIBILITIES, LINKING_OVERRIDES, LINKING_MODES, TEMPLATE_STATES } from './api.js';

/** D-8405: what the automatic team link read, strongest first. `ticket-ids`: `ids` distinct ticket ids of the team's key
 *  among `of` distinct ids of every known team key, in the project's branches, pull request titles and commits (a
 *  private repository only). `name-match`: the project's name or its repository's name equals the team's name or key,
 *  ignoring case. D-8808 `pr-attachments`: `ids` distinct issues of the team attached to this repository's merged pull
 *  requests among `of` distinct attached issues of every team (public and private repositories alike); the pair's
 *  workspace rides the candidate or the link, not the evidence. D-8808 `suggested`: a coordinator session's suggestion (`by`
 *  is the session, `why` its reason, shown in the console and never written to Linear); a candidate only, never a link. */
export type TeamEvidence =
  | { kind: 'ticket-ids'; ids: number; of: number }
  | { kind: 'name-match'; matched: 'project' | 'repo'; on: 'name' | 'key' }
  | { kind: 'pr-attachments'; ids: number; of: number }
  | { kind: 'suggested'; by: string; why: string };
export type TeamEvidenceKind = TeamEvidence['kind'];
/** D-6048 (ARCH-12): the runtime list, derived from the type. */
const TEAM_EVIDENCE_KIND_MAP: Record<TeamEvidenceKind, true> = { 'ticket-ids': true, 'name-match': true, 'pr-attachments': true, suggested: true };

/** D-8809: what the evidence was, as a clause that names no team key and no session (the call it goes into reaches the operator's
 *  console, which may be mirrored): "9 of 10 ticket ids in its branches, pull requests and commits use this team's key". */
export function teamEvidenceClause(e: TeamEvidence): string {
  switch (e.kind) {
    case 'ticket-ids': return `${e.ids} of ${e.of} ticket ids in its branches, pull requests and commits use this team's key`;
    case 'name-match': return `the ${e.matched === 'project' ? 'project' : 'repository'} name matches this team's ${e.on === 'name' ? 'name' : 'key'}`;
    case 'pr-attachments': return `${e.ids} of ${e.of} issues attached to this repository's merged pull requests are this team's`;
    // The call this goes into may be mirrored, so it names no session (review 2971 F6): the card shows `by`.
    case 'suggested': return `suggested by a coordinator, with the reason "${e.why}"`;
    default: { const never: never = e; return never; }
  }
}

/** D-8808: the longest reason a suggestion carries. */
export const TEAM_SUGGESTION_WHY_MAX = 280;
export const TEAM_EVIDENCE_KINDS: readonly TeamEvidenceKind[] = Object.keys(TEAM_EVIDENCE_KIND_MAP) as TeamEvidenceKind[];

/** D-8405: who set a project's team key. D-8809: `overlord`, the Overlord confirmed one candidate as a call made in the
 *  operator's name (on the wire only: the store keeps it as `auto` beside the call's id, read by one function). */
export type TeamLinkSource = 'manual' | 'auto' | 'overlord';
/** D-6048 (ARCH-12): the runtime list, derived from the type. */
const TEAM_LINK_SOURCE_MAP: Record<TeamLinkSource, true> = { manual: true, auto: true, overlord: true };
export const TEAM_LINK_SOURCES: readonly TeamLinkSource[] = Object.keys(TEAM_LINK_SOURCE_MAP) as TeamLinkSource[];

/** D-8405: a project's team key and who set it. `at` is when (null for a key stored before anyone recorded it). */
export type TeamLinkWire =
  | { source: 'manual'; at: number | null }
  | { source: 'auto'; teamName: string; evidence: TeamEvidence; at: number }
  /** D-8809: the Overlord's link; `callId` is the call ("calls made for you") that recorded it. */
  | { source: 'overlord'; teamName: string; evidence: TeamEvidence; at: number; callId: number };

/** D-8405: one team the automatic pass offers for a project, with the evidence that names it. D-8808: and the workspace
 *  it lives in (absent on a candidate an older build stored; `workspaceName` null when the workspace's name is unknown). */
export interface TeamCandidateWire {
  key: string; name: string; evidence: TeamEvidence; workspaceId?: string; workspaceName?: string | null;
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** D-8405: the one guard of `TeamEvidence`, for a value read back from storage: exactly one of the four shapes. */
export function isTeamEvidence(v: unknown): v is TeamEvidence {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  if (o['kind'] === 'ticket-ids' || o['kind'] === 'pr-attachments') {
    return Object.keys(o).length === 3 && isCount(o['ids']) && isCount(o['of']) && (o['ids'] as number) <= (o['of'] as number);
  }
  if (o['kind'] === 'suggested') {
    return Object.keys(o).length === 3 && typeof o['by'] === 'string' && o['by'] !== ''
      && typeof o['why'] === 'string' && o['why'] !== '' && o['why'].length <= TEAM_SUGGESTION_WHY_MAX;
  }
  if (o['kind'] === 'name-match') {
    return Object.keys(o).length === 3 && (o['matched'] === 'project' || o['matched'] === 'repo')
      && (o['on'] === 'name' || o['on'] === 'key');
  }
  return false;
}

/** D-8405: the one guard of `TeamCandidateWire`; `isKey` is the team key's grammar (`isLinearTeamKey`, `./linear.ts`),
 *  passed in because this file imports no runtime module. */
export function isTeamCandidate(v: unknown, isKey: (k: unknown) => boolean): v is TeamCandidateWire {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  if (!(isKey(o['key']) && typeof o['name'] === 'string' && isTeamEvidence(o['evidence']))) return false;
  const n = Object.keys(o).length;
  if (n === 3) return true;   // an older build's candidate: no workspace
  return n === 5 && typeof o['workspaceId'] === 'string' && o['workspaceId'] !== ''
    && (o['workspaceName'] === null || typeof o['workspaceName'] === 'string');
}

/** `GET /api/linking`: a session's read of its own project. */
export interface LinkingShowAnswer extends ProjectLinkingWire { ok: true; project: string }

/** `POST /api/linking/suggest` (D-8808): a session's suggestion of a team for its project. Closed: exactly these keys
 *  (`workspace` optional). Never a link; the reason is shown in the console only. */
export interface TeamSuggestionBody { byId: string; byUuid: string; project: string; team: string; workspace?: string; why: string }

/** D-8808: every refusal word `POST /api/linking/suggest` decides itself: the one list its handler answers from (`refuseSuggest`,
 *  `server/src/linking/routes.ts`) and the coordinator plan reference's `## linking suggest` guard reads. The box token's
 *  `unauthenticated` and the attribution check's words are the box-token lanes' own, passed through, and not in it. */
export const TEAM_SUGGEST_REFUSALS = ['bad-request', 'unavailable', 'not-a-coordinator', 'run-unreadable', 'team-set',
  'team-unknown', 'team-ambiguous', 'not-configured', 'linear-text-public', 'no-project', 'write-failed'] as const;
export type TeamSuggestRefusal = (typeof TEAM_SUGGEST_REFUSALS)[number];

/** `POST /api/linking/suggest`'s 200 (D-8808): the caller's own stored suggestion and nothing else about the project, so the door
 *  is no way round `GET /api/linking`'s own-project rule. */
export interface TeamSuggestionAnswer {
  ok: true; project: string;
  suggestion: { key: string; workspaceId: string | null; workspaceName: string | null; teamName: string; why: string; at: number };
}

/** `POST /api/linking/confirm` (D-8809): the Overlord confirms one of a project's current team candidates. Closed: exactly these
 *  keys; `workspace` is the candidate's workspace id, null only for a candidate stored without one. */
export interface TeamConfirmBody { byId: string; byUuid: string; project: string; team: string; workspace: string | null }

/** D-8809: every refusal word the linking door `POST /api/linking/confirm` decides itself: the one list its handler answers
 *  from (`refuseConfirm`) and the team candidate paragraph's guard reads (`overlord-skill.test.ts`). The box token's
 *  `unauthenticated` and the door gate's own words are not in it. */
export const TEAM_CONFIRM_REFUSALS = ['bad-request', 'unavailable', 'no-project', 'team-set', 'team-unknown', 'team-ambiguous',
  'not-configured', 'write-failed'] as const;
export type TeamConfirmRefusal = (typeof TEAM_CONFIRM_REFUSALS)[number];

/** `POST /api/linking/confirm`'s 200 (D-8809): the link it wrote and the call that records it, and nothing else about the
 *  project (Task 8.4's rule: a machine lane never reveals a project's slug, override, visibility or other candidates). */
export interface TeamConfirmAnswer {
  ok: true; project: string;
  link: { key: string; teamName: string; workspaceId: string | null; workspaceName: string | null; evidence: TeamEvidence };
  callId: number;
}

/** `POST /api/linking/attached-capture` (linear-hierarchy wave 8, the one live capture of the attached-issues read, #3123): a
 *  coordinator of a programme homed in `project` asks the server to take the capture once. Closed: exactly these keys. The URLs
 *  are the server's own (the pull request sweep's recent merged pull requests), never the caller's. */
export interface AttachedCaptureBody { byId: string; byUuid: string; project: string; programme: string }

/** Every refusal word `POST /api/linking/attached-capture` decides itself: the one list its handler answers from
 *  (`refuseCapture`, `server/src/linking/routes.ts`), held both ways by `linking-door-refusals.test.ts`. The box token's
 *  `unauthenticated` and the attribution check's words are the box-token lanes' own, passed through, and not in it.
 *  `capture-taken` names when (`at`) and by whom (`by`, the capture's stand-in) the one capture was taken, and carries it
 *  (`capture`) once it is stored, to a coordinator of the project it was taken for only. `rate-limited` names the wait
 *  (`retryAfterS`) of a Linear workspace closed by Linear's own refusal or short of the calls the capture needs: the calls are
 *  granted before the capture is taken, so nothing is taken then and a later call can take it. */
export const ATTACHED_CAPTURE_REFUSALS = ['bad-request', 'unavailable', 'not-your-programme', 'run-unreadable', 'not-configured',
  'no-urls', 'capture-taken', 'write-failed', 'rate-limited'] as const;
export type AttachedCaptureRefusal = (typeof ATTACHED_CAPTURE_REFUSALS)[number];

/** One attached issue as a capture keeps it, scrubbed: every value a stand-in (`issue-1`, `TEAM-A-1`, `TEAM-A`). */
export interface AttachedCaptureNode { issueId: string; identifier: string; teamKey: string }

/** One call of the capture (one slot, one URL): the parsed nodes, or the failure word `runCcrcOp` answered, never folded to
 *  unmeasured. A success keeps `body`, the `data` member of the body Linear sent (the query's own selection, scrubbed like
 *  everything else; any other member is dropped). A failure keeps no body and no message: `status` is the HTTP status of the
 *  response, when one arrived, and `codes` the GraphQL error codes its body named (`extensions.code`, each in a code's grammar,
 *  scrubbed), when it sent one: a 200 the table refused, or a 4xx other than a 401, a 403 or a 429. A rate limit (a 429, or a
 *  `RATELIMITED` code on any status), a 5xx, a 401 and a 403 carry no codes, since `callLinear` answers those by their status
 *  alone and hands back no body (review 5770's F2).
 *  `retryAfterS` and `from` ride a `rate-limited` word only, `maybeSent` and `outsideTable` the
 *  other failure words, as `runCcrcOp` answered them. */
export type AttachedCaptureCall =
  | { url: string; ok: true; nodes: AttachedCaptureNode[]; body?: unknown }
  | {
    url: string; ok: false; word: string; retryAfterS?: number; from?: 'share' | 'linear'; maybeSent?: boolean;
    outsideTable?: true; status?: number; codes?: string[];
  };

/** One routable Linear slot's calls, its workspace and the team keys its key reaches as stand-ins. */
export interface AttachedCaptureSlot { workspace: string; teamKeys: string[]; calls: AttachedCaptureCall[] }

/** The one capture, scrubbed: the project and its taker as stand-ins (`project-1`, `session-1`: the capture becomes a fixture of a
 *  public repository), when it was taken, the URLs asked (as they are for a repository measured public, stand-ins otherwise),
 *  and every slot's calls. */
export interface AttachedCapture { project: string; at: number; by: string; urls: string[]; slots: AttachedCaptureSlot[] }

/** `POST /api/linking/attached-capture`'s 200: the scrubbed capture, and whether the server stored it (a store that failed after
 *  the capture still counts the capture as taken, and the answer is the caller's only copy). */
export interface AttachedCaptureAnswer { ok: true; capture: AttachedCapture; stored: boolean }

/** `POST /api/projects/:project/linking`: the operator's write. */
export interface LinkingWriteBody {
  teamKey: string | null; override: LinkingOverride | null;
  /** D-8808: workspace selection is decided by `server/src/linking/policy.ts#workspaceAfterWrite`.
   *  See `ccd/coordinator-skill/references/plan.md` (linking suggest) for the cases. */
  workspace?: string | null;
}

/** Every refusal word the linking routes answer; each reaches the PWA through `refusalText`. */
export const LINKING_REFUSALS = ['bad-team-key', 'bad-override', 'no-project', 'repo-public', 'repo-unmeasured',
  'template-exists', 'no-team-key', 'tracker-id-public', 'ticket-slug-public', 'template-failed', 'override-private-public', 'team-unknown',
  'team-set', 'team-ambiguous', 'not-a-coordinator'] as const;
export type LinkingRefusal = (typeof LINKING_REFUSALS)[number];
/** Whether a word is one of the linking routes' refusals: the guard the coordination kebab census admits them through
 *  (`mail-routes.test.ts`), so a store in `server/src/coord` may answer one by name (D-8809). */
export const isLinkingRefusal = (w: unknown): w is LinkingRefusal => typeof w === 'string' && (LINKING_REFUSALS as readonly string[]).includes(w);

/** Where a repository's pull request template lives. */
export const LINKING_TEMPLATE_PATH = '.github/pull_request_template.md';
