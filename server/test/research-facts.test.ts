// Overlord W2r PR 3, Task 5 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §3.9 C91, C93; D-9352,
// D-9353): the research checks' facts, measured from fixture sources. A source that throws makes its whole list unmeasured, never
// a partial list that looks complete. Neutral names only.
import { homedir, hostname, userInfo } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SecretMasker } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import {
  consoleHostsOf, fleetBoxNamesOf, fleetNamesOf, programmeSlugsOf, researchFactsOf, serverResearchSourcesOf, type ResearchFactSources,
} from '../src/coord/researchFacts.js';
import { researchQuestionVerdict } from '../src/coord/researchQuestion.js';
import * as facts from '../src/coord/researchFacts.js';
import * as protocol from '../../shared/agent-protocol.js';
import { BOX_NAMES_CASES, FACTS_CASES } from './researchCases.js';

removeTmpFixturesEachTest();

const SOURCES: ResearchFactSources = {
  listing: () => ({ sessions: [{
    id: 'lane-a-project-a', wrapper: 'lane-a', home: '/home/operatorx/.lane-a', project: 'project-a', workdir: '/home/operatorx/work/project-a',
    workspace: 'project-a-quiet-mesa', branch: 'ws/quiet-mesa',
  }] }),
  programmes: () => ['quiet-harbour'],
  accounts: () => ['lanealpha'],
  own: () => ({ host: 'box-west', user: 'svcuser', home: '/home/svcuser' }),
  console: () => ({ origin: 'https://console-a.example', rpId: 'console-a.example' }),
  nameList: () => ({ state: 'none' }),
  maskText: (t) => t.replace(/sk-fixture-secret|eyJfixture/g, '[masked]'),
  repos: () => new Map([['project-a', { state: 'named', slug: 'acmecorp/widgetry' }]]),
  fleetBox: () => ({ host: 'box-east', addresses: [[192, 0, 2, 9].join('.')] }),
};
/** The two sources W2r PR 4 added, as `serverResearchSourcesOf` takes them. */
const PR4_READS = { repos: SOURCES.repos, fleetBox: SOURCES.fleetBox };
const names =(f: ReturnType<typeof fleetNamesOf>): string[] => (f === 'unmeasured' ? ['unmeasured'] : f.map((n) => `${n.kind}:${n.name}`));

describe('fleetNamesOf: what the server holds', () => {
  it('every session\'s names, the programmes, the accounts, the server\'s own and the console\'s', () => {
    expect(names(fleetNamesOf(SOURCES))).toEqual([
      'session:lane-a-project-a', 'project:project-a', 'project:project-a-quiet-mesa', 'branch:ws/quiet-mesa', 'account:lane-a',
      'home:/home/operatorx/.lane-a', 'user:operatorx', 'home:/home/operatorx/work/project-a', 'user:operatorx',
      'programme:quiet-harbour', 'account:lanealpha', 'host:box-west', 'user:svcuser', 'home:/home/svcuser', 'user:svcuser',
      'console:console-a.example', 'remote-owner:acmecorp', 'remote-repository:widgetry', 'host:box-east',
    ]);
  });

  it('any source that throws, or no listing yet, makes the whole list unmeasured, never partial', () => {
    expect(fleetNamesOf({ ...SOURCES, listing: () => null })).toBe('unmeasured');
    for (const k of ['listing', 'programmes', 'accounts', 'own', 'console', 'repos', 'fleetBox'] as const) {
      expect(fleetNamesOf({ ...SOURCES, [k]: () => { throw new Error('down'); } }), k).toBe('unmeasured');
    }
    expect(fleetNamesOf({ ...SOURCES, console: () => ({ origin: 'not a url', rpId: null }) })).toBe('unmeasured');
  });

  it('an absent workspace or branch names nothing, and the list still measures', () => {
    const one = { ...SOURCES.listing()!.sessions[0]!, workspace: null, branch: null };
    const f = fleetNamesOf({ ...SOURCES, listing: () => ({ sessions: [one] }) });
    expect(names(f).some((n) => n.startsWith('branch:'))).toBe(false);
    expect(f).not.toBe('unmeasured');
  });
});

