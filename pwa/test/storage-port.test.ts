// The PWA's one storage port (D-7190; W7 Task C7l; ARCH-75 #810): `lib/storage.ts`'s guarded reads, writes and removes.
// A storage that throws (a private window, a preview, blocked storage, a getter that throws on being named) reads null
// and writes nothing; read, write and remove round-trip; and the injectable instance (`memoryStorage`, the one
// `test/setup.ts` installs when the page's storage is unusable) is a working store.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage, pageStorage, readKey, removeKey, rewritingWrites, UNREADABLE, writeKey, writesWhile, type PortWrite, type StoragePort, type StoredRead } from '../src/lib/storage';

const throwing: StoragePort = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('quota'); },
  removeItem: () => { throw new Error('blocked'); },
};

beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });

describe('a storage that throws reads null and writes nothing', () => {
  it('a throwing store: read null, write and remove refused, nothing thrown', () => {
    expect(readKey('key-a', () => throwing)).toBeNull();
    expect(writeKey('key-a', 'v', () => throwing)).toBe(false);
    expect(removeKey('key-a', () => throwing)).toBe(false);
  });

  it('a getter that throws on being named reads null and writes nothing', () => {
    const named = (): StoragePort => { throw new Error('SecurityError'); };
    expect(readKey('key-a', named)).toBeNull();
    expect(writeKey('key-a', 'v', named)).toBe(false);
    expect(removeKey('key-a', named)).toBe(false);
  });

  it('no store at all reads null and writes nothing', () => {
    expect(readKey('key-a', () => null)).toBeNull();
    expect(writeKey('key-a', 'v', () => null)).toBe(false);
    expect(removeKey('key-a', () => null)).toBe(false);
  });

  it('the page store refusing (Storage.prototype throws) reads null and leaves the key unwritten', () => {
    window.localStorage.setItem('key-a', 'before');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(readKey('key-a')).toBeNull();
    expect(writeKey('key-a', 'after')).toBe(false);
    vi.restoreAllMocks();
    expect(window.localStorage.getItem('key-a')).toBe('before');
  });

  it('the unreadable arm: a caller that must tell "threw" from "absent" names its own answer', () => {
    expect(readKey('key-a', () => throwing, UNREADABLE)).toBe(UNREADABLE);
    expect(readKey('key-a', () => null, UNREADABLE)).toBe(UNREADABLE);
    expect(readKey('key-a', pageStorage, UNREADABLE)).toBeNull();
  });
});

describe('read, write and remove round-trip', () => {
  it('over the page store (window.localStorage), byte for byte', () => {
    expect(readKey('key-a')).toBeNull();
    expect(writeKey('key-a', '{"a":1}')).toBe(true);
    expect(window.localStorage.getItem('key-a')).toBe('{"a":1}');
    expect(readKey('key-a')).toBe('{"a":1}');
    expect(removeKey('key-a')).toBe(true);
    expect(readKey('key-a')).toBeNull();
    expect(window.localStorage.getItem('key-a')).toBeNull();
  });

  it('pageStorage is window.localStorage', () => {
    expect(pageStorage()).toBe(window.localStorage);
  });
});

describe('the injectable instance', () => {
  it('memoryStorage is a working Storage of its own, apart from the page store', () => {
    const mem = memoryStorage();
    expect(writeKey('key-a', 'v', () => mem)).toBe(true);
    expect(readKey('key-a', () => mem)).toBe('v');
    expect(mem.length).toBe(1);
    expect(mem.key(0)).toBe('key-a');
    expect(window.localStorage.getItem('key-a')).toBeNull();
    expect(removeKey('key-a', () => mem)).toBe(true);
    expect(mem.getItem('key-a')).toBeNull();
    mem.setItem('key-b', 'w');
    mem.clear();
    expect(mem.length).toBe(0);
  });

  it('memoryStorage stores a string, as Storage does', () => {
    const mem = memoryStorage();
    mem.setItem('key-a', 12 as unknown as string);
    expect(mem.getItem('key-a')).toBe('12');
  });
});

