import { formatMoney } from '../lib/money';

/** Cosmetic threshold — the POC collects no payment, this is brand flavor. */
const FREE_SHIPPING_CENTS = 5_000;

/**
 * Progress meter nudging the shopper toward the free-shipping line. Purely
 * presentational — the store charges nothing in any case.
 */
export default function FreeShippingMeter({ subtotal }: { subtotal: number }) {
    const remaining = Math.max(FREE_SHIPPING_CENTS - subtotal, 0);
    const progress = Math.min(subtotal / FREE_SHIPPING_CENTS, 1);
    const unlocked = remaining === 0;

    return (
        <div className="border-2 border-ink bg-paper p-4">
            <div className="flex items-baseline justify-between gap-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">Shipping</p>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em]">
                    {unlocked ? (
                        <span className="font-semibold text-forest">Free — unlocked</span>
                    ) : (
                        `${formatMoney(remaining)} to free`
                    )}
                </p>
            </div>
            <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={FREE_SHIPPING_CENTS}
                aria-valuenow={Math.min(subtotal, FREE_SHIPPING_CENTS)}
                aria-label="Progress toward free shipping"
                className="mt-3 h-2 border border-ink bg-kraft"
            >
                <div
                    className="h-full bg-forest transition-[width] duration-500 motion-reduced:transition-none"
                    style={{ width: `${progress * 100}%` }}
                />
            </div>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
                {unlocked
                    ? 'This crate ships free — packed with care.'
                    : `Orders over ${formatMoney(FREE_SHIPPING_CENTS)} ship free.`}
            </p>
        </div>
    );
}
