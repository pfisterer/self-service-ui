import { Redirect, Route, Switch } from 'wouter';
import { useTranslation } from 'react-i18next';
import { Container, Loader, Stack, Title } from '@mantine/core';
import { useOverleafAccess } from '/latex-area.jsx';
import { LatexOfferCard } from '/projects/view-offers.jsx';

// LatexSection (/latex, new layout only): the service LaTeX has one page, the access to Overleaf (/latex/access). LaTeX is no project kind, so there is no project list; every other address below /latex goes to the access.
export function LatexSection() {
    return (
        <Switch>
            <Route path="/access" component={LatexAccess} />
            <Route><Redirect to="/access" replace /></Route>
        </Switch>
    );
}

// LatexAccess is the card of the area LaTeX, unfolded: what the viewer gets in Overleaf and the way there; without access (or without LaTeX in the catalogue) the card says how access comes about.
function LatexAccess() {
    const { t } = useTranslation();
    const latex = useOverleafAccess();
    return (
        <Container size="md" py="md">
            <Stack gap="md">
                <Title order={2}>{t('nav.latex')}</Title>
                {latex?.loading
                    ? <Loader size="sm" />
                    : <LatexOfferCard access={latex?.access ?? null} resources={latex?.resources ?? []} unfolded />}
            </Stack>
        </Container>
    );
}
