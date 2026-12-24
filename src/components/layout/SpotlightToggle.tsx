import { useSpotlightPreference } from '../../useSpotlightPreference';

/** Compact gallery-light control for the wide primary navigation. */
export function SpotlightToggle() {
    const { enabled, toggleEnabled } = useSpotlightPreference();

    return (
        <button
            type="button"
            aria-pressed={enabled}
            aria-label={`Turn spotlight ${enabled ? 'off' : 'on'}`}
            title={`Turn spotlight ${enabled ? 'off' : 'on'}`}
            onClick={toggleEnabled}
            className="spotlight-toggle inline-flex size-6 shrink-0 items-center justify-center bg-transparent focus-visible:outline focus-visible:outline-1 focus-visible:outline-gold"
        >
            <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                width="20"
                height="20"
                className="shrink-0"
            >
                <circle cx="12" cy="12" r="3.25" fill="currentColor" stroke="none" />
                <path d="M12 2.5v2M12 19.5v2M21.5 12h-2M4.5 12h-2m16.22-6.72-1.42 1.42M6.7 17.3l-1.42 1.42m13.44 0-1.42-1.42M6.7 6.7 5.28 5.28" />
            </svg>
        </button>
    );
}
