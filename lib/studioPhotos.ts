import type { CameraPhoto } from "./camera3d";

/** George's own work, from trumieyes.co.za, cropped square. Each has a "-small" version for the loading screen. */
const NAMES = [
  "arch", "bridge", "earring", "field", "forehead", "garden-bride", "half-face", "locomotive", "mirror-suit", "mural-pair", "mustang",
  "newtown", "red-bag", "reflection", "river-gown", "stars", "sunset-kiss", "walk-away", "walking", "waterfall", "shoe",
];

const SEEN_KEY = "trumi:studio-photos";

/** What the photographer says with each picture. */
export const CUES = ["Say cheese!", "Hold that smile", "Chin up a little", "Gorgeous, one more", "Look this way", "Now a silly one", "That's the one!"];

const readSeen = (): string[] => {
  try {
    const seen = JSON.parse(window.localStorage.getItem(SEEN_KEY) || "[]");
    return Array.isArray(seen) ? seen : [];
  } catch {
    // Storage unavailable, so it's just random.
    return [];
  }
};

/**
 * Deals photos in a random order, for as long as you keep asking. Every photo comes up before any comes back, and that
 * carries on between visits, so nobody sees the same few twice in a row. Browser only.
 */
export function studioDeck() {
  let deck: string[] = [];
  return () => {
    const seen = readSeen();
    if (deck.length === 0) deck = NAMES.map((name) => ({ name, order: Math.random() })).sort((a, b) => a.order - b.order).map(({ name }) => name);
    // `seen` has the latest first. With everything seen, the longest ago goes next.
    const unseen = deck.find((name) => !seen.includes(name));
    const name = unseen ?? deck.reduce((oldest, item) => (seen.indexOf(item) > seen.indexOf(oldest) ? item : oldest));
    deck = deck.filter((item) => item !== name);
    try {
      // A few places are left open, so the next round isn't in the same order as this one.
      window.localStorage.setItem(SEEN_KEY, JSON.stringify([name, ...seen.filter((item) => item !== name)].slice(0, NAMES.length - 7)));
    } catch {
      // ignore
    }
    return name;
  };
}

export const studioPhoto = (name: string): CameraPhoto => ({ src: `/studio/${name}.webp` });
export const studioPhotoSmall = (name: string) => `/studio/${name}-small.webp`;
