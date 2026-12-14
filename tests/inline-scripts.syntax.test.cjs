const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");

test("كل كتل JavaScript المضمنة في الصفحة الرئيسية سليمة نحوياً", () => {
  const html = readFileSync("index.html", "utf8");
  const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  let checked = 0;
  for (const match of blocks) {
    const attrs = match[1] || "";
    const source = match[2] || "";
    if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["'](?:application\/ld\+json|application\/json|module)["']/i.test(attrs)) continue;
    if (!source.trim()) continue;
    assert.doesNotThrow(() => new vm.Script(source, { filename: "index.html:inline-script-" + checked }), "inline script " + checked + " must parse");
    checked += 1;
  }
  assert.ok(checked >= 5, "expected to validate the app's inline scripts");
});
