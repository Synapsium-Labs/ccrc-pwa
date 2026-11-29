// Overlord W2, request ids B (Task B3): `requestCitationsOf` and its CoordStore delegate `requestCitations`, the quote's input: one
// request's cited message ids and hashes, by message id. Fixture databases in temp dirs only; rows are planted by hand.
import { copyFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openCoordDb } from '../src/coord/db.js';
import { requestCitationsOf } from '../src/coord/overlordRequestStore.js';
import { CoordStore } from '../src/coord/store.js';
import { mkTmp } from './tmpHelpers.js';

let template: string | null = null;
/** A migrated coord.db copied from one template so a case does not replay every migration. */
function migrated(): DatabaseSync {
  if (template === null) {
    template = path.join(mkTmp('ccrc-request-citations-template-'), 'coord.db');
    openCoordDb(template).close();
  }
  const file = path.join(mkTmp('ccrc-request-citations-'), 'coord.db');
  copyFileSync(template, file);
  return openCoordDb(file);
}
const withDb = (fn: (db: DatabaseSync) => void): void => {
  const db = migrated();
  try { fn(db); } finally { if (db.isOpen) db.close(); }
};
const plant = (db: DatabaseSync, requestId: number, messageId: unknown, sha256: string, root: 0 | 1 = 0): void => {
  db.prepare('INSERT INTO overlord_request_messages (requestId, messageId, sha256, root, at) VALUES (?, ?, ?, ?, 1)')
    .run(requestId, messageId as number, sha256, root);
};

describe('requestCitationsOf', () => {
  it('answers the asked request\'s citations only, by message id, each with its hash', () => {
    withDb((db) => {
      plant(db, 1, 30, 'hash-30', 1); plant(db, 1, 10, 'hash-10'); plant(db, 1, 20, 'hash-20');
      plant(db, 2, 15, 'hash-15'); plant(db, 2, 25, 'hash-25');
      expect(requestCitationsOf(db, 1)).toEqual([
        { messageId: 10, sha256: 'hash-10' }, { messageId: 20, sha256: 'hash-20' }, { messageId: 30, sha256: 'hash-30' }]);
      expect(requestCitationsOf(db, 2)).toEqual([{ messageId: 15, sha256: 'hash-15' }, { messageId: 25, sha256: 'hash-25' }]);
    });
  });

  it('a request with no citation answers an empty list', () => {
    withDb((db) => {
      plant(db, 1, 10, 'hash-10');
      expect(requestCitationsOf(db, 99)).toEqual([]);
    });
  });

  it('a row with a non-integer message id throws, rather than being dropped or coerced', () => {
    withDb((db) => {
      plant(db, 1, 'not-a-number', 'hash');
      expect(() => requestCitationsOf(db, 1)).toThrow();
    });
    withDb((db) => {
      plant(db, 1, 1.5, 'hash');
      expect(() => requestCitationsOf(db, 1)).toThrow();
    });
  });

  it('a row with an empty hash throws', () => {
    withDb((db) => {
      plant(db, 1, 10, '');
      expect(() => requestCitationsOf(db, 1)).toThrow();
    });
  });
});

describe('CoordStore.requestCitations', () => {
  it('delegates: the same rows in the same order, and the same throw', () => {
    const db = migrated();
    try {
      plant(db, 1, 20, 'hash-20'); plant(db, 1, 10, 'hash-10'); plant(db, 2, 5, 'hash-5');
      const coord = new CoordStore(db);
      expect(coord.requestCitations(1)).toEqual([{ messageId: 10, sha256: 'hash-10' }, { messageId: 20, sha256: 'hash-20' }]);
      expect(coord.requestCitations(3)).toEqual([]);
      plant(db, 4, 7, '');
      expect(() => coord.requestCitations(4)).toThrow();
    } finally { if (db.isOpen) db.close(); }
  });
});
