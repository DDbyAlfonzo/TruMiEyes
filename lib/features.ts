/**
 * Booklets (photo-book layouts) are switched off. Nothing is deleted: existing booklets stay in the
 * database, and setting NEXT_PUBLIC_BOOKLETS_ENABLED=true brings the feature back everywhere.
 */
export const BOOKLETS_ENABLED = process.env.NEXT_PUBLIC_BOOKLETS_ENABLED === "true";
