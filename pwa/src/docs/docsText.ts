// Every sentence the Docs screen's part 1 shows for a word (spec 2026-10-01 4.5, 4.6, 4.7), each map keyed by the
// word's own type so a new word is a compile error until it has its sentence. `{field}` placeholders are filled by
// `fillSentence` from the failure's context or the caller's facts; a field that is absent renders `?`, never the
// braces, but no failure sentence reaches a page that way: a word whose optional field the server or ccd may omit
// has a fallback below (`DOCS_FAILURE_FALLBACK_SENTENCE`) that omits the clause or says the value was not measured.
// The spec's own sentences are copied verbatim (docs-failures.test.tsx pins them); the rest fill its
// silences in the same register: what happened, in the operator's words, and nothing the page cannot know.
import type {
  DocRefResolution, DocsFailure, DocsFailureBody, DocsFailureContext, DocsFolderEntryKind, DocsNotAFileKind, DocsPageParseFailure,
  DocsTreeOk, EntryBadge, GithubLink, WithheldReason,
} from '../../../shared/docs';
import { isDocsFailureWord, type DocsClientSlot } from './failures';
import type { ReaderCommand } from './reader/policy';
import type { ImagePin } from './docsLinks';
import type { ShareFields, ShareNote, ShareNoteLine, ShareRefusal } from './share';
import type { ExportMissing, ExportPlain, ExportWait } from './export/policy';
import type { MockupRefVerdict } from './mockup/ports';
import type { MockupPrescan } from './mockup/prescan';
import { MOCKUP_MAX_CSS_DEPTH, MOCKUP_MODULE_MAX_DEPTH } from './mockup/policy';

/** One sentence per docs failure word (spec 4.7), at least 20 characters each (M4.F1). */
export const DOCS_FAILURE_SENTENCE: Record<DocsFailure, string> = {
  'bad-project': 'That project name is not one Docs can address.',
  'bad-ref': 'That ref is not a branch name Docs can read.',
  'bad-commit': 'That commit id is not a full 40- or 64-character hex id.',
  'bad-section': 'That section is not one of the Docs sections.',
  'bad-path': 'That path is not one Docs can address.',
  'bad-fingerprint': 'That draft fingerprint is not a 64-character hex hash.',
  'unknown-project': "There is no project by that name under the fleet box's projects folder ({root}).",
  'not-a-git-repo': 'That project folder is not a git repository.',
  'linked-worktree': 'That folder is a linked worktree; Docs reads the repository that owns it.',
  'shared-repo': 'That folder shares its repository with another project; Docs reads it there.',
  'partial-clone': 'That repository is a partial clone, which Docs does not read.',
  'repo-unreadable': 'The repository could not be read on the fleet box.',
  'no-default-branch': 'This repository has no default branch Docs can find.',
  'unresolved-ref': 'No branch by that name was found.',
  'ref-not-commit': '{ref} names a {type}, not a commit.',
  'unknown-commit': 'That commit is not in this repository any more; the listing has to be read again.',
  'not-a-commit': 'That id names a git object that is not a commit.',
  'object-missing': 'A git object this page needs is missing from the repository.',
  'absent-path': 'There is no file at that path in this commit.',
  'not-a-file': 'That path is not a regular file.',
  'symlink-in-path': 'A folder on that path is a symbolic link, which Docs does not follow.',
  'too-large': 'This file is {size}; Docs shows files of this kind up to {cap}.',
  'too-many-entries': 'This repository has {count} entries, more than Docs lists at once.',
  'unreadable-path': 'That path could not be read on the fleet box ({errno}).',
  'worktree-gone': 'The worktree that held this draft is gone.',
  'ambiguous-worktree': 'Two or more worktrees hold this branch, so its draft cannot be chosen:',
  'untrusted-worktree': 'The worktree holding this draft failed the ownership check ({why}).',
  'worktree-moved': 'The worktree moved to another commit while Docs read it.',
  'draft-changed': 'The draft changed while Docs read it.',
  'snapshot-gone': 'The saved copy Docs was reading this file from went away twice, so Docs stopped; read it again in a moment.',
  'range-too-large': 'This file is {size}; Docs reads files up to {cap}.',
  'prepare-busy': 'The fleet box is busy preparing other large files right now; try again in a moment.',
  // Outside folders (X2 P2): the registry's and admission's words. None names the folder's path.
  'bad-label': 'That folder label is not one Docs can address: lower-case letters, digits and dashes, up to 32.',
  'unknown-folder': 'There is no outside folder by that label on the fleet box.',
  'label-exists': 'An outside folder already has that label; choose another or remove that one first.',
  'absent': 'There is no folder at that path on the fleet box.',
  'not-a-directory': 'That path on the fleet box is not a folder.',
  'foreign-owner': 'That folder belongs to another user on the fleet box, so Docs will not read it.',
  'protected': 'That folder is, holds or sits inside a protected place on the fleet box ({reason}), so Docs will not read it.',
  'unreadable': 'That folder could not be read on the fleet box ({reason}).',
  'remote-absent': 'This repository has no origin remote to fetch from.',
  'remote-branch-absent': 'Origin has no branch by this name.',
  'fetch-auth-failed': "Fetching from origin was refused: the fleet box's credentials were not accepted.",
  'fetch-rejected-objects': 'Fetching from origin failed: git rejected the objects it received.',
  'fetch-transport': 'Fetching from origin failed: the connection to origin did not work.',
  'ref-locked': "Another git process holds the lock on this branch's ref.",
  'fetch-too-soon': 'Fetched moments ago; Docs waits a little before fetching again.',
  'fetch-timeout': 'Fetching from origin took too long and was stopped.',
  'fetch-failed': 'Fetching from origin failed.',
  'git-failed': 'A git command failed on the fleet box ({step}).',
  'git-timeout': 'A git command took too long on the fleet box and was stopped.',
  'helper-unavailable': 'The fleet box has no usable python3, which Docs needs; run overlord doctor there.',
  'helper-failed': "The fleet box's Docs helper failed.",
  'unsupported': "The fleet box's ccd predates Docs; roll out a newer release.",
  'caps-unknown': 'The server has not yet learned what the fleet agent can do.',
  'not-granted':
    'The fleet agent has not loaded the Docs grants yet. If a rollout is running this clears when it finishes; '
    + 'otherwise update the fleet box.',
  'link-failed': 'The server lost its link to the fleet box.',
  'link-timeout': 'The fleet box did not answer the server in time.',
  'docs-busy': 'Docs is busy with other reads right now.',
  'ccd-timeout': "The fleet box's ccd took too long to answer and was stopped.",
  'ccd-killed': "The fleet box's ccd was stopped before it answered ({signal}).",
  'ccd-fault': "The fleet box's ccd failed with exit code {code}.",
  'answer-overflow': "The fleet box's answer was larger than the server accepts.",
  'malformed-answer': "The fleet box's answer could not be read ({why}).",
  'unknown-failure': 'The fleet box answered a failure this server does not know ({word}).',
  'foreign-request': 'The server refused a request that did not come from the Docs screen.',
  'bad-query': "The server refused this request's parameters.",
  'raster-mismatch': 'These bytes are not a {declared} image.',
  'response-type-refused': 'The server refused to send an answer of an unexpected type.',
  'auth-off': 'Outside folders are read only with a signed-in session, and sign-in is off on this console.',
  'unauthenticated': 'Outside folders are read only with a signed-in session; sign in and try again.',
  // The programme read (W96, design 2026-12-03 section 5.3). The arms of `no-ledger` and `programme-unmeasured` are
  // `programmeList.ts`'s; each word's row here is the sentence a `why` the reader does not know falls back to.
  'bad-programme': 'This is not the name of a programme Docs can list.',
  'no-such-programme': 'No programme by this name in {project}.',
  'no-ledger': 'This programme has no ledger Docs can read here.',
  'programme-elsewhere': 'This programme lives in {project}.',
  'ledger-too-large': "This programme's ledger is larger than Docs reads for a list ({size}). Open the ledger itself.",
  'programme-unmeasured': "Could not check this programme's documents.",
};

