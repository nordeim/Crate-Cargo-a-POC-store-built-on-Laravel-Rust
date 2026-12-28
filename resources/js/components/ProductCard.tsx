import { Link } from '@inertiajs/react';

import { craftFor } from '../lib/catalog-craft';
import { money } from '../lib/money';
import type { Product } from '../types/store';
import AddToCartForm from './AddToCartForm';
import ProductImage from './ProductImage';

interface ProductCardProps {
    product: Product;
    /** 0-based position in the visible list; drives the entry stagger. */
    index: number;
    /** Lead tiles render larger with a wider crop. */
    lead?: boolean;
}

/**
 * A colour-field tile: the product's own saturated backdrop, one clear
 * image link, honest availability and a single add action. Titles are h2 so
 * the catalog keeps a level heading order.
 */
export default function ProductCard({ product, index, lead = false }: ProductCardProps) {
    const craft = craftFor(product.slug);
    const soldOut = product.stock === 0;
    const detail = `/products/${product.slug}`;

    return (
        <li
            className={`group flex flex-col overflow-hidden motion-safe:animate-fade-rise ${lead ? 'lg:col-span-6' : 'lg:col-span-3'}`}
            style={{ backgroundColor: craft.color, color: craft.ink, animationDelay: `${Math.min(index, 6) * 70}ms` }}
        >
            <Link href={detail} className="relative block">
                <ProductImage
                    src={product.image_url}
                    alt={product.name}
                    ratio={lead ? 'aspect-[6/5]' : 'aspect-square'}
                />
            </Link>
            <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                <div>
                    <h2
                        className={`font-display leading-none font-extrabold uppercase ${lead ? 'text-4xl' : 'text-3xl'}`}
                    >
                        <Link href={detail}>{product.name}</Link>
                    </h2>
                    <p className="mt-2 text-sm">{craft.blurb}</p>
                </div>
                {soldOut ? (
                    // One label, in flow (the old absolute badge escaped its
                    // box under reduced motion and read twice to screen
                    // readers — audit L1).
                    <p className="font-semibold uppercase">Sold out</p>
                ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="font-display text-3xl font-bold tabular-nums">
                            {money(product.price_cents)}
                        </span>
                        <AddToCartForm slug={product.slug} compact label={`Add ${product.name} to crate`} />
                    </div>
                )}
            </div>
        </li>
    );
}
