import { useState } from 'react';

import type { Product } from '../../../types/store';
import { useMounted, useReducedMotion, useScrollProgress } from '../../../hooks/motion';
import { craftFor } from '../../../lib/catalog-craft';
import { money } from '../../../lib/money';
import AddToCartForm from '../../../components/AddToCartForm';
import ProductImage from '../../../components/ProductImage';

interface UnpackingProps {
    products: Product[];
}

/**
 * The pinned story: each scroll step lifts one good out on its own colour
 * field, with its facts beside it. Without JavaScript, before hydration, or
 * under reduced motion, every good renders as its own stacked section — the
 * same content, announced and crawlable, with no scroll jail.
 */
export default function Unpacking({ products }: UnpackingProps) {
    const reduced = useReducedMotion();
    const mounted = useMounted();
    const animated = mounted && !reduced;
    const [active, setActive] = useState(0);

    const ref = useScrollProgress<HTMLElement>(animated, (progress) => {
        setActive(Math.min(products.length - 1, Math.floor(progress * products.length)));
    });

    if (!animated) {
        return (
            <section aria-label="The unpacking" className="bg-navy text-bone">
                {products.map((product, index) => (
                    <StackedGood key={product.id} product={product} index={index} />
                ))}
            </section>
        );
    }

    const current = products[active] ?? products[0];
    const craft = craftFor(current.slug);

    return (
        <section
            ref={ref}
            aria-label="The unpacking"
            className="relative"
            style={{ height: `${products.length * 80 + 100}svh` }}
        >
            <div
                className="sticky top-0 flex h-svh items-center overflow-hidden transition-colors duration-700"
                style={{ backgroundColor: craft.color, color: craft.ink }}
            >
                {products.map((product, index) => (
                    <PinnedGood key={product.id} product={product} active={index === active} />
                ))}
                <SceneRail products={products} active={active} />
            </div>
        </section>
    );
}

/** One good's layer in the pinned scene — inert unless it is the active step. */
function PinnedGood({ product, active }: { product: Product; active: boolean }) {
    const craft = craftFor(product.slug);

    return (
        <div
            inert={!active}
            className={`absolute inset-0 flex items-center transition-[opacity,translate] duration-700 ease-glide ${
                active ? 'opacity-100' : 'pointer-events-none translate-y-16 opacity-0'
            }`}
            style={{ backgroundColor: craft.color, color: craft.ink }}
        >
            <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-8 sm:px-14 lg:grid-cols-2">
                <ProductImage src={product.image_url} alt={product.name} ratio="aspect-square" />
                <SceneCopy product={product} />
            </div>
        </div>
    );
}

/** The still layout — one full-bleed section per good, content first. */
function StackedGood({ product, index }: { product: Product; index: number }) {
    const craft = craftFor(product.slug);

    return (
        <div className="flex items-center py-16" style={{ backgroundColor: craft.color, color: craft.ink }}>
            <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-5 sm:px-8 lg:grid-cols-2">
                <ProductImage src={product.image_url} alt={product.name} ratio="aspect-square" />
                <SceneCopy product={product} headingPrefix={`No. ${index + 1}`} />
            </div>
        </div>
    );
}

/** Name, blurb, facts, price and the add action — shared by both layouts. */
function SceneCopy({ product, headingPrefix }: { product: Product; headingPrefix?: string }) {
    const craft = craftFor(product.slug);

    return (
        <div className="text-center lg:text-left">
            {headingPrefix !== undefined && (
                <p className="text-sm font-semibold uppercase tracking-widest">{headingPrefix}</p>
            )}
            <h2 className="font-display text-5xl leading-[0.88] font-black uppercase sm:text-7xl">{product.name}</h2>
            <p className="mt-3 text-lg">{craft.blurb}</p>
            <ul className="mt-4 flex flex-wrap justify-center gap-2 lg:justify-start">
                {craft.facts.map(([label, value]) => (
                    <li key={label} className="border border-current/40 px-3 py-1 text-sm">
                        <span className="font-semibold">{label}:</span> {value}
                    </li>
                ))}
            </ul>
            <div className="mt-6 flex items-center justify-center gap-5 lg:justify-start">
                <span className="font-display text-4xl font-bold tabular-nums">{money(product.price_cents)}</span>
                <StockOrAdd product={product} />
            </div>
        </div>
    );
}

function StockOrAdd({ product }: { product: Product }) {
    if (product.stock === 0) {
        return <span className="font-semibold uppercase">Sold out</span>;
    }

    return <AddToCartForm slug={product.slug} label={`Add ${product.name} to crate`} />;
}

/** Decorative step markers — squared, high-contrast, hidden from the a11y tree. */
function SceneRail({ products, active }: { products: Product[]; active: number }) {
    return (
        <div aria-hidden="true" className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col">
            {products.map((product, index) => (
                <span
                    key={product.id}
                    className={index === active ? 'h-6 w-1.5 bg-current' : 'h-1.5 w-1.5 bg-current opacity-40'}
                />
            ))}
        </div>
    );
}
