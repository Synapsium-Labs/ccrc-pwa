// Composer — the prompt line. Auto-growing textarea (1→6 lines, ≥16px so iOS
// never zoom-jumps), image attach lane, phosphor send button. Under a fine
// pointer a bare Enter sends and Enter with any modifier held is a newline;
// under a coarse pointer Enter is a newline and Cmd/Ctrl+Enter sends (`onKeyDown`;
// desktop polish wave 210, review 4419 A7). When a send bounces off a
// half-typed server-side draft (409 draft-present), a small sheet shows that
// draft and offers: Append anyway (draft precedes your text — both send
// together), Replace draft (replaceDraft: true), or Cancel (the failed bubble
// keeps its Retry/Discard). A long text paste enters the draft as a chip (desktop-polish wave 169): its label wrapped in
// two invisible markers, so the field's value itself says which chips it holds. The decisions are pasteChips.ts (L1),
// the row that acts on chips is PasteChipBar, every edit the composer makes is the browser's own (`execCommand`), and a
// send expands every chip to its full text before today's send rules run, unchanged. Since desktop-polish wave 194 a
// send with chips first saves each pasted text as a file in the session's folder (`usePasteSave`), then sends the
// draft with a pointer line naming that file in each chip's place (`pasteSend.ts`); Send is held while it saves, and a
// failed save sends nothing until the operator taps Retry or "Send as typed text" (today's send). A shell line's chips
// go as typed text.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent, ReactNode } from 'react';
import { AttachButton, AttachTray, Button, Icon, Sheet, Well } from '@overlord/ui';
import type { PendingAttachment, PendingSend } from '../stores/session';
import { ATTACH_ACCEPT, clipboardFiles, isAttachable, useStagedImages } from './useAttachImage';
import { api, sendErrorText } from '../lib/api';
import { useMediaQuery } from '../lib/useMediaQuery';
import { usePublishComposerKeys } from './composerKeys';
import type { SlashCommand } from '../../../shared/api';
import { slashQuery, filterCommands } from './slashComplete';
import {
  BROKEN_NOTICE, coverChips, dismissPlan, emptyChips, expandChip, expandValue, hasMarker, inertMarkers, liveChips,
  normalizePaste, planEdit, planPaste, removeChip, selectionText, snapSelection, type PasteChips, type Plan,
} from './pasteChips';
import { PasteChipBar } from './PasteChipBar';
import { pointerSend, sendsAsShellLine } from './pasteSend';
import { usePasteSave } from './usePasteSave';
import { pasteUnpointableText } from './longPasteWords';
import './chat.css';

export interface ComposerProps {
  /** Today's send: the composer hands the text over and clears at once; the store's `PendingSend` holds it after. Unused
   *  when `onRecord` is given. */
  onSend?: (
    text: string,
    opts?: { replaceDraft?: boolean; attachments?: PendingAttachment[] },
  ) => void;
  pending: PendingSend[];
  /** Session id — enables the image-attach lane; without it the lane hides. */
  id?: string;
  /** Dead session: input and send are disabled (read-only chat). */
  disabled?: boolean;
  placeholder?: string;
  /** Store resolve — re-sends a draft-conflicted pending in place, same
   *  record, so its attachments and preview URLs survive. */
  onResolve?: (key: string, text: string, opts: { replaceDraft: boolean }) => void;
  /** The LIVE status is `busy` (W2 Task S7b, D-5471): the send slot carries Stop. */
  busy?: boolean;
  /** Stop in the send slot. It reports `keycap`, the word the server already records for the on-screen control:
   *  W2 changes no wire (D-5471), so the type admits no new source. */
  onInterrupt?: (source: 'keycap') => void;
  /** D-6326: an inline ask card is mounted, so Send is deferred LOCALLY for as long as it is: the button is DISABLED
   *  before any click, the `dialog-open` sentence shows ABOVE the field (R93) the whole time (with a draft or without one), and
   *  the text stays in the field. `send()`'s own guard is defence behind that, because Enter in the field calls it
   *  directly: it makes no request either. This is the client's own rule, not the server's predicate: the server refuses
   *  with `dialog-open` only while the pane has a menu, so an approval with no pane menu (fixture 7) would not be refused
   *  there, yet the card still holds the send while it is mounted. It also holds through the reconnect gap, while
   *  `DialogSheet`'s held, read-only card is up (`askInline` stays true then), so Send is held and Escape does not
   *  interrupt until the new connection decides. Stop is unaffected: it stays enabled beside a disabled Send. */
  askUp?: boolean;
  /** Opt-in (Overlord W1 chat, question 5): the send is a record, so the text stays in the box until the answer and is
   *  cleared only when the answer says `clear` (`chatWords.ts#draftAfterSend`, asked by the caller). Send is held while
   *  one answer is on its way, a throw keeps the text, and a draft edited meanwhile is never cleared by that answer.
   *  Absent: today's behaviour, unchanged. */
  onRecord?: (text: string) => Promise<'clear' | 'keep'>;
  /** Opt-in: a node drawn in the input bar before the send control (the chat's off-the-record toggle). */
  leading?: ReactNode;
  /** With `onRecord`: told when a record's answer really cleared the box (a `clear` answer with the draft unedited), never on
   *  `keep`, a throw or an edited draft, so a caller's state tied to the sent draft (the chat's toggle) follows the box. */
  onRecordCleared?: () => void;
  /** The page binds the Escape interrupt (`useEscapeInterrupt`, the session screen's), so the spoken sentence names Escape
   *  and the shortcut sheet lists Stop the turn (`composerKeys.ts`). Absent where no interrupt is bound (the Overlord chat):
   *  the sentence then says nothing of Escape, and the sheet lists Send and New line only. A page passes it only where it
   *  calls the hook itself (`refined-session.test.tsx` holds the two together). */
  escapeInterrupt?: boolean;
}

