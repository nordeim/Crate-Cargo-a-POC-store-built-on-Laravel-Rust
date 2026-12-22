import { Head, Link } from '@inertiajs/react';

import AddToCartForm from '../../components/AddToCartForm';
import StoreLayout from '../../components/StoreLayout';
import { formatMoney } from '../../lib/money';
import type { Product } from '../../types/store';

interface Props {
    products: Product[];
}

function ProductImage({ product }: { product: Product }) {
    if (product.image_url) {
        return (
            <img
                src={product.image_url}
                alt={product.name}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
            />
        );
    }

    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[repeating-linear-gradient(135deg,var(--color-kraft)_0,var(--color-kraft)_14px,var(--color-paper-deep)_14px,var(--color-paper-deep)_28px)] text-ink-soft">
            <span aria-hidden="true" className="font-serif text-5xl leading-none">
                {product.name.charAt(0)}
            </span>
            <span className="border border-ink/50 bg-paper px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.2em]">
                No image
            </span>
        </div>
    );
}

export default function Index({ products }: Props) {
    return (
        <StoreLayout>
            <Head title="Catalog — Crate & Cargo" />

            <section className="border-b-2 border-ink pb-8 sm:pb-10">
                <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">Field goods · Catalog</p>
                <h1 className="mt-3 max-w-2xl font-serif text-4xl leading-[1.05] sm:text-5xl lg:text-6xl">
                    Goods that earn their keep.
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-soft">
                    A small, considered crate of everyday tools and staples. Packed in small runs, priced plainly, and
                    built to be used.
                </p>
            </section>

            <section aria-labelledby="catalog-heading" className="mt-8 sm:mt-10">
                <div className="mb-5 flex items-baseline justify-between gap-4">
                    <h2 id="catalog-heading" className="font-mono text-[11px] uppercase tracking-[0.22em]">
                        Manifest
                    </h2>
                    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                        {products.length} {products.length === 1 ? 'item' : 'items'}
                    </p>
                </div>

                {products.length === 0 ? (
                    <div className="border-2 border-dashed border-ink/40 bg-paper-deep/60 px-6 py-16 text-center">
                        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-oxide">Manifest empty</p>
                        <p className="mt-3 font-serif text-3xl sm:text-4xl">The shelves are bare.</p>
                        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
                            The next crate is on its way. Check back soon for the first delivery of field goods.
                        </p>
                    </div>
                ) : (
                    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
                        {products.map((product, index) => {
                            const soldOut = product.stock === 0;
                            const entryNumber = String(index + 1).padStart(2, '0');

                            return (
                                <li key={product.id}>
                                    <article className="group flex h-full flex-col border-2 border-ink bg-paper shadow-[4px_4px_0_var(--color-ink)] transition-transform duration-150 motion-safe:hover:-translate-x-0.5 motion-safe:hover:-translate-y-0.5">
                                        <Link
                                            href={`/products/${product.id}`}
                                            className="relative block aspect-[4/3] overflow-hidden border-b-2 border-ink bg-kraft focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-oxide"
                                        >
                                            <ProductImage product={product} />
                                            <span className="absolute left-3 top-3 border border-ink bg-paper px-1.5 py-0.5 font-mono text-[10px] tracking-[0.16em]">
                                                {entryNumber}
                                            </span>
                                            <span
                                                className={
                                                    soldOut
                                                        ? 'absolute right-3 top-3 border border-oxide bg-oxide px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-paper'
                                                        : 'absolute right-3 top-3 border border-forest bg-paper px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-forest'
                                                }
                                            >
                                                {soldOut ? 'Sold out' : `In stock · ${product.stock}`}
                                            </span>
                                        </Link>

                                        <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                                            <div className="flex items-baseline justify-between gap-3">
                                                <h3 className="font-serif text-2xl leading-tight">
                                                    <Link
                                                        href={`/products/${product.id}`}
                                                        className="hover:text-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                                                    >
                                                        {product.name}
                                                    </Link>
                                                </h3>
                                                <p className="shrink-0 font-mono text-sm">
                                                    {formatMoney(product.price_cents)}
                                                </p>
                                            </div>

                                            <p className="line-clamp-2 text-sm leading-relaxed text-ink-soft">
                                                {product.description}
                                            </p>

                                            <div className="mt-auto flex items-center gap-3 pt-2">
                                                <AddToCartForm product={product} />
                                                <Link
                                                    href={`/products/${product.id}`}
                                                    className="font-mono text-[11px] uppercase tracking-[0.14em] underline decoration-ink/40 underline-offset-4 hover:text-oxide hover:decoration-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                                                >
                                                    Details
                                                </Link>
                                            </div>
                                        </div>
                                    </article>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </StoreLayout>
    );
}
