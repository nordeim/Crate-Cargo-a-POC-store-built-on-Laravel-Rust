const usd = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
});

/** Format integer cents as a USD amount, e.g. 1800 -> "$18.00". */
export function formatMoney(cents: number): string {
    return usd.format(cents / 100);
}

/** Short alias used across the storefront. */
export const money = formatMoney;
