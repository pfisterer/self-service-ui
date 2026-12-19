import { describe, it, expect } from 'vitest';
import { buildCredentialsFile, buildExampleMainTf, publicApiUrl, publicApiUrls, DEFAULT_OS_MGT_URL, DEFAULT_DNS_URL } from './opentofu-files.js';

describe('buildCredentialsFile', () => {
    it('writes the format the provider reads', () => {
        const text = buildCredentialsFile({ osMgt: { url: 'https://a.example', token: 'os_mgt_1' }, dns: { url: 'https://b.example', token: 'dynz_token_2' } });
        expect(JSON.parse(text)).toEqual({ os_mgt: { url: 'https://a.example', token: 'os_mgt_1' }, dns: { url: 'https://b.example', token: 'dynz_token_2' } });
        expect(text.endsWith('\n')).toBe(true);
    });
});

describe('publicApiUrl', () => {
    it('takes the origin of the MCP address, which is the API own host', () => {
        expect(publicApiUrl({ mcpUrl: 'https://os-mgt-api.staging.dhbw.cloud/mcp', baseUrl: 'https://ui.staging.dhbw.cloud/api/projects/' }, DEFAULT_OS_MGT_URL)).toBe('https://os-mgt-api.staging.dhbw.cloud');
    });
    it('takes a base URL without a path, but never a BFF path', () => {
        expect(publicApiUrl({ mcpUrl: '', baseUrl: 'https://dyndnsapi.staging.dhbw.cloud' }, DEFAULT_DNS_URL)).toBe('https://dyndnsapi.staging.dhbw.cloud');
        expect(publicApiUrl({ mcpUrl: '', baseUrl: 'https://ui.example/api/dyndns/' }, DEFAULT_DNS_URL)).toBe(DEFAULT_DNS_URL);
    });
    it('falls back to the default endpoint', () => {
        expect(publicApiUrl({}, DEFAULT_OS_MGT_URL)).toBe('https://os-mgt-api.apps.dhbw.cloud');
        expect(publicApiUrl({ mcpUrl: 'nonsense' }, DEFAULT_DNS_URL)).toBe('https://dyndnsapi.dhbw.cloud');
    });
});

describe('publicApiUrls', () => {
    it('reads both APIs from the runtime config', () => {
        expect(publicApiUrls({ cloudResourcesMcpUrl: 'https://o.example/mcp', dynamicZonesBaseUrl: 'https://d.example' })).toEqual({ osMgt: 'https://o.example', dns: 'https://d.example' });
        expect(publicApiUrls(undefined)).toEqual({ osMgt: DEFAULT_OS_MGT_URL, dns: DEFAULT_DNS_URL });
    });
});

describe('buildExampleMainTf', () => {
    it('has the provider, the projects data source and the version note', () => {
        const tf = buildExampleMainTf([{ id: 'p1', name: 'Mein Projekt' }]);
        expect(tf).toContain('required_providers');
        expect(tf).toContain('source = "pfisterer/dhbwcloud"');
        expect(tf).toContain('data "dhbwcloud_projects"');
        expect(tf).toMatch(/OpenTofu 1\.11/);
        expect(tf).toMatch(/Terraform 1\.10/);
        expect(tf).toContain('Mein Projekt = p1');
    });
    it('shows the ephemeral credentials feeding the openstack provider as a comment', () => {
        const tf = buildExampleMainTf([]);
        expect(tf).toContain('# ephemeral "dhbwcloud_openstack_credentials" "p"');
        expect(tf).toContain('# provider "openstack"');
        expect(tf).toMatch(/separate stacks/);
        expect(tf).not.toMatch(/^ephemeral /m);
    });
});
