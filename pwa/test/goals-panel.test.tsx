// Programme ledgers, PL5b phase A: the Goals panel (spec section 4, D3). Props only: it takes a `GoalsView` and the
// programme's home project and draws "In short" with its date, the deep link to the pinned spec, and the dated list
// "Changed since approval". The link is built through `docsPageUrl(docsLocation(...))` and only from a path that
// passes `isSpecPath` in a project that passes the project grammar (plan Review Focus 5, PWA side): an unchecked
// path never becomes a link. Placeholders only: programme `prog-a`, project `project-a`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { GoalsView, Ratification } from '../../shared/ledgers';
import { docsPageUrl } from '../../shared/docs';
import { docsLocation } from '../src/docs/docsLinks';
import { GoalsPanel } from '../src/ledgers/GoalsPanel';
import { ProgrammeGoals } from '../src/ledgers/ProgrammeGoals';
import type { GoalsFigures } from '../src/ledgers/WorkMapTab';
import type { DoneWhenSource } from '../src/ledgers/workRead';
import { STORED_DONE_WHEN_NOTE } from '../src/ledgers/workTreeWords';

const SPEC = 'docs/superpowers/specs/2026-10-31-prog-a-design.md';
const DAY = 24 * 3600 * 1000;
const T0 = Date.UTC(2026, 10, 1, 9, 30); // 2026-11-01

const goals = (over: Partial<GoalsView> = {}): GoalsView => ({
  program: 'prog-a', specPath: SPEC, inShort: 'A console view of what the programme is building.',
  inShortAt: T0, modifications: [], ...over,
});

const mod = (id: number, over: Partial<GoalsView['modifications'][number]> = {}): GoalsView['modifications'][number] => ({
  id, at: T0 + id * DAY, text: `change ${id}`, ruling: null, itemId: null, pr: null, merged: true, ...over,
});

/** The URL the plan's Interfaces block builds for a pinned spec in a home project. */
const deepLink = (project: string, specPath: string): string => docsPageUrl(docsLocation(
  { kind: 'project', project, ref: null },
  { kind: 'path', section: 'specs', path: specPath.slice('docs/superpowers/specs/'.length), dirSlash: false },
));

beforeEach(() => { history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); });

