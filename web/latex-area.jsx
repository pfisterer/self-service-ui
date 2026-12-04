import { useQuery } from '@tanstack/react-query';
import { Anchor, Group, Text } from '@mantine/core';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cloudProjectsEnabled, overleafUrl } from '/features.js';
import { useAuth } from '/providers/auth.jsx';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { useCloudStatus } from '/projects/cloud-status.jsx';
import { projectKeys } from '/projects/query-keys.js';
import { catalogKinds, isRetired, projectKinds, ROOT_NODE_ID, UNLIMITED_QUOTA, visibleResources } from '/projects/util-project.jsx';

// latexArea decides how the LaTeX area shows, like the AI service's areas (ai-areas.jsx): "member" (a project of the viewer holds LaTeX resources, one from before access came from the budgets), "offer" (a budget in reach offers LaTeX, which is the access to Overleaf itself, shown as one line, OverleafAccessLine) or null (hidden, also wherever the catalogue has no LaTeX resources, e.g. when the gate latex is closed to the viewer). Unlike Workspaces and LLM there is no service of its own to ask: membership is the viewer's projects in the projects API.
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

// The resources of the area (os-mgt-api, provider latex) and the compile time it presets where the catalogue names no max.
const COMPILE = 'latex-compile-seconds';
const AI = 'latex-ai';
const DEFAULT_COMPILE_SECONDS = 180;

// offeredValue is what one budget offers of a resource, as os-mgt-api reads it (latex.AccessOf): in its scope (available_resources), its value capped at ceiling; unlimited is the ceiling, unnamed too but only at the root; anywhere else a missing key is 0, a hard cap of a budget's own limit (a budget inheriting its parent's limit arrives with that limit already), so no offer.
function offeredValue(budget, resources, id, ceiling) {
    if (!visibleResources(resources, budget).some(r => r.id === id)) return 0;
    const v = budget?.limit?.[id];
    if (v > 0) return Math.min(v, ceiling);
    return v === UNLIMITED_QUOTA || ((v === undefined || v === null) && budget?.id === ROOT_NODE_ID) ? ceiling : 0;
}

// overleafAccess is what the budgets in reach (managed or requestable, approved) give in Overleaf, by the same rule as os-mgt-api's GET /v1/areas/latex/access, which Overleaf asks at login: { compileSeconds, ai }, the most generous over the budgets (unlimited = the catalogue's max), or null without access. The gate latex is already in resources: closed, the portal's config has no LaTeX resources (withGatedAreas), and the answer is null.
export function overleafAccess(budgets = [], resources = []) {
    const compile = (resources || []).find(r => r?.id === COMPILE);
    if (!compile) return null;
    const ceiling = compile.max > 0 ? compile.max : Math.max(compile.default || 0, DEFAULT_COMPILE_SECONDS);
    const live = (budgets || []).filter(b => b && (!b.status || b.status === 'approved'));
    const compileSeconds = Math.max(0, ...live.map(b => offeredValue(b, resources, COMPILE, ceiling)));
    if (compileSeconds <= 0) return null;
    const ai = (resources || []).some(r => r?.id === AI) && live.some(b => offeredValue(b, resources, AI, 1) > 0);
    return { compileSeconds, ai };
}

// OverleafAccessLine is overleafAccess as one short line with the way to Overleaf (overleafUrl from the UI's configuration); nothing without access.
export function OverleafAccessLine({ budgets, resources }) {
    const { t } = useTranslation();
    const access = overleafAccess(budgets, resources);
    if (!access) return null;
    return (
        <Group gap={6} wrap="nowrap" align="center">
            <FileText size={16} style={{ flexShrink: 0 }} />
            <Text size="sm">
                {t(access.ai ? 'projects.overleafAccess.lineAi' : 'projects.overleafAccess.line', { seconds: access.compileSeconds })}
                {overleafUrl && <>{' '}<Anchor href={overleafUrl} target="_blank" rel="noopener noreferrer">{t('projects.overleafAccess.open')}</Anchor></>}
            </Text>
        </Group>
    );
}
