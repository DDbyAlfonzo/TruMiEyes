import test from "node:test";
import assert from "node:assert/strict";

import { requestPhotoName, validateUploadRequest } from "../lib/clientUploads";
import { checkPhotoFile, clientUploadFolder, isOwnUpload, publicIdFromUrl } from "../lib/uploadRules";
import { getDownloadUrl } from "../lib/storage";
import { getRouteRedirect } from "../lib/workflowRules";

const url = (path: string, cloud = "studio") => `https://res.cloudinary.com/${cloud}/image/upload/v17/${path}`;

test("prints aren't offered for now, and an edit needs a note", () => {
  assert.ok(validateUploadRequest({ kind: "PRINT", note: "two A4 prints" }));
  assert.ok(validateUploadRequest({ kind: "EDIT", note: "  " }));
  assert.equal(validateUploadRequest({ kind: "EDIT", note: "Brighten it" }), null);
  assert.ok(validateUploadRequest({ kind: "SCAN", note: "x" }));
});

test("only photos under the size limit are accepted", () => {
  assert.equal(checkPhotoFile({ name: "IMG_1.JPG", size: 1000 }), null);
  assert.equal(checkPhotoFile({ name: "IMG_1.heic", size: 1000 }), null);
  assert.ok(checkPhotoFile({ name: "notes.pdf", size: 1000 }));
  assert.ok(checkPhotoFile({ name: "big.jpg", size: 11 * 1024 * 1024 }));
});

test("uploads must sit in our own storage, in the right gallery's folder", () => {
  const folder = clientUploadFolder("p1");
  assert.equal(isOwnUpload(url(`${folder}/a.jpg`), "studio", folder), true);
  assert.equal(isOwnUpload(url(`${folder}/a.jpg`, "someone-else"), "studio", folder), false);
  assert.equal(isOwnUpload(url("trumieyes/client-uploads/p2/a.jpg"), "studio", folder), false);
  assert.equal(isOwnUpload(url(`${folder}/../../a.jpg`), "studio", folder), false);
  assert.equal(isOwnUpload("https://example.com/a.jpg", "studio", folder), false);
  assert.equal(isOwnUpload(url(`${folder}/a.jpg`), undefined, folder), false);
});

test("the storage id comes out of a photo URL", () => {
  assert.equal(publicIdFromUrl(url("trumieyes/project-images/TME_2140_ab.jpg")), "trumieyes/project-images/TME_2140_ab");
  assert.equal(publicIdFromUrl("/bg.jpg"), null);
});

test("an account that lost its role is treated as signed out, without a redirect loop", () => {
  assert.equal(getRouteRedirect({ pathname: "/client", hasToken: true, role: null }), "/login");
  assert.equal(getRouteRedirect({ pathname: "/login", hasToken: true, role: null }), null);
});

test("downloads ask for the untouched original, with a safe file name", () => {
  assert.equal(
    getDownloadUrl(url("trumieyes/project-images/a.jpg"), "TME 2140.final.jpg"),
    "https://res.cloudinary.com/studio/image/upload/fl_original,fl_attachment:TME_2140_final/v17/trumieyes/project-images/a.jpg",
  );
  assert.ok(getDownloadUrl(url("trumieyes/project-images/a.jpg")).includes("/fl_original,fl_attachment/"));
});

test("photos a client sends are named by client, gallery and order", () => {
  const path = url("trumieyes/client-uploads/p1/image_abc.jpg");
  assert.equal(requestPhotoName("Alfonzo", "Test 1", 1, path), "Alfonzo-Test-1-01.jpg");
  assert.equal(requestPhotoName("Zoë & Sam / Nkosi", "Wedding: day 2", 12, url("a/b.HEIC")), "Zoë-Sam-Nkosi-Wedding-day-2-12.heic");
  assert.equal(requestPhotoName(null, "!!!", 3, path), "Client-03.jpg");
  assert.ok(getDownloadUrl(path, requestPhotoName("Alfonzo", "Test 1", 1, path)).includes("fl_attachment:Alfonzo-Test-1-01/"));
});
