export type CoverStyle = "FULL" | "CENTRED" | "SPLIT";
export type CoverLook = { style: CoverStyle; focusX: number; focusY: number };

export const COVER_STYLES: { id: CoverStyle; name: string; about: string }[] = [
  { id: "FULL", name: "Full photo", about: "Name in the corner" },
  { id: "CENTRED", name: "Centred", about: "Name in the middle" },
  { id: "SPLIT", name: "Side by side", about: "Name beside the photo" },
];

export const isCoverStyle = (value: unknown): value is CoverStyle => COVER_STYLES.some((style) => style.id === value);

/** Percentages from the left and top. */
export const isFocus = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;

/** Photos clients can see. */
const SEEN = ["CLIENT_REVIEW", "APPROVED"] as const;

/** Prisma `select` for a gallery's cover: the chosen photo, and the first one to fall back on. */
export const coverSelect = {
  coverFocusX: true,
  coverFocusY: true,
  coverStyle: true,
  coverImage: { select: { id: true, imagePath: true, status: true } },
  images: { where: { status: { in: [...SEEN] } }, orderBy: { uploadedAt: "asc" as const }, take: 1, select: { id: true, imagePath: true } },
};

type CoverPhoto = { id: string; imagePath: string };

/** The chosen cover, unless the studio has since hidden that photo. */
export function coverPhoto(gallery: { coverImage: (CoverPhoto & { status: string }) | null; images: CoverPhoto[] }): CoverPhoto | null {
  const { coverImage, images } = gallery;
  return coverImage && coverImage.status !== "HIDDEN" ? coverImage : (images[0] ?? null);
}
