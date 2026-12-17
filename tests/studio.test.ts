import test from "node:test";
import assert from "node:assert/strict";
import { parsePhotoLimit } from "../lib/photoLimit";
import { notificationPath, notificationText, timeAgo } from "../lib/notifications";
import { emailHtml } from "../lib/email";
import { clientIp } from "../lib/clientIp";

test("a photo limit is a whole number in range, or none", () => {
  assert.equal(parsePhotoLimit("40"), 40);
  assert.equal(parsePhotoLimit(40), 40);
  for (const none of ["", null, undefined]) assert.equal(parsePhotoLimit(none), null);
  for (const bad of ["0", "-1", "1.5", "abc", 1001, NaN, {}, true]) assert.equal(parsePhotoLimit(bad), undefined);
});

test("notifications count, and open the right part of the gallery", () => {
  const item = { projectId: "p1", clientName: "Thandi" };
  assert.equal(notificationText({ ...item, type: "REQUEST", count: 1 }, "the studio"), "Thandi sent you 1 photo");
  assert.equal(notificationText({ ...item, type: "COMMENT", count: 3 }, "the studio"), "Thandi left 3 comments");
  assert.equal(notificationText({ ...item, type: "REPLY", count: 1 }, "the studio"), "The studio replied to your comment");
  assert.equal(notificationPath({ ...item, type: "SELECTION" }, "/admin"), "/admin/projects/p1?tab=picks");
  assert.equal(notificationPath({ ...item, type: "SHARED" }, ""), "/projects/p1");
});

test("times read naturally", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const ago = (minutes: number) => timeAgo(new Date(now - minutes * 60_000).toISOString(), now);
  assert.deepEqual([ago(0), ago(5), ago(60), ago(150), ago(60 * 30), ago(60 * 72)], ["Just now", "5 min ago", "1 hour ago", "2 hours ago", "Yesterday", "3 days ago"]);
});

test("what people type can't become HTML in an email", () => {
  const html = emailHtml({ heading: "<b>Hi</b>", gallery: "A & B", detail: "<script>x</script>\nline two", link: 'https://x.co/?a="b"', action: "Open" });
  assert.ok(!html.includes("<script>") && !html.includes("<b>Hi"));
  assert.ok(html.includes("&lt;script&gt;x&lt;/script&gt;<br>line two") && html.includes("A &amp; B") && html.includes("&quot;b&quot;"));
});

test("the visitor's address is the first one forwarded", () => {
  assert.equal(clientIp({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }), "1.2.3.4");
  assert.equal(clientIp(undefined), "unknown");
});
