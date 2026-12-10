import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldCapTray, trayCapCss, trayMaxHeight, TRAY_CAP_THRESHOLD } from "../client/tray-plan.ts";

test("the cap applies only once a tray holds enough quote chips", () => {
  assert.equal(TRAY_CAP_THRESHOLD, 5);
  assert.equal(shouldCapTray([]), false);
  assert.equal(shouldCapTray([0, 4]), false);
  assert.equal(shouldCapTray([4, 5]), true);
  assert.equal(shouldCapTray([15]), true);
  assert.equal(shouldCapTray([2], 2), true);
});

test("two rows of 50px chips with an 8px gap, plus the X inset", () => {
  assert.equal(trayMaxHeight(50, 8), 8 + 50 + 8 + 50);
  assert.equal(trayMaxHeight(48, 4, 3, 0), 48 * 3 + 4 * 2);
  assert.equal(trayMaxHeight(Number.NaN, Number.NaN), trayMaxHeight(50, 8), "falls back when unmeasured");
});

test("the rule targets full trays only and keeps the X buttons in view", () => {
  const css = trayCapCss('[data-testid="composer-attachment-tray"]', 116);
  assert.match(css, /^\[data-testid="composer-attachment-tray"\]:has\(> :nth-child\(5\)\) \{/);
  assert.match(css, /max-height: 116px !important;/);
  assert.match(css, /overflow-y: auto !important;/);
  assert.match(css, /padding-top: 8px !important;[\s\S]*margin-top: -8px !important;/);
  assert.match(css, /padding-left: 8px !important;[\s\S]*margin-left: -8px !important;/);
});
