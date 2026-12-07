// The fleet's shared chrome state, lifted above the fleet screen (D-5468).
//
// Before W2 `FleetScreen` owned three polls (`/api/fleet/health` every 15 s, `/api/updates` every 60 s, and the
// `/api/projects` plane) and the open state of its five sheets. In the two skins the fleet list is a skin's part, so
// it remounts on a skin switch, and more than one part reads the same health and updates (Instrument's status bar,
// Refined's app bar, either list). Left on the screen, a switch would close an open sheet (spec §5.4) and a second
// reader would start a second poll. So the provider below calls each plane ONCE for the whole shell, and every
// reader asks `useFleetChrome()` instead of polling on its own.
//
// Outside a provider `useFleetChrome()` THROWS rather than answering a default: a part that forgets the host would
// otherwise start rendering with no health, no updates and sheets that never open, and say nothing.
import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { FleetHealth } from '../../../shared/api';
import { useFleetHealth } from './useFleetHealth';
import { useUpdatesView, type UpdatesPoll } from './useUpdatesView';
import { useProjectRows, type ProjectRowsPlane } from './useProjectRows';
import { useActionsSheet, type ActionsSheet } from './useActionsSheet';
import { useArchiveAll, type ArchiveAllPlane } from './ArchiveAllPlane';
import { groupFleet } from './groupFleet';
import { useLandingLines, type LandingLines } from './useLandingLines';
import type { FleetStore } from '../stores/fleet';
import { useWaitingRefetch } from '../ledgers/waitingStore';

export interface FleetChrome {
  /** The store the planes and the sheets act on (the app's, or a test's). */
  store: FleetStore;
  /** ONE `/api/fleet/health` poll, read by the banners and `BuildLine` (spec §6). */
  health: FleetHealth | null;
  /** ONE `/api/updates` poll (centralised-update §13), handed to every reader of the inventory. */
  updates: UpdatesPoll;
  /** The `/api/projects` plane: rows, class, placement readers, the `+`'s in-flight set, the pool sheet's selection. */
  projects: ProjectRowsPlane;
  /** The ··· sheet's lifecycle: which session it is about, and what it does when that session changes or vanishes. */
  actions: ActionsSheet;
  /** "Archive all"'s loop and its in-flight set, which every card reads. */
  archiveAll: ArchiveAllPlane;
  /** Which project's "Archive all" confirm is asking, or none. */
  archiveAllFor: string | null;
  setArchiveAllFor: (project: string | null) => void;
  newOpen: boolean;
  setNewOpen: (open: boolean) => void;
  /** The project the new-session sheet opens on (picked once an account is), or none: the Add project toast's
   *  "Start session" sets it. */
  newProject: string | null;
  setNewProject: (project: string | null) => void;
  /** Which project's `+` sheet is open (named workspaces S7), or none. */
  addWorkspaceFor: string | null;
  setAddWorkspaceFor: (project: string | null) => void;
  /** Whether the Add project sheet is open (add-project spec 2026-11-04). */
  addProjectOpen: boolean;
  setAddProjectOpen: (open: boolean) => void;
  /** The guarded reap flow's subject, by id only: the session is looked up fresh from the live list. */
  reapId: string | null;
  setReapId: (id: string | null) => void;
  /** ONE `/api/landing` poll over every project the fleet's cards name (desktop polish wave 216): the project cards'
   *  markers read it, and so does the overview card's Landing section (wave 218, plan wave E2), so a project's line is
   *  read once however many places draw it. Never spelled `landing` alone (`rings/pwa-one-owner`). */
  landingLines: LandingLines;
}

const FleetChromeContext = createContext<FleetChrome | null>(null);

