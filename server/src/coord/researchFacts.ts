// The research checks' facts, measured (Overlord spec §3.9 C91, C93; plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md,
// Task 5). Ring L3, context C5 (Coordination): it reads each source through a port the composition root fills, once per ask, and
// keeps every distinction it receives. It decides nothing: the checks are `researchQuestion.ts`'s.
//
// A LIST THAT COULD NOT BE READ IS `unmeasured`, NEVER A PARTIAL LIST (PR 2's fix round 1, C1): one source of the fleet names that
// throws, or a fleet listing the watcher has not made yet, makes the whole list `unmeasured`, which refuses every question.
//
// WHAT IS MEASURED NOW (D-9353, ruling 7): every session's id, project, workspace, branch, wrapper, home and working directory,
// and the user named in each home path; every programme's slug; every roster account's id; the server's own host name, user and
// home; the console's origin host and relying-party name; and, since W2r PR 4, each listed project's remote owner and repository
// (the watcher's repo cells) and the fleet box's own host name (its agent's ready report, `fleetBoxNamesOf`). The blocklist and the public repositories are measured
// empty lists until PR 6 builds their Settings rows (D-9352); `overlordOnly` is empty until W4.
import { homedir, hostname, userInfo } from 'node:os';
import type { FleetName, FleetNameKind } from '../../../shared/research.js';
import { EGRESS_MASK } from '../../../shared/redact.js';
import type { CoordStore } from './store.js';
import { redactCommand } from './redact.js';
import type { ResearchNameListState } from './researchFetchTarget.js';
import type { QuestionFacts } from './researchQuestion.js';
import { repoLabel, type ProjectRepoWire } from '../../../shared/api.js';
import type { BoxNames } from '../../../shared/agent-protocol.js';
import type { FleetMode } from '../config.js';
import type { FleetState } from '../fleetstate.js';

/** The fleet box's names as the research facts read them: its agent's report, `none` where this server is the fleet box (local
 *  mode: the server's own names cover it), or `unmeasured` (no ready yet, an older agent, a report it could not read). */
export type FleetBoxNames = BoxNames | 'none' | 'unmeasured';

/** The fleet box's names from the agent link's last ready (W2r PR 4, ruling 6). Anything but a report read whole is `unmeasured`. */
export function fleetBoxNamesOf(mode: FleetMode, state: Pick<FleetState, 'boxNames'> | undefined): FleetBoxNames {
  if (mode !== 'remote') return 'none';
  const read = state?.boxNames;
  return read?.kind === 'names' ? read.names : 'unmeasured';
}

/** One session of the fleet listing, the fields that name something. */
export interface ResearchListedSession {
  readonly id: string; readonly wrapper: string; readonly home: string; readonly project: string; readonly workdir: string;
  readonly workspace: string | null; readonly branch: string | null;
}

/** Where each fact is read from, each read at request time. A port may throw; that fact is then unmeasured. */
export interface ResearchFactSources {
  /** The watcher's current fleet listing, or null before its first listing. */
  readonly listing: () => { readonly sessions: readonly ResearchListedSession[] } | null;
  readonly programmes: () => readonly string[];
  readonly accounts: () => readonly string[];
  /** The server's own host name, user and home directory. */
  readonly own: () => { readonly host: string; readonly user: string; readonly home: string };
  /** The console's origin (a URL) and relying-party name; either absent on a server never exposed. */
  readonly console: () => { readonly origin: string | null; readonly rpId: string | null };
  readonly nameList: () => ResearchNameListState;
  /** The shared policy for checking and storing research text: credential masking plus the egress profile. */
  readonly maskText: (text: string) => string;
  /** Each project's last-measured repository (the watcher's cells), or null before the watcher exists (W2r PR 4, D-9353). */
  readonly repos: () => ReadonlyMap<string, ProjectRepoWire> | null;
  /** The fleet box's names (`fleetBoxNamesOf`). */
  readonly fleetBox: () => FleetBoxNames;
}

/** The user a home or working directory names: the part after `/home/` or `/Users/`, or none. */
const userOf = (p: string): string | null => /^\/(?:home|Users)\/([^/]+)/u.exec(p)?.[1] ?? null;

const attempt = <T>(fn: () => T): T | 'unmeasured' => {
  try { return fn(); } catch { return 'unmeasured'; }
};

