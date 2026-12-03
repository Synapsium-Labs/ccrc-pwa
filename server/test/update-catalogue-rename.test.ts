// The release catalogue across a repository rename (overlord wave 308, the
// rename made safe; the coordinator's ruling B, call 3066).
//
// After a rename GitHub answers the old name's API paths with a 301. The
// poller never follows a redirect (fix round 1 F9 holds): it asks the repository's OTHER
// name directly, the one the installed tree spells beside the release source
// (`CCRC_RELEASE_ALSO_REPO`, read into `alsoRepo` by `parseReleaseSource`).
// What is pinned here:
//   - a 301 on the source's name is answered by the other name's listing, in
//     the same poll, and the poll reads fresh;
//   - from then on the poller asks the other name first, so no later poll
//     pays for the redirect again;
//   - any other status is not retried, and with no other name a 301 is the
//     same `redirect` failure as before;
//   - a third name is never asked, and a redirect's Location is never fetched;
//   - the poll that switches stays inside `CATALOGUE_MAX_REQUESTS_PER_POLL`:
//     its rare moved-away check waits for the next poll.
// A REAL loopback server stands in for GitHub, as in update-catalogue.test.ts;
// owner and names are invented (no TS root may spell the real org).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { ReleaseSourceRead } from '../src/config.js';
import { parseReleaseSource, readReleaseSource } from '../src/config.js';
import {
  CATALOGUE_MAX_REQUESTS_PER_POLL, RELEASES_PER_PAGE, createCataloguePoller,
  type CatalogueStore, type CataloguePoller,
} from '../src/update/catalogue.js';
import { mkTmp } from './tmpHelpers.js';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const OWNER = 'fixture-owner';
const OLD = 'old-name';
const NEW = 'new-name';

function rel(tag: string, publishedAt: string): Record<string, unknown> {
  const dl = (name: string) => ({ name, browser_download_url: `https://example.invalid/releases/download/${tag}/${name}` });
  return {
    tag_name: tag, name: tag, draft: false, prerelease: false, published_at: publishedAt,
    target_commitish: SHA, body: `notes for ${tag}`,
    assets: [dl(`ccrc-${tag}.tar.gz`), dl('SHA256SUMS'), dl(`ccrc-${tag}.tar.gz.sigstore.json`)],
  };
}

