// Web Push handlers, importScripts'd into the generated service worker
// (vite.config.ts workbox.importScripts). Shows the notification, deep-links to
// the session on tap, and — when the payload carries them — offers the ask's
// first options as notification actions that answer it outright.
/* global self, fetch */

// ccrc:generated answer-lifecycle BEGIN
// Rendered by pwa/test/answerRegion.ts from pwa/src/session/answerLifecycle.ts#ASK_REQUEST and
// pwa/src/lib/refusalWords.ts; push-sw.test.ts holds it byte-equal.
// Never edit it by hand: change the source, then run `CCRC_WRITE_ANSWER_REGION=1 npx vitest run test/push-sw.test.ts`
// in pwa/.

/**
 * One sentence per refusal the answer's door can return, rendered beside the code that shows them because the operator
 * reads them with no app open and no way to ask a follow-up question. The tables and why their set is the route's own
 * union are in `refusalWords.ts#NOTIFICATION_REFUSAL_TEXT` and `#NOTIFICATION_QUESTION_DOOR_TEXT`. An unlisted token
 * falls back to the generic sentence rather than showing the operator a bare error code.
 */
const REFUSAL = {
  'stale-ask': 'That question is gone.',
  'not-waiting': 'The session has moved on.',
  'ask-mismatch': 'The question changed — open the session and read it.',
  'multi-question': 'This one asks more than one thing — open the session.',
  'multiselect': 'This one takes more than one answer — open the session.',
  'duplicate-index': 'That option was sent twice — open the session.',
  'range': 'That option is no longer there.',
  'no-menu': 'The question is no longer on screen.',
  'menu-mismatch': 'The terminal is showing something else now.',
  'not-alive': 'That session is no longer running.',
  'unknown-session': 'That session is gone.',
  'kind-mismatch': 'That answer didn\'t fit this session\'s question — open the session.',
};

/**
 * The notification action "ask:<key>:<index>" for session `sessionId`, as the answer it sends, or null when the action
 * is not one (or there is no session): then nothing is sent and the app opens. The key is minted server-side and
 * carried verbatim; the index is a number, never derived from a label, because a relabelled or reordered option would
 * then silently answer a different question.
 */
function askOf(action, sessionId) {
  const m = /^ask:([^:]+):(\d+)$/.exec(action);
  if (m === null || sessionId === null) return null;
  return { kind: 'ask', sessionId, askKey: m[1], optionIndexes: [Number(m[2])] };
}

/**
 * The request that answers `ask`: the question door family's operator door and its body, the one door there is.
 */
function askRequestOf(ask) {
  return {
    method: 'POST',
    path: '/api/questions/' + encodeURIComponent('session-' + ask.sessionId) + '/answer',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: ask.kind, askKey: ask.askKey, optionIndexes: ask.optionIndexes }),
  };
}
// ccrc:generated answer-lifecycle END

const ICON = '/icons/icon-192.png';

// The receipt worker's version: the same number as shared/responses.ts#RECEIPT_WORKER_VERSION. The worker cannot import
// shared/, so push-sw.test.ts pins the two equal.
const RECEIPT_WORKER_VERSION = 1;

/** The hex SHA-256 of this subscription's endpoint (the bytes the server hashes), or null when there is no
 *  subscription or anything throws: a receipt with no hash is not sent. */
