import { useState } from 'react';
import { trackTelemetry } from '../../utils/telemetry';

interface ShareButtonProps {
    url: string;
    title: string;
    description?: string;
    className?: string;
}

export function ShareButton({ url, title, description, className = '' }: ShareButtonProps) {
    const [state, setState] = useState<'idle' | 'copied'>('idle');

    const handleShare = async (e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault(); // prevent parent <a> from following its href
        try {
            if (navigator.share) {
                const shareText = [title, description].filter(Boolean).join('\n\n');
                await navigator.share({ url, title, text: shareText || undefined });
                trackTelemetry({ type: 'share', path: new URL(url, window.location.origin).pathname, method: 'native' });
            } else {
                // Just the URL — most paste targets (Slack, Discord, email) unfurl and show OG preview
                await navigator.clipboard.writeText(url);
                trackTelemetry({ type: 'share', path: new URL(url, window.location.origin).pathname, method: 'copy' });
                setState('copied');
                setTimeout(() => setState('idle'), 2000);
            }
        } catch {
            // User cancelled or permission denied — do nothing
        }
    };

    const shareIcon = (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline ml-1">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
            <polyline points="16 6 12 2 8 6" />
            <line x1="12" y1="2" x2="12" y2="15" />
        </svg>
    );

    const checkIcon = (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline ml-1">
            <polyline points="20 6 9 17 4 12" />
        </svg>
    );

    return (
        <button
            type="button"
            onClick={handleShare}
            className={`block min-h-11 px-0 py-2.5 text-xs tracking-[0.15em] uppercase font-body text-ink-muted link-underline ${className}`}
            title={state === 'copied' ? 'Link copied!' : 'Share'}
            aria-label="Share"
        >
            {state === 'copied' ? (
                <>Copied{checkIcon}</>
            ) : (
                <>Share{shareIcon}</>
            )}
        </button>
    );
}
