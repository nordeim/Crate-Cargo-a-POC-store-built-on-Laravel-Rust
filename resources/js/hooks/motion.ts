import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * True when the visitor asked the system for reduced motion. The server
 * snapshot is `false`, so SSR always renders the full experience's markup;
 * a reduced-motion client swaps to the still variants after hydration (a
 * one-time settle, never a mismatch crash).
 */
export function useReducedMotion(): boolean {
    return useSyncExternalStore(
        (notify) => {
            const media = window.matchMedia(REDUCED_MOTION);
            media.addEventListener('change', notify);

            return () => media.removeEventListener('change', notify);
        },
        () => window.matchMedia(REDUCED_MOTION).matches,
        () => false,
    );
}

/** True after mount — SSR and the first paint render the pre-JS layout. */
export function useMounted(): boolean {
    const [mounted, setMounted] = useState(false);

    useEffect(() => setMounted(true), []);

    return mounted;
}

/**
 * How far a tall section has scrolled through its sticky stage (0–1).
 *
 * The progress is written to the section's `--p` CSS variable, so scrubbed
 * effects (clip-path, opacity, translate) run entirely in the compositor —
 * no React state per scroll tick. `onProgress` is for the rare case that
 * genuinely needs React state (the unpacking scene's active step).
 *
 * Disabled when reduced motion is requested: `--p` simply stays at 0 and the
 * scene renders its initial frame — that IS the still variant.
 */
export function useScrollProgress<T extends HTMLElement>(enabled: boolean, onProgress?: (progress: number) => void) {
    const ref = useRef<T>(null);
    const callback = useRef(onProgress);

    useEffect(() => {
        callback.current = onProgress;
    });

    useEffect(() => {
        const element = ref.current;

        if (element === null || !enabled) return;

        let frame = 0;

        const measure = () => {
            frame = 0;
            const rect = element.getBoundingClientRect();
            const travel = rect.height - window.innerHeight;
            const progress = travel <= 0 ? 0 : Math.min(1, Math.max(0, -rect.top / travel));

            element.style.setProperty('--p', progress.toFixed(4));
            callback.current?.(progress);
        };

        const schedule = () => {
            if (frame === 0) frame = window.requestAnimationFrame(measure);
        };

        measure();
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);

        return () => {
            window.cancelAnimationFrame(frame);
            window.removeEventListener('scroll', schedule);
            window.removeEventListener('resize', schedule);
        };
    }, [enabled]);

    return ref;
}

/**
 * True once the element has entered the viewport. Entrance effects fire a
 * single time; the observer disconnects after the first intersection.
 */
export function useSeen<T extends Element>(threshold = 0.15) {
    const ref = useRef<T>(null);
    const [seen, setSeen] = useState(false);

    useEffect(() => {
        const element = ref.current;

        if (element === null) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setSeen(true);
                    observer.disconnect();
                }
            },
            { threshold },
        );

        observer.observe(element);

        return () => observer.disconnect();
    }, [threshold]);

    return [ref, seen] as const;
}
