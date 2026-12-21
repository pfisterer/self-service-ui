import { describe, it, expect } from 'vitest';
import { buildCredentialsFile, buildExampleMainTf, publicApiUrl, publicApiUrls } from './opentofu-files.js';

describe('buildCredentialsFile', () => {
    it('writes the format the provider reads', () => {
        const text = buildCredentialsFile({ osMgt: { url: 'https://a.example', token: 'os_mgt_1' }, dns: { url: 'https://b.example', token: 'dynz_token_2' } });
        expect(JSON.parse(text)).toEqual({ os_mgt: { url: 'https://a.example', token: 'os_mgt_1' }, dns: { url: 'https://b.example', token: 'dynz_token_2' } });
        expect(text.endsWith('\n')).toBe(true);
    });
});

describe('publicApiUrl', () => {
    it('prefers the explicit public URL over everything else', () => {
        expect(publicApiUrl({ publicUrl: 'https://os-mgt-api.staging.dhbw.cloud/', mcpUrl: 'https://other.example/mcp', baseUrl: 'https://base.example' })).toBe('https://os-mgt-api.staging.dhbw.cloud');
    });
    it('falls back to the origin of the MCP address, which is the API own host', () => {
        expect(publicApiUrl({ mcpUrl: 'https://os-mgt-api.staging.dhbw.cloud/mcp', baseUrl: 'https://ui.staging.dhbw.cloud/api/projects/' })).toBe('https://os-mgt-api.staging.dhbw.cloud');
    });
    it('takes a base URL without a path, but never a BFF path', () => {
        expect(publicApiUrl({ baseUrl: 'https://dyndnsapi.staging.dhbw.cloud' })).toBe('https://dyndnsapi.staging.dhbw.cloud');
        expect(publicApiUrl({ baseUrl: 'https://ui.example/api/dyndns/' })).toBe('');
    });
    it('does not invent a default: unknown stays empty', () => {
        expect(publicApiUrl({})).toBe('');
        expect(publicApiUrl({ publicUrl: 'nonsense', mcpUrl: 'nonsense' })).toBe('');
    });
});

describe('publicApiUrls', () => {
    it('reads both APIs from the runtime config', () => {
        expect(publicApiUrls({ osMgtPublicUrl: 'https://o.example', dnsPublicUrl: 'https://d.example' })).toEqual({ osMgt: 'https://o.example', dns: 'https://d.example' });
        expect(publicApiUrls({ cloudResourcesMcpUrl: 'https://o.example/mcp', dynamicZonesBaseUrl: 'https://d.example' })).toEqual({ osMgt: 'https://o.example', dns: 'https://d.example' });
    });
    it('is empty per API where nothing says the address', () => {
        expect(publicApiUrls(undefined)).toEqual({ osMgt: '', dns: '' });
        expect(publicApiUrls({ osMgtPublicUrl: 'https://o.example', dynamicZonesBaseUrl: 'https://ui.example/api/dyndns/' })).toEqual({ osMgt: 'https://o.example', dns: '' });
    });
});

describe('buildExampleMainTf', () => {
    it('has the provider, the projects data source and the version note', () => {
        const tf = buildExampleMainTf([{ id: 'p1', name: 'Mein Projekt' }]);
        expect(tf).toContain('required_providers');
        expect(tf).toContain('source  = "pfisterer/dhbwcloud"');
        expect(tf).toContain('version = "~> 0.1"');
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
    it('declares the openstack provider source and leaves auth_type out of its block', () => {
        const tf = buildExampleMainTf([]);
        expect(tf).toMatch(/openstack = \{\n\s+source\s+= "terraform-provider-openstack\/openstack"\n\s+version = "~> 3\.0"/);
        expect(tf).not.toContain('auth_type');
        expect(tf).toContain('#   application_credential_secret = ephemeral.dhbwcloud_openstack_credentials.p.application_credential_secret');
    });
});
