import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import { stashUndo } from '../lib/undo';
import type { CartItem } from '../types/store';

interface QuantityStepperProps {
    item: CartItem;
    /** Shared validation error for the quantity field, if the server rejected it. */
    quantityError: string | null;
}

/** Shared id for the cart-level quantity validation message. */
export const QUANTITY_ERROR_ID = 'cart-quantity-error';

const SUBMIT_DELAY_MS = 500;

/**
 * Stepper + direct-entry quantity control for a cart line. Changes submit to
 * the update endpoint immediately (typed edits debounce); stepping below 1
 * removes the line, stashing an undo payload first.
 */
export default function QuantityStepper({ item, quantityError }: QuantityStepperProps) {
    const [value, setValue] = useState(String(item.quantity));
    const [pending, setPending] = useState(false);
    const timerRef = useRef<number | null>(null);

    const max = Math.min(99, item.stock);
    const soldOut = item.stock === 0;
    const atMax = !soldOut && item.quantity >= max;

    // A fresh server quantity means the last submit landed — re-sync the
    // input and cancel any debounce still in flight.
    useEffect(() => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
        }
        setValue(String(item.quantity));
    }, [item.quantity]);

    // Never leave a debounce timer running after unmount.
    useEffect(() => {
        return () => {
            if (timerRef.current !== null) {
                window.clearTimeout(timerRef.current);
            }
        };
    }, []);

    const beginSubmit = (next: number) => {
        setPending(true);

        const stop = router.on('finish', () => {
            stop();
            setPending(false);
        });

        router.post(`/cart/items/${item.product_id}/update`, { quantity: next }, { preserveScroll: true });
    };

    const removeLine = () => {
        setPending(true);
        stashUndo({ productId: item.product_id, quantity: item.quantity, name: item.name });

        const stop = router.on('finish', () => {
            stop();
            setPending(false);
        });

        router.post(`/cart/items/${item.product_id}/remove`, {}, { preserveScroll: true });
    };

    const apply = (next: number) => {
        if (pending || soldOut) {
            return;
        }

        if (next < 1) {
            removeLine();
            return;
        }

        const clamped = Math.min(next, Math.max(max, 1));
        setValue(String(clamped));

        if (clamped !== item.quantity) {
            beginSubmit(clamped);
        }
    };

    const step = (delta: number) => {
        const current = Number.parseInt(value, 10);
        apply((Number.isNaN(current) ? item.quantity : current) + delta);
    };

    const handleChange = (raw: string) => {
        setValue(raw);

        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
        }

        const parsed = Number.parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed < 1 || parsed > max) {
            return;
        }

        timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            if (parsed !== item.quantity) {
                beginSubmit(parsed);
            }
        }, SUBMIT_DELAY_MS);
    };

    const handleBlur = () => {
        const parsed = Number.parseInt(value, 10);
        if (Number.isNaN(parsed) || parsed < 1) {
            setValue(String(item.quantity));
            return;
        }

        apply(parsed);
    };

    return (
        <div aria-busy={pending} className={'flex items-stretch ' + (pending ? 'opacity-70' : '')}>
            <button
                type="button"
                onClick={() => step(-1)}
                disabled={pending || soldOut}
                aria-label={
                    item.quantity <= 1 && !soldOut
                        ? `Remove ${item.name} from cart`
                        : `Decrease quantity of ${item.name}`
                }
                className="h-11 w-11 cursor-pointer border-2 border-ink bg-paper font-mono text-lg leading-none transition-colors hovers:bg-ink hovers:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:border-ink/30 disabled:text-ink-soft"
            >
                <span aria-hidden="true">−</span>
            </button>
            <input
                id={`quantity-${item.product_id}`}
                name="quantity"
                type="number"
                inputMode="numeric"
                min={1}
                max={soldOut ? undefined : max}
                value={value}
                onChange={(event) => handleChange(event.target.value)}
                onBlur={handleBlur}
                disabled={pending || soldOut}
                aria-label={`Quantity of ${item.name}`}
                aria-invalid={quantityError !== null || undefined}
                aria-describedby={quantityError !== null ? QUANTITY_ERROR_ID : undefined}
                className="h-11 w-16 border-y-2 border-ink bg-paper text-center font-mono text-sm focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-oxide disabled:border-ink/30 disabled:text-ink-soft"
            />
            <button
                type="button"
                onClick={() => step(1)}
                disabled={pending || soldOut || atMax}
                aria-label={`Increase quantity of ${item.name}`}
                className="h-11 w-11 cursor-pointer border-2 border-ink bg-paper font-mono text-lg leading-none transition-colors hovers:bg-ink hovers:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:border-ink/30 disabled:text-ink-soft"
            >
                <span aria-hidden="true">+</span>
            </button>
        </div>
    );
}
