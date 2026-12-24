import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("kulshi-canonical-ui.css", "utf8");
const launcher = readFileSync("index.html", "utf8");
const personal = readFileSync("kulshi-personal-features.js", "utf8");
const prepare = readFileSync("scripts/prepare-web-assets.js", "utf8");

test("homepage has the approved fourteen-category horizontal strip with four visible tiles", () => {
  const scriptMarker = launcher.indexOf('<!-- KULSHI HOME 14-CATEGORY HORIZONTAL STRIP v1 -->');
  assert.notEqual(scriptMarker, -1, "the horizontal category strip must exist");
  const scriptStart = launcher.indexOf('const categories=[', scriptMarker);
  const scriptEnd = launcher.indexOf('];', scriptStart);
  assert.notEqual(scriptStart, -1);
  assert.notEqual(scriptEnd, -1);
  const entries = launcher.slice(scriptStart, scriptEnd).match(/\{id:"[^"]+"/g) || [];
  assert.equal(entries.length, 14, "the homepage must contain exactly fourteen categories");
  assert.match(launcher, /kulshi-home-category-four-across-v7/);
  assert.match(launcher, /flex:0 0 calc\(\(100% - 21px\)\/4\)!important/);
  assert.match(launcher, /overflow-x:auto!important/);
  assert.match(launcher, /kulshi-home-category-smooth-longpress-v9/);
  assert.match(launcher, /scroll-snap-type:none!important/);
  assert.match(launcher, /setTimeout\(\(\)=>\{[\s\S]{0,120}480\)/);
});

test("canonical stylesheet loads after legacy styles and is packaged for web and Android", () => {
  assert.match(personal, /kulshi-canonical-ui\.css/);
  assert.match(personal, /appendChild\(link\)/);
  assert.match(prepare, /"kulshi-canonical-ui\.css"/);
});

test("centered home brand bar is hidden and the three-line menu stays in the upper-right tools area", () => {
  assert.match(css, /#appView #home>\.alam-home-brand,[\s\S]*?display:none!important/);
  assert.match(css, /#bashaSideTools\.basha-side-tools[\s\S]*?position:fixed!important/);
  assert.match(launcher, /tools\.innerHTML=[\s\S]{0,180}bashaMenuToggle/);\n  assert.match(launcher, /brand\.parentElement\.insertBefore\(tools,brand\)/);
  assert.doesNotMatch(launcher, /brand\.insertBefore\(menu,brand\.firstChild\)/);
});

test("all approved product posts load without a fixed 500-item cap and unknown categories remain visible", () => {
  assert.match(launcher, /db\.collection\("listings"\)\.where\("status","in",statuses\)\.onSnapshot/);
  assert.doesNotMatch(launcher, /collection\("listings"\)[^;]{0,180}\.limit\(500\)/);
  assert.match(launcher, /const present=\[\.\.\.new Set\(listings\.map\(x=>normalizeListingCategory\(x\.category\)\)\)\]/);
  assert.match(launcher, /activeMarketplaceType==="all"\|\|x\.sellerRole===activeMarketplaceType/);
});

test("the ten pinned main sections are hidden from every secondary page", () => {
  assert.match(launcher, /id="kulshi-categories-page-grid-restore-v17"[\s\S]*?#appView #mainSectionsPage\.page\.active \.main-sections-grid,[\s\S]*?display:none!important/);
  assert.match(launcher, /#appView \.page:not\(#home\) \.main-section-card\s*\{\s*display:none!important/);
  assert.match(launcher, /#appView \.page:not\(#home\) \.main-sections-grid/);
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
