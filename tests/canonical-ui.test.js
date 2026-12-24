import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("kulshi-canonical-ui.css", "utf8");
const launcher = readFileSync("index.html", "utf8");
const personal = readFileSync("kulshi-personal-features.js", "utf8");
const prepare = readFileSync("scripts/prepare-web-assets.js", "utf8");

test("home sections remain visible and bottom navigation follows approved RTL order", () => {
  const redesign = readFileSync("kulshi-redesign-v2.js", "utf8");
  const style = readFileSync("kulshi-redesign-v2.css", "utf8");
  assert.match(launcher, /kulshi-redesign-v2\.css/);
  assert.match(launcher, /kulshi-redesign-v2\.js/);
  assert.match(redesign, /kulshiRedesignAd/);
  assert.match(redesign, /data-kulshi-action="back"/);
  assert.match(redesign, /data-kulshi-action="menu"/);
  assert.match(redesign, /data-kulshi-page="bookings"/);
  assert.match(redesign, /data-kulshi-page="customer-ads"/);
  assert.match(redesign, /data-kulshi-page="transport"/);
  assert.match(redesign, /data-kulshi-page="cart"/);
  assert.doesNotMatch(style, /#home\.kulshi-home-clean>\*:not\(#kulshiRedesignAd\)/);
  assert.match(style, /#appView #home\.kulshi-home-clean>\*\{visibility:visible\}/);
  assert.match(style, /#appView #mainSectionsPage\.page\.active \.main-sections-grid\{display:grid!important/);
});

test("canonical stylesheet loads after legacy styles and is packaged for web and Android", () => {
  assert.match(personal, /kulshi-canonical-ui\.css/);
  assert.match(personal, /appendChild\(link\)/);
  assert.match(prepare, /"kulshi-canonical-ui\.css"/);
});

test("centered home brand bar is hidden and the three-line menu stays in the upper-right tools area", () => {
  assert.match(css, /#appView #home>\.alam-home-brand,[\s\S]*?display:none!important/);
  assert.match(css, /#bashaSideTools\.basha-side-tools[\s\S]*?position:fixed!important/);
  const redesign = readFileSync("kulshi-redesign-v2.js", "utf8");
  assert.match(redesign, /data-kulshi-action="menu"/);
  assert.match(redesign, /showPage\("mainSectionsPage"\)/);
  assert.doesNotMatch(redesign, /brand\.insertBefore\(menu,brand\.firstChild\)/);
});

test("all approved product posts load without a fixed 500-item cap and unknown categories remain visible", () => {
  assert.match(launcher, /db\.collection\("listings"\)\.where\("status","in",statuses\)\.onSnapshot/);
  assert.doesNotMatch(launcher, /collection\("listings"\)[^;]{0,180}\.limit\(500\)/);
  assert.match(launcher, /const present=\[\.\.\.new Set\(listings\.map\(x=>normalizeListingCategory\(x\.category\)\)\)\]/);
  assert.match(launcher, /activeMarketplaceType==="all"\|\|x\.sellerRole===activeMarketplaceType/);
});

test("legacy section suppression is overridden only for the redesigned launcher page", () => {
  const redesignStyle = readFileSync("kulshi-redesign-v2.css", "utf8");
  assert.match(launcher, /id="kulshi-categories-page-grid-restore-v17"/);
  assert.match(launcher, /#appView #mainSectionsPage\.page\.active \.main-sections-grid,[\s\S]*?display:none!important/);
  assert.match(redesignStyle, /#appView #mainSectionsPage\.page\.active \.main-sections-grid\{display:grid!important/);
  assert.match(redesignStyle, /#appView #mainSectionsPage\.page\.active \.main-section-card\{display:flex!important/);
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


test("marketplace discovery modes and AI-assisted catalog search are present", () => {
  for (const label of ["الكل", "صور", "فيديوهات", "أخبار", "فيديوهات قصيرة", "كتب", "المزيد", "محادثة في وضع AI"]) {
    assert.ok(launcher.includes(label), "missing marketplace discovery label: " + label);
  }
  assert.match(launcher, /kulshiAiForm/);
  assert.match(launcher, /window\.__kulshiDiscoveryType/);
});

test("product uploads use a square contain frame and modern compressed image formats", () => {
  assert.match(launcher, /const frame=1200/);
  assert.match(launcher, /canvas\.toDataURL\("image\/webp"/);
  assert.match(launcher, /canvas\.toDataURL\("image\/jpeg"/);
  assert.match(launcher, /out\.length<=180000/);
  assert.match(launcher, /drawW\)\/2\),Math\.round\(\(frame-drawH\)\/2\)/);
});


test("twenty-section layout uses four columns and one document-level scroll", () => {
  const style = readFileSync("kulshi-redesign-v2.css", "utf8");
  assert.match(style, /#appView #mainSectionsPage\.page\.active \.main-sections-grid(?:\.main-sections-grid)?\{[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
  assert.match(style, /#appView #home \.kulshi-phone-launcher,[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\))!important/);
  assert.match(style, /html,body\{min-height:100%!important;height:auto!important;overflow-x:hidden!important;overflow-y:auto!important\}/);
  assert.match(style, /#appView,#appView \.page\.active,#appView #home,#appView #mainSectionsPage\{[\s\S]*?overflow:visible!important/);
  assert.match(style, /\.main-sections-grid>\.main-section-card>small\{\s*display:none!important/);
});
