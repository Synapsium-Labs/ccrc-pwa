// Message bubble — terminal semantics, modern clothes. User turns are input:
// right-aligned raised bubbles with a mono receipt. Assistant turns are
// output: full-width flush prose with rendered markdown (code blocks in dark
// wells that scroll inside the bubble). System events are centered dividers.
import { memo, useContext, useState, type ReactNode } from 'react';
import { Prose } from '@overlord/ui';
import type { ChatEvent } from '../../../shared/api';
import { isImageClip } from '../../../shared/api';
import { clipUrl } from '../lib/api';
import { resetClock } from '../lib/clock';
import { timeOf } from '../lib/format';
import { markRuns } from '../lib/chatMarks';
import { refHref, type ChatRefContext } from '../lib/chatRefs';
import { messageRepos, type MessageRepos } from '../lib/chatRepoEvidence';
import { ChatLink, ChatMarkdown, openExternal } from '../lib/markdown';
import { sameOriginDocsHref } from '../lib/sameOriginDocs';
import { ChatRefsContext } from './chatRefsContext';
import { partsText, userTurnView } from './pastedTurn';
import { TurnParts } from './PastedTextChip';
import './chat.css';

export type MessageEvent = Extract<ChatEvent, { kind: 'user' | 'assistant' | 'system' }>;

const URL_SPLIT = /(https?:\/\/[^\s]+)/g;
const isUrl = (s: string): boolean => /^https?:\/\//.test(s);

/** Make bare URLs in plain user text tappable (they open externally, except an absolute link to this origin's Docs page, which
 *  moves in the app by its root-relative address with the URL as its text; drawer wave 3, Task 3.1). With a context (chat
 *  reading Task L, D-8062; spec R9), the text between them is read by `markRuns`, and each name `refHref` resolves, with
 *  what the whole `text` says about repositories (Task C21), becomes a link through `ChatLink`; every other run, a status
 *  word included, stays text, because user text carries no labels. Without a context, today's output. `turn` is the
 *  evidence of the whole turn `text` is a part of (desktop-polish wave 194: a turn with a pasted-text chip is linked part
 *  by part, each with the turn's
 *  evidence, so a repository named before a chip still qualifies a reference after it); without one, `text`'s own. */
export function linkify(text: string, ctx: ChatRefContext | null = null, turn?: MessageRepos): ReactNode[] {
  const said = ctx === null ? null : (turn ?? messageRepos(text));
  return text.split(URL_SPLIT).flatMap((part, i): ReactNode[] => {
    if (isUrl(part)) {
      const docs = sameOriginDocsHref(part, location.origin);
      const target = docs === null ? { href: part, external: true } : { href: docs, external: false };
      return [<ChatLink key={i} target={target}>{part}</ChatLink>];
    }
    if (ctx === null || said === null) return [part];
    return markRuns(part).map((run, j) => {
      if (run.kind !== 'mark') return run.text;
      const target = refHref(run.mark, ctx, said);
      return target === null ? run.mark.text : <ChatLink key={`${i}.${j}`} target={target}>{run.mark.text}</ChatLink>;
    });
  });
}

// A /compact turn injects a long "This session is being continued …/Summary:"
// block that's noise to a reader driving the session. Collapse it to a quiet
// card (like a tool call) — expandable when you actually want the recap.

/** Whether this row renders as a `FoldedCard` — one collapsed row, whatever its
 *  text — rather than as its text: a /compact recap (user- or assistant-kind),
 *  or a `system` row carrying a BODY (more than one line) rather than a label.
 *  The harness's own system rows (`origin`) are pills and never fold.
 *
 *  THE RECAP IS THE SERVER'S FACT (D-7187, ARCH-64): `ChatEvent`'s `compaction`
 *  flag, set by `server/src/transcript/parse.ts` from Claude Code's
 *  `isCompactSummary` marker or the recap sentence (D-7186). The PWA reads the
 *  flag and matches no text; a row without it (a server older than C7h) folds
 *  nothing and renders as its text.
 *
 *  ONE DEFINITION for two readers: `MessageBubble` decides the fold by it, and
 *  the chat list prices the row by it (`ChatList.tsx`'s `shapeOf`) — a recap
 *  priced by its text was thousands of px for a 47px row. */
export function foldsAway(event: MessageEvent): boolean {
  if (event.kind === 'system') return event.origin === undefined && event.text.includes('\n');
  return event.compaction === true;
}

