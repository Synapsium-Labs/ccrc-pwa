// The element observer (session overview card, plan wave B, task B1): `useMeasured` reads the width of the element a ref
// points at, once at mount and on every resize, through one `ResizeObserver`; `useMeasuredColumn` is it with the runs
// column's namer (`columnName`).
//
// CHARACTERISATION FIRST: the `useMeasuredColumn` cases were written against the hook as it stood in `runColumn.ts`, green
// there, before the observer moved into `lib/useMeasured.ts`; the move commit left this file untouched, since it imports
// `useMeasuredColumn` from `runColumn.ts`, which now delegates to `useMeasured`.
//   the first read skipped, or the observer's width ignored ......... "…names the column at mount and on every resize"
//   no first read without an observer ............................... "…measures once where there is no ResizeObserver"
//   an observer left behind on unmount ............................... "…disconnects on unmount"
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { useMeasuredColumn } from '../src/screens/runColumn';

/** A stand-in `ResizeObserver` the test drives: `resize(w)` reports `w` to every live observer. */
function fakeObserver(): { resize: (width: number) => void; live: () => number } {
  const observers = new Set<{ cb: ResizeObserverCallback }>();
  vi.stubGlobal('ResizeObserver', class {
    readonly self = { cb: (() => {}) as ResizeObserverCallback };
    constructor(cb: ResizeObserverCallback) { this.self.cb = cb; }
    observe(): void { observers.add(this.self); }
    unobserve(): void {}
    disconnect(): void { observers.delete(this.self); }
  });
  return {
    resize: (width) => {
      for (const o of [...observers]) {
        act(() => o.cb([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver));
      }
    },
    live: () => observers.size,
  };
}

/** A div whose `clientWidth` reads `width` before any observer reports, measured by the component that renders it (as
 *  the screens do: the element's ref is set before its owner's layout effect runs). */
function ColumnProbe({ width }: { width: number }): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  const name = useMeasuredColumn(ref);
  return (
    <div ref={(el) => {
      ref.current = el;
      if (el !== null) Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
    }}>
      <span data-testid="column">{name ?? 'unmeasured'}</span>
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('useMeasuredColumn (characterised before the move)', () => {
  it('names the column at mount and on every resize', () => {
    const ro = fakeObserver();
    const r = render(<ColumnProbe width={700} />);
    expect(r.getByTestId('column').textContent).toBe('medium');
    ro.resize(1300);
    expect(r.getByTestId('column').textContent).toBe('broad');
    ro.resize(300);
    expect(r.getByTestId('column').textContent).toBe('narrow');
  });

  it('measures once where there is no ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const r = render(<ColumnProbe width={1300} />);
    expect(r.getByTestId('column').textContent).toBe('broad');
  });

  it('disconnects on unmount', () => {
    const ro = fakeObserver();
    const r = render(<ColumnProbe width={700} />);
    expect(ro.live()).toBe(1);
    r.unmount();
    expect(ro.live()).toBe(0);
  });
});
