import { Head } from '@inertiajs/react';
import { useMemo, useState, type CSSProperties } from 'react';

import CatalogControls, { type SortKey } from '../../components/CatalogControls';
import ProductCard from '../../components/ProductCard';
import StoreLayout from '../../components/StoreLayout';
import type { Product } from '../../types/store';

interface Props {
    products: Product[];
}

export default function Index({ products }: Props) {
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<SortKey>('manifest');
    const [inStockOnly, setInStockOnly] = useState(false);

    const visible = useMemo(() => {
        const needle = query.trim().toLowerCase();
        const filtered = products.filter((product) => {
            if (inStockOnly && product.stock === 0) {
                return false;
            }

            if (needle === '') {
                return true;
            }

            return product.name.toLowerCase().includes(needle) || product.description.toLowerCase().includes(needle);
        });

        const sorted = [...filtered];

        switch (sort) {
            case 'price-asc':
                sorted.sort((a, b) => a.price_cents - b.price_cents);
                break;
            case 'price-desc':
                sorted.sort((a, b) => b.price_cents - a.price_cents);
                break;
            case 'name-asc':
                sorted.sort((a, b) => a.name.localeCompare(b.name));
                break;
            case 'name-desc':
                sorted.sort((a, b) => b.name.localeCompare(a.name));
                break;
            default:
                sorted.sort((a, b) => a.id - b.id);
        }

        return sorted;
    }, [products, query, sort, inStockOnly]);

    const hasFilters = query !== '' || sort !== 'manifest' || inStockOnly;

    return (
        <StoreLayout>
            <Head title="Catalog — Crate & Cargo" />

            <section className="border-b-2 border-ink pb-8 sm:pb-10">
                <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">Field goods · Catalog</p>
                <h1 className="mt-3 max-w-2xl font-serif text-4xl leading-[1.05] sm:text-5xl lg:text-6xl">
                    Goods that earn their <em className="italic">keep.</em>
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-soft">
                    A small, considered crate of everyday tools and staples. Packed in small runs, priced plainly, and
                    built to be used.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                    <span className="border border-ink/40 bg-paper px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                        Manifest No. {String(products.length).padStart(2, '0')}
                    </span>
                    <span className="border border-ink/40 bg-paper px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                        Small runs
                    </span>
                    <span className="border border-ink/40 bg-paper px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                        Packed with care
                    </span>
                </div>
            </section>

            {products.length > 0 && (
                <section aria-label="Catalog tools" className="mt-8 sm:mt-10">
                    <CatalogControls
                        query={query}
                        onQueryChange={setQuery}
                        sort={sort}
                        onSortChange={setSort}
                        inStockOnly={inStockOnly}
                        onInStockOnlyChange={setInStockOnly}
                        resultCount={visible.length}
                    />
                </section>
            )}

            {products.length === 0 ? (
                <section className="mt-8 border-2 border-dashed border-ink/40 bg-paper-deep/60 px-6 py-16 text-center sm:mt-10">
                    <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-oxide">Manifest empty</p>
                    <p className="mt-3 font-serif text-3xl sm:text-4xl">The shelves are bare.</p>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
                        The next crate is on its way. Check back soon for the first delivery of field goods.
                    </p>
                </section>
            ) : visible.length === 0 ? (
                <section className="mt-8 border-2 border-dashed border-ink/40 bg-paper-deep/60 px-6 py-16 text-center sm:mt-10">
                    <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-oxide">No matches</p>
                    <p className="mt-3 font-serif text-3xl sm:text-4xl">Nothing in the crate by that name.</p>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
                        Nothing on the manifest fits the current search and filters.
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            setQuery('');
                            setSort('manifest');
                            setInStockOnly(false);
                        }}
                        className="mt-6 cursor-pointer border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-paper shadow-hard-sm transition-[translate,box-shadow] hovers:border-oxide hovers:bg-oxide active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                    >
                        Clear search & filters
                    </button>
                </section>
            ) : (
                <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
                    {visible.map((product, index) => (
                        <li
                            key={product.id}
                            className="motion-safe:animate-fade-rise"
                            style={{ animationDelay: `${Math.min(index, 10) * 45}ms` } satisfies CSSProperties}
                        >
                            <ProductCard product={product} entryNumber={products.indexOf(product) + 1} />
                        </li>
                    ))}
                </ul>
            )}

            {products.length > 0 && hasFilters && visible.length > 0 && (
                <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                    Showing {visible.length} of {products.length} — filtered view of the manifest.
                </p>
            )}
        </StoreLayout>
    );
}
