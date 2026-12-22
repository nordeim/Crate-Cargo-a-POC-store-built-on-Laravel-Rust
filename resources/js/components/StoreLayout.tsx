import { Link, usePage } from '@inertiajs/react';
import { useState, type ReactNode } from 'react';

import type { SharedProps } from '../types/store';

interface StoreLayoutProps {
    children: ReactNode;
}

interface FlashBannerProps {
    kind: 'toast' | 'error';
    message: string;
}

function FlashBanner({ kind, message }: FlashBannerProps) {
    const [visible, setVisible] = useState(true);

    if (!visible) {
        return null;
    }

    const isError = kind === 'error';

    return (
        <div
            role={isError ? 'alert' : 'status'}
            className={
                isError
                    ? 'flex items-start gap-4 border-2 border-crimson bg-crimson px-4 py-3 text-paper'
                    : 'flex items-start gap-4 border-2 border-forest bg-paper px-4 py-3 text-ink'
            }
        >
            <p className="pt-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em]">
                {isError ? 'Attention' : 'Noted'}
            </p>
            <p className="flex-1 text-sm leading-relaxed">{message}</p>
            <button
                type="button"
                onClick={() => setVisible(false)}
                aria-label="Dismiss notification"
                className={
                    isError
                        ? 'cursor-pointer border border-paper/60 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] hover:bg-paper hover:text-crimson focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper'
                        : 'cursor-pointer border border-ink/50 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] hover:border-ink hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxide'
                }
            >
                Dismiss
            </button>
        </div>
    );
}

export default function StoreLayout({ children }: StoreLayoutProps) {
    const { flash, props } = usePage<SharedProps>();
    const toast = typeof flash.toast === 'string' ? flash.toast : null;
    const error = typeof flash.error === 'string' ? flash.error : null;
    const cartCount = typeof props.cartCount === 'number' ? props.cartCount : 0;

    return (
        <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
            <a
                href="#main"
                className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:border-2 focus:border-ink focus:bg-paper focus:px-3 focus:py-2 focus:font-mono focus:text-xs focus:uppercase focus:tracking-[0.16em]"
            >
                Skip to content
            </a>

            <header className="border-b-2 border-ink bg-paper">
                <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
                    <Link
                        href="/"
                        className="flex items-baseline gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oxide"
                    >
                        <span className="font-serif text-[1.65rem] leading-none tracking-tight sm:text-3xl">
                            Crate &amp; Cargo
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
                            className="border-b border-transparent pb-0.5 hover:border-ink hover:text-oxide focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oxide"
                        >
                            Catalog
                        </Link>
                        <Link
                            href="/cart"
                            className="inline-flex items-center gap-1.5 border-b border-transparent pb-0.5 hover:border-ink hover:text-oxide focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oxide"
                        >
                            Cart
                            <span
                                aria-hidden="true"
                                className="inline-flex min-w-5 justify-center border border-ink px-1 py-0.5 text-[10px] leading-none"
                            >
                                {cartCount}
                            </span>
                            <span className="sr-only">({cartCount} items)</span>
                        </Link>
                    </nav>
                </div>
            </header>

            <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 pt-5 empty:hidden sm:px-8">
                {error && <FlashBanner key={`error:${error}`} kind="error" message={error} />}
                {toast && <FlashBanner key={`toast:${toast}`} kind="toast" message={toast} />}
            </div>

            <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8 sm:py-12">
                {children}
            </main>

            <footer className="border-t border-ink/20">
                <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-5 py-6 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft sm:flex-row sm:items-center sm:justify-between sm:px-8">
                    <p>Crate &amp; Cargo — field goods, packed with care.</p>
                    <p>Proof-of-concept storefront</p>
                </div>
            </footer>
        </div>
    );
}