/** The sentences a failure word falls back to when its answer omits a field the sentence above names (absent means
 *  unmeasured: the server sends `ccd-fault` with no `code`, ccd sends `too-many-entries` with no `count` and
 *  `too-large` with no `size`; when it also holds a `cap`, that is the bound on the framed answer, not a file-kind
 *  limit). Ordered from the most to the least specific; `failureSentence` takes the first
 *  template, the present-field one above included, whose every `{name}` the answer holds, so the last of each list
 *  names no field. Every word that names a field has one (docs-failures.test.tsx renders each with every subset of
 *  its fields omitted and finds no `?`). */
export const DOCS_FAILURE_FALLBACK_SENTENCE: Partial<Record<DocsFailure, readonly string[]>> = {
  'unknown-project': ["There is no project by that name under the fleet box's projects folder."],
  'ref-not-commit': [
    '{ref} names something that is not a commit.',
    'That ref names a {type}, not a commit.',
    'That ref does not name a commit.',
  ],
  'too-large': [
    "The fleet box's answer for this file was larger than it sends (at most {cap}).",
    'This file is {size}, over the limit for files of this kind.',
    'This file is larger than Docs shows files of this kind.',
  ],
  'range-too-large': [
    'This file is {size}, over what Docs reads.',
    'This file is larger than Docs reads.',
  ],
  'too-many-entries': ['This repository has more entries than Docs lists at once.'],
  'unreadable-path': ['That path could not be read on the fleet box.'],
  'protected': ['That folder is, holds or sits inside a protected place on the fleet box, so Docs will not read it.'],
  'unreadable': ['That folder could not be read on the fleet box.'],
  'untrusted-worktree': ['The worktree holding this draft failed the ownership check.'],
  'git-failed': ['A git command failed on the fleet box.'],
  'ccd-killed': ["The fleet box's ccd was stopped before it answered."],
  'ccd-fault': ["The fleet box's ccd failed; its exit code was not measured."],
  'malformed-answer': ["The fleet box's answer could not be read."],
  'unknown-failure': ['The fleet box answered a failure this server does not know.'],
  'raster-mismatch': ['These bytes are not the kind of image the file declares.'],
  'no-such-programme': ['No programme by this name here.'],
  'programme-elsewhere': ['This programme lives in another project.'],
  'ledger-too-large': ["This programme's ledger is larger than Docs reads for a list. Open the ledger itself."],
};

/** `helper-unavailable`'s sentence by the `detail` ccd answers it with (D-7077): with no node, no redactor CLI, or an
 *  installed redactor that is not the one ccd pins, the Docs helper cannot redact, and the sentence says so rather than
 *  blaming python3. A python detail (`python-missing`, `python-too-old`), an unknown one or none keeps the spec's own
 *  sentence above; `ccrc doctor` names the cause in every case. */
export const HELPER_UNAVAILABLE_DETAIL_SENTENCE: Readonly<Record<string, string>> = {
  'node-missing': 'The fleet box has no node its ccd can run, and Docs redacts through node; run overlord doctor there.',
  'redactor-missing': "The fleet box's Docs redactor is not where its ccd looks for it; run overlord doctor there.",
  'redactor-mismatch': "The fleet box's installed Docs redactor is not the one its ccd pins; run overlord doctor there.",
};

/** A page-URL refusal (spec 4.4: a parse failure renders this and a link to the index), 20+ characters each. */
export const DOCS_PAGE_INVALID_SENTENCE: Record<DocsPageParseFailure, string> = {
  'not-docs': 'This address is not a Docs page.',
  'bad-project': 'This address names a project Docs cannot address.',
  'bad-label': 'This address names an outside folder label Docs cannot address: lower-case letters, digits and dashes, up to 32.',
  'bad-section': 'This address names a section that is not one of the Docs sections.',
  'bad-path': 'This address holds a path Docs cannot address.',
  'bad-ref': "This address's ref is not a branch name Docs can read.",
  'bad-view': "This address's view is not one Docs knows; only view=committed is.",
  'bad-frame': "This address's frame is not one Docs knows; only frame=full is.",
  'bad-at': "This address's at= is not a full 40- or 64-character lower-case commit id.",
  'bad-escape': 'This address holds a percent-escape that does not decode.',
  'encoded-slash': 'This address hides a slash inside one path segment (%2F).',
  'commit-in-page':
    'A Docs page address names a commit only as at=; open the page without the other key, or use a GitHub link for one exact commit.',
  'unknown-param': 'This address carries a query key Docs pages do not use.',
  'repeated-param': 'This address carries the same query key twice.',
  'reserved-node': 'This address names a fleet node, which Docs does not serve yet.',
};

/** The words the account gate refuses the folder Add door with (`{ok: false, error}`, no docs word). */
export type DocsFolderGateWord = 'auth-off' | 'insecure-origin' | 'unauthenticated' | 'unsupported';

/** The outside folders' words (X2 P2.4, spec 4.1): the index group, a folder page's truth line and the five actions' off
 *  reasons (`folderPage.ts` decides which, `DocsHead` draws them), and Settings' Docs folders
 *  section. No sentence names an absolute path: the path is Settings' alone, and only as the operator typed or the box listed it. */
export const DOCS_FOLDER_TEXT = {
  indexGroup: 'Outside folders',
  /** The index's one quiet line when the labels read was refused or failed: no group, no banner. */
  indexNeedsSignIn: 'Outside folders need sign-in.',
  indexUnread: 'Outside folders could not be read right now.',
  notInRepo: 'Not in a repository',
  truth: 'Not in a repository · modified {time}',
  off: {
    history: 'A folder outside a repository keeps no history.',
    changes: 'A folder outside a repository has no earlier version to compare with.',
    versions: 'A folder outside a repository keeps no versions.',
    github: 'A folder outside a repository has no page on GitHub.',
    share: 'A folder outside a repository has no link to share.',
  },
  actionLabel: { history: 'History', changes: 'Changes since', versions: 'Versions', github: 'GitHub', share: 'Share' },
  emptyFolder: 'This folder has none of the Docs sections.',
  missing: 'That path is not in this folder.',
  noPreview: 'No preview for this kind of file.',
  notAFile: 'This entry is not a regular file, so Docs does not open it.',
  tooLarge: 'This file is larger than Docs reads.',
  unpinned: 'This file cannot be opened: its listing carries no time to pin it by.',
  loading: 'Reading the folder…',
  retry: 'Retry',
  // Settings' section.
  /** What to do while sign-in is dark: the two listing doors refuse then, and the section shows this and no list. */
  signInNeeded: 'Turn sign-in on to see and add folders.',
  /** Sign-in is on but this device has no session (`unauthenticated`, or the client's `auth` slot). */
  signInAgain: 'Sign in to see and add folders.',
  removeFailed: 'The folder could not be removed. Try again.',
  settingsReading: 'Reading the folders…',
  settingsEmpty: 'No outside folders yet.',
  unreadableState: 'unreadable',
  labelField: 'Label',
  pathField: 'Absolute path on the fleet box',
  add: 'Add folder',
  remove: 'Remove',
  added: 'Folder added.',
  removed: 'Folder removed.',
  stepUpSubject: 'the Docs folders',
  /** Account-gate refusals of the Add door, by the gate's own word; the box's text never reaches the screen. */
  gateRefusal: {
    'auth-off': 'Turn sign-in on to see and add folders.',
    'insecure-origin': 'This console is not served over HTTPS, so folders cannot be added from here.',
    'unauthenticated': 'Sign in, then add the folder again.',
    'unsupported': "The fleet box does not support outside folders yet. Update it, then try again.",
  } satisfies Record<DocsFolderGateWord, string>,
  gateRefusalOther: 'The box refused that change to the Docs folders. Try again.',
  entryKind: {
    file: 'file', symlink: 'symbolic link', special: 'special file', hardlink: 'hard link',
    'foreign-owner': "another user's file", 'other-device': 'another file system', unreadable: 'unreadable',
  } satisfies Record<DocsFolderEntryKind, string>,
} as const;

