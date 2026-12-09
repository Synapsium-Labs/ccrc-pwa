// The overview card's Overview section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 1): the
// session's acts as rows, read off the one reader of their gates (`sessionMenu`, through the header's view), each running
// its command (`commandDoor`), which the session screen's `SessionFlows` answers. Terminal stays in the header. L4: it takes
// the view the screen already built and decides nothing; the words and the order are `overviewWords.ts`' and
// `browserMcpWords.ts`'.
//
// Wave H (spec §2.7): the doors are rows, one per line in a vertical list, each an icon (`OVERVIEW_DOOR_ICONS`) and its
// label, the height of a list row, with the card's rounded highlight under the pointer and on keyboard focus. The section
// has no fold and no count.
//
// Desktop polish wave 232 (spec §2.8, the operator's approval of 2026-12-03):
//   - BROWSER TOOLS IS A SWITCH, not a door ("Browser tools is just a switch, doesn't need a popup"): one row, its icon, its
//     name (a `<label>`, so a tap on the name reaches the switch) and the switch at the row's end, a real switch
//     (`role="switch"`, `aria-checked`; the account card's `LaneSwitch`), with its state's word beside it for the eye. A tap
//     runs `session-browser`, which writes the other word (`SessionFlows`). Under it, small, the line only when it says
//     something (`browserSwitchNote`), which describes the switch. The box default comes off the shell's one updates poll.
//   - THE DOCS ROW IS A LINK, as the menu's Docs item was (`DocsRow`): with the menu gone it is the session's one Docs door
//     outside the palette, so the browser's own new tab, copy link and context menu stay on it.
//   - THE ⋯ MENU'S LAST ACTS ARE THE SECTION'S CLOSING ROWS (`overviewActs`): Move to another account, Renew now (a
//     coordinator's) and Archive or Restore, each with the gate, the refusal words (`title`) and the confirmation the menu
//     had (the swap and archive sheets; Renew and Restore asked none). Archive is drawn in the danger tone.
//
// Overlord wave 355 (the operator's request): THE SESSION'S GENERATION, after Renew now's label in the switch's muted state-word
// style, or, where no Renew now row is drawn, a read-only line in its place (never a button). The words and the place are
// `generationWords.ts`', carried on the header's view (`view.generation`); nothing is drawn when the row has no generation.
import { Fragment, useId } from 'react';
import type { ReactNode } from 'react';
import { Icon, cn } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import { LaneSwitch } from '../fleet/AccountKnob';
import { useChromeUpdatesIfMounted } from '../fleet/FleetChrome';
import { isPlainClick } from '../lib/plainClick';
import { useTabLink } from '../lib/useTabLink';
import {
  BROWSER_SWITCH_TEXT, browserBoxOf, browserHeldView, browserMcpView, browserSwitchNote, browserSwitchOn,
} from '../fleet/browserMcpWords';
import { useSessionFlowsIfMounted } from '../session/SessionFlows';
import { generationPlaceOf, type GenerationLine } from '../session/generationWords';
import type { SessionMenuEntry } from '../session/sessionMenu';
import type { SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection } from './InspectorSection';
import {
  OVERVIEW_DOOR_ICONS, OVERVIEW_SWITCH_ID, overviewActs, overviewDoors,
} from './overviewWords';

/** The Docs row (wave 232: what the ⋯ menu's Docs item was, docs design 4.8): a link, not a button, at the session's Docs
 *  address, with an in-app link's props (`useTabLink`), so the browser's middle click, copy link and context menu work on it.
 *  A plain click runs its command, `session-docs`, as the other rows do (the palette runs the same one), and `useFollowLink`
 *  opens the session's Docs drawer there; a modified or middle click is the browser's. */
function DocsRow({ entry, docs }: { entry: SessionMenuEntry; docs: NonNullable<SessionMenuEntry['docs']> }): ReactNode {
  const props = useTabLink()(docs.href);
  const door = commandDoor(entry.id);
  return (
    <li>
      <a
        href={props.href}
        className="insp-link"
        title={entry.title}
        data-command={door['data-command']}
        onClick={(e) => {
          if (!isPlainClick(e)) return;
          e.preventDefault();
          door.onClick();
        }}
      >
        <Icon name={OVERVIEW_DOOR_ICONS['session-docs']} />
        <span className="insp-row-label">{entry.label}</span>
      </a>
    </li>
  );
}

/** The generation's muted words (wave 355), in the Browser tools switch's state-word style, with their title. Hidden from a
 *  screen reader, which hears `GenerationSpoken` instead, so Renew now's accessible name stays "Renew now". */
function GenerationWord({ line }: { line: GenerationLine }): ReactNode {
  return <span className="insp-switch-word" data-generation="" aria-hidden="true" title={line.title ?? undefined}>{line.text}</span>;
}

/** The generation's words and the title's reason for a screen reader, visually hidden: the row's description. `id` only where
 *  a button points at it (the read-only line's words are read in place, so they carry none: wave 357, F4). */
function GenerationSpoken({ id, line }: { id?: string; line: GenerationLine }): ReactNode {
  return <span id={id} className="sr-only" data-generation-spoken="">{line.spoken}</span>;
}

