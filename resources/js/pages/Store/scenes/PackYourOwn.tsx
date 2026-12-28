import { router, usePage } from '@inertiajs/react';

import type { CartItem, Product, SharedCart, SharedProps } from '../../../types/store';
import { MAX_PER_LINE } from '../../../types/store';
import { craftFor } from '../../../lib/catalog-craft';
import { money } from '../../../lib/money';
import { useMounted, useReducedMotion, useSeen } from '../../../hooks/motion';
import ProductImage from '../../../components/ProductImage';

interface PackYourOwnProps {
    products: Product[];
}

/** The packing interaction's view of the shared cart prop. */
function readCart(props: SharedProps): SharedCart {
    if (props.cart && typeof props.cart === 'object' && 'count' in props.cart) {
        return props.cart as SharedCart;
    }

    return { count: 0, subtotal: 0, items: [] };
}

/**
 * The brand idea as the interaction: tap goods into a six-slot crate and
 * watch the total keep up. Every tap is a REAL server mutation (`POST
 * /cart/items/{slug}`) clamped by live stock — the scene renders from the
 * shared cart prop, never from local arithmetic, so it can never disagree
 * with the crate badge, the drawer or the checkout.
 *
 * Without JavaScript this section is the same grid, slots and subtotal —
 * taps simply require the pages below.
 */
export default function PackYourOwn({ products }: PackYourOwnProps) {
    const { props } = usePage<SharedProps>();
    const cart = readCart(props);
    const reduced = useReducedMotion();
    const mounted = useMounted();
    const [ref, seen] = useSeen<HTMLDivElement>();
    const settled = !mounted || reduced || seen;

    const packed = cart.items;
    const quantityFor = (product: Product): number =>
        packed.find((item: CartItem) => item.product_id === product.id)?.quantity ?? 0;

    const add = (product: Product) => {
        router.post(`/cart/items/${product.slug}`, {}, { preserveScroll: true, preserveState: true });
    };

    return (
        <section id="pack" aria-labelledby="pack-title" className="bg-bone px-5 py-20 text-navy sm:py-28">
            <div
                ref={ref}
                className={`mx-auto max-w-7xl transition-[opacity,translate] duration-700 ease-glide ${
                    settled ? 'opacity-100' : 'translate-y-10 opacity-0'
                }`}
            >
                <h2 id="pack-title" className="font-display text-5xl leading-[0.85] font-black uppercase sm:text-8xl">
                    Pack your own
                </h2>
                <p className="mt-4 max-w-md text-lg text-navy-soft">
                    Tap a good to drop it in. The total keeps up — and the crate you build here is the same crate at
                    checkout.
                </p>

                <div className="mt-12 grid gap-8 lg:grid-cols-2">
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {products.map((product) => (
                            <PackTile key={product.id} product={product} quantity={quantityFor(product)} onAdd={add} />
                        ))}
                    </ul>

                    <CrateBoard items={packed} subtotal={cart.subtotal} count={cart.count} />
                </div>
            </div>
        </section>
    );
}

function PackTile({
    product,
    quantity,
    onAdd,
}: {
    product: Product;
    quantity: number;
    onAdd: (product: Product) => void;
}) {
    const craft = craftFor(product.slug);
    const soldOut = product.stock === 0;
    const full = quantity >= Math.min(product.stock, MAX_PER_LINE);

    return (
        <li>
            <button
                type="button"
                onClick={() => onAdd(product)}
                aria-disabled={soldOut || full}

                className="relative block h-full w-full overflow-hidden border-2 border-navy/15 text-left transition-[translate] duration-500 ease-glide hovers:-translate-y-1 hovers:border-navy/40 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                style={{ backgroundColor: craft.color, color: craft.ink }}
            >
                <ProductImage src={product.image_url} alt="" ratio="aspect-square" />
                <span className="block px-4 pb-4 pt-2">
                    <span className="block font-display text-2xl font-extrabold uppercase leading-none">
                        {product.name}
                    </span>
                    <span className="mt-1 block text-sm">
                        {soldOut
                            ? 'Sold out'
                            : full
                              ? `All ${quantity} packed`
                              : `${money(product.price_cents)} · add +`}
                    </span>
                </span>
                {quantity > 0 && (
                    <span
                        key={quantity}
                        className="absolute right-3 top-3 grid size-9 place-items-center bg-sun font-semibold text-navy motion-safe:animate-pop"
                    >
                        {quantity}
                    </span>
                )}
            </button>
        </li>
    );
}

/** The crate itself: six flat slots, the packed goods, the live total. */
function CrateBoard({ items, subtotal, count }: { items: CartItem[]; subtotal: number; count: number }) {
    return (
        <div className="self-start lg:sticky lg:top-24">
            <div className="border-2 border-navy bg-[#5d3f20] p-4 sm:p-6">
                <div className="grid grid-cols-3 gap-3">
                    {Array.from({ length: 6 }, (_, slot) => (
                        <CrateSlot item={items[slot]} />
                    ))}
                </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-t-0 border-navy bg-bone px-5 py-4">
                <p role="status">
                    <span className="block text-sm text-navy-soft">
                        {count === 0 ? 'Nothing packed yet' : 'Subtotal'}
                    </span>
                    <span className="font-display text-5xl font-black tabular-nums">{money(subtotal)}</span>
                </p>
                <a
                    href="/cart"
                    className="inline-flex min-h-12 items-center bg-navy px-7 font-semibold text-bone transition-colors hovers:bg-sun hovers:text-navy"
                >
                    Review crate
                </a>
            </div>
        </div>
    );
}

function CrateSlot({ item }: { item: CartItem | undefined }) {
    return (
        <div className="relative aspect-square border border-dashed border-bone/25">
            {item !== undefined &&
                (item.image_url !== null ? (
                    <img
                        key={item.product_id}
                        src={item.image_url}
                        alt={`${item.name}, ${item.quantity} packed`}
                        className="absolute inset-0 h-full w-full object-cover motion-safe:animate-drop"
                    />
                ) : (
                    <div key={item.product_id} className="texture-hatch absolute inset-0" />
                ))}
        </div>
    );
}
