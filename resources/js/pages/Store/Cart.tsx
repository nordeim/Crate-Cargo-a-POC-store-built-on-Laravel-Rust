import { Head, Link, router, usePage } from '@inertiajs/react';
import { type ReactNode, useState } from 'react';

import LineStepper from '../../components/LineStepper';
import StoreLayout from '../../components/StoreLayout';
import { money } from '../../lib/money';
import type { CartItem, SharedCart, SharedProps } from '../../types/store';

interface Props {}

/** A removed line kept for one-click restore: which product, how many. */
interface Removed {
    product_id: number;
    name: string;
    quantity: number;
}

/**
 * The full crate: every line with its stepper, an inline undo banner for
 * removals, and a single onward step to the focused checkout. Quantity
 * updates keep scroll and focus in place.
 */
export default function Cart(_props: Props) {
    const { props } = usePage<SharedProps>();
    const cart = (props.cart ?? { count: 0, subtotal: 0, items: [] }) as SharedCart;
    const { items: cartItems, subtotal } = cart;
    const [removed, setRemoved] = useState<Removed | null>(null);

    const remove = (item: CartItem) => {
        setRemoved({ product_id: item.product_id, name: item.name, quantity: item.quantity });
        router.post(`/cart/items/${item.product_id}/remove`, {}, { preserveScroll: true, preserveState: true });
    };

    const restore = () => {
        if (removed) {
            router.post(
                `/cart/items/${removed.product_id}/restore`,
                { quantity: removed.quantity },
                { preserveScroll: true, preserveState: true },
            );
        }
        setRemoved(null);
    };

    return (
        <>
            <Head title="Your crate · Crate & Cargo" />
            <div className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
                <h1 className="font-display text-6xl leading-none font-black uppercase">Your crate</h1>

                {cartItems.length === 0 ? (
                    <div className="py-20 text-center">
                        <p className="font-display text-3xl font-bold uppercase">Nothing packed yet</p>
                        <Link
                            href="/"
                            className="mt-6 inline-flex min-h-12 items-center bg-navy px-7 font-semibold text-bone"
                        >
                            Browse the goods
                        </Link>
                    </div>
                ) : (
                    <>
                        <p role="status" className="sr-only">
                            {cartItems.length} {cartItems.length === 1 ? 'line' : 'lines'}, subtotal {money(subtotal)}
                        </p>

                        {removed && (
                            <div className="mt-6 flex items-center justify-between gap-3 bg-navy px-4 py-3 text-bone">
                                <span>{removed.name} removed.</span>
                                <button
                                    type="button"
                                    onClick={restore}
                                    className="min-h-10 bg-bone px-4 font-semibold text-navy"
                                >
                                    Undo
                                </button>
                            </div>
                        )}

                        <ul className="mt-6 divide-y divide-navy/15 border-y border-navy/15">
                            {cartItems.map((item: CartItem) => (
                                <li key={item.product_id} className="flex gap-4 py-5">
                                    <Link href={`/products/${item.slug}`} className="shrink-0">
                                        <img
                                            src={item.image_url ?? ''}
                                            alt=""
                                            className="size-24 bg-bone-deep object-cover"
                                        />
                                    </Link>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex justify-between gap-3">
                                            <Link
                                                href={`/products/${item.slug}`}
                                                className="truncate font-semibold underline-offset-4 hovers:underline"
                                            >
                                                {item.name}
                                            </Link>
                                            <p className="tabular-nums">{money(item.line_total_cents)}</p>
                                        </div>
                                        <p className="text-sm text-navy-soft">{money(item.price_cents)} each</p>
                                        <LineStepper item={item} onRemove={() => remove(item)} />
                                    </div>
                                </li>
                            ))}
                        </ul>

                        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                            <span className="text-lg">Subtotal</span>
                            <span className="font-display text-4xl font-extrabold tabular-nums">{money(subtotal)}</span>
                        </div>
                        <Link
                            href="/checkout"
                            className="mt-4 flex min-h-12 w-full max-w-xs items-center justify-center bg-navy px-7 font-semibold text-bone transition-colors hovers:bg-navy-deep sm:w-auto"
                        >
                            Check out · {money(subtotal)}
                        </Link>
                    </>
                )}
            </div>
        </>
    );
}

Cart.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;
