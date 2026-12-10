// The tracker rule core (X2 Native Docs parity, spec 2026-11-18 section 4.5 "Tracker links"): the rule's shape and
// bounds, the rule checker, `resolveItemLink` and its list form `resolveItemLinks` (the one place a rule runs, one matcher behind
// both), and `isTrackerHref`, the frame's href check. Split out of `shared/docsTracker.ts` (D-9183).
//
// L0: this file imports NOTHING, so the parse worker's import closure can import it (`markdown-purity.test.ts`):
// `shared/docsTracker.ts` imports `shared/api.ts` and `shared/docs.ts`, which pull the redactor, so the worker cannot
// import that file. It names no tracker product and no host: a rule is the operator's data.
//
// `resolveItemLink` and `resolveItemLinks` RUN a pattern against a document's item value, and nothing may do that on a main thread: in the
// console only the tracker job (`pwa/src/lib/trackerLinkJob.ts`), which runs in the parse worker under its own 250 ms
// budget, may import it (`docs-ring.test.ts` pins that). The checkers compile a pattern and test it against the EMPTY
// STRING only, never against a document value.

/** One tracker rule. `projects`, when present and not empty, names the projects the rule applies to. */
export interface TrackerRule {
  name: string;
  pattern: string;
  template: string;
  projects?: string[];
}

/** A pattern is at most 200 characters (UTF-16 code units, as `String#length` counts them). */
export const TRACKER_PATTERN_MAX_CHARS = 200;
/** At most 20 rules; the first match wins. */
export const TRACKER_RULES_MAX = 20;
/** An item value is at most 100 characters; a longer one is never linked. */
export const TRACKER_ITEM_MAX_CHARS = 100;
/** At most 50 item values per document. */
export const TRACKER_ITEMS_MAX = 50;
/** A link's href is at most 4096 characters: the frame's own bound (the library's `BRIDGE_LIMITS.hrefMaxChars`, held equal
 *  by `reader-tracker.test.ts`). The bound alone is not the frame's whole check of an href: `isTrackerHref` below is. */
export const TRACKER_HREF_MAX_CHARS = 4096;

