import { Form, Head, Link, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';

import StoreLayout from '../../components/StoreLayout';
import { formatMoney } from '../../lib/money';
import type { CartItem, SharedProps } from '../../types/store';

interface CartProps {
    cart: CartItem[];
    subtotal: number;
}

interface CartPageProps extends SharedProps {
    errors?: Record<string, string>;
}

const QUANTITY_ERROR_ID = 'cart-quantity-error';

interface CartLineRowProps {
    item: CartItem;
    quantityError: string | null;
}

function CartLineRow({ item, quantityError }: CartLineRowProps) {
    const [quantity, setQuantity] = useState(String(item.quantity));

    useEffect(() => {
        setQuantity(String(item.quantity));
    }, [item.quantity]);

    const maxQuantity = Math.min(99, item.stock);
    const productHref = `/products/${item.product_id}`;

    return (
        <li className="border-2 border-ink bg-paper shadow-[4px_4px_0_var(--color-ink)]">
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:gap-5 sm:p-5">
                <Link
                    href={productHref}
                    className="block h-24 w-24 shrink-0 overflow-hidden border-2 border-ink bg-kraft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                >
                    {item.image_url ? (
                        <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                        <span
                            aria-hidden="true"
                            className="flex h-full w-full items-center justify-center bg-[repeating-linear-gradient(135deg,var(--color-kraft)_0,var(--color-kraft)_10px,var(--color-paper-deep)_10px,var(--color-paper-deep)_20px)] font-serif text-4xl leading-none text-ink-soft"
                        >
                            {item.name.charAt(0)}
                        </span>
                    )}
                </Link>

                <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h2 className="font-serif text-2xl leading-tight">
                            <Link
                                href={productHref}
                                className="hover:text-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                            >
                                {item.name}
                            </Link>
                        </h2>
                        <p className="font-mono text-sm">{formatMoney(item.line_total_cents)}</p>
                    </div>

                    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-soft">
                        {formatMoney(item.price_cents)} each ·{' '}
                        {item.stock === 0 ? 'Sold out' : `${item.stock} in stock`}
                    </p>

                    <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                        <Form
                            action={`/cart/items/${item.product_id}/update`}
                            method="post"
                            className="flex items-end gap-2"
                        >
                            {({ processing }) => (
                                <>
                                    <div className="flex flex-col gap-1">
                                        <label
                                            htmlFor={`quantity-${item.product_id}`}
                                            className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft"
                                        >
                                            Qty
                                        </label>
                                        <input
                                            id={`quantity-${item.product_id}`}
                                            name="quantity"
                                            type="number"
                                            inputMode="numeric"
                                            min={1}
                                            max={maxQuantity}
                                            value={quantity}
                                            onChange={(event) => setQuantity(event.target.value)}
                                            disabled={processing}
                                            aria-invalid={quantityError ? true : undefined}
                                            aria-describedby={quantityError ? QUANTITY_ERROR_ID : undefined}
                                            className="w-20 border-2 border-ink bg-paper px-2 py-1.5 text-center font-mono text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:border-ink/30 disabled:text-ink-soft"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={processing}
                                        className="cursor-pointer border-2 border-ink px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors enabled:hover:border-oxide enabled:hover:bg-oxide enabled:hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:border-ink/30 disabled:text-ink-soft"
                                    >
                                        {processing ? 'Saving…' : 'Update'}
                                    </button>
                                </>
                            )}
                        </Form>

                        <Form action={`/cart/items/${item.product_id}/remove`} method="post" disableWhileProcessing>
                            {({ processing }) => (
                                <button
                                    type="submit"
                                    disabled={processing}
                                    aria-label={`Remove ${item.name} from cart`}
                                    className="cursor-pointer px-1 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft underline decoration-ink/40 underline-offset-4 enabled:hover:text-crimson enabled:hover:decoration-crimson focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {processing ? 'Removing…' : 'Remove'}
                                </button>
                            )}
                        </Form>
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
                        className="mt-6 inline-flex border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-paper transition-colors hover:border-oxide hover:bg-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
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
                                className="font-mono text-[11px] uppercase tracking-[0.14em] underline decoration-ink/40 underline-offset-4 hover:text-oxide hover:decoration-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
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
                        className="border-2 border-ink bg-paper-deep/60 shadow-[6px_6px_0_var(--color-ink)]"
                    >
                        <div className="border-b-2 border-ink bg-ink px-5 py-3 text-paper">
                            <h2 id="checkout-heading" className="font-mono text-[11px] uppercase tracking-[0.22em]">
                                Checkout
                            </h2>
                        </div>

                        <div className="flex flex-col gap-5 p-5">
                            <div className="flex items-baseline justify-between gap-4 border-b border-ink/20 pb-4">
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
                                            className="cursor-pointer border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-paper transition-colors enabled:hover:border-oxide enabled:hover:bg-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide disabled:cursor-not-allowed disabled:border-ink/30 disabled:bg-transparent disabled:text-ink-soft"
                                        >
                                            {processing ? 'Placing order…' : 'Place order'}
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
