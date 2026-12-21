import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("kulshi-canonical-ui.css", "utf8");
const launcher = readFileSync("index.html", "utf8");
const personal = readFileSync("kulshi-personal-features.js", "utf8");
const prepare = readFileSync("scripts/prepare-web-assets.js", "utf8");

test("homepage has one fixed ten-category launcher in two rows of five", () => {
  const start = launcher.indexOf('const categories=[', launcher.indexOf('id="kulshi-home-category-order-v1"'));
  assert.notEqual(start, -1, "canonical homepage category data must exist");
  const end = launcher.indexOf("\n ];", start);
  assert.notEqual(end, -1, "homepage category array must be closed");
  const entries = launcher.slice(start, end).match(/\{id:"[^"]+"/g) || [];
  assert.equal(entries.length, 10, "the approved launcher must contain exactly ten categories");
  assert.match(css, /grid-template-columns:\s*repeat\(5,minmax\(0,1fr\)\)!important/);
  assert.match(css, /grid-template-rows:\s*repeat\(2,minmax\(0,1fr\)\)!important/);
});

test("canonical stylesheet loads after legacy styles and is packaged for web and Android", () => {
  assert.match(personal, /kulshi-canonical-ui\.css/);
  assert.match(personal, /appendChild\(link\)/);
  assert.match(prepare, /"kulshi-canonical-ui\.css"/);
});

test("centered home brand bar is hidden and the three-line menu stays in the upper-right tools area", () => {
  assert.match(css, /#appView #home>\\.alam-home-brand,[\\s\\S]*?display:none!important/);
  assert.match(css, /#bashaSideTools\\.basha-side-tools[\\s\\S]*?position:fixed!important/);
  assert.match(launcher, /sideTools\\.appendChild\\(menu\\)/);
  assert.doesNotMatch(launcher, /brand\\.insertBefore\\(menu,brand\\.firstChild\\)/);
});

test("all approved product posts load without a fixed 500-item cap and unknown categories remain visible", () => {
  assert.match(launcher, /db\\.collection\\("listings"\\)\\.where\\("status","in",statuses\\)\\.onSnapshot/);
  assert.doesNotMatch(launcher, /collection\\("listings"\\)[^;]{0,180}\\.limit\\(500\\)/);
  assert.match(launcher, /const present=\\[\\.\\.new Set\\(listings\\.map\\(x=>normalizeListingCategory\\(x\\.category\\)\\)\\)\\]/);
  assert.match(launcher, /activeMarketplaceType==="all"\\|\\|x\\.sellerRole===activeMarketplaceType/);
});

test("the ten pinned main sections are hidden from every secondary page", () => {
  assert.match(launcher, /id="kulshi-categories-page-grid-restore-v17"[\\s\\S]*?#appView #mainSectionsPage\\.page\\.active \\.main-sections-grid,[\\s\\S]*?display:none!important/);
  assert.match(launcher, /#appView \\.page:not\\(#home\\) \\.main-section-card\\s*\\{\\s*display:none!important/);
  assert.match(launcher, /#appView \\.page:not\\(#home\\) \\.main-sections-grid/);
});

test("legacy homepage launchers are suppressed without disabling the canonical launcher", () => {
  assert.match(css, /#appView #home #alamHomeUnifiedCategories,\s*#appView #home \.community-hub\s*\{\s*display:none!important/);
  assert.match(css, /#appView #home #kulshiHomeCategoryGrid\s*\{[\s\S]*?display:grid!important/);
  assert.doesNotMatch(css, /#appView\s+\.page:not\(#home\)[\s\S]*?display:none/);
});


test("centered duplicate brand panel is hidden and the drawer menu stays at the upper-right", () => {
  assert.match(css, /#appView #home>\.alam-home-brand[\s\S]*?display:none!important/);
  assert.match(css, /#bashaSideTools\.basha-side-tools[\s\S]*?position:fixed!important/);
  assert.match(css, /right:max\(10px,env\(safe-area-inset-right\)\)!important/);
});
