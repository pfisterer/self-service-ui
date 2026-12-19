import { projectKinds, ownerEmail } from '/projects/util-project.jsx';

const ACTIVE = ['approved', 'change_pending'];

// storageProjects are the projects the S3 keys page offers: active cloud projects in which the viewer is the owner or a member with the role member, directly or through a group (tokens are the viewer's effective tokens, matched exactly; a reader or an admin without that role gets no key). A project holding nothing yet counts as a cloud project, as in the project list. The server checks again, this only spares the viewer a refusal.
export function storageProjects(items, email, resources, tokens) {
    return eligibleProjects(items, email, resources, tokens, ['member']);
}

// credentialProjects are the projects the OpenStack credentials (clouds.yaml) are offered for: as storageProjects, but a reader gets one too (the robot twin has the roles member and reader).
export function credentialProjects(items, email, resources, tokens) {
    return eligibleProjects(items, email, resources, tokens, ['member', 'reader']);
}

function eligibleProjects(items, email, resources, tokens, roles) {
    const me = (email || '').toLowerCase();
    const mine = new Set([...(me ? [`user:${me}`] : []), ...(tokens || []).map(t => String(t).toLowerCase())]);
    return (items || []).filter((p) => {
        if (p?.kind !== 'project' || !ACTIVE.includes(p.status)) return false;
        const kinds = projectKinds(p, resources);
        if (kinds.length > 0 && !kinds.includes('cloud')) return false;
        if (p.viewer_relation === 'owner' || (me && ownerEmail(p).toLowerCase() === me)) return true;
        return (p.authorized_users || []).some(u => roles.includes(u.role) && mine.has((u.token || '').toLowerCase()));
    });
}
