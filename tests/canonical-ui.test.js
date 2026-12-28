import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("kulshi-canonical-ui.css", "utf8");
const launcher = readFileSync("index.html", "utf8");
const personal = readFileSync("kulshi-personal-features.js", "utf8");
const prepare = readFileSync("scripts/prepare-web-assets.js", "utf8");
const rows = readFileSync("kulshi-home-rows.js", "utf8");
const rowsCss = readFileSync("kulshi-home-rows.css", "utf8");
const rules = readFileSync("firestore.rules", "utf8");

test("homepage uses fourteen vertical category rows with horizontal subcategory rails", () => {
  const keys = [...rows.matchAll(/\{key:"([^"]+)"/g)].map((match) => match[1]);
  const allowlistLine = rules.split(/\r?\n/).find((line) => line.includes("homeCategoryOrder' in request.resource.data"));
  const allowed = [...allowlistLine.matchAll(/'([a-z]+)'/g)].map((match) => match[1]).slice(-14);
  assert.equal(keys.length, 14);
  assert.equal(new Set(keys).size, 14);
  assert.deepEqual([...keys].sort(), [...allowed].sort());
  assert.equal((launcher.match(/kulshi-home-rows\.js/g) || []).length, 1);
  assert.match(rows, /id = "kulshiHomeCategoryRows"/);
  assert.match(rowsCss, /flex-direction:\s*column/);
  assert.match(rowsCss, /overflow-x:\s*auto/);
  assert.match(rowsCss, /kulshi-sections-box\{display:none/);
});

test("personal ordering is isolated to the signed-in user's existing profile", () => {
  assert.match(rows, /collection\("users"\)\.doc\(user\.uid\)/);
  assert.match(rows, /homeCategoryOrder/);
  assert.match(rows, /homeSubcategoryOrder/);
  assert.match(rows, /}, 450\)/);
  assert.match(rows, /استعادة الترتيب الأصلي/);
  assert.match(rules, /'homeCategoryOrder' in request\.resource\.data/);
});

test("new home row assets are included in Android and OTA web packaging", () => {
  assert.match(prepare, /"kulshi-home-rows\.js"/);
  assert.match(prepare, /"kulshi-home-rows\.css"/);
  assert.match(launcher, /kulshi-home-rows\.js/);
});

test("canonical stylesheet still loads after legacy styles and is packaged", () => {
  assert.match(personal, /kulshi-canonical-ui\.css/);
  assert.match(personal, /appendChild\(link\)/);
  assert.match(prepare, /"kulshi-canonical-ui\.css"/);
});

test("official brand bar and upper-right menu layout remain intact", () => {
  assert.match(css, /#appView #home>\.alam-home-brand,[\s\S]*?display:none!important/);
  assert.match(css, /#bashaSideTools\.basha-side-tools[\s\S]*?position:fixed!important/);
  assert.match(launcher, /tools\.innerHTML=[\s\S]{0,180}bashaMenuToggle/);
  assert.match(launcher, /brand\.parentElement\.insertBefore\(tools,brand\)/);
  assert.doesNotMatch(launcher, /brand\.insertBefore\(menu,brand\.firstChild\)/);
});

test("all approved product posts remain uncapped and unknown categories stay visible", () => {
  assert.match(launcher, /db\.collection\("listings"\)\.where\("status","in",statuses\)\.onSnapshot/);
  assert.doesNotMatch(launcher, /collection\("listings"\)[^;]{0,180}\.limit\(500\)/);
  assert.match(launcher, /const present=\[\.\.\.new Set\(listings\.map\(x=>normalizeListingCategory\(x\.category\)\)\)\]/);
  assert.match(launcher, /activeMarketplaceType==="all"\|\|x\.sellerRole===activeMarketplaceType/);
});
