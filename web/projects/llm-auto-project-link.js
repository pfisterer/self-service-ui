// The link the chat (and anything else) uses to have the personal LLM project created in the portal: any page with ?llm-auto-project=1. A plain module without React or API imports, read once at load like acting-as.js, so the main bundle stays small and the answer does not depend on which page a redirect of the router (a section's Redirect to its first page) ends on.
//
// The parameter survives the sign-in: the oauth2-proxy in front sends a request without a session to the provider with the whole address (path and query) as the way back, and the portal's own ways to sign in again (providers/auth.jsx, providers/session.jsx) pass pathname and search as rd. So it stays in the address until the dialog opens for a signed-in person; only then does dropLlmAutoProjectParam take it out, so a reload or a bookmark does not open it again.

export const LLM_AUTO_PROJECT_PARAM = 'llm-auto-project';

// llmAutoProjectAsked tells whether the address asks for it (a value of 1 or true).
export function llmAutoProjectAsked(search = typeof window !== 'undefined' ? window.location.search : '') {
    const value = new URLSearchParams(search).get(LLM_AUTO_PROJECT_PARAM);
    return value === '1' || value === 'true';
}

// llmAutoProjectAskedAtLoad is the answer for the address the page was loaded with.
export const llmAutoProjectAskedAtLoad = llmAutoProjectAsked();

// withoutLlmAutoProjectParam is the address (path, query, hash) without the parameter.
export function withoutLlmAutoProjectParam({ pathname, search, hash }) {
    const params = new URLSearchParams(search);
    params.delete(LLM_AUTO_PROJECT_PARAM);
    const rest = params.toString();
    return pathname + (rest ? `?${rest}` : '') + (hash || '');
}

// dropLlmAutoProjectParam takes the parameter out of the current address, without a new history entry.
export function dropLlmAutoProjectParam() {
    if (typeof window === 'undefined' || !new URLSearchParams(window.location.search).has(LLM_AUTO_PROJECT_PARAM)) return;
    window.history.replaceState(window.history.state, document.title, withoutLlmAutoProjectParam(window.location));
}
