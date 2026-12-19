#!/bin/sh
# Exit immediately if a command exits with a non-zero status.
set -e

# Check if all required environment variables are set, otherwise exit with an error.
required_vars="DYN_ZONES_BASE_URL OIDC_CLIENT_ID OIDC_ISSUER_URL"

for var in $required_vars; do
  if [ -z "$(eval echo \$$var)" ]; then
    echo "Error: $var environment variable is not set."
    exit 1
  fi
done

# BACK_HOSTS: the hosts other than this UI that may send people to /projects/start with a return address (?back=), comma-separated, exact host names. Unset -> the production JupyterHub and chat; set but empty -> only this UI itself.

# Dynamically generate the config file
cat > /srv/www/config.js << EOF
window.appconfig = {
  appVersion: "${APP_VERSION}",
  dynamicZonesBaseUrl: "${DYN_ZONES_BASE_URL}",
  cloudResourcesBaseUrl: "${CLOUD_RESOURCES_BASE_URL}",
  osMgtPublicUrl: "${OS_MGT_PUBLIC_URL}",
  dnsPublicUrl: "${DNS_PUBLIC_URL}",
  cloudResourcesMcpUrl: "${CLOUD_RESOURCES_MCP_URL}",
  dynamicZonesMcpUrl: "${DYN_ZONES_MCP_URL}",
  llmBaseUrl: "${LLM_BASE_URL}",
  groupsBaseUrl: "${GROUPS_BASE_URL}",
  notificationsBaseUrl: "${NOTIFICATIONS_BASE_URL}",
  overleafUrl: "${OVERLEAF_URL}",
  acmeServer: "${ACME_SERVER:-https://certificates.dhbw.cloud}",
  backHosts: "${BACK_HOSTS-jupyter.gpu.services.dhbw.cloud,chat.gpu.services.dhbw.cloud}",
  dummyAuth: ${DUMMY_AUTH:-false},
  "oidc": {
    "client_id": "${OIDC_CLIENT_ID}",
    "issuer_url": "${OIDC_ISSUER_URL}",
    "end_session_url": "${OIDC_END_SESSION_URL}",
  }
};
EOF

# Execute the main container command passed via CMD (e.g., the Caddy command).
exec "$@"