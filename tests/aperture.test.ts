import test from "node:test";
import assert from "node:assert/strict";
import { BLADES, bladeSides, openForCode } from "../lib/aperture";

const radius = ([x, y]: readonly [number, number]) => Math.hypot(x, y);

test("blades run from the opening to the rim", () => {
  for (const open of [0, 0.25, 0.5, 1]) {
    for (const side of bladeSides(open, 0.7, 0.95)) {
      assert.ok(Math.abs(radius(side[0]) - open * 0.7) < 1e-9);
      assert.ok(Math.abs(radius(side[side.length - 1]) - 0.95) < 1e-9);
    }
  }
});

test("each blade's far side is its neighbour's near side, so there are no gaps", () => {
  const turn = (2 * Math.PI) / BLADES;
  const [near, far] = bladeSides(0.4, 0.7, 0.95);
  near.forEach(([x, y], i) => {
    const turned = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
    assert.ok(Math.hypot(turned[0] - far[i][0], turned[1] - far[i][1]) < 1e-9);
  });
});

test("each digit opens the lens further", () => {
  const steps = [0, 1, 2, 3, 4, 5, 6].map((typed) => openForCode(typed, 6));
  assert.ok(steps.every((value, i) => i === 0 || value > steps[i - 1]));
  assert.ok(steps[0] > 0);
  assert.equal(steps[6], 1);
  assert.equal(openForCode(9, 6), 1);
});
