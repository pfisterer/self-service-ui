// The two files the OpenTofu setup hands out. Pure text builders, so the dialog stays free of format knowledge.

// The endpoints the provider uses when credentials.json names none.
export const DEFAULT_OS_MGT_URL = 'https://os-mgt-api.apps.dhbw.cloud';
export const DEFAULT_DNS_URL = 'https://dyndnsapi.dhbw.cloud';

// The origin of an absolute http(s) URL, or '' for anything else.
function originOf(value) {
    try {
        const u = new URL(value);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
    } catch {
        return '';
    }
}

// publicApiUrl is the address an API answers on for a client with only its token. The UI's base URLs may be BFF paths (https://ui/api/projects/) that answer a bearer token with a login redirect, so they count only when they are a bare host. The MCP address is always the API's own host, so its origin is preferred. Neither set (older deployment, or no MCP endpoint): the default endpoint.
export function publicApiUrl({ mcpUrl, baseUrl } = {}, fallback) {
    const fromMcp = originOf(mcpUrl);
    if (fromMcp) return fromMcp;
    try {
        const u = new URL(baseUrl);
        if ((u.pathname === '/' || u.pathname === '') && originOf(baseUrl)) return u.origin;
    } catch { /* not a URL */ }
    return fallback;
}

// publicApiUrls reads both from the runtime config (window.appconfig).
export function publicApiUrls(appconfig) {
    return {
        osMgt: publicApiUrl({ mcpUrl: appconfig?.cloudResourcesMcpUrl, baseUrl: appconfig?.cloudResourcesBaseUrl }, DEFAULT_OS_MGT_URL),
        dns: publicApiUrl({ mcpUrl: appconfig?.dynamicZonesMcpUrl, baseUrl: appconfig?.dynamicZonesBaseUrl }, DEFAULT_DNS_URL),
    };
}

// buildCredentialsFile writes ~/.config/dhbw-cloud/credentials.json in the format the provider reads.
export function buildCredentialsFile({ osMgt, dns }) {
    return `${JSON.stringify({ os_mgt: { url: osMgt.url, token: osMgt.token }, dns: { url: dns.url, token: dns.token } }, null, 2)}\n`;
}

// buildExampleMainTf is a starting main.tf: the provider, one data source that lists the projects, and (commented out) the credentials of a project feeding the openstack provider. projects is [{ id, name }], listed as a comment so the project_id is at hand.
export function buildExampleMainTf(projects = []) {
    const ids = projects.length > 0
        ? projects.map(p => `#   ${p.name || p.id} = ${p.id}`).join('\n')
        : '#   (no active project yet)';
    return `# Needs OpenTofu 1.11 or Terraform 1.10 or newer. The API tokens are read from ~/.config/dhbw-cloud/credentials.json.
terraform {
  required_providers {
    dhbwcloud = {
      source = "pfisterer/dhbwcloud"
    }
  }
}

provider "dhbwcloud" {}

# All projects the API token sees.
data "dhbwcloud_projects" "all" {}

output "project_names" {
  value = [for p in data.dhbwcloud_projects.all.projects : p.name]
}

# Credentials for the openstack provider, valid only for the run and never written to the state. Projects and the infrastructure inside them belong in separate stacks: the credentials exist only once the project is active, so this part goes into the stack of the infrastructure and takes the project_id as a plain variable. Your projects (project_id):
${ids}
#
# variable "project_id" {
#   type = string
# }
#
# ephemeral "dhbwcloud_openstack_credentials" "p" {
#   project_id = var.project_id
#   ttl_hours  = 2
# }
#
# provider "openstack" {
#   auth_url                      = ephemeral.dhbwcloud_openstack_credentials.p.auth_url
#   region                        = ephemeral.dhbwcloud_openstack_credentials.p.region
#   auth_type                     = "v3applicationcredential"
#   application_credential_id     = ephemeral.dhbwcloud_openstack_credentials.p.application_credential_id
#   application_credential_secret = ephemeral.dhbwcloud_openstack_credentials.p.application_credential_secret
# }
`;
}
