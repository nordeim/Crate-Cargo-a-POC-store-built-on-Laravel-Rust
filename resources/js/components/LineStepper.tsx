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
 * - A line can sit above what can be packed (stock dropped under it); a
 *   decrease is always clamped toward the cap so one press always makes
 *   progress — the stuck line this once produced is the audit's H1.
 * - The input holds a *draft string*: the box can be cleared and typed
 *   into freely; the value applies on blur, Enter, or the settle timer.
 * - `aria-disabled` instead of `disabled` keeps keyboard focus at the
 *   cap — a disabled control would drop focus to the page body.
 * - One `apply` path cancels any pending debounce timer first, so a
 *   typed edit can never submit twice (blur + timer).
 * - Rejections revert the box to the server's truth and show beside this
 *   line only; other lines are never marked invalid.
 */
export default function LineStepper({ item, onRemove }: LineStepperProps) {
    const [draft, setDraft] = useState(String(item.quantity));
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const timer = useRef<number | null>(null);
    const cap = Math.min(item.stock, 99);

    useEffect(() => setDraft(String(item.quantity)), [item.quantity]);

    useEffect(
        () => () => {
            if (timer.current !== null) window.clearTimeout(timer.current);
        },
        [],
    );

    const apply = (raw: string) => {
        if (timer.current !== null) {
            window.clearTimeout(timer.current);
            timer.current = null;
        }

        const typed = Number.parseInt(raw.replace(/\D/g, ''), 10);

        // An empty or cleared box reverts to the server's truth; it must
        // never re-submit the old value as if the customer chose it again.
        if (raw.trim() === '') {
            setDraft(String(item.quantity));
            return;
        }

        if (pending || Number.isNaN(typed)) return;

        const current = item.quantity;

        if (typed < 1) {
            onRemove();
            return;
        }

        // Decreases clamp toward the cap; increases past it are refused
        // with the honest number — the server enforces the same rule.
        const target = typed < current ? Math.min(typed, cap) : typed;

        if (target > cap) {
            setError(`You can pack up to ${cap} of this.`);
            setDraft(String(item.quantity));
            return;
        }

        setPending(true);
        setError(null);
        setDraft(String(target));
        router.post(
            `/cart/items/${item.slug}/update`,
            { quantity: target },
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => setPending(false),
                onFinish: () => setPending(false),
                onError: (errors) => {
                    setPending(false);
                    setDraft(String(item.quantity));
                    setError(typeof errors.quantity === 'string' ? errors.quantity : 'That quantity is not available.');
                },
            },
        );
    };

    const onChange = (value: string) => {
        setDraft(value);

        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => apply(value), 500);
    };

    const step = (delta: number) => {
        // Stepping always computes from the server's truth, so a stale
        // draft can never seed a wrong target.
        const typed = item.quantity + delta;
        apply(String(typed));
    };

    // At the floor the minus is disabled and the explicit Remove button owns
    // the removal semantics — its accessible name carries the product, so
    // keyboard users always know exactly what they are removing.
    const minusLabel = `Decrease ${item.name}`;

    return (
        <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center border-2 border-navy">
                <button
                    type="button"
                    aria-label={minusLabel}
                    aria-disabled={pending || item.quantity <= 1}
                    onClick={() => step(-1)}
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
                    value={draft}
                    aria-label={`Quantity of ${item.name}`}
                    aria-invalid={error !== null}
                    aria-describedby={error === null ? undefined : `qty-${item.product_id}-error`}
                    onChange={(event) => onChange(event.target.value)}
                    onBlur={() => apply(draft)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            apply(draft);
                        }
                    }}
                    className="w-10 border-x-2 border-navy bg-transparent py-1 text-center tabular-nums"
                />
                <button
                    type="button"
                    aria-label={`Increase ${item.name}`}
                    aria-disabled={pending || item.quantity >= cap}
                    onClick={() => step(1)}
                    className="size-11 text-xl transition-colors hovers:bg-navy/10 aria-disabled:cursor-not-allowed aria-disabled:opacity-30"
                >
                    +
                </button>
            </div>
            <button
                type="button"
                onClick={onRemove}
                aria-label={`Remove ${item.name}`}
                aria-disabled={pending}
                className="min-h-11 border-2 border-navy/20 px-3 text-sm font-semibold text-navy-soft transition-colors hovers:border-navy hovers:text-navy aria-disabled:cursor-not-allowed aria-disabled:opacity-30"
            >
                Remove
            </button>
            <span className="text-sm text-navy-soft" role="status">
                {item.over_stock
                    ? `Only ${item.stock} can be packed now`
                    : item.stock === 0
                      ? 'Sold out'
                      : item.stock <= 5
                        ? `Only ${item.stock} left`
                        : ''}
            </span>
            {error && (
                <p id={`qty-${item.product_id}-error`} role="alert" className="w-full text-sm font-semibold">
                    {error}
                </p>
            )}
        </div>
    );
}
