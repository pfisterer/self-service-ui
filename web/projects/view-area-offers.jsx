import { useState } from 'react';
import { Stack } from '@mantine/core';
import { Loading, LoadError } from '/helper/query-state.jsx';
import { AreaOfferCard, NewProjectDialog, offerProps, useOffersData } from './view-offers.jsx';

// AreaOffersView is the tab "Ressourcen" of one service (cloud, workspaces, llm): the card "Meine Ressourcen" of that area alone, with the dialog for a new project, built from the same data as the start page. Where the catalogue has no such area for the viewer there is no card.
export function AreaOffersView({ area }) {
    const [newProject, setNewProject] = useState(null);
    const data = useOffersData();
    if (data.pending) return <Loading />;
    if (data.error) return <LoadError query={data.error} />;
    return (
        <Stack gap="lg">
            {data.kinds.includes(area) && (
                <AreaOfferCard kind={area} {...offerProps(data, area)} onNew={(budget) => setNewProject({ budget, kind: area })} />
            )}
            <NewProjectDialog data={data} newProject={newProject} onClose={() => setNewProject(null)} />
        </Stack>
    );
}
