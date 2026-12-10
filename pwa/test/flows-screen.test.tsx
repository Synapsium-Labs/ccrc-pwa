// The Flows screen (flows design 2026-11-19 §9): the list, a copy from a template, and the editor's save and publish.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { flowExportJson, skeletonFlowDoc, type FlowAnswer, type FlowDoc, type FlowsListAnswer } from '../../shared/flows';
import { FlowsScreen } from '../src/flows/FlowsScreen';
import { stepButtonName } from '../src/flows/flowWords';

type Call = { url: string; method: string; body: unknown };

function stubServer(answers: (c: Call) => { status?: number; body: unknown }): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = { url: String(input), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    const a = answers(c);
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { 'content-type': 'application/json' } });
  }));
  return calls;
}

const answerFor = (doc: FlowDoc, versions: number[] = []): FlowAnswer => ({
  flow: { id: 4, title: doc.title, source: { template: 'ccrc', version: 1 }, updatedAt: 1, latestVersion: versions.at(-1) ?? null },
  draft: { ok: true, doc }, problems: [], versions: versions.map((v) => ({ version: v, publishedAt: 1 })),
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the Flows list', () => {
  it('shows the templates and copies one', async () => {
    const list: FlowsListAnswer = { flows: [], templates: [{ id: 'ccrc', version: 1, title: 'ccrc', note: 'ccrc\'s own method.', doc: skeletonFlowDoc('ccrc') }] };
    const calls = stubServer((c) => (c.method === 'POST' ? { body: { ok: true, id: 4 } } : { body: list }));
    render(<FlowsScreen />);
    expect(await screen.findByText('ccrc\'s own method.')).toBeInTheDocument();
    expect(screen.getByText(/No flow yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use template' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/api/flows')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ template: 'ccrc' });
    await waitFor(() => expect(location.pathname).toBe('/flows/4'));
  });
});

