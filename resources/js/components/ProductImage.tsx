interface ProductImageProps {
    /** Product image path, or null when the catalog has no photograph. */
    src: string | null;
    alt: string;
    /** Aspect ratio class for the tile, e.g. "aspect-square". */
    ratio?: string;
}

/**
 * A product photograph with a navy hatch placeholder when the catalog row
 * carries no image. Never a layout shift: the ratio class reserves the box.
 */
export default function ProductImage({ src, alt, ratio = 'aspect-square' }: ProductImageProps) {
    if (src === null) {
        return <div aria-hidden="true" className={`texture-hatch w-full ${ratio}`} />;
    }

    return <img src={src} alt={alt} loading="lazy" className={`w-full object-cover ${ratio}`} />;
}
