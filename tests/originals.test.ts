import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { isOwnOriginal, presign } from "../lib/originals";
import { removalDate, waitingFor } from "../lib/removal";
import { daysUntil } from "../lib/dueDate";
import { checkPhotoFile, MAX_ORIGINAL_MB } from "../lib/uploadRules";
import { crc32, createZip, splitIntoParts, uniqueNames } from "../lib/zip";

const config = { endpoint: "https://acc.r2.cloudflarestorage.com", bucket: "photos", accessKeyId: "id", secretAccessKey: "secret" };

test("signed links cover one file, expire, and never contain the secret", () => {
  const url = new URL(presign(config, "GET", "originals/p1/a b/Zoë (1).jpg", 600, { "response-content-disposition": "attachment" }, new Date("2026-12-18T08:00:00.123Z")));
  assert.equal(url.pathname, "/photos/originals/p1/a%20b/Zo%C3%AB%20%281%29.jpg");
  assert.equal(url.searchParams.get("X-Amz-Date"), "20261218T080000Z");
  assert.equal(url.searchParams.get("X-Amz-Expires"), "600");
  assert.match(url.searchParams.get("X-Amz-Signature") ?? "", /^[0-9a-f]{64}$/);
  assert.ok(!url.href.includes("secret"));
  assert.notEqual(presign(config, "PUT", "a", 600, {}, new Date(0)), presign(config, "GET", "a", 600, {}, new Date(0)));
});

test("links are signed the way Amazon's own library signs them", () => {
  const link = presign({ ...config, accessKeyId: "AKID", secretAccessKey: "s3cr/et+K" }, "GET", "originals/p1/x/a b.jpg", 600, { "response-content-disposition": `attachment; filename="Zo_ 1.jpg"; filename*=UTF-8''Zo%C3%AB%201.jpg` }, new Date("2026-12-18T08:00:00Z"));
  assert.equal(new URL(link).searchParams.get("X-Amz-Signature"), "39bb72d07c5d4e94a26818e37bf8999b15a8ecd815fd51f7b6506211d0399ba4");
});

test("an original must belong to the gallery it's added to", () => {
  const id = "3f2c1a90-0000-4000-8000-123456789abc";
  assert.equal(isOwnOriginal(`originals/p1/${id}/a.jpg`, "p1"), true);
  assert.equal(isOwnOriginal(`originals/p2/${id}/a.jpg`, "p1"), false);
  assert.equal(isOwnOriginal(`originals/p1/${id}/x/../a.jpg`, "p1"), false);
  assert.equal(isOwnOriginal(`originals/p1/../a.jpg`, "p1"), false);
});

test("full-size photos have a higher limit", () => {
  assert.ok(checkPhotoFile({ name: "a.jpg", size: 18 * 1024 * 1024 }));
  assert.equal(checkPhotoFile({ name: "a.jpg", size: 18 * 1024 * 1024 }, MAX_ORIGINAL_MB), null);
  assert.ok(checkPhotoFile({ name: "a.jpg", size: 61 * 1024 * 1024 }, MAX_ORIGINAL_MB));
});

test("photos stay for seven full days, also just before and after midnight", () => {
  for (const now of ["2026-12-18T08:00:00Z", "2026-12-18T21:59:00Z", "2026-12-18T22:01:00Z"]) {
    const at = Date.parse(now);
    assert.equal(daysUntil(removalDate(at), at), 7);
  }
  assert.equal(removalDate(Date.parse("2026-12-18T08:00:00Z")).toISOString(), "2026-12-25T21:59:59.000Z");
});

test("the countdown waits for saved photos, requests and the album", () => {
  const ready = { total: 3, saved: 3, openRequests: 0, albumOpen: false };
  assert.equal(waitingFor(ready, "Thandi"), null);
  assert.ok(waitingFor({ ...ready, total: 0, saved: 0 }, "Thandi"));
  assert.equal(waitingFor({ ...ready, saved: 1 }, "Thandi"), "Thandi has saved 1 of 3 photos.");
  assert.equal(waitingFor({ ...ready, openRequests: 1, albumOpen: true }, "Thandi"), "1 request isn't done yet and the album isn't approved yet.");
});

test("big galleries split into parts, and no photo is lost", () => {
  const files = Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: `${i}.jpg`, url: "", bytes: 40 }));
  const parts = splitIntoParts(files, 100);
  assert.deepEqual(parts.map((part) => part.length), [2, 2, 2, 2, 2]);
  assert.equal(parts.flat().length, 10);
  assert.equal(splitIntoParts([{ ...files[0], bytes: 500 }, files[1]], 100).length, 2);
});

test("photos with the same name both end up in the zip", () => {
  assert.deepEqual(uniqueNames(["DSC_1.jpg", "dsc_1.JPG", "DSC_1.jpg", "a/b.jpg", ""]), ["DSC_1.jpg", "dsc_1 (2).JPG", "DSC_1 (3).jpg", "a_b.jpg", "photo.jpg"]);
});

test("the zip opens, and its photos are byte for byte the same", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const photos = [Uint8Array.from({ length: 70_000 }, (_, i) => (i * 7919) & 255), new Uint8Array(), new TextEncoder().encode("third")];
  const names = ["Zoë 01.jpg", "empty.jpg", "c.jpg"];
  const zip = createZip();
  const bytes = Buffer.concat([...photos.flatMap((photo, i) => [zip.add(names[i], photo), photo]), ...zip.end()]);
  const folder = mkdtempSync(join(tmpdir(), "zip-"));
  writeFileSync(join(folder, "a.zip"), bytes);
  execFileSync("python3", ["-I", "-c", "import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;z.extractall(sys.argv[2])", join(folder, "a.zip"), folder]);
  names.forEach((name, i) => assert.deepEqual(new Uint8Array(readFileSync(join(folder, name))), photos[i]));
});