// X2 P5.1 (I-3, C7l): the one-key write rewrite the reader mount hands the library lives in the port's owner.
describe('rewritingWrites', () => {
  /** A rewrite that records what it was asked and answers a set of the act's text plus what is stored, or a removal as a removal. */
  function recordingRewrite(seen: [PortWrite, StoredRead][]): (act: PortWrite, stored: StoredRead) => PortWrite {
    return (act, stored) => {
      seen.push([act, stored]);
      return act.kind === 'remove' ? act : { kind: 'set', value: `${act.value}+${stored.kind === 'text' ? stored.text : stored.kind}` };
    };
  }

  it('rewrites only the named key, from the act and what is stored, and passes every other act through', () => {
    const mem = memoryStorage();
    mem.setItem('key-a', 'old');
    mem.setItem('key-b', 'b0');
    const seen: [PortWrite, StoredRead][] = [];
    const port = rewritingWrites(mem, 'key-a', recordingRewrite(seen));
    port.setItem('key-a', 'new');
    expect(mem.getItem('key-a')).toBe('new+old');
    expect(seen).toEqual([[{ kind: 'set', value: 'new' }, { kind: 'text', text: 'old' }]]);
    port.setItem('key-b', 'b1');
    expect(mem.getItem('key-b')).toBe('b1');
    port.removeItem('key-b');
    expect(mem.getItem('key-b'), 'another key\'s removal is not rewritten').toBeNull();
    expect(seen).toHaveLength(1);
    expect(port.getItem('key-a')).toBe('new+old');
    expect(port.length).toBe(1);
    expect(port.key(0)).toBe('key-a');
    port.setItem('key-a', 'fresh');
    expect(mem.getItem('key-a')).toBe('fresh+new+old');
  });

  it('asks the rewrite about a removal of the named key too, and does what it answers: a removal, or a write', () => {
    const mem = memoryStorage();
    mem.setItem('key-a', 'old');
    const seen: [PortWrite, StoredRead][] = [];
    let answer: PortWrite | null = null;
    const port = rewritingWrites(mem, 'key-a', (act, stored) => { seen.push([act, stored]); return answer ?? act; });
    port.removeItem('key-a');
    expect(mem.getItem('key-a'), 'the rewrite answered the removal').toBeNull();
    expect(seen).toEqual([[{ kind: 'remove' }, { kind: 'text', text: 'old' }]]);
    // Nothing stored: the rewrite is told `absent`, and a removal it answers as a write is a write.
    mem.removeItem('key-a');
    answer = { kind: 'set', value: 'kept' };
    port.removeItem('key-a');
    expect(mem.getItem('key-a'), 'the rewrite answered the removal with a write').toBe('kept');
    expect(seen[1]).toEqual([{ kind: 'remove' }, { kind: 'absent' }]);
  });

  it('tells the rewrite when the read of the stored value threw, apart from nothing stored, and asks it all the same', () => {
    const mem = memoryStorage();
    mem.setItem('key-a', 'old');
    const reads = { throwing: true };
    const flaky = {
      get length() { return mem.length; }, key: (i: number) => mem.key(i), removeItem: (k: string) => mem.removeItem(k),
      setItem: (k: string, v: string) => mem.setItem(k, v),
      getItem: (k: string): string | null => { if (reads.throwing) throw new Error('refused'); return mem.getItem(k); },
    };
    const seen: [PortWrite, StoredRead][] = [];
    const port = rewritingWrites(flaky, 'key-a', recordingRewrite(seen));
    port.setItem('key-a', 'v');
    expect(mem.getItem('key-a'), 'the rewrite\'s answer is written').toBe('v+unreadable');
    port.removeItem('key-a');
    expect(mem.getItem('key-a'), 'the rewrite answered the removal with the removal').toBeNull();
    expect(seen).toEqual([
      [{ kind: 'set', value: 'v' }, { kind: 'unreadable' }],
      [{ kind: 'remove' }, { kind: 'unreadable' }],
    ]);
    // A store that reads and has nothing is `absent`, a different word.
    reads.throwing = false;
    port.setItem('key-a', 'w');
    expect(seen[2]).toEqual([{ kind: 'set', value: 'w' }, { kind: 'absent' }]);
  });
});

// Wave 126 (point 8): the reader mount hands the library a port that writes only while its frame is on the page, so a frame the
// drawer has already taken away cannot remove the reading position with the save it makes as it goes.
describe('writesWhile', () => {
  it('writes and removes while open, drops both once closed, and reads and enumerates either way', () => {
    const mem = memoryStorage();
    mem.setItem('key-a', 'a0');
    const gate = { open: true };
    const port = writesWhile(mem, () => gate.open);
    port.setItem('key-b', 'b0');
    expect(mem.getItem('key-b')).toBe('b0');
    port.removeItem('key-b');
    expect(mem.getItem('key-b'), 'a removal while open removes').toBeNull();
    gate.open = false;
    port.setItem('key-a', 'a1');
    expect(mem.getItem('key-a'), 'a write once closed is dropped').toBe('a0');
    port.removeItem('key-a');
    expect(mem.getItem('key-a'), 'a removal once closed is dropped').toBe('a0');
    expect(port.getItem('key-a'), 'a read once closed still reads').toBe('a0');
    expect(port.length).toBe(1);
    expect(port.key(0)).toBe('key-a');
    gate.open = true;
    port.setItem('key-a', 'a2');
    expect(mem.getItem('key-a'), 'the gate is asked at each write').toBe('a2');
  });
});
