// The one owner of "is sign-in armed": ring L0, the auth and box-token kernel. It imports only `AuthStatus`'s type from
// `./api.js`, so the PWA bundles it, and both readers are L1-safe: the console's gate notices (through the re-export in
// `pwa/src/lib/auth.ts`) and the Overlord's consent rules (`pwa/src/overlord/consentWords.ts`, `startLine.ts`), which
// cannot import a React module. Auto-start PR 4, D-9443, review 5093 CF2. It sits in a file of its own beside
// `AuthStatus` rather than inside `shared/api.ts` because that file is capped (D-8635): its code lines may not grow.

import type { AuthStatus } from './api.js';

/**
 * The modes that mean THERE IS A GATE ON THIS BOX. Before this file it lived in `pwa/src/lib/auth.ts`, and before that
 * in `fleet/PasskeyNotice.tsx` (settings Task R2d, D-5508). The POSITIVE list, and written as a `Record` over the union
 * rather than as literals in an `if` so that a fourth `mode` cannot be added to `AuthStatus` without an author deciding
 * here whether it is armed. Measured, not assumed: with `| 'device-bound'` added to the union, `tsc --noEmit` fails on
 * the object below with `TS2741: Property '"device-bound"' is missing in type '{ passphrase: true; 'locked-out': true; }'`.
 * `AUTH_VERDICT_MAP`'s idiom for its reason: a hand-written list of literals goes stale in silence, and the silence in
 * this particular spot means "armed".
 *
 *   - `'passphrase'` — armed, a secret exists.
 *   - `'locked-out'` — armed, and the login rate-limiter's window is closed. The gate stands: it has just refused
 *     somebody, and enrolment rides the session cookie rather than the rate-limited login route.
 *   - `'off'` is the member of the union deliberately NOT here, and it is the whole reason the list exists: `CCRC_AUTH`
 *     is off by default for every OSS install, and on a dark box there is no gate.
 */
export const ARMED_MODES: Record<Exclude<AuthStatus['mode'], 'off'>, true> = {
  passphrase: true,
  'locked-out': true,
};

/** Is what the box said about its gate one of {@link ARMED_MODES}?
 *
 *  `unknown`, not `AuthStatus['mode']`, because the parameter's real domain is "whatever came back from a `fetch`":
 *  `undefined` from an older server that never had the field, `null` or a string this build has never heard of from
 *  anything between us and it. The type says three values; the wire does not promise three. `isAuthVerdict` takes
 *  `unknown` for exactly this reason, and for the same one it tests the CONSTANT for membership rather than asserting
 *  the input is already a member. A mode this build does not know is not armed. */
export function armedMode(mode: unknown): boolean {
  return typeof mode === 'string' && Object.hasOwn(ARMED_MODES, mode);
}
