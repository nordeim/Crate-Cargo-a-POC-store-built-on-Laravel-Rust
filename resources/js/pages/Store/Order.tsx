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
    const itemTotal = items.reduce((total, item) => total + item.line_total_cents, 0);

    return (
        <StoreLayout>
            <Head title={`Order ${orderRef} — Crate & Cargo`} />

            <section className="border-b-2 border-ink pb-8 sm:pb-10">
                <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">
                    Field goods · Order confirmed
                </p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <h1 className="max-w-2xl font-serif text-4xl leading-[1.05] sm:text-5xl">Your order is packed.</h1>
                    <div
                        aria-hidden="true"
                        className="-rotate-6 border-[3px] border-forest px-3 py-1.5 font-mono text-lg font-semibold uppercase tracking-[0.3em] text-forest motion-safe:animate-stamp-in"
                    >
                        Packed
                    </div>
                </div>
                <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                    Waybill {orderRef} · {unitCount} {unitCount === 1 ? 'item' : 'items'}
                </p>
            </section>

            <div className="mt-8 grid gap-8 sm:mt-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-10">
                <aside aria-labelledby="order-summary-heading" className="border-2 border-ink bg-paper shadow-hard-lg">
                    <div
                        aria-hidden="true"
                        className="h-1 bg-[repeating-linear-gradient(90deg,var(--color-ink)_0_10px,transparent_10px_20px)] opacity-20"
                    />
                    <div className="border-b-2 border-ink bg-ink px-5 py-3 text-paper">
                        <h2 id="order-summary-heading" className="font-mono text-[11px] uppercase tracking-[0.22em]">
                            Receipt · {orderRef}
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
                            <dt className="text-ink-soft">Waybill</dt>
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
                    </dl>

                    <p className="border-t border-dashed border-ink/30 px-5 py-4 font-mono text-[10px] leading-relaxed uppercase tracking-[0.14em] text-ink-soft">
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
                        <div className="border-2 border-ink bg-paper shadow-hard">
                            <table className="w-full border-collapse text-left text-sm">
                                <thead>
                                    <tr className="border-b-2 border-ink font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                                        <th scope="col" className="px-4 py-2.5 sm:px-5">
                                            Item
                                        </th>
                                        <th scope="col" className="px-3 py-2.5 text-right">
                                            Qty
                                        </th>
                                        <th scope="col" className="px-3 py-2.5 text-right">
                                            Unit
                                        </th>
                                        <th scope="col" className="px-4 py-2.5 text-right sm:px-5">
                                            Line
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((item) => (
                                        <tr key={item.id} className="border-b border-dashed border-ink/30">
                                            <th
                                                scope="row"
                                                className="max-w-[14rem] truncate px-4 py-3 font-sans text-sm font-semibold sm:px-5"
                                            >
                                                {item.product_name}
                                            </th>
                                            <td className="px-3 py-3 text-right font-mono text-sm">{item.quantity}</td>
                                            <td className="px-3 py-3 text-right font-mono text-sm">
                                                {formatMoney(item.unit_price_cents)}
                                            </td>
                                            <td className="px-4 py-3 text-right font-mono text-sm sm:px-5">
                                                {formatMoney(item.line_total_cents)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="border-t-2 border-ink">
                                        <td
                                            colSpan={3}
                                            className="px-4 py-3 text-right font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft sm:px-5"
                                        >
                                            Total
                                        </td>
                                        <td className="px-4 py-3 text-right font-mono text-lg sm:px-5">
                                            {formatMoney(order.total_cents)}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}

                    {items.length > 0 && order.total_cents !== itemTotal && (
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-crimson">
                            Line items sum {formatMoney(itemTotal)} — recorded total {formatMoney(order.total_cents)}.
                        </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-4">
                        <Link
                            href="/"
                            className="inline-flex border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-paper shadow-hard-sm transition-[translate,box-shadow,border-color,background-color] hovers:border-oxide hovers:bg-oxide active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                        >
                            Continue browsing
                        </Link>
                        <Link
                            href="/cart"
                            className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft underline decoration-ink/40 underline-offset-4 hovers:text-oxide hovers:decoration-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                        >
                            View cart
                        </Link>
                    </div>
                </section>
            </div>
        </StoreLayout>
    );
}
