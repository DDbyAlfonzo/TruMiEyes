export const MAX_PHOTO_LIMIT = 1000;

/** "40" → 40, "" or null → no limit. Returns undefined when it isn't a whole number in range. */
export function parsePhotoLimit(value: unknown): number | null | undefined {
  if (value === null || value === "" || value === undefined) return null;
  const limit = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isInteger(limit) && limit >= 1 && limit <= MAX_PHOTO_LIMIT ? limit : undefined;
}

export const PHOTO_LIMIT_ERROR = `Enter a whole number from 1 to ${MAX_PHOTO_LIMIT}, or leave it empty for no limit.`;

export const limitReachedMessage = (limit: number) =>
  limit === 1 ? "You can pick 1 photo here. Remove it to choose another." : `You've picked all ${limit} photos. Remove one to add another.`;

export const overLimitMessage = (over: number) => `Remove ${over} ${over === 1 ? "photo" : "photos"} to send your selection.`;
