// An absolute link to this console's own Docs page answers its root-relative form (session document drawer, spec 2026-11-30
// §3.1 row L4 and the paragraph after §3.2's table; plan build wave 3, Task 3.1). Placeholders only: origin
// `https://console.example`, project `project-a`.
import { describe, expect, it } from 'vitest';
import { sameOriginDocsHref } from '../src/lib/sameOriginDocs';

const ORIGIN = 'https://console.example';

describe('sameOriginDocsHref', () => {
  it.each([
    [`${ORIGIN}/docs/project-a/specs/a.md?ref=ws/x#sec`, '/docs/project-a/specs/a.md?ref=ws/x#sec'],
    [`${ORIGIN}/docs/project-a/specs/a.md`, '/docs/project-a/specs/a.md'],
    [`${ORIGIN}/docs`, '/docs'],
    [`${ORIGIN}/docs/project-a`, '/docs/project-a'],
  ])('%j answers %j', (text, want) => {
    expect(sameOriginDocsHref(text, ORIGIN)).toBe(want);
  });

  it('answers a local origin with a port when scheme and port match', () => {
    expect(sameOriginDocsHref('http://localhost:5173/docs/project-a/plans/p.md#x', 'http://localhost:5173'))
      .toBe('/docs/project-a/plans/p.md#x');
  });

  it.each([
    ['this origin\'s non-Docs page', `${ORIGIN}/sessions/x`],
    ['another origin\'s Docs-shaped path', 'https://other.example/docs/project-a/specs/a.md'],
    ['a different port', 'https://console.example:8443/docs/project-a/specs/a.md'],
    ['a different scheme', 'http://console.example/docs/project-a/specs/a.md'],
    ['user info with a password', 'https://u:p@console.example/docs/project-a/specs/a.md'],
    ['user info with a name', 'https://u@console.example/docs/project-a/specs/a.md'],
    ['a protocol-relative form', '//console.example/docs/project-a/specs/a.md'],
    ['an ftp address', 'ftp://console.example/docs/project-a/specs/a.md'],
    ['a javascript address', 'javascript:alert(1)'],
    ['a relative path', '/docs/project-a/specs/a.md'],
    ['a bare relative path', 'docs/project-a/specs/a.md'],
    ['unparsable text', 'https://'],
    ['empty text', ''],
  ])('%s answers null', (_what, text) => {
    expect(sameOriginDocsHref(text, ORIGIN)).toBeNull();
  });
});
