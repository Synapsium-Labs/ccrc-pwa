// The flow's diagram (flows design 2026-11-19 §9): two opposite arrows between the same blocks run in their own lanes,
// so neither line nor label is drawn over the other (measured on a phone, 2026-11-19).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { skeletonFlowDoc } from '../../shared/flows';
import { FlowDiagram } from '../src/flows/FlowDiagram';
import { addStepAfter, setTarget } from '../src/flows/flowEdits';

afterEach(cleanup);

describe('the flow diagram', () => {
  it('draws a pair of opposite arrows apart, each label beside its own arrow', () => {
    const doc = skeletonFlowDoc('x');
    doc.blocks.push(
      { id: 'a', kind: 'instruction', title: 'A', role: 'worker', outcomes: ['go'], at: { x: 0, y: 400 } },
      { id: 'b', kind: 'gate', title: 'B', role: 'operator', gate: { kind: 'approval' }, outcomes: ['back'], at: { x: 300, y: 400 } },
    );
    doc.edges.push({ from: 'a', outcome: 'go', to: 'b' }, { from: 'b', outcome: 'back', to: 'a' });
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    const groups = [...container.querySelectorAll('g')].filter((g) => ['go', 'back'].includes(g.querySelector('text')?.textContent ?? ''));
    expect(groups).toHaveLength(2);
    const [go, back] = groups.map((g) => ({ d: g.querySelector('path')!.getAttribute('d')!, y: Number(g.querySelector('text')!.getAttribute('y')) }));
    // One line drawn twice is the same points run backwards (review 4445 F7: the old check compared a path to bare numbers
    // and could not fail). Each arrow's points, as [x, y] pairs; the pair drawn over itself would match reversed.
    const points = (d: string): number[][] => {
      const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      return Array.from({ length: n.length / 2 }, (_v, i) => [n[2 * i]!, n[2 * i + 1]!]);
    };
    expect(points(go!.d).length).toBeGreaterThanOrEqual(2);
    expect(points(go!.d)).not.toEqual(points(back!.d).reverse());
    expect(Math.abs(go!.y - back!.y)).toBeGreaterThanOrEqual(20);
  });

  it('sits on the page background, never the terminal well', () => {
    const { container } = render(<FlowDiagram doc={skeletonFlowDoc('x')} selected={null} />);
    expect(container.firstElementChild!.className).toContain('bg-page');
    expect(container.firstElementChild!.className).not.toContain('bg-well');
  });

  it('loops a fix round in one row under the blocks, never across them', () => {
    const r = addStepAfter(skeletonFlowDoc('x'), 'dispatch')!;
    const doc = setTarget(r.doc, 'review', 'findings', r.id);
    for (const b of doc.blocks) b.at = { ...b.at, y: 100 };
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    const findings = [...container.querySelectorAll('g')].find((g) => g.querySelector('text')?.textContent === 'findings')!;
    const [, y0] = findings.querySelector('path')!.getAttribute('d')!.slice(1).split(/[ C]/)[0]!.split(',').map(Number);
    expect(y0).toBe(100 + 64);
  });
});