/** The fold, now used by TWO callers: the /compact recap above, and a `system`
 *  row that carries a BODY rather than a label (see the system branch below).
 *  Both are noise to a reader driving the session and neither may be thrown
 *  away, which is the same card rather than a second one.
 *
 *  EVERY DEFAULT IS THE COMPACTION CARD'S OWN, so that call site passes nothing
 *  and its DOM — classes, glyph, label, hint, and the class ORDER in
 *  `compaction compaction--open` — is what it was.
 *
 *  `raw` renders the body as text rather than Markdown. The parser hands a
 *  `system` row a `text: string` and declares no format for it, so reading it
 *  as Markdown is the delivery layer inventing one: a literal `*` becomes
 *  emphasis and disappears, a `|` row becomes a table, and the newlines this
 *  card exists to keep collapse under Markdown's own `white-space: normal`. */
function FoldedCard({
  text,
  label = 'Context compacted',
  glyph = '⤺',
  hint = 'show summary',
  variant = '',
  raw = false,
}: {
  text: string;
  label?: string;
  glyph?: string;
  hint?: string;
  /** Extra class on the card, for a rule one caller needs and the other must
   *  not get (`.compaction--sys` clamps a label that can be any length). */
  variant?: string;
  raw?: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const cls = ['compaction', variant, open ? 'compaction--open' : ''].filter((c) => c !== '').join(' ');
  return (
    <div className={cls}>
      <button
        type="button"
        className="compaction-head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="compaction-glyph" aria-hidden="true">{glyph}</span>
        <span className="compaction-label">{label}</span>
        <span className="compaction-hint">{open ? 'hide' : hint}</span>
      </button>
      {open && (raw
        ? <pre className="compaction-body compaction-raw">{text}</pre>
        : (
          <Prose className="compaction-body">
            <ChatMarkdown text={text} />
          </Prose>
        ))}
    </div>
  );
}

/** Sent attachments. A clip deleted off disk must degrade to its name, never
 *  to a broken-image box — and a DOCUMENT must never be asked to be an image in
 *  the first place. `<img src="…/clip-x.md">` reaches the same `msg-attach-gone`
 *  fallback, but only by failing to decode a file that is perfectly fine, so a
 *  clip present on disk would render as "deleted". The extension decides, before
 *  any request goes out. */
function ClipThumbs({ id, paths }: { id: string; paths: string[] }): ReactNode {
  const [broken, setBroken] = useState<Set<string>>(new Set());
  return (
    <div className="msg-attach" data-count={Math.min(paths.length, 2)}>
      {paths.map((p) => {
        const name = p.slice(p.lastIndexOf('/') + 1);
        if (broken.has(p)) return <span key={p} className="msg-attach-gone">{name}</span>;
        const href = clipUrl(id, name);
        if (!isImageClip(name)) {
          return (
            <a
              key={p}
              href={href}
              className="msg-attach-doc"
              onClick={(e) => openExternal(e, href)}
            >
              {name}
            </a>
          );
        }
        return (
          <a key={p} href={href} className="msg-img-link" onClick={(e) => openExternal(e, href)}>
            <img
              src={href}
              alt={name}
              loading="lazy"
              className="msg-attach-img"
              onError={() => setBroken((s) => new Set(s).add(p))}
            />
          </a>
        );
      })}
    </div>
  );
}

/** One transcript message. Memoised on its props, `event`, `id`, `streaming` and `day` (desktop polish Task C7): the
 *  store keeps an event's identity across frames, so a bubble whose event, session, caret and day are unchanged renders
 *  nothing again, its markdown and highlighting included. */
export const MessageBubble = memo(function MessageBubble({
  event,
  id,
  streaming = false,
}: {
  event: MessageEvent;
  /** Session id — clip thumbnails resolve against `clipUrl(id, name)`. */
  id: string;
  /** Last assistant turn while the session is busy — shows the block caret. */
  streaming?: boolean;
  /** The viewer's local day (`lib/clock.ts#dayKey`). No line here reads it: the usage-limit pill reads the clock when it
   *  draws (`resetClock`), and a new day is a new prop, so the memo lets the pill draw again at local midnight
   *  (review 1128). Every bubble gets it, but the row barrier compares it only for a row that reads the clock, so for
   *  any other bubble a new day lands only with another prop change, as one memo miss that `ChatMarkdown`'s memo
   *  absorbs. */
  day?: string;
}): ReactNode {
  // The session's name context (Task L): read here, above every branch, so the hook order never changes.
  const refs = useContext(ChatRefsContext);
  if (event.kind === 'system') {
    // D-2228: the harness's resume pair. The prompt line is neutral (whether it
    // was submitted is what the NEXT row says); the padding line IS the stall —
    // it exists only when Claude Code wrote the prompt and drove nothing.
    if (event.origin === 'resume-prompt') {
      return <p className="sys-divider sys-divider--restart">restart · resume prompt</p>;
    }
    if (event.origin === 'no-response') {
      return (
        <p className="sys-divider sys-divider--stalled">
          restart · interrupted turn not re-driven — send a message to resume
        </p>
      );
    }
    if (event.origin === 'limit') {
      // D-2366: the row Claude Code appends on a 429 is a harness event. The
      // viewer's clock, not the box's; Claude Code's own sentence ("… resets
      // Sep 15, 12am (UTC)") stays as the tooltip so nothing is lost.
      const when = event.resetsAt !== undefined ? resetClock(event.resetsAt) : null;
      return (
        <p className="sys-divider sys-divider--limit" title={event.text}>
          {when === null ? `usage limit · ${event.text}` : `usage limit · resets ${when}`}
        </p>
      );
    }
    if (event.origin === 'idle-compact') {
      // D-5371: Claude Code's idle compaction ran on a turn that had already
      // ended and started none. Without this pill the chat's last item is the
      // recap whose text says "continue where it left off", which read as a
      // stall. Claude Code's own sentence (and its off switch) is the tooltip.
      return (
        <p className="sys-divider sys-divider--idle" title={event.text}>
          compacted while idle · nothing was running — waiting for you
        </p>
      );
    }
    if (event.origin === 'idle-compact-nudge') {
      // D-5373: the server typed ONE "continue" prompt after an idle compaction
      // left a fresh open task list (operator ruling 2026-10-17). It is the
      // server's act, so it is a pill and never the operator's bubble; the
      // prompt it typed is the tooltip. The idle pill's resting ink: no alarm.
      return (
        <p className="sys-divider sys-divider--idle sys-divider--nudge" title={event.text}>
          nudged after idle compaction · ccrc typed “continue”
        </p>
      );
    }
    // A system row whose text runs to more than ONE LINE cannot be told by the
    // pill below, and the pill does not fail loudly — it lies quietly.
    // `.sys-divider` declares no `white-space`, so every newline COLLAPSES into
    // one run; it is 11px mono at `--tracking-caps`, the tracking meant for
    // uppercase eyebrows; it is centred; and `--r-full` clamps to a ~175px lens
    // once the box is tall, whose curved corners cut inside the line boxes. The
    // harness injects skill bodies of tens of KB and hundreds of lines into the
    // user channel, so a multi-line system row is now the ordinary case.
    //
    // THE PREDICATE IS THE NEWLINE, not a size: it is derived from what the pill
    // can actually render — one line — rather than tuned to a corpus. Nothing is
    // dropped. The first line becomes the label, which is the only part a pill
    // could ever have carried honestly, and the whole text is one tap away
    // VERBATIM, as text rather than Markdown.
    if (foldsAway(event)) {
      const first = event.text.slice(0, event.text.indexOf('\n')).trim();
      return (
        <FoldedCard
          text={event.text}
          label={first === '' ? 'system message' : first}
          glyph="≡"
          hint="show"
          variant="compaction--sys"
          raw
        />
      );
    }
    return <p className="sys-divider">{event.text}</p>;
  }

  // Compaction recap (user- or assistant-kind): fold it away by default.
  if (foldsAway(event)) {
    return <FoldedCard text={event.text} />;
  }

  if (event.kind === 'user') {
    // A pasted text the session received as a file (desktop-polish wave 194) is a chip in its place; the attachment
    // paths come out of the text parts only, as before (`pastedTurn.ts`).
    const { paths, parts } = userTurnView(event.text, id);
    // The turn's evidence, read once over all its text and given to every part (a turn with no pointer has one part,
    // the text linked as before).
    const said = refs === null ? undefined : messageRepos(partsText(parts));
    const time = timeOf(event.ts);
    return (
      <>
        {paths.length > 0 && <ClipThumbs id={id} paths={[...paths]} />}
        {parts.length > 0 && (
          <div className="msg-user"><TurnParts id={id} parts={parts} text={(t) => linkify(t, refs, said)} /></div>
        )}
        <p className="msg-receipt msg-receipt--ok">
          {time} <b aria-label="delivered">✓</b>
        </p>
      </>
    );
  }

  return (
    <Prose>
      <ChatMarkdown text={event.text} />
      {streaming && <span className="stream-caret" aria-hidden="true" />}
    </Prose>
  );
});
