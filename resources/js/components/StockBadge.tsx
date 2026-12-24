/** Low-stock threshold: at or below this, the badge turns to oxide. */
const LOW_STOCK_THRESHOLD = 5;

/**
 * Tiered stock indicator — sold out in solid oxide, low stock in oxide
 * outline, everything else quiet forest.
 */
export default function StockBadge({ stock }: { stock: number }) {
    if (stock === 0) {
        return (
            <span className="border border-oxide bg-oxide px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-paper">
                Sold out
            </span>
        );
    }

    const low = stock <= LOW_STOCK_THRESHOLD;

    return (
        <span
            className={
                'border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ' +
                (low ? 'border-oxide bg-paper text-oxide' : 'border-forest bg-paper text-forest')
            }
        >
            {low ? `Only ${stock} left` : `In stock · ${stock}`}
        </span>
    );
}
