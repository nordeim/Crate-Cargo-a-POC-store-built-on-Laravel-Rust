export interface Product {
    id: number;
    name: string;
    slug: string;
    description: string;
    price_cents: number;
    stock: number;
    image_url: string | null;
    created_at: string;
    updated_at: string;
}

/** A cart line resolved against the live product row for display. */
export interface CartItem {
    product_id: number;
    name: string;
    slug: string;
    price_cents: number;
    image_url: string | null;
    stock: number;
    quantity: number;
    line_total_cents: number;
    /** The quantity sits above the live stock (it dropped after the line was filled). */
    over_stock: boolean;
}

/** The whole cart shared with every page: header, drawer and checkout read it. */
export interface SharedCart {
    count: number;
    subtotal: number;
    items: CartItem[];
}

export interface Order {
    id: number;
    /** Owning account when placed signed in; guest orders are null. */
    user_id: number | null;
    customer_name: string;
    customer_email: string;
    total_cents: number;
    status: string;
    created_at: string;
    updated_at: string;
}

export interface OrderItem {
    id: number;
    order_id: number;
    product_id: number | null;
    product_name: string;
    unit_price_cents: number;
    quantity: number;
    line_total_cents: number;
    created_at: string;
    updated_at: string;
}

/** Flash values arrive as `unknown` on `usePage().flash`; narrow before rendering. */
export interface FlashMessages {
    toast?: string;
    error?: string;
}

/** Props shared on every Inertia page by `HandleInertiaRequests`. */
export interface SharedProps {
    name: string;
    user?: User | null;
    cart?: SharedCart;
    /** Server-issued checkout retry key (checkout page only). */
    checkout_key?: string;
    /** Initial catalog filters parsed from the URL (catalog page only). */
    filters?: CatalogFilters;
    [key: string]: unknown;
}

/** The catalog URL's filter state, as parsed server-side for SSR. */
export interface CatalogFilters {
    query: string;
    sort: 'featured' | 'low' | 'high';
    inStock: boolean;
}

/** The highest quantity any line may hold. Mirrors the backend cap. */
export const MAX_PER_LINE = 99;

/** The signed-in account, shared with every page. Credentials never
 * serialize: the Rust model skips the password hash and remember token. */
export interface User {
    id: number;
    name: string;
    email: string;
    email_verified_at: string | null;
    created_at: string;
    updated_at: string;
}

/** One row of the signed-in order history. */
export interface OrderSummary {
    id: number;
    total_cents: number;
    status: string;
    units: number;
    created_at: string;
}
