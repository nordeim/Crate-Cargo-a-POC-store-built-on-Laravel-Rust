/**
 * Client-side "undo" hand-off for cart removals.
 *
 * The remove endpoint gives no feedback and cannot restore a quantity in one
 * request, so the cart stashes the removed line here right before submitting.
 * ToastStack consumes it after the removal visit lands and offers a one-click
 * restore (re-add, then set the previous quantity via the update endpoint).
 */
export interface UndoPayload {
    productId: number;
    quantity: number;
    name: string;
}

const UNDO_KEY = 'crate:undo';

export function stashUndo(payload: UndoPayload): void {
    try {
        window.sessionStorage.setItem(UNDO_KEY, JSON.stringify(payload));
    } catch {
        // Session storage unavailable — undo is a nicety, never a requirement.
    }
}

function isUndoPayload(value: unknown): value is UndoPayload {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const { productId, quantity, name } = value as Record<string, unknown>;

    return (
        typeof productId === 'number' &&
        typeof quantity === 'number' &&
        typeof name === 'string' &&
        productId > 0 &&
        quantity > 0
    );
}

export function takeUndo(): UndoPayload | null {
    try {
        const raw = window.sessionStorage.getItem(UNDO_KEY);
        if (raw === null) {
            return null;
        }

        window.sessionStorage.removeItem(UNDO_KEY);

        const parsed: unknown = JSON.parse(raw);

        return isUndoPayload(parsed) ? parsed : null;
    } catch {
        return null;
    }
}
