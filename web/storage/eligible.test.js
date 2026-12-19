import { describe, expect, it } from 'vitest';
import { credentialProjects, storageProjects } from './eligible.js';

const ME = 'me@dhbw.de';
const base = { kind: 'project', status: 'approved', limit: { cores: 2 } };
const resources = [{ id: 'cores', name: 'Cores', area: 'cloud' }, { id: 'llm-tokens', name: 'T', area: 'llm' }];

describe('storageProjects', () => {
    it('keeps active cloud projects the viewer owns or is a direct member (role member) of', () => {
        const items = [
            { ...base, id: 'own', viewer_relation: 'owner', owner: `user:${ME}` },
            { ...base, id: 'mem', status: 'change_pending', viewer_relation: 'member', authorized_users: [{ token: `user:${ME}`, role: 'member' }] },
            { ...base, id: 'rdr', viewer_relation: 'member', authorized_users: [{ token: `user:${ME}`, role: 'reader' }] },
            { ...base, id: 'pend', status: 'pending', viewer_relation: 'owner', owner: `user:${ME}` },
            { ...base, id: 'adm', viewer_relation: 'admin', owner: 'user:other@dhbw.de' },
            { ...base, id: 'llm', viewer_relation: 'owner', owner: `user:${ME}`, limit: { 'llm-tokens': 5 } },
            { ...base, id: 'bud', kind: 'budget', viewer_relation: 'owner', owner: `user:${ME}` },
        ];
        expect(storageProjects(items, ME, resources).map(p => p.id)).toEqual(['own', 'mem']);
    });

    describe('via a group', () => {
        const grp = (token, role) => [{ ...base, id: 'g', viewer_relation: 'member', owner: 'user:other@dhbw.de', authorized_users: [{ token, role }] }];
        const ids = (items, tokens) => storageProjects(items, ME, resources, tokens).map(p => p.id);

        it('offers a project in which a group of the viewer holds the role member', () => {
            expect(ids(grp('group:Kurs-A', 'member'), ['user:me@dhbw.de', 'group:kurs-a'])).toEqual(['g']);
        });
        it('does not offer a group with the role reader', () => {
            expect(ids(grp('group:kurs-a', 'reader'), ['group:kurs-a'])).toEqual([]);
        });
        it('matches the token exactly: group:x is not group:x#dozent', () => {
            expect(ids(grp('group:x#dozent', 'member'), ['group:x'])).toEqual([]);
            expect(ids(grp('group:x#dozent', 'member'), ['group:x#dozent'])).toEqual(['g']);
        });
        it('behaves as before without tokens', () => {
            expect(ids(grp('group:x', 'member'), undefined)).toEqual([]);
            expect(ids(grp('group:x', 'member'), [])).toEqual([]);
        });
    });
});

describe('credentialProjects', () => {
    it('also offers a project in which the viewer is a reader, directly or through a group', () => {
        const items = [
            { ...base, id: 'own', viewer_relation: 'owner', owner: `user:${ME}` },
            { ...base, id: 'rdr', viewer_relation: 'member', authorized_users: [{ token: `user:${ME}`, role: 'reader' }] },
            { ...base, id: 'grp', viewer_relation: 'member', authorized_users: [{ token: 'group:kurs-a', role: 'reader' }] },
            { ...base, id: 'adm', viewer_relation: 'admin', owner: 'user:other@dhbw.de' },
            { ...base, id: 'pend', status: 'pending', viewer_relation: 'owner', owner: `user:${ME}` },
            { ...base, id: 'llm', viewer_relation: 'owner', owner: `user:${ME}`, limit: { 'llm-tokens': 5 } },
        ];
        expect(credentialProjects(items, ME, resources, ['group:kurs-a']).map(p => p.id)).toEqual(['own', 'rdr', 'grp']);
    });
});
