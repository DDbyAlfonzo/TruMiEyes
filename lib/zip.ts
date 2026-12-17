export type ZipFile = { id: string; name: string; url: string; bytes: number | null };

const MB = 1024 * 1024;
/** Phones and Safari hold a zip in memory while it's made, so big galleries are split. */
export const SMALL_PART = 300 * MB;
/** Where the browser writes straight to disk. Under 4 GB, the most a plain zip can hold. */
export const BIG_PART = 3500 * MB;
const USUAL_SIZE = 10 * MB;

export const sizeOf = (files: ZipFile[]) => files.reduce((total, file) => total + (file.bytes ?? USUAL_SIZE), 0);

export function splitIntoParts(files: ZipFile[], limit: number) {
  const parts: ZipFile[][] = [];
  let size = Infinity;
  for (const file of files) {
    const bytes = file.bytes ?? USUAL_SIZE;
    if (size + bytes > limit) {
      parts.push([]);
      size = 0;
    }
    parts[parts.length - 1].push(file);
    size += bytes;
  }
  return parts;
}

/** Cameras restart their numbering, so two photos can share a name. The second becomes "DSC_0001 (2).jpg". */
export function uniqueNames(names: string[]) {
  const taken = new Set<string>();
  return names.map((name) => {
    const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_") || "photo.jpg";
    const dot = safe.lastIndexOf(".");
    const [stem, extension] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, ""];
    let result = safe;
    for (let i = 2; taken.has(result.toLowerCase()); i += 1) result = `${stem} (${i})${extension}`;
    taken.add(result.toLowerCase());
    return result;
  });
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a zip one file at a time. Photos are already compressed, so they're stored as they are, byte for byte.
 * Write `add(...)` then the file itself, for each file, and `end()` last.
 */
export function createZip(now = new Date()) {
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const entries: Uint8Array[] = [];
  let offset = 0;

  const record = (signature: number, length: number, name: Uint8Array, write: (view: DataView) => void) => {
    const bytes = new Uint8Array(length + name.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, signature, true);
    write(view);
    bytes.set(name, length);
    return bytes;
  };
  /** The fields both kinds of header share. 0x0800 marks the name as UTF-8. */
  const shared = (view: DataView, at: number, crc: number, size: number, nameLength: number) => {
    view.setUint16(at, 20, true);
    view.setUint16(at + 2, 0x0800, true);
    view.setUint16(at + 6, time, true);
    view.setUint16(at + 8, date, true);
    view.setUint32(at + 10, crc, true);
    view.setUint32(at + 14, size, true);
    view.setUint32(at + 18, size, true);
    view.setUint16(at + 22, nameLength, true);
  };

  return {
    add(filename: string, data: Uint8Array) {
      const name = new TextEncoder().encode(filename);
      const crc = crc32(data);
      const start = offset;
      const header = record(0x04034b50, 30, name, (view) => shared(view, 4, crc, data.length, name.length));
      entries.push(
        record(0x02014b50, 46, name, (view) => {
          view.setUint16(4, 20, true);
          shared(view, 6, crc, data.length, name.length);
          view.setUint32(42, start, true);
        }),
      );
      offset += header.length + data.length;
      return header;
    },
    end() {
      const size = entries.reduce((total, entry) => total + entry.length, 0);
      const end = record(0x06054b50, 22, new Uint8Array(), (view) => {
        view.setUint16(8, entries.length, true);
        view.setUint16(10, entries.length, true);
        view.setUint32(12, size, true);
        view.setUint32(16, offset, true);
      });
      return [...entries, end];
    },
  };
}
