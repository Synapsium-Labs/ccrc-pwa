// The mockup's frame (native Docs reader, completion plan Task 8, C2, review A9; base spec 2026-10-01 5.6.1, 5.6.5, 5.6.6;
// row M5.13): what `MockupFrame` reads back from the page's own leading meta, and what it refuses. The frame is driven here
// with crafted `srcdoc` strings, because the viewer only ever hands it `buildMockupSrcdoc`'s page. jsdom does not run a
// srcdoc, so its `load` events are fired by hand. Placeholders only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { MockupFrame, mockupFrameProps } from '../src/docs/MockupFrame';
import type { KeepOpening } from '../src/docs/mockup/memoryWire';
import { MOCKUP_CLICK_GUARD, MOCKUP_CSP, metaFor, mockupCsp } from '../src/docs/mockup/policy';
import type { HttpsOrigin } from '../src/docs/mockup/ports';

// The port's own module is stood in for in this file: the frame's part is to open it once on mount and close it on unmount.
const port = vi.hoisted(() => {
  const close = vi.fn<() => void>();
  const deps = { stand: 'in' };
  return { close, deps, open: vi.fn<(frame: unknown, opening: unknown, deps: unknown) => { close(): void }>(() => ({ close })) };
});
vi.mock('../src/docs/mockup/memoryPort', () => ({ openMemoryPort: port.open, memoryPortDeps: () => port.deps }));

