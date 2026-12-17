import type { CameraPhoto } from "./camera3d";

/** George's own work, from trumieyes.co.za, cropped square. Each has a "-small" version for the loading screen. */
const NAMES = [
  "arch", "bridge", "earring", "field", "forehead", "garden-bride", "half-face", "locomotive", "mirror-suit", "mural-pair", "mustang",
  "newtown", "red-bag", "reflection", "river-gown", "stars", "sunset-kiss", "walk-away", "walking", "waterfall", "shoe",
];

const SEEN_KEY = "trumi:studio-photos";

/** A different few each time, starting with ones this browser hasn't just shown. Browser only: the order is random. */
export function pickStudioPhotos(count: number): string[] {
  let seen: string[] = [];
  try {
    seen = JSON.parse(window.localStorage.getItem(SEEN_KEY) || "[]");
    if (!Array.isArray(seen)) seen = [];
  } catch {
    // Storage unavailable, so it's just random.
  }
  const shuffled = NAMES.map((name) => ({ name, order: Math.random() + (seen.includes(name) ? 1 : 0) }))
    .sort((a, b) => a.order - b.order)
    .map(({ name }) => name);
  const picked = shuffled.slice(0, count);
  try {
    const recent = [...picked, ...seen.filter((name) => !picked.includes(name))].slice(0, NAMES.length - count);
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(recent));
  } catch {
    // ignore
  }
  return picked;
}

export const studioPhoto = (name: string): CameraPhoto => ({ src: `/studio/${name}.webp` });
export const studioPhotoSmall = (name: string) => `/studio/${name}-small.webp`;
