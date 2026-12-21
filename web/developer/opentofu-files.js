// The two files the OpenTofu setup hands out. Pure text builders, so the dialog stays free of format knowledge.

// The origin of an absolute http(s) URL, or '' for anything else.
function originOf(value) {
    try {
        const u = new URL(value);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
    } catch {
        return '';
    }
}

// publicApiUrl is the address an API answers on for a client with only its token, or '' where nothing says it. In order: the explicit public URL of the deployment; the origin of the MCP address (always the API's own host); the base URL, but only as a bare host, because the UI's base URLs may be BFF paths (https://ui/api/projects/) that answer a bearer token with a login redirect. There is deliberately no default endpoint: a token issued on staging must never be paired with a production address, so an unknown address hides the setup instead.
export function publicApiUrl({ publicUrl, mcpUrl, baseUrl } = {}) {
    const explicit = originOf(publicUrl);
    if (explicit) return explicit;
    const fromMcp = originOf(mcpUrl);
    if (fromMcp) return fromMcp;
    try {
        if (new URL(baseUrl).pathname === '/') return originOf(baseUrl);
    } catch { /* not a URL */ }
    return '';
}

// publicApiUrls reads both from the runtime config (window.appconfig: osMgtPublicUrl and dnsPublicUrl, set by the helm values selfServiceUI.osMgtPublicUrl and selfServiceUI.dnsPublicUrl).
export function publicApiUrls(appconfig) {
    return {
        osMgt: publicApiUrl({ publicUrl: appconfig?.osMgtPublicUrl, mcpUrl: appconfig?.cloudResourcesMcpUrl, baseUrl: appconfig?.cloudResourcesBaseUrl }),
        dns: publicApiUrl({ publicUrl: appconfig?.dnsPublicUrl, mcpUrl: appconfig?.dynamicZonesMcpUrl, baseUrl: appconfig?.dynamicZonesBaseUrl }),
    };
}

// buildCredentialsFile writes ~/.config/dhbw-cloud/credentials.json in the format the provider reads.
export function buildCredentialsFile({ osMgt, dns }) {
    return `${JSON.stringify({ os_mgt: { url: osMgt.url, token: osMgt.token }, dns: { url: dns.url, token: dns.token } }, null, 2)}\n`;
}

// buildExampleMainTf is a starting main.tf: the provider (and the openstack provider's source, which tofu init would otherwise look for as hashicorp/openstack), one data source that lists the projects, and (commented out) the credentials of a project feeding the openstack provider, which infers application-credential sign-in from application_credential_id and _secret (no auth_type). projects is [{ id, name }], listed as a comment so the project_id is at hand.
export function buildExampleMainTf(projects = []) {
    const ids = projects.length > 0
        ? projects.map(p => `#   ${p.name || p.id} = ${p.id}`).join('\n')
        : '#   (no active project yet)';
    return `# Needs OpenTofu 1.11 or Terraform 1.10 or newer. The API tokens are read from ~/.config/dhbw-cloud/credentials.json.
terraform {
  required_providers {
    dhbwcloud = {
      source  = "pfisterer/dhbwcloud"
      version = "~> 0.1"
    }
    openstack = {
      source  = "terraform-provider-openstack/openstack"
      version = "~> 3.0"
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
#   application_credential_id     = ephemeral.dhbwcloud_openstack_credentials.p.application_credential_id
#   application_credential_secret = ephemeral.dhbwcloud_openstack_credentials.p.application_credential_secret
# }
`;
}
