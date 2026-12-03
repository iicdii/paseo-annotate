import { test } from "node:test";
import assert from "node:assert/strict";
import { decideEdit, isCommentDirty, normalizeComment, planRewrite, submitButtonTone } from "../client/edit-plan.ts";

test("normalizeComment trims whitespace and normalizes line endings", () => {
  assert.equal(normalizeComment("  hello \r\n world  \n"), "hello\n world");
  assert.equal(normalizeComment("   \n\t  "), "");
});

test("decideEdit treats equivalent whitespace or CRLF as unchanged", () => {
  assert.deepEqual(decideEdit("fix this", "  fix this  "), { kind: "unchanged" });
  assert.deepEqual(decideEdit("line 1\nline 2", "line 1  \r\nline 2\n"), { kind: "unchanged" });
  assert.deepEqual(decideEdit("", "   "), { kind: "unchanged" });
});

test("decideEdit saves modified or cleared comments", () => {
  assert.deepEqual(decideEdit("old", "new"), { kind: "save", comment: "new" });
  assert.deepEqual(decideEdit("", "added"), { kind: "save", comment: "added" });
  assert.deepEqual(decideEdit("remove me", "   "), { kind: "save", comment: "" });
});

test("isCommentDirty detects real edits including clearing a comment", () => {
  assert.equal(isCommentDirty("same", " same "), false);
  assert.equal(isCommentDirty("", ""), false);
  assert.equal(isCommentDirty("old", ""), true);
  assert.equal(isCommentDirty("", "new"), true);
  assert.equal(isCommentDirty("a", "b"), true);
});

test("submitButtonTone stays solid in add mode and mutes only when empty in edit mode", () => {
  assert.equal(submitButtonTone("card", ""), "solid");
  assert.equal(submitButtonTone("card", "note"), "solid");
  assert.equal(submitButtonTone("edit", ""), "muted");
  assert.equal(submitButtonTone("edit", "   \n"), "muted");
  assert.equal(submitButtonTone("edit", "note"), "solid");
});

test("planRewrite preserves order for first, middle, last, and picker-mixed chips", () => {
  const items = [
    { id: "a", identifier: "1", title: "first", text: "[Annotation 1]\n> first" },
    { id: "p", identifier: "¶", title: "picker", text: "[Annotation]\n> picked" },
    { id: "b", identifier: "2", title: "second", text: "[Annotation 2]\n> second" },
    { id: "c", identifier: "3", title: "third", text: "[Annotation 3]\n> third" },
  ];

  const first = planRewrite(items, "a", "[Annotation 1]\n> first\nComment: edited");
  assert.deepEqual(first?.removeIds, ["a", "p", "b", "c"]);
  assert.deepEqual(
    first?.addItems.map((item) => item.id),
    ["a", "p", "b", "c"],
  );
  assert.equal(first?.addItems[0]?.title, "first");
  assert.equal(first?.addItems[0]?.text, "[Annotation 1]\n> first\nComment: edited");
  assert.equal(first?.addItems[1]?.identifier, "¶");

  const middle = planRewrite(items, "b", "[Annotation 2]\n> second\nComment: mid");
  assert.deepEqual(middle?.removeIds, ["b", "c"]);
  assert.deepEqual(
    middle?.addItems.map((item) => item.id),
    ["b", "c"],
  );
  assert.equal(middle?.addItems[0]?.text, "[Annotation 2]\n> second\nComment: mid");
  assert.equal(middle?.addItems[1]?.text, "[Annotation 3]\n> third");

  const last = planRewrite(items, "c", "[Annotation 3]\n> third\nComment: end");
  assert.deepEqual(last?.removeIds, ["c"]);
  assert.deepEqual(last?.addItems, [{ id: "c", identifier: "3", title: "third", text: "[Annotation 3]\n> third\nComment: end" }]);
});

test("planRewrite returns null when target chip is missing", () => {
  const items = [{ id: "a", text: "one" }];
  assert.equal(planRewrite(items, "missing", "new"), null);
});
