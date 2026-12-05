// The Work map tab's goals panel (desktop polish wave 234; spec 2026-12-03 §3.1; plan section 4.1). Ring L4: it reads the
// programme's Goals (the frame's copy, else one fetch on arrival), wires Ratify, and draws `GoalsPanel` with two slots filled:
// under the heading, the pinned spec as a link (the screen's Docs drawer opens it on a plain click) and the state word, home
// project and project count; after "In short", the two bars (Tickets, Checkpoints met) and the numbered definition of done with a
// proved tick per item. Every figure is handed in (`GoalsFigures`, read off the work map by `goalsFiguresOf`); every word is
// `workTreeWords.ts`'s or `GoalsPanel`'s; it decides nothing.
//
// GOALS COME FROM TWO PLACES AND NEITHER IS "NOT PINNED" (moved here from the programme screen, PL5b, D-7713). The `waiting` frame
// carries Goals for each programme that has an item or a pin, re-sent whenever they change, so its entry for THIS programme wins
// whenever there is one; `GET /api/programmes/:slug/goals` is asked once on arrival and answers for a programme the frame does not
// list. A read that fails changes nothing when there is a copy and, when there is none, says so.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { GoalsVersion, GoalsView } from '../../../shared/ledgers';
import { api, ApiError } from '../lib/api';
import { LEDGER_REFUSAL_TEXT, apiErrorText, refusalText } from '../lib/refusalWords';
import { GoalsPanel, SpecLink } from './GoalsPanel';
import { specHref } from './ledgerLinks';
import { ratifyFailureOf } from './ledgerWords';
import { isGoalsFor } from './waitingView';
import type { GoalsFigures } from './WorkMapTab';
import type { DoneWhenSource } from './workRead';
import {
  CHECKPOINTS_MET_WORD, NOT_PROVED_SR, PROVED_SR, STORED_DONE_WHEN_NOTE, TICKETS_WORD, barWords, doneWhenHeading, projectsWords,
} from './workTreeWords';

/** What the read of Goals has come to: not answered yet, refused or unreachable, or the programme's view. Three conditions the
 *  screen words differently, so three values and no `null`. */
export type GoalsRead = 'reading' | 'failed' | GoalsView;

/** Ask for the programme's Goals once on arrival, again for a new slug, and again on `reread` (Ratify, Refresh). A view that is
 *  not for this programme, or not a view at all, is a failed read. The read is kept beside the slug it was asked for, so a new
 *  slug reads `reading` from its first render (carry C, D-7951; review 1386 F6). */
export function useGoalsRead(slug: string): { read: GoalsRead; reread: () => void } {
  const [epoch, setEpoch] = useState(0);
  const [read, setRead] = useState<{ slug: string; read: GoalsRead }>({ slug, read: 'reading' });
  useEffect(() => {
    let live = true;
    api.goals(slug).then(
      (answer) => { if (live) setRead({ slug, read: answer.ok === true && isGoalsFor(answer.goals, slug) ? answer.goals : 'failed' }); },
      () => { if (live) setRead({ slug, read: 'failed' }); },
    );
    return () => { live = false; };
  }, [slug, epoch]);
  return { read: read.slug === slug ? read.read : 'reading', reread: useCallback(() => setEpoch((n) => n + 1), []) };
}

/** The goals the page draws: the frame's copy for this programme, else the fetched one, else null. */
export const goalsOf = (held: GoalsView | null, read: GoalsRead): GoalsView | null =>
  held ?? (read !== 'reading' && read !== 'failed' ? read : null);

/** One bar: its label, "n/m (p%)" or "none yet", and a fill in the accent, the success tone when full. */
function Bar({ label, n, m }: { label: string; n: number; m: number }): ReactNode {
  const w = barWords(n, m);
  return (
    <div className="pw-bar" data-full={w.full ? 'true' : 'false'}>
      <span className="pw-bar-label">{label}</span>
      <span className="pw-bar-text">{w.text}</span>
      <span className="pw-bar-track" aria-hidden="true"><span className="pw-bar-fill" style={{ inlineSize: `${w.fill * 100}%` }} /></span>
    </div>
  );
}

