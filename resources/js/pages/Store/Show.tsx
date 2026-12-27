import { Head, Link, usePage } from '@inertiajs/react';
import { type ReactNode } from 'react';

import AddToCartForm from '../../components/AddToCartForm';
import ProductImage from '../../components/ProductImage';
import StoreLayout from '../../components/StoreLayout';
import { stockLine } from '../../components/StockBadge';
import { craftFor } from '../../lib/catalog-craft';
import { money } from '../../lib/money';
import type { Product, SharedCart, SharedProps } from '../../types/store';

interface Props {
    product: Product;
}

export default function Show({ product }: Props) {
    const { props } = usePage<SharedProps>();
    const cart = (props.cart ?? { count: 0, subtotal: 0, items: [] }) as SharedCart;
    const craft = craftFor(product.slug);
    const soldOut = product.stock === 0;
    const inCrate = cart.items.find((item) => item.product_id === product.id)?.quantity ?? 0;

    return (
        <>
            <Head title={`${product.name} · Crate & Cargo`} />
            <article className="grid lg:min-h-[calc(100dvh-20rem)] lg:grid-cols-2">
                <div className="flex items-center justify-center p-0" style={{ backgroundColor: craft.color }}>
                    <div className="w-full max-w-2xl">
                        <ProductImage src={product.image_url} alt={product.name} ratio="aspect-square" />
                    </div>
                </div>
                <div className="flex flex-col justify-center px-5 py-10 sm:px-12">
                    <Link href="/" className="mb-6 self-start underline underline-offset-4">
                        ← All goods
                    </Link>
                    <h1 className="font-display text-6xl leading-[0.9] font-black uppercase sm:text-7xl">
                        {product.name}
                    </h1>
                    <p className="mt-4 font-display text-4xl font-bold tabular-nums">{money(product.price_cents)}</p>
                    <p className="mt-5 max-w-lg text-lg leading-relaxed text-navy/80">{product.description}</p>
                    <div className="mt-8">
                        <AddToCartForm productId={product.id} priceCents={product.price_cents} disabled={soldOut} />
                    </div>
                    <p className="mt-3 text-sm text-navy-soft">
                        {stockLine(product.stock)}
                        {inCrate > 0 && ` ${inCrate} in your crate.`}
                    </p>
                    {craft.facts.length > 0 && (
                        <dl className="mt-8 max-w-lg divide-y divide-navy/15 border-y border-navy/15">
                            {craft.facts.map(([label, value]) => (
                                <div key={label} className="flex justify-between gap-4 py-3">
                                    <dt className="text-navy-soft">{label}</dt>
                                    <dd className="font-semibold">{value}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </div>
            </article>
        </>
    );
}

Show.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;