describe('the Flows editor', () => {
  it('locks a protocol step, edits an added step, saves the draft, and publishes the next version', async () => {
    let doc = skeletonFlowDoc('Mine');
    const calls = stubServer((c) => {
      if (c.method === 'PUT') { doc = (c.body as { doc: FlowDoc }).doc; return { body: { ok: true, problems: [] } }; }
      if (c.method === 'POST') return { body: { ok: true, version: 1 } };
      return { body: answerFor(doc, calls.some((x) => x.method === 'POST') ? [1] : []) };
    });
    render(<FlowsScreen openId={4} />);
    // The outline's row for the dispatch step, by the title its name starts with: the open-wave row names it too, in its
    // outcome ("opened → Dispatch the wave") (review 4445 F8). Since wave 5a the diagram's blocks are buttons too, named
    // "<title>, <kind>…: arrow keys move it", so the outline's row is the one whose name does not say that.
    fireEvent.click(await screen.findByRole('button', { name: /^Dispatch the wave(?!.*arrow keys move it)/ }));
    expect(screen.getByText(/It can be moved, never edited or removed/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Prompt/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add a step after' }));
    // The Role select offers the operator only on an approval gate (wave 7 review, carried to wave 2).
    const roleOptions = (): (string | null)[] =>
      within(screen.getByRole('combobox', { name: 'Role' })).getAllByRole('option').map((o) => o.textContent);
    expect(roleOptions()).toEqual(['coordinator', 'worker', 'reviewer']);
    fireEvent.change(screen.getByRole('textbox', { name: /Prompt/ }), { target: { value: 'Build it, a failing test first.' } });
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { doc: FlowDoc }).doc;
    const added = saved.blocks.find((b) => b.title === 'New step')!;
    expect(added.prompt).toBe('Build it, a failing test first.');
    // Added after the block it names: the dispatch now leads to the new step, and the new step to the wave-done.
    expect(saved.edges).toContainEqual({ from: 'dispatch', outcome: 'dispatched', to: added.id });
    expect(saved.edges).toContainEqual({ from: added.id, outcome: 'done', to: 'verify' });

    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
  });

  // Review 4445 F4: a save's answer used to put back the document as it left, losing what was typed in the meantime.
  it.each(['Save draft', 'Publish v1'])('text typed while %s is in flight survives, and stays unsaved', async (button) => {
    const doc = skeletonFlowDoc('Mine');
    let release: (() => void) | undefined;
    const puts: FlowDoc[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      if (init?.method === 'PUT') {
        puts.push((JSON.parse(String(init.body)) as { doc: FlowDoc }).doc);
        await new Promise<void>((r) => { release = r; });
        return json({ ok: true, problems: [] });
      }
      if (init?.method === 'POST') return json({ ok: true, version: 1 });
      // The server's draft is the last one saved, and a publish has made v1 once a POST has gone.
      const posted = (fetch as unknown as { mock: { calls: [unknown, RequestInit | undefined][] } }).mock.calls.some(([, i]) => i?.method === 'POST');
      return json(answerFor(puts.at(-1) ?? doc, posted ? [1] : []));
    }));
    render(<FlowsScreen openId={4} />);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Sent' } });
    fireEvent.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(release).toBeDefined());
    fireEvent.change(title, { target: { value: 'Typed while it was in flight' } });
    release!();
    if (button === 'Publish v1') expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
    else expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Typed while it was in flight'));
    expect(puts.map((d) => d.title)).toEqual(['Sent']);
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  it('will not publish a flow with problems, and lists them', async () => {
    const doc = skeletonFlowDoc('Broken');
    doc.edges = doc.edges.filter((e) => e.from !== 'verify');
    stubServer(() => ({ body: answerFor(doc) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('heading', { name: 'Problems' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
  });

  it('says so when the draft cannot be read, and never shows an empty flow', async () => {
    stubServer(() => ({ body: { ...answerFor(skeletonFlowDoc('x')), draft: { ok: false, reason: 'unknown schema 9' } } }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('heading', { name: 'This draft can\'t be read' })).toBeInTheDocument();
    expect(screen.getByText(/unknown schema 9/)).toBeInTheDocument();
  });
});

describe('sharing a flow as a file (flows design §14.1)', () => {
  const empty: FlowsListAnswer = { flows: [], templates: [] };
  const upload = (text: string, name = 'shared.flow.json'): void => {
    fireEvent.change(screen.getByLabelText('Flow file'), { target: { files: [new File([text], name, { type: 'application/json' })] } });
  };

  it('shows every prompt before importing, and imports only on the operator\'s word', async () => {
    const doc = skeletonFlowDoc('Shared');
    doc.blocks.push({ id: 'build', kind: 'instruction', title: 'Build', role: 'worker', prompt: 'Run the tests first.', outcomes: ['done'], at: { x: 0, y: 0 } });
    doc.edges = doc.edges.map((e) => (e.from === 'dispatch' ? { ...e, to: 'build' } : e));
    doc.edges.push({ from: 'build', outcome: 'done', to: 'verify' });
    const calls = stubServer((c) => (c.method === 'POST' ? { body: { ok: true, id: 9 } } : { body: empty }));
    render(<FlowsScreen />);
    await screen.findByText(/No flow yet/);
    upload(flowExportJson(doc, 2));
    expect(await screen.findByRole('heading', { name: 'Read before you import' })).toBeInTheDocument();
    expect(screen.getByText('Run the tests first.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Import as a draft' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ import: doc }));
    await waitFor(() => expect(location.pathname).toBe('/flows/9'));
  });

  it('refuses a file that is not a flow, or breaks the rules, and sends nothing', async () => {
    const calls = stubServer(() => ({ body: empty }));
    render(<FlowsScreen />);
    await screen.findByText(/No flow yet/);
    upload('{nope');
    expect(await screen.findByText('shared.flow.json can\'t be imported: the file is not JSON.')).toBeInTheDocument();
    const broken = skeletonFlowDoc('x');
    broken.edges = broken.edges.filter((e) => e.from !== 'verify');
    upload(JSON.stringify(broken));
    expect(await screen.findByText(/breaks the flow rules/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Read before you import' })).toBeNull();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('saves a published version as a file', async () => {
    const doc = skeletonFlowDoc('My flow');
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const calls = stubServer((c) => (c.url.includes('/versions/') ? { body: { doc: { ok: true, doc }, publishedAt: 1 } } : { body: answerFor(doc, [1]) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save v1 as a file' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(calls.some((c) => c.url === '/api/flows/4/versions/1')).toBe(true);
    expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe('my-flow-v1.flow.json');
    click.mockRestore();
  });
});

describe('the flow new programmes pin (flows wave 2)', () => {
  const published = (over: Partial<FlowAnswer> = {}): FlowAnswer => ({ ...answerFor(skeletonFlowDoc('Mine'), [1]), ...over });

  // Review 4492 F5: deleting the default also stops new programmes using it, and the console says so before the delete.
  it('the delete confirm of the default flow says new programmes stop using it', async () => {
    stubServer(() => ({ body: published({ isDefault: true }) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText(/if new programmes use it, they stop/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete this flow' }));
    expect(await screen.findByText('New programmes stop using it, and pin no flow until you choose another.')).toBeInTheDocument();
    cleanup();
    stubServer(() => ({ body: published({ isDefault: false }) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this flow' }));
    expect(await screen.findByText('Its draft and every published version are removed.')).toBeInTheDocument();
    expect(screen.queryByText(/New programmes stop using it/)).toBeNull();
  });

  // Review 4492 F1: the default's toggle reads the flow again for its new state, and keeps the document being edited.
  it('a toggle of the default keeps unsaved text and its unsaved mark', async () => {
    let isDefault = false;
    stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') {
        isDefault = (c.body as { flowId: number | null }).flowId === 4;
        return { body: { ok: true, defaultFlowId: isDefault ? 4 : null } };
      }
      return { body: published({ isDefault }) };
    });
    render(<FlowsScreen openId={4} />);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Typed, not saved' } });
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Stop using for new programmes' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Typed, not saved');
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  it('names a published flow the one new programmes pin, and can stop', async () => {
    let isDefault = false;
    const calls = stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') {
        isDefault = (c.body as { flowId: number | null }).flowId === 4;
        return { body: { ok: true, defaultFlowId: isDefault ? 4 : null } };
      }
      return { body: published({ isDefault }) };
    });
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Stop using for new programmes' })).toBeInTheDocument();
    expect(calls.find((c) => c.url === '/api/flows/default')?.body).toEqual({ flowId: 4 });
    expect(screen.getByText('New programmes pin this flow\'s newest version.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stop using for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Use for new programmes' })).toBeInTheDocument();
    expect(calls.filter((c) => c.url === '/api/flows/default').at(-1)?.body).toEqual({ flowId: null });
  });

  it('offers nothing for a flow never published, and shows how many programmes pin one', async () => {
    stubServer(() => ({ body: answerFor(skeletonFlowDoc('Mine')) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Nothing published yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use for new programmes' })).toBeNull();
    cleanup();
    stubServer((c) => ({ body: c.url.endsWith('/programmes') ? { programmes: [] } : published({ flow: { ...published().flow, pinnedBy: 2 } }) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('pinned by 2 programmes')).toBeInTheDocument();
  });

  it('shows the server\'s reason when a pinned flow is not deleted', async () => {
    stubServer((c) => (c.method === 'DELETE'
      ? { status: 409, body: { ok: false, error: 'flow-pinned', detail: 'pinned by 1 programme' } }
      : { body: published() }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this flow' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Not deleted: it is pinned by 1 programme, and a pinned flow is kept')).toBeInTheDocument();
  });

  it('marks the default and the pinned flows in the list', async () => {
    const flow = { id: 4, title: 'Mine', source: null, updatedAt: 1, latestVersion: 1, pinnedBy: 3 };
    const list: FlowsListAnswer = { flows: [flow, { ...flow, id: 5, title: 'Other', pinnedBy: 0 }], templates: [], defaultFlowId: 4 };
    stubServer(() => ({ body: list }));
    render(<FlowsScreen />);
    expect(await screen.findByText('new programmes')).toBeInTheDocument();
    expect(screen.getByText('pinned by 3 programmes')).toBeInTheDocument();
    expect(screen.getAllByText(/^pinned by/)).toHaveLength(1);
  });
});

describe('the programmes on a flow (flows wave 3a)', () => {
  it('lists each pinning programme with the step it is on, and why', async () => {
    const base = answerFor(skeletonFlowDoc('Mine'), [1]);
    const answer: FlowAnswer = { ...base, flow: { ...base.flow, pinnedBy: 2 } };
    // The draft calls the dispatch step "Dispatch the wave"; the pinned version the server placed programme A on calls it
    // otherwise, and that is the name shown (review 4528 F6). Programme C is an older server's row, with no title: its id.
    const programmes = [
      { slug: 'programme-a', title: 'Programme A', version: 1,
        position: { blockId: 'dispatch', blockTitle: 'Dispatch, as pinned', why: 'run 12 is dispatched (wave 1 of 2)' } },
      { slug: 'programme-b', title: 'Programme B', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' } },
      { slug: 'programme-c', title: 'Programme C', version: 1, position: { blockId: 'dispatch', why: 'run 13 is working (wave 1 of 2)' } },
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: answer }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('v1 · Dispatch, as pinned')).toBeInTheDocument();
    expect(screen.queryByText('v1 · Dispatch the wave')).toBeNull();
    expect(screen.getByText('run 12 is dispatched (wave 1 of 2)')).toBeInTheDocument();
    expect(screen.getByText('v1 · not on a step')).toBeInTheDocument();
    expect(screen.getByText('before the first wave')).toBeInTheDocument();
    expect(screen.getByText('v1 · dispatch')).toBeInTheDocument();
  });

  const pinnedAnswer = (): FlowAnswer => {
    const base = answerFor(skeletonFlowDoc('Mine'), [1]);
    return { ...base, flow: { ...base.flow, pinnedBy: 1 } };
  };

  // Review 4528 F2: a row whose position did not arrive (an answer from a build that sends none) is shown, never thrown.
  it('a row with no position says where it is could not be read, and the section still draws', async () => {
    stubServer((c) => (c.url.endsWith('/programmes')
      ? { body: { programmes: [{ slug: 'programme-a', title: 'Programme A', version: 1 }] } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('Where it is could not be read.')).toBeInTheDocument();
    expect(screen.getByText('v1 · not on a step')).toBeInTheDocument();
  });

  // Review 4528 F5: the loading and the error branch.
  it('says it is loading while the read is out', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => String(input).endsWith('/programmes')
      ? new Promise<Response>(() => {})
      : Promise.resolve(new Response(JSON.stringify(pinnedAnswer()), { status: 200, headers: { 'content-type': 'application/json' } }))));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programmes on this flow')).toBeInTheDocument();
    expect(screen.getAllByRole('status').filter((n) => n.textContent === 'Loading…')).toHaveLength(1);
  });

  it('says the programmes could not be read when the read fails', async () => {
    stubServer((c) => (c.url.endsWith('/programmes') ? { status: 503, body: { ok: false, error: 'unavailable' } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/^The programmes could not be read: /);
  });

  // Flows wave 3b: the newest outcome the coordinator reported, titled from the version it was reported against.
  it('shows the last reported outcome, and what the flow would do, as not acted on', async () => {
    const programmes = [
      { slug: 'programme-a', title: 'Programme A', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
        lastOutcome: { blockId: 'build', blockTitle: 'Build, as reported', outcome: 'done', nextBlock: 'verify', wouldSend: 'observe verify', at: 1 } },
      { slug: 'programme-b', title: 'Programme B', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
        lastOutcome: { blockId: 'build', outcome: 'done', nextBlock: 'verify', wouldSend: 'observe verify', at: 2 } },
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('Last reported: Build, as reported → done; the flow would observe verify')).toBeInTheDocument();
    // An older server's outcome carries no title: the block's id.
    expect(screen.getByText('Last reported: build → done; the flow would observe verify')).toBeInTheDocument();
    // Kit wave 15 B6: the line no longer guesses "(not acted on yet)"; the entry line under it says what the engine did.
    expect(screen.queryByText(/not acted on yet/)).toBeNull();
  });

  // Kit wave 15 B6: the entry line says what the engine did, never the session or the mail of a send; an older server's row
  // (no `entered`) reads as recorded, not sent. Red when a branch of `flowEntryWords` or its line is dropped.
  it('says under each last outcome what the engine did with it', async () => {
    const at = { blockId: 'build', outcome: 'done', nextBlock: 'verify', wouldSend: 'send worker verify', at: 1 };
    const row = (slug: string, entered?: string) => ({
      slug, title: `Programme ${slug}`, version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { ...at, ...(entered === undefined ? {} : { entered }) },
    });
    const programmes = [
      row('sent', 'sent worker lane-a-session mail 4821'), row('held', 'held missing spec.path'), row('shadow', 'shadow'),
      row('observe', 'observe verify'), row('old'),
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme sent')).toBeInTheDocument();
    expect(screen.getAllByText('sent to worker')).toHaveLength(1);
    expect(screen.getAllByText('held: missing spec.path')).toHaveLength(1);
    // shadow, observe and the older server's absent entry each say nothing was sent.
    expect(screen.getAllByText('recorded, not sent')).toHaveLength(3);
    expect(document.body.textContent).not.toMatch(/lane-a-session|4821/);
  });

  // Kit wave 15 B6: whether the coordinator went where the earlier report said the flow led. Red when the comparison or
  // either line is dropped; a row with no `prior` shows neither.
  it('says whether the coordinator went where the flow led, and nothing without an earlier report', async () => {
    // Each row reports a different block, so a swapped comparison cannot pass by symmetry. The flow led programme `led` to
    // `verify`, and it reported `verify`; it led `elsewhere` to `verify` too, and that one reported `review`.
    const row = (slug: string, blockId: string, blockTitle: string, prior?: { nextBlock: string }) => ({
      slug, title: `Programme ${slug}`, version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { blockId, blockTitle, outcome: 'done', nextBlock: 'ship', wouldSend: 'observe ship', at: 3, entered: 'shadow',
        ...(prior === undefined ? {} : { prior }) },
    });
    const programmes = [
      row('led', 'verify', 'Verify the build', { nextBlock: 'verify' }),
      row('elsewhere', 'review', 'Review the plan', { nextBlock: 'verify' }),
      row('first', 'build', 'Build it'),
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme led')).toBeInTheDocument();
    expect(screen.getAllByText('the coordinator then reported Verify the build, as the flow led')).toHaveLength(1);
    expect(screen.getAllByText('the coordinator then reported Review the plan, not where the flow led')).toHaveLength(1);
    expect(screen.getAllByText(/^the coordinator then reported/)).toHaveLength(2);
  });

  // Wave 9's review (round 2): a JSON null position or outcome is "not arrived", never a throw.
  it('a null position and a null outcome draw as not arrived, and nothing throws', async () => {
    stubServer((c) => (c.url.endsWith('/programmes')
      ? { body: { programmes: [{ slug: 'programme-a', title: 'Programme A', version: 1, position: null, lastOutcome: null }] } }
      : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('Where it is could not be read.')).toBeInTheDocument();
    expect(screen.getByText('v1 · not on a step')).toBeInTheDocument();
    expect(screen.queryByText(/^Last reported/)).toBeNull();
  });

  it('asks nothing for a flow no programme pins', async () => {
    const calls = stubServer(() => ({ body: answerFor(skeletonFlowDoc('Mine'), [1]) }));
    render(<FlowsScreen openId={4} />);
    await screen.findByText('Nothing published yet.').catch(() => screen.findByRole('button', { name: 'Use for new programmes' }));
    expect(calls.some((c) => c.url.endsWith('/programmes'))).toBe(false);
    expect(screen.queryByText('Programmes on this flow')).toBeNull();
  });
});

describe('moving a step on the canvas (flows wave 5a)', () => {
  it('a moved step is an unsaved change, and the saved draft carries its new place', async () => {
    let doc = skeletonFlowDoc('Mine');
    const calls = stubServer((c) => {
      if (c.method === 'PUT') { doc = (c.body as { doc: FlowDoc }).doc; return { body: { ok: true, problems: [] } }; }
      return { body: answerFor(doc) };
    });
    render(<FlowsScreen openId={4} />);
    const first = doc.blocks[0]!;
    const step = await screen.findByRole('button', { name: stepButtonName(first) });
    fireEvent.keyDown(step, { key: 'ArrowRight', shiftKey: true });
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { doc: FlowDoc }).doc;
    expect(saved.blocks.find((b) => b.id === first.id)?.at).toEqual({ x: first.at.x + 40, y: first.at.y });
    // A move is a draft edit only: nothing publishes, and no flow runs.
    expect(calls.filter((c) => c.method === 'POST'), 'no publish, no other write').toEqual([]);
  });
});

// Kit wave 15 PR A: every Flows write asks the account gate. The step's client is a double (jsdom has no passkey, so the step
// offers the passphrase), and the doors answer through the stubbed fetch.
describe('the account gate on the Flows writes (Kit wave 15 PR A)', () => {
  const stepClient = () => ({
    stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
    stepUpFinish: vi.fn(),
    stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
  });
  const confirmWithPassphrase = async (): Promise<void> => {
    fireEvent.change(await screen.findByLabelText('Passphrase'), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm with passphrase' }));
    await waitFor(() => expect(screen.queryByLabelText('Passphrase')).toBeNull());
  };

  // Red when Publish stops going through the step (a refused publish would then only say its wire word).
  it('a publish refused step-up-required shows the step and says nothing changed; pressed again after it, it publishes', async () => {
    let posts = 0;
    const calls = stubServer((c) => {
      if (c.method === 'POST') {
        posts += 1;
        return posts === 1 ? { status: 403, body: { ok: false, error: 'step-up-required' } } : { body: { ok: true, version: 1 } };
      }
      return { body: answerFor(skeletonFlowDoc('Mine'), posts > 1 ? [1] : []) };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText("Changing this flow needs a fresh check that it's you.")).toBeInTheDocument();
    expect(screen.getByText("Nothing changed yet. Confirm it's you, then press Publish again.")).toBeInTheDocument();
    await confirmWithPassphrase();
    // The step never sends the act by itself: one publish so far.
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  // Red when "Use for new programmes" stops going through the step (D-9305).
  it('naming the flow the default refused step-up-required shows the step; stopping needs none', async () => {
    let isDefault = false;
    let puts = 0;
    stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') {
        puts += 1;
        if (puts === 1) return { status: 403, body: { ok: false, error: 'step-up-required' } };
        isDefault = (c.body as { flowId: number | null }).flowId === 4;
        return { body: { ok: true, defaultFlowId: isDefault ? 4 : null } };
      }
      return { body: { ...answerFor(skeletonFlowDoc('Mine'), [1]), isDefault } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByText("Nothing changed yet. Confirm it's you, then press Use for new programmes again.")).toBeInTheDocument();
    await confirmWithPassphrase();
    fireEvent.click(screen.getByRole('button', { name: 'Use for new programmes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop using for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Use for new programmes' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Passphrase')).toBeNull();
  });

  // D-9306: red when Publish stops carrying the draft on screen, or a superseded publish stops reading the draft again.
  it('Publish carries the draft on screen; refused superseded, it says the draft changed and reads it again', async () => {
    const shown = skeletonFlowDoc('Mine');
    const changed = { ...shown, title: 'Changed elsewhere' };
    let reads = 0;
    const calls = stubServer((c) => {
      if (c.method === 'POST') return { status: 409, body: { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' } };
      reads += 1;
      return { body: answerFor(reads === 1 ? shown : changed) };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Not published: the draft changed since this page read it. It has been read again; check it, then publish.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ doc: shown });
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Changed elsewhere'));
    expect(screen.queryByText(/fresh check that it's you/)).toBeNull();
  });

  // Review 4863 F4: red when a superseded publish's re-read puts the stored draft over text typed while the publish was in
  // flight (the answer handler's rule).
  it('text typed while a Publish is in flight survives a superseded, and stays unsaved', async () => {
    const shown = skeletonFlowDoc('Mine');
    let release: (() => void) | undefined;
    let reads = 0;
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (init?.method === 'POST') {
        await new Promise<void>((r) => { release = r; });
        return json(409, { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' });
      }
      reads += 1;
      return json(200, answerFor(reads === 1 ? shown : { ...shown, title: 'Changed elsewhere' }));
    }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    await waitFor(() => expect(release).toBeDefined());
    fireEvent.change(title, { target: { value: 'Typed while it was in flight' } });
    release!();
    expect(await screen.findByText('Not published: the draft changed since this page read it. What you typed since is kept, not saved; saving it replaces the stored draft.')).toBeInTheDocument();
    expect(reads).toBe(2);
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Typed while it was in flight');
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  // Review 4868 F-D: red when Publish is enabled again before the re-read lands (a second press would send the old text, and
  // its refusal would read the first re-read's text as typing).
  it('Publish stays disabled while a superseded publish re-reads the draft', async () => {
    const shown = skeletonFlowDoc('Mine');
    let releaseRead: (() => void) | undefined;
    let reads = 0;
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (init?.method === 'POST') return json(409, { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' });
      reads += 1;
      if (reads === 2) await new Promise<void>((r) => { releaseRead = r; });
      return json(200, answerFor(reads === 1 ? shown : { ...shown, title: 'Changed elsewhere' }));
    }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    await waitFor(() => expect(releaseRead).toBeDefined());
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
    releaseRead!();
    expect(await screen.findByText(/It has been read again; check it, then publish\./)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish v1' })).toBeEnabled());
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Changed elsewhere');
  });

  // Review 4863 F4: red when a failed re-read after a superseded publish replaces the editor with the failure page.
  it('a superseded publish whose re-read fails keeps the editor and says the draft changed', async () => {
    let reads = 0;
    stubServer((c) => {
      if (c.method === 'POST') return { status: 409, body: { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' } };
      reads += 1;
      return reads === 1 ? { body: answerFor(skeletonFlowDoc('Mine')) } : { status: 503, body: { ok: false, error: 'unavailable' } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Not published: the draft changed since this page read it, and it could not be read again (unavailable). What is on screen is kept.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Mine');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Red when the gate's refusal words are dropped: the note would read the bare wire word `auth-off`.
  it('a write refused auth-off on a dark console says so in words, and shows no step', async () => {
    stubServer((c) => (c.method === 'PUT'
      ? { status: 501, body: { ok: false, error: 'auth-off' } }
      : { body: answerFor(skeletonFlowDoc('Mine')) }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Not saved: sign-in is off on this console, and only a signed-in operator can change a flow')).toBeInTheDocument();
    expect(screen.queryByText(/fresh check that it's you/)).toBeNull();
  });

  // Red when a refused create replaces the list with "could not be read" again.
  it('a new flow refused auth-off keeps the list and says why', async () => {
    const list: FlowsListAnswer = { flows: [], templates: [{ id: 'ccrc', version: 1, title: 'ccrc', note: 'ccrc\'s own method.', doc: skeletonFlowDoc('ccrc') }] };
    stubServer((c) => (c.method === 'POST' ? { status: 501, body: { ok: false, error: 'auth-off' } } : { body: list }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use template' }));
    expect(await screen.findByText('Not created: sign-in is off on this console, and only a signed-in operator can change a flow')).toBeInTheDocument();
    expect(screen.getByText('ccrc\'s own method.')).toBeInTheDocument();
    expect(screen.queryByText(/could not be read/)).toBeNull();
  });
});