describe('fleetNamesOf: the remotes and the fleet box (W2r PR 4, D-9353, ruling 6)', () => {
  const two = { sessions: [SOURCES.listing()!.sessions[0]!, { ...SOURCES.listing()!.sessions[0]!, id: 'lane-a-project-b', project: 'project-b' }] };
  const repos = (cells: [string, unknown][]) => () => new Map(cells) as ReturnType<ResearchFactSources['repos']>;

  it('a named cell gives its owner and repository; an absent one names nothing and still measures', () => {
    const f = fleetNamesOf({ ...SOURCES, listing: () => two,
      repos: repos([['project-a', { state: 'named', slug: 'acmecorp/widgetry' }], ['project-b', { state: 'absent' }]]) });
    expect(names(f).filter((n) => n.startsWith('remote-'))).toEqual(['remote-owner:acmecorp', 'remote-repository:widgetry']);
    const none = fleetNamesOf({ ...SOURCES, repos: repos([['project-a', { state: 'absent' }]]) });
    expect(none).not.toBe('unmeasured');
    expect(names(none).some((n) => n.startsWith('remote-'))).toBe(false);
  });

  it('an unmeasured cell, a listed project with no cell, no cells yet, or a slug that does not read: the whole list unmeasured', () => {
    expect(fleetNamesOf({ ...SOURCES, repos: repos([['project-a', { state: 'unmeasured' }]]) })).toBe('unmeasured');
    expect(fleetNamesOf({ ...SOURCES, listing: () => two, repos: repos([['project-a', { state: 'absent' }]]) })).toBe('unmeasured');
    expect(fleetNamesOf({ ...SOURCES, repos: () => null })).toBe('unmeasured');
    for (const slug of ['acmecorp', 'acmecorp/', '/widgetry', 'a/b/c']) {
      expect(fleetNamesOf({ ...SOURCES, repos: repos([['project-a', { state: 'named', slug }]]) }), slug).toBe('unmeasured');
    }
  });

  it('a cell of a project nobody lists is not read', () => {
    const f = fleetNamesOf({ ...SOURCES, repos: repos([['project-a', { state: 'absent' }], ['project-z', { state: 'unmeasured' }]]) });
    expect(f).not.toBe('unmeasured');
  });

  it('the fleet box\'s host name is a fleet name; none adds nothing; unmeasured makes the list unmeasured', () => {
    expect(names(fleetNamesOf(SOURCES))).toContain('host:box-east');
    const local = fleetNamesOf({ ...SOURCES, fleetBox: () => 'none' });
    expect(names(local)).not.toContain('host:box-east');
    expect(local).not.toBe('unmeasured');
    expect(fleetNamesOf({ ...SOURCES, fleetBox: () => 'unmeasured' })).toBe('unmeasured');
  });

  it('fleetBoxNamesOf: local mode is none; remote reads the last ready\'s names, and anything else is unmeasured', () => {
    const box = { host: 'box-east', addresses: [] };
    expect(fleetBoxNamesOf('local', undefined)).toBe('none');
    expect(fleetBoxNamesOf('local', { boxNames: { kind: 'unmeasured' } })).toBe('none');
    expect(fleetBoxNamesOf('remote', { boxNames: { kind: 'names', names: box } })).toEqual(box);
    for (const boxNames of [undefined, { kind: 'absent' }, { kind: 'malformed' }, { kind: 'unmeasured' }] as const) {
      expect(fleetBoxNamesOf('remote', { boxNames }), String(boxNames?.kind)).toBe('unmeasured');
    }
    expect(fleetBoxNamesOf('remote', undefined)).toBe('unmeasured');
  });

  it('wired to the question\'s check: a remote owner and the fleet box\'s host refuse; the shadow ask refuses while either is unmeasured', () => {
    const storage = { text: false, seeds: [] };
    const facts = { ...researchFactsOf(SOURCES), storage };
    for (const ask of ['Who maintains widgetry these days?', 'Is box-east listed anywhere?']) {
      expect(researchQuestionVerdict({ ask, fields: [{ name: 'who', type: 'text' }] }, facts), ask).toMatchObject({ verdict: 'egress-refused', check: 'fleet-name' });
    }
    const plain = { ask: 'What is the latest zlib release?', fields: [{ name: 'latest', type: 'version' }] };
    for (const over of [{ fleetBox: () => 'unmeasured' as const }, { repos: () => null }]) {
      expect(researchQuestionVerdict(plain, { ...researchFactsOf({ ...SOURCES, ...over }), storage })).toMatchObject({ check: 'fleet-names-unmeasured' });
    }
  });
});

