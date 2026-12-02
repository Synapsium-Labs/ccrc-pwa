// The flow's diagram (flows design 2026-11-19 §9): two opposite arrows between the same blocks run in their own lanes,
// so neither line nor label is drawn over the other (measured on a phone, 2026-11-19).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { skeletonFlowDoc, type FlowDoc } from '../../shared/flows';
import { FlowDiagram } from '../src/flows/FlowDiagram';
import { addStepAfter, setTarget } from '../src/flows/flowEdits';
import { stepButtonName } from '../src/flows/flowWords';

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
  const second = doc.blocks[1]!;
  const place = (x: number, y: number): string => `translate(${x},${y})`;
  const mount = (over: { doc?: FlowDoc; selected?: string | null } = {}) => {
    const onMove = vi.fn();
    const onSelect = vi.fn();
    const r = render(<FlowDiagram doc={over.doc ?? doc} selected={over.selected ?? null} onMove={onMove} onSelect={onSelect} />);
    const step = (b = first) => screen.getByRole('button', { name: stepButtonName(b) });
    return { ...r, onMove, onSelect, step };
  };
  const press = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: id, button: 0, ...more });
  };
  const moveTo = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: id, ...more });
  };
  const release = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerUp(el, { clientX: x, clientY: y, pointerId: id, ...more });
  };

  it('takes no input without a move handler: the read-only diagram of wave 1', () => {
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(container.querySelectorAll('[tabindex]'), 'no tab stop').toHaveLength(0);
    expect(container.querySelectorAll('.flow-movable'), 'no grab cursor, no touch capture').toHaveLength(0);
    expect(container.querySelectorAll('.flow-focus'), 'no focus ring').toHaveLength(0);
    expect(container.querySelector('svg')!.getAttribute('role'), 'one picture').toBe('img');
    // No pointer handler: a press, a move and a release, and a key, on a step reach nothing.
    const g = [...container.querySelectorAll('g')].find((x) => x.textContent?.includes(first.title))!;
    press(g, 1, 0, 0);
    moveTo(g, 1, 80, 80);
    expect(g.getAttribute('transform'), 'no live drag').toBe(place(first.at.x, first.at.y));
    release(g, 1, 80, 80);
    fireEvent.keyDown(g, { key: 'ArrowRight' });
    expect(g.getAttribute('transform')).toBe(place(first.at.x, first.at.y));
    expect(fireEvent.touchMove(g, { touches: [{ clientX: 1, clientY: 1 }] }), 'the page pans over it').toBe(true);
  });

  it('with a move handler every step is a button in the tab order, inside a group; only the selected one is pressed', () => {
    const { container } = mount({ selected: second.id });
    expect(screen.getAllByRole('button')).toHaveLength(doc.blocks.length);
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('tabindex')).toBe('0');
    expect(container.querySelector('svg')!.getAttribute('role')).toBe('group');
    expect(screen.getByRole('button', { name: stepButtonName(second) }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: stepButtonName(first) }).getAttribute('aria-pressed')).toBe('false');
  });

  it("names a step by its own text, says when it is ccrc's locked one, and keeps the outcome words out of the tree", () => {
    const { container, step } = mount();
    expect(step().getAttribute('aria-label')).toBe(`${first.title}, protocol, locked, ${first.role}: arrow keys move it`);
    const edgeWords = doc.edges.map((e) => e.outcome);
    const exposed = [...container.querySelectorAll('svg > g')].filter((g) => g.getAttribute('aria-hidden') !== 'true'
      && edgeWords.includes(g.querySelector('text')?.textContent ?? ''));
    expect(exposed, 'every edge group is aria-hidden').toEqual([]);
  });

  it('draws a focus ring a selected step never draws: inside the edge, on every movable step, selected or not', () => {
    const { container } = mount({ selected: first.id });
    const rings = container.querySelectorAll('.flow-movable > rect.flow-focus');
    expect(rings).toHaveLength(doc.blocks.length);
    // The selected look is the edge (the first rect) in the accent; the ring is a second rect, inset, with no paint of its own
    // until :focus-visible (flows.css; the browser file measures the paint).
    const sel = screen.getByRole('button', { name: stepButtonName(first) });
    const [edge, ring] = [...sel.querySelectorAll('rect')];
    expect(edge!.getAttribute('style')).toContain('var(--accent)');
    expect(ring!.getAttribute('class')).toBe('flow-focus');
    expect(Number(ring!.getAttribute('x'))).toBeGreaterThan(0);
    expect(ring!.getAttribute('style')).toBeNull();
  });

  it('moves a step with the arrow keys, a grid step at a time, five with Shift', () => {
    const { onMove, step } = mount();
    fireEvent.keyDown(step(), { key: 'ArrowRight' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: first.at.x + 8, y: first.at.y });
    fireEvent.keyDown(step(), { key: 'ArrowDown', shiftKey: true });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: first.at.x, y: first.at.y + 40 });
  });

  it('leaves a key with Alt, Ctrl or Meta held to the browser', () => {
    const { onMove, onSelect, step } = mount();
    // fireEvent answers false when a listener cancelled the event.
    expect(fireEvent.keyDown(step(), { key: 'ArrowLeft', altKey: true })).toBe(true);
    expect(fireEvent.keyDown(step(), { key: 'ArrowRight', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(step(), { key: 'ArrowUp', metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(step(), { key: 'Enter', ctrlKey: true })).toBe(true);
    expect(onMove).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('takes an off-grid step to the next grid line in the key direction on its first press', () => {
    const off: FlowDoc = { ...doc, blocks: doc.blocks.map((b) => (b.id === first.id ? { ...b, at: { x: 27, y: 99 } } : b)) };
    const { onMove, step } = mount({ doc: off });
    const s = step(off.blocks[0]);
    fireEvent.keyDown(s, { key: 'ArrowRight' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 32, y: 99 });
    fireEvent.keyDown(s, { key: 'ArrowLeft' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 24, y: 99 });
    fireEvent.keyDown(s, { key: 'ArrowDown' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 27, y: 104 });
    fireEvent.keyDown(s, { key: 'ArrowUp', shiftKey: true });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 27, y: 64 });
  });

  it('drags a step by the pointer; a click without a drag, Enter or Space selects it', () => {
    const { onMove, onSelect, step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 1, 50, 26);
    release(step(), 1, 50, 26);
    expect(onMove).toHaveBeenCalledWith(first.id, { x: first.at.x + 40, y: first.at.y + 16 });
    fireEvent.click(step(), { detail: 1 });   // the click a drag ends with selects nothing (a pointer's click counts 1 and up)
    expect(onSelect).not.toHaveBeenCalled();
    press(step(), 2, 10, 10);
    release(step(), 2, 11, 10);
    expect(onMove).toHaveBeenCalledTimes(1);
    fireEvent.click(step(), { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith(first.id);
    fireEvent.keyDown(step(), { key: 'Enter' });
    fireEvent.keyDown(step(), { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it('shows a drag live, before the release, and a cancelled drag puts the step back', () => {
    const { step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 1, 30, 50);
    expect(step().getAttribute('transform')).toBe(place(first.at.x + 20, first.at.y + 40));
    fireEvent.pointerCancel(step(), { pointerId: 1 });
    expect(step().getAttribute('transform')).toBe(place(first.at.x, first.at.y));
  });

  it('a drag spends the flag once: the click it ends with selects nothing, the next pointer click selects', () => {
    const { onSelect, step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 1, 60, 10);
    release(step(), 1, 60, 10);
    fireEvent.click(step(), { detail: 1 });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(step(), { detail: 1 });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('a click no pointer made (assistive tech, detail 0) selects even right after a drag, with or without its own click', () => {
    const { onSelect, step } = mount();
    const drag = (id: number): void => { press(step(), id, 10, 10); moveTo(step(), id, 60, 10); release(step(), id, 60, 10); };
    drag(1);   // a touch drag: it ends with no click, so the flag is not spent
    fireEvent.click(step(), { detail: 0 });
    expect(onSelect).toHaveBeenCalledTimes(1);
    drag(2);
    fireEvent.click(step(), { detail: 1 });   // a mouse drag's own click, spent
    fireEvent.click(step(), { detail: 0 });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('a mouse press that travels under 4 px in a straight line is a click; 4 px or more is a drag', () => {
    const { onMove, onSelect, step } = mount();
    press(step(), 1, 10, 10);
    release(step(), 1, 12, 12);   // 2.8 px: a click
    fireEvent.click(step(), { detail: 1 });
    expect(onMove).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(1);
    press(step(), 2, 10, 10);
    release(step(), 2, 13, 13);   // 4.2 px: a drag
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it('holds a one-finger move of a touch on a step; never a touchstart, a two-finger move or the empty canvas', () => {
    const { container, step } = mount();
    const rect = step().querySelector('rect')!;
    const one = { touches: [{ clientX: 1, clientY: 1 }] };
    const two = { touches: [{ clientX: 1, clientY: 1 }, { clientX: 90, clientY: 9 }] };
    // fireEvent answers false when a listener cancelled the event.
    expect(fireEvent.touchMove(rect, one), 'one finger dragging a step: held').toBe(false);
    expect(fireEvent.touchStart(rect, one), "a pinch's first finger lands alone: never held at touchstart").toBe(true);
    expect(fireEvent.touchMove(rect, two), 'two fingers: a pinch zooms').toBe(true);
    expect(fireEvent.touchMove(container.querySelector('svg')!, one), 'the canvas pans').toBe(true);
  });

  it('a touch tap that wobbles under 10 px selects on release and moves nothing; 10 px or more is a drag', () => {
    const { onMove, onSelect, step } = mount();
    const touch = { pointerType: 'touch' };
    press(step(), 3, 10, 10, touch);
    moveTo(step(), 3, 16, 16, touch);
    release(step(), 3, 16, 16, touch);   // 8.5 px of finger wobble
    expect(onSelect).toHaveBeenCalledWith(first.id);
    expect(onMove).not.toHaveBeenCalled();
    press(step(), 4, 10, 10, touch);
    release(step(), 4, 18, 16, touch);   // 10 px: a drag
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('ignores a second pointer while a drag stands: it neither restarts the drag nor ends it', () => {
    const { onMove, step } = mount();
    press(step(), 1, 10, 10);
    press(step(second), 2, 200, 200);
    moveTo(step(), 1, 30, 10);
    expect(step().getAttribute('transform'), 'the first drag stands').toBe(place(first.at.x + 20, first.at.y));
    release(step(second), 2, 260, 260);
    expect(onMove).not.toHaveBeenCalled();
    release(step(), 1, 30, 10);
    expect(onMove).toHaveBeenCalledWith(first.id, { x: first.at.x + 20, y: first.at.y });
  });

  it('drags with the primary button only', () => {
    const { onMove, step } = mount();
    press(step(), 1, 10, 10, { button: 2 });
    moveTo(step(), 1, 60, 60);
    expect(step().getAttribute('transform')).toBe(place(first.at.x, first.at.y));
    release(step(), 1, 60, 60);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("follows only the drag's own pointer: another pointer's move or release changes nothing", () => {
    const { onMove, step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 9, 90, 90);
    expect(step().getAttribute('transform'), "another pointer's move").toBe(place(first.at.x, first.at.y));
    moveTo(step(), 1, 50, 10);
    release(step(), 9, 90, 90);
    expect(onMove, "another pointer's release").not.toHaveBeenCalled();
    expect(step().getAttribute('transform')).toBe(place(first.at.x + 40, first.at.y));
    release(step(), 1, 50, 10);
    expect(onMove).toHaveBeenCalledWith(first.id, { x: first.at.x + 40, y: first.at.y });
  });
});
