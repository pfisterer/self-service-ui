import { useQuery } from '@tanstack/react-query';
import { cloudProjectsEnabled } from '/features.js';
import { useAuth } from '/providers/auth.jsx';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { useCloudStatus } from '/projects/cloud-status.jsx';
import { projectKeys } from '/projects/query-keys.js';
import { catalogKinds, isRetired, projectKinds } from '/projects/util-project.jsx';

// latexArea decides how the LaTeX area shows, like the AI service's areas (ai-areas.jsx): "member" (a project of the viewer holds LaTeX resources), "offer" (only the way to a project, when a budget in reach offers one) or null (hidden, also wherever the catalogue has no LaTeX resources). Unlike Workspaces and LLM there is no service of its own to ask: membership is the viewer's projects in the projects API.
export function latexArea({ resources = [], mine = [], offered = [] } = {}) {
    if (!catalogKinds(resources).includes('latex')) return null;
    if (mine.some(n => !isRetired(n) && projectKinds(n, resources).includes('latex'))) return 'member';
    return offered.includes('latex') ? 'offer' : null;
}

// useLatexArea is latexArea for the current viewer, for the navigation and the start page. Its projects are asked for only where the catalogue has LaTeX resources, under the same keys as the project lists, so the quick start's refresh of the projects shows the menu at once.
export function useLatexArea() {
    const api = useNodesApi();
    const { user } = useAuth();
    const { offered } = useCloudStatus();
    const enabled = cloudProjectsEnabled && !!api && !!user;
    const config = useQuery({ queryKey: projectKeys.config(), queryFn: () => api.getConfig(), enabled, retry: false });
    const resources = config.data?.resources ?? [];
    const withLatex = catalogKinds(resources).includes('latex');
    const mine = useQuery({ queryKey: projectKeys.mine(), queryFn: () => api.listMine(), enabled: enabled && withLatex });
    if (!enabled) return null;
    return latexArea({ resources, mine: mine.data?.items ?? [], offered });
}
