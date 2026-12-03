# Kit wave 14: OAuth sign-in to a remote service, PR A (the server box and the console)

**Task note** · 2026-12-03 · Run 4711 · Plan: `docs/superpowers/plans/2026-12-02-kit-w5-oauth.md` (Tasks 1 to 8) · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (§5, §9, §10) · Earlier note: `docs/superpowers/programs/kit/w4-gateway-pr-b.md`

## In short

The operator can sign in once, in the console, to a remote service that speaks OAuth over MCP (Atlassian first), and a session
whose kit names that service's package can then call its tools through ccrc's gateway. The server keeps the tokens in its own
slots; no session and no fleet box ever holds one. Every switch stays Shadow: the **Kit gateway, OAuth services** row on the Shadow
lanes card records what a call would answer and calls no remote service until the operator sets it Live. This PR is the server
box and the console. The fleet box's half (the hand run's wait fix and the homes line it reads) is PR B, and the arm waits for it.

## 1. What PR A adds

**The sign-in.** One composition drives the whole flow: discover the service's sign-in details, register ccrc as a client when
the stored client's return address differs, build the authorization address with a PKCE challenge and the MCP address as its
resource, take the return, exchange the code, store the tokens, and fetch the tool catalog once. Two modes share it: the callback
mode, where Atlassian returns the browser to the console, and the paste mode, where the return goes to an address nothing listens
on and the operator pastes what the browser shows. A new client is recorded only after its exchange; a flow is used once and bound
to the console session that began it.

**The store and migration 153.** The tokens live in the server box's own secret slots, never in `coord.db` and never in the
census. `coord.db` carries one row per service with its state, when it began and ends, the registered client's id and return
address, and the tool catalog itself: each tool's names, its masked and cut description and its input schema. A description is
the service's own text, so it is masked and cut at 2 KiB before it is kept, and a tool the pass cannot keep is dropped and
counted.

**The gateway passthrough.** A session's call to a service the operator signed in to is checked as every gateway call is
(box token, who it is, launch credential, whether its kit names the service, the budget) and then passed to the service with the
stored access token, refreshed on demand. While the `kit-gateway-oauth` row is Shadow the gateway records what it would answer
and calls nothing. A signed-out or expired service answers its own word, so the operator knows to sign in again. Each answer
through the service, a tool call or a tool list, has one budget of 25 seconds (the session's own client gives up at 30), over the
token's refresh, the call and its one retry; past it the answer is that the service could not be reached. In Live the tools door
answers a tool list it already holds at once and refreshes an old one behind the answer; with none held it waits within the same
budget, and a service it still cannot list is named apart while the other services' tools are answered. After a failed list
fetch, the tools door makes no new one for that service for a minute (Check again and a sign-in still fetch). A kept MCP session is dropped when the token changes and at sign-out.
ccd's `KIT_SERVICE_ENTRIES` line moved into this PR, so a layer may already name `ccrc-atlassian` once it lands, and every
passthrough call still stays recording only while the row is Shadow.

**The Kit page's gateway lines.** Linear's line stays as it was. A second line, "Gateway, Kit OAuth services", shows the
`kit-gateway-oauth` row's own record: its calls in the newest lane, how many the service answered (a tool's own error counts as
answered) or would pass in Shadow, the last refusals, and apart from the calls, how many tool-list fetches failed.

**The console's Services part.** Under the gateway lines on the Kit page, one row per remote service from `GET /api/kit/services`.
Each row says where the sign-in stands: "Signed in on 2 Dec, 18 tools", "Sign-in expired", "Not signed in" or "Not measured:
why". **Sign in** goes through the card door and the section's one step-up, then the browser goes to the service. **Use a
pasted address** starts a paste sign-in: the row shows a link to the service's page and a field for the address the browser ends
on; the address is posted once, cleared from the field before the post and kept nowhere else, and never logged or shown. **Check
again** fetches the catalog again, and **Sign out** revokes the held tokens (best effort, and the row says when the service was not
confirmed to have revoked them) and removes the row. A service with no adapter yet (Figma) shows its state and the fallback line
only. The fallback line, "Signed in on N of M homes" with ", K not measured" when any home was not read, or "Not measured on any
home", is shown for a service with no adapter and for one whose lane is not Live, since a home's own sign-in is then what a
session uses. The callback's return word (`?signin=`) is read once, shown as a notice through the words table (an unknown word
reads "Sign-in did not finish."), and taken out of the address. A callback the Kit doors' account check refuses (sign-in off, for
one) comes back the same way, with a sentence of its own. With sign-in on, a browser whose console session has expired is still
answered by the server-wide sign-in check before the callback runs (see Carried findings).

