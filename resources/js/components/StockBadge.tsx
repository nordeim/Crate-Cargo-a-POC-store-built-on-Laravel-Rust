interface StockBadgeProps {
    stock: number;
    /** Tile accent class; scarcity chips sit on the tile's own ink colour. */
    className?: string;
}

/**
 * Honest availability copy: only stock states the domain actually has.
 * "Sold out" overlays the photograph; scarcity notes sit beside the price
 * and inherit the tile's ink colour.
 */
export default function StockBadge({ stock, className = '' }: StockBadgeProps) {
    if (stock === 0) {
        return (
            <span className={`absolute top-4 left-4 bg-bone px-3 py-1 text-sm font-semibold text-navy ${className}`}>
                Sold out
            </span>
        );
    }

    if (stock <= 5) {
        return <span className={`text-sm font-semibold ${className}`}>Only {stock} left</span>;
    }

    return null;
}

/** The availability sentence for the product page. */
export function stockLine(stock: number): string {
    if (stock === 0) return 'Not available right now.';
    if (stock <= 5) return `Only ${stock} left.`;
    return 'In stock.';
}
