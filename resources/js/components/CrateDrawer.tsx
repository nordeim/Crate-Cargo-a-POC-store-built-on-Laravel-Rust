import { Link, router, usePage } from '@inertiajs/react';
import { type MouseEvent, useEffect, useRef, useState } from 'react';

import CartThumb from './CartThumb';
import LineStepper from './LineStepper';
import { money } from '../lib/money';
import type { CartItem, SharedCart, SharedProps } from '../types/store';

interface CrateDrawerProps {
    open: boolean;
    cart: SharedCart;
    onClose: () => void;
}

/** A removed line kept for one-click restore: which product, how many. */
interface Removed {
    slug: string;
    name: string;
    quantity: number;
}

/**
 * The slide-over crate: a native <dialog> (free focus trap, Escape handling
 * and backdrop), steppers that never lose keyboard focus, and an undo banner
 * that takes focus when its row disappears. Undo state is drawer-local, so it
 * is scoped to the operation that caused it and never consumed by unrelated
 * navigation.
 */
export default function CrateDrawer({ open, cart, onClose }: CrateDrawerProps) {
    const dialog = useRef<HTMLDialogElement>(null);
    const undoButton = useRef<HTMLButtonElement>(null);
    const { props } = usePage<SharedProps>();
    // The latest error flash, mirrored INSIDE the dialog: the layout-level
    // toasts sit under the modal's backdrop (top layer), dimmed and
    // unclickable — errors raised from the drawer belong where they can be
    // read and acted on (audit M6).
    const flashError = (() => {
        const flash = props.flash;

        if (flash && typeof flash === 'object' && 'error' in flash) {
            const message = (flash as { error?: unknown }).error;

            if (typeof message === 'string') return message;
        }

        return null;
    })();
    const [removed, setRemoved] = useState<Removed | null>(null);

    useEffect(() => {
        const element = dialog.current;

        if (!element) return;
        if (open && !element.open) element.showModal();
        if (!open && element.open) element.close();
    }, [open]);

    // The removed row's controls are gone from the tab order; hand focus to Undo.
    useEffect(() => {
        if (removed) undoButton.current?.focus();
    }, [removed]);

    const backdropClick = (event: MouseEvent<HTMLDialogElement>) => {
        if (event.target === dialog.current) onClose();
    };

    const post = (url: string, data: Record<string, number>) => {
        router.post(url, data, { preserveScroll: true, preserveState: true });
    };

    const remove = (item: CartItem) => {
        setRemoved({ slug: item.slug, name: item.name, quantity: item.quantity });
        post(`/cart/items/${item.slug}/remove`, {});
    };

    const restore = () => {
        if (removed) post(`/cart/items/${removed.slug}/restore`, { quantity: removed.quantity });
        setRemoved(null);
    };

    const subtotal = cart.subtotal;

    return (
        <dialog
            ref={dialog}
            onClose={onClose}
            onClick={backdropClick}
            aria-labelledby="crate-title"
            className="m-0 ml-auto h-dvh max-h-none w-full max-w-md bg-bone p-0 text-navy backdrop:bg-navy/70 motion-safe:animate-drawer-in"
        >
            <div className="flex h-full flex-col">
                <header className="flex items-center justify-between border-b border-navy/15 px-6 py-4">
                    <h2 id="crate-title" className="font-display text-4xl leading-none font-extrabold uppercase">
                        Your crate
                    </h2>
                    <button type="button" onClick={onClose} className="min-h-11 px-2 underline underline-offset-4">
                        Close
                    </button>
                </header>

                <div className="flex-1 overflow-y-auto px-6 py-4">
                    {flashError !== null && (
                        <p
                            role="alert"
                            className="mb-4 border-2 border-navy bg-sun px-4 py-3 text-sm font-semibold text-navy"
                        >
                            {flashError}
                        </p>
                    )}

                    <p className="sr-only" role="status">
                        {cart.items.length} {cart.items.length === 1 ? 'line' : 'lines'}, subtotal {money(subtotal)}
                    </p>

                    {removed && (
                        <div className="mb-4 flex items-center justify-between gap-3 bg-navy px-4 py-3 text-bone">
                            <span>{removed.name} removed.</span>
                            <button
                                ref={undoButton}
                                type="button"
                                onClick={restore}
                                className="min-h-10 bg-bone px-4 font-semibold text-navy"
                            >
                                Undo
                            </button>
                        </div>
                    )}

                    {cart.items.length === 0 ? (
                        <div className="py-16 text-center">
                            <p className="font-display text-3xl font-bold uppercase">Nothing packed yet</p>
                            <button
                                type="button"
                                onClick={onClose}
                                className="mt-6 min-h-12 bg-navy px-7 font-semibold text-bone"
                            >
                                Browse the goods
                            </button>
                        </div>
                    ) : (
                        <ul className="divide-y divide-navy/15">
                            {cart.items.map((item) => (
                                <li key={item.product_id} className="flex gap-4 py-4">
                                    <CartThumb src={item.image_url} />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex justify-between gap-3">
                                            <p className="truncate font-semibold">{item.name}</p>
                                            <p className="tabular-nums">{money(item.line_total_cents)}</p>
                                        </div>
                                        <p className="text-sm text-navy-soft">{money(item.price_cents)} each</p>
                                        <LineStepper item={item} onRemove={() => remove(item)} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                {cart.items.length > 0 && (
                    <footer className="border-t border-navy/15 p-6">
                        <div className="flex items-baseline justify-between">
                            <span>Subtotal</span>
                            <span className="font-display text-4xl font-extrabold tabular-nums">{money(subtotal)}</span>
                        </div>
                        <Link
                            href="/checkout"
                            onClick={onClose}
                            className="mt-4 flex min-h-12 w-full items-center justify-center bg-navy px-7 font-semibold text-bone transition-colors hovers:bg-navy-deep"
                        >
                            Check out
                        </Link>
                    </footer>
                )}
            </div>
        </dialog>
    );
}
