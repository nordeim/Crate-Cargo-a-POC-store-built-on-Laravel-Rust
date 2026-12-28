import { Link } from '@inertiajs/react';

import { useMounted, useReducedMotion, useSeen } from '../../../hooks/motion';

/**
 * The quiet ending: a large sign-off, the honest demo note, and real
 * navigation — goods, account, and where the code lives. No invented
 * policies, no fake testimonials, no newsletter.
 */
export default function Closing() {
    const reduced = useReducedMotion();
    const mounted = useMounted();
    const [ref, seen] = useSeen<HTMLDivElement>();
    const settled = !mounted || reduced || seen;

    return (
        <section aria-labelledby="close-title" className="bg-navy px-5 py-20 text-bone sm:py-28">
            <div
                ref={ref}
                className={`mx-auto max-w-5xl transition-[opacity,translate] duration-700 ease-glide ${
                    settled ? 'opacity-100' : 'translate-y-10 opacity-0'
                }`}
            >
                <h2 id="close-title" className="font-display text-5xl leading-[0.86] font-black uppercase sm:text-8xl">
                    Good goods. <span className="text-sun">Plain prices.</span>
                </h2>
                <p className="mt-5 max-w-lg text-lg text-bone/80">
                    A demo store — no payments are processed and no goods are shipped. Everything you just used is real
                    code: a database cart, a transactional checkout, live stock.
                </p>

                <nav aria-label="Where to go next" className="mt-10 flex flex-wrap gap-3">
                    <Link href="/" className="min-h-12 bg-sun px-6 py-3 font-semibold text-navy hovers:bg-bone">
                        Shop the goods
                    </Link>
                    <Link href="/orders" className="min-h-12 px-6 py-3 underline-offset-8 hovers:underline">
                        Your orders
                    </Link>
                    <a
                        href="https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust"
                        className="min-h-12 px-6 py-3 underline-offset-8 hovers:underline"
                    >
                        The source
                    </a>
                </nav>
            </div>
        </section>
    );
}
