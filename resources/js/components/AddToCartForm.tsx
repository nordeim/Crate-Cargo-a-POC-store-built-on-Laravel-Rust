import { router } from '@inertiajs/react';
import { useState } from 'react';

import { money } from '../lib/money';

interface AddToCartFormProps {
    /** Product route key (slug) for the add endpoint. */
    slug: string;
    /** Compact renders the tile's short outline action. */
    compact?: boolean;
    label?: string;
    /** Price shown on the product page's primary action. */
    priceCents?: number;
    disabled?: boolean;
}

/**
 * The add action. Scroll and focus never move (preserveScroll + a button
 * that is aria-disabled, not disabled, while pending) so the page stays put
 * and keyboard focus is never dropped to the body.
 */
export default function AddToCartForm({
    slug,
    compact = false,
    label,
    priceCents,
    disabled = false,
}: AddToCartFormProps) {
    const [pending, setPending] = useState(false);

    const add = () => {
        if (pending || disabled) return;
        setPending(true);

        router.post(
            `/cart/items/${slug}`,
            {},
            {
                preserveScroll: true,
                preserveState: true,
                onFinish: () => setPending(false),
            },
        );
    };

    const text = label ?? 'Add to crate';

    if (compact) {
        return (
            <button
                type="button"
                onClick={add}
                aria-label={text}
                aria-disabled={pending}
                className="min-h-11 border-2 border-current px-5 font-semibold transition-colors hovers:bg-bone hovers:text-navy aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
            >
                Add
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={add}
            disabled={disabled}
            aria-disabled={pending}
            className="min-h-12 w-full max-w-sm bg-navy px-7 text-lg font-semibold text-bone transition-colors hovers:bg-navy-deep aria-disabled:cursor-not-allowed aria-disabled:opacity-40 disabled:cursor-not-allowed disabled:opacity-40"
        >
            {disabled ? 'Sold out' : `${text}${priceCents === undefined ? '' : ` · ${money(priceCents)}`}`}
        </button>
    );
}
