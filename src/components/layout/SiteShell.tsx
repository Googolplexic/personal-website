import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { PageTransition } from './PageTransition';
import { DeferredAnalytics } from './DeferredAnalytics';
import { BackToTop } from '../ui/BackToTop';
import { CommandMenuHost } from '../command/CommandMenuHost';
import { useCustomCursor } from '../../utils/useCustomCursor';
import { useSpotlightPreference } from '../../useSpotlightPreference';
import { trackTelemetry } from '../../utils/telemetry';

const SpotlightDust = lazy(() => import('../ui/SpotlightDust').then(m => ({ default: m.SpotlightDust })));

/** Navigation, footer and the gallery lighting that surround every page. */
export function SiteShell({ children }: { children: ReactNode }) {
    const location = useLocation();
    const isAdmin = location.pathname === '/admin';
    const previousPublicPath = useRef<string | null>(null);
    useCustomCursor(!isAdmin);
    const { enabled: spotlightEnabled } = useSpotlightPreference();
    // Don’t mount SpotlightDust until after main content can paint (preserves LCP).
    const [mountSpotlightDust, setMountSpotlightDust] = useState(false);

    useEffect(() => {
        if (isAdmin) return;
        let source = previousPublicPath.current ? `internal:${previousPublicPath.current}` : 'direct';
        if (!previousPublicPath.current && document.referrer) {
            try {
                const referrer = new URL(document.referrer);
                if (referrer.origin !== window.location.origin) source = `external:${referrer.hostname}`;
                else if (referrer.pathname !== '/admin' && referrer.pathname !== location.pathname) source = `internal:${referrer.pathname}`;
            } catch {
                source = 'direct';
            }
        }
        trackTelemetry({ type: 'page_view', path: location.pathname, source });
        previousPublicPath.current = location.pathname;
    }, [isAdmin, location.pathname]);

    useEffect(() => {
        if (isAdmin || !spotlightEnabled) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const frame = requestAnimationFrame(() => setMountSpotlightDust(true));
        return () => cancelAnimationFrame(frame);
    }, [isAdmin, spotlightEnabled]);

    return (
        <div className="min-h-screen w-full overflow-x-clip bg-canvas text-ink transition-colors duration-500 md:text-base text-sm">
            <a
                href="#main"
                className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-300 focus:px-4 focus:py-3 focus:bg-canvas focus:border focus:border-solid focus:border-gold font-body text-xs uppercase tracking-[0.15em] text-gold no-underline"
            >
                Skip to content
            </a>
            {/* Global spotlight overlay — at root level so no ancestor transform can clip it */}
            {!isAdmin && <div id="global-spotlight" />}
            {/* Page-wide dim overlay — darkens everything outside cursor area */}
            {!isAdmin && <div id="page-dim" />}
            {!isAdmin && mountSpotlightDust && spotlightEnabled && (
                <Suspense fallback={null}>
                    <SpotlightDust />
                </Suspense>
            )}
            {!isAdmin && <Navbar />}
            <main id="main" tabIndex={-1} className="min-h-screen focus:outline-none">
                <PageTransition>{children}</PageTransition>
            </main>
            {!isAdmin && <Footer />}
            {!isAdmin && <BackToTop />}
            {!isAdmin && <CommandMenuHost />}
            <DeferredAnalytics />
        </div>
    );
}
