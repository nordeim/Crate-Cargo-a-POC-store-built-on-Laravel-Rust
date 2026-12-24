import type { Product } from '../types/store';

interface ProductImageProps {
    product: Product;
    /** Accessible label for the placeholder variant. */
    label?: string;
}

/**
 * Catalog imagery: the seeded webp when present, otherwise a kraft-striped
 * placeholder with the item's initial — the storefront's "no image" stamp.
 */
export default function ProductImage({ product, label }: ProductImageProps) {
    if (product.image_url) {
        return (
            <img
                src={product.image_url}
                alt={product.name}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
            />
        );
    }

    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[repeating-linear-gradient(135deg,var(--color-kraft)_0,var(--color-kraft)_14px,var(--color-paper-deep)_14px,var(--color-paper-deep)_28px)] text-ink-soft">
            <span aria-hidden="true" className="font-serif text-5xl leading-none">
                {product.name.charAt(0)}
            </span>
            <span className="border border-ink/50 bg-paper px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.2em]">
                {label ?? 'No image'}
            </span>
        </div>
    );
}
