import { Link } from '@inertiajs/react';

import AddToCartForm from './AddToCartForm';
import ProductImage from './ProductImage';
import { formatMoney } from '../lib/money';
import type { Product } from '../types/store';

interface ProductCardProps {
    product: Product;
    /** 1-based position in the manifest, rendered as a padded waybill number. */
    entryNumber: number;
}

/** Low-stock threshold: at or below this, the stock badge turns to oxide. */
const LOW_STOCK_THRESHOLD = 5;

function StockBadge({ stock }: { stock: number }) {
    if (stock === 0) {
        return (
            <span className="absolute right-3 top-3 border border-oxide bg-oxide px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-paper">
                Sold out
            </span>
        );
    }

    const low = stock <= LOW_STOCK_THRESHOLD;

    return (
        <span
            className={
                'absolute right-3 top-3 border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ' +
                (low ? 'border-oxide bg-paper text-oxide' : 'border-forest bg-paper text-forest')
            }
        >
            {low ? `Only ${stock} left` : `In stock · ${stock}`}
        </span>
    );
}

export default function ProductCard({ product, entryNumber }: ProductCardProps) {
    const soldOut = product.stock === 0;

    return (
        <article className="group flex h-full flex-col border-2 border-ink bg-paper shadow-hard transition-[translate,box-shadow] duration-150 motion-safe:hovers:-translate-x-0.5 motion-safe:hovers:-translate-y-0.5 hovers:shadow-hard-lg">
            <Link
                href={`/products/${product.id}`}
                className="relative block aspect-[4/3] overflow-hidden border-b-2 border-ink bg-kraft focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-oxide"
            >
                <ProductImage product={product} />
                <span className="absolute left-3 top-3 border border-ink bg-paper px-1.5 py-0.5 font-mono text-[10px] tracking-[0.16em]">
                    {String(entryNumber).padStart(2, '0')}
                </span>
                <StockBadge stock={product.stock} />
            </Link>

            <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-serif text-2xl leading-tight">
                        <Link
                            href={`/products/${product.id}`}
                            className="hovers:text-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                        >
                            {product.name}
                        </Link>
                    </h3>
                    <p className="shrink-0 font-mono text-sm">{formatMoney(product.price_cents)}</p>
                </div>

                <p className="line-clamp-2 text-sm leading-relaxed text-ink-soft">{product.description}</p>

                <div className="mt-auto flex items-center gap-3 pt-2">
                    <AddToCartForm product={product} />
                    <Link
                        href={`/products/${product.id}`}
                        className="font-mono text-[11px] uppercase tracking-[0.14em] underline decoration-ink/40 underline-offset-4 hovers:text-oxide hovers:decoration-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                    >
                        Details
                    </Link>
                </div>
                {soldOut && (
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
                        Back soon — the next run is in the works.
                    </p>
                )}
            </div>
        </article>
    );
}
