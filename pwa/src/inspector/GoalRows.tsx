// The overview card's goal rows (desktop polish wave 233; spec 2026-11-29 §2.8, "Programme lists its goals"; plan
// 2026-12-05-overview-card-goals.md). Ring L4: it draws what `goalRowsWords.ts` decides and `useProgrammeGoals` reads.
//
// Under the Programme section's coordination line: a list named "Goals of <programme>", one row per plan epic, each its title
// (one line, cut), a small bar and the percentage, with the done and total counts on hover and in the row's accessible name.
// With the pinned spec's address the row is an in-app link to the spec at that goal (`goalHref`, through `useTabLink`: the Docs
// drawer under the session screen, the Docs page elsewhere); without one it is text with the same name. Past four rows, "See
// all" links the programme screen, which opens on its Work map tab. Quiet answers show their reason only without a coordination
// line; a failed read without a held view always shows a note.
import type { ReactNode } from 'react';
import { goalHref } from '../ledgers/ledgerLinks';
import { programmePath } from '../lib/routes';
import { useTabLink, type TabLinkProps } from '../lib/useTabLink';
import {
  goalCountsWords, goalFill, goalListOf, goalNoteOf, goalPercentWords, goalRowName, goalsListLabel, seeAllGoalsName,
  type GoalRow,
} from './goalRowsWords';
import { SEE_ALL_LABEL } from './overviewWords';
import { useProgrammeGoals } from './useProgrammeGoals';

function GoalRowBody({ row }: { row: GoalRow }): ReactNode {
  return (
    <>
      <span className="insp-goal-title">{row.title}</span>
      <span className="insp-goal-bar" aria-hidden="true">
        <span className="insp-goal-fill" style={{ inlineSize: `${goalFill(row) * 100}%` }} />
      </span>
      <span className="insp-goal-pct">{goalPercentWords(row)}</span>
    </>
  );
}

function GoalRowView({ row, link }: { row: GoalRow; link: TabLinkProps | null }): ReactNode {
  const name = goalRowName(row);
  const hover = `${row.title}\n${goalCountsWords(row)}`;
  if (link === null) {
    return (
      <span className="insp-goal" data-goal={row.key} title={hover}>
        <span className="sr-only">{name}</span>
        <span className="insp-goal-face" aria-hidden="true"><GoalRowBody row={row} /></span>
      </span>
    );
  }
  return (
    <a className="insp-goal insp-goal-link" data-goal={row.key} title={hover} aria-label={name} href={link.href} onClick={link.onClick}>
      <GoalRowBody row={row} />
    </a>
  );
}

/** The goal rows of programme `slug`, named `title`. Drawn only inside the open Programme section, which is what bounds the read. */
export function GoalRows({ slug, title, hasCoordinationLine }: { slug: string; title: string; hasCoordinationLine: boolean }): ReactNode {
  const { section, specAddress } = useProgrammeGoals(slug);
  const tabLink = useTabLink();
  if (section.kind !== 'rows') {
    const note = goalNoteOf(section, hasCoordinationLine);
    return note === null ? null : <p className="insp-goals-note">{note}</p>;
  }
  const { shown, more } = goalListOf(section.rows);
  const all = more > 0 ? tabLink(programmePath(slug)) : null;
  return (
    <>
      <ul className="insp-goals" aria-label={goalsListLabel(title)}>
        {shown.map((row) => {
          const href = goalHref(specAddress, row.key);
          return <li key={row.key}><GoalRowView row={row} link={href === null ? null : tabLink(href)} /></li>;
        })}
      </ul>
      {all !== null && (
        <a className="insp-link insp-goals-all" aria-label={seeAllGoalsName(section.rows.length)} href={all.href} onClick={all.onClick}>
          {SEE_ALL_LABEL}
        </a>
      )}
    </>
  );
}
