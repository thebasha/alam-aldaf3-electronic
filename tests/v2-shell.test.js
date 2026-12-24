const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html = fs.readFileSync("v2/index.html", "utf8");
const css = fs.readFileSync("v2/styles.css", "utf8");
const js = fs.readFileSync("v2/app.js", "utf8");
const firebase = fs.readFileSync("v2/firebase.js", "utf8");
const repositories = fs.readFileSync("v2/repositories.js", "utf8");
const transportUi = fs.readFileSync("v2/transport-provider.js", "utf8");
const functions = fs.readFileSync("functions/index.js", "utf8");
const rules = fs.readFileSync("firestore.rules", "utf8");

test("V2 shell keeps exactly twelve pinned categories on the home screen", () => {
  const home = html.match(/id="homeSections"[^>]*>([\\s\\S]*?)<\\/div>/);
  assert.ok(home, "home sections grid exists");
  const count = (home[1].match(/class="section-tile" data-section=/g) || []).length;
  assert.equal(count, 12);
  assert.match(home[1], /data-section="assistant"/);
  assert.match(html, /data-section="digitalTopup"/);
  assert.match(html, /data-section="promotion"/);
  assert.doesNotMatch(html.match(/id="allSections"[^>]*>([\\s\\S]*?)<\\/div>/)?.[1] || "", /data-section=/);
});

test("V2 shell has separate destinations, back navigation and direct section routing", () => {
  for (const id of ["home", "sections", "store", "posts", "profile"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
    assert.match(html, new RegExp('data-page="' + id + '"'));
  }
  assert.match(html, /id="navBack"/);
  assert.match(html, /id="detailTitle"/);
  assert.match(js, /function openSection\\(key\\)/);
  assert.match(js, /KulshiTransportProvider\\.render/);
});

test("V2 connects to the existing Firebase project and supports email and phone auth", () => {
  assert.match(html, /firebase-app-compat/);
  assert.match(html, /firebase-functions-compat/);
  assert.match(html, /authPhone/);
  assert.match(firebase, /projectId: "alam-aldaf3-electronic-922f5"/);
  assert.match(firebase, /sendPhoneCode/);
  assert.match(firebase, /confirmPhoneCode/);
  assert.match(repositories, /collection\("users"\)/);
  assert.match(repositories, /collection\("orders"\)/);
});

test("V2 repositories do not directly mutate financial balances", () => {
  assert.doesNotMatch(repositories, /\\.set\\(|\\.update\\(|\\.delete\\(/);
  assert.match(repositories, /callable\("ensureWallet"/);
  assert.match(transportUi, /acceptTransportProviderRequest/);
  assert.match(transportUi, /requestTransportProviderTopUp/);
});

test("provider wallet acceptance is server-authoritative and protected by Firestore rules", () => {
  for (const name of ["ensureTransportProviderWallet", "requestTransportProviderTopUp", "reviewTransportProviderTopUp", "setTransportProviderBillingMode", "upsertTransportProviderPackage", "grantTransportProviderSubscription", "acceptTransportProviderRequest", "ensureTransportProviderWalletForUser"]) {
    assert.match(functions, new RegExp("exports\\." + name + " = onCall"));
  }
  assert.match(functions, /TRANSPORT_PROVIDER_FEE_IQD = 500/);
  assert.match(functions, /providerWalletTransactions/);
  assert.match(rules, /match \/providerWallets\/{uid}[\\s\\S]*?allow write: if false;/);
  assert.match(rules, /match \/taxiRequests\/{requestId}[\\s\\S]*?allow update: if isAdmin\(\);/);
  assert.match(rules, /match \/transportRequests\/{requestId}[\\s\\S]*?allow update: if isAdmin\(\);/);
});

test("wallet fee rules match the approved one percent and withdrawal-on-top calculation", () => {
  assert.match(functions, /const commissionRatePercent = 1;/);
  assert.match(functions, /const totalDebitIQD = amountIQD \+ commissionIQD;/);
  assert.match(functions, /payoutAmountIQD: amountIQD/);
  assert.match(js, /إجمالي الخصم/);
});

test("V2 remains isolated and does not clear or recreate the existing Firebase data", () => {
  assert.doesNotMatch(firebase + js + repositories, /collection\([^)]*\)\\.delete/);
  assert.match(fs.readFileSync("v2/README.md", "utf8"), /لا تستبدل التطبيق الحالي/);
});

test("V2 keeps the compact responsive layout", () => {
  assert.match(css, /grid-template-columns:repeat\\(4,minmax\\(0,1fr\\)\\)/);
  assert.match(css, /grid-template-columns:repeat\\(6,minmax\\(0,1fr\\)\\)/);
});
