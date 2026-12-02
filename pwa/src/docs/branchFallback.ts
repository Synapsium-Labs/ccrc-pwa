import type { DocsFailure, DocsPageLocation } from '../../../shared/docs';
import { docsPageUrl } from '../../../shared/docs';
import { defaultBranchOf, type DocsSettings } from '../../../shared/docsTracker';
import { docsLocation } from './docLinkTarget';

/** Only an unresolved configured branch falls back. A failed fetch, an explicit different ref, or a version pin does not. */
export function docsDefaultBranchFallback(
  page: DocsPageLocation, failure: DocsFailure | null, settings?: DocsSettings,
): { href: string; branch: string } | null {
  if (failure !== 'unresolved-ref' || settings === undefined || page.kind === 'index' || page.ref?.kind !== 'bare'
    || (page.kind === 'path' && page.at !== null)) return null;
  const branch = defaultBranchOf(settings, page.project);
  if (branch !== page.ref.name) return null;
  return { branch, href: docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref: null })) };
}
