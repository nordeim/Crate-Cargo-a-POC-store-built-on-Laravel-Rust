import { Head, Link } from '@inertiajs/react';
import { type ReactNode } from 'react';

import StoreLayout from '../../components/StoreLayout';
import { money } from '../../lib/money';
import type { Order as OrderData, OrderItem } from '../../types/store';

interface Props {
    order: OrderData;
    items: OrderItem[];
}

/**
 * The receipt. Copy tells the truth: the order is *received*, not packed or
 * shipped — no fulfillment exists in this demo, and the page says so. Only
 * the session that placed the order can load this page at all.
 */
export default function Order({ order, items }: Props) {
    const reference = `CC-${String(order.id).padStart(4, '0')}`;

    return (
        <>
            <Head title="Order received · Crate & Cargo" />
            <div className="mx-auto w-full max-w-xl px-5 py-16">
                <h1 className="font-display text-6xl leading-[0.9] font-black uppercase">
                    Thank you, {order.customer_name.split(' ')[0]}
                </h1>
                <p className="mt-4">
                    Order received. Your reference is <strong className="break-all">{reference}</strong>.
                    {order.user_id !== null ? ' It is saved to your account — find it any time under Orders.' : ''} This
                    demo store doesn't process payments or ship orders, so nothing further will happen — but your crate
                    is packed in our ledger:
                </p>

                <ul className="mt-8 divide-y divide-navy/15 border-y border-navy/15">
                    {items.map((item) => (
                        <li key={item.id} className="flex justify-between gap-4 py-3">
                            <span>
                                {item.product_name} × {item.quantity}
                            </span>
                            <span className="tabular-nums">{money(item.line_total_cents)}</span>
                        </li>
                    ))}
                </ul>

                <p className="mt-4 flex justify-between font-display text-3xl font-extrabold uppercase">
                    <span>Total</span>
                    <span className="tabular-nums">{money(order.total_cents)}</span>
                </p>

                <Link href="/" className="mt-8 inline-flex min-h-12 items-center bg-navy px-7 font-semibold text-bone">
                    Keep browsing
                </Link>
            </div>
        </>
    );
}

Order.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;
