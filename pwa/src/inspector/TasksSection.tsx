// The inspector's Tasks (W2 Task S8, D-5474): the session's plan, EVERY task, always expanded. The strip above the
// composer folds the plan to one line because it spends chat height; the inspector is a column of its own, so the plan
// is open there: each task's glyph, subject and description, in the terminal's order (`orderTasks`, the strip's own).
//
// At >=1600 the rail REPLACES the strip, so it carries what the strip carries (the header-superset rule): the running
// task's activeForm as the plan's head and, when nothing has written the list for longer than TASKS_STALE_MS
// (`staleFor`, the one reader of the threshold), D-5372's plan left open — "Plan · untouched 7h", its in_progress rows
// "open", no running mark, no activeForm.
//
// A session with no plan renders nothing: an empty heading over "No plan" tells the operator nothing the missing
// section does not (desktop polish T3d, D-6334).
//
// The overview card draws the same section with `fold` (session overview card, plan wave A, task A1; wave H): a pill
// beside the heading, which folds the section, and a window of the list, then "See all". TASKS FOLLOW THE WORK (wave 231,
// spec §2.8): the list in its number order, and folded to its window (`taskWindow`, overviewWords.ts) the three tasks
// before the running one, the running one and the two after it, with a "…" row where tasks are left out, read with how
// many; with none running the first unfinished one stands in, with all done the last six. The pill reads the running
// task's place over the total ("25 / 50"), or the done count over the total. Each row is one line (wave H, the
// coordinator's ruling on wave 221): the subject cut with an ellipsis, the description visually hidden but read, and both
// in the row's `title`. The suites' section passes nothing and stays open, every row in full, in the strip's order.
import { useId, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { elapsedShort, orderTasks, useNow } from '@ccrc/ui';
import type { TaskItem } from '../../../shared/api';
import { staleFor } from '../session/taskStaleness';
import type { SessionStore } from '../stores/session';
import { InspectorSection, ShowMore } from './InspectorSection';
import { taskGapWords, taskWindow, tasksByNumber } from './overviewWords';
import { useInspectorSession } from './useInspectorSession';

const GLYPH: Record<TaskItem['status'], string> = { in_progress: '■', pending: '☐', completed: '✓' };
const WORD: Record<TaskItem['status'], string> = { in_progress: 'running', pending: 'left', completed: 'done' };

function TasksBody({ store, fold }: { store: SessionStore; fold: boolean }): ReactNode {
  // Through the store's own subscribe (D-5560's pattern): the reducer replaces the array on every tasks frame.
  const tasks = useSyncExternalStore(store.subscribe, () => store.getState().tasks);
  const touchedAt = useSyncExternalStore(store.subscribe, () => store.getState().tasksTouchedAt);
  const now = useNow(30_000, touchedAt !== undefined);
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const untouchedFor = staleFor(touchedAt, now);
  const stale = untouchedFor !== undefined;
  if (tasks.length === 0) return null;
  // The card's list is in its number order (wave 231): its window reads the tasks before and after the work. The suites'
  // section keeps the strip's status order.
  const ordered = fold ? tasksByNumber(tasks) : orderTasks(tasks);
  const running = stale ? null : ordered.find((t) => t.status === 'in_progress') ?? null;
  const head = stale
    ? `Plan · untouched ${elapsedShort(untouchedFor) ?? ''}`
    : running === null ? null : running.activeForm || running.subject;
  // The overview card's window (wave 231, `taskWindow`): the work and the tasks around it, then "See all". Without `fold`,
  // every task.
  const win = fold ? taskWindow(ordered.map((t) => t.status), expanded, !stale) : null;
  const drawn: readonly (TaskItem | { readonly gap: number })[] = win === null
    ? ordered
    : win.rows.map((r) => (r.kind === 'gap' ? { gap: r.count } : ordered[r.at]!));
  return (
    <InspectorSection id="tasks" title="Tasks" count={win?.pill} fold={fold ? 'tasks' : undefined}>
      {head !== null && <p className="insp-tasks-head">{head}</p>}
      <ol className="insp-tasks" id={fold ? listId : undefined} data-stale={stale ? 'true' : undefined}>
        {drawn.map((t, i) => {
          if ('gap' in t) {
            const words = taskGapWords(t.gap);
            return (
              <li key={`gap-${i}`} className="insp-task insp-task-gap" title={words}>
                <span className="insp-task-glyph" aria-hidden="true">…</span>
                <span className="sr-only">{words}</span>
              </li>
            );
          }
          const detail = t.description.trim();
          return (
            <li
              key={t.id}
              className="insp-task"
              data-status={t.status}
              title={fold ? (detail === '' ? t.subject : `${t.subject} · ${detail}`) : undefined}
            >
              <span className="insp-task-glyph" aria-hidden="true">{GLYPH[t.status]}</span>
              <span className="insp-task-text">
                <span className="insp-task-subject">{t.subject}</span>
                <span className="sr-only">{` (${stale && t.status === 'in_progress' ? 'open' : WORD[t.status]})`}</span>
                {detail !== '' && (
                  <span className={fold ? 'insp-task-detail sr-only' : 'insp-task-detail'}>{t.description}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {win !== null && (
        <ShowMore more={win.more} expanded={expanded} onToggle={() => setExpanded((v) => !v)} controls={listId} />
      )}
    </InspectorSection>
  );
}

/** `fold`: the overview card's section, with its count and its fold (A1); absent, the rail's, every task open. */
export function TasksSection({ fold = false }: { fold?: boolean } = {}): ReactNode {
  const session = useInspectorSession();
  return session === null ? null : <TasksBody store={session.store} fold={fold} />;
}
