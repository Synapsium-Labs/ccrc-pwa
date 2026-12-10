# Older Chat Byte-Read Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a bounded transcript byte reader distinguish bytes with a measured file identity from bytes whose identity is unknown, without changing the existing EOF reply.

**Architecture:** The existing bounded read returns an optional server-internal token derived from the same open regular file as the bytes. Local and remote adapters preserve the existing byte and failure contract; this slice does not consume identity, serve pages or establish that a token alone proves incarnation.

**Tech Stack:** TypeScript, Node file handles and bigint stat, FleetIO, synthetic local and in-process agent fixtures.

**Spec:** [Older Chat Paging](../specs/2026-11-23-older-chat-paging-design.md), sections 2 and 4. The worker brief names the approved base and exact shared-file packet.

## Global Constraints

- No new agent operation, request key, protocol version, permission, path resolution, socket, parser or browser change. Existing reported byte length remains exactly `min(maxBytes, size - offset)` on success. Return no token on zero-byte replies. Preserve unbounded replies and keep the local stat-only EOF path.
- Use synthetic fixtures only, with the supported test runner. No live transcript access. Stop on a mismatch in the approved base, current claim or exact shared hunk, or on a permission refusal.
- Keep the framing files unchanged. This slice does not authorize a commit or publication; report the local inventory and evidence first.

## Review Focus

- Replacing a path after open does not pair one file's identity with another file's bytes.
- No trustworthy birth time, old peer, or invalid token leaves valid bytes usable, without claiming identity.
- An empty successful reply still represents EOF, even if a peer attaches a well-formed token.
- An open handle that is not a regular file never produces bytes on the local identity-bearing path. The stat-only EOF response does not open it.
- A failed handle stat, short read, or shrink to the cursor must not look like measured EOF.

## Task 1: Add optional identity to successful bounded byte reads

**Files:** `agent/src/fileops.ts`, `agent/src/server.ts` (approved two-line `readFromPayload` hunk only), `server/src/io.ts`, `server/src/remote/io.ts`; fixtures in `agent/test/fileops.test.ts`, `server/test/io.test.ts` and `server/test/remote-io.test.ts` only.

**Consumes:** The existing bounded `readFrom` operation and `FleetIO.readFileFromBytesMeasured` port.

**Produces:** Optional `ident?: string` on a successful nonempty measured byte result. The token is 64 lowercase hex digits from one shared derivation in `agent/src/fileops.ts` and is only for equality within one adapter. A regular file, nonzero inode, and `0 < birthtimeNs < ctimeNs` are required. Missing identity is not a failed byte read on its own. No metadata from a path stat may identify bytes from a handle.

- [ ] **Pin red-first fixtures.** Use controlled handle stat values for the reliable-token and no-token cases, including equal birth and change times; do not rely on a file creation/write finishing within a clock tick. In the same-handle test, replace the path between open and read using a scoped test spy, verify old bytes and old token in the first answer, then new bytes and a different token. Cover local reads and the remote adapter with its in-process agent.
- [ ] **Pin compatibility.** Check exact EOF and unbounded shapes; old peers and malformed tokens; a well-formed token attached to an empty success; absent vs unreadable; EOF without an open; local non-regular handle and failed handle stat; agent identity-stat failure with valid bytes; and short read or shrink. Restore spies on every exit. Keep existing exact payload expectations separate from the optional field.
- [ ] **Implement and remeasure.** Verify the approved hunk byte-for-byte, and touch no other part of the held file. Read local size and bytes from one regular handle when bytes are owed. Drop remote identity on empty success. Run focused cases and demonstrate deletion-sensitive failures for the identity eligibility, same-handle/type and remote empty-reply guards. Run source and test-project types via the supported runner; if dependencies or a case are unavailable, record the exact limit rather than calling it green.
- [ ] **Report for independent review.** Record the exact changed-file inventory, base/owner checks, scoped hunk fingerprint, unchanged framing hashes, red/green and mutation results, skips and limits. Coverage of this primitive is not proof that the live backlog anchor or a page's continuation can safely use it.
