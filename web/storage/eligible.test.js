import { describe, expect, it } from 'vitest';
import { storageProjects } from './eligible.js';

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
});
