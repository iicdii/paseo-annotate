import { test } from "node:test";
import assert from "node:assert/strict";
import { captureAnchor, findAnchor } from "../client/anchor.ts";

const text = "사과가 좋다. 배가 좋다. 사과가 좋다. 감이 좋다.";

test("finds the same repeat it was taken from", () => {
  const second = text.lastIndexOf("사과가 좋다");
  const anchor = captureAnchor(text, second, second + "사과가 좋다".length);
  assert.equal(findAnchor(text, anchor), second);
});

test("survives text appended while streaming", () => {
  const start = text.indexOf("감이");
  const anchor = captureAnchor(text, start, start + 2);
  assert.equal(findAnchor(text + " 그리고 더", anchor), start);
});

test("survives a changed suffix by falling back to the prefix", () => {
  const partial = "첫 문장. 둘째 문장이 아직";
  const start = partial.indexOf("둘째");
  const anchor = captureAnchor(partial, start, start + 2);
  assert.equal(findAnchor("첫 문장. 둘째 문장이 완성됐다.", anchor), start);
});

test("falls back to the closest bare match when context is gone", () => {
  const anchor = { anchorText: "좋다", prefix: "없는", suffix: "문맥", startOffset: 14 };
  assert.equal(findAnchor(text, anchor), text.indexOf("좋다", 10));
});

test("returns -1 when the text is gone", () => {
  const anchor = captureAnchor(text, 0, 3);
  assert.equal(findAnchor("전혀 다른 답변", anchor), -1);
  assert.equal(findAnchor(text, { ...anchor, anchorText: "" }), -1);
});
