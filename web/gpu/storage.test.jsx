// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dirShare } from './storage.jsx';

describe('dirShare', () => {
    it('measures a directory against its limit', () => {
        expect(dirShare({ dir: 'ws-a', used_gib: 2.5, quota_gib: 10, backend: 'smb' })).toBe(25);
    });
    it('is unknown without a limit', () => {
        expect(dirShare({ dir: 'ws-b', used_gib: 3, quota_gib: 0 })).toBeNull();
        expect(dirShare(null)).toBeNull();
    });
});
