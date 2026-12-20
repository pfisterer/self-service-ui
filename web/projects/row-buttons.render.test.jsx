// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// RowButtons (list view): the buttons of a row stand one under the other in a fixed order, so they line up from row to row.

const { RowButtons } = await import('/projects/project-tile.jsx');

afterEach(cleanup);

const labels = () => screen.getAllByRole('button').map(b => b.textContent);

describe('RowButtons', () => {
    it('shows primary, second and the clouds.yaml in this order, the dialog\'s button with the arrow to the rest, and runs them', () => {
        const ran = [];
        const menu = [{ id: 'members', danger: false }, { id: 'link', danger: false }];
        renderView(<RowButtons actions={{ primary: 'openstack', secondary: 'edit', extra: 'clouds', open: 'edit', menu }} run={(id) => ran.push(id)} />);
        expect(labels()).toEqual([...['openstack', 'edit'].map(id => i18n.t(`projects.v2.action.${id}`)), '', i18n.t('projects.v2.action.clouds')]);
        expect(screen.getByRole('button', { name: i18n.t('projects.v2.more') })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.v2.action.clouds') }));
        expect(ran).toEqual(['clouds']);
    });

    it('keeps the order of the others when one is missing', () => {
        renderView(<RowButtons actions={{ primary: 'openstack', secondary: 'details', open: 'details', menu: [] }} run={() => {}} />);
        expect(labels()).toEqual(['openstack', 'details'].map(id => i18n.t(`projects.v2.action.${id}`)));
    });
});
