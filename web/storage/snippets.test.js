import { describe, expect, it } from 'vitest';
import { awsCliSessionSnippet, awsCliSnippet, awsProfileName, boto3Snippet, rcloneSnippet } from './snippets.js';

const S3 = { endpoint: 'https://s3.dhbw.cloud:6780', region: 'DHBW-MA', access: 'AKIA1', secret: 'SECRET1', profile: 'dhbw-s3' };

describe('storage snippets', () => {
    it('configures the aws cli in its own profile, without export, so it runs in bash and PowerShell alike', () => {
        const s = awsCliSnippet(S3);
        for (const line of [
            'aws configure set aws_access_key_id AKIA1 --profile dhbw-s3',
            'aws configure set aws_secret_access_key SECRET1 --profile dhbw-s3',
            'aws configure set region DHBW-MA --profile dhbw-s3',
            'aws configure set endpoint_url https://s3.dhbw.cloud:6780 --profile dhbw-s3',
            'aws configure set request_checksum_calculation when_required --profile dhbw-s3',
            'aws configure set response_checksum_validation when_required --profile dhbw-s3',
            'aws configure set s3.addressing_style path --profile dhbw-s3',
            'aws configure set s3.preferred_transfer_client classic --profile dhbw-s3',
            'aws s3 ls --profile dhbw-s3',
        ]) expect(s.split('\n')).toContain(line);
        expect(s).not.toContain('export ');
    });

    it('names the profile after the project, so two projects do not overwrite each other', () => {
        expect(awsProfileName({ id: 'p1', name: 'Bildanalyse für Übungen' })).toBe('dhbw-bildanalyse-fuer-uebungen');
        expect(awsProfileName({ id: 'p1', name: 'MA Café 2026 / Kurs' })).toBe('dhbw-ma-cafe-2026-kurs');
        expect(awsProfileName({ id: 'P_7', name: '***' })).toBe('dhbw-p_7');
        expect(awsProfileName({ id: 'p1', name: 'x'.repeat(60) })).toBe(`dhbw-${'x'.repeat(40)}`);
    });

    it('sets this session only in bash and PowerShell, without a profile and without path style', () => {
        const sh = awsCliSessionSnippet(S3, 'sh').split('\n');
        expect(sh).toContain('export AWS_ACCESS_KEY_ID=AKIA1');
        expect(sh).toContain('export AWS_ENDPOINT_URL=https://s3.dhbw.cloud:6780');
        expect(sh).toContain('export AWS_DEFAULT_REGION=DHBW-MA');
        expect(sh).toContain('export AWS_REQUEST_CHECKSUM_CALCULATION=when_required');
        expect(sh).toContain('aws configure set default.s3.preferred_transfer_client classic');
        expect(sh[sh.length - 1]).toBe('aws s3 ls');
        const ps = awsCliSessionSnippet(S3, 'powershell').split('\n');
        expect(ps).toContain('$env:AWS_SECRET_ACCESS_KEY = "SECRET1"');
        expect(ps).toContain('$env:AWS_ENDPOINT_URL = "https://s3.dhbw.cloud:6780"');
        expect(ps.join('\n')).not.toContain('export ');
        // The key goes into no file in this variant.
        expect([...sh, ...ps].filter(l => l.startsWith('aws configure') && /AKIA1|SECRET1/.test(l))).toEqual([]);
    });

    it('forces path style in boto3 with endpoint and region', () => {
        const s = boto3Snippet(S3);
        expect(s).toContain("Config(s3={'addressing_style': 'path'}");
        expect(s).toContain("request_checksum_calculation='when_required'");
        expect(s).toContain("response_checksum_validation='when_required'");
        expect(s).toContain("endpoint_url='https://s3.dhbw.cloud:6780'");
        expect(s).toContain("region_name='DHBW-MA'");
        expect(s).toContain("aws_access_key_id='AKIA1'");
        expect(s).toContain("aws_secret_access_key='SECRET1'");
    });

    it('forces path style in the rclone config', () => {
        const s = rcloneSnippet(S3);
        expect(s).toContain('type = s3');
        expect(s).toContain('provider = Ceph');
        expect(s).toContain('endpoint = https://s3.dhbw.cloud:6780');
        expect(s).toContain('force_path_style = true');
        expect(s).toContain('region = DHBW-MA');
        expect(s).toContain('access_key_id = AKIA1');
        expect(s).toContain('secret_access_key = SECRET1');
    });
});