async function endpointHash() {
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (!sub || typeof sub.endpoint !== 'string') return null;
    const digest = await self.crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/** Tell the server this push was 'shown' or 'opened' (C67). Best effort: no push id or no hash posts nothing, a failure
 *  is swallowed, nothing is retried, and the returned promise never rejects. */
async function postReceipt(pushId, receipt) {
  if (typeof pushId !== 'string') return;
  try {
    const hash = await endpointHash();
    if (hash === null) return;
    await fetch('/api/responses/receipts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        v: 1,
        receipts: [{
          ref: { kind: 'push', pushId },
          receipt,
          from: { source: 'worker', version: RECEIPT_WORKER_VERSION, endpointHash: hash },
        }],
      }),
    });
  } catch {
    /* the receipt is a measurement, never something the operator waits on */
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Overlord', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Overlord';
  // Capped at two here as well as server-side. The ceiling is the platform's
  // (Android shows two), and a payload that somehow carried more would have the
  // extras silently dropped by the browser anyway — better to drop them where
  // the reason is written down.
  const actions = Array.isArray(data.actions) ? data.actions.slice(0, 2) : [];
  const pushId = typeof data.pushId === 'string' ? data.pushId : null;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag,
      renotify: Boolean(data.tag),
      icon: ICON,
      badge: ICON,
      actions,
      // The actions are mirrored into `data` because `notification.actions` is
      // not readable on every platform, and the click handler needs the tapped
      // action's LABEL to say what it just answered.
      data: {
        sessionId: data.sessionId || null, url: sameOriginPath(data.url), actions,
        ...(pushId === null ? {} : { pushId }),
      },
    }).then(() => postReceipt(pushId, 'shown')),
  );
});

/** The TWO bases `sameOriginPath` resolves against. Only their SCHEME matters:
 *  https is a special scheme exactly as the app's own origin is (http on a dev
 *  box is special too), so a string resolves against them the way navigate()
 *  and openWindow() will resolve it against ours. `.invalid` is reserved (RFC
 *  2606), so no origin the app is served from can ever equal either.
 *
 *  TWO distinct bases, not one: a candidate that carries its OWN authority
 *  (protocol-relative `//host`, a backslash or tab the parser folds into `//`,
 *  or an embedded `user@host`) resolves to that ONE fixed host regardless of
 *  which base it is given — so a string naming the single base's own host as
 *  its authority would wrongly pass a one-base check. That string cannot name
 *  BOTH hosts at once, while a real relative path (no authority of its own)
 *  resolves onto whichever base it is given and so satisfies both. Requiring
 *  agreement with both closes the hole without knowing the app's real origin. */
const PATH_BASE_A = 'https://sw-a.invalid';
const PATH_BASE_B = 'https://sw-b.invalid';

/** A path this origin serves, or null: a string that starts with '/' and that the
 *  URL parser itself keeps on BOTH sentinel bases' own origin (see PATH_BASE_A/B
 *  above for why two). The parser decides, not a prefix check, because the parser
 *  strips tabs and newlines and reads '\\' as '/', so '/\t/evil.example' and
 *  '/\\evil.example' are both '//evil.example' — another host — while their
 *  second character is neither '/' nor '\\'. Anything else (absolute,
 *  cross-origin, protocol-relative, an embedded userinfo, not a string, empty)
 *  is null and the tap falls back to /s/<sid> or '/'.
 *
 *  It answers the string AS WRITTEN, never the parser's normalised pathname:
 *  '/.//evil.example' is a same-origin page whose pathname is '//evil.example',
 *  and that pathname handed back to navigate() would be protocol-relative. */
function sameOriginPath(u) {
  if (typeof u !== 'string' || !u.startsWith('/')) return null;
  try {
    return new URL(u, PATH_BASE_A).origin === PATH_BASE_A
      && new URL(u, PATH_BASE_B).origin === PATH_BASE_B
      ? u : null;
  } catch {
    return null;
  }
}

/** A Docs address: the route table's own Docs pattern (`lib/routes.ts`, the `docs` row), copied because this worker is
 *  plain JS outside the bundle and cannot import it; `push-sw.test.ts` holds the two together. */
const DOCS_PAGE = /^\/docs(?:\/|$)/;

/** Whether a window is a Docs tab's: one on a Docs address. A window whose address cannot be read is not one. */
function onDocs(c) {
  try {
    return DOCS_PAGE.test(new URL(c.url).pathname);
  } catch {
    return false;
  }
}

/** Open (or focus) the app at `url`. A window on a Docs address is never taken (desktop polish wave 174, fix round 1
 *  L2): a Docs tab draws the reader alone, so the tap brings up another of the app's windows, or opens a new one when every
 *  window is on Docs. Otherwise the original tap behaviour, unchanged. */
async function openApp(url) {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of wins) {
    if ('focus' in c && !onDocs(c)) {
      try {
        await c.navigate(url);
      } catch {
        /* cross-origin or unsupported — fall through to focus */
      }
      return c.focus();
    }
  }
  if (self.clients.openWindow) return self.clients.openWindow(url);
  return undefined;
}

