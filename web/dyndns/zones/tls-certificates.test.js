import { describe, it, expect } from 'vitest';
import { certbotCredentials } from './tls-certificates.jsx';

const CONFIG = { dns_server_address: '141.72.5.244', dns_server_port: 53, advertised_nameserver: 'ns.cloud-ns.dhbw-mannheim.de.' };
const KEY = { keyname: 'key-zone', algorithm: 'hmac-sha256', key: 'c2VjcmV0' };

describe('certbotCredentials', () => {
    it('gives certbot the IP address of the nameserver, never the advertised host name', () => {
        const ini = certbotCredentials(CONFIG, KEY);
        expect(ini).toContain('dns_rfc2136_server = 141.72.5.244');
        expect(ini).not.toContain('ns.cloud-ns.dhbw-mannheim.de');
        expect(ini).toContain('dns_rfc2136_port = 53');
        expect(ini).toContain('dns_rfc2136_name = key-zone');
        expect(ini).toContain('dns_rfc2136_secret = c2VjcmV0');
        expect(ini).toContain('dns_rfc2136_algorithm = HMAC-SHA256');
    });

    it('shows placeholders while config and key are loading', () => {
        const ini = certbotCredentials(undefined, undefined);
        expect(ini).toContain('dns_rfc2136_server = <dns-server-ip>');
        expect(ini).toContain('dns_rfc2136_algorithm = HMAC-SHA512');
    });
});
