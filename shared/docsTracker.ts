// Docs settings, the pure half (X2 Native Docs parity, spec 2026-11-18 section 4.5 "Tracker links", row 5.4, section 7's
// `PUT /api/docs/settings` row): the strict shape check for a stored row or a PUT body, and the server's one widening
// decision. The tracker rule checker and the one place a rule runs (`resolveItemLink`) live in
// `shared/docsTrackerRule.ts` (D-9183), which imports nothing so the parse worker can import it; this file imports
// `shared/api.ts` and `shared/docs.ts`, which the worker cannot. It re-exports the rule core's public names, except
// `resolveItemLink`, so every other importer is unchanged.
//
// L0: this file imports only other `shared/*.ts` modules, because the PWA bundles it. It names no tracker product
// and no host: Settings starts empty, and a rule is the operator's data.
//
// The server validates rule semantics on PUT and decides whether a write widens. The Settings form does not
// validate rules before submitting; the Docs screen decodes settings reads. `resolveItemLink` RUNS a pattern against a
// document's item value, and nothing may do that on a main thread: in the console only the tracker job
// (`pwa/src/lib/trackerLinkJob.ts`), which runs in the parse worker under its own 250 ms budget, may import it. The
// checkers compile a pattern and test it against the EMPTY STRING only, never against a document value.

import { SECRET_MASK, SECRET_MASK_TOO_LARGE } from './api.js';
import { DOCS_REF_MAX_CHARS, isDocsBareRef, isDocsProject, type DocsFailureBody } from './docs.js';
import { checkTrackerRules, type TrackerRule } from './docsTrackerRule.js';

export {
  TRACKER_ITEM_MAX_CHARS, TRACKER_ITEMS_MAX, TRACKER_PATTERN_MAX_CHARS, TRACKER_RULES_MAX, TRACKER_RULE_WHYS,
  checkTrackerRule, checkTrackerRules,
} from './docsTrackerRule.js';
export type { TrackerRule, TrackerRuleCheck, TrackerRulesCheck, TrackerRuleWhy } from './docsTrackerRule.js';

/** The docs settings row: the tracker rules, and a default branch per project (project name to branch name). */
export interface DocsSettings {
  rules: TrackerRule[];
  defaultBranches: Record<string, string>;
}

/** Settings start empty. Nothing names a tracker in code. */
export const EMPTY_DOCS_SETTINGS: DocsSettings = { rules: [], defaultBranches: {} };

/** A rule's name is 1 to 64 characters, with no control characters. */
export const TRACKER_NAME_MAX_CHARS = 64;
/** A template is at most 2048 characters. */
export const TRACKER_TEMPLATE_MAX_CHARS = 2048;
/** A rule names at most 64 projects. */
export const TRACKER_PROJECTS_MAX = 64;
/** The SHAPE bound on a pattern: 1000 characters, so a body with a 201-character pattern still parses and the rule
 *  checker answers `pattern-long`, the reason the console shows. A body past it is refused as malformed. */
export const TRACKER_PATTERN_PARSE_MAX_CHARS = 1000;
/** The SHAPE bound on the rule count: 100, for the same reason (the checker answers `too-many` for 21 to 100). */
export const TRACKER_RULES_PARSE_MAX = 100;
/** At most 500 default branches. */
export const DOCS_DEFAULT_BRANCHES_MAX = 500;

// ---- the shape check -------------------------------------------------------------------------------------------

export type DocsSettingsParse = { ok: true; settings: DocsSettings } | { ok: false; why: string };

const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;

function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x) as unknown;
  return proto === Object.prototype || proto === null;
}

/** True when the object's own keys are all in `allowed` and every key in `required` is present. `__proto__` is never
 *  allowed (a JSON body can carry it as an own key). */
