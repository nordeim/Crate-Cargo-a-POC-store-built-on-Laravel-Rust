import { Form, Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';

import FreeShippingMeter from '../../components/FreeShippingMeter';
import QuantityStepper, { QUANTITY_ERROR_ID } from '../../components/QuantityStepper';
import StoreLayout from '../../components/StoreLayout';
import { stashUndo } from '../../lib/undo';
import { formatMoney } from '../../lib/money';
import type { CartItem, SharedProps } from '../../types/store';

interface CartProps {
    cart: CartItem[];
    subtotal: number;
}

interface CartPageProps extends SharedProps {
    errors?: Record<string, string>;
}

function CartThumb({ item }: { item: CartItem }) {
    if (item.image_url) {
        return <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />;
    }

    return (
        <span
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center bg-[repeating-linear-gradient(135deg,var(--color-kraft)_0,var(--color-kraft)_10px,var(--color-paper-deep)_10px,var(--color-paper-deep)_20px)] font-serif text-4xl leading-none text-ink-soft"
        >
            {item.name.charAt(0)}
        </span>
    );
}

function RemoveButton({ item }: { item: CartItem }) {
    const [removing, setRemoving] = useState(false);

    const handleRemove = () => {
        setRemoving(true);
        stashUndo({ productId: item.product_id, quantity: item.quantity, name: item.name });

        const stop = router.on('finish', () => {
            stop();
            setRemoving(false);
        });

        router.post(`/cart/items/${item.product_id}/remove`, {}, { preserveScroll: true });
    };

    return (
        <button
            type="button"
            onClick={handleRemove}
            disabled={removing}
            aria-label={`Remove ${item.name} from cart`}
            className="cursor-pointer px-1 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft underline decoration-ink/40 underline-offset-4 hovers:text-crimson hovers:decoration-crimson focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:opacity-50"
        >
            {removing ? 'Removing…' : 'Remove'}
        </button>
    );
}

function CartLineRow({ item, quantityError }: { item: CartItem; quantityError: string | null }) {
    const productHref = `/products/${item.product_id}`;
    const soldOut = item.stock === 0;

    return (
        <li className="border-2 border-ink bg-paper p-4 shadow-hard motion-safe:animate-fade-rise sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:gap-5">
                <Link
                    href={productHref}
                    className="block h-24 w-24 shrink-0 overflow-hidden border-2 border-ink bg-kraft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                >
                    <CartThumb item={item} />
                </Link>

                <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h2 className="font-serif text-2xl leading-tight">
                            <Link
                                href={productHref}
                                className="hovers:text-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                            >
                                {item.name}
                            </Link>
                        </h2>
                        <p className="font-mono text-base">{formatMoney(item.line_total_cents)}</p>
                    </div>

                    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                        {formatMoney(item.price_cents)} each · {soldOut ? 'Sold out' : `${item.stock} in stock`}
                    </p>

                    <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                        <QuantityStepper item={item} quantityError={quantityError} />
                        <RemoveButton item={item} />
                    </div>
                </div>
            </div>
        </li>
    );
}

export default function Cart({ cart, subtotal }: CartProps) {
    const { props } = usePage<CartPageProps>();
    const quantityError = typeof props.errors?.quantity === 'string' ? props.errors.quantity : null;
    const unitCount = cart.reduce((total, item) => total + item.quantity, 0);

    return (
        <StoreLayout>
            <Head title="Cart — Crate & Cargo" />

            <section className="border-b-2 border-ink pb-8 sm:pb-10">
                <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">Field goods · Cart</p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <h1 className="max-w-2xl font-serif text-4xl leading-[1.05] sm:text-5xl">Your crate.</h1>
                    {cart.length > 0 && (
                        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                            {unitCount} {unitCount === 1 ? 'item' : 'items'} · {cart.length}{' '}
                            {cart.length === 1 ? 'line' : 'lines'}
                        </p>
                    )}
                </div>
            </section>

            {cart.length === 0 ? (
                <section className="mt-8 border-2 border-dashed border-ink/40 bg-paper-deep/60 px-6 py-16 text-center sm:mt-10">
                    <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-oxide">Crate empty</p>
                    <p className="mt-3 font-serif text-3xl sm:text-4xl">Nothing packed yet.</p>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
                        Your crate is waiting. Browse the manifest and add a few field goods to get started.
                    </p>
                    <Link
                        href="/"
                        className="mt-6 inline-flex border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-paper shadow-hard-sm transition-[translate,box-shadow,border-color,background-color] hovers:border-oxide hovers:bg-oxide active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                    >
                        Browse the catalog
                    </Link>
                </section>
            ) : (
                <div className="mt-8 grid gap-8 sm:mt-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-10">
                    <section aria-labelledby="cart-lines-heading" className="flex flex-col gap-4">
                        <div className="flex items-baseline justify-between gap-4">
                            <h2 id="cart-lines-heading" className="font-mono text-[11px] uppercase tracking-[0.22em]">
                                Manifest lines
                            </h2>
                            <Link
                                href="/"
                                className="font-mono text-[11px] uppercase tracking-[0.14em] underline decoration-ink/40 underline-offset-4 hovers:text-oxide hovers:decoration-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                            >
                                Add more goods
                            </Link>
                        </div>

                        {quantityError && (
                            <div
                                id={QUANTITY_ERROR_ID}
                                role="alert"
                                className="flex items-start gap-3 border-2 border-crimson bg-crimson px-4 py-3 text-paper"
                            >
                                <p className="pt-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em]">
                                    Quantity
                                </p>
                                <p className="text-sm leading-relaxed">{quantityError}</p>
                            </div>
                        )}

                        <ul className="flex flex-col gap-4">
                            {cart.map((item) => (
                                <CartLineRow key={item.product_id} item={item} quantityError={quantityError} />
                            ))}
                        </ul>
                    </section>

                    <aside
                        aria-labelledby="checkout-heading"
                        className="border-2 border-ink bg-paper-deep/60 shadow-hard-lg lg:sticky lg:top-24"
                    >
                        <div className="border-b-2 border-ink bg-ink px-5 py-3 text-paper">
                            <h2 id="checkout-heading" className="font-mono text-[11px] uppercase tracking-[0.22em]">
                                Checkout
                            </h2>
                        </div>

                        <div className="flex flex-col gap-5 p-5">
                            <FreeShippingMeter subtotal={subtotal} />

                            <div
                                aria-live="polite"
                                className="flex items-baseline justify-between gap-4 border-b border-ink/20 pb-4"
                            >
                                <div>
                                    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                                        Subtotal
                                    </p>
                                    <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                                        Live prices, confirmed when you place the order.
                                    </p>
                                </div>
                                <p className="font-mono text-2xl">{formatMoney(subtotal)}</p>
                            </div>

                            <Form
                                action="/checkout"
                                method="post"
                                disableWhileProcessing
                                className="flex flex-col gap-4"
                            >
                                {({ errors, processing }) => (
                                    <>
                                        <div className="flex flex-col gap-1.5">
                                            <label
                                                htmlFor="customer_name"
                                                className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft"
                                            >
                                                Full name
                                            </label>
                                            <input
                                                id="customer_name"
                                                name="customer_name"
                                                type="text"
                                                autoComplete="name"
                                                aria-invalid={errors.customer_name ? true : undefined}
                                                aria-describedby={
                                                    errors.customer_name ? 'customer_name-error' : undefined
                                                }
                                                className="border-2 border-ink bg-paper px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                                            />
                                            {errors.customer_name && (
                                                <p
                                                    id="customer_name-error"
                                                    role="alert"
                                                    className="font-mono text-[11px] text-crimson"
                                                >
                                                    {errors.customer_name}
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label
                                                htmlFor="customer_email"
                                                className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft"
                                            >
                                                Email
                                            </label>
                                            <input
                                                id="customer_email"
                                                name="customer_email"
                                                type="email"
                                                autoComplete="email"
                                                aria-invalid={errors.customer_email ? true : undefined}
                                                aria-describedby={
                                                    errors.customer_email ? 'customer_email-error' : undefined
                                                }
                                                className="border-2 border-ink bg-paper px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                                            />
                                            {errors.customer_email && (
                                                <p
                                                    id="customer_email-error"
                                                    role="alert"
                                                    className="font-mono text-[11px] text-crimson"
                                                >
                                                    {errors.customer_email}
                                                </p>
                                            )}
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={processing}
                                            className="cursor-pointer border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-paper shadow-hard-sm transition-[translate,box-shadow,border-color,background-color] hovers:border-oxide hovers:bg-oxide active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:border-ink/30 disabled:bg-transparent disabled:text-ink-soft disabled:shadow-none"
                                        >
                                            {processing ? 'Placing order…' : `Place order — ${formatMoney(subtotal)}`}
                                        </button>

                                        <p className="font-mono text-[10px] leading-relaxed uppercase tracking-[0.14em] text-ink-soft">
                                            Proof of concept — no payment is collected.
                                        </p>
                                    </>
                                )}
                            </Form>
                        </div>
                    </aside>
                </div>
            )}
        </StoreLayout>
    );
}
