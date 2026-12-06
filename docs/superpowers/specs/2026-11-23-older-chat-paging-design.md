# Older Chat Paging

**Spec** · 2026-11-23 · Status: Draft · Related: [Desktop Polish Completion](../plans/2026-11-23-desktop-polish-completion.md)

## In short

Scrolling up in an open session loads older retained turns without moving the turn the reader is looking at. The first implementation pages backward through the transcript the session already serves; it does not grant the chat access to a separate history store. The live stream keeps its own forward resume position. The UI distinguishes reaching the start of the available transcript from hitting a gap or an unavailable source. The depth of history in the session that motivated this work still needs to be measured; a synthetic fixture alone does not settle that outcome.

## 1. Source and scope

The current backlog presents the last 50 events from a bounded tail window. Older events can exist in that window and before it. The current byte-range reader in `server/src/backread.ts` can walk backward without loading the whole transcript. The separately retained history has different access, redaction, timing and event-shape rules; it is not a continuation of the live transcript.

| Approach | Decision | Reason |
|---|---|---|
| Bounded pages from the current transcript tier | Chosen | Reuses the session's source, byte reader and parser without widening access. |
| Use the separate retained-history store | Rejected | Would widen access and would not give a continuous boundary against the live transcript. |
| Increase or remove the initial backlog bound | Rejected | Makes every open more expensive and still has no reliable stop or prepend boundary. |

The first implementation serves older rows only from the current retained transcript. There is no promise of earlier epochs or of recovery beyond retention. If that source does not go materially farther back in the motivating session, the depth outcome stays open; do not mark it met by describing the limit.

## 2. Read contract

The read direction and the source identity are separate. A historical boundary describes where the oldest emitted record begins; a live tail offset describes where to read forward. A browser cannot select a path, file generation or arbitrary read range.

```mermaid
flowchart LR
  Open[Open session] --> Backlog[Bounded backlog]
  Backlog --> Tail[Live tail and forward resume]
  Backlog --> Cursor[Older-page cursor]
  Cursor --> Gate[Current session and transcript identity]
  Gate --> Scan[Bounded backward byte scan]
  Scan --> Page[Older rows or explicit end state]
  Page --> Anchor[Prepend and keep the visible turn]
  Page --> Cursor
```
*Figure 1. History pages and live append share a source, not a cursor.*

| Concern | Proposed contract |
|---|---|
| Backlog seam | Count bytes, not decoded characters. Do not split a multi-event JSONL record at the seam or treat an incomplete final line as a complete record. Characterize existing backlog and helpers behavior before changing it. |
| Cursor and authorization | Issue a continuation for the authorized session, transcript incarnation and older boundary. Keep it server-owned during a socket; across reconnects accept only an integrity-protected server-issued continuation, not an unsigned offset, even if the offset and anchor happen to match. Never accept a client path. Validate scope before I/O and check the stream generation again before publishing an asynchronous result. |
| Work and response bounds | Start with at most four range reads of 256 KiB each and one page in flight per session stream. Add separate record, event and serialized-response bounds; a byte limit on input alone does not bound parsed event count or output. Measure them with synthetic cases before enabling the request. |
| Whole records and gaps | Commit progress only at a proven boundary, or in an explicit bounded skip state for an overlong record. Never parse a suffix of a skipped record as a new record. Distinguish `more`, measured start, stale source, absent, unreadable and a skipped gap. An empty page alone is not exhaustion. |
| Lifecycle | Candidate witness: add optional identity metadata to bounded reads, measured on the same open file handle as the bytes. An old agent, missing identity or malformed measurement cannot enable paging. Check identity on each read plus a bounded boundary witness; file size, mtime and newline alone do not establish identity. Reject late replies after a generation change. A same-inode rewrite preserving the witness remains outside the measured append-only model. |
| Compatible wire | Add a capability only when paging can be safely offered. An older client never asks for pages, and a new client on an older server simply keeps the current view. No new credential or separate history authority. |

## 3. Reader experience

Keep old pages in chronological order with live appends continuing below. Load as the reader nears the start, with an accessible **Load older** action for keyboard access, retry and lists too short to scroll. Keep the visible turn and its screen position across a prepend; use rendered row identity rather than event count, because dividers and collapsed stretches can change at the join. Give reaching the oldest available turn, hitting an omitted record and losing access different messages. A history request must not activate a stale interaction or change which live control owns a pending decision.

Before choosing the deduplication key, test that two distinct blocks from one parsed record both survive, as do separate records with a shared source ID. The current UUID-only rule for some events does not prove this. The same event from the live tail and a history page should appear only once; two different events with equal text should both appear.

## 4. Sequence and proof

1. Prove bounded record framing using the existing byte reader and synthetic files. Keep this slice disjoint from the live socket, shared wire and chat UI. Pin exact byte boundaries, multibyte splits, byte and record caps, blank and incomplete lines, overlong skip across multiple requests, and distinct absent/unreadable results.
2. Clear ownership before editing the stream and wire. Prove file identity and stale response handling with local and remote fixture adapters; add compatibility coverage for old and new peers. Bound returned events and serialization separately and keep one request in flight. Do not ship or advertise paging until these protections hold.
3. Integrate client paging after resolving overlap with the tool-disclosure change. Test repeated prepends, interleaved live append, rotation, mixed-version behavior, keyboard use and measured visual anchoring in both skins. Verify a long synthetic case and measure whether the intended session has enough retained material through the supported product surface before claiming live acceptance.

## Where things stand

### Agreed

- The user wants farther backward scrolling in the same session while keeping prompts and replies easy to find. That is separate from collapsing tool stretches.
- The coordinator chose the existing transcript tier first. This is an implementation decision, not a change to the goal or a claim that its acceptance criteria already hold.

### Waiting on you

- Nothing to operate by hand for this draft. No source change is authorized by this document.

### Later

- Finalize the file-identity and reconnect proof before the wire slice, clear shared paths, and measure available depth and scroll anchoring before declaring success.
