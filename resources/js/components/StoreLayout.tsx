import { Link, router, usePage } from '@inertiajs/react';
import { type ReactNode, useState } from 'react';

import CrateDrawer from './CrateDrawer';
import ToastStack from './ToastStack';
import type { SharedCart, SharedProps, User } from '../types/store';

interface StoreLayoutProps {
    children: ReactNode;
}

function readCart(props: SharedProps): SharedCart {
    if (props.cart && typeof props.cart === 'object') {
        return props.cart as SharedCart;
    }

    return { count: 0, subtotal: 0, items: [] };
}

/**
 * The persistent shell: header, footer, cart drawer and toast host. Assigned
 * to every page via `Page.layout` so it stays mounted across navigation —
 * toasts and undo state survive page changes.
 */
export default function StoreLayout({ children }: StoreLayoutProps) {
    const { url, props } = usePage<SharedProps>();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const cart = readCart(props);
    const user = (props.user ?? null) as User | null;

    const signOut = () => {
        router.post('/logout', {}, { preserveScroll: false });
    };

    const openDrawer = () => setDrawerOpen(true);

    return (
        <div className="flex min-h-dvh flex-col bg-bone font-sans text-navy">
            <a
                href="#main"
                className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-sun focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy"
            >
                Skip to content
            </a>

            <header className="sticky top-0 z-40 bg-navy text-bone">
                <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-2 px-4 sm:px-8">
                    <Link
                        href="/"
                        className="font-display text-xl leading-none font-black tracking-wide uppercase whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sun sm:text-3xl"
                    >
                        Crate <span className="text-sun">&</span> Cargo
                    </Link>
                    <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-6">
                        {user === null ? (
                            <Link
                                href="/login"
                                aria-current={url === '/login' ? 'page' : undefined}
                                className="py-2 text-sm underline-offset-8 hovers:underline aria-[current=page]:underline sm:text-base"
                            >
                                Sign in
                            </Link>
                        ) : (
                            <>
                                <Link
                                    href="/orders"
                                    aria-current={url === '/orders' ? 'page' : undefined}
                                    className="py-2 text-sm underline-offset-8 hovers:underline aria-[current=page]:underline sm:text-base"
                                >
                                    Orders
                                </Link>
                                <button
                                    type="button"
                                    onClick={signOut}
                                    className="py-2 text-sm underline-offset-8 hovers:underline sm:text-base"
                                >
                                    Sign out
                                </button>
                            </>
                        )}
                        <Link
                            href="/cart"
                            aria-current={url === '/cart' ? 'page' : undefined}
                            className="hidden py-2 underline-offset-8 hovers:underline aria-[current=page]:underline sm:block"
                        >
                            Full crate
                        </Link>
                        <button
                            type="button"
                            onClick={openDrawer}
                            aria-label={`Open your crate, ${cart.count} ${cart.count === 1 ? 'item' : 'items'}`}
                            className="min-h-10 rounded-none bg-bone px-3 py-2 text-sm font-semibold whitespace-nowrap text-navy transition-colors hovers:bg-sun sm:px-4"
                        >
                            Crate <span className="tabular-nums">({cart.count})</span>
                        </button>
                    </nav>
                </div>
            </header>

            <main id="main" className="flex flex-1 flex-col">
                {children}
            </main>

            <footer className="mt-10 bg-navy px-5 py-8 text-center text-sm text-bone/80">
                <p>A demo store — no payments are processed and no goods are shipped. Built on Laravel for Rust.</p>
            </footer>

            {/* The drawer mounts on every page: the header's Crate button
                opens it everywhere, and no page leaves it half-armed. */}
            <CrateDrawer open={drawerOpen} cart={cart} onClose={() => setDrawerOpen(false)} />

            <ToastStack onViewCrate={openDrawer} />
        </div>
    );
}
