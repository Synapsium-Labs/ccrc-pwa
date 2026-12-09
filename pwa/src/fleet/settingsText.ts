// Text the Settings screen and its sections share. This module imports nothing from either screen, so a section can
// take a shared line without importing the screen that mounts it.
//
// Since settings Task R1c (D-5503's words, D-5507's results) it also holds the two shapes every section writes those
// words with, so no section draws them its own way:
//   * `NotedRadioSet`: a radio set whose options each carry a one-line note UNDER the option, outside its name (the
//     note is the radio's description, so a radio is still found by its label alone);
//   * `useResultLine` and `ResultLine`: the one line under a control that says how its server action ended
//     (spec §6.4). `role="status"`, polite, amber for a refusal. A toast only when the control is gone: an answer that
//     lands after its section unmounted is toasted instead, in the tone the line would have had.
// Both are written with `createElement`, as `updateAck.ts`'s `AckConfirm` is, so this file stays the one `.ts` module
// the sections already import.
//
// It sits in `fleet/`, not `screens/` (D-5897, ARCH-05): two of its readers are Settings sections that live in `fleet/`
// (`CollectLaneSection.tsx`, `HaltBanner.tsx`), and a feature module that imports a screen is a back-edge.
// `screens-back-edges.test.ts` pins the count at zero.
import { createElement, Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, MouseEvent, ReactNode } from 'react';
import { STALL_SECTION_TEXT, type StallLevel } from '../../../shared/api';
import { PLAIN_AUTO_MEMORY_TEXT } from '../../../shared/plainAutoMemory';
import { COORDINATOR_ADVISOR_TEXT } from '../../../shared/coordinatorAdvisor';
import type { RenewalMode } from '../../../shared/continuity';
import { navigate } from '../lib/router';
import type { SettingsSectionId } from '../lib/routes';
import { COLLECT_PAUSE_TEXT, COLLECT_SECTION_TEXT } from './collectLaneWords';
import { PANE_SCOPE_STOP_TEXT } from './paneScopeStopWords';
import { SCOPE_SWEEP_TEXT } from './scopeSweepWords';
import { DELEGATION_ADOPT_TEXT } from './delegationAdoptWords';
import { DISPATCH_ABANDON_TEXT } from '../../../shared/dispatch-abandon';
import { LANE_ARM_TEXT } from '../../../shared/lane-arm';
import { APPROVALS_TOPOLOGY_TEXT, OVERRIDES_TEXT } from '../../../shared/overrides';
import { RADIO_FIELDSET, RADIO_LEGEND, Radio, toast } from '@ccrc/ui';

/** A write that answered 2xx but unreadably (`postJsonOr`'s `unreadable`, D-1150): it may have landed. */
export const UNCONFIRMED_TEXT = "Saved — the server's answer could not be read; the screen will re-check.";

/** Settings' index (settings spec §3.1, D-5503): each section's purpose line, under its name on the narrow index and
 *  in a nav row's `title`; and the one line an unknown section id says, above the index (§4.1, D-5504). */
export const SETTINGS_INDEX_TEXT = {
  purpose: {
    updates: 'Which Overlord release the fleet runs, and how new releases reach it.',
    appearance: 'How Overlord looks: the layout and theme on this device, and your character on every device.',
    notifications: 'What this browser is told, and which releases the server announces to everyone.',
    automation: 'What the server does to the fleet by itself: checking on quiet workers, abandoning dispatches that never '
      + 'came back, and clearing what dead sessions leave behind.',
    security: 'Who can open this console, and the key the fleet box uses to call this server.',
    integrations: 'Linear keys and project linking, GitHub, and the folders, item links and default branches used by Docs.',
    overlord: 'The Overlord: start, rebind, restart or retire it, how far it acts alone, its model class and accounts, when it '
      + 'renews, and the facts it reads about each account.',
    // Polish wave 214: the Debug section's purpose line, the design note's (§2.3) words.
    debug: 'Measurements, test lanes and raw readings for developing ccrc. Nothing here is needed to run the fleet.',
  } satisfies Record<SettingsSectionId, string>,
  /** The diagnostic-style doors (library 1.1 take-up, Task 9; the Kit place, Kit W1 B1): pages that are not sections, so they
   *  are not `purpose` keys. Reader lab and Measure highlighting are doors on the Debug page (polish wave 214); Kit is
   *  the index's one door under the sections. */
  diagnosticPurpose: {
    'reader-lab': 'Measure reader responsiveness and sandbox checks on this device.',
    'measure-highlighting': 'Measure code-highlighting performance on this device.',
    kit: 'The packages each session is launched with: their layers and sources, and how the account homes drift from them.',
  },
  notFound: 'That section does not exist.',
  navLabel: 'Settings sections',
} as const;

