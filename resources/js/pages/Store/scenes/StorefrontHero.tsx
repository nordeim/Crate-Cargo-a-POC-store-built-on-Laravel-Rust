import { useMounted, useReducedMotion, useScrollProgress } from '../../../hooks/motion';

interface StorefrontHeroProps {
    /** Anchor target of the catalog below (the primary CTA scrolls here). */
    goodsId: string;
    /** The featured product's page link — the secondary CTA. */
    featuredSlug: string;
    featuredName: string;
}

const HERO_ALT = 'A pine crate packed with a notebook, enamel mug, canvas tote, brass clip, socks and brush';

/**
 * The opening scene: a full-viewport navy stage with the crate photograph as
 * a flat inset plate BELOW the headline — two clean, non-overlapping bands.
 * As you scroll, the headline clears and the plate opens toward full bleed
 * (scrubbed through the section's --p variable — one rAF per frame, no React
 * state).
 *
 * Without JavaScript, before hydration, or under prefers-reduced-motion,
 * --p stays at 0 and the scene holds its framed opening composition — the
 * still variant IS the initial frame, so SSR, crawlers and motion-sensitive
 * visitors all see the same honest content.
 */
export default function StorefrontHero({ goodsId, featuredSlug, featuredName }: StorefrontHeroProps) {
    const reduced = useReducedMotion();
    const mounted = useMounted();
    const animated = mounted && !reduced;
    const ref = useScrollProgress<HTMLElement>(animated);

    // The scroll runway exists only for capable clients: SSR, pre-hydration
    // and reduced motion render a single 100svh framed composition.
    return (
        <section
            id="top"
            ref={ref}
            className={`hero-stage relative flex flex-col bg-navy text-bone ${animated ? 'h-[240svh]' : ''}`}
        >
            <div className="sticky top-0 flex h-svh flex-col overflow-hidden">
                <div className="hero-title relative z-10 flex flex-col justify-end px-5 pb-6 pt-24 sm:px-8">
                    <h1 className="font-display text-[clamp(4rem,min(14vw,16svh),11rem)] leading-[0.84] font-black uppercase">
                        Packed <br className="sm:hidden" />
                        to last
                    </h1>
                    <p className="mt-4 max-w-sm text-lg text-bone/85">
                        Six everyday goods in small runs. Priced plainly, built to be used.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center gap-4">
                        <a
                            href={`#${goodsId}`}
                            className="inline-flex min-h-12 items-center bg-sun px-7 font-semibold text-navy transition-colors hovers:bg-bone"
                        >
                            Explore the goods
                        </a>
                        <a
                            href={`/products/${featuredSlug}`}
                            className="inline-flex min-h-12 items-center px-1 text-lg underline-offset-8 hovers:underline"
                        >
                            Meet {featuredName}
                        </a>
                    </div>
                </div>

                <div className="hero-photo relative z-0 mx-5 mb-5 flex-1 overflow-hidden sm:mx-8">
                    <img
                        src="/images/hero.webp"
                        alt={HERO_ALT}
                        fetchPriority="high"
                        className="h-full w-full object-cover"
                    />
                    <p className="hero-caption absolute inset-x-5 bottom-5 font-display text-4xl leading-none font-extrabold uppercase sm:text-6xl">
                        Six goods. <span className="text-sun">One crate.</span>
                    </p>
                </div>
            </div>
        </section>
    );
}
