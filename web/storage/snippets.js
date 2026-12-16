// The ready-made commands for the S3 access of a project, as pure functions of endpoint, region and the fresh key. Every one forces path-style addressing and, for Ceph RGW, the checksum calculation only where the operation requires it (newer clients otherwise add checksums RGW may refuse): the object storage has no wildcard DNS for buckets, so a client that puts the bucket name into the host name does not find it.

// awsCliSnippet is the setup for the AWS command line client: the key as environment variables, path style once in its configuration, then a first call against the endpoint.
export function awsCliSnippet({ endpoint, region, access, secret }) {
    return [
        `export AWS_ACCESS_KEY_ID=${access}`,
        `export AWS_SECRET_ACCESS_KEY=${secret}`,
        `export AWS_DEFAULT_REGION=${region}`,
        'export AWS_REQUEST_CHECKSUM_CALCULATION=when_required',
        'export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required',
        'aws configure set default.s3.addressing_style path',
        `aws --endpoint-url ${endpoint} s3 ls`,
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
