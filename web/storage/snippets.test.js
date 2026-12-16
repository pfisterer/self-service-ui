import { describe, expect, it } from 'vitest';
import { awsCliSnippet, boto3Snippet, rcloneSnippet } from './snippets.js';

const S3 = { endpoint: 'https://s3.dhbw.cloud:6780', region: 'DHBW-MA', access: 'AKIA1', secret: 'SECRET1' };

describe('storage snippets', () => {
    it('forces path style in the aws cli and names the endpoint', () => {
        const s = awsCliSnippet(S3);
        expect(s).toContain('aws configure set default.s3.addressing_style path');
        expect(s).toContain('aws --endpoint-url https://s3.dhbw.cloud:6780 s3 ls');
        expect(s).toContain('export AWS_REQUEST_CHECKSUM_CALCULATION=when_required');
        expect(s).toContain('export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required');
        expect(s).toContain('AWS_ACCESS_KEY_ID=AKIA1');
        expect(s).toContain('AWS_SECRET_ACCESS_KEY=SECRET1');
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
