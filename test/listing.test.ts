import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, root), "utf8");
const locales = ["ko", "ja", "zh-CN", "es", "fr", "pt-BR", "ru", "ar"];
const illustrated = ["en", "ko", "ja", "zh-CN"];

test("listing uses English defaults and eight canonical translations with localized galleries", () => {
  const manifest = JSON.parse(read("paseo-plugin.json"));
  assert.deepEqual(Object.keys(manifest.translations).sort(), [...locales].sort());
  for (const lang of ["en", ...locales]) {
    assert.equal(Intl.getCanonicalLocales(lang)[0], lang);
    const entry = lang === "en" ? manifest : manifest.translations[lang];
    assert.equal(entry.name, "Annotate");
    assert.ok(entry.description.trim());
    const media = illustrated.includes(lang);
    if (lang !== "en") assert.deepEqual(Object.keys(entry).sort(), media ? ["description", "media", "name"] : ["description", "name"]);
    if (media) {
      const paths = ["select", "comment", "chips", "preview", "edit", "list"]
        .map((scene, i) => `assets/screenshots/${lang}-${i + 1}-${scene}.png`);
      assert.deepEqual(entry.media, paths);
      const suffix = lang === "en" ? "" : "." + lang;
      const doc = read("README" + suffix + ".md");
      assert.deepEqual([...doc.matchAll(/<img src="([^"]+)"/g)].map(match => match[1]), paths);
      assert.ok(doc.includes("(OVERVIEW" + suffix + ".md)"));
    }
  }
  assert.equal(manifest.icon, "assets/icon.png");
  assert.ok(existsSync(new URL(manifest.icon, root)));
  const pkgFiles = JSON.parse(read("package.json")).files;
  assert.ok(pkgFiles.includes("assets/icon.png"));
  assert.ok(pkgFiles.includes("assets/screenshots/*.png"));
});

test("all four registry overviews omit installation commands", () => {
  const files = readdirSync(root).filter(name => /^OVERVIEW(?:\..+)?\.md$/.test(name));
  assert.deepEqual(files.sort(), ["OVERVIEW.md", "OVERVIEW.ko.md", "OVERVIEW.ja.md", "OVERVIEW.zh-CN.md"].sort());
  for (const file of files) assert.doesNotMatch(read(file), /paseo\s+plugin\s+add|npm\s+i/i);
});
