# Attach Any File

**Spec** · 2026-11-24 · Status: Approved (short design) · Related: [Desktop Polish Completion](../plans/2026-11-23-desktop-polish-completion.md)

## In short

The session composer accepts any type of file, not only images and the current list of text formats and PDF. A file is uploaded unchanged, up to the existing 12 MB limit, into the session's own folder on the fleet box, and its path is added to the message so the session opens it with whatever tool fits. Nothing is converted on the way. A file the console does not know how to show is offered back to the browser only as a download, never as a page.

## 1. What changes

Today one list of filename extensions decides what may be attached: four image types and ten document types. The upload gate, the stored-name rule, the path pattern that finds attachments in a sent message, the file picker's filter and the thumbnail-or-chip choice all derive from that list. This change replaces the list's role as a gate with a rule about the shape of an extension, and keeps the list only where it still means something: which files are drawn as pictures, and which are served back with a type a browser may display.

```mermaid
flowchart LR
  Pick[Pick, paste or drop a file] --> Name[Safe stored name, real extension]
  Name --> Size{At most 12 MB?}
  Size -- no --> Refuse[Refused, says why]
  Size -- yes --> Store[Stored unchanged in the session's folder]
  Store --> Prompt[Path added to the message]
  Prompt --> Session[Session opens it with its own tools]
  Store --> Back{Known display type?}
  Back -- yes --> Inline[Thumbnail or document chip]
  Back -- no --> Download[Chip; download only]
```
*Figure 1. One lane for every file; only the display step still depends on the type.*

| Concern | Decision |
|---|---|
| Which files | Any. The stored extension is the file's own, lower-cased, limited to letters and digits and a bounded length. A name with no usable extension is stored with a neutral one. |
| Size and count | Unchanged: 12 MB per file, four per message. Larger files need a streamed transfer and are out of scope. |
| Bytes | Uploaded and stored byte for byte. Only images in the four known picture types may still be downscaled, as today. |
| Opening | The session receives a path. Text, PDF and pictures open with its file reader as today. Archives, office documents and other binaries need tools on the fleet box; that is not guaranteed and is not converted server-side. |
| Serving back | The table of display types stays an allow-list with no script-capable type in it. Anything else is served as an opaque download with sniffing disabled. An uploaded page or vector image can never run as part of the console. |
| Execution | A stored file is never executable and nothing runs it because it was uploaded. |

## 2. Approaches

| Approach | Decision | Reason |
|---|---|---|
| Replace the extension gate with a shape rule; keep one lane | Chosen | Smallest change; reuses the store, the path convention and the chips; no new dependency. |
| Grow the list one format at a time | Rejected | Never reaches "any file", and each addition repeats five edits. |
| Convert office documents on the server | Rejected for now | A new fleet-box dependency and a new failure surface; the session can unpack a file itself. |
| Streamed uploads for large files | Later | A different transfer than the current in-memory one. |

## 3. Left to the builder

The exact extension shape and neutral extension; the wording of the size refusal; whether the picker needs a filter at all on phones (it must still offer the photo library). The builder states each choice in the task note.

## Where things stand

### Agreed

- Any file type may be attached, unchanged, with its path given to the session. (Operator, 2026-11-24.)
- 12 MB per file is enough. (Operator, 2026-11-24.)
- No server-side conversion in this change; unknown types are download-only when served back. (Coordinator's calls, stated to the operator before approval.)

### Waiting on you

- Nothing.

### Later

- Streamed uploads above 12 MB, and conversion of office documents, if the need shows up in use.
