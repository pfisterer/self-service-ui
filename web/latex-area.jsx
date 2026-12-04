import { useQuery } from '@tanstack/react-query';
import { Button, Group, Stack, Text } from '@mantine/core';
import { FileText, SquareArrowOutUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cloudProjectsEnabled, overleafUrl } from '/features.js';
import { useAuth } from '/providers/auth.jsx';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { useCloudStatus } from '/projects/cloud-status.jsx';
import { projectKeys } from '/projects/query-keys.js';
import { catalogKinds, hasAutoApprove, isPoolAutoApprove, isRetired, projectKinds, ROOT_NODE_ID, UNLIMITED_QUOTA, visibleResources } from '/projects/util-project.jsx';

// latexArea decides how the LaTeX area shows, like the AI service's areas (ai-areas.jsx): "member" (a project of the viewer holds LaTeX resources, one from before access came from the budgets), "offer" (a budget in reach offers LaTeX; whether that is access to Overleaf, an auto-approve budget granting it at once, shows the one line OverleafAccessLine) or null (hidden, also wherever the catalogue has no LaTeX resources, e.g. when the gate latex is closed to the viewer). Unlike Workspaces and LLM there is no service of its own to ask: membership is the viewer's projects in the projects API.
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

// The resources of the area (os-mgt-api, provider latex) and the compile time and storage it presets where the catalogue names no max.
const COMPILE = 'latex-compile-seconds';
const AI = 'latex-ai';
const STORAGE = 'latex-storage-mb';
const DEFAULT_COMPILE_SECONDS = 180;
const DEFAULT_STORAGE_MB = 1024;

// ceilingOf is what unlimited stands for with a resource: its max in the catalogue, else its default but at least fallback.
const ceilingOf = (r, fallback) => (r.max > 0 ? r.max : Math.max(r.default || 0, fallback));

// offeredValue is what one budget offers of a resource, as os-mgt-api reads it (latex.AccessOf): in its scope (available_resources), its value capped at ceiling; unlimited is the ceiling, unnamed too but only at the root; anywhere else a missing key is 0, a hard cap of a budget's own limit (a budget inheriting its parent's limit arrives with that limit already), so no offer.
function offeredValue(budget, resources, id, ceiling) {
    if (!visibleResources(resources, budget).some(r => r.id === id)) return 0;
    const v = budget?.limit?.[id];
    if (v > 0) return Math.min(v, ceiling);
    return v === UNLIMITED_QUOTA || ((v === undefined || v === null) && budget?.id === ROOT_NODE_ID) ? ceiling : 0;
}

// grantedAtOnce is what one budget grants of a resource without a decision, as os-mgt-api reads it (latex.AccessOf): nothing without auto-approve; else its offer (offeredValue), capped by the per-person limit of the policy where it has one (unlimited there leaves the offer, a missing key is 0).
function grantedAtOnce(budget, resources, id, ceiling) {
    if (!hasAutoApprove(budget)) return 0;
    const offer = offeredValue(budget, resources, id, ceiling);
    if (offer <= 0 || isPoolAutoApprove(budget)) return offer;
    const share = budget.auto_approve.per_requester_limit?.[id];
    if (share === UNLIMITED_QUOTA) return offer;
    return share > 0 ? Math.min(offer, share) : 0;
}

// overleafAccess is what the viewer gets in Overleaf, by the same rule as os-mgt-api's GET /v1/areas/latex/access, which Overleaf asks at login: a root admin always (the catalogue's max, AI on); anybody else by the approved budgets with auto-approve they may request from (eligible), what those grant at once, the most generous value (unlimited = the catalogue's max) and the AI from any of them; the storage (latex-storage-mb, MB) read like the compile time, the most generous value, without deciding access (0 where none grants it). { compileSeconds, ai, storageMb }, or null without access, and wherever the portal's config has no LaTeX resources (the gate latex closed to the viewer: the area and this line stay hidden).
export function overleafAccess(budgets = [], resources = [], isRoot = false) {
    const compile = (resources || []).find(r => r?.id === COMPILE);
    if (!compile) return null;
    const ceiling = ceilingOf(compile, DEFAULT_COMPILE_SECONDS);
    const withAi = (resources || []).some(r => r?.id === AI);
    const storage = (resources || []).find(r => r?.id === STORAGE);
    const storageCeiling = storage ? ceilingOf(storage, DEFAULT_STORAGE_MB) : 0;
    if (isRoot) return { compileSeconds: ceiling, ai: withAi, storageMb: storageCeiling };
    const live = (budgets || []).filter(b => b && (!b.status || b.status === 'approved'));
    const compileSeconds = Math.max(0, ...live.map(b => grantedAtOnce(b, resources, COMPILE, ceiling)));
    if (compileSeconds <= 0) return null;
    const storageMb = storage ? Math.max(0, ...live.map(b => grantedAtOnce(b, resources, STORAGE, storageCeiling))) : 0;
    return { compileSeconds, ai: withAi && live.some(b => grantedAtOnce(b, resources, AI, 1) > 0), storageMb };
}

// OverleafAccessLine is overleafAccess as one short line with the way to Overleaf (overleafUrl from the UI's configuration), naming the storage where some is granted; nothing without access. budgets: the ones the viewer may request from (eligible); isRoot: a root admin, not acting for anybody.
export function OverleafAccessLine({ budgets, resources, isRoot = false }) {
    const { t } = useTranslation();
    const access = overleafAccess(budgets, resources, isRoot);
    if (!access) return null;
    return (
        <Stack gap="xs" align="flex-start">
            <Group gap={6} wrap="nowrap" align="center">
                <FileText size={16} style={{ flexShrink: 0 }} />
                <Text size="sm">
                    {t(`projects.overleafAccess.${access.storageMb > 0 ? 'lineStorage' : 'line'}${access.ai ? 'Ai' : ''}`, { seconds: access.compileSeconds, mb: access.storageMb })}
                </Text>
            </Group>
            {overleafUrl && (
                <Button component="a" href={overleafUrl} target="_blank" rel="noopener noreferrer" size="xs" rightSection={<SquareArrowOutUpRight size={14} />}>
                    {t('projects.overleafAccess.open')}
                </Button>
            )}
        </Stack>
    );
}
