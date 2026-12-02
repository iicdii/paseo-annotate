import { test } from "node:test";
import assert from "node:assert/strict";
import { atEdge, chipNumber, estimateTop, nextDirection } from "../client/jump-plan.ts";

test("estimates a far row's position from its share of the list", () => {
  // Row 126 of about 549, list 52 400 px tall, viewport 500 px.
  const top = estimateTop(126, { min: 540, max: 548 }, 52_400, 500)!;
  assert.ok(Math.abs(top - (126 / 549) * 52_400 + 250) < 1);
  assert.equal(estimateTop(544, { min: 540, max: 548 }, 52_400, 500), null, "already mounted");
  assert.equal(estimateTop(null, { min: 540, max: 548 }, 52_400, 500), null);
  assert.equal(estimateTop(0, { min: 540, max: 548 }, 52_400, 500), 0, "clamped at the top");
});

test("heads toward the row, or keeps sweeping when the hint is inside the mounted rows", () => {
  assert.equal(nextDirection(3, { min: 10, max: 20 }, 1), -1);
  assert.equal(nextDirection(30, { min: 10, max: 20 }, -1), 1);
  assert.equal(nextDirection(15, { min: 10, max: 20 }, 1), 1);
  assert.equal(nextDirection(null, { min: 10, max: 20 }, -1), -1);
});

test("knows the real ends of the list", () => {
  assert.equal(atEdge(0, 5000, 500, -1), true);
  assert.equal(atEdge(300, 5000, 500, -1), false);
  assert.equal(atEdge(4500, 5000, 500, 1), true);
  assert.equal(atEdge(4000, 5000, 500, 1), false);
});

test("reads the number from chip labels in any word order", () => {
  assert.equal(chipNumber("Open Annotation 3", "Annotation"), 3);
  assert.equal(chipNumber("인용 12 열기", "인용"), 12);
  assert.equal(chipNumber("Abrir Anotación 2", "Anotación"), 2);
});

test("ignores other chips", () => {
  assert.equal(chipNumber("Open Annotation ¶", "Annotation"), null);
  assert.equal(chipNumber("Open issue 3", "Annotation"), null);
  assert.equal(chipNumber("Open MyAnnotation 3", "Annotation"), null);
  assert.equal(chipNumber("Open issue 3", ""), null);
});
