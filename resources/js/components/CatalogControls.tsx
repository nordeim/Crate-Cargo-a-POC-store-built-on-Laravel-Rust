import type { Dispatch, SetStateAction } from 'react';

export type SortKey = 'manifest' | 'price-asc' | 'price-desc' | 'name-asc' | 'name-desc';

interface CatalogControlsProps {
    query: string;
    onQueryChange: Dispatch<SetStateAction<string>>;
    sort: SortKey;
    onSortChange: Dispatch<SetStateAction<SortKey>>;
    inStockOnly: boolean;
    onInStockOnlyChange: Dispatch<SetStateAction<boolean>>;
    resultCount: number;
}

/** Field label that overlaps the input border — a ledger form tag. */
function FieldTag({ htmlFor, children }: { htmlFor: string; children: string }) {
    return (
        <label
            htmlFor={htmlFor}
            className="absolute -top-2 left-3 bg-paper px-1 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft"
        >
            {children}
        </label>
    );
}

export default function CatalogControls({
    query,
    onQueryChange,
    sort,
    onSortChange,
    inStockOnly,
    onInStockOnlyChange,
    resultCount,
}: CatalogControlsProps) {
    return (
        <section aria-label="Catalog controls" className="border-2 border-ink bg-paper-deep/50 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="relative flex-1">
                    <FieldTag htmlFor="catalog-search">Search</FieldTag>
                    <input
                        id="catalog-search"
                        type="search"
                        value={query}
                        onChange={(event) => onQueryChange(event.target.value)}
                        placeholder="Search the manifest…"
                        className="w-full border-2 border-ink bg-paper px-3 py-2.5 text-sm placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                    />
                </div>

                <div className="relative sm:w-56">
                    <FieldTag htmlFor="catalog-sort">Sort</FieldTag>
                    <select
                        id="catalog-sort"
                        value={sort}
                        onChange={(event) => onSortChange(event.target.value as SortKey)}
                        className="w-full cursor-pointer appearance-none border-2 border-ink bg-paper px-3 py-2.5 font-mono text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                    >
                        <option value="manifest">Manifest order</option>
                        <option value="price-asc">Price · low to high</option>
                        <option value="price-desc">Price · high to low</option>
                        <option value="name-asc">Name · A to Z</option>
                        <option value="name-desc">Name · Z to A</option>
                    </select>
                </div>

                <button
                    type="button"
                    aria-pressed={inStockOnly}
                    onClick={() => onInStockOnlyChange(!inStockOnly)}
                    className={
                        'flex cursor-pointer items-center gap-2.5 border-2 border-ink px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.16em] shadow-hard-sm transition-[translate,box-shadow,background-color,color] hovers:border-oxide hovers:text-oxide active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide ' +
                        (inStockOnly ? 'bg-ink text-paper' : 'bg-paper text-ink')
                    }
                >
                    <span
                        aria-hidden="true"
                        className={'h-3 w-3 border border-current ' + (inStockOnly ? 'bg-current' : '')}
                    />
                    In stock only
                </button>
            </div>

            <p aria-live="polite" className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                {resultCount} {resultCount === 1 ? 'match' : 'matches'} in the manifest
            </p>
        </section>
    );
}