/** Replace the notification the operator just tapped, keeping its tag so the
 *  reply lands in the same slot rather than stacking underneath. */
function replace(title, body, sessionId, tag, pushId) {
  return self.registration.showNotification(title, {
    body, tag, icon: ICON, badge: ICON,
    data: typeof pushId === 'string' ? { sessionId, pushId } : { sessionId },
  });
}

/** The tapped action's own label, for the confirmation. Reads the platform's
 *  copy when it exposes one, else the mirror we put in `data`. */
function labelFor(notification, action) {
  const lists = [notification.actions, notification.data && notification.data.actions];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    const hit = list.find((a) => a && a.action === action);
    if (hit && hit.title) return hit.title;
  }
  return '';
}

self.addEventListener('notificationclick', (event) => {
  const action = event.action || '';
  const notification = event.notification;
  const sid = (notification.data && notification.data.sessionId) || null;
  const pushId = (notification.data && notification.data.pushId) || null;
  // Started first and never awaited ahead of the open or the answer (C67): the tap does not wait on its receipt.
  const receipt = postReceipt(pushId, 'opened');
  // A payload url (a release push's '/settings/updates', design 2026-09-20 §13) wins
  // over the session deep-link. The push listener filtered it already; it is
  // filtered again here because the data is whatever this notification carries —
  // one shown by an older copy of this worker, or by replace(), has no url, and
  // nothing but this line decides where a tap goes.
  const url = sameOriginPath(notification.data && notification.data.url)
    ?? (sid ? `/s/${encodeURIComponent(sid)}` : '/');

  // "ask:<key>:<index>", read by the generated region's askOf: the key is
  // minted server-side and carried verbatim, and this worker never derives an
  // index from a label, because a relabelled or reordered option would then
  // silently answer a different question.
  const ask = askOf(action, sid);
  if (ask === null) {
    notification.close();
    event.waitUntil(Promise.all([receipt, openApp(url)]));
    return;
  }

  notification.close();
  event.waitUntil(Promise.all([receipt, (async () => {
    // The door: the question family's operator door, the only one (W7 C7p
    // retired the old /ask and the /health read that chose between them).
    const req = askRequestOf(ask);
    let res;
    try {
      res = await fetch(req.path, { method: req.method, headers: req.headers, body: req.body });
    } catch {
      // NEVER silently dropped — and never overclaimed either. A rejected
      // `fetch` proves only that the RESPONSE did not arrive: the POST may have
      // reached the server, passed every gate and pressed the digit, with the
      // connection dying (tunnel, handover, Tailscale re-key) before the reply
      // came back. "Still unanswered" would state the one thing nothing here
      // establishes, and an operator told the question is still waiting goes
      // looking for a menu that may be long gone — or, worse, believes one is
      // still up. Only the response can tell "never sent" from "sent and
      // applied", so say exactly that and leave the way back open.
      await replace("Couldn't confirm", 'No connection — tap to open the session.', sid, notification.tag, pushId);
      return;
    }

    if (res.ok) {
      const label = labelFor(notification, action);
      await replace('Answered', label, sid, notification.tag, pushId);
      return;
    }

    // The state moved between the push and the tap. Say WHICH hazard it was —
    // the route named it for exactly this — and leave the operator one tap from
    // the session, because a question they can no longer answer blind is a
    // question they should look at.
    let token = '';
    try {
      const body = await res.json();
      token = (body && body.error) || '';
    } catch {
      /* a refusal with no readable body still gets the generic sentence */
    }
    // The fallback names NO cause. "The session moved on" was a guess dressed
    // as a fact: this branch also catches a 502 from a proxy, a 500, an
    // unreadable body — cases where the session moved nowhere at all. The
    // status is the one thing the response really did say, so it is what gets
    // shown, and the tap that reaches the session is what answers the rest.
    await replace(
      "Couldn't answer",
      REFUSAL[token] || `No reason given (HTTP ${res.status}) — tap to open the session.`,
      sid,
      notification.tag,
      pushId,
    );
  })()]));
});
