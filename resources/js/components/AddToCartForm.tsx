import { Form } from '@inertiajs/react';

import type { Product } from '../types/store';

interface AddToCartFormProps {
    product: Product;
}

export default function AddToCartForm({ product }: AddToCartFormProps) {
    const soldOut = product.stock === 0;

    return (
        <Form action={`/cart/items/${product.id}`} method="post" disableWhileProcessing className="flex-1">
            {({ processing }) => (
                <button
                    type="submit"
                    disabled={soldOut || processing}
                    className="w-full cursor-pointer border-2 border-ink bg-ink px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-paper shadow-hard-sm transition-[translate,box-shadow,border-color,background-color] hovers:border-oxide hovers:bg-oxide active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:border-ink/30 disabled:bg-transparent disabled:text-ink-soft disabled:shadow-none"
                >
                    {soldOut ? 'Sold out' : processing ? 'Adding…' : 'Add to cart'}
                </button>
            )}
        </Form>
    );
}
