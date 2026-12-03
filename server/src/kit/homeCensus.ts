// L3 adapter, context C12 (Kit): `readHomeCensus`, the one reader of `ccd kit-homes --all` (Kit W1, Task A7). It runs the
// read-only verb through the server's ccd port and parses its one JSON line into the `CensusLine` of `shared/kit.ts`.
// The deciders (`driftOf`, `seedOf`) and the doors take the line as an argument; nothing here decides what a home means.
//
// The rules it keeps:
// - THE GATE comes first, before any exec: `ccdCan(<state>, 'kitHomes')` (D-5866), asked only after the verb set is known
//   to have been measured. A box whose verb set was never measured is `unreadable` with `caps-unmeasured`; one measured
//   and lacking the `kit-homes-v1` cap word (`KIT_HOMES_CAP`) is `ccd-too-old`. Two conditions, two answers: unmeasured is never "too old".
// - IT NEVER NARROWS a distinction it received. A non-zero exit, a ccd that did not run, empty output, output that is not
//   JSON and a line that fails the shape check are each their own `unreadable` detail; a home whose own `state` is
//   `unreadable` is the verb's answer and passes through untouched, but it carries the full `CensusHome` shape like any other.
// - THE SHAPE CHECK IS STRICT, FIELD BY FIELD, and a failing home makes the whole line `unreadable`: a half-parsed census
//   would fold a broken home into a smaller fleet. The detail names the account (or the home's position) and the field.
//   An unknown extra field is tolerated and kept (additive wire); a missing or wrongly typed known field is not, with ONE
//   exception: `ccrcSkills` is optional (absent from an older ccd, read as none), and present it must be a string list;
//   `mcpSignIns` (Kit W5) is optional too, and present it must be `{ state, hosts }` (absent reads as `unmeasured`).
//   The line's `ccrcPackage` (Kit W2) is optional the same way, and present it must be one of its three shapes.
// - It never throws: a runner that throws or rejects is `unreadable` with its message.
import { CCD_ARGV, ccdCan, type CcdArgv } from '../ccdargv.js';
import type { RunCcd } from '../coord/ports.js';
import type { FleetState } from '../fleetstate.js';
import { CENSUS_PARTS, KIT_SOURCE_KINDS, type CensusLine } from '../../../shared/kit.js';
import { READ_FAILURES } from '../../../shared/agent-protocol.js';

/** The answer: the parsed census, a ccd too old to have the verb, or why no census could be read. */
export type CensusRead =
  | { kind: 'read'; line: CensusLine }
  | { kind: 'ccd-too-old' }
  | { kind: 'unreadable'; detail: string };

/** ccd's own words are cut before they ride into a detail: the verb prints names, but a die line is untrusted text. */
const DETAIL_MAX = 200;
const cut = (s: string): string => s.trim().slice(0, DETAIL_MAX);

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const PART_STATES: readonly string[] = ['read', 'malformed', ...READ_FAILURES];
const PLUGIN_PART_LISTS = ['skills', 'agents', 'mcpServers', 'hookEvents'] as const;

/** True when an installed plugin entry is not `{ key, version, parts }`, `parts` being 'unreadable' or the four name lists. */
function badPlugin(p: unknown): boolean {
  if (!isRec(p) || !isStr(p.key) || !isStr(p.version)) return true;
  if (p.parts === 'unreadable') return false;
  return !isRec(p.parts) || PLUGIN_PART_LISTS.some((f) => !isStrList((p.parts as Rec)[f]));
}
const badMarketplace = (m: unknown): boolean =>
  !isRec(m) || !isStr(m.name) || !isStr(m.location) || !KIT_SOURCE_KINDS.includes(m.kind as never);
const badHook = (h: unknown): boolean => !isRec(h) || !isStr(h.event) || !isStr(h.fingerprint);
const badSignIns = (s: unknown): boolean => !isRec(s) || !PART_STATES.includes(s.state as string) || !isStrList(s.hosts);

