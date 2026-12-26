import { apiUrl } from '../config/api';

const DISABLED_KEY = 'site-telemetry-disabled';

export function isTelemetryDisabled(): boolean {
    try {
        return localStorage.getItem(DISABLED_KEY) === 'true';
    } catch {
        return true;
    }
}

type TelemetryEvent =
    | { type: 'page_view'; path: string; source: string }
    | { type: 'share'; path: string; method: 'native' | 'copy' }
    | { type: 'gallery_view'; path: string }
    | { type: 'site_search'; path: string; term: string; surface: 'navbar' | 'gallery' };

/** Sends only allow-listed fields to the site's own API; no IDs or cookies are added. */
export function trackTelemetry(event: TelemetryEvent) {
    if (isTelemetryDisabled()) return;

    void fetch(apiUrl('/telemetry'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event),
        keepalive: true,
    }).catch(() => undefined);
}