/** The classes a section's "now" lines wear, by tone: one map, so the Stall watch and Temp root collector sections
 *  cannot drift apart. */
export const SETTINGS_NOW_CLASS = {
  head: 'settings-catalogue',
  note: 'settings-note',
  warn: 'settings-catalogue settings-catalogue--amber',
} as const;

/** A section's amber note: a stale read, an inline refusal, a pause that failed. */
export const SETTINGS_AMBER_NOTE = 'settings-note settings-catalogue--amber';

// ── The words (settings spec §5, §11.2; D-5503) ──────────────────────────────────────────────────────────────────
// Each "what it does" line restates a measured effect; each "when" line says when an operator would change it. They
// are sentence case and name no device (P6). The wire's enum values do not change; only these words do.

/** Settings › Updates (spec §5.1). */
export const UPDATES_TEXT = {
  whatsNewNote: 'Shows what the waiting release changes, and every release between it and what the fleet runs.',
  whatsNewWhen: 'A release is waiting and you want to know what it brings.',
  checkNowNote: 'Asks GitHub for new releases now, instead of waiting for the next check.',
  checkNowWhen: 'You know a release just shipped.',
  nodesLead: "Each machine Overlord runs on. A node's Update and Roll back move that node only.",
  channelPurpose: "Sets which release the fleet treats as newest. That drives the update line, each node's → arrow, "
    + 'the release window and, with auto-install on, what installs.',
  channelWhen: 'Once, at set-up. Choose Dev only if you want fixes as they merge and accept less tested builds.',
  autoPurpose: 'When on, the server installs a new release as soon as the release check sees it. It moves each node in '
    + 'turn (the fleet box, then the server), and a node whose new build fails its health check returns to the build '
    + 'it had. It never reinstalls a release a node was rolled back from: it waits for a newer one.',
  autoWhen: 'Once. Leave it Off if you want to choose when each release lands.',
  /** The gate note's when-line (spec §5.1), shown only while the gate note is. */
  autoGateWhen: 'Update the named nodes first.',
} as const;

/** How often the server asks GitHub, in minutes. The server's `CATALOGUE_POLL_INTERVAL_MS` is not importable here
 *  (the PWA reads no server module), so `settings-screen.test.tsx` reads that constant's source and holds this equal
 *  to it: the sentence cannot drift from the schedule it states. */
export const CATALOGUE_CHECK_MINUTES = 30;

/** The catalogue line's explanation (spec §5.1). */
export const CATALOGUE_EXPLAIN_TEXT = `The server checks GitHub for new releases every ${CATALOGUE_CHECK_MINUTES} minutes.`;

/** The Update and Roll back notes on a node row (spec §5.1). */
export function nodeUpdateNote(tag: string): string {
  return `Moves this node to ${tag}, the newest on its channel.`;
}
export function nodeRollbackNote(previous: string): string {
  return `Moves this node back to ${previous}, the release it ran before its last update.`;
}

/** Auto-install's gate note, in a sentence (spec §5.1's "today's `AUTO_GATE_NOTE`, in a sentence"). */
export function autoGateNoteText(labels: readonly string[]): string {
  return `Auto-install needs every node to run a ccrc with the update gate. Not yet: ${labels.join(', ')}.`;
}