describe('moving steps on the diagram (wave 5a)', () => {
  const doc = skeletonFlowDoc('x');
  const first = doc.blocks[0]!;

  it('takes no input without a move handler: the read-only diagram of wave 1', () => {
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(container.querySelectorAll('[tabindex]'), 'no tab stop').toHaveLength(0);
    expect(container.querySelectorAll('.flow-movable'), 'no grab cursor, no touch capture').toHaveLength(0);
    expect(container.querySelector('svg')!.getAttribute('role'), 'one picture').toBe('img');
    // No pointer handler: a press and a key on a step reach nothing (a handler would need onMove, which is absent).
    const g = [...container.querySelectorAll('g')].find((x) => x.textContent?.includes(first.title))!;
    fireEvent.pointerDown(g, { clientX: 0, clientY: 0, pointerId: 1, button: 0 });
    fireEvent.pointerUp(g, { clientX: 80, clientY: 80, pointerId: 1 });
    fireEvent.keyDown(g, { key: 'ArrowRight' });
    expect(g.getAttribute('transform')).toBe(`translate(${first.at.x},${first.at.y})`);
  });

  it('with a move handler every step is a button in the tab order, inside a group, not a picture', () => {
    const { container } = render(<FlowDiagram doc={doc} selected={null} onMove={() => undefined} />);
    expect(screen.getAllByRole('button')).toHaveLength(doc.blocks.length);
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('tabindex')).toBe('0');
    expect(container.querySelector('svg')!.getAttribute('role')).toBe('group');
  });

  it('shows a drag live, before the release', () => {
    render(<FlowDiagram doc={doc} selected={null} onMove={() => undefined} />);
    const step = screen.getByRole('button', { name: `${first.title}: arrow keys move it` });
    fireEvent.pointerDown(step, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerMove(step, { clientX: 30, clientY: 50, pointerId: 1 });
    expect(step.getAttribute('transform')).toBe(`translate(${first.at.x + 20},${first.at.y + 40})`);
    fireEvent.pointerCancel(step, { pointerId: 1 });
    expect(step.getAttribute('transform'), 'a cancelled drag puts it back').toBe(`translate(${first.at.x},${first.at.y})`);
  });

  it('a click no pointer made (assistive tech, detail 0) selects even right after a drag, with or without its own click', () => {
    const onSelect = vi.fn();
    render(<FlowDiagram doc={doc} selected={null} onMove={() => undefined} onSelect={onSelect} />);
    const step = screen.getByRole('button', { name: `${first.title}: arrow keys move it` });
    const drag = (id: number): void => {
      fireEvent.pointerDown(step, { clientX: 10, clientY: 10, pointerId: id, button: 0 });
      fireEvent.pointerMove(step, { clientX: 60, clientY: 10, pointerId: id });
      fireEvent.pointerUp(step, { clientX: 60, clientY: 10, pointerId: id });
    };
    drag(1);   // a touch drag: it ends with no click, so the flag is not spent
    fireEvent.click(step, { detail: 0 });
    expect(onSelect).toHaveBeenCalledTimes(1);
    drag(2);
    fireEvent.click(step, { detail: 1 });   // a mouse drag's own click, spent
    fireEvent.click(step, { detail: 0 });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('a touch that starts on a step is held (no pan), one on the empty canvas is not; a touch tap selects on release', () => {
    const onSelect = vi.fn();
    const { container } = render(<FlowDiagram doc={doc} selected={null} onMove={() => undefined} onSelect={onSelect} />);
    const step = screen.getByRole('button', { name: `${first.title}: arrow keys move it` });
    // fireEvent answers false when a listener cancelled the event.
    expect(fireEvent.touchStart(step.querySelector('rect')!, { touches: [{ clientX: 1, clientY: 1 }] }), 'held').toBe(false);
    expect(fireEvent.touchStart(container.querySelector('svg')!, { touches: [{ clientX: 1, clientY: 1 }] }), 'the canvas pans').toBe(true);
    fireEvent.pointerDown(step, { clientX: 10, clientY: 10, pointerId: 3, button: 0, pointerType: 'touch' });
    fireEvent.pointerUp(step, { clientX: 11, clientY: 10, pointerId: 3, pointerType: 'touch' });
    expect(onSelect).toHaveBeenCalledWith(first.id);
  });

  it('the read-only diagram holds no touch: the page pans over it', () => {
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    const g = [...container.querySelectorAll('g')].find((x) => x.textContent?.includes(first.title))!;
    expect(fireEvent.touchStart(g, { touches: [{ clientX: 1, clientY: 1 }] })).toBe(true);
  });

  it('a press that travels under 4 px is a click, not a move; Space selects too', () => {
    const onMove = vi.fn();
    const onSelect = vi.fn();
    render(<FlowDiagram doc={doc} selected={null} onMove={onMove} onSelect={onSelect} />);
    const step = screen.getByRole('button', { name: `${first.title}: arrow keys move it` });
    fireEvent.pointerDown(step, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerUp(step, { clientX: 12, clientY: 11, pointerId: 1 });
    fireEvent.click(step, { detail: 1 });
    expect(onMove).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(step, { clientX: 10, clientY: 10, pointerId: 2, button: 0 });
    fireEvent.pointerUp(step, { clientX: 12, clientY: 12, pointerId: 2 });
    expect(onMove, 'four pixels is a drag').toHaveBeenCalledTimes(1);
    fireEvent.keyDown(step, { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('moves a step with the arrow keys, a grid step at a time, five with Shift', () => {
    const onMove = vi.fn();
    render(<FlowDiagram doc={doc} selected={null} onMove={onMove} onSelect={() => undefined} />);
    const step = screen.getByRole('button', { name: `${first.title}: arrow keys move it` });
    fireEvent.keyDown(step, { key: 'ArrowRight' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: first.at.x + 8, y: first.at.y });
    fireEvent.keyDown(step, { key: 'ArrowDown', shiftKey: true });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: first.at.x, y: first.at.y + 40 });
  });

  it('drags a step by the pointer; a click without a drag, Enter or Space selects it', () => {
    const onMove = vi.fn();
    const onSelect = vi.fn();
    render(<FlowDiagram doc={doc} selected={null} onMove={onMove} onSelect={onSelect} />);
    const step = screen.getByRole('button', { name: `${first.title}: arrow keys move it` });
    fireEvent.pointerDown(step, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerMove(step, { clientX: 50, clientY: 26, pointerId: 1 });
    fireEvent.pointerUp(step, { clientX: 50, clientY: 26, pointerId: 1 });
    expect(onMove).toHaveBeenCalledWith(first.id, { x: first.at.x + 40, y: first.at.y + 16 });
    fireEvent.click(step, { detail: 1 });   // the click a drag ends with selects nothing (a pointer's click counts 1 and up)
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.pointerDown(step, { clientX: 10, clientY: 10, pointerId: 2, button: 0 });
    fireEvent.pointerUp(step, { clientX: 11, clientY: 10, pointerId: 2 });
    expect(onMove).toHaveBeenCalledTimes(1);
    fireEvent.click(step, { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith(first.id);
    fireEvent.keyDown(step, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });
});
