# A programme's key documents on its card: the hand-over (wave 101)

For whoever builds the programme card's documents section. You need nothing else from the native Docs reader
programme: this note is the whole interface, and the card is yours. The design behind it is
[the programme documents design](../../specs/2026-12-03-docs-programme-documents-design.md), section 7, if you want it.

What the card shows: a programme's key documents (its specs and plans that matter most), and a See all link that opens
the programme's full list of documents in the Docs reader.

## 1. The call

The card asks the Docs reader's programme read, through the reader's own client in
[`pwa/src/lib/api.ts`](../../../../pwa/src/lib/api.ts):

```ts
import { api } from '../lib/api';
const answer = await api.docs.programme(project, slug, null);
```

- `slug` is the programme's slug.
- `project` is the programme's home project when the card knows it, else the session's own project.
- The last argument is the view: always `null`, the default branch. The card never asks under a branch.
- The answer is the reader's usual answer (`DocsProgrammeAnswer`, in
  [`pwa/src/docs/failures.ts`](../../../../pwa/src/docs/failures.ts)): `{ s: 'ok', value }` with the route's answer, or
  `{ s: 'failed', body }` with a failure word, or one of the client's own cases (`auth`, `unreachable`, `no-docs-route`,
  `unexpected-response`). It never throws for a failure.
- **Ask again once, and only once, on `programme-elsewhere`.** That word means the programme lives in another project, and
  the failure names it: `answer.s === 'failed' && answer.body.failure === 'programme-elsewhere'`, with the project in
  `answer.body.project` (a string). Ask the same read with that project. If the second answer is not ok, show it; never
  ask a third time.

## 2. The helper

[`shared/docs.ts`](../../../../shared/docs.ts) exports one pure helper for the card. It reads nothing and decides nothing
the read already decided; it only shapes the answer for a card.

```ts
import { programmeKeyDocs, type ProgrammeKeyDocs } from '../../../shared/docs';

const view: ProgrammeKeyDocs | null =
  answer.s === 'ok' ? programmeKeyDocs(answer.value)
  : answer.s === 'failed' ? programmeKeyDocs(answer.body)
  : null; // a client case: see "Failed" below
```

Signature: `programmeKeyDocs(answer: DocsProgrammeResponse | DocsFailureBody): ProgrammeKeyDocs`, where

```ts
type ProgrammeKeyDocs =
  | { ok: true; keys: readonly ProgrammeKeyDoc[]; count: number; keyFrom: DocsProgrammeKeyFrom; seeAll: string }
  | { ok: false; failure: DocsFailureBody };
```

**The ok arm**, field by field:
- `keys`: every key document, most important first, and all of them: the helper never cuts the list.
- `count`: how many documents the programme's full list has. When the read stopped at its cap it is "at least" this many;
  the full list says so.
- `keyFrom`: where the key documents came from. `heading`: the programme's ledger names them under a "Key documents"
  heading. `fallback`: the programme's pinned spec and newest plan. `none`: nothing marks any document as key.
  `unmeasured`: the key documents could not be read just now (the coordination store could not be read); a later read may
  find them. With `none` and `unmeasured`, `keys` is empty, and the word tells the two apart.
- `seeAll`: the address of the programme's full list in the Docs reader, at the default branch:
  `/docs/<project>/programs/<slug>/`, encoded. Link to it as it is.

**Each key document** (`ProgrammeKeyDoc`):
- `group`: the kind of document, in the list's own words: Specs, Plans, Design, Conventions, Vision or Promise. Never
  Notes: a ledger or a task note is never key.
- `title`: the words to show, the link text the ledger gives it, or a title made from its file name.
- `date`: the date in the file name (`YYYY-MM-DD`), or `null` when it has none.
- `href`: the document's address in the Docs reader, or `null` when no branch of the repository has it. A `null` row is
  not a link: show it as text, or leave it out, as you choose.
- `where`: what opens it, one word, in the default view: `default` (the default branch has it); `unchecked` (not looked
  for, past the read's bound; opening it lets the reader look); `branch`, with `where.branch` (only that branch has it,
  and `href` opens it there); `default-carries` (the default branch has it now, newer than the listing); `nowhere` (no
  branch has it; `href` is `null`); `unmeasured`, with `where.cause` (the lookup failed; `href` opens the default address,
  where the reader looks again). `list-ref` never comes back to a card, which asks in the default view only. The card gets
  `where` and not the read's `onDefault` mark: in the default view the two say the same thing.
- `section` and `path`: the document's place in the repository, its identity. Use them as the row's key, since `href` can
  be `null`.

**The failed arm**: `failure` is the read's failure, whole, with its word in `failure.failure`. The helper never turns a
failure into an empty list, so an empty `keys` always means an ok answer.

## 3. What the card decides itself

- **How many it shows.** The helper gives every key document; the card picks how many fit.
- **Its empty state**, for an ok answer with no keys (`keyFrom` `none`, or `unmeasured`, which a later read may change).
- **Its failed state**, for the failed arm and for the client's own cases. The word for any not-ok answer is
  `programmeWordOf(answer)` in [`pwa/src/docs/programmeList.ts`](../../../../pwa/src/docs/programmeList.ts): a failure
  word is itself, and a server that has no programme read yet answers `no-programme-route`. The failed arm carries no See
  all; whether the card offers the full list then is the card's choice.
- **Its own words.** Any sentence the card shows is the card's. The helper adds none.

The card never needs `programmeEntryOpensAt` or `programmeEntryTitle`, the two rules beside the helper in
`shared/docs.ts`: the helper has already applied them to every key document.

## 4. The guard the card's file must join

The test `no coordination file reads the Docs reader's ledger list`, in
[`server/test/single-definition/roster-bash.test.ts`](../../../../server/test/single-definition/roster-bash.test.ts),
refuses a reader file of the coordination context that imports `programmeKeyDocs`, names a `DocsProgramme…` type or
calls the programme read, unless the file is in that test's `LEDGER_LIST_DISPLAY_FILES`. A file in that list may show
the documents and may decide nothing from them: no run, gate, ask or mail turns on them. So the card's pull request adds
its file there, with a one-line reason, for example:

```ts
const LEDGER_LIST_DISPLAY_FILES: readonly (readonly [file: string, reason: string])[] = [
  ['pwa/src/<the card file>.tsx', 'the programme card shows the key documents and See all, and decides nothing from them'],
];
```

The list's own case checks that each entry is a reader file of the coordination context and has a reason. A card file in
another context needs no entry, and that case refuses one.

## 5. One more line

The operator's own instruction file still names six Docs sections. The programmes folder is the seventh, served since
build 1 of this work. Updating that file is the operator's own job, and the card does not depend on it.
