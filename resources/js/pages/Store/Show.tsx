import { Head, Link } from '@inertiajs/react';

import AddToCartForm from '../../components/AddToCartForm';
import ProductImage from '../../components/ProductImage';
import StockBadge from '../../components/StockBadge';
import StoreLayout from '../../components/StoreLayout';
import { formatMoney } from '../../lib/money';
import type { Product } from '../../types/store';

interface Props {
    product: Product;
}

const updatedFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

export default function Show({ product }: Props) {
    const soldOut = product.stock === 0;
    const figureNumber = String(product.id).padStart(2, '0');

    return (
        <StoreLayout>
            <Head title={`${product.name} — Crate & Cargo`} />

            <nav aria-label="Breadcrumb">
                <ol className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em]">
                    <li>
                        <Link
                            href="/"
                            className="text-ink-soft hovers:text-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                        >
                            Catalog
                        </Link>
                    </li>
                    <li aria-hidden="true" className="text-ink-soft">
                        /
                    </li>
                    <li aria-current="page" className="max-w-[16rem] truncate text-ink-soft">
                        {product.name}
                    </li>
                </ol>
            </nav>

            <article className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-12">
                <figure className="border-2 border-ink bg-kraft shadow-hard-lg">
                    <div className="group aspect-[4/3] overflow-hidden">
                        <ProductImage product={product} label="No image" />
                    </div>
                    <figcaption className="flex items-baseline justify-between gap-3 border-t-2 border-ink bg-paper px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                        <span>Fig. {figureNumber}</span>
                        <span className="truncate">{product.name}</span>
                    </figcaption>
                </figure>

                <div className="flex flex-col gap-6">
                    <div>
                        <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">
                            Catalog · Item No. {figureNumber}
                        </p>
                        <h1 className="mt-2 font-serif text-4xl leading-[1.05] sm:text-5xl">{product.name}</h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-mono text-2xl">{formatMoney(product.price_cents)}</p>
                        <StockBadge stock={product.stock} />
                    </div>

                    <p className="text-base leading-relaxed text-ink-soft">{product.description}</p>

                    <dl className="grid grid-cols-2 border-y-2 border-ink/20 font-mono text-[10px] uppercase tracking-[0.16em]">
                        <div className="border-r border-ink/20 py-3 pr-3">
                            <dt className="text-ink-soft">Catalog ref.</dt>
                            <dd className="mt-1.5 break-all text-[11px] normal-case tracking-normal">{product.slug}</dd>
                        </div>
                        <div className="border-r border-ink/20 py-3 pl-3">
                            <dt className="text-ink-soft">Availability</dt>
                            <dd className="mt-1.5 text-[11px]">{soldOut ? 'Sold out' : `${product.stock} in stock`}</dd>
                        </div>
                        <div className="border-r border-t border-ink/20 py-3 pr-3">
                            <dt className="text-ink-soft">Unit price</dt>
                            <dd className="mt-1.5 text-[11px]">{formatMoney(product.price_cents)}</dd>
                        </div>
                        <div className="border-t border-ink/20 py-3 pl-3">
                            <dt className="text-ink-soft">Manifest updated</dt>
                            <dd className="mt-1.5 text-[11px]">
                                {updatedFormatter.format(new Date(product.updated_at))}
                            </dd>
                        </div>
                    </dl>

                    <div className="border-2 border-ink bg-paper p-5 shadow-hard-lg lg:sticky lg:top-24">
                        <div className="flex items-baseline justify-between gap-4">
                            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-soft">
                                Pack this item
                            </p>
                            <p className="font-mono text-xl">{formatMoney(product.price_cents)}</p>
                        </div>

                        <div className="mt-4 flex flex-col gap-2">
                            <AddToCartForm product={product} />
                            {soldOut ? (
                                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">
                                    Sold out — this item is on its way back.
                                </p>
                            ) : (
                                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
                                    Packed with care · Proof of concept — no payment is collected.
                                </p>
                            )}
                        </div>
                    </div>

                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 self-start font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft hovers:text-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                    >
                        <span aria-hidden="true">←</span> Back to the manifest
                    </Link>
                </div>
            </article>
        </StoreLayout>
    );
}