/** `not-a-file {kind}` (spec 4.7: "renders kindText[kind]"), shown beside the word's sentence. */
export const NOT_A_FILE_KIND_TEXT: Record<DocsNotAFileKind, string> = {
  'directory': 'It is a directory.',
  'section-not-a-directory': "The section's own path is a file, not a directory.",
  'symlink': 'It is a symbolic link, which Docs does not follow.',
  'submodule': 'It is a git submodule, which Docs does not open.',
  'file-in-path': 'A file sits where a folder of that path should be.',
  'special': 'It is a special file (a device, a pipe or a socket).',
  'hardlink': 'It has more than one hard link, which Docs does not read.',
  'foreign-owner': 'It belongs to another user on the fleet box.',
  'other-device': 'It is on another file system than its repository.',
};

/** How the served ref was chosen (spec 4.5, verbatim; `{requested}` is `ref.requested`). */
export const VIA_SENTENCE: Record<DocsTreeOk['ref']['via'], string> = {
  'default:origin-head': 'default branch (origin/HEAD)',
  'default:origin-main': 'default branch (origin/main; origin/HEAD unset)',
  'default:origin-master': 'default branch (origin/master; origin/HEAD unset)',
  'default:local-main': 'default branch (local main; no origin branch)',
  'default:local-master': 'default branch (local master; no origin branch)',
  'local': 'you asked for {requested}, showing local',
  'origin': "you asked for {requested}, showing origin's",
  'qualified': 'exactly the ref you asked for',
};

/** Local against origin (spec 4.5, verbatim; `{ahead}` is local's lead over origin and `{behind}` is origin's lead
 *  over local, whichever side is served: the truth line swaps ccd's served-side counts before filling them). The one
 *  departure is `diverged` with origin served, which is `RELATION_DIVERGED_ORIGIN_SENTENCE` (see `relationSentence`). */
export const RELATION_SENTENCE: Record<DocsTreeOk['ref']['relation'], string> = {
  'equal': 'local and origin agree',
  'local-only': 'not on origin',
  'origin-only': 'only on origin',
  'local-ahead': 'local is {ahead} ahead of origin',
  'local-behind': 'origin is {behind} ahead of local',
  'diverged': 'local and origin have diverged ({ahead} vs {behind}), showing local',
  'unmeasured': 'local vs origin not measured',
};

/** `diverged` when the origin side is served (a qualified `refs/remotes/origin/<b>`): the same sentence, ending with
 *  the side the page is showing, in the words `VIA_SENTENCE.origin` uses. */
export const RELATION_DIVERGED_ORIGIN_SENTENCE = "local and origin have diverged ({ahead} vs {behind}), showing origin's";

/** The relation sentences without a count, for a counted relation whose counts ccd did not measure (`count` is
 *  `timeout`, with null `ahead`/`behind`, while the relation itself stays measured): the same words, with the count
 *  left out, so no `?` reaches the page. `diverged` keeps naming the side it shows. A shallow repository never gets
 *  here: ccd answers its relation `unmeasured`, which carries no count. */
export const RELATION_COUNTLESS_SENTENCE: Partial<Record<DocsTreeOk['ref']['relation'], string>> = {
  'local-ahead': 'local is ahead of origin',
  'local-behind': 'origin is ahead of local',
  'diverged': 'local and origin have diverged, showing local',
};
export const RELATION_DIVERGED_ORIGIN_COUNTLESS_SENTENCE = "local and origin have diverged, showing origin's";

/** The relation sentence for the side that is served: only `diverged` names the side it shows. `counts` holds the
 *  `{ahead}` and `{behind}` the truth line measured; a sentence whose every `{name}` is held is the counted one above
 *  (byte for byte), and otherwise the count-free one. */
export function relationSentence(
  relation: DocsTreeOk['ref']['relation'], side: DocsTreeOk['ref']['side'], counts: Readonly<Record<string, number>>,
): string {
  const counted = relation === 'diverged' && side === 'origin' ? RELATION_DIVERGED_ORIGIN_SENTENCE : RELATION_SENTENCE[relation];
  const held = [...counted.matchAll(/\{([A-Za-z]+)\}/g)].every((m) => Object.hasOwn(counts, m[1] ?? ''));
  if (held) return counted;
  return relation === 'diverged' && side === 'origin'
    ? RELATION_DIVERGED_ORIGIN_COUNTLESS_SENTENCE
    : RELATION_COUNTLESS_SENTENCE[relation] ?? counted;
}

/** The one badge text, for rows and leaf headers alike (spec 4.6: `draft · modified`, `draft · new`). */
export const ENTRY_BADGE_TEXT: Record<EntryBadge, string> = {
  'modified': 'draft · modified',
  'new': 'draft · new',
  'deleted': 'draft · deleted',
  'typechange': 'draft · type changed',
  'conflicted': 'draft · conflicted',
  'withheld': 'draft · withheld',
};

/** Why an overlaid draft is not shown (spec 4.5's leaf-withheld banner, followed there by "Showing the committed
 *  version."). */
export const WITHHELD_SENTENCE: Record<WithheldReason, string> = {
  'too-large': 'The draft is too large for Docs to read.',
  'unreadable': 'The draft could not be read on the fleet box.',
  'not-a-file': 'The draft is not a regular file.',
};

/** The client slots (spec 4.3, 4.7, verbatim). `{contentType}` is filled by `slotSentence`. */
export const DOCS_SLOT_SENTENCE: Record<DocsClientSlot['s'], string> = {
  'auth': 'Sign in to read Docs.',
  'unreachable': 'The server could not be reached; Docs needs a connection.',
  'no-docs-route': 'This server predates Docs; update the server box.',
  'unexpected-response': 'The server answered {status} ({contentType}).',
};

type TriedResult = NonNullable<DocsFailureContext['tried']>[number]['result'];

/** One step of `unresolved-ref`'s `tried` chain, as the failure view lists it. */
export const TRIED_RESULT_TEXT: Record<TriedResult, string> = {
  'resolved': 'resolved',
  'absent': 'not found',
  'dangling': 'points at a missing branch',
  'malformed': 'malformed',
  'not-a-commit': 'not a commit',
};

/** `unresolved-ref {hint: 'tag'}` (spec 4.7). */
export const UNRESOLVED_TAG_HINT = 'A tag has that name but does not point to a commit.';

/** A word this build does not know, from a newer server (spec 4.7, verbatim): never folded into a known one. */
export function unknownWordSentence(word: string): string {
  return fillSentence("The server answered '{word}', which this app version does not know; reload to update.", { word });
}

/** Fill every `{name}` in `template` from `fields`, in one pass: a field that is absent renders `?`, and a value
 *  that itself holds braces is not filled again. */
export function fillSentence(template: string, fields: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{([A-Za-z]+)\}/g, (_m: string, name: string) =>
    Object.hasOwn(fields, name) ? String(fields[name]) : '?');
}

/** A byte count in KiB, rounded up, so a non-empty file never reads as 0. */
export function kib(bytes: number): string {
  return `${Math.ceil(bytes / 1024)} KiB`;
}

/** A byte count in MiB, a whole number when it is one, else to one decimal rounded up (X2 P1: the range read's sizes,
 *  so "64 MiB" reads as the ceiling it is and a file one byte over it never reads as the ceiling). */
export function mib(bytes: number): string {
  const whole = bytes / 1048576;
  return Number.isInteger(whole) ? `${whole} MiB` : `${(Math.ceil(whole * 10) / 10).toFixed(1)} MiB`;
}

/** The words of a range read and of Markdown in parts (X2 P1, spec 4.3). */
export const DOCS_RANGE_TEXT = {
  reading: 'Reading {done} of {total}…',
  cancel: 'Cancel',
  cancelled: 'Reading stopped. Nothing was kept.',
  readAgain: 'Read it',
  overCeiling: 'This file is {size}; Docs reads files up to {cap}.',
  noDigest: 'Docs can read this file only over a secure connection (HTTPS): it checks every part it reads, and this page cannot.',
  mismatch: 'Docs stopped reading this file: a part it received was not the one it asked for.',
  threw: 'Docs could not finish reading this file: the read failed in this page. Try again, or Download it.',
  imageNoHeader: 'Docs could not read this image’s size from its header, so it does not show it here; Download it instead.',
  imageSide: 'This image is {w} × {h} pixels; Docs shows images up to {side} pixels a side here. Download it instead.',
  imagePixels: 'This image is {w} × {h} pixels; Docs shows images up to {px} megapixels here. Download it instead.',
  imageMismatch: 'This file is not the image type its name says, so Docs does not show it.',
  downloadOnly: 'This file is {size}; Docs offers it as a Download.',
  partBar: 'Part {k} of {n}',
  partPrevious: 'Previous part',
  partNext: 'Next part',
  partContinued: 'This part continues the one before it.',
  sourceParts: 'This file is {size}; it is shown as source in parts of at most {part}.',
  partPreparing: 'Preparing the parts of this document ({k} of {n})…',
  fragmentUnknown: 'The place this link names may be in a part Docs could not prepare, so the first part is shown.',
} as const;

