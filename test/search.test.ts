import { test } from "node:test";
import assert from "node:assert/strict";
import { withoutPaseoMarkup } from "../shared/paragraphs.ts";

test("Paseo notification markup is not reply text", () => {
  assert.equal(withoutPaseoMarkup('<paseo-message kind="agent-message" id="1">hello</paseo-message>본문'), "본문");
  assert.equal(withoutPaseoMarkup('앞 <paseo-message kind="x" length="3"/> 뒤'), "앞  뒤");
});
