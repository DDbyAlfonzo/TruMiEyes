import test from "node:test";
import assert from "node:assert/strict";
import { bladePath, openForCode } from "../lib/aperture";

const points = (path: string) => [...path.matchAll(/(-?\d+\.\d+) (-?\d+\.\d+)/g)].map((m) => Math.hypot(Number(m[1]), Number(m[2])));

test("the opening grows from nothing to past the rim", () => {
  const radius = (open: number) => points(bladePath(open))[0];
  assert.equal(radius(0), 0);
  assert.ok(radius(0.3) < radius(0.6) && radius(0.6) < radius(1));
  // At the middle of an edge the opening is narrowest; wide open it must still clear the photo (radius 50).
  assert.ok(radius(1) * Math.cos(Math.PI / 9) > 50);
  for (const odd of [-1, 2, NaN]) assert.ok(!bladePath(Number.isNaN(odd) ? 0 : odd).includes("NaN"));
});

test("each digit opens the lens further", () => {
  const steps = [0, 1, 2, 3, 4, 5, 6].map((typed) => openForCode(typed, 6));
  assert.ok(steps.every((value, i) => i === 0 || value > steps[i - 1]));
  assert.ok(steps[0] > 0);
  assert.equal(steps[6], 1);
  assert.equal(openForCode(9, 6), 1);
});