/** A commit's short form: its first 8 hex characters, everywhere (refinement (s)). */
export function shortCommit(sha: string): string {
  return sha.slice(0, 8);
}

/** The sentence for one failure body: a known word's sentence filled from the body's own context (sizes in KiB), or its
 *  fallback when the answer omits a field the sentence names, or the unknown-word sentence naming the word. */
export function failureSentence(body: DocsFailureBody): string {
  const word: string = body.failure;
  if (!isDocsFailureWord(word)) return unknownWordSentence(word);
  const detail = word === 'helper-unavailable' ? body.detail : undefined;
  if (typeof detail === 'string' && Object.hasOwn(HELPER_UNAVAILABLE_DETAIL_SENTENCE, detail)) {
    return HELPER_UNAVAILABLE_DETAIL_SENTENCE[detail]!;
  }
  const fields: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(body)) {
    if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) fields[name] = value;
  }
  if (typeof body.size === 'number') fields['size'] = kib(body.size);
  if (typeof body.cap === 'number') fields['cap'] = kib(body.cap);
  return fillFirstComplete([DOCS_FAILURE_SENTENCE[word], ...(DOCS_FAILURE_FALLBACK_SENTENCE[word] ?? [])], fields);
}

/** The first of `templates`, ordered from the most to the least specific, whose every `{name}` `fields` holds, filled; the first
 *  template when none is whole (so the last of a list names no field). The one place a sentence picks its fallback. */
export function fillFirstComplete(templates: readonly string[], fields: Readonly<Record<string, string | number>>): string {
  const holdsAll = (t: string): boolean => [...t.matchAll(/\{([A-Za-z]+)\}/g)].every((m) => Object.hasOwn(fields, m[1] ?? ''));
  return fillSentence(templates.find(holdsAll) ?? templates[0] ?? '', fields);
}

/** The sentence for a client slot; an `unexpected-response` with no content-type header says so in words. */
export function slotSentence(slot: DocsClientSlot): string {
  if (slot.s !== 'unexpected-response') return DOCS_SLOT_SENTENCE[slot.s];
  return fillSentence(DOCS_SLOT_SENTENCE['unexpected-response'],
    { status: slot.status, contentType: slot.contentType === '' ? 'no content type' : slot.contentType });
}

/** The file-read words that mean the listing moved under the read (spec 4.3 item 1): the visit re-lists the tree
 *  once automatically, then shows "changing, Retry". Declared here, beside the sentences, because this is the one
 *  PWA file single-definition.test.ts's archive-door census lets spell the third word quoted on a code line. */
export const DOCS_RELIST_WORDS: ReadonlySet<DocsFailure> =
  new Set<DocsFailure>(['unknown-commit', 'draft-changed', 'worktree-moved', 'worktree-gone']);

/** Why a Markdown link on a Docs page is inert (spec 4.11, the `DocLink` arm "everything else"): a `resolveDocRef`
 *  refusal, a self-contained scheme (`data`, `blob`), or the reason `githubBlobUrl` gives no link for an in-repo
 *  file outside the Docs sections. */
export type DocLinkInertReason =
  | Extract<DocRefResolution, { kind: 'refused' }>['why']
  | Extract<DocRefResolution, { kind: 'self-contained' }>['scheme']
  | Extract<GithubLink, { ok: false }>['why'];

/** The first half of an inert link's title, `<sentence>: <raw>` (spec 4.11). */
export const DOC_LINK_INERT_SENTENCE: Record<DocLinkInertReason, string> = {
  'empty': 'This link has no target',
  'malformed': 'This link is not a well-formed URL (it may hold a space, a control character or a backslash)',
  'scheme': 'This link uses a scheme Docs does not open',
  'protocol-relative': 'This link names another host without a scheme',
  'root-relative': 'This link points at a server path, not at a document',
  'above-root': 'This link climbs above the repository',
  'bad-path': 'This link names a path Docs cannot address',
  'data': 'This link carries its own content, which Docs does not open',
  'blob': 'This link points at an object made inside a browser, which Docs does not open',
  'no-github-origin': 'This file is outside the Docs sections, and the repository has no GitHub origin',
  'not-on-origin': 'This file is outside the Docs sections, and this branch is not on GitHub',
  'uncommitted': 'This file is outside the Docs sections, and it is not committed',
  'bad-slug': "This file is outside the Docs sections, and the repository's GitHub name cannot be linked",
  'bad-target': 'This file is outside the Docs sections, and its branch or path cannot be linked',
};

/** The whole title of a link `DocLink` renders with no Docs page around it (no `DocLinkContext`). */
export const DOC_LINK_OUTSIDE_PAGE = 'Links open only inside a Docs page';

/** Why `DocImage` draws no image (spec 4.11: "Image not loaded: {reason}"): rendered outside a Docs page;
 *  `imagePinFor`'s three refusals; a document that is not a raster or an SVG (`not-image`); an http or https image
 *  (`external`: Docs never loads one); a listed size over its class cap (`too-large`, spec 5.5); an anchor; an
 *  in-repo file outside the Docs sections (`repo`); a self-contained scheme; or a `resolveDocRef` refusal. A
 *  `mailto:` source is `scheme`. */
export type DocImageRefusal =
  | 'outside-page'
  | Extract<ImagePin, { ok: false }>['why']
  | 'not-image' | 'external' | 'too-large' | 'fragment' | 'repo'
  | Extract<DocRefResolution, { kind: 'self-contained' }>['scheme']
  | Extract<DocRefResolution, { kind: 'refused' }>['why'];

/** The `{reason}` of "Image not loaded: {reason}", one per refusal. `too-large` fills `{size}` and `{cap}` in KiB. */
export const DOC_IMAGE_REFUSED_SENTENCE: Record<DocImageRefusal, string> = {
  'outside-page': 'images load only inside a Docs page',
  'absent': 'no file Docs can show is at that path',
  'deleted-in-worktree': 'the draft deletes it in the worktree',
  'draft-withheld': 'its draft is withheld or changed type, and the committed bytes are not shown in its place',
  'not-image': 'it is not an image Docs shows (PNG, JPEG, GIF, WebP or SVG)',
  'external': 'it is on another site, and Docs never loads images from other sites',
  'too-large': 'it is {size}; Docs shows images up to {cap}',
  'draft-unhashed': 'Docs could not check its draft in this page',
  'fragment': 'it names a place in this page, not an image',
  'repo': 'it is outside the Docs sections',
  'data': 'it carries its own bytes, which Docs does not load',
  'blob': 'it points at an object made inside a browser, which Docs does not load',
  'empty': 'it has no source',
  'malformed': 'its source is not a well-formed URL (it may hold a space, a control character or a backslash)',
  'scheme': 'its source uses a scheme Docs does not load images from',
  'protocol-relative': 'its source names another host without a scheme',
  'root-relative': 'its source is a server path, not a document',
  'above-root': 'its source climbs above the repository',
  'bad-path': 'its source names a path Docs cannot address',
};

/** The rest of `DocImage`'s words (spec 4.11). `refused` is filled with `{reason}`, `loaderFailed` with `{error}`. */
export const DOC_IMAGE_TEXT = {
  refused: 'Image not loaded: {reason}',
  load: 'Load image',
  openExternal: 'Open image externally',
  openViewer: 'Open in viewer',
  draft: 'draft',
  uncommittedNotShown: 'uncommitted change not shown',
  loading: 'Loading image…',
  loaderFailed: 'Image not loaded: the request failed ({error}).',
} as const;

/** The `why` of a client-built `malformed-answer` when a docs-show answer holds no bytes in the field its encoding
 *  names (`downloadDocFile`, `DocImage`), and when an SVG path is answered as another class (`DocImage`). */
export const DOCS_SHOW_NO_BYTES = 'the answer held no bytes';
export const DOCS_SHOW_NOT_SVG = 'an SVG path was answered as another class';

