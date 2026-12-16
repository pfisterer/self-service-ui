// Pure helpers for the feature gates of GET /v1/config (features), without React, so cloud-status.jsx and use-features.js share them.

// featureOpen reads a config: a gate the config does not name is open (an older API without gates, or a gate no environment restricts), only an explicit false closes it.
export function featureOpen(config, name) {
    return config?.features?.[name] !== false;
}

// STORAGE is the gate of the object storage (S3) page of Cloud: closed for a viewer, neither the menu entry nor /cloud/storage shows (useObjectStorageConfig answers null). The S3 API behind it does not ask the gate. On production at first only for single people, to try it out.
export const STORAGE = 'storage';
