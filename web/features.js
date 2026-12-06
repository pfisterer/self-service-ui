// Which sections this deployment has. One image serves every environment, so
// this is runtime configuration, read once from the config.js the container
// writes at start.
//
// It used to be implicit: no cloudResourcesBaseUrl meant the API client failed
// to load, which meant no /projects route and no status queries. The client is
// a build-time dependency now and always exists, so the absence of a URL has to
// be stated as a fact rather than inferred from a failure.
export const cloudProjectsEnabled = Boolean(window?.appconfig?.cloudResourcesBaseUrl);

// The same statement for the other half. It used to be missing, and the DNS
// section was rendered unconditionally — harmless while every deployment ran
// dynamic-zones, wrong since the umbrella chart grew a `dynamic-zones.enabled`
// condition: a deployment without it would offer a section whose every request
// goes nowhere.
//
// Read from the configured URL, never from a failed request. "The API answered
// with an error" and "this deployment has no DNS" have to stay separate
// answers: inferring the second from the first would make a restarting backend
// look like a feature that was never installed, and quietly hide the tokens
// belonging to it.
export const dnsZonesEnabled = Boolean(window?.appconfig?.dynamicZonesBaseUrl);

// The LLM service (llm-management-api) runs in a cluster of its own; this UI
// only offers its section. Whether a person may SEE it is not decided here but
// by the service: without an access rule, /v1/me answers with an empty role
// and the section stays hidden (see llm/use-llm-me.jsx).
export const llmEnabled = Boolean(window?.appconfig?.llmBaseUrl);

// Groups maintained by hand (the role provider's local source), reached through this UI's proxy. Whether a person sees the section is the service's answer (groups/use-groups-me.jsx): it is offered to whoever maintains a group.
export const groupsEnabled = Boolean(window?.appconfig?.groupsBaseUrl);

// The notification service (pfisterer/notifications), reached through this UI's proxy: its settings page in the account menu and the bell in the header (notifications/bell.jsx). Empty notificationsBaseUrl leaves both out.
export const notificationsEnabled = Boolean(window?.appconfig?.notificationsBaseUrl);

// Overleaf: the button "Overleaf LaTeX-Service öffnen" with the line on what the budgets give there (latex-area.jsx: start page, "Meine Ressourcen") and the link "Overleaf öffnen" on the LaTeX projects from before. Empty leaves it out; the LaTeX area itself comes from the catalogue of the projects API (resources of area latex), not from here.
export const overleafUrl = window?.appconfig?.overleafUrl || '';

// At least one API has to be there for a token to be issuable at all.
export const apiTokensEnabled = dnsZonesEnabled || cloudProjectsEnabled || llmEnabled;

// Both APIs also speak MCP, so an AI assistant can work on someone's behalf.
// SEPARATE values, not derived from the base URLs: those may be the BFF paths,
// which authenticate browser sessions with cookies and answer a bearer token
// with a login redirect. An MCP client needs the API's own host, and nothing in
// the browser can work that out from the BFF URL.
//
// One per API rather than one flag for both: a deployment can perfectly well run
// a version of one service that speaks MCP and a version of the other that does
// not, and offering an address that answers 404 is worse than offering none.
export const cloudProjectsMcpUrl = window?.appconfig?.cloudResourcesMcpUrl || '';
export const dnsZonesMcpUrl = window?.appconfig?.dynamicZonesMcpUrl || '';

// runningVersion is the version shown in the footer: the tag the container is deployed under (APP_VERSION, written into config.js at start), else the version the bundle was built with. A stable release retags the image of the pre-release before it without rebuilding, so the built-in version can be the pre-release's.
export function runningVersion(config = window?.appconfig, builtIn = __APP_VERSION__) {
    const v = typeof config?.appVersion === 'string' ? config.appVersion.trim() : '';
    return v || builtIn;
}