/** The words of the index, project, section, directory and leaf views (spec 4.4, 4.7; refinements (b), (c), (r)).
 *  `{field}`s are filled by `fillSentence`; `{s}` is `''` for a count of one and `'s'` otherwise. The spec's own
 *  phrases are copied verbatim (docs-screen.test.tsx pins them); `redirectNullBranch` is refinement (c)'s sentence,
 *  which replaces spec 4.7's "that checkout is detached" because `branch: null` also covers an unmeasured read. */
export const DOCS_VIEW_TEXT = {
  indexHead: "Each project's default branch, read from the fleet box.",
  indexConfiguredBranch: 'Opens {branch}',
  configuredBranchGone: 'Configured branch {branch} is unavailable. Showing the Git default branch.',
  fallbackNotOnDefault: 'This page is not on the default branch yet. Shown from {branch}.',
  fallbackGoneToDefault: 'Branch {gone} is no longer in the repository. This page is now on the default branch.',
  fallbackGoneToCarrier: 'Branch {gone} is no longer in the repository, and this page is not on the default branch. Shown from {branch}.',
  fallbackAlsoOn: 'Also on:',
  fallbackLineUnsupported: "Other branches could not be checked: the fleet box's ccd predates this check; roll out a newer release.",
  fallbackLineUnmeasured: 'Other branches could not be checked: {sentence}',
  fallbackLineNoRoute: 'Other branches could not be checked: this server is older than this check; update the server box.',
  fallbackLineBounded: 'Other branches could not all be checked: the check stopped at its limit of comparisons.',
  fallbackLineRefsChecked: "Docs checked the newest {checked} of the repository's {refs} branch refs (a branch both here and on origin counts twice).",
  fallbackListCapped: 'Docs lists at most {max} branches.',
  fallbackLineShallow: "Other branches could not all be checked: the repository's history is shallow, so Docs cannot compare a branch's two copies, and trying again will not help.",
  fallbackLineCompareTimedOut: "Other branches could not all be checked: comparing a branch's two copies did not finish in time.",
  // W90: under the not found of a page a fallback landed on in this visit. A reader never saw the lookup, so none is named.
  fallbackLandingBranch: 'This page was found on branch {branch}, but this read of that branch does not have it. The branch may have moved.',
  fallbackLandingDefault: 'This page was found on the default branch, but this read of it does not have it.',
  fallbackLandingConfiguredGone: "Other branches were not checked: the configured default branch {branch} is gone, and this view already fell back to the repository's default branch.",
  filterProjects: 'Filter projects',
  filterEntries: 'Filter this listing',
  noDocs: 'Projects with no docs ({n})',
  indexUnlisted: '{n} folder{s} not listed (names Docs cannot address).',
  indexUnwalked: '{n} project{s} not checked (Docs ran out of time listing them).',
  duplicate: 'same repository as {other}',
  partOf: 'part of {owner}',
  partOfUnknown: 'part of a repository outside the projects folder',
  fetched: 'fetched {age}',
  neverFetched: 'never fetched',
  sectionAbsent: 'not in this repository at {short}',
  sectionNotDir: 'is not a directory at {short}',
  sectionDrafts: '{n} draft{s}',
  sectionWithheld: '{n} withheld',
  treeUnlisted: '{n} file{s} not listed (names Docs cannot address).',
  opaque: 'Drafts inside nested repositories are not shown: {dirs}.',
  emptyListing: 'Nothing is listed here.',
  missing: 'Not in this listing at {short}.',
  sectionUnserved: "The fleet box does not serve this section yet; it appears once Overlord on that box is updated.",
  versionUnknownCommit: "This box's copy of the repository has no commit {short}.",
  openDraftView: 'Open the draft view',
  loading: 'Loading…',
  noPreview: 'No preview ({size})',
  symlink: 'This is a symbolic link in the repository; Docs does not follow it.',
  submodule: 'This is a git submodule; Docs does not open it.',
  nothingToShow: 'There is no committed version of this file to show here.',
  changing: 'The listing changed while Docs read this file.',
  /** After `changing`, for a Download a re-list interrupted: it is never saved on its own. */
  tapDownloadAgain: 'Tap Download again.',
  source: 'Source',
  download: 'Download',
  downloadFailed: 'Download failed: {sentence}',
  redirecting: 'Opening {owner}…',
  redirectNullBranch:
    "That checkout is not on a named branch, or its branch could not be read; showing {owner}'s default branch.",
  redirectBadBranch: "That checkout's branch {branch} is not one Docs can address; showing {owner}'s default branch.",
  redirectLoop: 'Docs did not follow it: the owner named for this folder leads back to this folder.',
  indexLink: 'Docs index',
  /** X2 P4.1: the index's newest names. `{n}` is the docs beyond the names shown. */
  newestMore: '{n} more',
  /** The "N more" link's accessible name: the section and the project it opens. */
  newestMoreLabel: '{n} more {section} in {project}',
  /** The accessible name of one project's list of a section's newest docs. */
  newestListLabel: '{project}: {section}',
  newestTruncated: 'Some newest names were left out to keep this index small; the counts are whole.',
} as const;

/** A count's plural suffix for `{s}`. */
export function pluralS(n: number): string {
  return n === 1 ? '' : 's';
}

/** The header's words (spec 4.4's layout; spec 4.5's truth line, freshness chip and actions; W5 part 1 Task 10). The
 *  chip's texts are spec 4.5's table, verbatim; the rest fill its silences in the same register. `{age}` and `{okAge}`
 *  are `formatAge`'s, `{n}` a count of whole seconds, `{sentence}` a failure's or a client slot's sentence, and
 *  `{badge}` is `ENTRY_BADGE_TEXT`'s (or `sourceDraftUnbadged`). */
export const DOCS_HEAD_TEXT = {
  back: 'Up one level',
  crumbs: 'Docs path',
  crumbsMore: 'Show the whole path',
  index: 'Docs',
  servedOrigin: 'origin/{name}',
  servedLocal: '{name} (local)',
  danglingHead: 'origin/HEAD points at a missing branch',
  copyCommit: 'copy commit',
  copied: 'copied',
  copyFailed: 'copy failed',
  sourceCommitted: 'committed',
  sourceViewCommitted: 'committed (view=committed)',
  sourceDraft: '{badge} in {label}',
  sourceDraftUnbadged: 'draft',
  sourceNone: 'nothing opened',
  sourceVersion: 'version {short}',
  backToLatest: 'Back to the latest',
  updatedTo: 'Updated to {short}',
  github: 'View on GitHub',
  /** The full head's row shows this word beside its icon; the link's name stays `github` (desk-nav Part B, D-8101). */
  githubShort: 'GitHub',
  githubMayDiffer: "GitHub's copy may differ from this view",
  githubOff: 'View on GitHub: {reason}',
  openCommitted: 'Open committed version',
  /** The console's one explicit way to a browser tab of its own: the document, at the place the reader is on. The anchor's name is
   *  these words and `NEW_TAB_WORDS` (`lib/docTab.ts`); its visible text adds a decorative arrow. */
  openInBrowser: 'Open in browser',
  share: 'Share',
  shareUpdating: 'Updating to {short}…',
  export: 'Export',
  exportPlainView: 'Export (plain view)',
  exportBusy: 'Export: {state}',
  exportPlainShown: 'Showing the plain view, which Export saves.',
  exportPlainHint: 'Export saves the plain view: its button turns the reader off on this page first.',
  shareBusy: 'Share: {state}',
  more: 'Page details',
  moreNever: 'Page details (never fetched)',
  moreFailed: 'Page details (freshness problem)',
  freshNone: 'no origin',
  freshNever: 'never fetched ↻',
  freshOk: 'fetched {age} ↻',
  freshLocalOnly: 'local only ↻',
  freshFailed: 'fetch failed {age}: {sentence} · last good {okAge} ↻',
  freshNeverGood: 'never',
  freshFetching: 'fetching…',
  freshSoon: 'fetched moments ago; again in {n}s',
  freshStaleLock: 'stale lock on {ref}',
  freshStaleLockUnnamed: 'stale lock (the answer named no ref)',
  freshLocalRef: 'local ref; fetch does not change it',
  freshRelistFailed: 're-list failed: {sentence} ↻',
  freshRefreshFailed: 'refresh failed: {sentence} ↻',
  worktreeMain: 'main checkout',
  worktreeWorkspace: 'workspace {name}',
  worktreeOther: 'another worktree',
} as const;

