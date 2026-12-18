import test from "node:test";
import assert from "node:assert/strict";
import { daysUntil, formatDay, inDays, parseDueDate, toDateInput } from "../lib/dueDate";
import { isClosingSoon, reminderFor } from "../lib/reminders";
import { parsePickRules, pickRulesText, selectionSizeProblem } from "../lib/pickRules";
import { groupBySection } from "../lib/sections";
import { hasSpaces, lightroomList, picksCsv, exportFileName } from "../lib/exportPicks";
import { coverPhoto } from "../lib/cover";
import { canClientAccessProject, isGalleryClosed } from "../lib/workflowRules";
import { canEditAlbum, openNotes } from "../lib/album";
import { describeActivity } from "../lib/activityFeed";

const now = Date.parse("2027-01-10T08:00:00+02:00");

test("a due date is the end of that day in Johannesburg", () => {
  const due = parseDueDate("2027-01-15", null, now) as Date;
  assert.equal(due.toISOString(), "2027-01-15T21:59:59.000Z");
  assert.equal(toDateInput(due), "2027-01-15");
  assert.equal(formatDay(due), "Friday 15 January");
  assert.equal(daysUntil(due, now), 5);
  // 23:30 in Johannesburg is still the last day; half an hour later isn't.
  assert.equal(daysUntil(due, "2027-01-15T23:30:00+02:00"), 0);
  assert.equal(daysUntil(due, "2027-01-16T00:01:00+02:00"), -1);
});

test("dates that can't be real or useful are refused", () => {
  for (const none of ["", null, undefined]) assert.equal(parseDueDate(none, null, now), null);
  for (const bad of ["2027-02-30", "15/01/2027", "2027-01-09", "2030-01-01", 5, {}]) assert.equal(parseDueDate(bad, null, now), undefined);
  assert.ok(parseDueDate("2027-01-10", null, now));
  const passed = new Date("2027-01-01T21:59:59Z");
  assert.equal(parseDueDate("2027-01-01", passed, now), passed);
});

test("reminders go out three days before, on the day, and once it has passed", () => {
  const due = new Date("2027-01-15T21:59:59Z");
  const on = (day: string) => reminderFor(due, new Date(`${day}T08:00:00+02:00`));
  assert.deepEqual(["2027-01-11", "2027-01-12", "2027-01-14", "2027-01-15", "2027-01-16", "2027-02-20"].map(on), [null, "SOON", "SOON", "LAST_DAY", "OVERDUE", null]);
  assert.deepEqual([inDays(0), inDays(1), inDays(4)], ["today", "tomorrow", "in 4 days"]);
});

test("pick rules make sense together", () => {
  assert.deepEqual(parsePickRules("20", "40"), { photoMinimum: 20, photoLimit: 40 });
  assert.deepEqual(parsePickRules("", ""), { photoMinimum: null, photoLimit: null });
  assert.equal(typeof parsePickRules("41", "40"), "string");
  assert.equal(typeof parsePickRules("0", ""), "string");
  assert.equal(pickRulesText({ photoMinimum: 40, photoLimit: 40 }), "Pick 40 photos");
  assert.equal(pickRulesText({ photoMinimum: 20, photoLimit: 40 }), "Pick 20 to 40 photos");
  assert.equal(pickRulesText({ photoMinimum: null, photoLimit: 1 }), "Pick up to 1 photo");
  const rules = { photoMinimum: 2, photoLimit: 3 };
  assert.deepEqual([1, 2, 3].map((count) => selectionSizeProblem(count, rules)), ["Pick 1 more to send your selection.", null, null]);
  assert.match(selectionSizeProblem(5, rules) as string, /Remove 2 photos/);
});

test("photos group by section, and none go missing", () => {
  const photos = [{ id: 1, sectionId: "b" }, { id: 2, sectionId: null }, { id: 3, sectionId: "a" }, { id: 4, sectionId: "gone" }];
  const sections = [{ id: "a", title: "A" }, { id: "b", title: "B" }, { id: "c", title: "C" }];
  assert.deepEqual(groupBySection(photos, sections).map((group) => [group.title, group.photos.map((photo) => photo.id)]), [["A", [3]], ["B", [1]], ["More photos", [2, 4]]]);
  assert.equal(groupBySection(photos, sections, true).length, 4);
  assert.equal(groupBySection(photos, [])[0].title, null);
});

