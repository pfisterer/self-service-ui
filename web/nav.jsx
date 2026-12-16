import { useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { cloudProjectsEnabled, dnsZonesEnabled } from '/features.js';
import { useGroupsMe } from '/groups/use-groups-me.jsx';
import { useCloudStatus } from '/projects/cloud-status.jsx';
import { useDnsPolicyStatus } from '/dyndns/use-policy.jsx';
import { useAiAreasVisible } from '/ai-areas.jsx';
import { useOverleafAccess } from '/latex-area.jsx';
import { navSections } from '/nav-sections.js';
import { useObjectStorageConfig } from '/storage/use-object-storage.js';

// The whole navigation as data, in one place: the header renders it two ways
// (two bars on a wide screen, one vertical list in the burger) and the shell
// needs to know how tall the result is. Three copies of the same link list is
// how the old header drifted apart.
//
// A section is a top-level category. Its `href` is where clicking the category
// itself goes — the first item, so a click never lands on an empty page. Items
// are the second level.

export const HEADER_HEIGHT = 60;
// The second level is a row of the same header block, not a band of its own —
// hence the modest number.
export const SUBNAV_HEIGHT = 40;

// Below this the navigation goes into the burger. Deliberately not Mantine's
// `sm` (768px): the widest case — three categories plus a signed-in user with a
// long address — needs about 900px before the row starts wrapping, and a
// wrapped header looks broken long before it becomes unusable.
// The navigation has up to six main entries plus the account, which need about 1150px, hence `lg`.
export const NAV_BREAKPOINT = 'lg';

// useNav returns the sections the current user may see, plus which section and
// item the current URL is in. Availability is decided here so no caller has to
// repeat it: Cloud Projects only exists where the backend is configured (its
// route is not even registered otherwise), Root Admin only for root admins.
// An entry left out here is still reachable by URL — this decides what the
// menu offers, not what exists.
export function useNav() {
    const [currentPath] = useLocation();
    const { t } = useTranslation();
    const { isRoot, pending, hasBudgets, canRequestBudgets } = useCloudStatus();
    const { hasPolicy, adminEvents, ownEvents } = useDnsPolicyStatus();
    // Which of the AI service's areas are visible, and how (ai-areas.jsx, shared with the footer).
    const { llm, workspaces, llmArea } = useAiAreasVisible();
    // Only for whoever maintains a group (or admins), as the role provider answers.
    const groups = useGroupsMe();
    // Whether the viewer has access to Overleaf: the menu has LaTeX only then.
    const overleaf = useOverleafAccess();
    // Whether the server has object storage: Cloud has the page Objektspeicher only then.
    const objectStorage = !!useObjectStorageConfig();

    // The menu itself is plain data in nav-sections.js, so it can be tested without React.
    const sections = navSections(t, {
        cloudProjects: cloudProjectsEnabled, objectStorage, dnsZones: dnsZonesEnabled, latex: !!overleaf?.access, workspaces, llmArea, llm,
        isRoot, pending, hasBudgets, canRequestBudgets, hasPolicy, adminEvents, ownEvents, groupsVisible: !!groups.visible,
    });

    const inSection = (s) => (s.base
        ? currentPath === s.base || currentPath.startsWith(s.base + '/')
        : currentPath === '/');
    const activeSection = sections.find(inSection) ?? null;

    // Longest match wins, so /dyndns/zones/example.org still marks "Zone
    // Management" — sub-routes belong to the item they hang under.
    const activeItem = (activeSection?.items || [])
        .filter(i => currentPath === i.href || currentPath.startsWith(i.href + '/'))
        .sort((a, b) => b.href.length - a.href.length)[0] ?? null;

    return {
        sections,
        activeSection,
        activeItem,
        // Only a section with at least two items gets a second bar: Home would
        // otherwise leave an empty strip under the header, and a single item
        // is where clicking the section goes anyway (LaTeX: the access to Overleaf).
        subNavItems: (activeSection?.items?.length ?? 0) > 1 ? activeSection.items : [],
    };
}
