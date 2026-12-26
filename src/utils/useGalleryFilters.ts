import { useEffect, useMemo } from 'react';
import { parseFilters, writeFilters, type GalleryFilters } from './galleryFilters';
import { useClientSearchParams } from './useHydrated';
import { trackTelemetry } from './telemetry';

/** Listing filters kept in the query string, so a filtered view can be shared and survives Back. */
export function useGalleryFilters() {
    const [searchParams, setSearchParams] = useClientSearchParams();
    const filters = useMemo(() => parseFilters(searchParams), [searchParams]);

    useEffect(() => {
        const term = filters.search.trim();
        if (term.length < 2) return;
        const timer = window.setTimeout(() => {
            trackTelemetry({ type: 'site_search', path: window.location.pathname, term, surface: 'gallery' });
        }, 2000);
        return () => window.clearTimeout(timer);
    }, [filters.search]);

    const replaceFilters = (nextFilters: GalleryFilters) => {
        const next = new URLSearchParams(searchParams);
        writeFilters(next, nextFilters);
        if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
    };

    return {
        filters,
        update: (patch: Partial<GalleryFilters>) => replaceFilters({ ...filters, ...patch }),
        reset: () => replaceFilters(parseFilters(new URLSearchParams())),
    };
}
