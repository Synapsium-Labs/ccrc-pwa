// The class strings the session page's quoted-text sections share (the timers section and the work-state section,
// collaboration section 3, Task 10). L1: constants only. A note a session wrote is a muted quoted block under a small
// caps label, beside a line of the server's own facts; both sections draw it the same way, so it is spelled once here.

/** A small caps label above a quoted block. */
export const QUOTE_LABEL = 'm-0 text-2xs uppercase tracking-caps text-ink-tertiary';
/** A quoted block of text a session wrote: muted, wrapped, rendered as text. */
export const QUOTE = 'm-0 whitespace-pre-wrap border-l-2 border-edge-subtle pl-3 text-meta text-ink-secondary [overflow-wrap:anywhere]';
/** A line of the server's own facts beside a quoted block. */
export const QUOTE_FACTS = 'm-0 min-w-0 text-meta text-ink-primary';
