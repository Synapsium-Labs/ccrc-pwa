// The worktrees a session holds (D-8782): they moved from the fleet list's rows to the session's own details, with the row's
// words and its three controls (Keep worktree, Attach to…, Not delegated), going through the same doors and refusals; since
// desktop polish wave 231 (spec 2026-11-29 §2.8) the overview card's Worktrees section draws them (`WorktreesSection`), not
// the Session section's details. The words are `delegationWords.ts`'s and the controls `WorktreeControls`'; this draws what
// they say and decides nothing.
//
// Each worktree is ONE row, like a list row (wave 231): an icon, its short name (`worktreeShortName`, the last part of its
// path), cut with an ellipsis by the card's stylesheet, and its controls at the row's end, drawn small. Every word the old
// line said (what made it, its full path, `via` its worker, its disposition, the other project whose code it is, the
// inferred and Bash-call chips) is said on hover (`title`) and in the row's accessible name, and kept as plain words a screen
// reader reads in the row, so none is lost. A row says no liveness word (session helpers H3, D-8875; spec §4.4); a presence
// on disk not measured is said once, above the rows.
import { Fragment, useRef } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import { WorktreeControls } from '../fleet/WorktreeControls';
import { workingOnCard } from '../fleet/fleetTree';
import type { SessionWorktree } from '../fleet/sessionWorktrees';
import {
  creatorChip, inferredChip, offerOf, presenceUnmeasured, presenceWord, worktreeControls, worktreeLine, worktreeStateParts,
} from '../fleet/delegationWords';
import { worktreeShortName } from '../inspector/overviewWords';

/** Every word a worktree's row says beyond its short name, in the old line's order: what made it, its path, `via` its worker,
 *  its disposition, the other project whose code it is, then its chips. */
function rowWords(sw: SessionWorktree, project: string, now: number): { words: readonly string[]; path: string } {
  const { lease: l, viaLabel } = sw;
  const w = worktreeLine(l, viaLabel, workingOnCard({ project: l.project }, project));
  const chips = [inferredChip(l), creatorChip(l)].flatMap((c) => (c === null ? [] : [c.text]));
  const other = w.sourceProject === null ? [] : [`works on ${w.sourceProject}’s code`];
  return { words: [...w.parts, ...worktreeStateParts(l, now), ...other, ...chips], path: w.title };
}

/** The session's worktrees, one row each, in a list the Worktrees section names (`listId`, its See all's target). `getHeading`
 *  is where the focus goes when a row leaves, or loses its controls, while one of them holds it: the section's own heading
 *  while the section stays, else the overview card (`WorktreesSection`). Nothing when it holds none. */
export function SessionWorktrees({ worktrees, project, nowMs, listId, getHeading }: {
  worktrees: readonly SessionWorktree[];
  /** This session's project: a worktree of another project's code says so, as the fleet row did. */
  project: string;
  nowMs?: number;
  listId?: string;
  getHeading: () => HTMLElement | null;
}): ReactNode {
  // Read through a ref, never a closure: a control registers its leave-time hand-off once, at mount, so a prop read there would
  // be the first render's (review 2995 F2).
  const heading = useRef(getHeading);
  heading.current = getHeading;
  if (worktrees.length === 0) return null;
  const now = nowMs ?? Date.now();
  // The presence on disk the wire did not measure, said once above the rows (spec §4.4), in the Archive's words and by its
  // count (`presenceWord`, `presenceUnmeasured`).
  const presence = presenceWord(presenceUnmeasured(worktrees.map(({ lease: l }) => l)));
  return (
    <>
      {presence !== null && <p className="sess-worktrees-presence" data-presence="">{presence}</p>}
      <ul className="sess-worktrees" id={listId}>
        {worktrees.map((sw) => {
          const { lease: l, attachLabel } = sw;
          const { words, path } = rowWords(sw, project, now);
          const label = words.join(' · ');
          // D-6999: the chips are words, never colour alone, and nothing acts on the row but the operator's own tap (PR10). A
          // row from an older server (without PR7's fields) adds no word and no control (W5-U10).
          const controls = worktreeControls(l, attachLabel);
          return (
            <li key={l.leaseId} className="sess-worktree" title={label} aria-label={label} data-path={path}>
              <Icon name="folder-code" className="sess-worktree-icon" />
              <span className="sess-worktree-name" aria-hidden="true">{worktreeShortName(path)}</span>
              <span className="sr-only">
                {words.map((word, i) => (
                  <Fragment key={i}>{i === 0 ? null : ' · '}<span className="sess-worktree-word">{word}</span></Fragment>
                ))}
              </span>
              {controls !== null && <WorktreeControls leaseId={l.leaseId} worktree={l.adminRecord} controls={controls}
                offer={offerOf(l.leaseId, controls, l)} nowMs={now} getHeading={() => heading.current()} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}
