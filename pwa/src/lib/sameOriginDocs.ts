// Ring L1 (pure): an absolute address on THIS origin whose path is a Docs page, answered as its root-relative form (session
// document drawer, spec 2026-11-30 §3.1 row L4 and the paragraph after §3.2's table; plan build wave 3, Task 3.1). The chat
// hands it a link as written and the origin it runs on; the caller owns `location`. It applies to Docs addresses only: every
// other absolute link, this origin's other pages included, keeps `openExternal` (§9, row 6), so a link the console cannot
// show in place never starts to navigate the app itself. A recognised address behaves as a root-relative Docs link on every
// surface that draws chat links: the drawer where a session offers one, the same tab elsewhere (a chat with no drawer
// included), by design.
import { isDocsHref } from './docTab';

/** The root-relative address (path, search and fragment) of `text` when it is an absolute `http:` or `https:` URL, with no
 *  user info, on exactly `origin` (scheme, host and port), whose path is a Docs page; `null` for anything else (another
 *  scheme, a protocol-relative or relative form, unparsable text, another origin, a path that is not a Docs page). */
export function sameOriginDocsHref(text: string, origin: string): string | null {
  if (!/^https?:\/\//i.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.origin !== origin || url.username !== '' || url.password !== '') return null;
  const href = url.pathname + url.search + url.hash;
  return isDocsHref(href) ? href : null;
}