/** The hidden characters and the path-breaking characters the frame's item href check refuses, copied from the library. */
const TRACKER_HREF_RE = /^(?![^]*%5[cC])[Hh][Tt][Tt][Pp][Ss]:\/\/[^\s\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\u{e0000}-\u{e007f}\\/?#@]+(?:[/?#][^\s\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\u{e0000}-\u{e007f}\\]*)?$/u;

/** Whether the frame would draw `href` as an item link. A COPY of the library frame's own item href check (`isItemHref`, in the
 *  library's `frame/items`, which the package does not export): the same regular expression, verbatim, and the same 4096 bound
 *  (`TRACKER_HREF_MAX_CHARS`), held equal to the library's function by `reader-tracker.test.ts`. The frame judges the whole list
 *  of links all or nothing, so one href it refuses (a backslash or `%5c` from a capture, white space or a user name in a template,
 *  a hidden character) would cost every link of the page: the tracker job keeps a link only when this answers true, so a bad
 *  link is dropped alone. */
export function isTrackerHref(href: string): boolean {
  return typeof href === 'string' && href.length <= TRACKER_HREF_MAX_CHARS && TRACKER_HREF_RE.test(href);
}

/** The values a document may send for matching: strings of 1 to `TRACKER_ITEM_MAX_CHARS` code units, each once, in order,
 *  the first `TRACKER_ITEMS_MAX` kept. Anything else is dropped, never cut, and a dropped value takes no place. The ONE
 *  filter of the values both the runner (before it posts) and the tracker job (before it matches) apply. */
export function trackerJobValues(values: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of values) {
    if (out.length >= TRACKER_ITEMS_MAX) break;
    if (typeof v !== 'string' || v.length === 0 || v.length > TRACKER_ITEM_MAX_CHARS || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export type TrackerRuleWhy = 'pattern-long' | 'pattern-empty-match' | 'pattern-invalid' | 'template-scheme' | 'template-host' | 'template-href' | 'template-percent';
const TRACKER_RULE_WHY_MAP: Record<TrackerRuleWhy, true> = {
  'pattern-long': true,
  'pattern-empty-match': true,
  'pattern-invalid': true,
  'template-scheme': true,
  'template-host': true,
  'template-href': true,
  'template-percent': true,
};
/** Every reason `checkTrackerRule` answers, derived from the map beside its type (a new member is a compile error
 *  until it is listed). */
export const TRACKER_RULE_WHYS: readonly TrackerRuleWhy[] = Object.keys(TRACKER_RULE_WHY_MAP) as TrackerRuleWhy[];
export type TrackerRuleCheck = { ok: true } | { ok: false; why: TrackerRuleWhy };
export type TrackerRulesCheck = { ok: true } | { ok: false; why: TrackerRuleWhy | 'too-many'; index?: number };

/** `{0}` the whole match, `{1}` to `{9}` the captures. `{10}` is not a placeholder. */
const PLACEHOLDER_RE = /\{[0-9]\}/g;
const PLACEHOLDER_ONE_RE = /\{([0-9])\}/g;

// Two different sentinels, alphanumeric so that no URL parser rewrites one (a port sentinel is not a number, so a
// parse that has one in the port throws), and mixed case so a host's lower-casing would show.
const SENTINEL_A = 'ZqXsentinelA7';
const SENTINEL_B = 'KwVsentinelB3Yp';

function countOf(haystack: string, needle: string): number {
  let n = 0;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + needle.length)) n += 1;
  return n;
}

function tryParse(text: string): URL | null {
  try { return new URL(text); } catch { return null; }
}

/** The sentinel parse: true only when no placeholder can reach the scheme, userinfo, host or port.
 *  The template is parsed three ways, with every placeholder replaced by sentinel A, by sentinel B, and removed.
 *  Each parse must succeed with scheme `https:`; the userinfo, hostname and port must be the same in all three (a
 *  placeholder that extends the host, joins it, sits in the port or names the userinfo changes one of them, or makes
 *  a parse throw); no sentinel may appear in the userinfo, hostname or port; and every sentinel occurrence the
 *  template holds must be found in the pathname, search or hash, so none was absorbed anywhere else. */
function placeholdersStayOffTheHost(template: string): boolean {
  const placeholders = (template.match(PLACEHOLDER_RE) ?? []).length;
  const bare = tryParse(template.replace(PLACEHOLDER_RE, ''));
  if (bare === null || bare.protocol !== 'https:') return false;
  for (const sentinel of [SENTINEL_A, SENTINEL_B]) {
    const u = tryParse(template.replace(PLACEHOLDER_RE, sentinel));
    if (u === null || u.protocol !== 'https:') return false;
    if (u.hostname !== bare.hostname || u.port !== bare.port) return false;
    if (u.username !== bare.username || u.password !== bare.password) return false;
    const authority = u.username + '\u0000' + u.password + '\u0000' + u.hostname + '\u0000' + u.port;
    if (authority.includes(sentinel)) return false;
    if (countOf(u.pathname + '\u0000' + u.search + '\u0000' + u.hash, sentinel) !== placeholders) return false;
  }
  return true;
}

/** Whether a placeholder follows a percent sign, `%` or `%5`, in the template's own text with the other placeholders removed: what
 *  a match puts there completes a percent escape, which the template alone decides (`%5` and a capture `c12` make `%5c`, an encoded
 *  backslash the frame refuses; `%` and `41` make an escape no capture was meant to be). Wave 124, ticket
 *  `x2-fu-tracker-template-pattern-probe` (review 5524 F7). */
function percentBeforePlaceholder(template: string): boolean {
  const literals = template.split(PLACEHOLDER_RE);
  let before = '';
  for (let k = 0; k + 1 < literals.length; k += 1) {
    before += literals[k];
    if (before.endsWith('%') || before.endsWith('%5')) return true;
  }
  return false;
}

/** One rule, checked without ever running it against a document value. A pattern is at most 200 characters, compiles
 *  as `^(?:pattern)$` with flag `u` (and alone, so it cannot close the anchoring group itself, as `a)|(b` would),
 *  and does not match the empty string. A template is an absolute `https://` URL whose placeholders sit only in the
 *  path after the host, the query or the fragment. A template with no placeholder is allowed: it links one fixed URL. And the
 *  template itself must not stop the frame drawing its links: the template, each placeholder filled with one letter, passes the
 *  frame's own href check, `isTrackerHref` (wave 117, ticket `x2-fu-tracker-links-residuals`). A template that check refuses (white
 *  space, a user name before the host, a backslash or `%5c`, a hidden or control character) made every link of the rule one the
 *  tracker job drops, so the operator saw no link and no reason; now Save refuses it, and the tracker job, which checks a rule here
 *  before it runs it (`readyRule`), skips it the same way. Since wave 124 Save also refuses a template with a placeholder after a
 *  percent sign, `%` or `%5` (`template-percent`, above): the template alone decides that a capture there completes an escape, such
 *  as `…/a%5{0}` with a capture of `c12`, or `…/%{0}` with `5c12`. What a real capture holds is not decided here, and the per-link
 *  check stays the last word (review 5524 F7, ticket `x2-fu-tracker-template-pattern-probe`, the coordinator's call 4551): a pattern
 *  whose capture holds a backslash (filled encoded, `%5C`, and dropped), and a filled link past the href's length bound (dropped; a
 *  template no one-letter fill can fit is refused above). Both drop that link alone. No check reads the pattern's source or tries it
 *  on sample values: no rule runs outside the tracker job, and a pattern is tested here against the empty string only. */
export function checkTrackerRule(r: TrackerRule): TrackerRuleCheck {
  if (typeof r.pattern !== 'string') return { ok: false, why: 'pattern-invalid' };
  if (r.pattern.length > TRACKER_PATTERN_MAX_CHARS) return { ok: false, why: 'pattern-long' };
  let anchored: RegExp;
  try {
    new RegExp(r.pattern, 'u'); // alone: a balanced pattern cannot close the group below early
    anchored = new RegExp('^(?:' + r.pattern + ')$', 'u');
  } catch {
    return { ok: false, why: 'pattern-invalid' };
  }
  if (anchored.test('')) return { ok: false, why: 'pattern-empty-match' };
  if (typeof r.template !== 'string' || !/^https:\/\//i.test(r.template)) return { ok: false, why: 'template-scheme' };
  if (!placeholdersStayOffTheHost(r.template)) return { ok: false, why: 'template-host' };
  if (!isTrackerHref(r.template.replace(PLACEHOLDER_RE, 'Z'))) return { ok: false, why: 'template-href' };
  if (percentBeforePlaceholder(r.template)) return { ok: false, why: 'template-percent' };
  return { ok: true };
}

/** The list: more than 20 is `too-many`; otherwise the first failing rule's reason and its index. */
export function checkTrackerRules(rules: readonly TrackerRule[]): TrackerRulesCheck {
  if (rules.length > TRACKER_RULES_MAX) return { ok: false, why: 'too-many' };
  for (let i = 0; i < rules.length; i += 1) {
    const c = checkTrackerRule(rules[i]!);
    if (!c.ok) return { ok: false, why: c.why, index: i };
  }
  return { ok: true };
}

/** A rule that applies to a project and passed `checkTrackerRule`, with its anchored pattern compiled once. */
interface ReadyRule {
  readonly re: RegExp;
  readonly template: string;
}

/** The rule ready to match, or null when it does not apply to `project` (`projects` present and not empty, and not naming it), fails
 *  `checkTrackerRule`, or does not compile. The ONE place a rule is checked before it is run, shared by `resolveItemLink` and
 *  `resolveItemLinks` so the two cannot drift. Never runs the pattern against a value. */
function readyRule(r: TrackerRule, project: string): ReadyRule | null {
  if (r.projects !== undefined && r.projects.length > 0 && !r.projects.includes(project)) return null;
  if (!checkTrackerRule(r).ok) return null;
  try { return { re: new RegExp('^(?:' + r.pattern + ')$', 'u'), template: r.template }; } catch { return null; }
}

/** What one ready rule answers for one value: `undefined` when it does not match (the next rule is tried), else the link, or null
 *  when the capture has no URL representation (the first match wins, so no later rule is tried). The ONE matcher and filler. */
function linkFrom(rule: ReadyRule, value: string): string | null | undefined {
  let m: RegExpExecArray | null;
  try { m = rule.re.exec(value); } catch { return undefined; }
  if (m === null) return undefined;
  const groups = m;
  try {
    return rule.template.replace(PLACEHOLDER_ONE_RE, (_all, d: string) => encodeURIComponent(groups[Number(d)] ?? ''));
  } catch {
    return null; // An ill-formed Unicode capture has no URL representation.
  }
}

/** Whether `value` is one a rule may be run against: a string of 1 to `TRACKER_ITEM_MAX_CHARS` code units. */
function isMatchable(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= TRACKER_ITEM_MAX_CHARS;
}

/** The link for one item value, or null. Null for an empty value or one over 100 characters. The first rule, in
 *  order, that applies to `project` (no `projects`, an empty list, or one naming it) and whose anchored pattern
 *  matches the whole value wins; its template is filled once, `{0}` with the whole match and `{n}` with capture n
 *  (an absent capture is the empty string), each through `encodeURIComponent`, so a capture holding `/`, `?` or `#`
 *  stays inside the placeholder's component. A rule that fails `checkTrackerRule` is skipped. Never throws.
 *  Runs a rule's pattern against a document value: only the tracker job may import it (see the header). */
export function resolveItemLink(rules: readonly TrackerRule[], project: string, value: string): string | null {
  if (!isMatchable(value)) return null;
  for (const r of rules) {
    const ready = readyRule(r, project);
    if (ready === null) continue;
    const link = linkFrom(ready, value);
    if (link !== undefined) return link;
  }
  return null;
}

/** The links for a list of item values, one answer per value, in order: each is exactly what `resolveItemLink` answers for it. The
 *  rules that apply to `project` are checked and compiled ONCE for the whole list (`resolveItemLink` does it per value, up to 20
 *  rules by 50 values inside the tracker job's 250 ms budget), and both functions share one checker, matcher and filler. Never throws.
 *  Runs a rule's pattern against document values: only the tracker job may import it (see the header). */
export function resolveItemLinks(rules: readonly TrackerRule[], project: string, values: readonly string[]): (string | null)[] {
  const ready: ReadyRule[] = [];
  for (const r of rules) {
    const one = readyRule(r, project);
    if (one !== null) ready.push(one);
  }
  return values.map((value) => {
    if (!isMatchable(value)) return null;
    for (const rule of ready) {
      const link = linkFrom(rule, value);
      if (link !== undefined) return link;
    }
    return null;
  });
}