/** Settings › Notifications (spec §5.3). */
export const NOTIFICATIONS_TEXT = {
  browserPurpose: "Lets this browser show Overlord's alerts, such as a session asking for you or a release being announced, "
    + 'even when Overlord is closed. Other browsers and devices are turned on separately.',
  browserWhen: 'On each device where you want to be told.',
  announceLegend: 'Announce new releases',
  announcePurpose: 'Chooses which new releases the server pushes about, to every browser that has push turned on, not '
    + 'only this one. A push opens Settings › Updates.',
  announceWhen: 'If Dev-channel announcements are too many, choose Stable releases only.',
} as const;

/** Settings › Automation › Stall watch (spec §5.4). */
export const STALL_WORDS = {
  purpose: 'Notices workers that have gone quiet for too long, and, at the levels you allow, checks on them, tells '
    + 'their coordinator and you, or delivers waiting mail.',
  levelLead: 'Each level does everything the one above it does, plus:',
  followNote: 'Uses the arming files set by hand on the fleet box, as before this setting existed.',
  quietLine: 'How long a worker may be silent before stall watch checks on it. Shorter means more check mail.',
} as const;

/** Each stall level's note: the new part only, checked against `STALL_LEVEL_TEXT[level].does` (`shared/api.ts`),
 *  which stays the one full sentence. A TOTAL record, so a new level is a compile error here (plan R1c's table: three
 *  of the spec's drafts stated a different fact from the sentence they summarise, and all six are replaced). */
export const STALL_LEVEL_NOTE: Record<StallLevel, string> = {
  off: 'Nothing runs.',
  log: 'Records what it would send, and sends nothing.',
  check: 'Mails a check to a worker quiet past the quiet time.',
  alert: 'Tells its coordinator, then you, when a check goes unanswered, and tells you about other long waits.',
  deliver: 'Delivers mail to a session whose main turn has ended, while its background work runs.',
  all: 'Adds checks for workers that died, froze or failed, and for stuck mail.',
};

/** "Built-in: 2 h · Range: 30 min to 12 h", every value the wire's, written by the caller's formatter. */
export function stallQuietBoundsText(builtIn: string, min: string, max: string): string {
  return `Built-in: ${builtIn} · Range: ${min} to ${max}`;
}

// ── A radio set whose options carry notes ──────────────────────────────────────────────────────────────────────

export interface NotedOption<T extends string> {
  value: T;
  label: string;
  /** The option's one-line note, drawn under it and read as its description. */
  note?: string;
  disabled?: boolean;
  /** Another element that describes this option (a held option's reason), read after its note. */
  describedBy?: string;
}

/** The note's class: the secondary ink `.settings-note` carries, and the spacing rule that tucks it under its option
 *  (fleet.css, beside `.settings-note`; no colour). */
export const OPTION_NOTE_CLASS = 'settings-note settings-option-note';

/** One option's note, the element its radio's `aria-describedby` names. Exported for the two sets that still build
 *  their fieldset by hand (Stall watch's level, the collector's choice): `markup-census.test.ts` registers that
 *  shared shape, `fieldset(legend, Radio)`, and the census is frozen while #627 holds it, so those sets keep the
 *  shape and take their notes from here, the same element `NotedRadioSet` draws. */
export function optionNote(id: string, note: string): ReactNode {
  return createElement('p', { key: `${id}-note`, id, className: OPTION_NOTE_CLASS }, note);
}

/** A set's lead line, under its legend (the stall level's "Each level does …, plus:"). */
export function setLead(text: string): ReactNode {
  return createElement('p', { className: 'settings-note' }, text);
}

/** Whether a blur leaves the set: the focus moved to nothing, or to something outside it. */
export function focusLeaves(e: FocusEvent<HTMLElement>): boolean {
  return !e.currentTarget.contains(e.relatedTarget as Node | null);
}

/** A native radio set (`fieldset`/`legend`, `@ccrc/ui`'s `Radio`) whose options each carry a note under them. The
 *  note sits OUTSIDE the option's label, so the radio's accessible name is its label alone and the note is its
 *  description. */
