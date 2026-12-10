// Settings › Integrations (D-8932): the services ccrc works with, a section of their own. The
// Linear card and Project linking sat on Security, beside the sign-in gate and the box token, where an operator looking
// for "how do I connect Linear" did not look. They moved here whole: the same cards, the same routes and the same writes.
// The GitHub card is new and read-only.
//
// The order: the Linear keys, then how each project links to a Linear team (which reads those keys' workspaces), then
// GitHub. The Linear read is the frame's (`SettingsDataProvider`); the project list is this section's one read
// (`useProjectList`), handed to both cards that draw from it.
import type { ReactNode } from 'react';
import type { LinearWorkspacesPoll } from '../../fleet/useLinearWorkspaces';
import { LinearSection } from '../LinearSection';
import { DocsFoldersSection } from './DocsFoldersSection';
import { DocsSettingsSection } from './DocsSettingsSection';
import { GitHubCard } from './GitHubCard';
import { PagesThatRememberSection } from './PagesThatRememberSection';
import { ProjectLinkingCard } from './ProjectLinkingCard';
import { useProjectList } from './useProjectList';

export function IntegrationsSection({ linear }: { linear: LinearWorkspacesPoll }): ReactNode {
  const list = useProjectList();
  return (
    <>
      <LinearSection poll={linear} />
      {/* Project linking (D-8147) follows Linear: it takes the Linear card's one workspace list and its legacy row (the
          workspace picker's source) from the frame's read, so it waits on no poll of its own. */}
      <ProjectLinkingCard workspaces={linear.view?.workspaces ?? null} legacy={linear.view?.legacy ?? null} list={list} />
      <GitHubCard list={list.read} />
      {/* The folders outside the projects that Docs may read (X2 P2.4, spec 4.1 "Settings"): its own card, its own reads. */}
      <DocsFoldersSection />
      <DocsSettingsSection list={list.read} />
      {/* Pages that remember (docs interactive pages M2b.5, design §6.5): "a card after the two Docs cards". Its own list read. */}
      <PagesThatRememberSection />
    </>
  );
}
