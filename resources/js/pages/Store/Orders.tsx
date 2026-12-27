import { Head, Link, usePage } from '@inertiajs/react';
import { type ReactNode } from 'react';

import StoreLayout from '../../components/StoreLayout';
import { money } from '../../lib/money';
import type { OrderSummary, SharedProps, User } from '../../types/store';

interface Props {}

/**
 * The signed-in order history: reference, date, unit count and total for
 * every order this account placed, newest first. Receipts open for the
 * owner from any session.
 */
export default function Orders(_props: Props) {
    const { props } = usePage<SharedProps & { orders: OrderSummary[] }>();
    const orders = props.orders ?? [];
    const user = props.user as User | null | undefined;

    return (
        <>
            <Head title="Your orders · Crate & Cargo" />
            <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8">
                <h1 className="font-display text-6xl leading-none font-black uppercase">Your orders</h1>
                <p className="mt-3 text-navy-soft">
                    Signed in as {user?.email}. Every order this account placed, newest first.
                </p>

                {orders.length === 0 ? (
                    <div className="py-20 text-center">
                        <p className="font-display text-3xl font-bold uppercase">No orders yet</p>
                        <p className="mt-2 text-navy-soft">Orders you place will be saved to your account here.</p>
                        <Link
                            href="/"
                            className="mt-6 inline-flex min-h-12 items-center bg-navy px-7 font-semibold text-bone"
                        >
                            Browse the goods
                        </Link>
                    </div>
                ) : (
                    <ul className="mt-8 divide-y divide-navy/15 border-y border-navy/15">
                        {orders.map((order) => (
                            <li key={order.id}>
                                <Link
                                    href={`/orders/${order.id}`}
                                    className="flex flex-wrap items-baseline justify-between gap-3 py-4 underline-offset-4 hovers:underline"
                                >
                                    <span className="font-display text-2xl font-bold uppercase tabular-nums">
                                        CC-{String(order.id).padStart(4, '0')}
                                    </span>
                                    <span className="text-sm text-navy-soft">
                                        {order.units} {order.units === 1 ? 'unit' : 'units'} ·{' '}
                                        {new Date(order.created_at).toLocaleDateString()}
                                    </span>
                                    <span className="font-display text-2xl font-bold tabular-nums">
                                        {money(order.total_cents)}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </>
    );
}

Orders.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;
