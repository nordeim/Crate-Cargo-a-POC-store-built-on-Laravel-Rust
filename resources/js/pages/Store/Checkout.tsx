import { Head, Link, usePage, useForm } from '@inertiajs/react';
import { type FormEvent, type ReactNode, useState } from 'react';

import StoreLayout from '../../components/StoreLayout';
import { money } from '../../lib/money';
import type { CartItem, SharedCart, SharedProps, User } from '../../types/store';

interface Props {}

/**
 * The focused checkout step: a review of what's packed, then a short form.
 * One idempotency key is generated per page view; a repeated submit carries
 * the same key and maps back to the order that already exists. The submit
 * button is one-shot, but the server key is the integrity guarantee.
 */
export default function Checkout(_props: Props) {
    const { props } = usePage<SharedProps>();
    const cart = (props.cart ?? { count: 0, subtotal: 0, items: [] }) as SharedCart;
    const { items: cartItems, subtotal } = cart;
    const user = (props.user ?? null) as User | null;
    const [key] = useState(() => crypto.randomUUID());

    // Signed-in checkouts are prefilled from the account; the order will be
    // saved to it, and the note below says so.
    const { data, setData, post, processing, errors, setError, clearErrors } = useForm({
        customer_name: user?.name ?? '',
        customer_email: user?.email ?? '',
        idempotency_key: key,
    });

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        clearErrors();

        const found = clientValidate(data.customer_name, data.customer_email);

        if (found.customer_name !== undefined) setError('customer_name', found.customer_name);
        if (found.customer_email !== undefined) setError('customer_email', found.customer_email);

        const firstInvalid =
            found.customer_name !== undefined
                ? 'customer_name'
                : found.customer_email !== undefined
                  ? 'customer_email'
                  : undefined;

        if (firstInvalid !== undefined) {
            document.getElementById(firstInvalid)?.focus();
            return;
        }

        post('/checkout', { preserveScroll: true });
    };

    if (cartItems.length === 0) {
        return (
            <>
                <Head title="Check out · Crate & Cargo" />
                <div className="mx-auto w-full max-w-5xl px-5 py-24 text-center">
                    <h1 className="font-display text-5xl font-extrabold uppercase">Your crate is empty</h1>
                    <Link
                        href="/"
                        className="mt-6 inline-flex min-h-12 items-center bg-navy px-7 font-semibold text-bone"
                    >
                        Browse the goods
                    </Link>
                </div>
            </>
        );
    }

    return (
        <>
            <Head title="Check out · Crate & Cargo" />
            <div className="mx-auto grid w-full max-w-5xl gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_22rem]">
                <form noValidate onSubmit={submit} className="flex flex-col gap-5">
                    <h1 className="font-display text-6xl leading-none font-black uppercase">Check out</h1>
                    <p className="bg-sun/40 px-4 py-3">
                        Demo store — no payment is processed and no goods are shipped.
                        {user !== null && ' This order will be saved to your account.'}
                    </p>
                    <Field
                        id="customer_name"
                        label="Full name"
                        type="text"
                        value={data.customer_name}
                        error={errors.customer_name}
                        autoComplete="name"
                        onChange={(value) => setData('customer_name', value)}
                    />
                    <Field
                        id="customer_email"
                        label="Email"
                        type="email"
                        value={data.customer_email}
                        error={errors.customer_email}
                        autoComplete="email"
                        onChange={(value) => setData('customer_email', value)}
                    />
                    <button
                        type="submit"
                        disabled={processing}
                        className="min-h-12 bg-navy px-7 font-semibold text-bone transition-colors hovers:bg-navy-deep disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {processing ? 'Placing…' : `Place order · ${money(subtotal)}`}
                    </button>
                </form>
                <aside aria-label="Order summary" className="self-start bg-bone-deep p-5">
                    <ul className="divide-y divide-navy/10">
                        {cartItems.map((item: CartItem) => (
                            <li key={item.product_id} className="flex items-center gap-3 py-3">
                                <img src={item.image_url ?? ''} alt="" className="size-14 bg-bone object-cover" />
                                <span className="flex-1">
                                    {item.name} × {item.quantity}
                                </span>
                                <span className="tabular-nums">{money(item.line_total_cents)}</span>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-4 flex justify-between font-semibold">
                        <span>Total</span>
                        <span className="tabular-nums">{money(subtotal)}</span>
                    </p>
                </aside>
            </div>
        </>
    );
}

Checkout.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;

interface FieldProps {
    id: 'customer_name' | 'customer_email';
    label: string;
    type: string;
    value: string;
    error?: string;
    autoComplete: string;
    onChange: (value: string) => void;
}

function Field({ id, label, type, value, error, autoComplete, onChange }: FieldProps) {
    return (
        <div>
            <label htmlFor={id} className="font-semibold">
                {label}
            </label>
            <input
                id={id}
                name={id}
                type={type}
                value={value}
                autoComplete={autoComplete}
                aria-invalid={error !== undefined}
                aria-describedby={error === undefined ? undefined : `${id}-error`}
                onChange={(event) => onChange(event.target.value)}
                className="mt-1 min-h-11 w-full border border-navy/45 bg-white px-4 aria-invalid:border-2 aria-invalid:border-navy"
            />
            {error !== undefined && (
                <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-semibold">
                    {error}
                </p>
            )}
        </div>
    );
}

function clientValidate(name: string, email: string) {
    const found: { customer_name?: string; customer_email?: string } = {};

    if (name === '') found.customer_name = 'Enter your name.';
    else if (name.length > 255 || /[\p{Cc}\p{Cf}]/u.test(name))
        found.customer_name = 'Use up to 255 ordinary characters.';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
        found.customer_email = 'Enter an email like name@example.com.';
    }

    return found;
}