test("picks export for Lightroom and Excel", () => {
  const rows = [
    { filename: "DSC_0412.jpg", section: "Ceremony", label: null, comments: [{ message: '=HYPERLINK("x")', fromStudio: false }] },
    { filename: "DSC_0412.JPG", section: null, label: "Retouch", comments: [] },
    { filename: "Thandi.v2.tiff", section: null, label: null, comments: [{ message: "On the cover", fromStudio: false }, { message: "Done", fromStudio: true }] },
  ];
  assert.equal(lightroomList(rows), "DSC_0412,Thandi.v2");
  assert.equal(hasSpaces(rows), false);
  assert.equal(hasSpaces([{ filename: "my photo.jpg" }]), true);
  const csv = picksCsv(rows);
  assert.ok(csv.startsWith("\uFEFF") && csv.includes(`"'=HYPERLINK(""x"")"`) && csv.includes('"On the cover\nStudio: Done"'));
  assert.equal(exportFileName("Thandi & Sipho"), "Thandi-Sipho-picks.csv");
});

test("activity joins small things done together", () => {
  const at = (minutes: number) => new Date(now - minutes * 60_000);
  const items = describeActivity(
    [
      { id: "1", type: "OPENED", at: at(50) },
      { id: "2", type: "DOWNLOADED", detail: "a.jpg", at: at(20) },
      { id: "3", type: "DOWNLOADED", detail: "b.jpg", at: at(30) },
      { id: "4", type: "DOWNLOADED", detail: "c.jpg", at: at(300) },
      { id: "5", type: "COMMENTED", detail: "Love this", at: at(10) },
    ],
    "Thandi",
  );
  assert.deepEqual(items.map((item) => item.text), ["Thandi left a comment", "Thandi saved 2 photos", "Thandi opened the gallery", "Thandi saved 1 photo"]);
  assert.deepEqual(items.map((item) => item.detail), ["Love this", null, null, "c.jpg"]);
});

test("a gallery closes after its last day, for everyone but the studio", () => {
  const closesAt = new Date("2027-01-15T21:59:59Z");
  const open = (at: string) => !isGalleryClosed(closesAt, Date.parse(at));
  assert.deepEqual([open("2027-01-15T23:00:00+02:00"), open("2027-01-16T00:01:00+02:00")], [true, false]);
  const access = { sessionUserId: "a", projectClientId: "a", projectStatus: "SHARED" as const };
  assert.equal(canClientAccessProject({ sessionGalleryId: null, projectId: "project-1", ...access, closesAt: new Date(Date.now() - 1000) }), false);
  assert.equal(canClientAccessProject({ sessionGalleryId: null, projectId: "project-1", ...access, closesAt: new Date(Date.now() + 60_000) }), true);
  assert.deepEqual(["2027-01-07", "2027-01-08", "2027-01-15", "2027-01-16"].map((day) => isClosingSoon(closesAt, new Date(`${day}T08:00:00+02:00`))), [false, true, true, false]);
});

test("a hidden or missing cover falls back to the first photo", () => {
  const first = { id: "1", imagePath: "a" };
  const chosen = { id: "2", imagePath: "b", status: "CLIENT_REVIEW" };
  assert.equal(coverPhoto({ coverImage: chosen, images: [first] })?.id, "2");
  assert.equal(coverPhoto({ coverImage: { ...chosen, status: "HIDDEN" }, images: [first] })?.id, "1");
  assert.equal(coverPhoto({ coverImage: null, images: [] }), null);
});

test("album notes count only what the client is still waiting on", () => {
  const note = { id: "n", message: "x", createdAt: "" };
  assert.equal(openNotes([{ notes: [{ ...note, done: false, fromStudio: false }, { ...note, done: true, fromStudio: false }, { ...note, done: false, fromStudio: true }] }]), 1);
  assert.deepEqual((["DRAFT", "SENT", "CHANGES", "APPROVED"] as const).map(canEditAlbum), [true, false, true, false]);
});