**The Shadow lanes row.** `kit-gateway-oauth` is listed after the gateway row with its Shadow and Live notes and a Live confirm
line that says the session then acts as the operator on the service.

## 2. How the operator arms it

The arm waits for PR B: it carries the hand run's wait fix that step 4 uses, and the homes line.

1. Settings, Shadow lanes: leave **Kit gateway, OAuth services** on Shadow for now.
2. Kit page, Services: **Sign in** to Atlassian, confirm it's you, and approve ccrc on Atlassian's page (any Atlassian Cloud
   site, a free one will do). If Atlassian refuses the return address, start again with **Use a pasted address** and paste the
   address the browser shows.
3. The Services row reads "Signed in … N tools". Add **ccrc-atlassian (gateway service)** to the plain role's layer.
4. Set **Kit gateway, OAuth services** to **Live**. On the fleet box run `ccrc run` and ask Claude to read one Jira issue.
5. Met when Claude's answer carries the issue, the Kit page's "Gateway, Kit OAuth services" line shows that call answered in
   live, and, on a two-box install, the fleet box holds no `~/.ccrc/operator-secrets/` (the tokens live only in the server box's).
   To undo: Shadow, remove the package from the layer, Sign out.

## 3. What to know before arming

- The sign-in and the catalog fetch reach Atlassian even in Shadow. They are the operator's acts; Shadow stops only sessions'
  calls.
- A remote tool's description is the service's own text and reaches the model, masked and cut at 2 KiB, but nothing reads its
  meaning. A model that reads a tool list is reading what the service chose to say.
- The Shadow setting is the off switch, and it works while sign-in is dark: setting the row back to Shadow stops the next call.
- On a two-box install, step 5's check holds: the fleet box has no operator-secrets directory, because the tokens live only on
  the server box. On a single-box install the one box is both, so the directory is there for other reasons and the check does
  not apply.
- A hand run (`ccrc run`, step 4) is offered only the tools the service marks read-only (`readOnlyHint: true`). If Atlassian
  marks none, step 4 shows no Jira tool at all. The Services row's tool count includes the write tools a hand run never sees.
- A tool call that ran out of the 25-second budget may still have completed at the service: the session was told the service
  could not be reached, and a write it asked for may have happened anyway. The gateway never retries such a call itself.
- Figma follows later. It needs its MCP catalog allowlist (an outside approval) and gives the Starter plan 6 calls a month.

## 4. Verification

The Services part is tested in `pwa/test/kit-services.test.tsx` (each state's words, the step-up and the navigation, every
refusal word's own sentence, the return notice for `signed-in`, a refusal and an unknown word, the paste field's single post and
empty after it, the fallback line's forms, Check again and Sign out, and the second gateway line). The words are held in
`pwa/test/kit-words.test.ts` and the Shadow row in `pwa/test/shadow-lanes-section.test.tsx`. On the server, the answer budget,
the tools door's background refresh and its one-minute wait are held in `server/test/kit-oauth-session.test.ts` and
`server/test/gateway-passthrough.test.ts`, the dropped MCP session in `server/test/kit-mcp-remote.test.ts`, the sign-out's read
of the tokens behind a racing refresh in `server/test/kit-oauth-store.test.ts`, and the refused callback's way back to the Kit
page in `server/test/kit-oauth-routes.test.ts`.

## Deviations

- **D-9273:** ccd's `KIT_SERVICE_ENTRIES` line for `ccrc-atlassian` ships in this PR, not in PR B, because
  `kit-pin-compose-parity` holds ccd's list equal to `GATEWAY_SERVICES`. So a kit can name the package once this PR lands,
  and this PR's remaining lock is the `kit-gateway-oauth` Shadow row, seeded Shadow by migration 153: in Shadow no request
  reaches the service. The plan's "Deviations found" defines it.

## Carried findings

- A tool's input schema is kept as the service sent it: the catalog pass does not cut or mask it (answers are masked on the way
  out).
- A sign-out's `revoked: skipped` covers three cases: no such token held, no client registered, and an access token that was
  spent.
- The RFC 9728 `resource` field is not checked against the MCP address (Atlassian serves no RFC 9728 metadata today).
- The refresh and the revocation answer words without details.
- A second 401 on Check again answers `service-sign-in-expired` but leaves the row reading signed in.
- A Live service that holds no tool list is fetched again only after the one-minute wait that follows a failed fetch.
- A malformed input spends a budget unit, as Linear's does.
- Saving a new client and saving its tokens are two writes: a failed token write after a new client loses the old sign-in.
- The sign-in answer's `expiresAt` is read by destructuring beside the archived-work document's one quoted reader (a different
  fact).
- `shared/kit.ts` gained the `gatewayOAuth` field.
- The paste mode opens the service in a new tab.
- Figma waits for its MCP catalog approval.
- With sign-in on, a callback that arrives after the console session expired gets the server-wide sign-in check's refusal (a
  JSON answer) before the callback runs; turning it into a return to the Kit page means changing that check.