describe('the shared fact cases and the ready field\'s reader (W2r PR 4; run by the mutant sets too)', () => {
  for (const c of FACTS_CASES) it(c.name, () => c.run(facts));
  for (const c of BOX_NAMES_CASES) it(c.name, () => c.run(protocol));
});

describe('consoleHostsOf', () => {
  it('the origin\'s host and the relying-party name, once each; none when never exposed; unmeasured when the origin does not parse', () => {
    expect(consoleHostsOf({ origin: 'https://console-a.example:8443', rpId: 'console-a.example' })).toEqual(['console-a.example']);
    expect(consoleHostsOf({ origin: 'https://console-a.example', rpId: 'example' })).toEqual(['console-a.example', 'example']);
    expect(consoleHostsOf({ origin: null, rpId: null })).toEqual([]);
    expect(consoleHostsOf({ origin: '::', rpId: null })).toBe('unmeasured');
  });
});

describe('researchFactsOf: the checks\' facts', () => {
  it('the blocklist, the public repositories and the overlord-only entries are measured empty (D-9352)', () => {
    const f = researchFactsOf(SOURCES);
    expect(f.blocklist).toEqual([]);
    expect(f.publicRepositories).toEqual([]);
    expect(f.overlordOnly).toEqual([]);
    expect(f.consoleHosts).toEqual(['console-a.example']);
    expect(f.privateNames).toEqual({ state: 'none' });
  });

  it('the mask changes on the masker or an egress shape', () => {
    const f = researchFactsOf(SOURCES);
    expect(f.maskChanges('plain words')).toBe(false);
    expect(f.maskChanges('sk-fixture-secret')).toBe(true);
    expect(f.maskChanges('eyJfixture')).toBe(true);
  });

  it('a name list that cannot be read is unreadable, and a console that does not parse is unmeasured', () => {
    const f = researchFactsOf({ ...SOURCES, nameList: () => { throw new Error('down'); }, console: () => ({ origin: '::', rpId: null }) });
    expect(f.privateNames).toEqual({ state: 'unreadable' });
    expect(f.consoleHosts).toBe('unmeasured');
    expect(f.fleetNames).toBe('unmeasured');
  });

  it('wired to the question\'s check: a fleet name refuses, and an unmeasured list refuses every question', () => {
    const storage = { text: false, seeds: [] };
    const facts = { ...researchFactsOf(SOURCES), storage };
    const q = { ask: 'When does quiet-harbour ship its next release?', fields: [{ name: 'when', type: 'date' }] };
    expect(researchQuestionVerdict(q, facts)).toMatchObject({ verdict: 'egress-refused', check: 'fleet-name' });
    const plain = { ask: 'What is the latest zlib release?', fields: [{ name: 'latest', type: 'version' }] };
    expect(researchQuestionVerdict(plain, facts)).toMatchObject({ verdict: 'ok' });
    const unmeasured = { ...researchFactsOf({ ...SOURCES, listing: () => null }), storage };
    expect(researchQuestionVerdict(plain, unmeasured)).toMatchObject({ check: 'fleet-names-unmeasured' });
  });
});

describe('programmeSlugsOf: the programmes the coordination store holds, through its own programs()', () => {
  it('each programme\'s slug, as the store answers them; no store is a throw, so the list is unmeasured, never empty', () => {
    const store = { programs: () => [
      { slug: 'amber-field', title: 'A', state: 'active' as const }, { slug: 'quiet-harbour', title: 'Q', state: 'active' as const },
    ] };
    expect(programmeSlugsOf(store)).toEqual(['amber-field', 'quiet-harbour']);
    expect(() => programmeSlugsOf(undefined)).toThrow(/no coordination store/);
    const s = serverResearchSourcesOf({
      listing: SOURCES.listing, coord: () => undefined, accounts: SOURCES.accounts,
      console: () => ({ origin: '', rpId: '' }), nameList: SOURCES.nameList, maskText: SOURCES.maskText, ...PR4_READS,
    });
    expect(fleetNamesOf(s)).toBe('unmeasured');
  });
});