beforeEach(() => {
  port.close.mockReset();
  port.open.mockReset();
  port.open.mockImplementation(() => ({ close: port.close }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const frameOf = (page: string, scripted = false, onNavigated: () => void = () => {}): ReturnType<typeof render> =>
  render(<MockupFrame {...mockupFrameProps(page, scripted, 'Mockup: m.html', onNavigated)} />);

describe('the csp attribute is read back from the page\'s own leading meta (M5.13)', () => {
  it('a meta whose content holds &amp; and &quot; is read back unescaped: the attribute is the policy as written, not the entities', () => {
    const csp = "default-src 'none'; img-src https://cdn.example/?a=1&b=\"2\"";
    const page = metaFor(csp) + MOCKUP_CLICK_GUARD + '<p>x</p>';
    expect(page).toContain('&amp;');
    expect(page).toContain('&quot;');
    const { container } = frameOf(page);
    expect(container.querySelector('iframe')!.getAttribute('csp')).toBe(csp);
  });

  it('&lt; and &gt; are read back too, and an entity that is not one of the four stays as it is', () => {
    const csp = 'default-src <none> & &copy; end';
    const { container } = frameOf(metaFor(csp) + '<p>x</p>');
    expect(container.querySelector('iframe')!.getAttribute('csp')).toBe(csp);
  });

  it('the base policy and a policy with confirmed origins are each equal to their meta\'s policy', () => {
    for (const csp of [MOCKUP_CSP, mockupCsp(['https://cdn.example' as HttpsOrigin, 'https://lib.example' as HttpsOrigin])]) {
      const { container, unmount } = frameOf(metaFor(csp) + MOCKUP_CLICK_GUARD + '<!doctype html><p>x</p>');
      expect(container.querySelector('iframe')!.getAttribute('csp')).toBe(csp);
      expect(container.querySelector('iframe')!.getAttribute('srcdoc')!.startsWith(metaFor(csp))).toBe(true);
      unmount();
    }
  });
});

describe('a page that does not begin with the meta throws, and no frame renders (M5.13)', () => {
  it.each([
    ['no meta at all', '<p>x</p>'],
    ['the doctype first', '<!doctype html>' + metaFor(MOCKUP_CSP)],
    ['a space before the meta', ' ' + metaFor(MOCKUP_CSP)],
    ['another meta first', '<meta charset="utf-8">' + metaFor(MOCKUP_CSP)],
    ['a meta with another http-equiv', '<meta http-equiv="refresh" content="1">'],
    ['an empty page', ''],
  ])('%s', (_name, page) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let container: HTMLElement | null = null;
    expect(() => { container = frameOf(page).container; }).toThrow(/does not begin with the Content-Security-Policy meta/);
    expect(container).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
  });
});

describe('the frame\'s own attributes (M5.13)', () => {
  it('the sandbox attribute is always present: empty while static, exactly allow-scripts while scripted', () => {
    const page = metaFor(MOCKUP_CSP) + '<p>x</p>';
    const a = frameOf(page, false);
    expect(a.container.querySelector('iframe')!.hasAttribute('sandbox')).toBe(true);
    expect(a.container.querySelector('iframe')!.getAttribute('sandbox')).toBe('');
    a.unmount();
    const b = frameOf(page, true);
    expect(b.container.querySelector('iframe')!.getAttribute('sandbox')).toBe('allow-scripts');
  });

  it('the first load is the page; the second calls onNavigated once, and a third calls nothing more', async () => {
    const onNavigated = vi.fn<() => void>();
    const { container } = frameOf(metaFor(MOCKUP_CSP) + '<p>x</p>', false, onNavigated);
    const f = container.querySelector('iframe')!;
    // jsdom fires the page's own load by itself once the frame is mounted: that one is the first.
    await new Promise<void>((r) => { setTimeout(r, 20); });
    expect(onNavigated).not.toHaveBeenCalled();
    fireEvent.load(f);
    expect(onNavigated).toHaveBeenCalledTimes(1);
    fireEvent.load(f);
    expect(onNavigated).toHaveBeenCalledTimes(1);
  });
});

// Interactive pages plan, M2a.3: the `memory` prop opens the one port of a scripted opening when the element is mounted, and
// closes it on unmount. The port itself (`openMemoryPort`) is stood in for: its own cases are `docs-memory-port.test.ts`'s.
describe('the memory prop opens the page\'s one port (M2a.3)', () => {
  const OPENING: KeepOpening = {
    mode: 'keep',
    target: { kind: 'project', project: 'project-a', view: ':default', section: 'specs', path: 'm.html' },
    place: { kind: 'default', servedRef: 'abc123', servedVia: 'main' },
    seed: { nonce: '0123456789abcdef0123456789abcdef', epoch: 1, revision: 2, values: [] },
  };
  const page = metaFor(MOCKUP_CSP) + MOCKUP_CLICK_GUARD + '<!doctype html><p>x</p>';

  it('with the prop: openMemoryPort is called once, with the frame element, the opening and the real deps, and close runs on unmount', () => {
    const { container, unmount } = render(<MockupFrame {...mockupFrameProps(page, true, 'Mockup: m.html', () => {})} memory={OPENING} />);
    expect(port.open).toHaveBeenCalledTimes(1);
    expect(port.open.mock.calls[0]![0]).toBe(container.querySelector('iframe'));
    expect(port.open.mock.calls[0]![1]).toBe(OPENING);
    expect(port.open.mock.calls[0]![2]).toBe(port.deps);
    expect(port.close).not.toHaveBeenCalled();
    unmount();
    expect(port.close).toHaveBeenCalledTimes(1);
  });

  it('a re-render does not open a second port; the load events are no part of it', () => {
    const view = render(<MockupFrame {...mockupFrameProps(page, true, 'Mockup: m.html', () => {})} memory={OPENING} />);
    view.rerender(<MockupFrame {...mockupFrameProps(page, true, 'Mockup: m.html', () => {})} memory={OPENING} />);
    fireEvent.load(view.container.querySelector('iframe')!);
    expect(port.open).toHaveBeenCalledTimes(1);
  });

  // M2b.3: the view listens to the port's bar, so the frame hands it the port, once, right after it is opened.
  it('onPort is called once with the opened port, after openMemoryPort; never without a port', () => {
    const order: string[] = [];
    const given = { close: port.close, tag: 'the port' };
    port.open.mockImplementation(() => { order.push('open'); return given; });
    const onPort = vi.fn<(p: unknown) => void>(() => { order.push('onPort'); });
    const view = render(<MockupFrame {...mockupFrameProps(page, true, 'Mockup: m.html', () => {})} memory={OPENING} onPort={onPort} />);
    view.rerender(<MockupFrame {...mockupFrameProps(page, true, 'Mockup: m.html', () => {})} memory={OPENING} onPort={onPort} />);
    expect(onPort).toHaveBeenCalledTimes(1);
    expect(onPort.mock.calls[0]![0]).toBe(given);
    expect(order).toEqual(['open', 'onPort']);
    view.unmount();
    const none = vi.fn<(p: unknown) => void>();
    render(<MockupFrame {...mockupFrameProps(page, true, 'Mockup: m.html', () => {})} onPort={none} />);
    render(<MockupFrame {...mockupFrameProps(page, false, 'Mockup: m.html', () => {})} memory={OPENING} onPort={none} />);
    expect(none).not.toHaveBeenCalled();
  });

  it('without the prop nothing is opened, and the frame is as it was', () => {
    const { container, unmount } = frameOf(page, true);
    expect(port.open).not.toHaveBeenCalled();
    expect(container.querySelector('iframe')!.getAttribute('sandbox')).toBe('allow-scripts');
    unmount();
    expect(port.close).not.toHaveBeenCalled();
  });

  // Design §7.1 (brief point 6 of wave M2b): the port is a scripted page's. A static frame has no script to ask a port for
  // anything, so the frame opens none whatever `memory` says; the view never passes it so, and this is the wall behind that.
  it('with the prop but without scripts nothing is opened; the same frame with scripts opens one', () => {
    const off = render(<MockupFrame {...mockupFrameProps(page, false, 'Mockup: m.html', () => {})} memory={OPENING} />);
    expect(port.open).not.toHaveBeenCalled();
    expect(off.container.querySelector('iframe')!.getAttribute('sandbox')).toBe('');
    off.unmount();
    expect(port.close).not.toHaveBeenCalled();
    const on = render(<MockupFrame {...mockupFrameProps(page, true, 'Mockup: m.html', () => {})} memory={OPENING} />);
    expect(port.open).toHaveBeenCalledTimes(1);
    expect(on.container.querySelector('iframe')!.getAttribute('sandbox')).toBe('allow-scripts');
  });
});