describe('parseReleaseSource: the repository\'s other name (wave 308)', () => {
  const tree = (extra: string): string =>
    `CCRC_RELEASE_OWNER="${OWNER}"\nCCRC_RELEASE_REPO="${OLD}"\n${extra}base="https://github.com/$CCRC_RELEASE_OWNER/$CCRC_RELEASE_REPO/releases"\n`;

  it('absent: no other name, and the pair reads as before', () => {
    expect(parseReleaseSource(tree(''))).toEqual({ owner: OWNER, repo: OLD });
  });
  it('once and a plain name: it is the other name', () => {
    expect(parseReleaseSource(tree(`CCRC_RELEASE_ALSO_REPO="${NEW}"\n`))).toEqual({ owner: OWNER, repo: OLD, alsoRepo: NEW });
  });
  it('the same as the source: no other name', () => {
    expect(parseReleaseSource(tree(`CCRC_RELEASE_ALSO_REPO="${OLD}"\n`))).toEqual({ owner: OWNER, repo: OLD });
  });
  it('twice or malformed: the tree is malformed, never a name picked from it; indented: not a definition, ignored', () => {
    expect(parseReleaseSource(tree(`CCRC_RELEASE_ALSO_REPO="${NEW}"\nCCRC_RELEASE_ALSO_REPO="third"\n`))).toBeNull();
    expect(parseReleaseSource(tree('CCRC_RELEASE_ALSO_REPO="../x"\n'))).toBeNull();
    expect(parseReleaseSource(tree(`  CCRC_RELEASE_ALSO_REPO="${NEW}"\n`))).toEqual({ owner: OWNER, repo: OLD });
  });
  it('the shipped tree spells one, and it differs from the source', () => {
    const shipped = parseReleaseSource(
      readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ccd', 'ccrc'), 'utf8'));
    expect(shipped).not.toBeNull();
    expect(shipped!.alsoRepo).toBeDefined();
    expect(shipped!.alsoRepo).not.toBe(shipped!.repo);
  });
  // Review 4790 F6: the server reads the installed tree through
  // `readReleaseSource`, so the other name must survive that read, not only
  // `parseReleaseSource`; and the env override names one repository only.
  it('readReleaseSource carries the other name from an installed tree, and none from the env override', () => {
    const p = path.join(mkTmp('release-source-also-'), 'ccrc');
    writeFileSync(p, tree(`CCRC_RELEASE_ALSO_REPO="${NEW}"\n`));
    expect(readReleaseSource({}, p)).toEqual({ ok: true, owner: OWNER, repo: OLD, alsoRepo: NEW, from: 'tree' });
    const env = { CCRC_RELEASE_OWNER: 'fork-owner', CCRC_RELEASE_REPO: 'fork-repo' };
    const viaEnv = readReleaseSource(env, p);
    expect(viaEnv).toEqual({ ok: true, owner: 'fork-owner', repo: 'fork-repo', from: 'env' });
    expect(viaEnv.ok && 'alsoRepo' in viaEnv).toBe(false);
  });
});

describe('the catalogue poller across a rename (wave 308, ruling B)', () => {
  type Answer = { status: number; body?: unknown; headers?: Record<string, string> };
  let server: Server;
  let base: string;
  /** Every request the fixture saw, in order. */
  let seen: string[];
  /** Each request's `if-none-match`, in the same order as `seen`. */
  let conditional: (string | undefined)[];
  /** Answers by URL path; a name that `moved` answers every path with a 301. */
  let moved: Set<string>;
  let latest: Map<string, Answer>;
  let listing: Map<string, Answer>;
  let tags: Map<string, Answer>;
  /** What a non-redirect name answers for anything else (a 403, a 500 ...). */
  let override: Map<string, Answer>;

  beforeEach(async () => {
    seen = [];
    conditional = [];
    moved = new Set();
    latest = new Map();
    listing = new Map();
    tags = new Map();
    override = new Map();
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const url = req.url ?? '';
      seen.push(url);
      const inm = req.headers['if-none-match'];
      conditional.push(Array.isArray(inm) ? inm.join(',') : inm);
      const m = /^\/repos\/([^/]+)\/([^/]+)\/(.*)$/.exec(url);
      const name = m?.[2] ?? '';
      const send = (a: Answer): void => {
        res.writeHead(a.status, { 'content-type': 'application/json', ...(a.headers ?? {}) });
        res.end(a.body === undefined ? '' : JSON.stringify(a.body));
      };
      if (moved.has(name)) { send({ status: 301, headers: { location: `${base}/repositories/4242/${m?.[3] ?? ''}` } }); return; }
      const o = override.get(name);
      if (o !== undefined) { send(o); return; }
      const rest = m?.[3] ?? '';
      if (rest === 'releases/latest') { send(latest.get(name) ?? { status: 404 }); return; }
      if (rest.startsWith('releases/tags/')) { send(tags.get(name) ?? { status: 500 }); return; }
      if (rest.startsWith('releases?')) { send(listing.get(name) ?? { status: 500 }); return; }
      send({ status: 404 });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((r) => { server.close(() => r()); });
    vi.restoreAllMocks();
  });

  function store(): { store: CoordStore; port: CatalogueStore } {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('update-catalogue-rename-'), 'coord.db')));
    return {
      store: s,
      port: {
        applyReleaseListing: (l, now, coverage, keepTags = [], withdrawTag = null) => s.applyReleaseListing(l, now, coverage, keepTags, withdrawTag),
        newestUnyankedStable: () => s.newestUnyankedStable(),
      },
    };
  }
  function poller(port: CatalogueStore, source: ReleaseSourceRead): CataloguePoller {
    return createCataloguePoller({ source, apiUrl: base, store: port, elapsedMs: () => 0 });
  }
  const BOTH: ReleaseSourceRead = { ok: true, owner: OWNER, repo: OLD, alsoRepo: NEW, from: 'tree' };
  const names = (): string[] => seen.map((u) => /^\/repos\/[^/]+\/([^/]+)\//.exec(u)?.[1] ?? u);
  const listed = (name: string, tag = 'v0.0.1'): void => {
    listing.set(name, { status: 200, body: [rel(tag, '2026-09-01T00:00:00Z')] });
  };

  it('control: before the rename the source answers and the other name is never asked', async () => {
    const { port } = store();
    listed(OLD);
    expect(await poller(port, BOTH).poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
    expect(names()).toEqual([OLD, OLD]);
  });

  it('a 301 on the source is answered by the other name\'s listing in the same poll, and the poll reads fresh', async () => {
    const { store: s, port } = store();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    moved.add(OLD);
    listed(NEW, 'v0.0.7');
    expect(await poller(port, BOTH).poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
    expect(names()).toEqual([OLD, NEW, NEW]);
    expect(seen[1]).toBe(`/repos/${OWNER}/${NEW}/releases/latest`);
    expect(seen[2]).toBe(`/repos/${OWNER}/${NEW}/releases?per_page=${RELEASES_PER_PAGE}`);
    expect(s.releases().map((r) => r.tag)).toEqual(['v0.0.7']);
  });

  it('from then on the other name is asked first: a later poll never pays for the redirect again', async () => {
    const { port } = store();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    moved.add(OLD);
    listed(NEW);
    const p = poller(port, BOTH);
    await p.poll(1000);
    seen = [];
    expect(await p.poll(2000)).toEqual({ lastOkAt: 2000, lastError: null });
    // Its latest probe and listing (and the ordinary moved-away check, since
    // the listed stable release is not what /latest answers here), every one
    // under the new name.
    expect(names().slice(0, 1)).toEqual([NEW]);
    expect(names().length).toBeGreaterThanOrEqual(2);
    expect(names().every((n) => n === NEW), names().join(' ')).toBe(true);
  });

  it('any other status is not retried: a 403, a 404 on the listing and a 500 are answered by the source alone', async () => {
    for (const status of [403, 404, 500]) {
      seen = [];
      const { port } = store();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      override.set(OLD, { status });
      listed(NEW);
      const state = await poller(port, BOTH).poll(1000);
      expect(state.lastOkAt, `status ${status}`).toBeNull();
      expect(names(), `status ${status}`).toEqual([OLD, OLD]);
      override.clear();
    }
  });

  it('with no other name, a 301 is the redirect failure it always was, and nothing else is asked', async () => {
    const { port } = store();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    moved.add(OLD);
    listed(NEW);
    const one: ReleaseSourceRead = { ok: true, owner: OWNER, repo: OLD, from: 'tree' };
    const state = await poller(port, one).poll(1000);
    expect(state.lastError).toEqual({ at: 1000, reason: 'redirect' });
    expect(names()).toEqual([OLD, OLD]);
  });

  it('a third name is never asked, and a redirect\'s Location is never fetched, even when both names have moved', async () => {
    const { port } = store();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    moved.add(OLD);
    moved.add(NEW);
    const p = poller(port, BOTH);
    for (let i = 0; i < 3; i += 1) {
      const before = seen.length;
      const state = await p.poll(1000 + i);
      expect(state.lastError?.reason).toBe('redirect');
      // Only a poll's first request is ever sent again: never a loop.
      expect(seen.length - before, seen.slice(before).join('\n')).toBeLessThanOrEqual(CATALOGUE_MAX_REQUESTS_PER_POLL);
    }
    expect(seen.every((u) => u.startsWith(`/repos/${OWNER}/${OLD}/`) || u.startsWith(`/repos/${OWNER}/${NEW}/`)), seen.join('\n')).toBe(true);
    expect(seen.some((u) => u.startsWith('/repositories/'))).toBe(false);
  });

  it('the poll that switches names stays inside the per-poll budget: its moved-away check waits for the next poll', async () => {
    const { store: s, port } = store();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Before the rename: a stable K the latest probe confirms.
    latest.set(OLD, { status: 200, body: rel('v0.0.1', '2026-09-01T00:00:00Z') });
    listed(OLD);
    const p = poller(port, BOTH);
    expect(await p.poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
    expect(s.newestUnyankedStable()).toBe('v0.0.1');
    // The rename, and K withdrawn on the new name: /latest answers 404, which
    // would send the moved-away check, a third request beside the retry.
    seen = [];
    moved.add(OLD);
    listed(NEW);
    tags.set(NEW, { status: 404 });
    await p.poll(2000);
    expect(seen.length).toBeLessThanOrEqual(CATALOGUE_MAX_REQUESTS_PER_POLL);
    expect(names()).toEqual([OLD, NEW, NEW]);
    expect(seen.some((u) => u.includes('/releases/tags/'))).toBe(false);
    // The next poll asks the new name only, and makes the deferred check.
    seen = [];
    await p.poll(3000);
    expect(seen.length).toBeLessThanOrEqual(CATALOGUE_MAX_REQUESTS_PER_POLL);
    expect(names().every((n) => n === NEW)).toBe(true);
    expect(seen.some((u) => u === `/repos/${OWNER}/${NEW}/releases/tags/v0.0.1`)).toBe(true);
  });

  // Review 4790 F3: before the rename the other name is not the repository's
  // (no such repository, a 404). One stray 3xx on the source, from a mirror or
  // a proxy, must cost that one poll and no more: the next poll asks the
  // source again, reads fresh, and the stable release it knew is not withdrawn.
  it('a stray redirect whose other name answers 404 switches nothing: the next poll asks the source again and K stands', async () => {
    const { store: s, port } = store();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    latest.set(OLD, { status: 200, body: rel('v0.0.1', '2026-09-01T00:00:00Z') });
    listed(OLD);
    const p = poller(port, BOTH);
    expect(await p.poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
    // One poll behind a stray 3xx; the other name does not exist yet.
    seen = [];
    moved.add(OLD);
    override.set(NEW, { status: 404 });
    await p.poll(2000);
    expect(names()).toEqual([OLD, NEW, NEW]);
    expect(warn.mock.calls.flat().join('\n')).toMatch(/later polls only once new-name answers 200, or 304 to a conditional request/);
    expect(warn.mock.calls.flat().join('\n')).not.toMatch(/from now on/);
    // The 3xx is gone: the source answers again, and is asked first.
    seen = [];
    moved.delete(OLD);
    expect(await p.poll(3000)).toEqual({ lastOkAt: 3000, lastError: null });
    expect(names().every((n) => n === OLD), names().join(' ')).toBe(true);
    expect(s.newestUnyankedStable()).toBe('v0.0.1');
  });

  // Review 4803 F2: a 304 commits only when it answers a conditional request,
  // one that carried the etag a 200 under the source gave the poll before.
  it('a 304 to a conditional request under the other name commits the switch as a 200 does', async () => {
    const { port } = store();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Review 4840 A1: the two endpoints hold DIFFERENT etags, so a commit
    // condition that compares the request's etag with the listing's, or reads
    // the listing's in place of `/latest`'s, is told apart from the real one.
    const ETAG = '"latest-etag-before-the-rename"';
    const LISTING_ETAG = '"listing-etag-before-the-rename"';
    latest.set(OLD, { status: 200, body: rel('v0.0.1', '2026-09-01T00:00:00Z'), headers: { etag: ETAG } });
    listing.set(OLD, { status: 200, body: [rel('v0.0.1', '2026-09-01T00:00:00Z')], headers: { etag: LISTING_ETAG } });
    const p = poller(port, BOTH);
    expect(await p.poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
    // The rename: the source redirects, and the new name answers the same
    // conditional request 304 (nothing changed but the name). Its listing
    // answers a 500, so only the retry's 304 can commit the switch.
    seen = [];
    conditional = [];
    moved.add(OLD);
    latest.set(NEW, { status: 304 });
    listing.set(NEW, { status: 500 });
    await p.poll(2000);
    expect(names().slice(0, 2)).toEqual([OLD, NEW]);
    expect(conditional[1], 'non-vacuity: the retry carried the /latest etag').toBe(ETAG);
    expect(conditional[2], 'non-vacuity: the listing carried its own, a different one').toBe(LISTING_ETAG);
    seen = [];
    await p.poll(3000);
    expect(names()[0]).toBe(NEW);
    expect(names()).not.toContain(OLD);
  });

  it('an unsolicited 304 under the other name (no etag was sent) commits nothing: the next poll asks the source', async () => {
    const { port } = store();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    moved.add(OLD);
    // Review 4840 F1: the unsolicited 304 carries an etag header, as a real
    // 304 repeats the ETag, so a commit condition that also read the ANSWER's
    // etag would commit here (the request carried none).
    override.set(NEW, { status: 304, headers: { etag: '"unsolicited"' } });
    const p = poller(port, BOTH);
    await p.poll(1000);
    expect(names().slice(0, 2)).toEqual([OLD, NEW]);
    expect(conditional.every((e) => e === undefined), 'non-vacuity: nothing was conditional').toBe(true);
    seen = [];
    moved.delete(OLD);
    override.delete(NEW);
    listed(OLD);
    await p.poll(2000);
    expect(names()[0]).toBe(OLD);
    expect(names()).not.toContain(NEW);
  });

  // Review 4814 F2: the commit condition reads the etag of THE REQUEST it
  // answers (`etagIn`), not another endpoint's. The two cases below give the
  // poller a `/latest` etag and no listing etag, so the two variables differ
  // at every request of the poll; a commit condition that read the wrong one
  // (the listing's etag for the retry, the `/latest` etag for the listing's
  // request) passes every case above, where the etags are equal or all null.
  describe('the commit condition reads the etag of the request it answers (review 4814 F2)', () => {
    const ETAG = '"latest-etag-before-the-rename"';
    /** Poll 1 under the source: `/latest` carries an etag, the listing none. */
    async function pollOnceWithLatestEtagOnly(p: CataloguePoller): Promise<void> {
      latest.set(OLD, { status: 200, body: rel('v0.0.1', '2026-09-01T00:00:00Z'), headers: { etag: ETAG } });
      listed(OLD);
      expect(await p.poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
      seen = [];
      conditional = [];
      moved.add(OLD);
    }

    it('(i) the retry carries the `/latest` etag and its 304 commits, though the listing has no etag', async () => {
      const { port } = store();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const p = poller(port, BOTH);
      await pollOnceWithLatestEtagOnly(p);
      // The new name answers the retry 304 and its listing not at all (a 500),
      // so only the retry can commit the switch.
      latest.set(NEW, { status: 304 });
      await p.poll(2000);
      expect(names()).toEqual([OLD, NEW, NEW]);
      expect(conditional[1], 'non-vacuity: the retry carried the /latest etag').toBe(ETAG);
      expect(conditional[2], 'non-vacuity: the listing carried none').toBeUndefined();
      seen = [];
      await p.poll(3000);
      expect(names()[0]).toBe(NEW);
      expect(names()).not.toContain(OLD);
    });

    it('(ii) the listing\'s unsolicited 304 commits nothing, though `/latest` still holds an etag', async () => {
      const { port } = store();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const p = poller(port, BOTH);
      await pollOnceWithLatestEtagOnly(p);
      // The retry answers a 500 (it commits nothing and clears no etag); the
      // listing is asked with no etag and answers 304, which proves nothing.
      latest.set(NEW, { status: 500 });
      listing.set(NEW, { status: 304 });
      await p.poll(2000);
      expect(names()).toEqual([OLD, NEW, NEW]);
      expect(conditional[1], 'non-vacuity: the retry still carried the /latest etag').toBe(ETAG);
      expect(conditional[2], 'non-vacuity: the listing carried none').toBeUndefined();
      seen = [];
      moved.delete(OLD);
      latest.delete(NEW);
      listing.delete(NEW);
      listed(OLD);
      await p.poll(3000);
      expect(names()[0]).toBe(OLD);
      expect(names()).not.toContain(NEW);
    });
  });

  // Review 4830 F1: the mirror state. The LISTING holds an etag and `/latest`
  // none, so the retry is unconditional and the listing's request is the
  // conditional one. The helper below builds that state with a `/latest` that
  // answers 200 with no etag header (which leaves no `/latest` etag held) and
  // a listing that answers 200 with one. A 304 commits only to the request
  // that carried the etag, so here the listing's 304 is the one that commits,
  // and the retry's unsolicited 304 alone commits nothing.
  describe('the listing alone holds an etag (review 4830 F1)', () => {
    const ETAG = '"listing-etag-before-the-rename"';
    /** Poll 1 under the source: the listing carries an etag, `/latest` none. */
    async function pollOnceWithListingEtagOnly(p: CataloguePoller): Promise<void> {
      latest.set(OLD, { status: 200, body: rel('v0.0.1', '2026-09-01T00:00:00Z') });
      listing.set(OLD, { status: 200, body: [rel('v0.0.1', '2026-09-01T00:00:00Z')], headers: { etag: ETAG } });
      expect(await p.poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
      seen = [];
      conditional = [];
      moved.add(OLD);
    }

    it('(iii) the retry sends no etag, the listing sends it, and the listing\'s 304 commits the switch', async () => {
      const { port } = store();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const p = poller(port, BOTH);
      await pollOnceWithListingEtagOnly(p);
      // `/latest` under the new name answers a 500 (it commits nothing); the
      // listing answers the conditional request 304.
      latest.set(NEW, { status: 500 });
      listing.set(NEW, { status: 304 });
      await p.poll(2000);
      expect(names()).toEqual([OLD, NEW, NEW]);
      expect(conditional[1], 'non-vacuity: the retry carried no etag').toBeUndefined();
      expect(conditional[2], 'non-vacuity: the listing carried its etag').toBe(ETAG);
      seen = [];
      await p.poll(3000);
      expect(names()[0]).toBe(NEW);
      expect(names()).not.toContain(OLD);
    });

    it('(iii) with the listing failing, the retry\'s unsolicited 304 stands alone and commits nothing', async () => {
      const { port } = store();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const p = poller(port, BOTH);
      await pollOnceWithListingEtagOnly(p);
      // The retry's 304 answers a request with no etag; the listing, asked
      // with its etag, answers a 500, so nothing in the poll can commit.
      latest.set(NEW, { status: 304 });
      listing.set(NEW, { status: 500 });
      await p.poll(2000);
      expect(names()).toEqual([OLD, NEW, NEW]);
      expect(conditional[1], 'non-vacuity: the retry carried no etag').toBeUndefined();
      expect(conditional[2], 'non-vacuity: the listing carried its etag').toBe(ETAG);
      seen = [];
      moved.delete(OLD);
      latest.delete(NEW);
      listing.delete(NEW);
      listed(OLD);
      await p.poll(3000);
      expect(names()[0]).toBe(OLD);
      expect(names()).not.toContain(NEW);
    });
  });

  // Review 4790 F8: a redirect on a later request of a poll is not retried
  // (the budget), switches nothing (F3), and says so in a line.
  it('a redirect on a later request of a poll is reported and switches nothing', async () => {
    const { port } = store();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    latest.set(OLD, { status: 200, body: rel('v0.0.1', '2026-09-01T00:00:00Z') });
    listing.set(OLD, { status: 301, headers: { location: 'http://127.0.0.1:1/elsewhere' } });
    listed(NEW);
    const p = poller(port, BOTH);
    const state = await p.poll(1000);
    expect(state.lastError?.reason).toBe('redirect');
    expect(names()).toEqual([OLD, OLD]);
    expect(warn.mock.calls.flat().join('\n')).toMatch(/old-name answered a later request of this poll with a redirect/);
    seen = [];
    listed(OLD);
    await p.poll(2000);
    expect(names()[0]).toBe(OLD);
    expect(names()).not.toContain(NEW);
  });

  it('after the flip (the new name is the source, the old one the other name) nothing redirects and the old name is never asked', async () => {
    const { port } = store();
    listed(NEW);
    const flipped: ReleaseSourceRead = { ok: true, owner: OWNER, repo: NEW, alsoRepo: OLD, from: 'tree' };
    expect(await poller(port, flipped).poll(1000)).toEqual({ lastOkAt: 1000, lastError: null });
    expect(names()).toEqual([NEW, NEW]);
  });
});
