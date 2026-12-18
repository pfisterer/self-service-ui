// The ready-made commands for the S3 access of a project, as pure functions of endpoint, region and the fresh key. Every one forces path-style addressing and, for Ceph RGW, the checksum calculation only where the operation requires it (newer clients otherwise add checksums RGW may refuse): the object storage has no wildcard DNS for buckets, so a client that puts the bucket name into the host name does not find it.

// AWS_CLI_PROFILE is the profile of the AWS command line client the snippet writes the access into.
export const AWS_CLI_PROFILE = 'dhbw-s3';

// awsCliSnippet is the setup for the AWS command line client as `aws configure set` into the profile AWS_CLI_PROFILE, so the same lines run in bash, zsh and PowerShell alike (no export): the key, the region (the zonegroup's api_name; another one fails CreateBucket with InvalidLocationConstraint), the endpoint, the checksums only where an operation requires them, path style, and the classic transfer client, since the endpoint speaks TLS 1.3 only and the CRT client of `aws s3 cp` fails the handshake there on macOS (AWS_IO_TLS_ERROR_NEGOTIATION_FAILURE, 18.12.2026); then a first call with the profile.
export function awsCliSnippet({ endpoint, region, access, secret }) {
    const set = (key, value) => `aws configure set ${key} ${value} --profile ${AWS_CLI_PROFILE}`;
    return [
        set('aws_access_key_id', access),
        set('aws_secret_access_key', secret),
        set('region', region),
        set('endpoint_url', endpoint),
        set('request_checksum_calculation', 'when_required'),
        set('response_checksum_validation', 'when_required'),
        set('s3.addressing_style', 'path'),
        set('s3.preferred_transfer_client', 'classic'),
        `aws s3 ls --profile ${AWS_CLI_PROFILE}`,
    ].join('\n');
}

// boto3Snippet is a Python client for the same access.
export function boto3Snippet({ endpoint, region, access, secret }) {
    return [
        'import boto3',
        'from botocore.client import Config',
        '',
        's3 = boto3.client(',
        "    's3',",
        `    endpoint_url='${endpoint}',`,
        `    region_name='${region}',`,
        `    aws_access_key_id='${access}',`,
        `    aws_secret_access_key='${secret}',`,
        "    config=Config(s3={'addressing_style': 'path'}, request_checksum_calculation='when_required', response_checksum_validation='when_required'),",
        ')',
        'print(s3.list_buckets()["Buckets"])',
    ].join('\n');
}

// rcloneSnippet is the section for rclone.conf.
export function rcloneSnippet({ endpoint, region, access, secret }) {
    return [
        '[dhbw-cloud]',
        'type = s3',
        'provider = Ceph',
        `endpoint = ${endpoint}`,
        'force_path_style = true',
        `region = ${region}`,
        `access_key_id = ${access}`,
        `secret_access_key = ${secret}`,
    ].join('\n');
}
