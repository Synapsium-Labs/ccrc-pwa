// The face door's body, decided (delegated rulings PR 1; plan `2026-12-03-dr-naming.md` Task 3; review 4849 F5): every
// field the body carries reaches the change, a refusal names the first field it could not take, and a body with none of the
// three is refused `character`, as the door refused one before names existed. Pure: no store, no route.
import { describe, expect, it } from 'vitest';
import { decideFacePost } from '../src/face/faceBody.js';

describe('decideFacePost', () => {
  it('a body with all three fields changes all three', () => {
    expect(decideFacePost({ character: 'orb', name: { character: 'dark-lord', value: ' Skarvex ' }, nameCard: 'ended' })).toEqual({
      kind: 'change',
      change: { character: 'orb', name: { character: 'dark-lord', parsed: { kind: 'name', value: 'Skarvex' } }, nameCard: 'ended' },
    });
  });

  it('each field alone, and an empty name as a clear', () => {
    expect(decideFacePost({ character: 'dark-lord' })).toEqual({ kind: 'change', change: { character: 'dark-lord' } });
    expect(decideFacePost({ name: { character: 'orb', value: '' } }))
      .toEqual({ kind: 'change', change: { name: { character: 'orb', parsed: { kind: 'clear' } } } });
    expect(decideFacePost({ nameCard: 'ended' })).toEqual({ kind: 'change', change: { nameCard: 'ended' } });
  });

  it('a field it cannot take refuses the whole body, naming that field', () => {
    const good = { character: 'orb', name: { character: 'orb', value: 'Lumirel' }, nameCard: 'ended' };
    expect(decideFacePost({ ...good, character: 'cat' })).toEqual({ kind: 'refused', detail: 'character' });
    expect(decideFacePost({ ...good, name: { character: 'cat', value: 'Lumirel' } })).toEqual({ kind: 'refused', detail: 'name' });
    expect(decideFacePost({ ...good, name: { character: 'orb', value: 'Lu"mirel' } })).toEqual({ kind: 'refused', detail: 'name' });
    expect(decideFacePost({ ...good, name: 'Lumirel' })).toEqual({ kind: 'refused', detail: 'name' });
    expect(decideFacePost({ ...good, nameCard: 'open' })).toEqual({ kind: 'refused', detail: 'nameCard' });
  });

  it('poolUsed names one pool row by its id and its character, alone or beside the other fields (the name pool; review 4890 F7)', () => {
    expect(decideFacePost({ poolUsed: { id: 7, character: 'dark-lord' } }))
      .toEqual({ kind: 'change', change: { poolUsed: { id: 7, character: 'dark-lord' } } });
    expect(decideFacePost({ name: { character: 'orb', value: 'Lumirel' }, poolUsed: { id: 3, character: 'orb' } })).toEqual({
      kind: 'change',
      change: { name: { character: 'orb', parsed: { kind: 'name', value: 'Lumirel' } }, poolUsed: { id: 3, character: 'orb' } },
    });
  });

  it('a poolUsed that is not a positive integer id with a known character refuses the whole body, naming poolUsed', () => {
    const c = 'orb';
    for (const bad of [7, '7', null, [7, c], { id: 7 }, { character: c }, { id: 7, character: 'imp' }, { id: 0, character: c },
      { id: -1, character: c }, { id: 1.5, character: c }, { id: '7', character: c }, { id: Number.MAX_SAFE_INTEGER + 1, character: c }]) {
      expect(decideFacePost({ character: 'orb', poolUsed: bad }), JSON.stringify(bad)).toEqual({ kind: 'refused', detail: 'poolUsed' });
    }
  });

  it('an older body, with no poolUsed, decides as before and carries no poolUsed key', () => {
    const d = decideFacePost({ character: 'orb' });
    expect(d).toEqual({ kind: 'change', change: { character: 'orb' } });
    expect(d.kind === 'change' && 'poolUsed' in d.change).toBe(false);
  });

  it('a body with none of the three, or no object at all, is refused character', () => {
    for (const b of [{}, { other: 1 }, null, 'orb', 7, undefined]) {
      expect(decideFacePost(b), JSON.stringify(b)).toEqual({ kind: 'refused', detail: 'character' });
    }
  });
});
