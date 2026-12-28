const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("home category keys match the existing Firestore allowlist", () => {
  const js = read("kulshi-home-rows.js");
  const rules = read("firestore.rules");
  const keys = [...js.matchAll(/\{key:"([^"]+)"/g)].map((match) => match[1]);
  const allowlistLine = rules.split(/\r?\n/).find((line) => line.includes("homeCategoryOrder' in request.resource.data"));
  assert.ok(allowlistLine, "Firestore homeCategoryOrder rule exists");
  const allowed = [...allowlistLine.matchAll(/'([a-z]+)'/g)].map((match) => match[1]).slice(-14);
  assert.equal(keys.length, 14);
  assert.equal(new Set(keys).size, 14, "category keys are unique");
  assert.deepEqual([...keys].sort(), [...allowed].sort());
});

test("the new rows script is loaded exactly once and builds on the homepage", () => {
  const html = read("index.html");
  const js = read("kulshi-home-rows.js");
  assert.equal((html.match(/kulshi-home-rows\.js/g) || []).length, 1);
  assert.match(js, /byId\("home"\)/);
  assert.match(js, /id = "kulshiHomeCategoryRows"/);
  assert.match(js, /sourceGrid\.hidden = true/);
});

test("subcategory rails scroll horizontally and category rows stack vertically", () => {
  const css = read("kulshi-home-rows.css");
  assert.match(css, /flex-direction:\s*column/);
  assert.match(css, /overflow-x:\s*auto/);
  assert.match(css, /touch-action:none/);
});

test("personal ordering uses the existing per-user profile field and long press", () => {
  const js = read("kulshi-home-rows.js");
  const rules = read("firestore.rules");
  assert.match(js, /collection\("users"\)\.doc\(user\.uid\)/);
  assert.match(js, /homeCategoryOrder/);
  assert.match(js, /homeSubcategoryOrder/);
  assert.match(rules, /homeSubcategoryOrder/);
  assert.match(js, /}, 450\)/);
  assert.match(js, /استعادة الترتيب الأصلي/);
});

test("quick navigation is initialized before it is inserted during startup", () => {
  const js = read("kulshi-home-rows.js");
  const declaration = js.indexOf('const quickNav = document.createElement("nav")');
  const firstUse = js.indexOf('insertAdjacentElement("afterend", quickNav)');
  assert.ok(declaration >= 0, "quickNav declaration exists");
  assert.ok(firstUse > declaration, "quickNav is declared before any use");
});