/** The reader's tools as the one bar names them (the library 1.1 take-up plan, refinement (j)): each the accessible name
 *  of an icon button, the library's own words for its bar's tools. */
export const DOCS_TOOL_TEXT: Record<ReaderCommand, string> = {
  jump: 'Quick jump',
  settings: 'Reading settings',
  contents: 'Contents',
  outline: 'Outline',
};

/** Why View on GitHub gives no link (spec 3.11's refusals), as "View on GitHub: {reason}". */
export const GITHUB_REFUSAL_TEXT: Record<Extract<GithubLink, { ok: false }>['why'], string> = {
  'no-github-origin': 'no GitHub origin',
  'not-on-origin': 'not pushed',
  'uncommitted': 'not committed',
  'bad-slug': "the repository's GitHub name cannot be linked",
  'bad-target': 'this branch or path cannot be linked',
};

/** The banners' words (spec 4.5's table, verbatim but for `{be}`; W5 part 1 Task 10). `{s}` is `pluralS`'s; `{be}`
 *  is `is` for one draft and `are` otherwise (D-5502); `{label}` is
 *  `worktreeLabel`'s; `{served}` is `servedRefText`'s; `{why}` in `skipped` is the distinct reasons joined by `, `. */
export const DOCS_BANNER_TEXT = {
  defaultHint: '{n} uncommitted doc{s} in {label} on {branch}',
  baseHint: '{n} uncommitted doc{s} in {label} {be} based on local {branch} at {short}; this page shows {served}',
  openLocalView: 'Open the local view',
  ambiguous: 'Two or more worktrees hold {branch}, so drafts are not shown:',
  untrusted: 'The worktree holding {branch} failed the ownership check ({why}); drafts are not shown.',
  unreadable: 'Drafts could not be read ({step}); showing committed only.',
  unsettled: 'The worktree changed while Docs read it; showing committed only.',
  retry: 'Retry',
  tooMany: '{count} uncommitted files is over the limit; showing committed only.',
  skipped: '{k} worktree records for {branch} were skipped ({why}).',
  caveatHash: 'Some drafts were found by content hash.',
  caveatFilters: 'Clean/smudge filters were bypassed; drafts show raw working-tree bytes.',
  showingCommitted: 'Showing the committed version.',
  deleted: 'Deleted in {label} (uncommitted).',
  typechange: 'Its type changed in {label}; the draft is not read.',
  conflicted: 'Contains unresolved merge-conflict markers.',
  notContained: 'Commit {short} is no longer on {served} (the branch was rewritten).',
  relist: 'Re-list',
  draftAssets: 'This draft page embeds {k} uncommitted asset{s}.',
  viewCommitted: 'Showing the committed version at {short}.',
  backToDraft: 'Back to the draft',
  version: 'Showing the version at {short}, not the latest on {served}.',
  notContainedVersion: 'Commit {short} is not on {served}; it comes from another branch.',
} as const;

/** The served ref as the truth line and the banners name it (spec 4.5): `origin/<b>` when the origin side is served,
 *  `<b> (local)` when the local side is; the full refname (`ref.served`) goes in a `title` beside it. */
export function servedRefText(ref: DocsTreeOk['ref']): string {
  return fillSentence(ref.side === 'origin' ? DOCS_HEAD_TEXT.servedOrigin : DOCS_HEAD_TEXT.servedLocal, { name: ref.name });
}

/** A worktree as the truth line and the banners name it (spec 4.5): "main checkout", "workspace <last segment>", or
 *  the path's last two segments; the full path goes in a `title` beside it. */
export function worktreeLabel(w: { readonly path: string; readonly class: 'main' | 'workspace' | 'other' }): string {
  const parts = w.path.split('/').filter((s) => s !== '');
  switch (w.class) {
    case 'main':
      return DOCS_HEAD_TEXT.worktreeMain;
    case 'workspace':
      return fillSentence(DOCS_HEAD_TEXT.worktreeWorkspace, { name: parts.at(-1) ?? w.path });
    case 'other':
      return parts.slice(-2).join('/');
  }
}

// ===== Share (spec 4.7, 4.16; native Docs reader W5, Share) =====
// Share's words: the sheet's own, a link's text, the refusal sentences and the notes, each map keyed by Share's own
// closed word so a new word is a compile error until it has its sentence. Every `{field}` is a value `shareTargetFor`
// computes from the tree answer: a short commit, a served ref, a closed worktree label, a badge's text, a count, the
// repository's slug; never a path on the fleet box, and never a document's text.

/** The share sheet's own words (spec 4.16). */
export const SHARE_SHEET_TEXT = {
  title: 'Share',
  share: 'Share…',
  copy: 'Copy link',
  copied: 'Link copied.',
  copyRefused: 'The clipboard refused the link. It is selected below; copy it by hand.',
  shareFailed: 'Sharing did not finish. Copy link still works.',
  field: 'The link to share',
} as const;

/** A link's text (spec 4.16 "Text"): a leaf, a directory or a section by its own repo path, the project page by its
 *  name alone. Never the document's h1 or `<title>`, which its author controls. */
export const SHARE_TEXT = {
  path: '{project} · {path} at {short}',
  project: '{project} at {short}',
} as const;

const NO_GITHUB_LINK = 'No GitHub link for this project.';

/** Why Share sends no link (spec 4.16's refusal table), each without Export's clause, which `shareRefusalSentence`
 *  adds on a page that offers Export. `{short}` is the short commit; `{withheld}` is `WITHHELD_SENTENCE`'s reason
 *  without its full stop (refinement (j)). `bad-slug` says what `no-github-origin` says, under its own key. */
export const SHARE_SENTENCE: Record<ShareRefusal, string> = {
  'no-github-origin': NO_GITHUB_LINK,
  'bad-slug': NO_GITHUB_LINK,
  'bad-target': 'Docs could not build a GitHub link for this page.',
  'not-on-origin': 'Commit {short} is not on origin; push it to share.',
  'unmeasured': 'Docs could not measure whether origin has {short}; Refresh, then share.',
  'new-draft': 'Not committed yet, so GitHub has nothing to show.',
  'new-withheld': 'Not committed yet, and Docs did not read it ({withheld}); nothing to share or export.',
  'version-unmeasured': 'Docs cannot tell whether origin has {short}, so it gives no link to this version.',
};

/** Export's clause (spec 4.16), and the refusals that take it on a page that offers Export. THE SEAM FOR EXPORT
 *  (refinement (c)): until Export ships no page offers it, so every caller passes `exportOffered: false` and no
 *  sentence carries the clause. Export's run passes its own availability and changes no sentence here. */
export const SHARE_EXPORT_CLAUSE = 'Export makes a file you can send.';
export const SHARE_EXPORT_CLAUSE_FOR: ReadonlySet<ShareRefusal> =
  new Set<ShareRefusal>(['no-github-origin', 'bad-slug', 'bad-target', 'new-draft', 'version-unmeasured']);

/** A refusal's sentence, filled from its fields, with Export's clause when the page offers Export. */
export function shareRefusalSentence(why: ShareRefusal, fields: ShareFields, exportOffered: boolean): string {
  const sentence = fillSentence(SHARE_SENTENCE[why], fields);
  return exportOffered && SHARE_EXPORT_CLAUSE_FOR.has(why) ? `${sentence} ${SHARE_EXPORT_CLAUSE}` : sentence;
}

/** The sheet's notes (spec 4.16's table). `{label}` is `closedWorktreeLabel`'s; `{badge}` is `ENTRY_BADGE_TEXT`'s;
 *  `{served}` is `servedRefText`'s; `{slug}` is the repository's `owner/name`; `{k}`, `{s}` and `{be}` count the drafts
 *  a listing's link leaves out (refinement (i)). W6 adds Export's "viewable copy" sentence to `html-source`. */