- A sign-out sends its revocations while it holds the service's token chain, so a slow revocation endpoint delays other uses of
  that service until it answers or times out.
- Known limits from review run 4756, left for the follow-up `kit-passthrough-mask-residuals`:
  - A remote's error message is masked by the shapes and cut at 200 bytes before the operator's registered values are
    applied, so a registered value shorter than any shape that straddles the cut can show its first characters. The catalog's
    descriptions have the same order.
  - The answer hook masks string values only: the keys of a remote's answer, and of a stored tool's input schema, reach the
    session as the service wrote them (outbound keys are masked).
  - Check again and the fetch after a sign-in do not join a tool-list fetch already running, so two fetches of one service
    can overlap and the failure record keeps whichever ends last: at worst a stale "last tool-list fetch failed" line, and up
    to a minute of serving the stored tool list. The hold always lifts.

## Fix round 1 (review run 4749)

Main merged first (its one new route recounted: 389 routes, 386 HTTP, 254 gated). Then each finding, as ruled:

- **F1:** D-9273 (above), defined in the plan; open choice 11 amended; Task 9 names `kit-pin-compose-parity`.
- **F2:** a remote JSON-RPC error message is masked, then cut at 200 bytes, so no prefix of a token past the cut survives.
- **F3:** a passthrough call's input is masked in its keys as well as its values, by the answer hook's masker (registered values
  and shapes) and then the egress profile, composed in one function (`gatewayPassthroughInput`); no masker was added. Two keys
  that mask to the same text refuse the input as a bad request. The egress step was added after an automated security review
  found the answer masker alone missed header values, URL user-info and prefixed tokens.
- **F4:** a refused refresh expires the sign-in: `invalid_grant` at any status but a 200, and any OAuth error on a 4xx, move
  the row to expired and remove its slots; `invalid_client` and `unauthorized_client` also forget the registered client, so the
  next sign-in registers again. Only a network failure or a 5xx stays "the service could not be reached". Saving tokens
  refuses a forgotten client as it refuses a missing one.
- **F5, F14:** one sign-in per service starts at a time: a second press while one is starting answers `oauth-busy`, and the
  service registers once. A press after the first flow is stored still replaces it.
- **F6:** left as it is (deliberate and documented).
- **F7:** tokens ccrc drops without keeping are revoked, best effort and never awaited into an answer: on a client change, and
  when the store answers busy or unmeasured after an exchange.
- **F8:** one bad tool entry (an empty name, or an input schema that is not an object) is skipped and counted with the dropped
  tools; it no longer refuses the whole list.
- **F9:** the verdict's comments say its real order. At the tools door an expired sign-in with no tool list is listed as expired
  (`service-sign-in-expired`), as the call door answers. The last tool-list fetch's failure has one owner, the sign-in
  composition, which sets it on a failed fetch and clears it on a successful one and on a sign-out; the Kit page shows it under
  the second gateway line for a signed-in service. The one-minute hold on the tools door's live fetch reads the same record,
  so a failed Check again or a failed fetch after a sign-in also holds it, and a successful one lifts it.
- **F10:** the arm steps name the row **Kit gateway, OAuth services**, as the card shows it; the Live confirm and the row's Live
  note say a session's tools request may fetch the service's tool list with your sign-in.
- **F11:** the plan's step text says `consoleSession`.
- **F12:** the Kit doors' comment says how `gatewayOAuth` is wired.
- **F13:** the server's configuration says whether the console origin was set, and the sign-in wiring reads it from there; its
  carried finding is gone.
