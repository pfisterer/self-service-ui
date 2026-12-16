// Pure helpers for the feature gates of GET /v1/config (features), without React, so cloud-status.jsx and use-features.js share them.

// featureOpen reads a config: a gate the config does not name is open (an older API without gates, or a gate no environment restricts), only an explicit false closes it.
export function featureOpen(config, name) {
    return config?.features?.[name] !== false;
}

// LATEX is the gate of the area LaTeX (Overleaf): closed for a viewer, the portal knows no LaTeX resources for them, so neither the menu, the project lists, the forms nor "Meine Ressourcen" show the area or the line on Overleaf access. The budget limits still list the LaTeX resources (budgetResources), and Overleaf's access question (os-mgt-api) does not ask the gate at all: it goes by the auto-approve budgets. Open unless configured (featureOpen); on production at first only for the root admins (FEATURE_GATES={"latex":["group:root-admin"]}), because budgets that inherit the root's limit would otherwise offer it too.
export const LATEX = 'latex';

// STORAGE is the gate of the object storage (S3) page of Cloud: closed for a viewer, neither the menu entry nor /cloud/storage shows (useObjectStorageConfig answers null). The S3 API behind it does not ask the gate. On production at first only for single people, to try it out.
export const STORAGE = 'storage';

// withGatedAreas is the config as the portal uses it: the resources of an area whose gate is closed for the viewer are left out. budgetResources keeps the whole catalogue for the limits of a budget (BudgetFormModal on the budgets page): a manager sets LaTeX on a budget like any resource, whether or not the area shows for them, since what an auto-approve budget grants of it is the access to Overleaf.
export function withGatedAreas(config) {
    if (!config || !Array.isArray(config.resources)) return config;
    const withAll = { ...config, budgetResources: config.resources };
    if (featureOpen(config, LATEX)) return withAll;
    return { ...withAll, resources: config.resources.filter(r => r?.area !== LATEX) };
}