/** The name of the first known field of one home that is missing or wrongly typed, or null when the home is sound. */
function badHomeField(h: Rec): string | null {
  if (h.state !== 'read' && h.state !== 'unreadable') return 'state';
  if (h.detail !== null && !isStr(h.detail)) return 'detail';
  // No exemption for a home the verb itself marked unreadable: `_kit_home_unread` prints the full `CensusHome` shape (every part
  // `unreadable`, every list empty), so the type a caller reads is the type that was checked, with no cast over absent fields.
  if (!isRec(h.parts)) return 'parts';
  for (const part of CENSUS_PARTS) {
    if (!PART_STATES.includes(h.parts[part] as string)) return `parts.${part}`;
  }
  if (!isRec(h.enabledPlugins) || Object.values(h.enabledPlugins).some((v) => typeof v !== 'boolean')) return 'enabledPlugins';
  if (!Array.isArray(h.installedPlugins) || h.installedPlugins.some(badPlugin)) return 'installedPlugins';
  if (!Array.isArray(h.marketplaces) || h.marketplaces.some(badMarketplace)) return 'marketplaces';
  for (const f of ['skills', 'agents', 'mcpServers'] as const) if (!isStrList(h[f])) return f;
  if (!Array.isArray(h.hooks) || h.hooks.some(badHook)) return 'hooks';
  // Optional (an older ccd omits it, and absent stays absent: the drift reads it as none); present, it is a string list.
  if ('ccrcSkills' in h && !isStrList(h.ccrcSkills)) return 'ccrcSkills';
  // Optional the same way (Kit W5): present, it is a part state and a host list; absent reads as unmeasured (`mcpSignInsOf`).
  if ('mcpSignIns' in h && badSignIns(h.mcpSignIns)) return 'mcpSignIns';
  return null;
}

/** True when the census's `ccrcPackage` (Kit W2, optional: an older ccd sends none) is not one of its three shapes. */
function ccrcPackageFault(p: unknown): boolean {
  if (!isRec(p)) return true;
  if (p.state === 'absent' || p.state === 'unreadable') return false;
  return !(p.state === 'read' && isStr(p.version) && /^[0-9a-f]{12}$/.test(p.version) && isStrList(p.skills));
}

/** Why a parsed value is not the census line, or null when it is. */
function lineFault(v: unknown): string | null {
  if (!isRec(v)) return 'shape: line is not an object';
  if (v.v !== 1) return 'shape: field v';
  if (v.verb !== 'kit-homes') return 'shape: field verb';
  if (v.ok !== true) return 'shape: field ok';
  if (!Array.isArray(v.homes)) return 'shape: field homes';
  if ('ccrcPackage' in v && ccrcPackageFault(v.ccrcPackage)) return 'shape: field ccrcPackage';
  for (let i = 0; i < v.homes.length; i++) {
    const h: unknown = v.homes[i];
    if (!isRec(h)) return `shape: homes[${i}] is not an object`;
    if (!isStr(h.account)) return `shape: homes[${i}] field account`;
    const bad = badHomeField(h);
    if (bad !== null) return `shape: ${h.account} field ${bad}`;
  }
  return null;
}

type CensusState = Pick<FleetState, 'ccdVerbs'> | undefined;

/** One census verb's line, gated, run and shape-checked: the half both census readers share (this file's and
 *  `launchCensus.ts`'s, Kit W3 PR B), so each keeps only its own gate, its own argv and its own shape check. `can` is the
 *  caller's own `ccdCan(<state>, '<row>')`, written beside its `CCD_ARGV` call so the verb gate's census sees the pair; it is
 *  asked only once the verb set is known to have been measured. `fault` names why a parsed value is not the line, or null. */
export async function readCensusVerb<L>(
  runCcd: RunCcd, fleetState: CensusState, can: (s: CensusState) => boolean, build: () => CcdArgv,
  fault: (v: unknown) => string | null,
): Promise<{ kind: 'read'; line: L } | { kind: 'ccd-too-old' } | { kind: 'unreadable'; detail: string }> {
  // Unmeasured first: `ccdCan` answers a row's default on no evidence, which would read as "too old".
  if ((fleetState?.ccdVerbs ?? null) === null) return { kind: 'unreadable', detail: 'caps-unmeasured' };
  if (!can(fleetState)) return { kind: 'ccd-too-old' };

  let res;
  try {
    res = await runCcd(build());
  } catch (e) {
    return { kind: 'unreadable', detail: cut(`ccd-threw: ${e instanceof Error ? e.message : String(e)}`) };
  }
  if (res.ran === false) return { kind: 'unreadable', detail: cut(`ccd-not-run: ${res.stderr}`) };
  if (!res.ok) return { kind: 'unreadable', detail: cut(`ccd-failed: ${res.stderr}`) };
  const text = res.stdout.trim();
  if (text === '') return { kind: 'unreadable', detail: 'empty-output' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { kind: 'unreadable', detail: 'not-json' };
  }
  const bad = fault(parsed);
  if (bad !== null) return { kind: 'unreadable', detail: bad };
  return { kind: 'read', line: parsed as L };
}

export async function readHomeCensus(runCcd: RunCcd, fleetState: Pick<FleetState, 'ccdVerbs'> | undefined): Promise<CensusRead> {
  return readCensusVerb<CensusLine>(runCcd, fleetState, (s) => ccdCan(s, 'kitHomes'), () => CCD_ARGV.kitHomes(), lineFault);
}