/** One row that runs its act's command: a door (History, and Docs) or a closing act (Move, Renew, Archive, Restore). Renew now
 *  carries the session's generation after its label (`word`, wave 355), and describes the button with it. A description by id
 *  hides the button's title from a screen reader, so a row that has both says its title as a second description (wave 357,
 *  F3: a disabled Renew now's reason). */
function ActRow({ entry, word = null }: { entry: SessionMenuEntry; word?: GenerationLine | null }): ReactNode {
  const spokenId = useId();
  const titleId = useId();
  if (entry.docs !== undefined) return <DocsRow entry={entry} docs={entry.docs} />;
  const titled = word !== null && entry.title !== undefined;
  return (
    <li>
      <button
        type="button"
        className={cn('insp-link', entry.danger === true && 'insp-link--danger')}
        disabled={!entry.enabled}
        title={entry.title}
        aria-describedby={word === null ? undefined : titled ? `${spokenId} ${titleId}` : spokenId}
        {...commandDoor(entry.id)}
      >
        <Icon name={OVERVIEW_DOOR_ICONS[entry.id as keyof typeof OVERVIEW_DOOR_ICONS]} />
        <span className="insp-row-label">{entry.label}</span>
        {word !== null && <GenerationWord line={word} />}
      </button>
      {word !== null && <GenerationSpoken id={spokenId} line={word} />}
      {titled && <span id={titleId} className="sr-only" data-act-title="">{entry.title}</span>}
    </li>
  );
}

/** The generation where no Renew now row is drawn (wave 355): a read-only line in the row's place, never a button. */
function GenerationRow({ line }: { line: GenerationLine }): ReactNode {
  return (
    <li className="insp-switch-row">
      <span className="insp-switch-line">
        <Icon name={OVERVIEW_DOOR_ICONS['session-renew']} />
        <GenerationWord line={line} />
        <GenerationSpoken line={line} />
      </span>
    </li>
  );
}

/** The Browser tools row: its name, the switch and its state's word, and the note under them when it says something. */
function BrowserSwitchRow({ entry, view }: { entry: SessionMenuEntry; view: SessionHeaderView }): ReactNode {
  const switchId = useId();
  const noteId = useId();
  const flows = useSessionFlowsIfMounted();
  const updates = useChromeUpdatesIfMounted();
  const boxDefault = updates?.view == null ? null : browserBoxOf(updates.view.nodes).default;
  // A landed write's word while the record does not show it yet (review 5188 B3): the switch, its note and the queued mark
  // all read the one held view, else the record.
  const read = view.browserRow === null ? null : browserHeldView(browserMcpView(view.browserRow, boxDefault), flows?.browser.hold ?? null);
  const saving = flows?.browser.saving ?? null;
  const on = read !== null && browserSwitchOn(read);
  const note = browserSwitchNote(read, flows?.browser.unsupported ?? false);
  const word = on ? 'on' : 'off';
  return (
    <li className="insp-switch-row" data-browser-queued={read?.queued === true ? 'yes' : 'no'}>
      <span className="insp-switch-line">
        <Icon name={OVERVIEW_DOOR_ICONS[OVERVIEW_SWITCH_ID]} />
        <label className="insp-row-label" htmlFor={switchId}>{BROWSER_SWITCH_TEXT.title}</label>
        <span className="insp-switch-word" aria-hidden="true">{BROWSER_SWITCH_TEXT.label[word]}</span>
        <LaneSwitch
          id={switchId}
          on={on}
          name={BROWSER_SWITCH_TEXT.title}
          title={`${BROWSER_SWITCH_TEXT.sublabel[word]} ${BROWSER_SWITCH_TEXT.foot}`}
          busy={saving !== null}
          describedBy={note === null ? undefined : noteId}
          disabled={!entry.enabled || saving !== null}
          {...commandDoor(OVERVIEW_SWITCH_ID)}
        />
      </span>
      {note !== null && <span className="insp-switch-note" id={noteId}>{note}</span>}
    </li>
  );
}

export function OverviewDoorsSection({ view }: { view: SessionHeaderView }): ReactNode {
  const doors = overviewDoors(view.menu);
  const browser = view.menu.find((e) => e.id === OVERVIEW_SWITCH_ID);
  const acts = overviewActs(view.menu);
  if (doors.length === 0 && browser === undefined && acts.length === 0) return null;
  // Wave 355: the generation rides the Renew now row, else a read-only line where that row would be (after Move).
  const generation = view.generation;
  const place = generation === null ? null : generationPlaceOf(acts);
  return (
    <InspectorSection id="overview" title="Overview">
      <ul className="insp-doors">
        {doors.map((d) => <ActRow key={d.id} entry={d} />)}
        {browser !== undefined && <BrowserSwitchRow entry={browser} view={view} />}
        {acts.map((a) => (
          <Fragment key={a.id}>
            <ActRow entry={a} word={place === 'renew-row' && a.id === 'session-renew' ? generation : null} />
            {place === 'line' && generation !== null && a.id === 'session-swap' && <GenerationRow line={generation} />}
          </Fragment>
        ))}
      </ul>
    </InspectorSection>
  );
}
