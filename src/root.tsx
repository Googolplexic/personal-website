import { useEffect, type ReactNode } from 'react';
import { Links, Meta, Outlet, Scripts, isRouteErrorResponse } from 'react-router';
import type { Route } from './+types/root';
import { SpotlightProvider } from './components/layout/SpotlightProvider';
import { SiteShell } from './components/layout/SiteShell';
import { NotFound } from './pages/NotFound';
import { printConsoleGreeting } from './utils/consoleGreeting';
import { notFoundMeta, seoMeta } from './utils/seo';
import './index.css';

// Runs before first paint: marks images loaded so they can fade in whole
// (React may hydrate after they finish), shows ones that arrive from the cache
// straight away (data-instant) instead of fading them in again, applies a saved "spotlight off"
// preference so the effects never flash on, and hides the native scrollbar
// where the custom cursor will replace it (conditions match useCustomCursor).
const HEAD_SCRIPT = `try{var p=new URLSearchParams(location.search),v=p.get('telemetry');if(location.pathname==='/admin'&&v===null)localStorage.setItem('site-telemetry-disabled','true');if(v==='off'||v==='on'){localStorage.setItem('site-telemetry-disabled',String(v==='off'));p.delete('telemetry');history.replaceState(history.state,'',location.pathname+(p.toString()?'?'+p.toString():'')+location.hash)}}catch(e){}try{var d=document,now=function(){return performance.now()},mark=function(img){if(img&&img.nodeName==='IMG'&&img.hasAttribute('data-fade')){if(now()-(img._fadeT||-1e9)<120)img.setAttribute('data-instant','');img.setAttribute('data-loaded','')}},seen=function(img){img._fadeT=now();img.removeAttribute('data-instant');if(img.complete)mark(img)},done=function(n){if(n.nodeName==='IMG'){if(n.hasAttribute('data-fade'))seen(n)}else if(n.querySelectorAll)n.querySelectorAll('img[data-fade]').forEach(seen)};d.addEventListener('load',function(e){mark(e.target)},true);d.addEventListener('error',function(e){mark(e.target)},true);new MutationObserver(function(rs){rs.forEach(function(r){if(r.type==='attributes'){if(!r.target.hasAttribute('data-fade'))return;r.target.removeAttribute('data-loaded');seen(r.target);return}r.addedNodes.forEach(done)})}).observe(d.documentElement,{subtree:true,childList:true,attributeFilter:['src']});d.documentElement.classList.add('img-fade')}catch(e){}try{var c=document.documentElement.classList,m=function(q){return matchMedia(q).matches},r=m('(prefers-reduced-motion: reduce)'),s=localStorage.getItem('spotlight-enabled');if(s==='false'||(s===null&&r))c.add('spotlight-disabled');if(!r&&m('(hover: hover) and (pointer: fine)')&&location.pathname!=='/admin')c.add('custom-scrollbar')}catch(e){}`;

export const links: Route.LinksFunction = () => [
    { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
    { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
    { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    { rel: 'manifest', href: '/site.webmanifest' },
    { rel: 'author', href: '/humans.txt' },
    { rel: 'ai-catalog', href: '/.well-known/ai-catalog.json' },
    { rel: 'alternate', type: 'application/rss+xml', title: 'Coleman Lai — All updates', href: 'https://www.colemanlai.com/rss.xml' },
    { rel: 'alternate', type: 'application/rss+xml', title: 'Coleman Lai — Portfolio', href: 'https://www.colemanlai.com/rss-portfolio.xml' },
    { rel: 'alternate', type: 'application/rss+xml', title: 'Coleman Lai — Origami', href: 'https://www.colemanlai.com/rss-origami.xml' },
];

// Every page sets its own tags; these only reach the fallback page used for /admin and 404s.
export const meta: Route.MetaFunction = ({ error }) => isRouteErrorResponse(error) && error.status === 404
    ? notFoundMeta()
    : seoMeta({
        title: 'Coleman Lai',
        description: 'Software projects and origami by Coleman Lai.',
        noindex: true,
    });

export function Layout({ children }: { children: ReactNode }) {
    return (
        // The head script may add a class to <html> before React hydrates
        <html lang="en" suppressHydrationWarning>
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
                <meta name="theme-color" content="#0a0a0a" />
                <meta name="color-scheme" content="dark" />
                <Meta />
                <Links />
                <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
            </head>
            <body>
                {children}
                <Scripts />
            </body>
        </html>
    );
}

export default function App() {
    useEffect(() => {
        const timer = setTimeout(printConsoleGreeting, 4000);
        return () => clearTimeout(timer);
    }, []);

    return (
        <SpotlightProvider>
            <SiteShell>
                <Outlet />
            </SiteShell>
        </SpotlightProvider>
    );
}

// Shown on the fallback page (/admin and 404s) until the app boots
export function HydrateFallback() {
    return null;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
    const notFound = isRouteErrorResponse(error) && error.status === 404;

    useEffect(() => {
        if (!notFound) console.error(error);
    }, [error, notFound]);

    return (
        <SpotlightProvider>
            <SiteShell>
                {notFound
                    ? <NotFound />
                    : <NotFound overline="Error" title="Something Went Wrong" message="This page hit an error. Try reloading." />}
            </SiteShell>
        </SpotlightProvider>
    );
}
