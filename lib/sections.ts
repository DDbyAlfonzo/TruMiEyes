export type SectionInfo = { id: string; title: string };
export type PhotoGroup<T> = { id: string | null; title: string | null; photos: T[] };

export const MAX_SECTIONS = 30;
export const MAX_SECTION_TITLE = 60;

/** Photos in section order. Ones without a section come last, and empty sections are left out unless asked for. */
export function groupBySection<T extends { sectionId: string | null }>(photos: T[], sections: SectionInfo[], keepEmpty = false): PhotoGroup<T>[] {
  const known = new Set(sections.map((section) => section.id));
  const groups: PhotoGroup<T>[] = sections.map((section) => ({ ...section, photos: photos.filter((photo) => photo.sectionId === section.id) }));
  const rest = photos.filter((photo) => !photo.sectionId || !known.has(photo.sectionId));
  if (rest.length > 0) groups.push({ id: null, title: sections.length > 0 ? "More photos" : null, photos: rest });
  return keepEmpty ? groups : groups.filter((group) => group.photos.length > 0);
}
