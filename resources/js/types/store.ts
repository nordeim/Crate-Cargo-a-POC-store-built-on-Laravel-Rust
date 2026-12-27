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
}

/** The whole cart shared with every page: header, drawer and checkout read it. */
export interface SharedCart {
    count: number;
    subtotal: number;
    items: CartItem[];
}

export interface Order {
    id: number;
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
    cartCount?: number;
    cart?: SharedCart;
    [key: string]: unknown;
}

/** The highest quantity any line may hold. Mirrors the backend cap. */
export const MAX_PER_LINE = 99;
