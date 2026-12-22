import { Head, Link } from '@inertiajs/react';

import StoreLayout from '../../components/StoreLayout';
import { formatMoney } from '../../lib/money';
import type { Order, OrderItem } from '../../types/store';

interface OrderProps {
    order: Order;
    items: OrderItem[];
}

export default function OrderConfirmation({ order, items }: OrderProps) {
    const orderRef = `CC-${String(order.id).padStart(4, '0')}`;
    const unitCount = items.reduce((total, item) => total + item.quantity, 0);

    return (
        <StoreLayout>
            <Head title={`Order ${orderRef} — Crate & Cargo`} />

            <section className="border-b-2 border-ink pb-8 sm:pb-10">
                <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">
                    Field goods · Order confirmed
                </p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <h1 className="max-w-2xl font-serif text-4xl leading-[1.05] sm:text-5xl">Your order is packed.</h1>
                    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                        Order {orderRef} · {unitCount} {unitCount === 1 ? 'item' : 'items'}
                    </p>
                </div>
            </section>

            <div className="mt-8 grid gap-8 sm:mt-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-10">
                <aside
                    aria-labelledby="order-summary-heading"
                    className="border-2 border-ink bg-paper-deep/60 shadow-[6px_6px_0_var(--color-ink)]"
                >
                    <div className="border-b-2 border-ink bg-ink px-5 py-3 text-paper">
                        <h2 id="order-summary-heading" className="font-mono text-[11px] uppercase tracking-[0.22em]">
                            Order summary
                        </h2>
                    </div>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-5 font-mono text-[10px] uppercase tracking-[0.16em]">
                        <div className="col-span-2">
                            <dt className="text-ink-soft">Customer</dt>
                            <dd className="mt-1 font-sans text-base normal-case tracking-normal">
                                {order.customer_name}
                            </dd>
                        </div>
                        <div className="col-span-2">
                            <dt className="text-ink-soft">Email</dt>
                            <dd className="mt-1 break-all font-sans text-sm normal-case tracking-normal">
                                {order.customer_email}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-ink-soft">Order ref.</dt>
                            <dd className="mt-1 text-[11px]">{orderRef}</dd>
                        </div>
                        <div>
                            <dt className="text-ink-soft">Status</dt>
                            <dd className="mt-1 text-[11px]">
                                <span className="inline-block border border-forest bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">
                                    {order.status}
                                </span>
                            </dd>
                        </div>
                        <div className="col-span-2 flex items-baseline justify-between gap-4 border-t border-ink/20 pt-4">
                            <dt className="text-ink-soft">Total</dt>
                            <dd className="font-mono text-2xl normal-case tracking-normal">
                                {formatMoney(order.total_cents)}
                            </dd>
                        </div>
                    </dl>

                    <p className="border-t border-ink/20 px-5 py-4 font-mono text-[10px] leading-relaxed uppercase tracking-[0.14em] text-ink-soft">
                        Proof of concept — no payment was collected and no confirmation email is sent.
                    </p>
                </aside>

                <section aria-labelledby="order-items-heading" className="flex flex-col gap-4">
                    <h2 id="order-items-heading" className="font-mono text-[11px] uppercase tracking-[0.22em]">
                        Packed items
                    </h2>

                    {items.length === 0 ? (
                        <p className="border-2 border-dashed border-ink/40 bg-paper-deep/60 px-5 py-10 text-center text-sm text-ink-soft">
                            This order has no recorded items.
                        </p>
                    ) : (
                        <ul className="flex flex-col gap-3">
                            {items.map((item) => (
                                <li
                                    key={item.id}
                                    className="border-2 border-ink bg-paper p-4 shadow-[4px_4px_0_var(--color-ink)] sm:p-5"
                                >
                                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                        <h3 className="font-serif text-2xl leading-tight">{item.product_name}</h3>
                                        <p className="font-mono text-sm">{formatMoney(item.line_total_cents)}</p>
                                    </div>
                                    <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                                        {formatMoney(item.unit_price_cents)} each · Qty {item.quantity}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-4">
                        <Link
                            href="/"
                            className="inline-flex border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-paper transition-colors hover:border-oxide hover:bg-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                        >
                            Continue browsing
                        </Link>
                        <Link
                            href="/cart"
                            className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft underline decoration-ink/40 underline-offset-4 hover:text-oxide hover:decoration-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                        >
                            View cart
                        </Link>
                    </div>
                </section>
            </div>
        </StoreLayout>
    );
}