/** After a send empties the draft during a busy turn, the danger Stop takes Send's spot at once; it ignores taps for
 *  this long so an impatient double-tap on Send never stops the turn it just added to (W2 Task S7b, D-5471). */
export const STOP_SETTLE_MS = 600;

interface DraftConflict {
  key: string;
  text: string;
  draft: string;
}

/** The way out of the hold from the draft-conflict sheet, whose modal keeps the chip row's undo and dismiss out of reach. */
const BROKEN_SHEET_WAY = 'Cancel, then undo the last edit or dismiss the markers.';

/** The composer's keys in words, for a screen reader. Esc is the session screen's interrupt (`useEscapeInterrupt`), which
 *  stands down inside a text field, so the sentence says it acts outside the message box, and names it only where the
 *  page binds it (`escapeInterrupt`); ⌘K or Ctrl+K is the command palette's (`useShortcuts` takes either, desktop polish
 *  wave 210, review 4385 F6). The visible strip of the same keys went in desktop polish wave 205 (the operator: wasted
 *  space); this sentence takes none, so it stays. */
const keysSpokenSentence = (escapeInterrupt: boolean): string =>
  `Keys: Enter sends, Shift Enter adds a newline, ${escapeInterrupt ? 'Escape outside the message box stops the turn, ' : ''}`
  + 'Command K or Control K opens commands.';

/** The range a word delete from a collapsed caret would remove, as the browser itself measures a word: its selection is
 *  extended by one word and read back, then put back as it was. A textarea's `beforeinput` exposes no target range
 *  (`getTargetRanges()` is empty in Chrome), so this asks the browser rather than splitting words here. Null where the
 *  browser cannot say (no `Selection.modify`, as in jsdom): a word delete beside a chip then takes the chip. */
const wordRange = (el: HTMLTextAreaElement, backward: boolean): { start: number; end: number } | null => {
  const sel = document.getSelection();
  if (sel === null || typeof sel.modify !== 'function') return null;
  const [s0, s1, dir] = [el.selectionStart, el.selectionEnd, el.selectionDirection];
  try {
    sel.modify('extend', backward ? 'backward' : 'forward', 'word');
    return el.selectionStart === el.selectionEnd ? null : { start: el.selectionStart, end: el.selectionEnd };
  } catch {
    return null;
  } finally {
    el.setSelectionRange(s0, s1, dir);
  }
};