export function NotedRadioSet<T extends string>({
  legend, name, options, value, onPick, disabled, describedBy,
}: {
  legend: string;
  name: string;
  options: readonly NotedOption<T>[];
  value: T | null;
  onPick: (value: T) => void;
  disabled?: boolean;
  describedBy?: string;
}): ReactNode {
  const base = useId();
  return createElement(
    'fieldset',
    { className: RADIO_FIELDSET, disabled, 'aria-describedby': describedBy },
    createElement('legend', { className: RADIO_LEGEND }, legend),
    ...options.map((o, i) => {
      const noteId = o.note === undefined ? undefined : `${base}-${i}`;
      const described = [noteId, o.describedBy].filter((x): x is string => x !== undefined).join(' ');
      return createElement(
        Fragment,
        { key: o.value },
        createElement(Radio, {
          name,
          value: o.value,
          checked: value === o.value,
          disabled: o.disabled,
          'aria-describedby': described === '' ? undefined : described,
          onChange: () => onPick(o.value),
          children: o.label,
        }),
        noteId === undefined || o.note === undefined ? null : optionNote(noteId, o.note),
      );
    }),
  );
}

// ── The result line (spec §6.4; D-5507) ────────────────────────────────────────────────────────────────────────

/** `answer` for a line that reports (a write that may have landed, a request filed); `refusal` for the server's
 *  refusal or a failure, said amber. A line keeps the tone its toast had: a plain toast is an answer, an error toast
 *  a refusal. */
export type ResultTone = 'answer' | 'refusal';
export interface ResultLineValue { text: string; tone: ResultTone }

/** The class a result line wears: the secondary note for an answer, the section's amber note for a refusal (the
 *  existing `SETTINGS_AMBER_NOTE`, the page's "inline refusal" ink), plus the spacing hook. */
export function resultLineClass(tone: ResultTone): string {
  return `${tone === 'refusal' ? SETTINGS_AMBER_NOTE : 'settings-note'} settings-result`;
}

export interface ResultLineApi {
  line: ResultLineValue | null;
  /** Say how the action ended: under the control while it is on screen, as a toast once it is gone. */
  say: (text: string, tone?: ResultTone) => void;
  /** The next action on the control starts with no line. */
  clear: () => void;
}

/** One control's result line. `say` writes the line while the component is mounted; after it unmounts (the operator
 *  left the section while the request was in flight) the same sentence is toasted, an error toast for a refusal. */
export function useResultLine(): ResultLineApi {
  const [line, setLine] = useState<ResultLineValue | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const say = useCallback((text: string, tone: ResultTone = 'answer') => {
    if (live.current) setLine({ text, tone });
    else toast(text, tone === 'refusal' ? 'error' : 'info');
  }, []);
  const clear = useCallback(() => setLine(null), []);
  return { line, say, clear };
}

/** The line itself, directly under its control. `className` replaces the page's ink where the line sits on another
 *  ground (the home screen's halt banner); the role and the live politeness are the same everywhere. */
export function ResultLine({ line, className }: { line: ResultLineValue | null; className?: string }): ReactNode {
  if (line === null) return null;
  return createElement('p', {
    className: className ?? resultLineClass(line.tone),
    role: 'status',
    'aria-live': 'polite',
  }, line.text);
}

// ── The cards (settings Task R2b2; spec §3.3, §5.4, §5.5; D-5503) ─────────────────────────────────────────────────
// Every card on a section page is a `Section` with a scope, a title and a purpose line, all from here, so the scope
// census (settings-frame.test.tsx) reads one table and no page spells its own.

/** Whose a card's setting is (spec §3.3): Refined draws it as the eyebrow, Instrument as the head's tag. */
export const SETTINGS_SCOPE = {
  fleet: 'Whole fleet',
  device: 'This device',
  browser: 'This browser',
  box: 'This box',
  you: 'You',
} as const;
export type SettingsScope = (typeof SETTINGS_SCOPE)[keyof typeof SETTINGS_SCOPE];

/** One card's head: whose it is, its name, and what it is for. */
export interface SettingsCardText { scope: SettingsScope; title: string; purpose: string }

