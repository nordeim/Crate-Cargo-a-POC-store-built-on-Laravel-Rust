interface CartThumbProps {
    /** Product image path, or null when the catalog has no photograph. */
    src: string | null;
}

/**
 * A cart line's thumbnail. Never an empty URL: a missing photograph renders
 * the navy hatch placeholder instead (an empty `src` loads the current page
 * as a broken image in some browsers).
 */
export default function CartThumb({ src }: CartThumbProps) {
    if (src === null) {
        return <div aria-hidden="true" className="texture-hatch size-24 shrink-0" />;
    }

    return <img src={src} alt="" loading="lazy" className="size-24 shrink-0 bg-bone-deep object-cover" />;
}
