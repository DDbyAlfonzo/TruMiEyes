/** DEMO ONLY: a minimal uncompressed zip, standing in for the one Cloudinary builds in the real app. */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const crc32 = (data: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const record = (size: number, values: [offset: number, bytes: 2 | 4, value: number][]) => {
  const view = new DataView(new ArrayBuffer(size));
  values.forEach(([offset, bytes, value]) => (bytes === 2 ? view.setUint16(offset, value, true) : view.setUint32(offset, value, true)));
  return view.buffer as ArrayBuffer;
};

export async function zipFiles(files: { name: string; url: string }[]) {
  const parts: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0;
  let directorySize = 0;
  for (const file of files) {
    const data = await (await fetch(file.url)).arrayBuffer();
    const crc = crc32(new Uint8Array(data));
    const name = new TextEncoder().encode(file.name);
    const size = data.byteLength;
    parts.push(record(30, [[0, 4, 0x04034b50], [4, 2, 20], [6, 2, 0x800], [12, 2, 0x21], [14, 4, crc], [18, 4, size], [22, 4, size], [26, 2, name.length]]), name, data);
    directory.push(
      record(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x800], [14, 2, 0x21], [16, 4, crc], [20, 4, size], [24, 4, size], [28, 2, name.length], [42, 4, offset]]),
      name,
    );
    offset += 30 + name.length + size;
    directorySize += 46 + name.length;
  }
  const end = record(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, directorySize], [16, 4, offset]]);
  return URL.createObjectURL(new Blob([...parts, ...directory, end], { type: "application/zip" }));
}
