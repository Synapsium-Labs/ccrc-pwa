// The class chooser (routing spec, slice 5, Task 6; one component since T2f, D-6371): the control that forecasts EVERY
// card's placement for one class at a time. It holds no value of its own and reads the fleet chrome's `projects` plane
// (`classFilter`, `chooseClass`), whose own readers are the two things the class changes: the project cards' placement
// forecast and Add workspace's route body (`useProjectRows.ts`). Two homes, never both at once at one width: the fleet
// screen's runs line on a phone, and the bucket counts' line at a desk (`BucketBar`'s `lead`: Refined's column, and
// Instrument's Project mode, where it has an effect; desktop polish wave 227). It takes one optional flag, `rowHeight`:
// Instrument's desk asks for it, so the trigger is `min-h-row`, as tall as the toggle's options (Instrument's `--row-h`,
// 32 under a fine pointer and 44 under a coarse one), not the tap floor's. The fleet screen's own line does not: there
// `--row-h` is a list row's 52 (tokens.css), so its trigger keeps the tap floor, as tall as the select it replaced.
//
// THE DESIGN SYSTEM'S OWN CONTROL, NOT THE BROWSER'S (desktop polish wave 227; spec 2026-12-01 §3.1, R2-A). It was a
// `Select`, which is the platform's `<select>` in the field's chrome: the one raw browser control left in the sidebar, drawn
// at the input's 16 px beside a column of 11 px words. It is now composed of three primitives the package already has, and
// adds none: `Popover` (one dismissable layer: Escape and an outside press close it, and focus goes back to the trigger), a
// quiet `Button` as its trigger, in the register of the column's other doors, and a `RadioFieldset` of the same six
// choices, in the same words, in the same order. The trigger is named "Class: <the choice>" (its visible word inside the
// name), and the set's legend is "Class", so a screen reader hears the group and the choice, as it heard the select. The
// keyboard is the select's: Enter or Space opens it with focus on the choice in force, an arrow moves the choice (each
// move is the command, `chooseClass`, as an arrow on a closed select was), and Escape closes it. A press on a choice also
// closes it, as a select closes on a pick. The panel is named "Class" too (the wave's fix round 1, the review's F4), and Tab
// leaves it as Tab left the select: Tab closes it and moves on to the control after the trigger, Shift+Tab closes it on the
// trigger.
import { useId, useRef, useState, type ReactNode } from 'react';
import {
  Button, Icon, Popover, PopoverContent, PopoverTrigger, RadioFieldset,
} from '@overlord/ui';
import { CLASSES, type ModelClass } from '../../../shared/models';
import { AUTOMATIC_CLASS } from './classWords';
import { useFleetChrome } from './FleetChrome';

type ClassChoice = '' | 'default' | ModelClass;

/** The six choices, in the select's order: "Automatic" (unset) is the class-blind fetch every build before slice 5 sent;
 *  "Default" asks explicitly for the record's own "no override" word, which the projects handler (`server.ts`) treats
 *  identically to the unset fetch, so choosing it changes nothing about what renders, only what the `+` posts. The four
 *  classes are `CLASSES` reversed, the same capability order `NewSessionSheet`'s own routing row uses, never a hand-typed
 *  list, so a class this build adds or drops shows up here for free. */
const CHOICES: readonly { readonly value: ClassChoice; readonly word: string; readonly title?: string }[] = [
  { value: '', word: AUTOMATIC_CLASS.word, title: AUTOMATIC_CLASS.title },
  { value: 'default', word: 'Default' },
  ...[...CLASSES].reverse().map((c) => ({ value: c, word: c.charAt(0).toUpperCase() + c.slice(1) })),
];

export function ClassChooser({ rowHeight = false }: { rowHeight?: boolean } = {}): ReactNode {
  const { projects } = useFleetChrome();
  const [open, setOpen] = useState(false);
  // The radios' group name: one per mounted chooser, so two never share a set.
  const name = useId();
  // A pointer press on a choice closes the panel, as a pick closes a select; an arrow key moves the choice and keeps it open.
  const pressed = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const word = CHOICES.find((c) => c.value === projects.classFilter)?.word ?? AUTOMATIC_CLASS.word;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {/* `flex-none max-w-full`: a control sized to its own word, not to the row it sits in. `min-h-row` replaces the
            button's `min-h-tap` (ui's `cn` declares `row` a spacing key). Two literal class strings, so the line-height
            scan (`button-line-height.test.ts`) reads every class this trigger can wear. */}
        <Button
          ref={trigger}
          variant="quiet"
          size="fit"
          className={rowHeight ? 'class-chooser flex-none max-w-full gap-1 min-h-row' : 'class-chooser flex-none max-w-full gap-1'}
          aria-label={`Class: ${word}`}
          title={projects.classFilter === '' ? AUTOMATIC_CLASS.title : undefined}
        >
          <span className="truncate">{word}</span>
          <Icon name="chevron-down" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="min-w-[10rem] px-3 py-2"
        aria-label="Class"
        // Focus the choice in force, as a select opens on its own value (Radix would take the first radio).
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
        }}
        onPointerDown={() => { pressed.current = true; }}
        onKeyDown={(e) => {
          pressed.current = false;
          if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
          if (e.shiftKey) {
            // Back to the trigger: Radix gives focus back to it when the panel closes.
            e.preventDefault();
            setOpen(false);
            return;
          }
          // On to what follows the trigger, as from the select: focus the trigger and let the browser's own Tab move on
          // from it. The panel is portalled to the end of the page, so a Tab from inside it would leave the column. Radix
          // keeps the panel open over a focus on its own trigger, and the Tab's move off it closes the panel there and
          // leaves focus where the Tab put it.
          trigger.current?.focus();
        }}
      >
        <RadioFieldset<ClassChoice>
          legend="Class"
          name={name}
          value={projects.classFilter}
          options={CHOICES.map((c) => ({
            value: c.value,
            label: c.title === undefined ? c.word : <span title={c.title}>{c.word}</span>,
          }))}
          onPick={(v) => {
            projects.chooseClass(v);
            if (pressed.current) setOpen(false);
            pressed.current = false;
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
