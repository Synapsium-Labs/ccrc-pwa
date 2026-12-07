// base64url, both directions: a pure module that imports nothing (fix round 1 of section comments SC4, review 4647 F7). It
// was the top of `lib/passkey.ts`, which re-exports both functions unchanged; it is a file of its own so a caller that needs
// only the encoding (the comment composer's request id, `docs/comments/commentWords.ts`) does not load the passkey ceremony
// and, through it, the fetch adapter (`lib/api.ts`).

/**
 * base64url ⇄ bytes, both directions, spelled once.
 *
 * `atob`/`btoa` speak STANDARD base64 (`+`/`/`, `=` padding) and the wire is
 * base64url (`-`/`_`, none) — `shared/api.ts` says so on every field name. The
 * two translations below are the whole of the difference, and having them in one
 * place is what stops a caller pasting a `btoa` somewhere and shipping a field
 * the server's strict decoder refuses (`decodeB64url` rejects the standard
 * alphabet and any padding outright, which is the good outcome: it fails at
 * enrolment rather than silently later).
 */
export function toB64url(bytes: ArrayBuffer): string {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// `Uint8Array<ArrayBuffer>`, not a bare `Uint8Array`, and built over an
// explicitly allocated buffer to get there: TypeScript 6's `BufferSource` — what
// every `challenge`/`id` field in `CredentialCreationOptions` wants — excludes a
// view whose buffer might be a `SharedArrayBuffer`, which `new Uint8Array(n)`
// widens to. Annotating rather than casting keeps the guarantee real.
export function fromB64url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