export const SHARE_NOTE: Record<ShareNote, string> = {
  'access': "Opens on GitHub ({slug}). People without access see GitHub's 404.",
  'html-source': 'GitHub shows this page as source.',
  'onRef-not-contained': 'Commit {short} is no longer on {served}; GitHub may stop serving it.',
  'onRef-unmeasured': 'Docs could not tell whether {short} is still on {served}.',
  'drafts-excluded':
    'Drafts are not included: the link opens the committed version at {short}; {label} has uncommitted changes to this doc.',
  'view-committed': 'Uncommitted changes in {label} are not included.',
  'admitted-committed': '{badge} in {label}; the link opens the committed version.',
  'dir-drafts': '{k} uncommitted doc{s} here {be} not included.',
};

/** One note's sentence, filled from its fields. */
export function shareNoteSentence(line: ShareNoteLine): string {
  return fillSentence(SHARE_NOTE[line.note], line.fields);
}

/** A worktree as Share and Export name it: the closed label of spec 4.17, "main checkout", "workspace
 *  <last segment>" (class `workspace` only) or "another worktree" (refinement (b)). Never another segment of the path,
 *  which the truth line's `worktreeLabel` may show. The notes never leave the browser: `navigator.share` receives only
 *  `{url, title, text}`, Copy link writes only the URL, and the notes are drawn in the sheet alone. The label is closed
 *  so that the sheet never shows a fleet path, and so that Export, which carries it in a file's provenance, inherits
 *  the same closed words. A workspace path with no segment reads as another worktree, never as the path. */
export function closedWorktreeLabel(w: { readonly path: string; readonly class: 'main' | 'workspace' | 'other' }): string {
  switch (w.class) {
    case 'main':
      return DOCS_HEAD_TEXT.worktreeMain;
    case 'workspace': {
      const last = w.path.split('/').filter((s) => s !== '').at(-1);
      return last === undefined ? DOCS_HEAD_TEXT.worktreeOther : fillSentence(DOCS_HEAD_TEXT.worktreeWorkspace, { name: last });
    }
    case 'other':
      return DOCS_HEAD_TEXT.worktreeOther;
  }
}

// ===== Export (spec 4.7, 4.17; native Docs reader W5, Export) =====
// Export's words: the sheet's own, the file's fixed sentences, the provenance's labels and the two closed maps. Every
// `{field}` is a count, a commit, a closed label, a badge's text, a served ref or a time; never a path on the fleet box,
// a failure's detail, or a document's text.

/** The export sheet's own words and the sentences the file carries (spec 4.17). `{k}`/`{s}` count; `{error}` is an
 *  error's `name` only. `banner` is spec 4.17's drafts banner, `{label}` the closed worktree label. */
export const EXPORT_TEXT = {
  title: 'Export',
  building: 'Building…',
  save: 'Save {name} ({size})',
  couldNotStart: 'Export could not start ({error}).',
  failed: 'Export failed ({error}).',
  tooLarge: 'Too large to export; use Download.',
  retry: 'Retry',
  deferred: '{k} image{s} not loaded; tap Load image first.',
  provenance: 'Where this copy came from',
  notListed: 'not in this listing at {short}',
  missing: '{k} image{s} not included.',
  plainBlocks: '{k} code block{s} left plain: {sentence}.',
  colouringDropped: 'Code colouring was dropped to fit the file size limit.',
  draftNotIncluded: '{badge} in {label}; not included.',
  plainView: "Docs' plain view; the rich view's layout is not kept.",
  banner: 'Draft, not committed. This copy includes uncommitted changes from {label} on {branch}. Based on commit '
    + '{commit} ({served}). It is not on GitHub. Content fingerprint sha256:{fp}. Read {time}.',
  bannerImages: 'It embeds {k} uncommitted image{s}.',
  // A mockup's export (spec 5.6.9; completion plan Task 9). `{k}`/`{s}` count; `{label}` is the closed worktree label.
  /** The sheet's confirm before Save, when the file inlines uncommitted files. */
  draftConfirm: 'This file includes {k} uncommitted file{s} from {label}.',
  /** A page the pre-scan refused: the file holds its source as text, and says so. */
  mockupRefused: 'This page was too complex to render, so this file holds its source as text.',
  /** The title of the frame that holds the snapshot, `{name}` the file's name. */
  mockupFrame: 'Snapshot of {name}',
  mockupInlined: 'Files inlined in this copy',
  mockupOmitted: 'Files not inlined in this copy',
  mockupLinks: 'Links in this page',
  /** One inlined file: `{path}` its repo path, `{size}` its size, `{source}` one of `fileCommitted` and `fileDraft`. */
  inlinedFile: '{path} ({size}, {source})',
  fileCommitted: 'committed',
  fileDraft: 'uncommitted draft',
  /** The provenance's count of diagram blocks that stay as source (base 5.6.9's table): `{m}` the count, `{s}` its plural and
   *  `{es}` the verb's (`1 diagram appears`, `2 diagrams appear`). */
  mockupDiagrams: '{m} diagram{s} appear{es} as source',
  /** What rests on the file's content-security policy and is not rewritten by the snapshot (spec 5.6.9, M5.B10). */
  mockupCss: 'Styles that use image-set() or escapes inside url() are not rewritten in this copy; the content-security '
    + 'policy in this file stops them loading anything.',
} as const;

/** The provenance block's labels (spec 4.17 "Provenance"); the same facts are written as `ccrc:*` metas. */
export const EXPORT_FACT = {
  project: 'Project',
  path: 'Path',
  served: 'Served',
  commit: 'Commit',
  link: 'On GitHub',
  committedLink: 'Committed version on GitHub',
  noLink: 'No GitHub link',
  source: 'Source',
  exported: 'Exported',
  view: 'View',
} as const;

/** A placeholder's sentence, one per class of missing image (spec 4.17; M4.EX5): closed, no `{field}`. */
export const EXPORT_MISSING_SENTENCE: Record<ExportMissing, string> = {
  'refused': 'Image not included: the page did not show it.',
  'external': 'Image not included: it is on another site.',
  'deferred': 'Image not included: it was not loaded on the page.',
  'failed': 'Image not included: it did not load.',
  'timed-out': 'Image not included: it was still loading.',
  'over-size': 'Image not included: the file had no room left for it.',
};

/** Why a class of code block is plain (spec 4.17; M4.EX18): closed, no `{field}`; `EXPORT_TEXT.plainBlocks` puts the
 *  count beside it. */
export const EXPORT_PLAIN_SENTENCE: Record<ExportPlain, string> = {
  'over-cap': 'over the block size limit',
  'page-ceiling': 'past a page highlighting limit',
  'timeout': 'highlighting took too long',
  'too-large': 'highlighted output too large',
  'failed': 'highlighting failed',
  'no-worker': 'this browser has no highlight worker',
};

/** What a disabled Export reads, by why it waits (spec 4.17's "When it is offered"; refinement (j)). */
export const EXPORT_WAIT_TEXT: Record<ExportWait, string> = {
  'formatting': 'Formatting…',
  'highlighting': 'Highlighting…',
  'gate': 'Choose Format or Show as text first',
  'image-failed': 'Image not loaded',
  'render-first': 'Render the mockup first',
  'preparing': 'Preparing…',
};

// ===== Mockup viewer (spec 4.7, 5.6.7, 5.6.8; native Docs reader C2, Task 8) =====
// The viewer's words, in ONE block so it can be reviewed and revised as one. The quoted phrases are the spec's own; the
// rest say only what the viewer shows or does, and nothing it does not (no promise and no control the spec leaves out).
// `{field}`s are filled by `fillSentence`; `{s}` is `pluralS`'s.

