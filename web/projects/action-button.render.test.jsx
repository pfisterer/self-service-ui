// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// ActionButton: the button of the project's dialog carries the rest of the actions behind its arrow ("Mehr"); every other button is a plain one.

const { ActionButton } = await import('/projects/project-tile.jsx');

afterEach(cleanup);

describe('ActionButton', () => {
    it('is a split button with a menu: the label runs its action, the arrow opens the rest', async () => {
        const ran = [];
        renderView(<ActionButton id="edit" menu={[{ id: 'jobs', danger: false }, { id: 'release', danger: true }]} run={(id) => ran.push(id)} copied={false} />);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.v2.action.edit') }));
        expect(ran).toEqual(['edit']);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.v2.more') }));
        fireEvent.click(await screen.findByText(i18n.t('projects.v2.action.release')));
        expect(ran).toEqual(['edit', 'release']);
    });

    it('keeps the menu for a single entry too, so the row of buttons stays the same', () => {
        renderView(<ActionButton id="details" menu={[{ id: 'link', danger: false }]} run={() => {}} copied={false} />);
        expect(screen.getByRole('button', { name: i18n.t('projects.v2.more') })).toBeTruthy();
    });

    it('opens its dropdown with the whole button ("CLI") and runs the entry picked', async () => {
        const ran = [];
        renderView(<ActionButton id="cli" variant="default" dropdown={['clouds', 'opentofu']} run={(id) => ran.push(id)} copied={false} />);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.v2.action.cli') }));
        fireEvent.click(await screen.findByText(i18n.t('projects.v2.action.opentofu')));
        expect(ran).toEqual(['opentofu']);
    });

    it('is a plain button without a menu', () => {
        const ran = [];
        renderView(<ActionButton id="clouds" variant="default" run={(id) => ran.push(id)} copied={false} />);
        expect(screen.queryByRole('button', { name: i18n.t('projects.v2.more') })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.v2.action.clouds') }));
        expect(ran).toEqual(['clouds']);
    });
});
