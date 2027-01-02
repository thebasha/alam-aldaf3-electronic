import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("kulshi-canonical-ui.css", "utf8");
const launcher = readFileSync("index.html", "utf8");
const personal = readFileSync("kulshi-personal-features.js", "utf8");
const prepare = readFileSync("scripts/prepare-web-assets.js", "utf8");

test("the homepage keeps exactly twenty original section buttons and no legacy fourteen-section renderer", () => {
  const start = launcher.indexOf('id="kulshiHomeCategoryGrid"');
  const end = launcher.indexOf("</div>", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const grid = launcher.slice(start, end);
  assert.equal((grid.match(/<button class="phone-section-icon"/g) || []).length, 20);
  assert.doesNotMatch(launcher, /kulshi-home-14-category-strip-v1/);
  assert.doesNotMatch(launcher, /kulshi-home-category-four-across-v7|kulshi-home-category-app-drawer-v8|kulshi-home-category-smooth-longpress-v9/);
  assert.match(launcher, /kulshi-home-category-order-v2/);
});

test("canonical stylesheet loads after legacy styles and is packaged for web and Android", () => {
  assert.match(personal, /kulshi-canonical-ui\.css/);
  assert.match(personal, /appendChild\(link\)/);
  assert.match(prepare, /"kulshi-canonical-ui\.css"/);
});

test("centered home brand bar is hidden and the three-line menu stays in the upper-right tools area", () => {
  assert.match(css, /#appView #home>\.alam-home-brand,[\s\S]*?display:none!important/);
  assert.match(css, /#bashaSideTools\.basha-side-tools[\s\S]*?position:fixed!important/);
  assert.match(launcher, /tools\.innerHTML=[\s\S]{0,180}bashaMenuToggle/);
  assert.match(launcher, /brand\.parentElement\.insertBefore\(tools,brand\)/);
  assert.doesNotMatch(launcher, /brand\.insertBefore\(menu,brand\.firstChild\)/);
});

test("all approved product posts load without a fixed 500-item cap and unknown categories remain visible", () => {
  assert.match(launcher, /db\.collection\("listings"\)\.where\("status","in",statuses\)\.onSnapshot/);
  assert.doesNotMatch(launcher, /collection\("listings"\)[^;]{0,180}\.limit\(500\)/);
  assert.match(launcher, /const present=\[\.\.\.new Set\(listings\.map\(x=>normalizeListingCategory\(x\.category\)\)\)\]/);
  assert.match(launcher, /activeMarketplaceType==="all"\|\|x\.sellerRole===activeMarketplaceType/);
});

test("secondary sections page contains no duplicate section cards", () => {
  const start = launcher.indexOf('<section id="mainSectionsPage"');
  const end = launcher.indexOf('</section>', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(launcher.slice(start, end), /class="main-section-card"/);
  assert.match(launcher.slice(start, end), /الأقسام معروضة في الصفحة الرئيسية فقط/);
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




test("legacy styles cannot hide the canonical homepage grid or recreate an old dock", () => {
  const square = readFileSync("kulshi-home-square-layout.css", "utf8");
  const refreshCss = readFileSync("kulshi-refresh.css", "utf8");
  assert.doesNotMatch(square, /#appView #home #kulshiHomeCategoryGrid\s*\{\s*display:none!important/);
  assert.doesNotMatch(refreshCss, /#kulshiOfficialDock|Official five-destination navigation/);
  assert.doesNotMatch(launcher, /kulshi-home-14-category-strip-v1/);
  assert.match(refreshCss, /\.kulshi-official-dock/);
});

test("the official bottom navigation uses the six approved destinations in RTL order", () => {
  const refresh = readFileSync("kulshi-refresh.js", "utf8");
  for (const tab of ["home", "traders", "offices", "consumer", "taxi", "cart"]) {
    assert.ok(refresh.includes('data-kulshi-tab="' + tab + '"'), "missing approved tab: " + tab);
  }
  for (const label of ["الرئيسية", "التجار", "المكاتب", "المستهلك", "التكسي", "سلة الطلبات"]) {
    assert.ok(refresh.includes("<b>" + label + "</b>"), "missing approved tab label: " + label);
  }
  assert.match(refresh, /openCommunityListings\("trader"\)/);
  assert.match(refresh, /openCommunityListings\("office"\)/);
  assert.match(refresh, /page\("customer-ads"\)/);
  assert.match(refresh, /taxiDeliveryPage/);
  assert.match(refresh, /page\("cart"\)/);
  assert.match(refresh, /grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(refresh, /kulshi-legacy-nav-hidden/);
  assert.match(refresh, /kulshiClickBound/);
});

test("homepage permanently keeps all twenty approved section shortcuts", () => {
  const start = launcher.indexOf('id="kulshiHomeCategoryGrid"');
  const end = launcher.indexOf("</div>", start);
  assert.notEqual(start, -1, "the canonical homepage section grid must exist");
  assert.notEqual(end, -1, "the canonical homepage section grid must close");
  const grid = launcher.slice(start, end);
  const items = grid.match(/<button class="phone-section-icon"/g) || [];
  assert.equal(items.length, 20, "all twenty homepage sections must remain visible");
  for (const label of [
    "تكسي وتوصيل ونقليات", "الطلبات ومتابعة الطلبات", "التسوق والمنتجات",
    "الأطباء والعيادات", "التجار والمحلات", "المكاتب والخدمات",
    "المدرسون والطلاب", "الملاعب والحجوزات", "العمل والوظائف",
    "العقارات والبناء", "الطاقة الشمسية والكهربائيات", "المطاعم والمواد الغذائية",
    "الصيدليات", "الطلبات الطبية والحجوزات", "قطع الغيار والصيانة",
    "الهواتف والإكسسوارات", "السيارات والدراجات", "سوق الجمعة والمنشورات",
    "البحث الذكي بالاسم والصورة", "الطيور والحيوانات الأليفة"
  ]) assert.ok(grid.includes(label), `missing homepage section: ${label}`);
});

test("homepage category grid and feed media regression guard remain in the final override stylesheet", () => {
  assert.match(launcher, /<style id="kulshi-home-20-sections-and-feed-media-fix-v1">/);
  assert.match(launcher, /#appView #home #kulshiHomeCategoryGrid\{display:grid!important;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
  assert.match(launcher, /#appView #home #kulshiUnifiedFeed \.fm-media,#appView #fridayMarketPage \.fm-media\{[^}]*width:100%!important;[^}]*min-height:220px!important/);
  assert.match(launcher, /#appView #home #kulshiUnifiedFeed #fmPosts,#appView #fridayMarketPage #fmPosts\{display:grid!important/);
});

test("side drawer exposes every digital top-up category and special service through its live handlers", () => {
  assert.match(launcher, /🎮 البطاقات والشحن والاتصالات/);
  for (const service of ["2", "3", "5", "6"]) {
    assert.ok(launcher.includes(`data-basha-service="${service}"`), `missing digital service index: ${service}`);
  }
  for (const service of ["promotion-marketing", "free-calling"]) {
    assert.ok(launcher.includes(`data-basha-special="${service}"`), `missing special service: ${service}`);
  }
  assert.match(launcher, /drawer\.querySelectorAll\("\[data-basha-special\]"\)/);
  assert.match(launcher, /openSpecialService\(id,/);
});

test("merchant order basket is available from the bottom cart tab and prints each buyer's grouped preparation list", () => {
  const start = launcher.indexOf('<script id="basha-seller-orders">');
  const end = launcher.indexOf('</script>', start);
  assert.ok(start >= 0 && end > start);
  const sales = launcher.slice(start, end);
  assert.match(sales, /cart\.querySelector\("\.store-head"\)/);
  assert.match(sales, /where\("sellerUid","==",user\.uid\)/);
  assert.match(sales, /orderGroupId\|\|o\.id/);
  assert.match(sales, /buyerName/);
  assert.match(sales, /data-basha-print-seller-order/);
  assert.match(sales, /function printGroup/);
});
