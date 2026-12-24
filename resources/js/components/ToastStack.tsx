import { router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { takeUndo, type UndoPayload } from '../lib/undo';
import type { SharedProps } from '../types/store';

type ToastKind = 'toast' | 'error';

interface Toast {
    id: number;
    kind: ToastKind;
    message: string;
    undo: UndoPayload | null;
}

const TOAST_MS = 5500;

let nextToastId = 0;

function ToastCard({
    toast,
    onDismiss,
    onUndo,
}: {
    toast: Toast;
    onDismiss: (id: number) => void;
    onUndo: (toast: Toast) => void;
}) {
    const isError = toast.kind === 'error';

    useEffect(() => {
        if (isError) {
            return;
        }

        const timer = window.setTimeout(() => onDismiss(toast.id), TOAST_MS);

        return () => window.clearTimeout(timer);
    }, [isError, toast.id, onDismiss]);

    return (
        <article
            role={isError ? 'alert' : 'status'}
            className={
                'pointer-events-auto flex flex-col border-2 shadow-hard-lg motion-safe:animate-toast-in ' +
                (isError ? 'border-crimson bg-crimson text-paper' : 'border-ink bg-paper text-ink')
            }
        >
            <div className="flex items-start gap-3 px-4 py-3">
                <span
                    className={
                        'shrink-0 border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] ' +
                        (isError ? 'border-paper/60' : 'border-ink/50 text-ink-soft')
                    }
                >
                    {isError ? 'Attention' : 'Noted'}
                </span>
                <p className="flex-1 pt-0.5 text-sm leading-relaxed">{toast.message}</p>
                {toast.undo !== null && (
                    <button
                        type="button"
                        onClick={() => onUndo(toast)}
                        className="shrink-0 cursor-pointer border border-ink bg-paper px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink transition-colors hovers:border-oxide hovers:bg-oxide hovers:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                    >
                        Undo
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => onDismiss(toast.id)}
                    aria-label="Dismiss notification"
                    className={
                        'shrink-0 cursor-pointer border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide ' +
                        (isError
                            ? 'border-paper/60 hovers:bg-paper hovers:text-crimson'
                            : 'border-ink/50 hovers:border-ink hovers:bg-ink hovers:text-paper')
                    }
                >
                    Dismiss
                </button>
            </div>
            {!isError && (
                <div aria-hidden="true" className="h-1 origin-left bg-forest motion-safe:animate-toast-progress" />
            )}
        </article>
    );
}

interface PendingRestore {
    undo: UndoPayload;
    stashedAt: number;
}

const RESTORE_EXPIRY_MS = 30_000;

export default function ToastStack() {
    const { flash, props } = usePage<SharedProps>();
    const [toasts, setToasts] = useState<Toast[]>([]);
    const lastToastRef = useRef<string | null>(null);
    const lastErrorRef = useRef<string | null>(null);
    const restoreRef = useRef<PendingRestore | null>(null);
    const cartCount = typeof props.cartCount === 'number' ? props.cartCount : 0;

    const dismiss = useCallback((id: number) => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
    }, []);

    const push = useCallback((kind: ToastKind, message: string, undo: UndoPayload | null) => {
        setToasts((current) => [...current.slice(-2), { id: nextToastId++, kind, message, undo }]);
    }, []);

    // Server flash "toast" -> auto-dismissing success toast.
    useEffect(() => {
        const message = typeof flash.toast === 'string' ? flash.toast : null;
        if (message === null) {
            lastToastRef.current = null;
            return;
        }

        if (message !== lastToastRef.current) {
            lastToastRef.current = message;
            push('toast', message, null);
        }
    }, [flash.toast, push]);

    // Server flash "error" -> persistent error toast (user dismisses).
    useEffect(() => {
        const message = typeof flash.error === 'string' ? flash.error : null;
        if (message === null) {
            lastErrorRef.current = null;
            return;
        }

        if (message !== lastErrorRef.current) {
            lastErrorRef.current = message;
            push('error', message, null);
        }
    }, [flash.error, push]);

    // Cart removals stash an undo payload right before submitting; the drop
    // in cartCount hands it to us on the response that follows.
    useEffect(() => {
        const undo = takeUndo();
        if (undo !== null) {
            push('toast', `${undo.name} removed from your crate.`, undo);
        }
    }, [cartCount, push]);

    // A pending undo restore spans two visits: the re-add, then a quantity
    // update once that add has landed. One persistent listener consumes the
    // ref after each success and expires stale entries so a much later visit
    // can never fire a surprise update.
    useEffect(() => {
        const stopSuccess = router.on('success', () => {
            const pending = restoreRef.current;
            if (pending === null) {
                return;
            }

            restoreRef.current = null;

            if (Date.now() - pending.stashedAt <= RESTORE_EXPIRY_MS) {
                router.post(
                    `/cart/items/${pending.undo.productId}/update`,
                    { quantity: pending.undo.quantity },
                    { preserveScroll: true },
                );
            }
        });
        const stopError = router.on('error', () => {
            restoreRef.current = null;
        });

        return () => {
            stopSuccess();
            stopError();
        };
    }, []);

    const handleUndo = useCallback(
        (toast: Toast) => {
            const undo = toast.undo;
            if (undo === null) {
                return;
            }

            dismiss(toast.id);
            restoreRef.current = { undo, stashedAt: Date.now() };

            router.post(`/cart/items/${undo.productId}`, {}, { preserveScroll: true });
        },
        [dismiss],
    );

    if (toasts.length === 0) {
        return null;
    }

    return (
        <div
            aria-live="polite"
            className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-3 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96"
        >
            {toasts.map((toast) => (
                <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} onUndo={handleUndo} />
            ))}
        </div>
    );
}
