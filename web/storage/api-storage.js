import { useMemo } from 'react';
import { apiError, apiErrorMessage } from '/helper/api-error.js';
import { useClient } from '/providers/client.jsx';

// The S3 routes of os-mgt-api (GET and POST /v1/nodes/{id}/s3-credentials, DELETE /v1/nodes/{id}/s3-credentials/{access}, GET /v1/nodes/{id}/object-storage) written the way the generated client writes its operations, because the client this UI takes from npm predates them; once a client with them is taken, the named imports replace these.
const base = (id) => `/v1/nodes/${encodeURIComponent(id)}`;
const listS3Credentials = (o) => o.client.get({ url: `${base(o.id)}/s3-credentials`, ...o.opts });
const createS3Credential = (o) => o.client.post({ url: `${base(o.id)}/s3-credentials`, ...o.opts });
const deleteS3Credential = (o) => o.client.delete({ url: `${base(o.id)}/s3-credentials/${encodeURIComponent(o.access)}`, ...o.opts });
const getObjectStorage = (o) => o.client.get({ url: `${base(o.id)}/object-storage`, ...o.opts });

// Clean data or an Error carrying the server's message and status (403 and 409 name why the project may not have keys).
function unwrap(res) {
    if (apiErrorMessage(res)) throw apiError(res);
    return res?.data;
}

// useStorageApi is the one place that knows the transport of the object storage page. The secret of a new key passes through here once and is never cached.
export function useStorageApi() {
    const client = useClient('projects');
    return useMemo(() => ({
        // [{ access, created_at | null }], the caller's own keys of this project, newest first.
        listKeys: async (id) => unwrap(await listS3Credentials({ client, id })) ?? [],
        // { access, secret, created_at }: the secret exists only in this answer.
        createKey: async (id) => unwrap(await createS3Credential({ client, id })),
        deleteKey: async (id, access) => { unwrap(await deleteS3Credential({ client, id, access })); },
        // { endpoint, region, limit_gb, used_gb, measured, buckets: [{ name, bytes, objects }] }.
        getInfo: async (id) => unwrap(await getObjectStorage({ client, id })),
    }), [client]);
}
