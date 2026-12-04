/** The public suffixes this project can actually reach. Ring L0, context K: pure data, no import at all, because the PWA
 *  bundles this directory. Moved here whole from `server/src/auth/webauthn.ts` (L3: it imports `node:crypto`), so an L1
 *  decider can read it (Overlord W2r PR 2, plan `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md`, Task 2). */

/**
 * PUBLIC SUFFIXES THIS PROJECT CAN ACTUALLY REACH — the ones a `CCRC_RP_ID`
 * typo would plausibly land on, refused by NAME.
 *
 * **THE HAZARD.** `rpId` scopes a credential: a browser offers a passkey to any
 * origin whose host is `rpId` or a subdomain of it. Set it to a REGISTRABLE
 * DOMAIN (`<tailnet>.ts.net`, `<name>.duckdns.org`) and the credential is
 * bound to this fleet. Set it to the PUBLIC SUFFIX one label up (`ts.net`,
 * `duckdns.org`) and — if a browser let you — the credential would be scoped to
 * every tailnet, or every duckdns user, on the internet. Browsers do enforce
 * this (a registration with an rpId that is a public suffix is refused), but the
 * refusal arrives as an opaque `SecurityError` in the client with nothing in the
 * server's journal, and the operator is left staring at a button that does
 * nothing. Naming it here turns that into a log line and a `501`.
 *
 * THIS LIST IS NOT A PUBLIC SUFFIX LIST AND MUST NOT GROW INTO ONE. A real PSL
 * is ~10k entries updated weekly — a dependency, a data file and a refresh
 * story, for a value one operator types once. What this catches is the specific
 * mistake this deployment can make, plus the generic single-label case
 * (`webauthn.ts#rpIdProblem`).
 * The REAL defence is that `rpId` is configured rather than derived: nothing in
 * this codebase strips labels off a hostname, so there is no code path that can
 * arrive at a public suffix by accident — only a human typing one.
 */
export const PUBLIC_SUFFIX_TRAPS: readonly string[] = [
  'ts.net', 'tailscale.net', 'duckdns.org', 'nip.io', 'sslip.io',
  'ngrok.io', 'ngrok.app', 'trycloudflare.com', 'github.io',
];

/** The traps the research fetcher refuses (Overlord spec §3.9 C93, "The traps, a named subset"): the tailnet, dynamic DNS and
 *  tunnel suffixes, whose names locate a box rather than a public page. Not the user-content hosts such as `github.io`, where
 *  much public documentation lives. A name is refused when it is one of these or under one. Held a subset of
 *  `PUBLIC_SUFFIX_TRAPS` by `suffix-traps.test.ts`; the opposite direction of `shared/artifacts.ts`'s accept list. */
export const FETCH_REFUSED_SUFFIXES: readonly string[] = [
  'ts.net', 'tailscale.net', 'duckdns.org', 'nip.io', 'sslip.io', 'ngrok.io', 'ngrok.app', 'trycloudflare.com',
];