/** Overlord W1a hand-offs: the soft-renewal mode's words (Table 11.1d). One sentence each; the choices are L0's. */
export const RENEWAL_MODE_TEXT = {
  legend: 'When soft renewals happen',
  purpose: 'When a coordinator\'s conversation is renewed for a soft reason (two compactions, a new install). '
    + 'Nothing changes while the continuity lane is in shadow.',
  choices: { 'when-away': 'When I\'m away', 'on-schedule': 'On schedule' } satisfies Record<RenewalMode, string>,
  notes: {
    'when-away': 'A long-lived session renews at a break in your activity.',
    'on-schedule': 'A long-lived session renews when due, waiting at most 30 minutes for a break.',
  } satisfies Record<RenewalMode, string>,
  unread: 'The server could not read this row, so soft renewals follow the default.',
} as const;

/** Each card's head, by section, in §3.3's order. A section page renders its cards from its own list here, so the
 *  order is written once (Updates' list is C5's one-line insert point for the Claude Code card). */
export const SETTINGS_CARDS = {
  updates: {
    fleetVersion: {
      scope: SETTINGS_SCOPE.fleet, title: 'Fleet version',
      purpose: 'Which release the fleet runs, the releases it can move to, and when the server last looked for new ones.',
    },
    nodes: { scope: SETTINGS_SCOPE.fleet, title: 'Nodes', purpose: UPDATES_TEXT.nodesLead },
    /** D-6917: what each box reported about its own settings (spec 2026-10-25 §2.5), read-only. */
    boxSettings: {
      scope: SETTINGS_SCOPE.fleet, title: 'Box settings',
      purpose: "Each node's settings as reported by the box, grouped by what uses them, with where each value came from.",
    },
    policy: {
      scope: SETTINGS_SCOPE.fleet, title: 'Update policy',
      purpose: 'Which releases count as newest, and whether the server installs them by itself.',
    },
  },
  appearance: {
    look: {
      scope: SETTINGS_SCOPE.device, title: 'Layout and theme',
      purpose: 'How Overlord looks on this device. Other devices keep their own choice.',
    },
    character: {
      scope: SETTINGS_SCOPE.you, title: 'Character',
      purpose: 'The face the console wears, and the name it speaks under. Your choices follow you to every device.',
    },
  },
  notifications: {
    browser: { scope: SETTINGS_SCOPE.browser, title: 'Push notifications', purpose: NOTIFICATIONS_TEXT.browserPurpose },
    fleet: { scope: SETTINGS_SCOPE.fleet, title: 'Release announcements', purpose: NOTIFICATIONS_TEXT.announcePurpose },
  },
  automation: {
    stall: {
      scope: SETTINGS_SCOPE.fleet, title: STALL_SECTION_TEXT.title, purpose: STALL_WORDS.purpose,
    },
    /** D-8382: the emergency overrides placed by hand on the fleet box, after Stall watch, which names two of them. */
    overrides: {
      scope: SETTINGS_SCOPE.fleet, title: OVERRIDES_TEXT.title, purpose: OVERRIDES_TEXT.purpose,
    },
    collector: {
      scope: SETTINGS_SCOPE.fleet, title: COLLECT_SECTION_TEXT.title, purpose: COLLECT_SECTION_TEXT.purpose,
    },
    /** D-8274 (spec 2026-10-28 R-6): the one switch of each lane that ships in shadow, after Temp root collector. */
    shadowLanes: {
      scope: SETTINGS_SCOPE.fleet, title: LANE_ARM_TEXT.title, purpose: LANE_ARM_TEXT.purpose,
    },
    dispatch: {
      scope: SETTINGS_SCOPE.fleet, title: DISPATCH_ABANDON_TEXT.title, purpose: DISPATCH_ABANDON_TEXT.purpose,
    },
    pause: {
      scope: SETTINGS_SCOPE.fleet, title: COLLECT_PAUSE_TEXT.title, purpose: COLLECT_PAUSE_TEXT.stops,
    },
    roll: {
      scope: SETTINGS_SCOPE.fleet, title: 'Roll idle sessions',
      purpose: 'Restarts an idle session onto the current Overlord release and the newest Claude Code build, resuming its '
        + 'conversation, once it has been quiet for 90 minutes. One session at a time, and never one that is working.',
    },
    /** Overlord W1a launch profiles PR B (H14): auto memory for plain sessions, after Roll idle sessions. */
    plainMemory: {
      scope: SETTINGS_SCOPE.fleet, title: PLAIN_AUTO_MEMORY_TEXT.legend, purpose: PLAIN_AUTO_MEMORY_TEXT.purpose,
    },
    /** The coordinator advisor (D-8967), after Auto memory for plain sessions. */
    coordinatorAdvisor: {
      scope: SETTINGS_SCOPE.fleet, title: COORDINATOR_ADVISOR_TEXT.legend, purpose: COORDINATOR_ADVISOR_TEXT.purpose,
    },
    /** Overlord W1a hand-offs: when soft renewals happen, after Auto memory for plain sessions. */
    renewalMode: {
      scope: SETTINGS_SCOPE.fleet, title: RENEWAL_MODE_TEXT.legend, purpose: RENEWAL_MODE_TEXT.purpose,
    },
    /** D-8121: the browser MCP servers' box default and what the fleet's running sessions use, before Roll idle sessions. */
    browser: {
      scope: SETTINGS_SCOPE.fleet, title: 'Browser tools',
      purpose: 'Whether fleet sessions start the browser MCP servers (Playwright, Chrome DevTools). Off by default: '
        + 'a session that needs a browser asks for one.',
    },
    /** D-7902: the deliberate stop's pane-scope switch, after Roll idle sessions, one of the stops it reaches. */
    paneScopeStop: {
      scope: SETTINGS_SCOPE.fleet, title: PANE_SCOPE_STOP_TEXT.title, purpose: PANE_SCOPE_STOP_TEXT.purpose,
    },
    /** D-7994: the sweep's two switches, after Stop leftovers, which hands the sweep whatever a deliberate stop leaves. */
    scopeSweep: {
      scope: SETTINGS_SCOPE.fleet, title: SCOPE_SWEEP_TEXT.title, purpose: SCOPE_SWEEP_TEXT.purpose,
    },
    /** D-8114: the delegation lane's keep switch, after Leftover processes, the other card about what happens to a finished
     *  session's leftovers. */
    delegationAdopt: {
      scope: SETTINGS_SCOPE.fleet, title: DELEGATION_ADOPT_TEXT.title, purpose: DELEGATION_ADOPT_TEXT.purpose,
    },
    /** D-7860: the fleet box's backup, a quiet line; the card before Test box, which stays the section's last. */
    backup: {
      scope: SETTINGS_SCOPE.fleet, title: 'Backups',
      purpose: 'When the fleet box last backed up, from the state files its backup job keeps. A failed or stale backup '
        + 'also shows a banner above the fleet.',
    },
    /** D-7898: work kept inside Claude Code's transcript folders, a quiet count; after Backups, before Test box. */
    transcripts: {
      scope: SETTINGS_SCOPE.fleet, title: 'Work in transcript folders',
      purpose: 'Files and folders sessions left inside the Claude config dirs\' transcript folders, which belong in a '
        + 'workspace or a temp root. Counted on the fleet box every 10 minutes; nothing is deleted.',
    },
    /** Test box plan TB10 (D-7412): the section's last card (D-7418). */
    testbox: {
      scope: SETTINGS_SCOPE.fleet, title: 'Test box',
      purpose: 'Whether overlord test runs on the test box instead of the fleet host, and how that box is doing: its tools, '
        + 'its runs and queue, and why runs fell back here in the last day.',
    },
  },
  security: {
    gate: {
      scope: SETTINGS_SCOPE.box, title: 'Sign-in gate',
      purpose: 'Whether this console asks who you are before it opens. The gate is set on the server, not here.',
    },
    // Your sign-in and This session came from Accounts (settings Task R2d, D-5508); Security shows them only while
    // the gate is armed.
    signIn: {
      scope: SETTINGS_SCOPE.you, title: 'Your sign-in',
      purpose: 'The passkeys that can sign you in to this console without the passphrase.',
    },
    session: {
      scope: SETTINGS_SCOPE.browser, title: 'This session',
      purpose: 'The sign-in this browser holds now.',
    },
    // Box token's purpose line names the rotation interval, so it is built beside the card from the interval
    // constant (`SecuritySection.tsx`'s `BOX_TOKEN_TEXT.purpose`); only its scope is here. Linear and Project linking
    // followed it until D-8932 moved them to the Integrations section, below.
    // D-8382: the approvals topology, one read-only line, last: where approval rulings are minted and signed, and what the
    // single-box opt-in does on this box. Its body is `ApprovalsTopologyCard.tsx`'s.
    approvals: {
      scope: SETTINGS_SCOPE.box, title: APPROVALS_TOPOLOGY_TEXT.title, purpose: APPROVALS_TOPOLOGY_TEXT.purpose,
    },
    // Approvals plan 2026-11-18 §3.1 (M38): the permission-prompt counter, after the approvals line. Body: `ApprovalCensusSection.tsx`.
    approvalCensus: {
      scope: SETTINGS_SCOPE.box, title: 'Permission prompts (M38)',
      purpose: 'How many permission prompts reached you, per programme-day, and which route each one took. Read only. '
        + 'Moves beside M1 on the Week page when that page is built.',
    },
  },
  /** D-8932: the services ccrc works with, a section of their own (they sat on Security). */
  integrations: {
    // The Linear card (named workspaces S4b; one key per workspace since #1444, spec §10.2): the keys are credentials this
    // box holds, so its scope is the box's. Its body, the state sentences and the controls are `LinearSection.tsx`'s.
    linear: {
      scope: SETTINGS_SCOPE.box, title: 'Linear',
      purpose: 'Linear keys let every session on this fleet read and write Linear through Overlord, and show real ticket titles. Add one key for each Linear workspace. Sessions never see a key.',
    },
    // The Project linking card (the linking standard, D-8147) follows Linear: a private repository carries the ticket id
    // in its branch, pull request and commits; a public one never does. Its rows and controls are
    // `ProjectLinkingCard.tsx`'s.
    linking: {
      scope: SETTINGS_SCOPE.box, title: 'Project linking',
      purpose: 'How each project\'s pull requests reach their Linear ticket. A private repository carries the ticket id in its branch, pull request and commits. A public one never does: the pull request is linked from Linear instead.',
    },
    // The GitHub card: read-only. What ccrc uses for GitHub today and what the readings say of it (`GitHubCard.tsx`,
    // `githubWords.ts`). The sign-in is the fleet box's, and every session and every project rides it.
    github: {
      scope: SETTINGS_SCOPE.fleet, title: 'GitHub',
      purpose: 'How Overlord reaches GitHub.',
    },
    // The Docs folders card (X2 P2.4, spec 4.1 "Settings"): the folders outside the projects that Docs may read. They are
    // registered on the fleet box and apply to the whole console, so the scope is the box's. Its body is
    // `DocsFoldersSection.tsx`'s.
    docsFolders: {
      scope: SETTINGS_SCOPE.box, title: 'Docs folders',
      purpose: 'Folders outside your projects that Docs may read: only the docs sections of each, read-only.',
    },
    docsSettings: {
      scope: SETTINGS_SCOPE.box, title: 'Docs settings',
      purpose: 'Set item links and project default branches.',
    },
  },
  // Settings › Overlord (Overlord W1 home C): drawn only while the server advertises `overlord-v1`. Each card writes through
  // its own door, which decides the step-up (`OverlordSection.tsx`).
  overlord: {
    designation: {
      scope: SETTINGS_SCOPE.fleet, title: 'The Overlord',
      purpose: 'Which session is The Overlord, the way to its Throne Room, and Retire.',
    },
    // Overlord wave 299: the controls that left the Throne Room, each card under the section's one step-up.
    session: {
      scope: SETTINGS_SCOPE.fleet, title: 'Its session',
      purpose: 'Start The Overlord by itself or now, open its session, rebind it to a new session, or restart it.',
    },
    ladder: {
      scope: SETTINGS_SCOPE.fleet, title: 'Autonomy ladder',
      purpose: 'How far The Overlord may act without you, and the latches that hold it lower. Pause stays in the Throne Room.',
    },
    model: {
      scope: SETTINGS_SCOPE.fleet, title: 'Model class',
      purpose: 'The model class The Overlord runs on.',
    },
    accountSet: {
      scope: SETTINGS_SCOPE.fleet, title: 'Account set',
      purpose: 'The pools whose accounts The Overlord may use, in the order it tries them.',
    },
    backstop: {
      scope: SETTINGS_SCOPE.fleet, title: 'Renewal backstop',
      purpose: 'The hour of the day The Overlord renews at the latest, in the time zone you pick.',
    },
    retention: {
      scope: SETTINGS_SCOPE.fleet, title: 'Response retention',
      purpose: 'How many days the record of how you answered The Overlord is kept.',
    },
    accounts: {
      scope: SETTINGS_SCOPE.fleet, title: 'Account facts',
      purpose: 'For each account: whether Fable bills credits, whether its continuity is recorded, and any hold on it.',
    },
    // Overlord W2 Settings: the decision model's host and rows, and the private-name list. Each writes through its own door.
    decisionHost: {
      scope: SETTINGS_SCOPE.fleet, title: 'Decision model host',
      purpose: 'Where The Overlord asks its small questions, and the key it asks with. The key is never shown back.',
    },
    decisionRows: {
      scope: SETTINGS_SCOPE.fleet, title: 'Decision model rows',
      purpose: 'Each question the decision model may be asked: off, shadow (asked and recorded) or armed, and its daily ceiling.',
    },
    privateNames: {
      scope: SETTINGS_SCOPE.fleet, title: 'Private-name list',
      purpose: 'Names the relay checks outgoing text for. The list is never shown back.',
    },
  },
  /** Polish wave 214: Settings › Debug holds cards moved from Automation (shadowLanes, testbox, transcripts), Updates
   *  (boxSettings) and Security (approvalCensus). Each keeps its head under the key above that its component reads, so this
   *  list is empty: the page's order is `DebugSection.tsx`'s. */
  debug: {},
} as const satisfies Record<SettingsSectionId, Record<string, SettingsCardText>>;