/** The two bars and the numbered definition of done, from the work map's figures. */
function Progress({ figures }: { figures: GoalsFigures }): ReactNode {
  const t = figures.progress.tickets;
  const c = figures.progress.checkpoints;
  return (
    <div className="pw-progress">
      <div className="pw-bars">
        {t !== null ? <Bar label={TICKETS_WORD} n={t.done} m={t.total} /> : figures.runsHeadline !== null && <p className="pw-bar-runs">{figures.runsHeadline}</p>}
        <Bar label={CHECKPOINTS_MET_WORD} n={c.met} m={c.total} />
      </div>
      {figures.doneWhen.length > 0 && (
        <div className="pw-donewhen">
          <h3 className="pg-goals-label">{doneWhenHeading(figures.doneWhen)}</h3>
          <ol className="pw-donewhen-list">
            {figures.doneWhen.map((d, i) => (
              <li key={i} className="pw-donewhen-item" data-proved={d.proved ? 'true' : 'false'}>
                <span className="pw-tick" aria-hidden="true">{d.proved ? '✓' : ''}</span>
                <span className="pw-donewhen-text">{d.text}</span>
                <span className="sr-only">{d.proved ? PROVED_SR : NOT_PROVED_SR}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

export function ProgrammeGoals({ slug, title, read, held, reread, homeProject, stateWord, itemHref, figures, doneWhenSource }: {
  slug: string; title: string; read: GoalsRead; held: GoalsView | null; reread: () => void; homeProject: string | null;
  /** The programme's lifecycle word (`lifecycleWord`), or null when its row carries none. */
  stateWord: string | null;
  itemHref: (itemId: number) => string | null;
  figures: GoalsFigures | null;
  /** Where the definition of done comes from (`doneWhenSourceOf`, review 4952 F2): the plan's numbered list when `drawn`, else
   *  the stored list, with the plan's reading or failed state in words beside it. */
  doneWhenSource: DoneWhenSource;
}): ReactNode {
  // The ratify control (Overlord W1, portfolio B): what a failure means is `ratifyFailureOf`'s; this panel only wires it.
  const [ratifyNote, setRatifyNote] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const ratify = (version: GoalsVersion): void => {
    setRatifyNote(null);
    api.ratifyGoals(slug, version).then(reread, (err: unknown) => {
      const failure = err instanceof ApiError ? ratifyFailureOf(err.status, err.body) : { kind: 'other' as const };
      if (failure.kind === 'unavailable') { setUnavailable(failure.text); return; }
      if (failure.kind === 'changed') reread();
      setRatifyNote(refusalText(err, LEDGER_REFUSAL_TEXT) ?? apiErrorText(err));
    });
  };
  const goals = goalsOf(held, read);
  if (goals === null) {
    return (
      <section className="pg-goals" aria-label="Goals">
        <h2 className="pg-goals-title">Goals</h2>
        {read === 'failed'
          ? <p className="pg-goals-none" role="alert">Goals could not be read.</p>
          : <p className="pg-goals-none">Reading Goals…</p>}
        {figures !== null && <Progress figures={figures} />}
      </section>
    );
  }
  const facts = [stateWord, homeProject, figures?.projects == null ? null : projectsWords(figures.projects)].filter((f): f is string => f !== null && f !== '');
  const strip = (
    <div className="pw-goals-strip">
      <SpecLink href={specHref(goals.specPath, homeProject)} programme={title} className="pw-goals-spec" />
      {facts.length > 0 && <p className="pw-goals-facts">{facts.map((f) => <span key={f} className="pw-goals-fact">{f}</span>)}</p>}
    </div>
  );
  return (
    <>
      <GoalsPanel goals={goals} homeProject={homeProject} itemHref={itemHref} onRatify={unavailable === null ? ratify : undefined}
        strip={strip} progress={figures === null ? undefined : <Progress figures={figures} />}
        planList={doneWhenSource === 'drawn'}
        storedNote={doneWhenSource === 'reading' || doneWhenSource === 'failed' ? STORED_DONE_WHEN_NOTE[doneWhenSource] : null} />
      {unavailable !== null && <p className="pg-goals-none">{unavailable}</p>}
      {ratifyNote !== null && <p className="pg-goals-none" role="alert">{ratifyNote}</p>}
    </>
  );
}
