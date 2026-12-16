import { useQuery } from '@tanstack/react-query';
import { useAuth } from '/providers/auth.jsx';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { featureOpen, STORAGE } from '/projects/feature-gates.js';
import { projectKeys } from '/projects/query-keys.js';

// useObjectStorageConfig is the objectStorage block of /v1/config ({ endpoint, region, quotas }), null where the server has no object storage or the feature gate storage is closed to the viewer. It asks the config under the key of the project section, so the menu and the pages share one answer.
export function useObjectStorageConfig() {
    const api = useNodesApi();
    const { user } = useAuth();
    const query = useQuery({ queryKey: projectKeys.config(), queryFn: () => api.getConfig(), enabled: !!api && !!user, retry: false });
    if (!featureOpen(query.data, STORAGE)) return null;
    return query.data?.objectStorage ?? null;
}
