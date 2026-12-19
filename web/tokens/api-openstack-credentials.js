import { useMemo } from 'react';
import { apiError, apiErrorMessage } from '/helper/api-error.js';
import { useClient } from '/providers/client.jsx';

// The OpenStack credential routes of os-mgt-api (GET and POST /v1/openstack-credentials, DELETE /v1/openstack-credentials/{id}) written the way the generated client writes its operations, because the client this UI takes from npm predates them; once a client with them is taken, the named imports replace these.
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const listCredentials = (o) => o.client.get({ url: '/v1/openstack-credentials', ...o.opts });
const createCredentials = (o) => o.client.post({ url: '/v1/openstack-credentials', body: o.body, headers: JSON_HEADERS, ...o.opts });
const deleteCredential = (o) => o.client.delete({ url: `/v1/openstack-credentials/${encodeURIComponent(o.id)}`, ...o.opts });

// Clean data or an Error carrying the server's message and status (403 and 409 name why a project may not get credentials).
function unwrap(res) {
    if (apiErrorMessage(res)) throw apiError(res);
    return res?.data;
}

// The query key of the list; the secret of a new credential is never under it.
export const OPENSTACK_CREDENTIALS_KEY = ['openstack-credentials'];

// useOpenstackCredentialsApi is the one place that knows the transport of the OpenStack credentials section. The clouds.yaml of a new credential passes through here once and is never cached.
export function useOpenstackCredentialsApi() {
    const client = useClient('projects');
    return useMemo(() => ({
        // [{ id, name, node_id, project_name, keystone_project_id, expires_at | null, roles }], without any secret.
        list: async () => unwrap(await listCredentials({ client })) ?? [],
        // body { node_ids, name, expires_in_hours | null } → { credentials: [...], clouds_yaml }: the secret exists only in this answer.
        create: async (body) => unwrap(await createCredentials({ client, body })),
        remove: async (id) => { unwrap(await deleteCredential({ client, id })); },
    }), [client]);
}