function keysAre(o: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean {
  const keys = Object.keys(o);
  for (const k of keys) {
    if (k === '__proto__') return false;
    if (!required.includes(k) && !optional.includes(k)) return false;
  }
  return required.every((k) => Object.hasOwn(o, k));
}

/** Whether `name` is a rule's name: 1 to `TRACKER_NAME_MAX_CHARS` code units with no control character (C0, DEL or C1). The ONE owner
 *  of the name bound: the shape check below applies it to every stored or PUT rule, and the console's item words
 *  (`pwa/src/docs/reader/policy.ts#readerItemWords`) apply it before a name is handed to the reader as a word. */
export function isTrackerRuleName(name: string): boolean {
  return name.length >= 1 && name.length <= TRACKER_NAME_MAX_CHARS && !CONTROL_RE.test(name);
}

function parseRule(x: unknown): TrackerRule | string {
  if (!isPlainObject(x)) return 'rule-not-object';
  if (!keysAre(x, ['name', 'pattern', 'template'], ['projects'])) return 'rule-keys';
  const { name, pattern, template } = x;
  if (typeof name !== 'string' || !isTrackerRuleName(name)) return 'rule-name';
  if (typeof pattern !== 'string' || pattern.length > TRACKER_PATTERN_PARSE_MAX_CHARS) return 'rule-pattern';
  if (typeof template !== 'string' || template.length > TRACKER_TEMPLATE_MAX_CHARS) return 'rule-template';
  const out: TrackerRule = { name, pattern, template };
  if (Object.hasOwn(x, 'projects')) {
    const projects = x.projects;
    if (!Array.isArray(projects) || projects.length > TRACKER_PROJECTS_MAX) return 'rule-projects';
    const copy: string[] = [];
    for (const p of projects as unknown[]) {
      if (typeof p !== 'string' || !isDocsProject(p)) return 'rule-projects';
      copy.push(p);
    }
    out.projects = copy;
  }
  return out;
}

/** A strict shape check for a stored row or a PUT body: a plain object with exactly `rules` (an array) and
 *  `defaultBranches` (a plain object); each rule exactly `name`, `pattern`, `template` and optionally `projects`,
 *  strings within the bounds above, project names and branch names valid by `shared/docs.ts`; a `__proto__` key
 *  anywhere refused. It answers fresh plain objects. It runs no pattern: the semantic checks (`checkTrackerRules`)
 *  are separate, so a body with a 201-character pattern or 21 rules parses and the checker names the reason. */
export function parseDocsSettings(x: unknown): DocsSettingsParse {
  if (!isPlainObject(x)) return { ok: false, why: 'not-object' };
  if (!keysAre(x, ['rules', 'defaultBranches'], [])) return { ok: false, why: 'keys' };
  const { rules, defaultBranches } = x;
  if (!Array.isArray(rules) || rules.length > TRACKER_RULES_PARSE_MAX) return { ok: false, why: 'rules' };
  if (!isPlainObject(defaultBranches)) return { ok: false, why: 'default-branches' };
  const outRules: TrackerRule[] = [];
  for (let i = 0; i < rules.length; i += 1) {
    const r = parseRule((rules as unknown[])[i]);
    if (typeof r === 'string') return { ok: false, why: r + ':' + i };
    outRules.push(r);
  }
  const keys = Object.keys(defaultBranches);
  if (keys.length > DOCS_DEFAULT_BRANCHES_MAX) return { ok: false, why: 'default-branches' };
  const outBranches: Record<string, string> = {};
  for (const k of keys) {
    const v = defaultBranches[k];
    if (k === '__proto__' || !isDocsProject(k)) return { ok: false, why: 'default-branch-project' };
    if (typeof v !== 'string' || v.length > DOCS_REF_MAX_CHARS || !isDocsBareRef(v)) return { ok: false, why: 'default-branch-name' };
    outBranches[k] = v;
  }
  return { ok: true, settings: { rules: outRules, defaultBranches: outBranches } };
}

/** The default branch set for `project`, or undefined: an own entry only, so a project named `constructor` is not
 *  answered `Object`'s member. */
export function defaultBranchOf(settings: DocsSettings, project: string): string | undefined {
  return Object.hasOwn(settings.defaultBranches, project) ? settings.defaultBranches[project] : undefined;
}

// ---- the widening decision -------------------------------------------------------------------------------------

function sameProjects(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((p, i) => p === b[i]);
}

function sameRule(a: TrackerRule, b: TrackerRule): boolean {
  return a.name === b.name && a.pattern === b.pattern && a.template === b.template && sameProjects(a.projects, b.projects);
}

/** The ONE decision both the server (the account gate's step-up, refused while sign-in is dark) and the console (the
 *  step-up before it saves) use. A write is NOT widening only when it only removes: `after.rules` is a subsequence of
 *  `before.rules` (same order, each rule equal to a `before` rule, `projects` compared as ordered arrays) and every
 *  `after.defaultBranches` entry exists in `before` with the same value. Everything else is widening: adding a rule,
 *  changing any field of one (its host, pattern, name or projects), reordering (the first match wins, so order
 *  decides where a link leads), and setting or changing a default branch. Removing a rule or unsetting a branch is
 *  not. */
export function settingsWidening(before: DocsSettings, after: DocsSettings): boolean {
  let j = 0;
  for (const rule of before.rules) {
    if (j < after.rules.length && sameRule(rule, after.rules[j]!)) j += 1;
  }
  if (j !== after.rules.length) return true;
  for (const k of Object.keys(after.defaultBranches)) {
    if (!Object.hasOwn(before.defaultBranches, k) || before.defaultBranches[k] !== after.defaultBranches[k]) return true;
  }
  return false;
}

// ---- the stored row ---------------------------------------------------------------------------------------------
//
// The vocabulary of the `docs_settings` row (spec 2026-11-18 section 4.5 "Storage"), declared HERE so neither the
// coordination store (its one writer) nor the docs routes (its reader and caller) import the other: the store answers
// these shapes, the doors take them as two plain functions, and this file's decoder says what a row means.

/** A row as read, no row, or a failed read. An unreadable store is not "no settings". */
export type DocsSettingsStored =
  | { kind: 'row'; body: unknown; updatedAt: unknown }
  | { kind: 'absent' }
  | { kind: 'unreadable'; detail: string };

/** The synchronous writer measures the current row and authorizes widening in its transaction. */
export type DocsSettingsStoreWrite = { kind: 'written' } | { kind: 'denied' } | { kind: 'unreadable' };

/** No coordination store is wired: neither door can measure or change the row. */
export const DOCS_SETTINGS_UNAVAILABLE = {
  read: (): DocsSettingsStored => ({ kind: 'unreadable', detail: 'coordination store unavailable' }),
  write: (): DocsSettingsStoreWrite => ({ kind: 'unreadable' }),
};

export type DocsSettingsDecoded = { ok: true; settings: DocsSettings } | { ok: false; why: 'unreadable' };

/** A missing row is empty; an unreadable read or malformed body is never folded into empty. */
export function docsSettingsFromStored(s: DocsSettingsStored): DocsSettingsDecoded {
  if (s.kind === 'absent') return { ok: true, settings: { rules: [], defaultBranches: {} } };
  if (s.kind === 'unreadable' || typeof s.body !== 'string') return { ok: false, why: 'unreadable' };
  let json: unknown;
  try { json = JSON.parse(s.body); } catch { return { ok: false, why: 'unreadable' }; }
  const parsed = parseDocsSettings(json);
  return parsed.ok ? { ok: true, settings: parsed.settings } : { ok: false, why: 'unreadable' };
}

// ---- the doors' bodies -----------------------------------------------------------------------------------------
//
// What `GET` and `PUT /api/docs/settings` answer. They are built HERE (pure, L0) because the docs L4 file quotes no
// failure word (`docs-ring.test.ts`) and the docs L1 file imports `shared/docs.ts` alone (`docs-policy.test.ts`): the door
// applies what these return and decides nothing.

/** The ok answer of both doors, and the parsed whole-settings PUT body. */
export interface DocsSettingsResponse { ok: true; settings: DocsSettings }
export type DocsSettingsPutParse = { ok: true; settings: DocsSettings } | DocsFailureBody;

/** A `bad-query` body: `why`, and `key` when it names the field. Never echoes a value the caller sent. */
function badSettings(why: string, key?: string): DocsFailureBody {
  return key === undefined ? { ok: false, failure: 'bad-query', why } : { ok: false, failure: 'bad-query', key, why };
}

/** The PUT body has exactly `settings`, checked before a store call; the rule checker names its reason and index. */
export function parseDocsSettingsPut(body: unknown): DocsSettingsPutParse {
  if (!isPlainObject(body)) return badSettings('body');
  for (const k of Object.keys(body)) if (k !== 'settings') return badSettings('unknown');
  if (!Object.hasOwn(body, 'settings')) return badSettings('body', 'settings');
  const parsed = parseDocsSettings(body.settings);
  if (!parsed.ok) return badSettings(parsed.why, 'settings');
  // The masker's own notice is refused before the rules are checked (wave 117): in a template it is white space, which the template
  // check now refuses too (`template-href`), and the masked reason is the one that tells the operator what to do.
  const notice = docsSettingsMaskRefusal(parsed.settings, false);
  if (notice !== null) return notice;
  const checked = checkTrackerRules(parsed.settings.rules);
  if (!checked.ok) return badSettings(checked.why, checked.index === undefined ? undefined : `rules.${checked.index}`);
  return { ok: true, settings: parsed.settings };
}

/** Does `text` hold one of the masker's two notices (`SECRET_MASK`, `SECRET_MASK_TOO_LARGE`)? The one check of the pair: a
 *  stored notice matches no secret shape, so the mask passes it, and only this check keeps a notice that came back from an
 *  earlier masked read from being stored over the value it replaced. The Docs settings door and page memory's write probe
 *  both ask it (review 5086's N4). */
export function hasSecretMaskNotice(text: string): boolean {
  return text.includes(SECRET_MASK) || text.includes(SECRET_MASK_TOO_LARGE);
}

/** Refuse to store settings that would read differently through egress. Also refuse the masker's own notice if
 *  it comes back from a row whose text became recognized after it was stored. Neither reply echoes the text. */
export function docsSettingsMaskRefusal(settings: DocsSettings, changedByMask: boolean): DocsFailureBody | null {
  if (!changedByMask && !hasSecretMaskNotice(JSON.stringify(settings))) return null;
  return badSettings('settings-masked', 'settings');
}

/** The refusal for a store that cannot be read, or a row that is not settings: the word of an unreadable registry, with
 *  the reason `settings-store`. It never carries the driver's detail (a path), and it is never empty settings. */
export function docsSettingsUnreadableBody(): DocsFailureBody {
  return { ok: false, failure: 'unreadable', reason: 'settings-store' };
}