describe('Goals: In short', () => {
  it('shows the current In short and its date', () => {
    render(<GoalsPanel goals={goals()} homeProject="project-a" />);
    expect(screen.getByText('In short')).toBeTruthy();
    expect(screen.getByText('A console view of what the programme is building.')).toBeTruthy();
    expect(screen.getByText('As of 2026-11-01')).toBeTruthy();
  });

  it('says no spec is pinned yet when the programme has no In short, and draws no date', () => {
    render(<GoalsPanel goals={goals({ specPath: null, inShort: null, inShortAt: null })} homeProject="project-a" />);
    expect(screen.getByText('No spec is pinned yet.')).toBeTruthy();
    expect(screen.queryByText(/As of/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Goals: the spec link', () => {
  it('Open the spec in Docs links to the deep-link URL for the pinned path in the home project', () => {
    render(<GoalsPanel goals={goals()} homeProject="project-a" />);
    const link = screen.getByRole('link', { name: 'Open the spec in Docs' });
    expect(link.getAttribute('href')).toBe(deepLink('project-a', SPEC));
    expect(link.getAttribute('href')).toBe('/docs/project-a/specs/2026-10-31-prog-a-design.md');
  });

  it('a plain click moves within the app, a modified one is left to the browser', () => {
    render(<GoalsPanel goals={goals()} homeProject="project-a" />);
    const link = screen.getByRole('link', { name: 'Open the spec in Docs' });
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true); // not prevented
    expect(location.pathname).toBe('/');
    expect(fireEvent.click(link)).toBe(false); // prevented: the app navigates itself
    expect(location.pathname).toBe('/docs/project-a/specs/2026-10-31-prog-a-design.md');
  });

  it.each([
    ['a plans path', 'docs/superpowers/plans/x.md'],
    ['a parent hop', 'docs/superpowers/specs/../x.md'],
    ['an absolute path', '/docs/superpowers/specs/x.md'],
    ['a non-Markdown file', 'docs/superpowers/specs/x.html'],
    ['an empty segment', 'docs/superpowers/specs//x.md'],
  ])('builds no link when specPath is %s (Review Focus 5)', (_name, specPath) => {
    render(<GoalsPanel goals={goals({ specPath })} homeProject="project-a" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('A console view of what the programme is building.')).toBeTruthy();
  });

  it('builds no link when the home project is null, or fails the project grammar', () => {
    const a = render(<GoalsPanel goals={goals()} homeProject={null} />);
    expect(screen.queryByRole('link')).toBeNull();
    a.unmount();
    const b = render(<GoalsPanel goals={goals()} homeProject="../project-a" />);
    expect(screen.queryByRole('link')).toBeNull();
    b.unmount();
  });

  it('builds no link when no spec is pinned', () => {
    render(<GoalsPanel goals={goals({ specPath: null })} homeProject="project-a" />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Goals: Changed since approval', () => {
  it('says nothing has changed when there are no modifications', () => {
    render(<GoalsPanel goals={goals()} homeProject="project-a" />);
    expect(screen.getByText('Changed since approval')).toBeTruthy();
    expect(screen.getByText('Nothing has changed since approval.')).toBeTruthy();
  });

  it('lists the modifications in the order given, newest first, each with its date, ruling and PR', () => {
    const view = goals({
      modifications: [
        mod(3, { text: 'the third change', ruling: 'ledger entry 41', pr: 120 }),
        mod(2, { text: 'the second change', ruling: 'ledger entry 38', pr: 118 }),
        mod(1, { text: 'the first change' }),
      ],
    });
    render(<GoalsPanel goals={view} homeProject="project-a" />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((r) => within(r).getByText(/change$/).textContent))
      .toEqual(['the third change', 'the second change', 'the first change']);
    expect(within(rows[0]!).getByText('2026-11-04')).toBeTruthy();
    expect(within(rows[0]!).getByText('Ruling: ledger entry 41')).toBeTruthy();
    expect(within(rows[0]!).getByText('PR #120')).toBeTruthy();
    expect(within(rows[1]!).getByText('Ruling: ledger entry 38')).toBeTruthy();
    expect(within(rows[1]!).getByText('PR #118')).toBeTruthy();
    expect(within(rows[2]!).queryByText(/Ruling/)).toBeNull();
    expect(within(rows[2]!).queryByText(/PR #/)).toBeNull();
  });

  it('an unmerged modification reads spec update pending with its PR number', () => {
    render(<GoalsPanel goals={goals({ modifications: [mod(2, { pr: 77, merged: false })] })} homeProject="project-a" />);
    expect(screen.getByText('spec update pending (PR #77)')).toBeTruthy();
  });

  it('an unmerged modification with no PR yet still reads spec update pending', () => {
    render(<GoalsPanel goals={goals({ modifications: [mod(2, { pr: null, merged: false })] })} homeProject="project-a" />);
    expect(screen.getByText('spec update pending')).toBeTruthy();
  });

  it('a merged modification never reads pending', () => {
    render(<GoalsPanel goals={goals({ modifications: [mod(2, { pr: 77, merged: true })] })} homeProject="project-a" />);
    expect(screen.queryByText(/pending/)).toBeNull();
    expect(screen.getByText('PR #77')).toBeTruthy();
  });

  it('when a change is pending, says the link opens the spec without it', () => {
    render(<GoalsPanel goals={goals({ modifications: [mod(2, { pr: 77, merged: false })] })} homeProject="project-a" />);
    expect(screen.getByText('Until it merges, the spec opens without it.')).toBeTruthy();
  });

  it('says nothing of a pending change when all have merged', () => {
    render(<GoalsPanel goals={goals({ modifications: [mod(2, { pr: 77 })] })} homeProject="project-a" />);
    expect(screen.queryByText(/Until it merges/)).toBeNull();
  });
});

describe('Goals: a change that came from an item (PL5b)', () => {
  const hrefOf = (id: number): string | null => (id === 7 ? '/waiting/7' : null);

  it('links the change to its item through the path the screen hands in, as a click within the app', () => {
    render(<GoalsPanel goals={goals({ modifications: [mod(2, { itemId: 7 })] })} homeProject="project-a" itemHref={hrefOf} />);
    const link = screen.getByRole('link', { name: 'Open the item' });
    expect(link.getAttribute('href')).toBe('/waiting/7');
    expect(fireEvent.click(link)).toBe(false);
    expect(location.pathname).toBe('/waiting/7');
  });

  it('draws no link when the change has no item, when no path is handed in, or when the screen has no page for it', () => {
    const view = goals({ modifications: [mod(3, { itemId: null }), mod(2, { itemId: 9 })] });
    render(<GoalsPanel goals={view} homeProject="project-a" itemHref={hrefOf} />);
    expect(screen.queryByRole('link', { name: 'Open the item' })).toBeNull();
    cleanup();
    render(<GoalsPanel goals={goals({ modifications: [mod(2, { itemId: 7 })] })} homeProject="project-a" />);
    expect(screen.queryByRole('link', { name: 'Open the item' })).toBeNull();
  });
});

describe('Goals: ratification verdicts and the Ratify button', () => {
  const no = (why: Extract<Ratification, { ratified: false }>['why'], source: Ratification['source'] = null): Ratification => ({ ratified: false, why, source });
  const byOperator: Ratification = { ratified: true, source: { kind: 'operator' } };
  const byCoordinator: Ratification = { ratified: true, source: { kind: 'coordinator' } };

  it('the pin and a modification each show their verdict in words (a coordinator-written version is ratified: question 1)', () => {
    render(<GoalsPanel goals={goals({ pinRatification: byCoordinator, modifications: [mod(1, { ratification: byOperator }), mod(2, { itemId: 7, ratification: no('item-not-answered', { kind: 'item' }) })] })} homeProject="project-a" />);
    expect(screen.getByText('Ratified by the coordinator')).toBeTruthy();
    expect(screen.getByText('Ratified by you')).toBeTruthy();
    expect(screen.getByText('Not ratified: item 7 has not been answered')).toBeTruthy();
  });

  it('a version an older server sends no verdict for reads "Not recorded"', () => {
    render(<GoalsPanel goals={goals({ modifications: [mod(1)] })} homeProject="project-a" />);
    expect(screen.getAllByText('Not recorded')).toHaveLength(2);
  });

  it('draws no Ratify button without onRatify', () => {
    render(<GoalsPanel goals={goals({ pinRatification: no('unrecorded'), modifications: [mod(1, { ratification: no('unrecorded') })] })} homeProject="project-a" />);
    expect(screen.queryByRole('button', { name: 'Ratify' })).toBeNull();
  });

  it('with onRatify, the pin\'s button hands back the stamp the panel rendered, and a modification\'s hands back its id', () => {
    const onRatify = vi.fn();
    render(<GoalsPanel goals={goals({ pinRatification: no('unrecorded'), modifications: [mod(4, { ratification: no('unreadable') })] })} homeProject="project-a" onRatify={onRatify} />);
    const buttons = screen.getAllByRole('button', { name: 'Ratify' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]!);
    expect(onRatify).toHaveBeenLastCalledWith({ pin: { inShortAt: T0 } });
    fireEvent.click(buttons[1]!);
    expect(onRatify).toHaveBeenLastCalledWith({ modification: 4 });
  });

  it('no button on a ratified version, an absent verdict, or a pin with no stamp', () => {
    render(<GoalsPanel goals={goals({ pinRatification: byOperator, modifications: [mod(1, { ratification: byCoordinator }), mod(2)] })} homeProject="project-a" onRatify={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Ratify' })).toBeNull();
    cleanup();
    render(<GoalsPanel goals={goals({ inShort: null, inShortAt: null, pinRatification: no('unrecorded') })} homeProject="project-a" onRatify={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Ratify' })).toBeNull();
  });
});

describe('Goals: the stored definition of done beside the version that wrote it (review 2240 F4)', () => {
  const no = (why: Extract<Ratification, { ratified: false }>['why']): Ratification => ({ ratified: false, why, source: null });
  const LIST = ['the first condition', 'the second condition'];
  const withList = (over: Partial<GoalsView>): GoalsView => goals({ doneWhen: LIST, pinRatification: no('unrecorded'), ...over });

  it('beside the pin\'s verdict and Ratify button when the pin wrote it', () => {
    const { container } = render(<GoalsPanel goals={withList({ doneWhenVersion: { pin: { inShortAt: T0 } }, modifications: [mod(4, { ratification: no('unreadable') })] })} homeProject="project-a" onRatify={vi.fn()} />);
    const short = container.querySelector('.pg-goals-short') as HTMLElement;
    expect(within(short).getByText('Definition of done')).toBeTruthy();
    for (const t of LIST) expect(within(short).getByText(t)).toBeTruthy();
    expect(within(short).getByRole('button', { name: 'Ratify' })).toBeTruthy();
    const changes = container.querySelector('.pg-goals-changes') as HTMLElement;
    expect(within(changes).queryByText('Definition of done')).toBeNull();
    expect(screen.getAllByText('Definition of done')).toHaveLength(1);
  });

  it('beside modification N\'s row and button when it wrote it, and nowhere else', () => {
    const onRatify = vi.fn();
    render(<GoalsPanel goals={withList({ doneWhenVersion: { modification: 4 }, modifications: [mod(5, { ratification: no('unreadable') }), mod(4, { ratification: no('unreadable') })] })} homeProject="project-a" onRatify={onRatify} />);
    const rows = screen.getAllByRole('listitem').filter((r) => r.classList.contains('pg-goals-mod'));
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).queryByText('Definition of done')).toBeNull();
    expect(within(rows[1]!).getByText('Definition of done')).toBeTruthy();
    for (const t of LIST) expect(within(rows[1]!).getByText(t)).toBeTruthy();
    fireEvent.click(within(rows[1]!).getByRole('button', { name: 'Ratify' }));
    expect(onRatify).toHaveBeenLastCalledWith({ modification: 4 });
    expect(screen.getAllByText('Definition of done')).toHaveLength(1);
  });

  // THE PLAN'S LIST NOT DRAWN (every other caller; on the Work map, the plan absent, still reading, unread or holding no list:
  // review 4952 F2). The definition of done never disappears: the stored list is drawn where it always was.
  const VERSIONS = [['absent', undefined], ['null', null], ['a version not shown', { modification: 99 }]] as const;
  it.each(VERSIONS)('alone, with its own verdict words and no button, when doneWhenVersion is %s', (_name, version) => {
    const view = withList({ doneWhenRatification: { ratified: true, source: { kind: 'operator' } }, ...(version === undefined ? {} : { doneWhenVersion: version }) });
    const { container } = render(<GoalsPanel goals={view} homeProject="project-a" onRatify={vi.fn()} />);
    const alone = container.querySelector('.pg-goals-donewhen-alone') as HTMLElement;
    expect(within(alone).getByText('Definition of done')).toBeTruthy();
    for (const t of LIST) expect(within(alone).getByText(t)).toBeTruthy();
    expect(within(alone).getByText('Ratified by you')).toBeTruthy();
    expect(within(alone).queryByRole('button')).toBeNull();
    expect(screen.getAllByText('Definition of done')).toHaveLength(1);
  });

  it('alone with no verdict from an older server reads Not recorded', () => {
    const { container } = render(<GoalsPanel goals={withList({})} homeProject="project-a" />);
    expect(within(container.querySelector('.pg-goals-donewhen-alone') as HTMLElement).getByText('Not recorded')).toBeTruthy();
  });

  it('beside a version that offers no Ratify too: a ratified pin, or a panel with no ratify callback', () => {
    const byYou: Ratification = { ratified: true, source: { kind: 'operator' } } as Ratification;
    const { container } = render(<GoalsPanel goals={withList({ doneWhenVersion: { pin: { inShortAt: T0 } }, pinRatification: byYou })} homeProject="project-a" onRatify={vi.fn()} />);
    for (const t of LIST) expect(within(container.querySelector('.pg-goals-short') as HTMLElement).getByText(t)).toBeTruthy();
    cleanup();
    render(<GoalsPanel goals={withList({ doneWhenVersion: { pin: { inShortAt: T0 } } })} homeProject="project-a" />);
    expect(screen.getAllByText('Definition of done')).toHaveLength(1);
  });

  it('draws the note the caller hands in beside the stored list, wherever the list sits (the plan still reading, or unread)', () => {
    const { container } = render(<GoalsPanel goals={withList({ doneWhenVersion: { pin: { inShortAt: T0 } } })} homeProject="project-a"
      storedNote="Reading the plan." />);
    const block = container.querySelector('.pg-goals-short .pg-goals-donewhen') as HTMLElement;
    expect(within(block).getByText('Reading the plan.')).toBeTruthy();
    cleanup();
    const alone = render(<GoalsPanel goals={withList({})} homeProject="project-a" storedNote="The plan could not be read." />);
    expect(within(alone.container.querySelector('.pg-goals-donewhen-alone') as HTMLElement).getByText('The plan could not be read.')).toBeTruthy();
  });

  // THE PLAN'S LIST DRAWN (desktop polish wave 234, the coordinator's ruling 2, kept by the ruling on review 4952 F2): the Work
  // map's numbered, proved list is the definition of done the page shows, so the stored list is drawn only beside a verdict that
  // offers Ratify, where review 2240 F4 needs it (no list is ratified unseen); a list whose writer is not recorded still draws its
  // verdict, as it always did, without a second list.
  it.each(VERSIONS)('with the plan\'s list drawn, alone draws its verdict words and no list, when doneWhenVersion is %s', (_name, version) => {
    const view = withList({ doneWhenRatification: { ratified: true, source: { kind: 'operator' } }, ...(version === undefined ? {} : { doneWhenVersion: version }) });
    const { container } = render(<GoalsPanel goals={view} homeProject="project-a" onRatify={vi.fn()} planList />);
    const alone = container.querySelector('.pg-goals-donewhen-alone') as HTMLElement;
    expect(within(alone).getByText('Ratified by you')).toBeTruthy();
    for (const t of LIST) expect(within(alone).queryByText(t)).toBeNull();
    expect(within(alone).queryByRole('button')).toBeNull();
  });

  it('with the plan\'s list drawn, not beside a version that offers no Ratify: a ratified pin, or a panel with no ratify callback', () => {
    const byYou: Ratification = { ratified: true, source: { kind: 'operator' } } as Ratification;
    render(<GoalsPanel goals={withList({ doneWhenVersion: { pin: { inShortAt: T0 } }, pinRatification: byYou })} homeProject="project-a" onRatify={vi.fn()} planList />);
    expect(screen.queryByText('Definition of done')).toBeNull();
    cleanup();
    render(<GoalsPanel goals={withList({ doneWhenVersion: { pin: { inShortAt: T0 } } })} homeProject="project-a" planList />);
    expect(screen.queryByText('Definition of done')).toBeNull();
  });

  it('with the plan\'s list drawn, still beside a version that offers Ratify', () => {
    const { container } = render(<GoalsPanel goals={withList({ doneWhenVersion: { pin: { inShortAt: T0 } } })} homeProject="project-a" onRatify={vi.fn()} planList />);
    const short = container.querySelector('.pg-goals-short') as HTMLElement;
    for (const t of LIST) expect(within(short).getByText(t)).toBeTruthy();
    expect(within(short).getByRole('button', { name: 'Ratify' })).toBeTruthy();
  });

  it('draws nothing when there is no stored definition of done', () => {
    render(<GoalsPanel goals={withList({ doneWhen: null, doneWhenVersion: { pin: { inShortAt: T0 } } })} homeProject="project-a" onRatify={vi.fn()} />);
    expect(screen.queryByText('Definition of done')).toBeNull();
    cleanup();
    render(<GoalsPanel goals={goals()} homeProject="project-a" />);
    expect(screen.queryByText('Definition of done')).toBeNull();
  });

  it('a verdict word this build cannot name reads the fixed word and draws no Ratify button', () => {
    const odd = { ratified: false, why: 'future-reason', source: null } as unknown as Ratification;
    render(<GoalsPanel goals={goals({ pinRatification: odd })} homeProject="project-a" onRatify={vi.fn()} />);
    expect(screen.getByText('Could not read whether this is ratified')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ratify' })).toBeNull();
  });
});

// The Work map's goals panel (desktop polish wave 234): where its definition of done comes from (review 4952 F2), and the two
// bars and the proved ticks it draws from the figures it is handed (review 4952 C6).
describe('the Work map\'s goals panel', () => {
  const LIST = ['the first condition', 'the second condition'];
  const byYou: Ratification = { ratified: true, source: { kind: 'operator' } } as Ratification;
  const stored = goals({ doneWhen: LIST, doneWhenVersion: { pin: { inShortAt: T0 } }, pinRatification: byYou });
  const figures = (over: Partial<GoalsFigures> = {}): GoalsFigures => ({
    progress: { tickets: { done: 2, total: 2 }, checkpoints: { met: 1, total: 3 } },
    doneWhen: [{ text: 'Plan item one', proved: true }, { text: 'Plan item two', proved: false }], projects: 2, runsHeadline: null, ...over,
  });
  const draw = (source: DoneWhenSource, f: GoalsFigures | null) => render(
    <ProgrammeGoals slug="prog-a" title="Programme A" read={stored} held={null} reread={vi.fn()} homeProject="project-a" stateWord="Active"
      itemHref={() => null} figures={f} doneWhenSource={source} />,
  );

  it.each([['reading', STORED_DONE_WHEN_NOTE.reading], ['failed', STORED_DONE_WHEN_NOTE.failed]] as const)(
    'with the plan %s, the stored definition of done is drawn beside its version, with that state in words', (source, note) => {
      const { container } = draw(source, null);
      const block = container.querySelector('.pg-goals-short .pg-goals-donewhen') as HTMLElement;
      for (const t of LIST) expect(within(block).getByText(t)).toBeTruthy();
      expect(within(block).getByText(note)).toBeTruthy();
    });

  it.each([['absent'], ['none']] as const)('with the plan %s, the stored definition of done is drawn beside its version, with no note', (source) => {
    const { container } = draw(source, source === 'none' ? figures({ doneWhen: [] }) : null);
    const block = container.querySelector('.pg-goals-short .pg-goals-donewhen') as HTMLElement;
    for (const t of LIST) expect(within(block).getByText(t)).toBeTruthy();
    for (const n of Object.values(STORED_DONE_WHEN_NOTE)) expect(within(block).queryByText(n)).toBeNull();
    expect(container.querySelector('.pw-donewhen')).toBeNull();
  });

  it('with the plan\'s list drawn, that numbered list is the definition of done, and the stored one is not drawn beside a ratified pin', () => {
    const { container } = draw('drawn', figures());
    expect(container.querySelector('.pg-goals-short .pg-goals-donewhen')).toBeNull();
    expect([...container.querySelectorAll('.pw-donewhen-item .pw-donewhen-text')].map((e) => e.textContent)).toEqual(['Plan item one', 'Plan item two']);
  });

  it('a proved item draws the tick and says proved to a screen reader; an unproved one draws no tick (review 4952 C6)', () => {
    const { container } = draw('drawn', figures());
    const items = [...container.querySelectorAll<HTMLElement>('.pw-donewhen-item')];
    expect(items.map((i) => i.getAttribute('data-proved'))).toEqual(['true', 'false']);
    expect(items.map((i) => i.querySelector('.pw-tick')?.textContent)).toEqual(['✓', '']);
    expect(items.map((i) => i.querySelector('.sr-only')?.textContent)).toEqual(['proved', 'not proved']);
  });

  it('a bar at its whole is marked full and one short of it is not; none yet is not full (review 4952 C6)', () => {
    const { container } = draw('drawn', figures());
    expect([...container.querySelectorAll('.pw-bar')].map((b) => b.getAttribute('data-full'))).toEqual(['true', 'false']);
    cleanup();
    const empty = draw('drawn', figures({ progress: { tickets: { done: 0, total: 0 }, checkpoints: { met: 0, total: 0 } } }));
    expect([...empty.container.querySelectorAll('.pw-bar')].map((b) => b.getAttribute('data-full'))).toEqual(['false', 'false']);
  });
});
