import { Head, Link, router } from '@inertiajs/react';
import { type FormEvent, type ReactNode, useState } from 'react';

import StoreLayout from '../../components/StoreLayout';
import { money } from '../../lib/money';
import type { CartItem } from '../../types/store';

interface Props {
    cart: CartItem[];
    subtotal: number;
}

type Errors = Partial<Record<'customer_name' | 'customer_email', string>>;

/**
 * The focused checkout step: a review of what's packed, then a short form.
 * One idempotency key is generated per page view; a repeated submit carries
 * the same key and maps back to the order that already exists. The submit
 * button is one-shot, but the server key is the integrity guarantee.
 */
export default function Checkout({ cart, subtotal }: Props) {
    const [errors, setErrors] = useState<Errors>({});
    const [pending, setPending] = useState(false);
    const [key] = useState(() => crypto.randomUUID());

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (pending) return;

        const form = event.currentTarget;
        const data = new FormData(form);
        const field = (name: string) => {
            const value = data.get(name);

            return typeof value === 'string' ? value : '';
        };
        const name = field('customer_name').trim();
        const email = field('customer_email').trim();

        const found = clientValidate(name, email);
        setErrors(found);

        const firstInvalid = Object.keys(found)[0] as keyof Errors | undefined;

        if (firstInvalid) {
            document.getElementById(firstInvalid)?.focus();
            return;
        }

        setPending(true);
        router.post(
            '/checkout',
            {
                customer_name: name,
                customer_email: email,
                idempotency_key: key,
            },
            {
                preserveScroll: true,
                onError: (serverErrors) => {
                    setPending(false);
                    setErrors({
                        customer_name:
                            typeof serverErrors.customer_name === 'string' ? serverErrors.customer_name : undefined,
                        customer_email:
                            typeof serverErrors.customer_email === 'string' ? serverErrors.customer_email : undefined,
                    });
                },
            },
        );
    };

    if (cart.length === 0) {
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
                    </p>
                    <Field
                        id="customer_name"
                        label="Full name"
                        type="text"
                        error={errors.customer_name}
                        autoComplete="name"
                    />
                    <Field
                        id="customer_email"
                        label="Email"
                        type="email"
                        error={errors.customer_email}
                        autoComplete="email"
                    />
                    <button
                        type="submit"
                        disabled={pending}
                        className="min-h-12 bg-navy px-7 font-semibold text-bone transition-colors hovers:bg-navy-deep aria-disabled:cursor-not-allowed disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {pending ? 'Placing…' : `Place order · ${money(subtotal)}`}
                    </button>
                </form>
                <aside aria-label="Order summary" className="self-start bg-bone-deep p-5">
                    <ul className="divide-y divide-navy/10">
                        {cart.map((item) => (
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
    id: keyof Errors;
    label: string;
    type: string;
    error?: string;
    autoComplete: string;
}

function Field({ id, label, type, error, autoComplete }: FieldProps) {
    return (
        <div>
            <label htmlFor={id} className="font-semibold">
                {label}
            </label>
            <input
                id={id}
                name={id}
                type={type}
                autoComplete={autoComplete}
                aria-invalid={error !== undefined}
                aria-describedby={error === undefined ? undefined : `${id}-error`}
                className="mt-1 min-h-11 w-full border border-navy/45 bg-white px-4 aria-invalid:border-navy aria-invalid:border-2"
            />
            {error !== undefined && (
                <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-semibold">
                    {error}
                </p>
            )}
        </div>
    );
}

function clientValidate(name: string, email: string): Errors {
    const errors: Errors = {};

    if (name === '') errors.customer_name = 'Enter your name.';
    else if (name.length > 255 || /[\p{Cc}\p{Cf}]/u.test(name))
        errors.customer_name = 'Use up to 255 ordinary characters.';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
        errors.customer_email = 'Enter an email like name@example.com.';
    }

    return errors;
}