/** The viewer's own words. `Source` and `Download` are `DOCS_VIEW_TEXT`'s. */
export const MOCKUP_TEXT = {
  tooComplex: 'Too complex to render — shown as source',
  /** Why a page is not rendered: `{reason}` is `MOCKUP_REFUSAL_SENTENCE`'s. */
  refusal: 'Not rendered: {reason}.',
  /** The pre-scan's measured counts, and the limits it held them to (`policy.ts`'s values). */
  measured: 'Measured: depth {depth}, {tags} tags, {formatting} formatting elements open. '
    + 'Limits: depth {maxDepth}, {maxTags} tags, {maxFormatting} formatting elements open, {maxAttributes} attributes on one tag.',
  render: 'Render mockup · {size}',
  tooLarge: 'Too large to render; use Download.',
  /** X2 P6.2: a page whose modules or fetched files do not fit the asset budget (spec 4.8; `MOCKUP_MAX_ASSETS` and
   *  `MOCKUP_MAX_ASSET_BYTES`). It does not run, and Source and Download stay. */
  overBudget: 'Not rendered: the modules and files this page loads are over the limit of {n} files and {size} in all. Use Download to open it outside Docs.',
  /** X2 P6.2 (fix round 1 of review 4066, A1): with scripts run, a script, module or fetched file the page loads would make
   *  the built page longer than Docs frames (`MOCKUP_MAX_SRCDOC_CHARS`, `{chars}`). It does not run, and Source and Download
   *  stay. */
  overPageCap: 'Not rendered: with its scripts and files written in, this page would be longer than the {chars} characters Docs renders. Use Download to open it outside Docs.',
  embeds: 'embeds {k} uncommitted asset{s}',
  scriptsOff: 'scripts off',
  notLoaded: '{n} not loaded',
  runScripts: 'Run scripts',
  stopScripts: 'Stop scripts',
  /** Wave TW (interactive pages design §1.3 row T18, §6.5): the note directly under a frame whose scripts run, inline only. A
   *  peer connection is a channel the frame's policy does not govern, so a running page can send what it shows. */
  scriptsCanSend: 'Its scripts can send what this page shows to a host they name.',
  loadExternal: 'Load external ({n})',
  fullScreen: 'Full screen',
  newTab: 'New tab',
  close: 'Close',
  frameTitle: 'Mockup: {name}',
  census: 'Assets and references · {loaded} loaded · {notLoaded} not loaded',
  links: 'Links · {n}',
  /** The line closing a fold that lists only its first rows (`MOCKUP_CENSUS_ROW_CAP`): how many more it does not list. */
  moreNotListed: '{n} more not listed',
  upTo: 'up to {size}',
  /** Spec 5.6.4's hint, shown after an external reference's sentence. */
  vendor: 'or vendor it next to the mockup',
  namedInScript: 'named in script text',
  conservative: 'Some assets reserved room for the largest file of their kind, because their size at this commit is not known; '
    + 'assets that came after may have been kept out for lack of room.',
  externalTitle: 'Load external',
  externalNote: 'Those sites will see that you opened this.',
  externalLoad: 'Load',
  externalCancel: 'Cancel',
  navigatedAway: 'This mockup tried to navigate away; links inside mockups do not open.',
  reload: 'Reload mockup',
  /** After a second movement in one view, when the automatic re-list is spent (the register of `DOCS_VIEW_TEXT.changing`). */
  changing: "The listing changed while Docs read this mockup's files.",
  retry: 'Retry',
} as const;

/** What the pre-scan's `why` says, after "Not rendered: " (base 5.6.2). Keyed over the pre-scan's own union, so a reason added
 *  there is a compile error here. */
export const MOCKUP_REFUSAL_SENTENCE: Record<Extract<MockupPrescan, { ok: false }>['why'], string> = {
  'too-deep': 'its elements nest too deeply',
  'too-many-tags': 'it has too many tags',
  'too-many-formatting': 'it keeps too many formatting elements open at once',
  'foreign-markup': 'it puts markup inside SVG or MathML content',
  'too-many-attributes': 'a tag carries too many attributes',
};

/** One census sentence per verdict, exhaustive over `MockupRefVerdict` (every `v` and every `why`; a refused
 *  `why` and a missing one are `DOC_IMAGE_REFUSED_SENTENCE`'s). `external` ends in a comma: `MOCKUP_TEXT.vendor` follows it.
 *  `refusedOrigin` is an origin that is never offered. `unsupported.element` is an element the policy blocks, listed by
 *  its own row; `dropped` is a `srcset` candidate that could not be read. */
export const MOCKUP_VERDICT_SENTENCE = {
  inline: 'loaded into the page',
  kept: { 'fragment': 'kept as written: it names a place in the page', 'self-contained': 'kept as written: it carries its own bytes' },
  external: 'on another site; blocked until Load external is chosen,',
  refusedOrigin: 'on another site; not offered to load',
  unsupported: {
    'kind': 'its file type does not fit what the page uses it for',
    'element': 'an element the policy blocks',
    'css-depth': 'it is nested more than {n} stylesheets deep',
    'module-depth': 'it is imported more than {n} modules deep',
    'cycle': 'it imports a module that imports it back, so Docs does not load it',
    'dynamic': 'a dynamic import, which Docs does not follow',
    'unreadable': 'a module name written with an escape, which Docs does not read',
    'bare': "a module name the page's import map does not name",
    'scan-limit': 'past the most a script may name that Docs reads',
    'html-comment': 'in a script holding an HTML comment opener (<!--), which Docs leaves as written',
  },
  skipped: {
    'too-large': 'its listed size is over the limit for its kind',
    'over-budget': 'kept out by an asset or page size limit',
  },
  failed: 'failed: {sentence}',
  dropped: 'a srcset candidate that could not be read',
  /** Interactive pages plan, LIB.2 (the plan's words; the design's Figure 2 gives "this library could not be loaded"). A listed
   *  library written in from the console's own copy. */
  listed: 'shipped with the console as {library} {version}',
  /** A listed library not written in: its text did not match its digest, or its chunk could not be loaded (the coordinator's
   *  rulings of 2026-12-05 on reviews 5050 G9 and 5052 F2: the sentence names an act that always reads again). */
  listedFailed: {
    'digest': '{library} could not be loaded',
    'load': '{library} could not be loaded, so this page was shown without it. Reload the console once this device has a '
      + 'connection, then open this page again.',
  },
  /** After an external row's sentence, when its address names a listed library at another version. */
  listedShips: 'the console ships {library} {version}',
} as const;

/** A `failed` row's reason: a client slot's or docs word's own sentence, else the two words only the viewer raises. */
export const MOCKUP_FAILED_SENTENCE: Record<'size-mismatch' | 'unexpected-response', string> = {
  'size-mismatch': 'the file is larger than the room reserved for it',
  'unexpected-response': 'the server answered something that was not a Docs answer',
};

/** The sentence for `failure`, a word `loadMockupAssets` kept whole. */
export function mockupFailedSentence(failure: string): string {
  if (failure === 'auth' || failure === 'unreachable' || failure === 'no-docs-route') return DOCS_SLOT_SENTENCE[failure];
  if (failure === 'size-mismatch' || failure === 'unexpected-response') return MOCKUP_FAILED_SENTENCE[failure];
  return isDocsFailureWord(failure) ? failureSentence({ ok: false, failure }) : unknownWordSentence(failure);
}

/** The census sentence of one verdict. `offered`: an `external` verdict's origin is one `Load external` lists. */
export function mockupVerdictSentence(v: MockupRefVerdict, offered: boolean): string {
  switch (v.v) {
    case 'inline':
      return MOCKUP_VERDICT_SENTENCE.inline;
    case 'kept':
      return MOCKUP_VERDICT_SENTENCE.kept[v.why];
    case 'external':
      return offered ? MOCKUP_VERDICT_SENTENCE.external : MOCKUP_VERDICT_SENTENCE.refusedOrigin;
    case 'refused':
      return DOC_IMAGE_REFUSED_SENTENCE[v.why];
    case 'missing':
      return DOC_IMAGE_REFUSED_SENTENCE[v.why === 'absent-at-commit' ? 'absent' : v.why];
    case 'unsupported':
      return fillSentence(MOCKUP_VERDICT_SENTENCE.unsupported[v.why], { n: v.why === 'module-depth' ? MOCKUP_MODULE_MAX_DEPTH : MOCKUP_MAX_CSS_DEPTH });
    case 'skipped':
      return MOCKUP_VERDICT_SENTENCE.skipped[v.why];
    case 'failed':
      return fillSentence(MOCKUP_VERDICT_SENTENCE.failed, { sentence: mockupFailedSentence(v.failure) });
    case 'listed':
      return fillSentence(MOCKUP_VERDICT_SENTENCE.listed, { library: v.file.library, version: v.file.version });
    case 'listed-failed':
      return fillSentence(MOCKUP_VERDICT_SENTENCE.listedFailed[v.why], { library: v.file.library });
  }
}
