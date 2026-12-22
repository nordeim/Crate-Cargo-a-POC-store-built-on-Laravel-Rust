import { Link } from '@inertiajs/react';

interface Props {
    error: {
        status: number;
        message: string;
    };
}

export default function Error({ error }: Props) {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-paper px-6 py-16 font-sans text-ink">
            <main className="w-full max-w-md border-2 border-ink bg-paper-deep/60 p-8 text-center shadow-hard-lg sm:p-10">
                <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-oxide">Routing error</p>
                <p className="mt-4 font-serif text-6xl leading-none sm:text-7xl">{error.status}</p>
                <p className="mt-4 text-sm leading-relaxed text-ink-soft">{error.message}</p>
                <Link
                    href="/"
                    className="mt-8 inline-flex border-2 border-ink bg-ink px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-paper transition-colors hover:border-oxide hover:bg-oxide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                >
                    Back to the catalog
                </Link>
            </main>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                Crate &amp; Cargo — field goods, packed with care.
            </p>
        </div>
    );
}
