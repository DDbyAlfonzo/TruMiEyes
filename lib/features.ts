/**
 * Booklets (photo-book layouts) are switched off. Nothing is deleted: existing booklets stay in the
 * database, and setting NEXT_PUBLIC_BOOKLETS_ENABLED=true brings the feature back everywhere.
 */
export const BOOKLETS_ENABLED = process.env.NEXT_PUBLIC_BOOKLETS_ENABLED === "true";

/**
 * Colour labels for the studio ("Must print", "Retouch", "Black & white") are switched off for now.
 * Labels already given stay in the database; NEXT_PUBLIC_LABELS_ENABLED=true brings them back.
 */
export const LABELS_ENABLED = process.env.NEXT_PUBLIC_LABELS_ENABLED === "true";
