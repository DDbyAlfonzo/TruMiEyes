import test from "node:test";
import assert from "node:assert/strict";

import { clientNameOf, formatShootDate, parseShootDate, parseShootType } from "../lib/shoots";
import { toDateInput } from "../lib/dueDate";
import { canClientAccessProject } from "../lib/workflowRules";

const now = Date.parse("2026-12-17T14:00:00Z");

test("shoot dates can be in the past, and stay on the same day", () => {
  const date = parseShootDate("2026-12-12", now) as Date;
  assert.equal(toDateInput(date), "2026-12-12");
  assert.equal(formatShootDate(date), "12 December 2026");
  assert.equal(parseShootDate("", now), null);
  for (const bad of ["2026-02-30", "1999-12-31", "2031-01-01", "12/12/2026", 5]) assert.equal(parseShootDate(bad, now), undefined, String(bad));
});

test("only types on the list are kept", () => {
  assert.equal(parseShootType("Wedding"), "Wedding");
  assert.equal(parseShootType(""), null);
  assert.equal(parseShootType("wedding<script>"), undefined);
});

test("a gallery without a client opens for nobody", () => {
  assert.equal(clientNameOf(null), "the client");
  assert.equal(canClientAccessProject({ sessionGalleryId: null, projectId: "project-1", sessionUserId: "c1", projectClientId: null, projectStatus: "SHARED", closesAt: null }), false);
});
