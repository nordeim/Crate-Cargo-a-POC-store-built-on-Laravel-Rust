import { Head, Link, useForm } from '@inertiajs/react';
import { type FormEvent, type ReactNode } from 'react';

import StoreLayout from '../../components/StoreLayout';

/**
 * Account creation: name, email, and a confirmed password. The backend
 * hashes the password and signs the new account straight in.
 */
export default function Register() {
    const { data, setData, post, processing, errors, setError, clearErrors } = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
    });

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        clearErrors();

        const missing: Array<'name' | 'email' | 'password'> = [];

        if (data.name === '') missing.push('name');
        if (data.email === '') missing.push('email');
        if (data.password === '') missing.push('password');

        const mismatch = data.password !== '' && data.password !== data.password_confirmation;

        if (missing.includes('name')) setError('name', 'Enter your name.');
        if (missing.includes('email')) setError('email', 'Enter your email.');
        if (missing.includes('password')) setError('password', 'Choose a password.');
        if (mismatch) setError('password', 'The two passwords do not match.');

        if (missing.length > 0 || mismatch) return;

        post('/register', { preserveScroll: true });
    };

    return (
        <>
            <Head title="Create account · Crate & Cargo" />
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-16">
                <h1 className="font-display text-6xl leading-none font-black uppercase">Join the crew</h1>
                <p className="mt-3 text-navy-soft">
                    Demo store — accounts are local to this demo and no email is ever sent.
                </p>

                <form noValidate onSubmit={submit} className="mt-8 flex flex-col gap-5">
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold">Full name</span>
                        <input
                            type="text"
                            value={data.name}
                            autoComplete="name"
                            aria-invalid={errors.name !== undefined}
                            aria-describedby={errors.name === undefined ? undefined : 'name-error'}
                            onChange={(event) => setData('name', event.target.value)}
                            className="min-h-11 border border-navy/45 bg-white px-4 aria-invalid:border-2 aria-invalid:border-navy"
                        />
                        {errors.name !== undefined && (
                            <p id="name-error" role="alert" className="text-sm font-semibold">
                                {errors.name}
                            </p>
                        )}
                    </label>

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
                            autoComplete="new-password"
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

                    <label className="flex flex-col gap-1">
                        <span className="font-semibold">Confirm password</span>
                        <input
                            type="password"
                            value={data.password_confirmation}
                            autoComplete="new-password"
                            onChange={(event) => setData('password_confirmation', event.target.value)}
                            className="min-h-11 border border-navy/45 bg-white px-4"
                        />
                    </label>

                    <button
                        type="submit"
                        disabled={processing}
                        className="min-h-12 bg-navy px-7 font-semibold text-bone transition-colors hovers:bg-navy-deep disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {processing ? 'Creating…' : 'Create account'}
                    </button>
                </form>

                <p className="mt-6">
                    Already aboard?{' '}
                    <Link href="/login" className="font-semibold underline underline-offset-4">
                        Sign in
                    </Link>
                </p>
            </div>
        </>
    );
}

Register.layout = (page: ReactNode) => <StoreLayout>{page}</StoreLayout>;