/** Every fleet name the server holds, or `unmeasured` when any source could not be read. */
export function fleetNamesOf(s: Pick<ResearchFactSources, 'listing' | 'programmes' | 'accounts' | 'own' | 'console' | 'repos' | 'fleetBox'>): readonly FleetName[] | 'unmeasured' {
  return attempt(() => {
    const out: FleetName[] = [];
    const add = (kind: FleetNameKind, name: string | null | undefined): void => {
      if (typeof name === 'string' && name.trim() !== '') out.push({ kind, name });
    };
    const listing = s.listing();
    if (listing === null) throw new Error('no fleet listing yet');
    for (const x of listing.sessions) {
      add('session', x.id); add('project', x.project); add('project', x.workspace); add('branch', x.branch); add('account', x.wrapper);
      for (const p of [x.home, x.workdir]) { add('home', p); add('user', userOf(p)); }
    }
    for (const slug of s.programmes()) add('programme', slug);
    for (const id of s.accounts()) add('account', id);
    const own = s.own();
    add('host', own.host); add('user', own.user); add('home', own.home); add('user', userOf(own.home));
    const hosts = consoleHostsOf(s.console());
    if (hosts === 'unmeasured') throw new Error('the console origin is not a URL');
    for (const h of hosts) add('console', h);
    // W2r PR 4 (D-9353): each listed project's remote owner and repository. A project with no cell, or one the watcher could
    // not measure, leaves the list unmeasured; an absent repository names nothing.
    const repos = s.repos();
    if (repos === null) throw new Error('no repository cells yet');
    // Walked once (the shadow ask's census reads any `get` call as egress): each listed project's cell, then none left unseen.
    const unseen = new Set(listing.sessions.map((x) => x.project).filter((p) => p.trim() !== ''));
    for (const [project, cell] of repos) {
      if (!unseen.delete(project)) continue;
      if (cell.state === 'unmeasured') throw new Error('a project repository unmeasured');
      // The slug through the cell's one reader (`repoLabel`), now that `unmeasured`, which it folds into none, is ruled out.
      const slug = repoLabel(cell);
      if (slug !== null) {
        const parts = slug.split('/');
        if (parts.length !== 2 || parts.some((p) => p.trim() === '')) throw new Error('a repository slug that does not read');
        add('remote-owner', parts[0]); add('remote-repository', parts[1]);
      }
    }
    if (unseen.size > 0) throw new Error('a listed project with no repository cell');
    // The fleet box's own host name (ruling 6): the agent's report, nothing more where the server is the fleet box.
    const box = s.fleetBox();
    if (box === 'unmeasured') throw new Error('the fleet box names unmeasured');
    if (box !== 'none') add('host', box.host);
    return out;
  });
}

/** The console's origin host and relying-party name; `unmeasured` when the origin does not parse. An absent one names nothing. */
export function consoleHostsOf(c: { readonly origin: string | null; readonly rpId: string | null }): readonly string[] | 'unmeasured' {
  const out: string[] = [];
  if (c.origin !== null && c.origin !== '') {
    try { out.push(new URL(c.origin).hostname); } catch { return 'unmeasured'; }
  }
  if (c.rpId !== null && c.rpId !== '') out.push(c.rpId);
  return [...new Set(out)];
}

/** Every programme slug the coordination store holds, read through its own `programs()`, or a throw with no store (the list
 *  is then unmeasured). */
export function programmeSlugsOf(store: Pick<CoordStore, 'programs'> | undefined): string[] {
  if (store === undefined) throw new Error('no coordination store');
  return store.programs().map((p) => p.slug);
}

/** What the composition root hands over: its own reads, unread until an ask comes. */
export interface ServerResearchReads {
  readonly listing: ResearchFactSources['listing'];
  readonly coord: () => Pick<CoordStore, 'programs'> | undefined;
  readonly accounts: ResearchFactSources['accounts'];
  /** The configured console origin and relying-party name; an empty one is a server never exposed. */
  readonly console: () => { readonly origin: string; readonly rpId: string };
  readonly nameList: ResearchFactSources['nameList'];
  /** The server's credential masker, before the research policy adds the egress profile. */
  readonly maskText: ResearchFactSources['maskText'];
  readonly repos: ResearchFactSources['repos'];
  readonly fleetBox: ResearchFactSources['fleetBox'];
}

/** The server's sources: its reads, this process's own host name, user and home, and the single research masker. */
export function serverResearchSourcesOf(r: ServerResearchReads): ResearchFactSources {
  return {
    listing: r.listing,
    programmes: () => programmeSlugsOf(r.coord()),
    accounts: r.accounts,
    repos: r.repos,
    fleetBox: r.fleetBox,
    own: () => ({ host: hostname(), user: userInfo().username, home: homedir() }),
    console: () => {
      const c = r.console();
      return { origin: c.origin === '' ? null : c.origin, rpId: c.rpId === '' ? null : c.rpId };
    },
    nameList: r.nameList,
    maskText: (text) => {
      // Fingerprints need the original text. If both maskers match it, drop the whole field: either rewrite could
      // remove the other rule's boundary and leave part of a secret behind.
      const credentialMasked = r.maskText(text);
      if (credentialMasked !== text && redactCommand(text) !== text) return EGRESS_MASK;
      return redactCommand(credentialMasked);
    },
  };
}

/** The facts the question's checks read, and the masker its recorded text passes, measured now. */
export function researchFactsOf(s: ResearchFactSources): QuestionFacts {
  const consoleHosts = attempt(() => consoleHostsOf(s.console()));
  const nameList = attempt(() => s.nameList());
  return {
    consoleHosts,
    blocklist: [],
    privateNames: nameList === 'unmeasured' ? { state: 'unreadable' } : nameList,
    fleetNames: fleetNamesOf(s),
    publicRepositories: [],
    maskChanges: (text) => s.maskText(text) !== text,
    overlordOnly: [],
  };
}