export function Composer({
  onSend,
  pending,
  id,
  disabled = false,
  placeholder = 'Message this session',
  onResolve,
  busy = false,
  onInterrupt,
  askUp = false,
  onRecord,
  leading,
  onRecordCleared,
  escapeInterrupt = false,
}: ComposerProps): ReactNode {
  // Paste chips (wave 169). The field's value is the draft, chips included (pasteChips.ts header): the live chips are a
  // parse of it after every change, so nothing about them is tracked between changes. `valueNow` mirrors the state for
  // handlers that run inside one browser call (a paste's own `input` event reaches `onChange` before React re-renders).
  // The table of pasted texts lives beside the value, so it survives exactly where the draft does; `nextChip` is the
  // number the next chip takes, never reset, so no number names two pastes for the life of the composer. `composing`
  // keeps the caret snap still while an input method composes. `caretTo` places the caret after a change the browser
  // did not make itself. `focusWas`, `valueWas` and `pointing` are what the caret snap reads: the selection's focus and
  // the field's value at the last snap, and whether a pointer is making the selection.
  const [value, setValue] = useState('');
  const valueNow = useRef('');
  const chips = useRef<PasteChips>(emptyChips());
  const nextChip = useRef(1);
  const composing = useRef(false);
  const caretTo = useRef<number | null>(null);
  const focusWas = useRef(0);
  const valueWas = useRef('');
  const pointing = useRef(false);
  const [conflict, setConflict] = useState<DraftConflict | null>(null);
  const [recording, setRecording] = useState(false);
  const [commands, setCommands] = useState<SlashCommand[] | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Paste is the main way a screenshot gets here on desktop — ⌘⇧4 then ⌘V,
  // without a round trip through the filesystem and the file picker. Drop and
  // the file picker feed the same staged-images tray.
  const staged = useStagedImages(id ?? '');
  // The saves behind a send with chips (wave 194): Send is held while one runs, and the field, the paste, the drop and
  // the tray take nothing new and give nothing up. What goes out is one snapshot taken at the tap (the text, the chip
  // table, the attachments): the send decides on it and delivers exactly it, so nothing read after the tap changes it.
  const pasteSave = usePasteSave(id ?? '');
  const saving = pasteSave.saving;
  const [dropping, setDropping] = useState(false);

  const put = (next: string, caret: number | null = null): void => {
    valueNow.current = next;
    caretTo.current = caret;
    setValue(next);
  };

  /** Perform a plan as the browser's own edit (`execCommand`), so its undo history holds it, with focus and the caret
   *  where the browser leaves them. Where the browser cannot (no `execCommand`, as in jsdom), the same change goes
   *  through `change` with the caret placed by hand. */
  const perform = (plan: Plan): void => {
    const el = box.current;
    if (!el) return;
    const before = el.value;
    el.focus();
    el.setSelectionRange(plan.start, plan.end);
    let done = false;
    try {
      done = typeof document.execCommand === 'function'
        && document.execCommand(plan.text === '' ? 'delete' : 'insertText', false, plan.text)
        && el.value !== before;
    } catch {
      done = false;
    }
    if (done) return;
    const caret = plan.start + plan.text.length;
    change(before.slice(0, plan.start) + plan.text + before.slice(plan.end));
    caretTo.current = caret;
  };

  /** Every change to the field goes through here, an undo or redo included: the value is the draft, and the composer
   *  writes nothing back in answer to an edit it did not plan (review 3589). A marker such an edit left outside a chip
   *  is inert, and the break shows until it is undone or dismissed (`broken`, below). */
  const change = (next: string): void => put(next);
  const endComposition = (): void => {
    composing.current = false;
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>): void => {
    if (disabled) return;
    if (saving) {
      e.preventDefault();
      return;
    }
    const files = id === undefined ? [] : clipboardFiles(e.clipboardData);
    if (files.length > 0) {
      e.preventDefault();
      staged.add(files);
      return;
    }
    const el = e.currentTarget;
    const text = normalizePaste(e.clipboardData?.getData('text/plain') ?? '');
    // A short paste that touches no chip, or one with no text, has no plan: the browser's own, as it always was.
    const p = planPaste(valueNow.current, chips.current, el.selectionStart, el.selectionEnd, text, nextChip.current);
    chips.current = p.chips;
    if (p.added) nextChip.current += 1;
    if (p.plan === null) return;
    e.preventDefault();
    perform(p.plan);
  };

  /** Copy and cut give the clipboard a chip's full text, never its label (pasteChips.ts `selectionText`). */
  const onCopy = (e: ClipboardEvent<HTMLTextAreaElement>, cut: boolean): void => {
    const el = e.currentTarget;
    const s0 = el.selectionStart;
    const s1 = el.selectionEnd;
    const text = selectionText(valueNow.current, chips.current, s0, s1);
    if (text === null) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', text);
    if (cut) perform({ ...coverChips(valueNow.current, chips.current, s0, s1), text: '' });
  };

  // `beforeinput`, natively: React's synthetic one carries no `inputType`. Only what a chip needs is planned
  // (pasteChips.ts `planEdit`): an edit over a selection touching part of a chip applies to the whole chip, Backspace or
  // Delete beside a chip (and a word delete reaching into one) takes the whole chip, and typed text loses any marker.
  // An undo or redo, and an input method's composition, which cannot be cancelled, land as the browser makes them, and
  // their value is parsed. The listener reads the latest render's closure through a ref.
  const beforeInput = useRef<(e: InputEvent) => void>(() => undefined);
  beforeInput.current = (e: InputEvent): void => {
    const el = box.current;
    if (!el || e.isComposing || !e.cancelable) return;
    if (!hasMarker(valueNow.current) && !hasMarker(e.data ?? '')) return;
    const s0 = el.selectionStart;
    const s1 = el.selectionEnd;
    const backward = e.inputType === 'deleteWordBackward';
    const word = s0 === s1 && (backward || e.inputType === 'deleteWordForward') ? wordRange(el, backward) : null;
    const plan = planEdit(valueNow.current, chips.current, s0, s1, e.inputType, e.data, word);
    if (plan === null) return;
    e.preventDefault();
    perform(plan);
  };
  // A caret never rests inside a chip, and a selection covers a chip whole (pasteChips.ts `snapSelection`): a key that
  // moves into one carries on to its far side, a pointer takes the nearer side.
  const snap = useRef<() => void>(() => undefined);
  snap.current = (): void => {
    const el = box.current;
    if (!el || document.activeElement !== el || composing.current) return;
    const back = el.selectionDirection === 'backward';
    const sel = { anchor: back ? el.selectionEnd : el.selectionStart, focus: back ? el.selectionStart : el.selectionEnd };
    const prev = { focus: focusWas.current, value: valueWas.current };
    const next = hasMarker(el.value) ? snapSelection(el.value, chips.current, sel, prev, pointing.current) : sel;
    focusWas.current = next.focus;
    valueWas.current = el.value;
    if (next.anchor === sel.anchor && next.focus === sel.focus) return;
    el.setSelectionRange(Math.min(next.anchor, next.focus), Math.max(next.anchor, next.focus),
      next.focus < next.anchor ? 'backward' : 'forward');
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const listen = (e: Event): void => beforeInput.current(e as InputEvent);
    const onSelect = (): void => snap.current();
    const up = (): void => { pointing.current = false; };
    const down = (): void => { pointing.current = true; };
    el.addEventListener('beforeinput', listen);
    el.addEventListener('pointerdown', down);
    document.addEventListener('selectionchange', onSelect);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('beforeinput', listen);
      el.removeEventListener('pointerdown', down);
      document.removeEventListener('selectionchange', onSelect);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
    };
  }, []);

  const expandPaste = (at: number): void => {
    const plan = expandChip(valueNow.current, at, chips.current);
    if (plan !== null) perform(plan);
  };
  const removePaste = (at: number): void => {
    const plan = removeChip(valueNow.current, at, chips.current);
    if (plan !== null) perform(plan);
  };
  /** The break notice's Undo: one step of the browser's own undo, from the field. */
  const undoBreak = (): void => {
    const el = box.current;
    if (!el) return;
    el.focus();
    try {
      if (typeof document.execCommand === 'function') document.execCommand('undo');
    } catch {
      // nothing to undo: the notice stays, and Dismiss is still there
    }
  };
  /** The break notice's Dismiss: the inert markers go, as one ordinary edit the user asked for; every other character
   *  stays. */
  const dismissBreak = (): void => {
    const plan = dismissPlan(valueNow.current, chips.current);
    if (plan !== null) perform(plan);
  };

  // Lazily fetch the session's slash commands (built-ins + skills) the first
  // time the user starts a `/` command; cache for the rest of the session. A
  // failed read is not cached (an empty list would hide every command for the
  // composer's life, review 1464 F6): it stays unknown and is asked once more
  // when the next `/` command starts. What does the work is the dependency on
  // `slashOpen`, not on the query: the effect runs once as a `/` command opens,
  // so neither a pending read nor a failed one is asked again while it is
  // typed, and a failure costs at most one request per `/`, never a loop
  // (review 1473 F5).
  const query = slashQuery(value);
  const slashOpen = query !== null;
  useEffect(() => {
    if (!slashOpen || commands !== null || id === undefined) return;
    let live = true;
    void api
      .commands(id)
      .then((r) => { if (live) setCommands([...r.builtins, ...r.skills]); })
      .catch(() => {}); // stays unknown: asked again when the next `/` opens
    return () => { live = false; };
  }, [slashOpen, commands, id]);

  const matches = query !== null && commands ? filterCommands(commands, query) : [];

  const pickCommand = (name: string): void => {
    // A value the composer writes itself replaces the draft, so the table starts again with it (its numbers go on).
    put(`/${name} `);
    chips.current = emptyChips();
    box.current?.focus();
  };
  // Draft conflicts already surfaced (or cancelled) — don't reopen the sheet
  // for the same failure; a retry (state flips to 'sending') re-arms it.
  const handled = useRef(new Set<string>());

  useEffect(() => {
    for (const p of pending) {
      if (p.state === 'sending') handled.current.delete(p.key);
    }
    const c = pending.find(
      (p) => p.state === 'failed' && p.error === 'draft-present' && !handled.current.has(p.key),
    );
    if (c) {
      handled.current.add(c.key);
      setConflict({ key: c.key, text: c.text, draft: c.draft ?? '' });
    }
  }, [pending]);

  // Auto-grow: measure content, let the CSS max-height cap it at 6 lines.
  const grow = (): void => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useEffect(grow, [value]);
  // The caret after a change the composer made itself where the browser could not (no `execCommand`), once React has
  // written the value; the browser would otherwise leave it at the end.
  useLayoutEffect(() => {
    const at = caretTo.current;
    caretTo.current = null;
    if (at !== null && box.current && document.activeElement === box.current) box.current.setSelectionRange(at, at);
  }, [value]);

  // Carries previewUrl, not just the path: the optimistic bubble renders the
  // same thumbnails the chips did, so chip -> pending -> confirmed never
  // flickers empty. Ownership of those URLs passes to the store on send.
  const attachments = staged.images
    .filter((i) => i.state === 'staged')
    .map((i) => ({ path: i.path!, previewUrl: i.previewUrl }));
  // The draft as it will be sent: every chip replaced by its full text, byte for byte, and no marker. Every send rule
  // below reads this, never the labels.
  const expanded = expandValue(value, chips.current);
  const pasted = liveChips(value, chips.current);
  // A marker outside every chip (an edit the composer did not plan broke a block, markers came with no chip, or an undo
  // brought back an old label). Sending holds until none is left, so a broken label never goes out in place of its text.
  const broken = inertMarkers(value, chips.current).length > 0;
  const canSend = !disabled && !staged.hasFailed && !staged.uploading && !broken && !saving && !recording
    && (expanded.trim() !== '' || attachments.length > 0);

  // Stop in the send slot (W2 Task S7b; D-5471, inside D-5099's "Later"). While a turn runs and nothing is drafted,
  // the slot IS Stop. Anything drafted (a word or a staged image) returns the slot to Send, since sending during a
  // turn is unchanged, and keeps a quieter Stop beside it, so Stop is never more than one tap away. Both skins render
  // this composer, so both get it; the Escape key's interrupt stays `useEscapeInterrupt`'s.
  const stopping = busy && onInterrupt !== undefined;
  const drafted = expanded.trim() !== '' || staged.images.length > 0;
  const sentAt = useRef(-Infinity);
  const stop = (): void => {
    if (Date.now() - sentAt.current < STOP_SETTLE_MS) return;
    onInterrupt?.('keycap');
  };

  /** Hand `text` and `files`, both taken at the tap, to the session and start a new draft. It runs from the latest
   *  render, because a save may have run between the tap and here: a session that went away or a card that came up
   *  meanwhile keeps the draft (and its saved files, which a later Send reuses). It reads nothing else of that render. */
  const deliver = useRef<(text: string, files: PendingAttachment[]) => void>(() => undefined);
  deliver.current = (text: string, files: PendingAttachment[]): void => {
    if (disabled || askUp) return;
    // An explicit `undefined` second argument still counts as a 2-arg call to
    // a caller matching on arity — only pass opts when there is one.
    if (files.length > 0) onSend?.(text, { attachments: files });
    else onSend?.(text);
    sentAt.current = Date.now();
    put('');
    chips.current = emptyChips(); // a new draft's table; its numbers go on from the last one
    staged.release();
    pasteSave.reset();
  };

  /** Held while a send saves (wave 194): a disabled fieldset disables every control inside it, the tray's remove and
   *  retry and a caller's leading control, as assistive tech reads it, with no change to the control itself, and
   *  `display: contents` keeps its layout. Only in a composer with a session id, the only one that can save: a group is
   *  not nothing (a role in the accessibility tree, a box in the layout), so with no session id the node is drawn bare,
   *  as `main` and #3488 draw it. */
  const held = (node: ReactNode): ReactNode => (id === undefined ? node
    : <fieldset className="attach-tray-hold" disabled={saving}>{node}</fieldset>);

  const send = (): void => {
    if (!canSend) return;
    // A local deferral while the inline card is mounted, whatever the server would say about the pane: no request is made
    // and the text stays in the field. The Send button is disabled for the same reason (R77 F1), so this guard is the
    // defence for Enter, which calls `send()` directly. The sentence above the field (R93) is the surface's own and shows
    // while the card is up, not after a try.
    if (askUp) return;
    if (onRecord !== undefined) {
      // The record's send (#3488), first: nothing is cleared until the answer, and an answer clears only the draft it was
      // asked for. It sends the expanded text and reads no attachments, so it takes no part in the paste save below.
      const text = expanded.trim();
      const sent = valueNow.current;
      setRecording(true);
      void onRecord(text).then((d) => d, () => 'keep' as const).then((d) => {
        setRecording(false);
        if (d !== 'clear' || valueNow.current !== sent) return;
        put('');
        chips.current = emptyChips();
        onRecordCleared?.();
      });
      return;
    }
    // The snapshot (wave 194): the text, the chip table and the attachments as the tap saw them.
    const v = valueNow.current;
    const table = chips.current;
    const files = attachments;
    // A long paste goes as a saved file with a pointer line in its place (wave 194): every chip is saved first, and
    // nothing is sent unless every one was. A shell line's chips go as typed text, as today (`sendsAsShellLine`).
    if (id !== undefined && pasted.length > 0 && !sendsAsShellLine(v, table, files.length)) {
      const sid = id;
      void pasteSave.save(v, table).then((saved) => {
        if (saved === null || valueNow.current !== v) return;
        const plan = pointerSend(v, table, saved, sid);
        if (plan.kind === 'ready') deliver.current(plan.text, files);
        else if (plan.kind === 'unpointable') pasteSave.fail(new Map(plan.numbers.map((n) => [n, pasteUnpointableText(n)])));
      });
      return;
    }
    deliver.current(expanded.trim(), files);
  };
  /** "Send as typed text", on a chip whose save failed: today's send, every chip its full text, by the tap only. */
  const sendTyped = (): void => {
    if (!canSend || askUp) return;
    deliver.current(expanded.trim(), attachments);
  };

  // A physical keyboard exists → Enter is the send key, as in every desktop
  // chat. On glass it stays a newline: phone keyboards carry no Alt or Cmd, so
  // a blanket flip would leave no way to type one on the device this app is
  // built for. Shift+Enter is a newline in BOTH modes — near-universal, present
  // on on-screen keyboards, and free to honour where Enter already means newline.
  const finePointer = useMediaQuery('(pointer: fine)');
  // W2 Task S7c (D-5471; spec §6) drew one quiet line of keys under the composer here; desktop polish wave 205 took the
  // line away and kept its spoken sentence. Since desktop polish wave 210 (review 4385 A1) the sentence is spoken where
  // the shortcut sheet lists the same keys, under a fine pointer at any width: that is where Enter sends and the Escape
  // interrupt is bound, and a sentence that takes no room needs no width (the sentence below reads `finePointer`).
  // The shortcut sheet learns this composer's keys from the composer itself (`composerKeys.ts`, desktop polish wave 210):
  // Send and New line wherever one is mounted, Stop the turn only where its page binds the Escape interrupt.
  usePublishComposerKeys(escapeInterrupt);

  // Opening a session should put the cursor here, not leave the user to
  // click again — the exact friction reported: tapping a fleet row (or
  // picking one in the desktop sidebar) left focus on the row itself. Keyed
  // on `id` so switching sessions in the sidebar re-fires this even without
  // a remount; SessionScreen also happens to remount Composer per session
  // (`key={sessionId}`), which would fire it anyway, but the id dependency
  // is what actually earns that behaviour rather than borrowing it.
  // Fine-pointer only: a physical keyboard exists, so focusing costs nothing.
  // On glass, autofocusing a textarea pops the on-screen keyboard unprompted
  // and shoves the whole chat view up before the user has decided to type —
  // hostile on the phone-first case, so coarse pointers are left alone.
  useEffect(() => {
    if (!finePointer || disabled) return;
    // Deferred a tick: a Sheet already open the instant the screen appears
    // (a pending dialog waiting on arrival) mounts its own focus trap
    // through a portal whose effects settle asynchronously — whether ours
    // or its runs first within the same commit isn't guaranteed, so we wait
    // for that to resolve before looking at the DOM to decide.
    const timer = setTimeout(() => {
      const el = box.current;
      if (!el) return;
      // Don't fight the user. A Sheet already open over the chat (this
      // one's own draft-conflict sheet, or one of SessionScreen's) traps its
      // own focus and must keep it; a field the user is already mid-type in
      // elsewhere keeps it too. A stray button — the fleet row just
      // tapped/clicked to get here — isn't "in use" in that sense: taking
      // focus from it is the whole point of this fix.
      const active = document.activeElement;
      const editingElsewhere = active !== null && active !== el && (
        active.tagName === 'INPUT' || active.tagName === 'TEXTAREA'
        || (active as HTMLElement).isContentEditable
      );
      // Any dialog but a CLOSING one (D-5457): the ⌘K palette that just ran
      // "Open session…" is still mounted while it animates out, at
      // `data-state="closed"`, and must not cost the arrival its focus. A
      // dialog with no state at all (the login cover) still holds it.
      if (editingElsewhere || document.querySelector('[role="dialog"]:not([data-state="closed"])') !== null) return;
      el.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-fire only on a session switch, per spec
  }, [id]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key !== 'Enter') return;
    // An Enter that confirms an input method's composition is the input method's, never a send (review 3480 F6): the
    // composed text is not in the value yet. 229 is the key code a browser reports for a key the input method took.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (finePointer) {
      // Enter sends. Any held modifier reverts to a newline — the same
      // Shift+Enter convention touch already relies on, extended to the
      // modifiers that used to mean "send" so Enter's new job doesn't
      // strand a way to type a literal newline.
      if (!e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault();
        send();
      }
      return;
    }
    // Touch: Enter is newline (phone keyboards carry no Alt/Cmd);
    // Cmd/Ctrl+Enter still sends, as it always has.
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      send();
    }
  };

  const closeConflict = (): void => setConflict(null);
  const resolveConflict = (text: string): void => {
    // D-6326 (R89): both resolving buttons are sends, held while the inline ask card is mounted. The buttons are disabled
    // for the same fact; this is the defence behind them. The conflict is NOT cleared when held, so the sheet stays open
    // with its draft and text, and nothing is queued to go when the card leaves.
    if (!conflict || askUp) return;
    onResolve?.(conflict.key, text, { replaceDraft: true });
    setConflict(null);
  };

  return (
    <div
      className="composer"
      data-disabled={disabled || undefined}
      data-drop={dropping || undefined}
      onDragOver={(e) => {
        if (id !== undefined && !disabled) {
          e.preventDefault();
          if (!saving) setDropping(true);
        }
      }}
      onDragLeave={(e) => {
        // dragleave bubbles from every child the pointer crosses on its way
        // out — only clear the overlay once it has actually left .composer,
        // not when it lands on a child (the textarea, the attach button…).
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDropping(false);
      }}
      onDrop={(e) => {
        // A drop always ends the drag, no matter what it carried or which
        // gate below bails out — a real `drop` is never preceded by a
        // `dragleave` on the same target (the spec fires `drop` instead), so
        // any return path that skipped this would stick the dashed overlay
        // on until an unrelated later drag happened to leave .composer
        // cleanly. Unconditional (ahead of the id/disabled check too): those
        // props are read fresh on every render, so a re-render mid-drag
        // (e.g. the session dying) could otherwise leave `dropping` armed
        // from an earlier dragover with no drop handler branch left to clear it.
        setDropping(false);
        if (id === undefined || disabled) return;
        if (e.dataTransfer.files.length === 0) return; // a text/URL drop — leave it to the browser
        e.preventDefault();
        // While a send saves, a file dropped here is cancelled and taken nowhere: the drag-over above accepted it, so
        // returning before the cancel would leave the browser to open the file in place of the page and its draft.
        if (saving) return;
        // `isAttachable`, not a bare `image/` type test: a dragged .md reports
        // text/markdown on one OS and nothing at all on another, and the old
        // type test dropped it SILENTLY — the file vanished with no chip, no
        // toast and nothing in the box to say why.
        staged.add(Array.from(e.dataTransfer.files).filter(isAttachable));
      }}
    >
      {matches.length > 0 && (
        <ul className="slash-menu" role="listbox" aria-label="Slash commands">
          {matches.map((c) => (
            <li key={`${c.kind}:${c.name}`}>
              <button type="button" className="slash-item" onClick={() => pickCommand(c.name)}>
                <span className="slash-name">
                  /{c.name}
                  {c.kind === 'skill' && <span className="slash-badge">skill</span>}
                </span>
                <span className="slash-desc">{c.desc}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {held(<AttachTray images={staged.images} onRemove={staged.remove} onRetry={staged.retry} />)}
      <PasteChipBar chips={pasted} onExpand={expandPaste} onRemove={removePaste} disabled={disabled || saving}
        broken={broken} onUndo={undoBreak} onDismiss={dismissBreak}
        saving={saving} failures={pasteSave.failures} onRetry={send} onSendTyped={sendTyped} />
      {/* ABOVE the field (R93): the composer is at the foot of the pane, so a line here grows it upward and the field,
          Send and Stop stay where they were; below the field the same line pushed them up by its own height. */}
      {askUp && (
        <p className="composer-refusal" role="status">{sendErrorText('dialog-open')}</p>
      )}
      <div className="inputbar">
        <span className="prompt-glyph" aria-hidden="true">
          ❯
        </span>
        {/* `data-page-keys`: while empty, `[`, `]` and `?` reach the
            command layer (useShortcuts.ts, D-5457). */}
        <textarea
          ref={box}
          data-page-keys=""
          className="composer-input"
          aria-label="Message"
          rows={1}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={saving}
          onChange={(e) => change(e.target.value)}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={endComposition}
          onCopy={(e) => onCopy(e, false)}
          onDragStart={(e) => {
            // A selection holding any part of a chip is not dragged: a move would leave the chip's text at the source
            // and drop it again at the target. Copy and cut carry it instead.
            const el = e.currentTarget;
            if (selectionText(valueNow.current, chips.current, el.selectionStart, el.selectionEnd) !== null) e.preventDefault();
          }}
          onCut={(e) => onCopy(e, true)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        {id !== undefined && (
          <AttachButton accept={ATTACH_ACCEPT} disabled={disabled || saving} onPick={(files) => staged.add(files)} />
        )}
        {/* A caller's control (#3488's off-the-record toggle) is held as the tray is. */}
        {leading === undefined ? null : held(leading)}
        {stopping && !drafted ? (
          <Button variant="danger" size="fit" className="stop-slot flex-none gap-2 rounded-full" onClick={stop}>
            <Icon name="square" />
            Stop
          </Button>
        ) : (
          <>
            {stopping && (
              <Button variant="danger-ghost" size="fit" className="stop-slot flex-none min-w-tap rounded-full"
                aria-label="Stop" onClick={stop}>
                <Icon name="square" />
              </Button>
            )}
            <button
              type="button"
              className="send-btn"
              aria-label="Send"
              disabled={!canSend || askUp}
              aria-busy={saving || undefined}
              title={broken ? BROKEN_NOTICE : undefined}
              onClick={send}
            >
              <span aria-hidden="true">↑</span>
            </button>
          </>
        )}
      </div>

      {finePointer && <p className="sr-only">{keysSpokenSentence(escapeInterrupt)}</p>}

      <Sheet
        open={conflict !== null}
        onClose={closeConflict}
        title="There's already a draft in this session"
      >
        {conflict && (() => {
          // Every row the server said it is holding — Task 405 made the 409's
          // `draft` the WHOLE box rather than `draftOf`'s single marker row.
          // The count is not decoration: BOTH buttons act on all of them, and
          // the sheet used to show one row while "Append anyway" C-u'd the box
          // and retyped that row plus the new text, destroying rows 2..N under
          // a label that says it is keeping them.
          //
          // Zero rows is a real state, not a hypothetical: `failureOf` coerces
          // a 409 that carried no `draft` to `''` (an older server, or one that
          // refused without saying what it read). A count is then the one thing
          // this copy must not print — "0 lines of unsent text" contradicts the
          // refusal that opened the sheet — so it says it does not know.
          const rows = conflict.draft === '' ? [] : conflict.draft.split('\n');
          return (
            <>
              <p className="draft-copy">
                {rows.length === 0
                  ? "The session's input box already holds unsent text, and the server didn’t say"
                    + ' what. Send yours after it, or replace it.'
                  : `Someone left ${rows.length} ${rows.length === 1 ? 'line' : 'lines'} of unsent`
                    + " text in the session's input box. Send both together, or replace it with"
                    + ' your message.'}
              </p>
              <Well className="draft-well" data-testid="draft-well">{conflict.draft}</Well>
              {broken && <p className="composer-refusal" role="status">{`${BROKEN_NOTICE} ${BROKEN_SHEET_WAY}`}</p>}
              <div className="draft-actions">
                <Button
                  variant="primary"
                  disabled={askUp || broken}
                  onClick={() => resolveConflict(conflict.text)}
                >
                  Replace draft
                </Button>
                {/* Byte-identical to what it always was, and correct ONLY
                    because `conflict.draft` is now the whole box. */}
                <Button
                  variant="ghost"
                  disabled={askUp || broken}
                  onClick={() => resolveConflict(`${conflict.draft}\n${conflict.text}`)}
                >
                  Append anyway
                </Button>
                <button type="button" className="draft-cancel" onClick={closeConflict}>
                  Cancel
                </button>
              </div>
            </>
          );
        })()}
      </Sheet>
    </div>
  );
}
