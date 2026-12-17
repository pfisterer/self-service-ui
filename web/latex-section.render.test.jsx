// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { Route, Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// The page /latex/access: the card of the area LaTeX, unfolded, with the way to Overleaf.

globalThis.__latex = null;
vi.mock('/latex-area.jsx', () => ({
    useOverleafAccess: () => globalThis.__latex,
    OverleafOpenButton: ({ children }) => <a data-testid="open">{children}</a>,
    latexAiInCatalogue: () => false,
}));

const { LatexSection } = await import('/latex-section.jsx');

function renderAt(path) {
    const memory = memoryLocation({ path, record: true });
    const view = renderView(<Router hook={memory.hook}><Route path="/latex" nest><LatexSection /></Route></Router>);
    return { ...view, memory };
}

afterEach(() => cleanup());

describe('LatexSection', () => {
    it('zeigt den Zugang mit Kompilierzeit und Knopf zu Overleaf', async () => {
        globalThis.__latex = { loading: false, access: { compileSeconds: 180, ai: false, storageMb: 0 }, resources: [] };
        const { findByTestId, getByText } = renderAt('/latex/access');
        expect(await findByTestId('open')).toBeTruthy();
        expect(getByText('LaTeX', { selector: 'h2' })).toBeTruthy();
        // Unfolded: the details table is there without a click, the line that stands for it is not.
        expect(document.querySelector('table')).toBeTruthy();
        expect(document.querySelector('[data-summary]')).toBeNull();
        fireEvent.click(getByText(i18n.t('projects.v2.offers.details')));
        expect(document.querySelector('table')).toBeNull();
        expect(document.querySelector('[data-summary]').textContent).toContain('180');
    });

    it('/latex leitet auf /latex/access', async () => {
        globalThis.__latex = { loading: false, access: { compileSeconds: 180, ai: false, storageMb: 0 }, resources: [] };
        const { memory } = renderAt('/latex');
        await act(async () => {});
        expect(memory.history.at(-1)).toBe('/latex/access');
    });

    it('ohne Zugang: Hinweis wie in Meine Ressourcen, kein Fehler', async () => {
        globalThis.__latex = { loading: false, access: null, resources: [] };
        const { queryByTestId } = renderAt('/latex/access');
        await act(async () => {});
        expect(queryByTestId('open')).toBeNull();
        expect(document.querySelector('[data-summary]').textContent).toContain('Overleaf');
    });

    it('ohne LaTeX im Katalog: derselbe Hinweis, kein Fehler', async () => {
        globalThis.__latex = null;
        renderAt('/latex/access');
        await act(async () => {});
        expect(document.querySelector('[data-summary]').textContent).toContain('Overleaf');
    });

    it('solange der Katalog lädt: Ladeanzeige, kein Hinweis auf fehlenden Zugang', async () => {
        globalThis.__latex = { loading: true, access: null, resources: [] };
        renderAt('/latex/access');
        await act(async () => {});
        expect(document.querySelector('[data-summary]')).toBeNull();
        expect(document.querySelector('.mantine-Loader-root')).toBeTruthy();
    });
});
