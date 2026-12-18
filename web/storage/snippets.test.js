import { describe, expect, it } from 'vitest';
import { awsCliSnippet, boto3Snippet, rcloneSnippet } from './snippets.js';

const S3 = { endpoint: 'https://s3.dhbw.cloud:6780', region: 'DHBW-MA', access: 'AKIA1', secret: 'SECRET1' };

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
