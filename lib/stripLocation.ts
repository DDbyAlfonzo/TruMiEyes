/**
 * Removes where a JPEG was taken (GPS in its EXIF, and location in its XMP) without touching the picture
 * or any other details. Bytes are blanked in place, so nothing moves and the file stays valid.
 * Answers true when there was location to remove. Other formats are left as they are.
 */
export function removeLocation(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let removed = false;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    // Start of the picture itself, or the end: no metadata after this.
    if (marker === 0xda || marker === 0xd9) break;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const start = at + 4;
    const end = Math.min(at + 2 + length, bytes.length);
    if (marker === 0xe1) {
      if (startsWith(bytes, start, "Exif\0\0")) removed = wipeGps(bytes, start + 6, end) || removed;
      else if (startsWith(bytes, start, XMP) && includes(bytes, start, end, "GPSLatitude")) {
        // An empty packet is still valid XMP.
        bytes.fill(0x20, start + XMP.length, end);
        removed = true;
      }
    }
    at = at + 2 + length;
  }
  return removed;
}

const XMP = "http://ns.adobe.com/xap/1.0/\0";
const GPS_POINTER = 0x8825;
/** Bytes per value for each EXIF type. */
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

function startsWith(bytes: Uint8Array, at: number, text: string) {
  for (let i = 0; i < text.length; i += 1) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
}

function includes(bytes: Uint8Array, from: number, to: number, text: string) {
  for (let i = from; i + text.length <= to; i += 1) if (startsWith(bytes, i, text)) return true;
  return false;
}

function wipeGps(bytes: Uint8Array, tiff: number, end: number) {
  const little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
  if (!little && !(bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d)) return false;
  const fits = (at: number, size: number) => at >= tiff && at + size <= end;
  const read16 = (at: number) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]);
  const read32 = (at: number) =>
    (little ? bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24) : (bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

  if (!fits(tiff, 8)) return false;
  const first = tiff + read32(tiff + 4);
  if (!fits(first, 2)) return false;
  const entries = read16(first);
  for (let i = 0; i < entries; i += 1) {
    const entry = first + 2 + i * 12;
    if (!fits(entry, 12) || read16(entry) !== GPS_POINTER) continue;
    const gps = tiff + read32(entry + 8);
    if (!fits(gps, 2)) return false;
    const count = read16(gps);
    if (count === 0) return false;
    for (let j = 0; j < count; j += 1) {
      const field = gps + 2 + j * 12;
      if (!fits(field, 12)) break;
      const size = (TYPE_SIZE[read16(field + 2)] ?? 1) * read32(field + 4);
      if (size > 4) {
        const value = tiff + read32(field + 8);
        if (fits(value, size)) bytes.fill(0, value, value + size);
      }
      bytes.fill(0, field, field + 12);
    }
    // No entries and no next directory: an empty, valid GPS section.
    bytes[gps] = 0;
    bytes[gps + 1] = 0;
    const next = gps + 2 + count * 12;
    if (fits(next, 4)) bytes.fill(0, next, next + 4);
    return true;
  }
  return false;
}

/** The same photo without where it was taken. Files that can't carry it, or don't, come back as they were. */
export async function withoutLocation(file: File): Promise<File> {
  if (!/\.jpe?g$/i.test(file.name) && file.type !== "image/jpeg") return file;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!removeLocation(bytes)) return file;
  return new File([bytes as BlobPart], file.name, { type: file.type || "image/jpeg", lastModified: file.lastModified });
}
