import { Head, Link } from '@inertiajs/react';

import AddToCartForm from '../../components/AddToCartForm';
import StoreLayout from '../../components/StoreLayout';
import { formatMoney } from '../../lib/money';
import type { Product } from '../../types/store';

interface Props {
    product: Product;
}

export default function Show({ product }: Props) {
    const soldOut = product.stock === 0;

    return (
        <StoreLayout>
            <Head title={`${product.name} — Crate & Cargo`} />

            <Link
                href="/"
                className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft hover:text-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
            >
                <span aria-hidden="true">←</span> Back to catalog
            </Link>

            <article className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-12">
                <div className="border-2 border-ink bg-kraft shadow-[6px_6px_0_var(--color-ink)]">
                    <div className="aspect-[4/3] overflow-hidden">
                        {product.image_url ? (
                            <img src={product.image_url} alt={product.name} className="h-full w-full object-cover" />
                        ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[repeating-linear-gradient(135deg,var(--color-kraft)_0,var(--color-kraft)_14px,var(--color-paper-deep)_14px,var(--color-paper-deep)_28px)] text-ink-soft">
                                <span aria-hidden="true" className="font-serif text-7xl leading-none">
                                    {product.name.charAt(0)}
                                </span>
                                <span className="border border-ink/50 bg-paper px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.2em]">
                                    No image
                                </span>
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex flex-col gap-5">
                    <div>
                        <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">Catalog · Item</p>
                        <h1 className="mt-2 font-serif text-4xl leading-[1.05] sm:text-5xl">{product.name}</h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-mono text-2xl">{formatMoney(product.price_cents)}</p>
                        <span
                            className={
                                soldOut
                                    ? 'border border-oxide bg-oxide px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-paper'
                                    : 'border border-forest bg-paper px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-forest'
                            }
                        >
                            {soldOut ? 'Sold out' : `In stock · ${product.stock}`}
                        </span>
                    </div>

                    <p className="text-base leading-relaxed text-ink-soft">{product.description}</p>

                    <dl className="grid grid-cols-2 border-y border-ink/20 font-mono text-[10px] uppercase tracking-[0.16em]">
                        <div className="border-r border-ink/20 py-3 pr-3">
                            <dt className="text-ink-soft">Catalog ref.</dt>
                            <dd className="mt-1.5 break-all text-[11px] normal-case tracking-normal">{product.slug}</dd>
                        </div>
                        <div className="py-3 pl-3">
                            <dt className="text-ink-soft">Availability</dt>
                            <dd className="mt-1.5 text-[11px]">{soldOut ? 'Sold out' : `${product.stock} in stock`}</dd>
                        </div>
                    </dl>

                    <div className="flex flex-col gap-2">
                        <div className="flex">
                            <AddToCartForm product={product} />
                        </div>
                        {soldOut && (
                            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">
                                Sold out — this item is on its way back.
                            </p>
                        )}
                    </div>
                </div>
            </article>
        </StoreLayout>
    );
}
