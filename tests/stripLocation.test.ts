import { test } from "node:test";
import assert from "node:assert/strict";
import { removeLocation } from "../lib/stripLocation";

/** A tiny JPEG header: EXIF with a camera make and a GPS latitude, then the picture data. */
function photo({ bigEndian = false } = {}) {
  const tiff: number[] = [];
  const u16 = (n: number) => (bigEndian ? [n >> 8, n & 255] : [n & 255, n >> 8]);
  const u32 = (n: number) => (bigEndian ? [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255] : [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]);
  tiff.push(...(bigEndian ? [0x4d, 0x4d] : [0x49, 0x49]), ...u16(42), ...u32(8));
  // IFD0 at 8: Make ("Nikon\0", 6 bytes at 38) and the GPS pointer (GPS IFD at 44).
  tiff.push(...u16(2));
  tiff.push(...u16(0x010f), ...u16(2), ...u32(6), ...u32(38));
  tiff.push(...u16(0x8825), ...u16(4), ...u32(1), ...u32(44));
  tiff.push(...u32(0));
  tiff.push(..."Nikon\0".split("").map((c) => c.charCodeAt(0)));
  // GPS IFD at 44: latitude ref "S", latitude as 3 rationals (24 bytes at 74).
  tiff.push(...u16(2));
  tiff.push(...u16(0x0001), ...u16(2), ...u32(2), ..."S\0\0\0".split("").map((c) => c.charCodeAt(0)));
  tiff.push(...u16(0x0002), ...u16(5), ...u32(3), ...u32(74));
  tiff.push(...u32(0));
  for (const n of [26, 1, 12, 1, 3456, 100]) tiff.push(...u32(n));
  const app1 = [..."Exif\0\0".split("").map((c) => c.charCodeAt(0)), ...tiff];
  const length = app1.length + 2;
  return { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255, ...app1, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]), tiffAt: 12 };
}

for (const bigEndian of [false, true]) {
  test(`removes GPS but keeps the camera details and picture (${bigEndian ? "big" : "little"}-endian)`, () => {
    const { bytes, tiffAt } = photo({ bigEndian });
    const before = bytes.slice();
    assert.equal(removeLocation(bytes), true);
    assert.equal(bytes.length, before.length);
    assert.deepEqual([...bytes.slice(tiffAt + 74, tiffAt + 98)], new Array(24).fill(0), "latitude is gone");
    assert.deepEqual([...bytes.slice(tiffAt + 44, tiffAt + 46)], [0, 0], "GPS section is empty");
    assert.equal(new TextDecoder().decode(bytes.slice(tiffAt + 38, tiffAt + 43)), "Nikon", "camera make is kept");
    assert.deepEqual([...bytes.slice(-8)], [...before.slice(-8)], "picture data is untouched");
    assert.equal(removeLocation(bytes), false, "nothing left to remove");
  });
}

test("leaves photos without location, and other formats, as they are", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  assert.equal(removeLocation(png), false);
  const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9]);
  assert.equal(removeLocation(plain), false);
  assert.deepEqual([...plain], [0xff, 0xd8, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9]);
});

test("blanks XMP that holds a location", () => {
  const xmp = "http://ns.adobe.com/xap/1.0/\0<x exif:GPSLatitude='26,12S'/>";
  const body = xmp.split("").map((c) => c.charCodeAt(0));
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body, 0xff, 0xd9]);
  assert.equal(removeLocation(bytes), true);
  assert.ok(!new TextDecoder().decode(bytes).includes("GPSLatitude"));
});
