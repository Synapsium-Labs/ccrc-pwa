# Older Chat Record Framing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove that older chat can walk complete transcript records backward in bounded pages without decoding partial text or silently losing the boundary.

**Architecture:** A transcript adapter uses the existing `walkBack` byte walker over the existing FleetIO range read. This first slice has no socket consumer, parser changes, wire, file-identity change or UI. The future stream owns authorization and file identity, not this adapter.

**Tech Stack:** TypeScript, FleetIO, `Uint8Array`, synthetic JSONL and focused Vitest fixtures.

**Spec:** [Older Chat Paging](../specs/2026-11-23-older-chat-paging-design.md), sections 2 and 4. The execution brief is the authority for exact path claims and act limits.

## Global Constraints

- Create only `server/src/transcript/olderRange.ts` and `server/test/transcript-older-range.test.ts`. No edits to the existing walker, adapters, parser, shared wire, socket or PWA. No live session, no rollout and no widening of read authority. Use synthetic fixtures and the supported test slice.
- Accept trusted internal arguments only. No browser request feeds this module. No new file path resolution, disk writer, parser, or allocation proportional to file length. Do not classify file identity from content or a newline.
- Four range requests maximum, at most 256 KiB each, 1 MiB total scanned and 50 records returned. The reader must not ask for bytes at or beyond the current exclusive cursor. A more restrictive fixed budget may be injected for a fixture, never raised above the production caps.
- Preserve `absent`, `unreadable`, invalid/short boundary and proved crawl to offset zero as separate outcomes. On a failed read discard all tentative records and progress. A successful raw-page result alone does not prove a stable file incarnation.

## Review Focus

- A valid-looking JSON suffix of an oversized record is never emitted as a record after a skip.
- A newline that lands exactly on a chunk edge does not skip a neighboring record.
- Blank record bytes and UTF-8 across a chunk edge do not shift any reported offset.
- A partial page or short read does not masquerade as the start of the transcript.
- Repeated pages progress under the read and record caps without overlaps or gaps other than an explicit skipped record.

## Task 1: Bounded complete records

**Files:** Create `server/src/transcript/olderRange.ts` and `server/test/transcript-older-range.test.ts`.

**Consumes:** `FleetIO` from `server/src/io.ts` and `walkBack` from `server/src/backread.ts`. Derive offsets from the walker's byte segments and delimiters; do not use decoded lengths or infer a contiguous record from a list that omits empty lines.

**Produces:** `readOlderRange(io: FleetIO, file: string, cursor: OlderRangeCursor, limits?: OlderRangeLimits): Promise<OlderRangeRead>`. `OlderRangeCursor` is `{kind:'line-start'|'skip-record', before:number}`. `OlderRangeLimits` is `{chunkBytes:number, chunks:number, records:number}` with the production hard caps above. On success return `{ok:true, records:OlderRecord[], continuation: {kind:'start'} | {kind:'more'|'gap', cursor:OlderRangeCursor}}`. `OlderRecord` is `{start:number, end:number, bytes:Uint8Array}` with `end` exclusive and including its terminating newline, `bytes` excluding it. Return records oldest-first, including blank lines as empty byte payloads. On failure return `{ok:false, reason:'absent'|'unreadable'|'invalid-boundary'}`; short range reads that no longer reach the requested end are `invalid-boundary`. Only exact complete records from a caller-supplied line start count; bounds or an invalid cursor are not a measured start.

- [ ] **Write and run red-first fixtures.** Assert exact byte spans and bodies for a multilingual line split across chunks, CRLF bytes, blank rows, a delimiter on a chunk edge, and exact consecutive pages across a record cap. Assert no slice reads forward from the cursor or exceeds the byte/read/record caps. Assert a first chunk that does not end with a newline in `line-start` mode refuses, a short range refuses, and a later absence or unreadable result discards earlier tentative data. Capture a targeted red before writing the adapter.
- [ ] **Add explicit bounded skip cases.** Use an oversized record with a valid-looking JSON suffix between two valid records; page repeatedly with tiny fixture limits and assert precisely one gap marker for that record, no suffix emitted as a record and both adjacent records returned once. Test a skip reaching offset zero with no older record, and a delimiter immediately before the skip offset. Return `gap` only when entering a skip because a complete record cannot be framed within the scan window. Carry a `skip-record` cursor while no enclosing delimiter has been found; once found discard only the partial record and resume with preceding whole records. A skip may finish with `start` only after the scan actually reaches zero. Keep the scan cursor decreasing even on pages containing no records.
- [ ] **Implement only the byte adapter.** Validate exclusive cursors/limits and the observed line boundary inside the same bounded scan; offset zero in line-start mode requires no range read. Reading backward from a valid line start excludes the record starting at that boundary. Use the existing walker's carry, preserving a skipped fragment as non-decodable data. Expose no reader surface over the network. Keep file measurement and event interpretation out of this slice.
- [ ] **Run focused fixtures and deletion checks.** Prove that allowing a partial fragment through, forgetting the guard on the read limits, or collapsing a failed short read into exhaustion turns at least one focused check red, then restore and rerun. Report coverage, exact measured outputs and unmeasured cases. Do not count this as shipped paging.
- [ ] **Handoff for review before integration.** Report the local path inventory, test/fixture evidence and open issues. The next slice must still clear the shared paths and prove read identity, stale asynchronous response handling, reconnect, serialized events, and compatible peers.
