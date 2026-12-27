import { Head, Link } from '@inertiajs/react';

import StoreLayout from '../components/StoreLayout';

interface ErrorProps {
    status: number;
}

/**
 * The fallback page. Each status says what actually happened in plain
 * language — a single "no entry for this route" line for every error told
 * 500s from 404s, which helps nobody.
 */
const COPY: Record<number, { title: string; body: string }> = {
    403: {
        title: 'Not allowed',
        body: 'You cannot do that from here. If you followed a link on the site, it may be out of date.',
    },
    404: {
        title: 'Lost crate',
        body: 'This page does not exist — it may have moved, or the link may be wrong. Nothing of value was lost.',
    },
    409: {
        title: 'Someone beat you to it',
        body: 'The goods you were checking out changed under you — stock ran out while your order was being placed. Your crate is unchanged; open it to review quantities.',
    },
    419: {
        title: 'Session expired',
        body: 'Your session timed out for safety. Reload the page and try again.',
    },
    429: {
        title: 'Too many requests',
        body: 'You are going faster than we can pack. Wait a moment and try again.',
    },
    500: {
        title: 'Our mistake',
        body: 'Something broke on our side. It has been noted — please try again in a moment.',
    },
    503: {
        title: 'Down for maintenance',
        body: 'The store is briefly closed. It will be back shortly.',
    },
};

export default function Error({ status }: ErrorProps) {
    const copy = COPY[status] ?? {
        title: `Error ${status}`,
        body: 'Something unexpected happened. Please head back to the goods and try again.',
    };

    return (
        <StoreLayout>
            <Head title={`${copy.title} · Crate & Cargo`} />
            <div className="mx-auto w-full max-w-xl px-5 py-24 text-center">
                <p className="font-mono text-sm tracking-widest uppercase">Error {status}</p>
                <h1 className="font-display mt-2 text-6xl leading-[0.9] font-black uppercase">{copy.title}</h1>
                <p className="mt-4 text-lg text-navy-soft">{copy.body}</p>
                <Link href="/" className="mt-8 inline-flex min-h-12 items-center bg-navy px-7 font-semibold text-bone">
                    Back to the goods
                </Link>
            </div>
        </StoreLayout>
    );
}
