import { Link } from '@inertiajs/react';

interface ErrorProps {
    /** The framework's error-page contract: status plus its message. */
    error: {
        status: number;
        message: string;
    };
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

export default function Error({ error }: ErrorProps) {
    const copy = COPY[error.status] ?? {
        title: 'Something went wrong',
        body: 'Something unexpected happened. Head back to the goods and try again.',
    };

    return <StoreErrorFrame status={error.status} title={copy.title} body={copy.body} message={error.message} />;
}

function StoreErrorFrame({
    status,
    title,
    body,
    message,
}: {
    status: number;
    title: string;
    body: string;
    message: string;
}) {
    return (
        <div className="flex min-h-dvh flex-col bg-bone font-sans text-navy">
            <a
                href="#main"
                className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-sun focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy"
            >
                Skip to content
            </a>

            <header className="bg-navy text-bone">
                <div className="mx-auto flex h-16 w-full max-w-7xl items-center px-4 sm:px-8">
                    <Link href="/" className="font-display text-xl font-black tracking-wide uppercase sm:text-3xl">
                        Crate <span className="text-sun">&</span> Cargo
                    </Link>
                </div>
            </header>

            <main id="main" className="mx-auto w-full max-w-xl flex-1 px-5 py-24 text-center">
                <p className="font-mono text-sm tracking-widest uppercase">Error {status}</p>
                <h1 className="font-display mt-2 text-6xl leading-[0.9] font-black uppercase">{title}</h1>
                <p className="mt-4 text-lg text-navy-soft">{body}</p>
                <Link href="/" className="mt-8 inline-flex min-h-12 items-center bg-navy px-7 font-semibold text-bone">
                    Back to the goods
                </Link>
            </main>

            <footer className="bg-navy px-5 py-8 text-center text-sm text-bone/80">
                <p>{message}</p>
            </footer>
        </div>
    );
}
