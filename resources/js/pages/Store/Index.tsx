import { type ReactNode, useEffect, useMemo, useState } from 'react';

import ProductCard from '../../components/ProductCard';
import StoreLayout from '../../components/StoreLayout';
import type { Product } from '../../types/store';

interface Props {
    products: Product[];
}

type SortKey = 'featured' | 'low' | 'high';

interface Filters {
    query: string;
    sort: SortKey;
    inStock: boolean;
}

const DEFAULTS: Filters = { query: '', sort: 'featured', inStock: false };

/**
 * Filters live in the URL (?q= &sort= &stock=) so Back/Forward and shared
 * links restore the exact catalog view instead of resetting to defaults.
 * The initial state is SSR-safe: the server render (and hydration) starts
 * from the defaults, and the URL is parsed after mount — parsing during
 * the first render would both crash Node and mismatch the server HTML.
 */
function filtersFromUrl(): Filters {
    if (typeof window === 'undefined') return DEFAULTS;

    const params = new URLSearchParams(window.location.search);
    const sort = params.get('sort');

    return {
        query: params.get('q') ?? '',
        sort: sort === 'low' || sort === 'high' ? sort : 'featured',
        inStock: params.get('stock') === '1',
    };
}

function filtersToUrl(filters: Filters): string {
    const params = new URLSearchParams();

    if (filters.query !== '') params.set('q', filters.query);
    if (filters.sort !== 'featured') params.set('sort', filters.sort);
    if (filters.inStock) params.set('stock', '1');

    const query = params.toString();

    return query === '' ? window.location.pathname : `${window.location.pathname}?${query}`;
}

function applyFilters(filters: Filters) {
    window.history.replaceState(window.history.state, '', filtersToUrl(filters));
}

export default function Index({ products }: Props) {
    const [filters, setFilters] = useState<Filters>(DEFAULTS);

    // Re-read the URL after mount so deep-linked filter views restore.
    useEffect(() => {
        setFilters(filtersFromUrl());
    }, []);

    const visible = useMemo(() => {
        const needle = filters.query.trim().toLowerCase();
        const list = products.filter((product) => {
            if (filters.inStock && product.stock === 0) return false;
            if (needle === '') return true;

            return product.name.toLowerCase().includes(needle) || product.description.toLowerCase().includes(needle);
        });

        if (filters.sort === 'low') list.sort((a, b) => a.price_cents - b.price_cents);
        if (filters.sort === 'high') list.sort((a, b) => b.price_cents - a.price_cents);

        return list;
    }, [products, filters]);

    const unfiltered = filters.query === '' && filters.sort === 'featured' && !filters.inStock;

    const change = (next: Filters) => {
        setFilters(next);
        applyFilters(next);
    };

    const scrollToGoods = () => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        document.getElementById('goods')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    };

    return (
        <>
            <section aria-label="Storefront" className="relative isolate overflow-hidden bg-navy text-bone">
                <img
                    src="/images/hero.webp"
                    alt="A pine crate packed with a notebook, enamel mug, canvas tote, brass clip, socks and brush"
                    className="absolute inset-0 h-full w-full object-cover opacity-35 lg:left-auto lg:w-[62%] lg:opacity-100"
                />
                <div className="relative mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14 lg:flex lg:min-h-[34rem] lg:flex-col lg:justify-center">
                    <h1 className="font-display text-5xl leading-[0.86] font-black uppercase sm:text-8xl lg:text-9xl">
                        Packed
                        <br />
                        to last
                    </h1>
                    <p className="mt-5 hidden max-w-sm text-lg text-bone/80 sm:block">
                        Six everyday goods in small runs. Priced plainly, built to be used.
                    </p>
                    <button
                        type="button"
                        onClick={scrollToGoods}
                        className="mt-4 inline-flex min-h-12 items-center self-start bg-sun px-7 font-semibold text-navy transition-colors hovers:bg-bone sm:mt-7"
                    >
                        Shop the crate
                    </button>
                </div>
            </section>

            <section
                id="goods"
                aria-labelledby="goods-title"
                className="mx-auto w-full max-w-7xl scroll-mt-20 px-5 py-8 sm:px-8"
            >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <h2 id="goods-title" className="font-display text-5xl leading-none font-extrabold uppercase">
                        The goods
                    </h2>
                    <div className="flex flex-wrap items-center gap-3">
                        <label className="w-full sm:w-auto">
                            <span className="sr-only">Search goods</span>
                            <input
                                type="search"
                                value={filters.query}
                                placeholder="Search goods"
                                onChange={(event) => change({ ...filters, query: event.target.value })}
                                className="min-h-11 w-full border border-navy/45 bg-white px-4 sm:w-64"
                            />
                        </label>
                        <label>
                            <span className="sr-only">Sort by</span>
                            <select
                                value={filters.sort}
                                onChange={(event) => change({ ...filters, sort: event.target.value as SortKey })}
                                className="min-h-11 border border-navy/45 bg-white px-4"
                            >
                                <option value="featured">Featured</option>
                                <option value="low">Price: low to high</option>
                                <option value="high">Price: high to low</option>
                            </select>
                        </label>
                        <label className="flex min-h-11 cursor-pointer items-center gap-2">
                            <input
                                type="checkbox"
                                checked={filters.inStock}
                                onChange={(event) => change({ ...filters, inStock: event.target.checked })}
                                className="size-5 accent-[#0c1530]"
                            />
                            In stock only
                        </label>
                    </div>
                </div>

                <p role="status" className="mt-3 text-sm text-navy-soft">
                    {visible.length} of {products.length} shown
                </p>

                {visible.length === 0 ? (
                    <div className="py-20 text-center">
                        <p className="font-display text-3xl font-bold uppercase">No goods match</p>
                        <button
                            type="button"
                            onClick={() => change(DEFAULTS)}
                            className="mt-5 min-h-12 bg-navy px-7 font-semibold text-bone"
                        >
                            Clear filters
                        </button>
                    </div>
                ) : (
                    <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
                        {visible.map((product, index) => (
                            <ProductCard
                                key={product.id}
                                product={product}
                                index={index}
                                lead={unfiltered && index < 2}
                            />
                        ))}
                    </ul>
                )}
            </section>
        </>
    );
}

// Persistent layout: the shell (header, drawer, toasts) stays mounted across
// page visits, so cart feedback survives navigation.
Index.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;
