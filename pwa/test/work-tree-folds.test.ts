// The Work map tree's fold memory (desktop polish wave 234; spec 3.2: "the operator's own folds are remembered per programme
// in this browser"). One key through the one storage port; an absent, corrupt or unreadable store reads as nothing stored,
// and a fold that cannot be saved still folds for the visit (the caller keeps it in state).
import { describe, expect, it } from 'vitest';
import { memoryStorage, type StoragePort } from '../src/lib/storage';
import { FOLDS_KEY, foldsFor, rememberFold } from '../src/ledgers/workTreeFolds';

const store = (): (() => Storage) => { const s = memoryStorage(); return () => s; };

describe('the fold memory', () => {
  it('remembers a fold per programme and row, under one key', () => {
    const from = store();
    expect(rememberFold('prog-a', 'epic:epic-a', false, from)).toBe(true);
    expect(rememberFold('prog-a', 'phase:p1', true, from)).toBe(true);
    expect(rememberFold('prog-b', 'epic:epic-a', true, from)).toBe(true);
    expect([...foldsFor('prog-a', from)]).toEqual([['epic:epic-a', false], ['phase:p1', true]]);
    expect([...foldsFor('prog-b', from)]).toEqual([['epic:epic-a', true]]);
    expect(FOLDS_KEY).toBe('ccrc.programme-folds.v1');
    expect(Object.keys(JSON.parse(from().getItem(FOLDS_KEY) ?? '{}'))).toEqual(['prog-a', 'prog-b']);
  });

  it('a later toggle of the same row replaces the earlier one', () => {
    const from = store();
    rememberFold('prog-a', 'epic:epic-a', false, from);
    rememberFold('prog-a', 'epic:epic-a', true, from);
    expect([...foldsFor('prog-a', from)]).toEqual([['epic:epic-a', true]]);
  });

  it('nothing stored, a corrupt store and an unreadable one all read as nothing stored', () => {
    expect(foldsFor('prog-a', store()).size).toBe(0);
    const corrupt = store();
    corrupt().setItem(FOLDS_KEY, '{not json');
    expect(foldsFor('prog-a', corrupt).size).toBe(0);
    const throwing = (): StoragePort => ({ getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} });
    expect(foldsFor('prog-a', throwing).size).toBe(0);
    expect(foldsFor('prog-a', () => null).size).toBe(0);
  });

  it('junk in the store is filtered, never trusted, and washes out on the next write', () => {
    const from = store();
    from().setItem(FOLDS_KEY, JSON.stringify({ 'prog-a': { 'epic:a': true, 'epic:b': 'yes', 'epic:c': false }, 'prog-b': [1, 2], 'prog-c': null }));
    expect([...foldsFor('prog-a', from)]).toEqual([['epic:a', true], ['epic:c', false]]);
    expect(foldsFor('prog-b', from).size).toBe(0);
    rememberFold('prog-d', 'phase:p1', true, from);
    expect(JSON.parse(from().getItem(FOLDS_KEY) ?? '{}')).toEqual({ 'prog-a': { 'epic:a': true, 'epic:c': false }, 'prog-d': { 'phase:p1': true } });
    const arrayStore = store();
    arrayStore().setItem(FOLDS_KEY, '[1,2]');
    expect(foldsFor('prog-a', arrayStore).size).toBe(0);
  });

  it('a write the store refuses answers false and throws nothing', () => {
    const refusing = (): StoragePort => ({ getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} });
    expect(rememberFold('prog-a', 'epic:a', true, refusing)).toBe(false);
    expect(rememberFold('prog-a', 'epic:a', true, () => null)).toBe(false);
  });

  it('a programme named like a prototype member is stored as its own entry', () => {
    const from = store();
    rememberFold('constructor', 'epic:a', true, from);
    expect([...foldsFor('constructor', from)]).toEqual([['epic:a', true]]);
    expect(foldsFor('toString', from).size).toBe(0);
  });
});
