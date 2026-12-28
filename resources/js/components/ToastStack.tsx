import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import type { FlashMessages } from '../types/store';

interface ToastStackProps {
    onViewCrate: () => void;
}

interface Toast {
    /** Event identity: two identical messages from two events both show. */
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
 * The persistent toast host. Inertia v3 fires a dedicated `flash` event per
 * visit — including the initial page load — with the flash payload in
 * `event.detail.flash`; each event gets its own toast, so an identical
 * message ("added to your cart" twice) always announces again. Successes
 * carry a View-crate action; errors persist until dismissed.
 *
 * The live region is always mounted: a region that springs into existence
 * with its first message can be missed by assistive tech.
 */
export default function ToastStack({ onViewCrate }: ToastStackProps) {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const timeouts = useRef(new Map<string, number>());
    const seq = useRef(0);

    const dismiss = (key: string) => {
        const timer = timeouts.current.get(key);

        if (timer !== undefined) {
            window.clearTimeout(timer);
            timeouts.current.delete(key);
        }

        setToasts((current) => current.filter((toast) => toast.key !== key));
    };

    const push = (flash: unknown, key: string) => {
        const { toast, error } = readFlash(flash);

        if (typeof error === 'string' && error !== '') {
            setToasts((current) => [...current, { key, message: error, kind: 'error' }]);
        } else if (typeof toast === 'string' && toast !== '') {
            setToasts((current) => [...current, { key, message: toast, kind: 'success' }]);

            const timer = window.setTimeout(() => dismiss(key), INFO_MS);
            timeouts.current.set(key, timer);
        }
    };

    useEffect(() => {
        const remove = router.on('flash', (event) => {
            seq.current += 1;
            push(event.detail.flash, `flash-${seq.current}`);
        });

        return remove;
    }, []);

    useEffect(
        () => () => {
            for (const timer of timeouts.current.values()) window.clearTimeout(timer);
        },
        [],
    );

    return (
        <div
            id="toasts"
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
