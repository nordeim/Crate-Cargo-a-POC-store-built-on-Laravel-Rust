import { Head, Link, useForm } from '@inertiajs/react';
import { type FormEvent, type ReactNode } from 'react';

import StoreLayout from '../../components/StoreLayout';

/**
 * The sign-in page: one focused form, inline field errors, a remember-me
 * checkbox. Guests only — signed-in visitors are redirected away by the
 * backend before this page renders.
 */
export default function Login() {
    const { data, setData, post, processing, errors, setError, clearErrors } = useForm({
        email: '',
        password: '',
        remember: false,
    });

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        clearErrors();

        if (data.email === '') setError('email', 'Enter your email.');
        if (data.password === '') setError('password', 'Enter your password.');

        if (data.email === '' || data.password === '') return;

        post('/login', { preserveScroll: true });
    };

    return (
        <>
            <Head title="Sign in · Crate & Cargo" />
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-16">
                <h1 className="font-display text-6xl leading-none font-black uppercase">Welcome back</h1>
                <p className="mt-3 text-navy-soft">Demo store — accounts are local to this demo.</p>

                <form noValidate onSubmit={submit} className="mt-8 flex flex-col gap-5">
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold">Email</span>
                        <input
                            type="email"
                            value={data.email}
                            autoComplete="email"
                            aria-invalid={errors.email !== undefined}
                            aria-describedby={errors.email === undefined ? undefined : 'email-error'}
                            onChange={(event) => setData('email', event.target.value)}
                            className="min-h-11 border border-navy/45 bg-white px-4 aria-invalid:border-2 aria-invalid:border-navy"
                        />
                        {errors.email !== undefined && (
                            <p id="email-error" role="alert" className="text-sm font-semibold">
                                {errors.email}
                            </p>
                        )}
                    </label>

                    <label className="flex flex-col gap-1">
                        <span className="font-semibold">Password</span>
                        <input
                            type="password"
                            value={data.password}
                            autoComplete="current-password"
                            aria-invalid={errors.password !== undefined}
                            aria-describedby={errors.password === undefined ? undefined : 'password-error'}
                            onChange={(event) => setData('password', event.target.value)}
                            className="min-h-11 border border-navy/45 bg-white px-4 aria-invalid:border-2 aria-invalid:border-navy"
                        />
                        {errors.password !== undefined && (
                            <p id="password-error" role="alert" className="text-sm font-semibold">
                                {errors.password}
                            </p>
                        )}
                    </label>

                    <label className="flex min-h-11 cursor-pointer items-center gap-2">
                        <input
                            type="checkbox"
                            checked={data.remember}
                            onChange={(event) => setData('remember', event.target.checked)}
                            className="size-5 accent-[#0c1530]"
                        />
                        Remember me
                    </label>

                    <button
                        type="submit"
                        disabled={processing}
                        className="min-h-12 bg-navy px-7 font-semibold text-bone transition-colors hovers:bg-navy-deep disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {processing ? 'Signing in…' : 'Sign in'}
                    </button>
                </form>

                <p className="mt-6">
                    New here?{' '}
                    <Link href="/register" className="font-semibold underline underline-offset-4">
                        Create an account
                    </Link>
                </p>
            </div>
        </>
    );
}

Login.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;
