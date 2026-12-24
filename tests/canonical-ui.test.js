import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("kulshi-canonical-ui.css", "utf8");
const launcher = readFileSync("index.html", "utf8");
const personal = readFileSync("kulshi-personal-features.js", "utf8");
const prepare = readFileSync("scripts/prepare-web-assets.js", "utf8");
const firestoreRules = readFileSync("firestore.rules", "utf8");
const storageRules = readFileSync("storage.rules", "utf8");

test("homepage shows all eighteen service categories as four-column square tiles", () => {
  const start = launcher.indexOf('<section class="kulshi-sections-box"');
  const end = launcher.indexOf("</section>", start);
  assert.ok(start >= 0 && end > start, "the homepage services section exists");
  const section = launcher.slice(start, end);
  const indexes = [...section.matchAll(/onclick="openService\((\d+)\)"/g)].map(m => Number(m[1]));
  assert.deepEqual(indexes, Array.from({ length: 18 }, (_, i) => i));
  assert.equal((launcher.match(/id="kulshiHomeCategoryGrid"/g) || []).length, 1,
    "there must be one homepage service grid");
  assert.match(launcher, /kulshi-home-18-service-order-v2/);
  assert.doesNotMatch(launcher, /grid\.innerHTML=markup/,
    "the category-order controller must not replace the approved service buttons");
  assert.match(css, /FINAL HOME SECTION GRID OVERRIDE v3/);
  assert.match(css, /\.kulshi-sections-box \.phone-section-grid\{[\s\S]*?display:grid!important;[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
  assert.match(css, /\.phone-section-grid>\.phone-section-icon\{[\s\S]*?aspect-ratio:1\/1!important/);
  assert.match(launcher, /showPage\('transport'\)/, "taxi and delivery remains a separate section");
  assert.match(launcher, /d1\.nextElementSibling!==quicklinks/);
  assert.match(launcher, /quicklinks\.nextElementSibling!==grid/);
});

test("all eighteen service indexes have matching service records and Arabic labels", () => {
  const start = launcher.indexOf("const services=[");
  const end = launcher.indexOf("\n];", start);
  assert.ok(start >= 0 && end > start, "service catalog exists");
  const records = [...launcher.slice(start, end).matchAll(/\{id:"[^"]+",icon:"[^"]+"/g)];
  assert.equal(records.length, 18);
  const labelsStart = launcher.indexOf("serviceNames:[");
  const labelsEnd = launcher.indexOf("],serviceDescs:", labelsStart);
  assert.ok(labelsStart >= 0 && labelsEnd > labelsStart);
  const labels = launcher.slice(labelsStart + "serviceNames:[".length, labelsEnd);
  assert.equal((labels.match(/"(?:[^"\\]|\\.)*"/g) || []).length, 18);
  assert.match(launcher, /function openService\(i\)/);
});

test("canonical stylesheet loads after legacy styles and is packaged for web and Android", () => {
  assert.match(personal, /kulshi-canonical-ui\.css/);
  assert.match(personal, /appendChild\(link\)/);
  assert.match(prepare, /"kulshi-canonical-ui\.css"/);
});

test("the side menu remains available at the upper-right without relying on obsolete DOM insertion code", () => {
  assert.match(css, /#bashaSideTools\.basha-side-tools[\s\S]*?position:fixed!important/);
  assert.match(css, /right:max\(10px,env\(safe-area-inset-right\)\)!important/);
  assert.match(launcher, /id="bashaSideTools"/);
  assert.match(launcher, /id="bashaMenuToggle"/);
});

test("approved product listings retain unknown categories and seller-role filtering", () => {
  assert.match(launcher, /db\.collection\("listings"\)\.where\("status","in",statuses\)\.onSnapshot/);
  assert.doesNotMatch(launcher, /collection\("listings"\)[^;]{0,180}\.limit\(500\)/);
  assert.match(launcher, /present\.forEach\(key=>\{if\(!groups\.includes\(key\)\)groups\.push\(key\);\}\)/);
  assert.match(launcher, /activeMarketplaceType==="all"\|\|x\.sellerRole===activeMarketplaceType/);
});

test("personal category reordering uses a deliberate long-press and saves the user's order", () => {
  assert.match(launcher, /holdTimer=setTimeout\(\(\)=>\{/);
  assert.match(launcher, /\},480\);/);
  assert.match(launcher, /homeCategoryOrder:order\.slice\(\)/);
  assert.match(launcher, /kulshi_home_category_order_/);
});

test("product listings and pharmacy delivery location use unique DOM ids", () => {
  assert.equal((launcher.match(/id="homeCustomerListings"/g) || []).length, 1,
    "only the visible customer listings container owns the active id");
  assert.match(launcher, /id="homeCustomerListingsLegacyHidden"/);
  assert.match(launcher, /id="pharmacyCaptureDeliveryLocation"/);
  assert.match(launcher, /id="pharmacyDeliveryLocationState"/);
  assert.match(launcher, /\$\("pharmacyCaptureDeliveryLocation"\)\.onclick/);
  assert.match(launcher, /\$\("pharmacyDeliveryLocationState"\)\.textContent/);
});

test("Friday Market has a working rule-compatible post publisher and matching media limits", () => {
  assert.match(launcher, /function publishPost\(event\)/);
  assert.match(launcher, /form\.addEventListener\("submit",publishPost\)/);
  assert.match(launcher, /db\.collection\("feedPosts"\)\.doc\(\)/);
  assert.match(launcher, /ownerUid:user\.uid,ownerName,ownerPhoto,kind:"post",caption:text/);
  assert.match(launcher, /status:"active",[\s\S]{0,100}createdAt:firebase\.firestore\.FieldValue\.serverTimestamp\(\)/);
  assert.match(launcher, /duration>60/);
  assert.match(launcher, /file\.size>=25\*1024\*1024/);
  assert.doesNotMatch(launcher, /file\.size>50\*1024\*1024/);
});

test("Friday Market group chat media limits match Storage rules and cap videos at one minute", () => {
  assert.match(launcher, /function videoSeconds\(file\)/);
  assert.match(launcher, /await videoSeconds\(file\)>60/);
  assert.match(launcher, /file\.size>=25\*1024\*1024/);
  assert.doesNotMatch(launcher, /file\.size>50\*1024\*1024/);
});

test("Friday Market comment payload, Firestore rules and Storage voice MIME types stay aligned", () => {
  assert.match(launcher, /mediaPath:"",mediaUrl:"",mediaType:"",replyTo:"",replyPreview:""/);
  assert.match(firestoreRules, /'uid', 'userName', 'text', 'mediaPath', 'mediaUrl', 'mediaType'/);
  assert.match(firestoreRules, /market-comments\//);
  assert.match(firestoreRules, /replyPreview/);
  assert.ok(storageRules.includes("audio/(webm|mp4|mpeg|ogg|wav|aac|3gpp)(;[a-zA-Z0-9=.+-]+)*"));
  assert.match(storageRules, /audio\/\(webm\|mp4\|mpeg\|ogg\|wav\|aac\|3gpp\)\(;\[a-zA-Z0-9=\.\+-\]\+\)\*/);
});

test("login keeps Firebase local persistence without an inert remember-me checkbox", () => {
  assert.match(launcher, /Auth\.Persistence\.LOCAL/);
  assert.match(launcher, /يبقى تسجيل الدخول محفوظاً حتى تختار تسجيل الخروج/);
  assert.doesNotMatch(launcher, /id="rememberLogin"/);
  assert.match(launcher, /id="togglePasswordBtn"/);
  assert.match(launcher, /id="forgotPasswordBtn"/);
  assert.match(launcher, /id="facebookLoginBtn"/);
  assert.match(launcher, /id="showPhoneLoginBtn"/);
  assert.match(launcher, /id="adminModeBtn"/);
});
