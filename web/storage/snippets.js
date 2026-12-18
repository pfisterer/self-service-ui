// The ready-made commands for the S3 access of a project, as pure functions of endpoint, region and the fresh key. Every one forces path-style addressing and, for Ceph RGW, the checksum calculation only where the operation requires it (newer clients otherwise add checksums RGW may refuse): the object storage has no wildcard DNS for buckets, so a client that puts the bucket name into the host name does not find it.

// awsProfileName is the profile of the AWS command line client for a project: dhbw- and the project's name as a slug (lower case, umlauts spelled out, anything else a dash, at most 40 characters), so two projects do not overwrite each other's key; the project's id where the name leaves nothing.
export function awsProfileName(project) {
    const slug = String(project?.name ?? '').toLowerCase()
        .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
        .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    return `dhbw-${slug || String(project?.id ?? 's3').toLowerCase()}`;
}

// TRANSFER_CLIENT_LINE sets the classic transfer client of `aws s3 cp/sync`: the endpoint speaks TLS 1.3 only, and the CRT client the CLI picks by itself (aws-cli 2.44: "Auto resolved s3 transfer client to: crt") fails the handshake there on macOS (AWS_IO_TLS_ERROR_NEGOTIATION_FAILURE, 18.12.2026; on Linux it gets through). No environment variable sets it, and the line holds no key.
const TRANSFER_CLIENT_LINE = 'aws configure set default.s3.preferred_transfer_client classic';

// awsCliSnippet is the lasting setup of the AWS command line client: `aws configure set` into the project's profile (awsProfileName), the same in bash, zsh and PowerShell: the key, the region (the zonegroup's api_name; another one fails CreateBucket with InvalidLocationConstraint), the endpoint, the checksums only where an operation requires them, path style and the classic transfer client; then a first call with the profile. It writes the key into ~/.aws/credentials.
export function awsCliSnippet({ endpoint, region, access, secret, profile }) {
    const set = (key, value) => `aws configure set ${key} ${value} --profile ${profile}`;
    return [
        set('aws_access_key_id', access),
        set('aws_secret_access_key', secret),
        set('region', region),
        set('endpoint_url', endpoint),
        set('request_checksum_calculation', 'when_required'),
        set('response_checksum_validation', 'when_required'),
        set('s3.addressing_style', 'path'),
        set('s3.preferred_transfer_client', 'classic'),
        `aws s3 ls --profile ${profile}`,
    ].join('\n');
}

// awsCliSessionSnippet is the AWS command line client for this terminal only (pool and lab computers): the key, region, endpoint and checksums as environment variables, for shell 'sh' (bash, zsh) or 'powershell', gone when the terminal closes. Path style needs no setting: with an endpoint URL of its own the CLI addresses buckets by path (tested 18.12.2026, GET /bucket on the endpoint). The transfer client stays a configuration line (TRANSFER_CLIENT_LINE), without a key.
export function awsCliSessionSnippet({ endpoint, region, access, secret }, shell = 'sh') {
    const vars = [
        ['AWS_ACCESS_KEY_ID', access],
        ['AWS_SECRET_ACCESS_KEY', secret],
        ['AWS_DEFAULT_REGION', region],
        ['AWS_ENDPOINT_URL', endpoint],
        ['AWS_REQUEST_CHECKSUM_CALCULATION', 'when_required'],
        ['AWS_RESPONSE_CHECKSUM_VALIDATION', 'when_required'],
    ];
    const line = shell === 'powershell' ? ([k, v]) => `$env:${k} = "${v}"` : ([k, v]) => `export ${k}=${v}`;
    return [...vars.map(line), TRANSFER_CLIENT_LINE, 'aws s3 ls'].join('\n');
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