export function FleetChromeProvider({ store, children }: { store: FleetStore; children?: ReactNode }): ReactNode {
  const useStore = store;
  const sessions = useStore((s) => s.sessions);
  const pools = useStore((s) => s.pools);
  const health = useFleetHealth();
  const updates = useUpdatesView();
  const projects = useProjectRows(pools, store.getState().setProjects);
  const actions = useActionsSheet(sessions);
  const archiveAll = useArchiveAll(store);
  // ONE refetch of the Waiting on you list for the whole shell, on focus and visibility (desktop-polish PL5a, review 1336).
  useWaitingRefetch(store);
  const [archiveAllFor, setArchiveAllFor] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newProject, setNewProject] = useState<string | null>(null);
  const [addWorkspaceFor, setAddWorkspaceFor] = useState<string | null>(null);
  const [addProjectOpen, setAddProjectOpen] = useState(false);
  const [reapId, setReapId] = useState<string | null>(null);
  // Landing order wave 5k (D-9108), lifted here from `FleetCards` in desktop polish wave 216: the projects are the ones
  // the fleet's cards are drawn for, from the cards' own grouping (`groupFleet`, which `fleetTree` maps), so a card and
  // its project's line always agree, and the hook re-reads only when that set changes (R4). The poll's reach moved with
  // it (fix round 1, F4): it runs wherever this provider does, every route but the Docs tab, so also where no card is
  // drawn (Instrument's Status view, the Waiting item route at a desk, the first run); since wave 218 the overview card's
  // Landing section reads it on a session's route as well. The coordinator accepted that reach; no route gate.
  const landingProjects = useMemo(
    () => groupFleet(sessions, projects.knownProjects).map((g) => g.project), [sessions, projects.knownProjects]);
  const landingLines = useLandingLines({ projects: landingProjects });
  // Memoised (C6, D-6438). The provider re-renders on every fleet frame that changes a row (it reads `sessions` for
  // the actions sheet's lifecycle), and an inline object would give each of its consumers a new context value, and
  // so a render, on every one of them. Each plane is stable between changes of its own (`use*` below), so the value
  // changes only when something a consumer reads did.
  const value = useMemo<FleetChrome>(() => ({
    store, health, updates, projects, actions, archiveAll,
    archiveAllFor, setArchiveAllFor, newOpen, setNewOpen, newProject, setNewProject, addWorkspaceFor, setAddWorkspaceFor,
    addProjectOpen, setAddProjectOpen, reapId, setReapId, landingLines,
  }), [store, health, updates, projects, actions, archiveAll, archiveAllFor, newOpen, newProject, addWorkspaceFor, addProjectOpen, reapId,
    landingLines]);
  return <FleetChromeContext.Provider value={value}>{children}</FleetChromeContext.Provider>;
}

export function useFleetChrome(): FleetChrome {
  const chrome = useContext(FleetChromeContext);
  if (chrome === null) throw new Error('FleetChrome is not mounted');
  return chrome;
}

/** The shell's one health poll for a reader that may render where no provider is mounted (D-7860: Settings' quiet
 *  Backups line, whose page a test may mount alone). Inside a provider it is `useFleetChrome().health`; outside one it
 *  is `undefined`, which such a reader says as "not known yet". A part that needs the chrome's planes or sheets asks
 *  `useFleetChrome()`, which throws instead. */
export function useChromeHealthIfMounted(): FleetHealth | null | undefined {
  return useContext(FleetChromeContext)?.health;
}

/** The shell's one landing poll for a reader that may render where no provider is mounted (desktop polish wave 218: the
 *  overview card's Landing section, inside a session screen that many suites mount alone, as `useChromeHealthIfMounted`'s
 *  page is). Inside a provider it is `useFleetChrome().landingLines`; outside one it is `undefined`, which the section
 *  draws as nothing. It never polls: the provider's call is the one read of each project's line. */
export function useChromeLandingLinesIfMounted(): LandingLines | undefined {
  return useContext(FleetChromeContext)?.landingLines;
}

/** The shell's one updates poll for a reader that may render where no provider is mounted (desktop polish wave 232: the
 *  overview card's Browser tools switch, which reads the box default off it, inside a session screen many suites mount
 *  alone). Inside a provider it is `useFleetChrome().updates`; outside one it is `undefined`, which the switch reads as a
 *  box default not known. It never polls. */
export function useChromeUpdatesIfMounted(): UpdatesPoll | undefined {
  return useContext(FleetChromeContext)?.updates;
}
