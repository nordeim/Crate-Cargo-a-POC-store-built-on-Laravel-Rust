import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import type { CartItem } from '../types/store';

interface LineStepperProps {
    item: CartItem;
    onRemove: () => void;
}

/**
 * One cart line's stepper, shared by the drawer and the full crate page.
 *
 * - `aria-disabled` instead of `disabled` keeps keyboard focus at the cap —
 *   a disabled control would drop focus to the page body mid-interaction.
 * - One `apply` path cancels any pending debounce timer first, so a typed
 *   edit can never submit twice (blur + timer).
 * - Rejections show beside this line only and revert the box to the
 *   server's truth; other lines are never marked invalid.
 */
export default function LineStepper({ item, onRemove }: LineStepperProps) {
    const [quantity, setQuantity] = useState(item.quantity);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const timer = useRef<number | null>(null);
    const cap = Math.min(item.stock, 99);

    useEffect(() => setQuantity(item.quantity), [item.quantity]);

    useEffect(
        () => () => {
            if (timer.current !== null) window.clearTimeout(timer.current);
        },
        [],
    );

    const apply = (next: number) => {
        if (timer.current !== null) {
            window.clearTimeout(timer.current);
            timer.current = null;
        }

        if (pending || next === item.quantity) return;

        if (next < 1) {
            onRemove();
            return;
        }

        if (next > cap) {
            // The cap is honest about what we can pack — say so instead of
            // silently ignoring the typed value.
            setError(`You can pack up to ${cap} of this.`);
            setQuantity(item.quantity);
            return;
        }

        setPending(true);
        setError(null);
        setQuantity(next);
        router.post(
            `/cart/items/${item.product_id}/update`,
            { quantity: next },
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => setPending(false),
                onFinish: () => setPending(false),
                onError: (errors) => {
                    setPending(false);
                    setQuantity(item.quantity);
                    setError(typeof errors.quantity === 'string' ? errors.quantity : 'That quantity is not available.');
                },
            },
        );
    };

    const onChange = (value: string) => {
        const parsed = Number.parseInt(value.replace(/\D/g, ''), 10);
        const next = Number.isNaN(parsed) ? item.quantity : parsed;
        setQuantity(next);

        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => apply(next), 500);
    };

    const minusLabel = item.quantity === 1 ? `Remove ${item.name}` : `Decrease ${item.name}`;

    return (
        <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center border-2 border-navy">
                <button
                    type="button"
                    aria-label={minusLabel}
                    aria-disabled={pending}
                    onClick={() => apply(quantity - 1)}
                    className="size-11 text-xl transition-colors hovers:bg-navy/10 aria-disabled:cursor-not-allowed aria-disabled:opacity-30"
                >
                    −
                </button>
                <label className="sr-only" htmlFor={`qty-${item.product_id}`}>
                    Quantity of {item.name}
                </label>
                <input
                    id={`qty-${item.product_id}`}
                    type="text"
                    inputMode="numeric"
                    value={quantity}
                    aria-label={`Quantity of ${item.name}`}
                    aria-invalid={error !== null}
                    aria-describedby={error === null ? undefined : `qty-${item.product_id}-error`}
                    onChange={(event) => onChange(event.target.value)}
                    onBlur={() => apply(quantity)}
                    className="w-10 border-x-2 border-navy bg-transparent py-1 text-center tabular-nums"
                />
                <button
                    type="button"
                    aria-label={`Increase ${item.name}`}
                    aria-disabled={pending || quantity >= cap}
                    onClick={() => apply(quantity + 1)}
                    className="size-11 text-xl transition-colors hovers:bg-navy/10 aria-disabled:cursor-not-allowed aria-disabled:opacity-30"
                >
                    +
                </button>
            </div>
            <span className="text-sm text-navy-soft">
                {item.stock === 0 ? 'Sold out' : item.stock <= 5 ? `Only ${item.stock} left` : ''}
            </span>
            {error && (
                <p id={`qty-${item.product_id}-error`} role="alert" className="w-full text-sm font-semibold">
                    {error}
                </p>
            )}
        </div>
    );
}
