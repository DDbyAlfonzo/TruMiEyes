import { MAX_PHOTO_LIMIT, PHOTO_LIMIT_ERROR, overLimitMessage, parsePhotoLimit } from "./photoLimit";

export type PickRules = { photoMinimum: number | null; photoLimit: number | null };

/** Reads both numbers from a form. Returns a message when they don't make sense. */
export function parsePickRules(minimum: unknown, limit: unknown): PickRules | string {
  const photoLimit = parsePhotoLimit(limit);
  if (photoLimit === undefined) return PHOTO_LIMIT_ERROR;
  const photoMinimum = parsePhotoLimit(minimum);
  if (photoMinimum === undefined) return `For the fewest photos, enter a whole number from 1 to ${MAX_PHOTO_LIMIT}, or leave it empty.`;
  if (photoMinimum !== null && photoLimit !== null && photoMinimum > photoLimit) return "The fewest photos can't be more than the most.";
  return { photoMinimum, photoLimit };
}

/** "Pick 40 photos", "Pick 20 to 40 photos". Null when there are no rules. */
export function pickRulesText({ photoMinimum, photoLimit }: PickRules) {
  const photos = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;
  if (photoMinimum && photoLimit) return photoMinimum === photoLimit ? `Pick ${photos(photoLimit)}` : `Pick ${photoMinimum} to ${photos(photoLimit)}`;
  if (photoLimit) return `Pick up to ${photos(photoLimit)}`;
  if (photoMinimum) return `Pick at least ${photos(photoMinimum)}`;
  return null;
}

/** Why a selection of this size can't be sent yet, or null when it can. */
export function selectionSizeProblem(count: number, { photoMinimum, photoLimit }: PickRules) {
  if (photoLimit !== null && count > photoLimit) return overLimitMessage(count - photoLimit);
  if (photoMinimum !== null && count < photoMinimum) return `Pick ${photoMinimum - count} more to send your selection.`;
  return null;
}
