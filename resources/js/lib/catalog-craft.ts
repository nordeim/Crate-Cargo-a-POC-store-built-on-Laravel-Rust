/**
 * Presentation-only craft details for the seeded catalog: each product's
 * colour field (sampled from its photograph's backdrop), a readable ink for
 * that field, a one-line blurb, and the fact rows shown on the product page.
 *
 * ILLUSTRATIVE CONTENT: the database has no columns for these yet. The colour
 * must pair with `ink` to stay readable — both are defined together below.
 * When the catalog gains real material/dimension data, replace this map with
 * server props.
 */

export interface Craft {
    /** Flat tile backdrop sampled from the product photograph. */
    color: string;
    /** Text colour that stays readable on `color`. */
    ink: string;
    /** One-line sales blurb under the product name. */
    blurb: string;
    /** Label/value rows for the product page's fact list. */
    facts: [label: string, value: string][];
}

const light = '#fbf8f1';

const CRAFT: Record<string, Craft> = {
    'field-notes-no-1': {
        color: '#12707f',
        ink: light,
        blurb: '64 ruled pages, board cover',
        facts: [
            ['Pages', '64, ruled'],
            ['Cover', 'Board'],
            ['Paper', 'Warm white'],
        ],
    },
    'enamel-camp-mug': {
        // Deepened from the sampled #b64619 to clear 4.5:1 against the
        // light ink (axe measured 4.48 on the original).
        color: '#a63d12',
        ink: light,
        blurb: '12 oz, rolled rim',
        facts: [
            ['Capacity', '12 oz'],
            ['Material', 'Enamel'],
            ['Finish', 'Speckled'],
        ],
    },
    'canvas-utility-tote': {
        color: '#f0bd23',
        ink: '#1b1405',
        blurb: 'Heavyweight cotton, wide gusset',
        facts: [
            ['Material', 'Cotton canvas'],
            ['Handles', 'Bar-tacked'],
            ['Base', 'Wide gusset'],
        ],
    },
    'brass-key-clip': {
        color: '#022758',
        ink: light,
        blurb: 'Solid brass, leather loop',
        facts: [
            ['Hardware', 'Solid brass'],
            ['Loop', 'Leather'],
            ['Clasp', 'Snap'],
        ],
    },
    'wool-blend-socks': {
        color: '#1f4a26',
        ink: light,
        blurb: 'Ribbed crew, cushioned',
        facts: [
            ['Cut', 'Ribbed crew'],
            ['Fibre', 'Wool blend'],
            ['Size', 'Fits most'],
        ],
    },
    'desk-brush': {
        color: '#590816',
        ink: light,
        blurb: 'Horsehair and beechwood',
        facts: [
            ['Bristle', 'Horsehair'],
            ['Handle', 'Beechwood'],
            ['Use', 'Desk and bench'],
        ],
    },
};

const FALLBACK: Craft = {
    color: '#0c1530',
    ink: light,
    blurb: 'A considered everyday object.',
    facts: [],
};

/** Craft details for a product slug, with a neutral fallback. */
export function craftFor(slug: string): Craft {
    return CRAFT[slug] ?? FALLBACK;
}
