import { Link, usePage } from '@inertiajs/react';
import { type ReactNode } from 'react';

import ToastStack from './ToastStack';
import type { SharedProps } from '../types/store';

interface StoreLayoutProps {
    children: ReactNode;
}

export default function StoreLayout({ children }: StoreLayoutProps) {
    const { url, props } = usePage<SharedProps>();
    const cartCount = typeof props.cartCount === 'number' ? props.cartCount : 0;

    const handleBackToTop = () => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    };

    return (
        <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 z-30 texture-grain opacity-[0.05] mix-blend-multiply [@media(prefers-contrast:more)]:hidden"
            />

            <a
                href="#main"
                className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:border-2 focus:border-ink focus:bg-paper focus:px-3 focus:py-2 focus:font-mono focus:text-xs focus:uppercase focus:tracking-[0.16em]"
            >
                Skip to content
            </a>

            <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper/95 backdrop-blur-sm">
                <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
                    <Link
                        href="/"
                        className="flex items-baseline gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oxide"
                    >
                        <span className="font-serif text-2xl leading-none tracking-tight sm:text-[1.75rem]">
                            Crate <span className="text-oxide">&</span> Cargo
                        </span>
                        <span className="hidden font-mono text-[10px] uppercase tracking-[0.22em] text-ink-soft sm:inline">
                            Field goods
                        </span>
                    </Link>

                    <nav
                        aria-label="Primary"
                        className="flex items-center gap-5 font-mono text-[11px] uppercase tracking-[0.16em] sm:gap-7 sm:text-xs"
                    >
                        <Link
                            href="/"
                            className="border-b border-transparent pb-0.5 hovers:border-ink hovers:text-oxide focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oxide"
                        >
                            Catalog
                        </Link>
                        <Link
                            href="/cart"
                            className="inline-flex items-center gap-1.5 border-b border-transparent pb-0.5 hovers:border-ink hovers:text-oxide focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oxide"
                        >
                            Cart
                            <span
                                key={cartCount}
                                aria-hidden="true"
                                className="inline-flex min-w-5 justify-center border border-ink px-1 py-0.5 text-[10px] leading-none motion-safe:animate-badge-pop"
                            >
                                {cartCount}
                            </span>
                            <span className="sr-only">({cartCount} items)</span>
                        </Link>
                    </nav>
                </div>
            </header>

            <ToastStack />

            <main
                id="main"
                key={url}
                className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8 sm:py-12 motion-safe:animate-fade-rise"
            >
                {children}
            </main>

            <footer className="border-t-2 border-ink bg-paper-deep/50">
                <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                        <div>
                            <p className="font-serif text-xl leading-none">
                                Crate <span className="text-oxide">&</span> Cargo
                            </p>
                            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                                Field goods, packed with care.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleBackToTop}
                            className="cursor-pointer self-start border-2 border-ink bg-paper px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] shadow-hard-sm transition-[translate,box-shadow] hovers:border-oxide hovers:text-oxide active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide"
                        >
                            Back to top
                        </button>
                    </div>
                    <div className="flex flex-col gap-2 border-t border-dashed border-ink/30 pt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft sm:flex-row sm:items-center sm:justify-between">
                        <p>Proof-of-concept storefront — no payments, no email receipts.</p>
                        <p>Manifest · Small runs · Priced plainly</p>
                    </div>
                </div>
            </footer>
        </div>
    );
}