/** Security's pointer for a link that still opens it for Linear (D-8932): a Waiting on you item
 *  written before the move names `/settings/security` in its text. */
export const SECURITY_MOVED_TEXT = {
  note: 'Linear keys and project linking are now in Integrations.',
  link: 'Open Integrations',
} as const;

/** Box token's head without its purpose line (above). */
export const BOX_TOKEN_CARD = { scope: SETTINGS_SCOPE.box, title: 'Box token' } as const;

/** The Linear card's note under its Add a workspace field (#1444, spec §10.2): the read-access note the one-key card's
 *  not-connected sentence carried, now about what a session may do with a key. */
export const LINEAR_READ_ONLY_NOTE = 'A read-only key lets sessions read but not write.';

/** The sign-in gate card's words per state, and the banner every Settings page shows while the gate is off and the
 *  page was reached from another machine (spec §5.5). The gate has no control here: it is set on the server (§1.4). */
export const SIGN_IN_GATE_TEXT = {
  on: 'Sign-in is on. Only someone with your passphrase or a passkey can open this console.',
  lockedOut: 'Sign-in is locked: too many failed attempts. It reopens by itself shortly.',
  exposedLead: 'Sign-in is off. Anyone who can reach this page can control your fleet.',
  remedy: "Set CCRC_AUTH=on, CCRC_RP_ID and CCRC_ORIGIN together in the server's ccrc.env, then restart it "
    + '(ccrc expose writes all three).',
  laterCards: 'Passkeys and sign-out appear here once sign-in is on.',
  loopback: 'Sign-in is off. This console is reachable from this machine only.',
  unread: 'Sign-in state could not be read.',
  /** The banner's link, after `exposedLead`; it opens Settings › Security. */
  bannerLink: 'Fix it in Security',
} as const;

/** The when-line's class (spec §5: "when you would change it"), the tertiary step under a control's notes. Its rule
 *  is `settings.css`'s, grounded on the card it sits in (design/audit.mjs). */
export const SETTINGS_WHEN = 'settings-when';

/** An in-app link's click: a plain click moves within the app; a modified one keeps the browser's own new tab. */
export function inAppClick(path: string): (e: MouseEvent<HTMLAnchorElement>) => void {
  return (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };
}
