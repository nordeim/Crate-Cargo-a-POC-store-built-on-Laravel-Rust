import { router, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import type { FlashMessages, SharedProps } from '../types/store';

interface ToastStackProps {
    onViewCrate: () => void;
}

interface Toast {
    /** Visit identity: two identical messages from two visits both show. */
    key: string;
    message: string;
    kind: 'success' | 'error';
}

/** Plain success toasts auto-dismiss after this long (ms); errors stay. */
const INFO_MS = 5000;

function readFlash(flash: unknown): FlashMessages {
    if (flash && typeof flash === 'object') {
        return flash as FlashMessages;
    }

    return {};
}

/**
 * The persistent toast host. Each Inertia visit (including the first page
 * load) contributes at most one toast keyed by its visit id, so an identical
 * message — "added to your cart" twice — always announces again. Successes
 * carry a View crate action; errors stay until dismissed.
 */
export default function ToastStack({ onViewCrate }: ToastStackProps) {
    const [initialFlash] = useState(() => readFlash(usePage<SharedProps>().props.flash));
    const [toasts, setToasts] = useState<Toast[]>([]);
    const timeouts = useRef(new Map<string, number>());
    const seenInitial = useRef(false);

    const push = (message: unknown, kind: Toast['kind'], key: string) => {
        if (typeof message !== 'string' || message === '') return;

        setToasts((current) => [...current, { key, message, kind }]);

        if (kind !== 'success') return;

        const timer = window.setTimeout(() => dismiss(key), INFO_MS);
        timeouts.current.set(key, timer);
    };

    const dismiss = (key: string) => {
        const timer = timeouts.current.get(key);

        if (timer !== undefined) {
            window.clearTimeout(timer);
            timeouts.current.delete(key);
        }

        setToasts((current) => current.filter((toast) => toast.key !== key));
    };

    // The first page load arrives without a success event; show its flash once.
    useEffect(() => {
        if (seenInitial.current) return;
        seenInitial.current = true;

        if (typeof initialFlash.error === 'string') push(initialFlash.error, 'error', 'initial-error');
        else if (typeof initialFlash.toast === 'string') push(initialFlash.toast, 'success', 'initial-toast');
    }, [initialFlash]);

    // Every subsequent visit announces its own flash, even when the message
    // repeats — each success event gets its own key.
    useEffect(() => {
        let visit = 0;

        const remove = router.on('success', (event) => {
            visit += 1;

            const flash = readFlash(event.detail.page.props.flash);
            const key = `visit-${visit}-${event.detail.visitId ?? ''}`;

            if (typeof flash.error === 'string') push(flash.error, 'error', key);
            else if (typeof flash.toast === 'string') push(flash.toast, 'success', key);
        });

        return remove;
    }, []);

    useEffect(
        () => () => {
            for (const timer of timeouts.current.values()) window.clearTimeout(timer);
        },
        [],
    );

    if (toasts.length === 0) return null;

    return (
        <div
            aria-live="polite"
            className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2"
        >
            {toasts.map((toast) => (
                <div
                    key={toast.key}
                    className="pointer-events-auto flex w-fit items-center gap-4 bg-navy px-5 py-2 text-bone motion-safe:animate-toast-in"
                >
                    <span>{toast.message}</span>
                    {toast.kind === 'success' && (
                        <button
                            type="button"
                            onClick={() => {
                                dismiss(toast.key);
                                onViewCrate();
                            }}
                            className="min-h-10 bg-sun px-4 font-semibold text-navy"
                        >
                            View crate
                        </button>
                    )}
                    <button
                        type="button"
                        aria-label={`Dismiss: ${toast.message}`}
                        onClick={() => dismiss(toast.key)}
                        className="min-h-10 px-2 text-bone/70 underline underline-offset-4"
                    >
                        Dismiss
                    </button>
                </div>
            ))}
        </div>
    );
}
