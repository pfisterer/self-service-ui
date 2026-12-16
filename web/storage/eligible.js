import { projectKinds, ownerEmail } from '/projects/util-project.jsx';

const ACTIVE = ['approved', 'change_pending'];

// storageProjects are the projects the S3 keys page offers: active cloud projects in which the viewer is the owner or a direct member with the role member (a reader, an admin without that role or a group member gets no key). A project holding nothing yet counts as a cloud project, as in the project list. The server checks again, this only spares the viewer a refusal.
export function storageProjects(items, email, resources) {
    const me = (email || '').toLowerCase();
    return (items || []).filter((p) => {
        if (p?.kind !== 'project' || !ACTIVE.includes(p.status)) return false;
        const kinds = projectKinds(p, resources);
        if (kinds.length > 0 && !kinds.includes('cloud')) return false;
        if (p.viewer_relation === 'owner' || (me && ownerEmail(p).toLowerCase() === me)) return true;
        return (p.authorized_users || []).some(u => u.role === 'member' && (u.token || '').toLowerCase() === `user:${me}`);
    });
}