- **Item 14:** with `flow.used = true;` deleted, the routes test of a replayed callback goes red, so no test was added.

Slips, one line each:
- A subagent appended CSS to `pwa/src/kit/kit.css` with a shell heredoc (the content was checked).
- A subagent renamed `sessionId` to `consoleSession` with `sed` (the diff was checked).
- A subagent removed its own scratch file through a `$TMPDIR` path rather than a literal one.
- A subagent ran one `sed -i` on a test file that rewrote an import line to itself (no content change; the edit was then
  made with the file tools).

## Fix round 2 (review run 4756)

- **F1:** the server-level test of the passthrough uses a registered value that no shape and no egress rule catches, as an
  input key and as an input value, and both reach the service masked. With the server's passthrough masker wired to pass text
  through unchanged, that test goes red; the wiring was restored.
- **F2:** a refused refresh expires the sign-in only for the token endpoint's own error codes (RFC 6749 §5.2): `invalid_grant`,
  `invalid_client` and `unauthorized_client` as in round 1 (the two client errors also forget the client), and
  `invalid_request`, `invalid_scope` and `unsupported_grant_type`, which keep the client. Anything else, a 429, a 408, another
  error string, a bare 4xx, a 5xx or a network failure, answers that the service could not be reached and expires nothing, so
  a brief rate limit never costs a sign-in. A 408 or a 429 is read first, so it expires nothing whatever error its body
  names, `invalid_grant` included. This narrows round 1's F4 line.
- **F3, F4, F6:** known limits, listed under Carried findings for the follow-up `kit-passthrough-mask-residuals`.
- **F5:** the outbound input walk (`maskKeysAndLeaves`) does not reuse `walkStrings` because it masks keys as well as values,
  and it refuses a key collision rather than dropping one; its comment says so.

## Landing fix (the merge queue's browser suite)

The merge queue dequeued the PR: in `pwa/browser/kit-screen.browser.test.ts` the Kit page threw "Cannot read properties of
undefined (reading 'find')" in ten cases, five at each width. The cause was the Services part's read of the Shadow lanes (it
asks whether the OAuth services' row is Live, to hide the fallback line). That read is unchecked JSON, and the page called
`.find` on its `lanes` without asking whether it was a list. The browser harness answers any read a test does not stub with
`{}`, so the page threw on it. A real server can answer the same shape (an older or a shape-wrong answer), so this is a product
fix, not only a test fix.

- **The fix:** one pure reader, `kitWords.ts#oauthLaneOf`, turns the lane answer of any shape into Live, Shadow, absent or
  unread, and never throws. Unread keeps the fallback line, so nothing is hidden on a guess. The screen's hook calls it. The
  page's other new reads already pass through checking readers: the services read, the gateway lines in the Kit read, and every
  door's answer (`authorizeUrlOf`, `pasteFinishWords`, `checkWords`, `signOutWords`). So the lane read was the only unchecked
  access this PR added to the Kit screen.
- **The browser test:** it now stubs the two reads the page makes since this wave, `GET /api/kit/services` (one signed-out
  service) and `GET /api/coord/lane-arm` (the OAuth row in Shadow), as it stubs the other three. It adds two cases at each
  width: a refused services read says so in words while the page draws the rest and throws nothing, and a lane answer with no
  list of lanes draws the services, keeps the fallback line and throws nothing. Measured: with the reader's list check
  removed, both widths of the lane case fail with the queue's exact error; restored, all 14 cases pass.
- **Why the jsdom tests missed it:** `pwa/test/kit-screen.test.tsx` mocks the three older reads and not the lane read, so in
  jsdom the lane read's fetch fails and the hook takes its `unread` arm: no answer ever reaches `.find`. `kit-services.test.tsx`
  mocks the lane read, but only with well-formed answers. It now has a case answering `{}`, and `kit-words.test.ts` pins
  `oauthLaneOf` over every shape. A pull request's fast run skips the browser suite, so only the merge queue saw the throw.
- **Run before the push, through `ccrc test`:** the browser file with CI's browser config (14 passed; it ran locally, as the
  slice's fallback, over the production build its global setup makes), the pwa `kit-screen`, `kit-services`, `kit-words`,
  `shadow-lanes-section` and `secret-input` files (227 passed), and the pwa typecheck, which covers `browser/` (clean).