describe('serverResearchSourcesOf: the composition root\'s reads, as the facts\' sources', () => {
  const reads = (console: { origin: string; rpId: string }) => serverResearchSourcesOf({
    listing: SOURCES.listing, coord: () => undefined, accounts: SOURCES.accounts,
    console: () => console, nameList: SOURCES.nameList, maskText: SOURCES.maskText, ...PR4_READS,
  });
  it('the server\'s own names come from this process', () => {
    expect(reads({ origin: '', rpId: '' }).own()).toEqual({ host: hostname(), user: userInfo().username, home: homedir() });
  });
  it('an empty origin or relying-party name is a server never exposed (null), a configured one passes through', () => {
    expect(reads({ origin: '', rpId: '' }).console()).toEqual({ origin: null, rpId: null });
    expect(reads({ origin: 'https://console-a.example', rpId: 'console-a.example' }).console())
      .toEqual({ origin: 'https://console-a.example', rpId: 'console-a.example' });
    expect(consoleHostsOf(reads({ origin: '', rpId: '' }).console())).toEqual([]);
  });
  it('the stored masker and the refusal check see the same credential and egress shapes', () => {
    const s = reads({ origin: '', rpId: '' });
    const f = researchFactsOf(s);
    for (const text of ['eyJfixture', 'see https://someone:opaque-url-unit@registry-a.example/pkg']) {
      expect(s.maskText(text)).not.toBe(text);
      expect(f.maskChanges(text)).toBe(true);
    }
    const plain = 'What is the latest zlib release?';
    expect(s.maskText(plain)).toBe(plain);
    expect(f.maskChanges(plain)).toBe(false);
  });
  it('masks a whole registered secret before the egress profile can leave its short tail', () => {
    const db = openCoordDb(path.join(mkTmp('ccrc-research-mask-'), 'coord.db'));
    const masker = new SecretMasker({ db, token: () => 'a'.repeat(64) });
    const tail = '7Ui9Op1As2Df4Gh6Jk8Lz0X';
    const secret = `Az7By6Cx5Dw4Ev3Fu2Gt1Hs0Jr9Kq8Lp7Mn6Po5Qi/${tail}`;
    try {
      expect(masker.ingestSecret('fixture-slot', secret)).toBe('masked');
      const sources = serverResearchSourcesOf({
        listing: SOURCES.listing, coord: () => undefined, accounts: SOURCES.accounts,
        console: () => ({ origin: '', rpId: '' }), nameList: SOURCES.nameList, maskText: (text) => masker.maskText(text), ...PR4_READS,
      });
      expect(researchFactsOf(sources).maskChanges(secret)).toBe(true);
      expect(sources.maskText(secret)).not.toContain(tail);
      expect(sources.maskText(secret)).not.toContain(secret.split('/')[0]);

      // Conversely, masking a registered run must not erase the egress cue for another value.
      const marker = 'Az7By6Cx5Dw4Ev3Fu2Gt1/Authorization';
      expect(masker.ingestSecret('fixture-header', marker)).toBe('masked');
      const header = `${marker}: opaque-header-unit`;
      expect(sources.maskText(header)).not.toContain('opaque-header-unit');
    } finally {
      masker.close();
      db.close();
    }
  });

  it('the reads it was handed are the ones it answers', () => {
    const s = reads({ origin: '', rpId: '' });
    expect(s.repos()).toEqual(SOURCES.repos());
    expect(s.fleetBox()).toEqual(SOURCES.fleetBox());
    expect(s.accounts()).toEqual(['lanealpha']);
    expect(s.nameList()).toEqual({ state: 'none' });
    expect(s.maskText('a eyJfixture b')).toBe('a [masked] b');
  });
});
