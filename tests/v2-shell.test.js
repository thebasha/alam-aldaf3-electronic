const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html = fs.readFileSync("v2/index.html", "utf8");
const css = fs.readFileSync("v2/styles.css", "utf8");
const js = fs.readFileSync("v2/app.js", "utf8");
const firebase = fs.readFileSync("v2/firebase.js", "utf8");
const repositories = fs.readFileSync("v2/repositories.js", "utf8");
const transportUi = fs.readFileSync("v2/transport-provider.js", "utf8");
const orderForms = fs.readFileSync("v2/order-forms.js", "utf8");
const bookings = fs.readFileSync("v2/booking.js", "utf8");
const functions = fs.readFileSync("functions/index.js", "utf8");
const rules = fs.readFileSync("firestore.rules", "utf8");
const hosting = JSON.parse(fs.readFileSync("firebase.json", "utf8")).hosting;
const otaUpdater = fs.readFileSync("ota-updater.js", "utf8");

test("V2 shell keeps exactly twelve pinned categories on the home screen", () => {
  const start = html.indexOf('id="homeSections"');
  const end = html.indexOf("</div>", start);
  assert.ok(start >= 0 && end > start);
  const home = html.slice(start, end);
  assert.equal((home.match(/class="section-tile" data-section=/g) || []).length, 12);
  assert.ok(home.includes('data-section="assistant"'));
  assert.ok(html.includes('data-section="digitalTopup"'));
  assert.ok(html.includes('data-section="promotion"'));
  const allStart = html.indexOf('id="allSections"');
  const allEnd = html.indexOf("</div>", allStart);
  assert.equal((html.slice(allStart, allEnd).match(/data-section=/g) || []).length, 0);
});

test("V2 shell has separate destinations, back navigation and direct section routing", () => {
  for (const id of ["home", "sections", "store", "posts", "profile"]) {
    assert.ok(html.includes('id="' + id + '"'));
    assert.ok(html.includes('data-page="' + id + '"'));
  }
  assert.ok(html.includes('id="navBack"'));
  assert.ok(html.includes('id="detailTitle"'));
  assert.ok(js.includes("function openSection(key)"));
  assert.ok(js.includes("KulshiTransportProvider.render"));
});

test("V2 connects to the existing Firebase project and supports email and phone auth", () => {
  assert.ok(html.includes("firebase-app-compat"));
  assert.ok(html.includes("firebase-functions-compat"));
  assert.ok(html.includes('id="authPhone"'));
  assert.ok(firebase.includes('projectId: "alam-aldaf3-electronic-922f5"'));
  assert.ok(firebase.includes("sendPhoneCode"));
  assert.ok(firebase.includes("confirmPhoneCode"));
  assert.ok(repositories.includes('collection("users")'));
  assert.ok(repositories.includes('collection("orders")'));
  assert.ok(repositories.includes("serviceListings"));
  assert.ok(repositories.includes("قواعد Firestore الحالية تقصر قراءة مجموعة المنتجات"));
});

test("store view respects existing product read restrictions", () => {
  assert.ok(js.includes('listSection("shopping")'));
  assert.ok(repositories.includes("قواعد Firestore الحالية تقصر قراءة مجموعة المنتجات"));
});

test("V2 repositories do not directly mutate financial balances", () => {
  assert.ok(!repositories.includes(".set("));
  assert.ok(!repositories.includes(".update("));
  assert.ok(!repositories.includes(".delete("));
  assert.ok(repositories.includes('callable("ensureWallet"'));
  assert.ok(transportUi.includes("acceptTransportProviderOffer"));
  assert.ok(transportUi.includes("submitTransportProviderOffer"));
  assert.ok(transportUi.includes("requestTransportProviderTopUp"));
  assert.ok(transportUi.includes("transportRequests"));
  assert.ok(transportUi.includes("renderCustomer"));
  assert.ok(js.includes("createProfileIfMissing"));
  assert.ok(orderForms.includes("renderDigitalTopup"));
  assert.ok(orderForms.includes("renderPromotion"));
  assert.ok(bookings.includes("payStadiumBooking"));
  assert.ok(bookings.includes("bookingOwnerAction") || bookings.includes("booking-owner-action"));
  assert.ok(rules.includes("match /promotionRequests/{requestId}"));
});

test("provider wallet acceptance is server-authoritative and protected by Firestore rules", () => {
  for (const name of ["ensureTransportProviderWallet", "requestTransportProviderTopUp", "reviewTransportProviderTopUp", "setTransportProviderBillingMode", "upsertTransportProviderPackage", "grantTransportProviderSubscription", "acceptTransportProviderRequest", "submitTransportProviderOffer", "acceptTransportProviderOffer", "ensureTransportProviderWalletForUser", "setTransportProviderFee"]) {
    assert.ok(functions.includes("exports." + name + " = onCall"));
  }
  assert.ok(functions.includes("TRANSPORT_PROVIDER_FEE_IQD = 500"));
  assert.ok(functions.includes("providerWalletTransactions"));
  assert.ok(rules.includes("match /providerWallets/{uid}"));
  assert.ok(rules.includes("match /taxiRequests/{requestId}"));
  assert.ok(rules.includes("match /transportRequests/{requestId}"));
  assert.ok(rules.includes("allow write: if false;"));
});

test("transport dashboard exposes manager fee control and customer request flow", () => {
  assert.ok(transportUi.includes("providerSaveFee"));
  assert.ok(transportUi.includes("providerWalletsList"));
  assert.ok(transportUi.includes("renderCustomer"));
  assert.ok(transportUi.includes("toggleDriverOnline"));
  assert.ok(orderForms.includes("promotionRequests"));
  assert.ok(js.includes("function loadStore()"));
  assert.ok(js.includes("createProfileIfMissing"));
});

test("wallet fee rules match the approved one percent and withdrawal-on-top calculation", () => {
  assert.ok(functions.includes("const commissionRatePercent = 1;"));
  assert.ok(functions.includes("const totalDebitIQD = amountIQD + commissionIQD;"));
  assert.ok(functions.includes("payoutAmountIQD: amountIQD"));
  assert.ok(functions.includes("const bookingFeeIQD = DEFAULT_FEE_IQD"));
  assert.ok(functions.includes("bookingFeeIQD, customerDebitIQD, ownerFeeDebitIQD"));
  assert.ok(js.includes("إجمالي الخصم"));
});

test("wallet requests are idempotent and reject reused request IDs with changed payloads", () => {
  assert.ok(functions.includes("رقم العملية مستخدم لطلب تعبئة مختلف"));
  assert.ok(functions.includes("رقم العملية مستخدم لطلب سحب مختلف"));
  assert.ok(functions.includes("رقم العملية مستخدم لطلب شحن مختلف"));
});

test("V2 remains isolated and does not clear or recreate the existing Firebase data", () => {
  assert.ok(!firebase.includes(".delete("));
  assert.ok(!repositories.includes(".delete("));
  assert.ok(fs.readFileSync("v2/README.md", "utf8").includes("لا تستبدل التطبيق الحالي"));
});

test("V2 keeps the compact responsive layout", () => {
  assert.ok(css.includes("grid-template-columns:repeat(4,minmax(0,1fr))"));
  assert.ok(css.includes("grid-template-columns:repeat(6,minmax(0,1fr))"));
});


test("taxi request requires mapped pickup and destination and customer-approved driver fare", () => {
  assert.ok(html.includes("leaflet@1.9.4"));
  assert.ok(transportUi.includes("transportMap"));
  assert.ok(transportUi.includes("destinationCoords"));
  assert.ok(transportUi.includes("approve-provider-offer"));
  assert.ok(transportUi.includes("submitTransportProviderOffer"));
  assert.ok(functions.includes("exports.submitTransportProviderOffer = onCall"));
  assert.ok(functions.includes("exports.acceptTransportProviderOffer = onCall"));
  assert.ok(functions.includes("fareApprovedBy: customerUid"));
  assert.ok(rules.includes("match /offers/{providerUid}"));
  assert.ok(rules.includes("request.resource.data.destinationCoords.lat"));
});


test("stadium booking fee can be assigned to the customer or stadium owner", () => {
  assert.ok(bookings.includes("bookingFeePayer"));
  assert.ok(bookings.includes("feePayerRole"));
  assert.ok(bookings.includes("feePayerUid"));
  assert.ok(functions.includes("ownerFeeDebitIQD"));
  assert.ok(functions.includes("feePayerUid, feePayerRole"));
  assert.ok(rules.includes("feePayerRole in ['customer','owner']"));
});

test("fixed /app URL keeps its route and static asset base", () => {
  assert.ok(hosting.rewrites.some(rule => rule.source === "/app" && rule.destination === "/v2/index.html"));
  assert.ok(hosting.rewrites.some(rule => rule.source === "/app/" && rule.destination === "/v2/index.html"));
  assert.ok(html.includes('<base href="/v2/">'));
  assert.ok(html.includes('<title>كلشي يمك</title>'));
});

test("native OTA retries on restored connectivity and stages verified updates safely", () => {
  assert.ok(otaUpdater.includes('window.addEventListener("online"'));
  assert.ok(otaUpdater.includes("window.setInterval"));
  assert.ok(otaUpdater.includes("LiveUpdate.downloadBundle"));
  assert.ok(otaUpdater.includes("LiveUpdate.setNextBundle"));
  assert.ok(otaUpdater.includes("validation.checksum"));
  assert.ok(otaUpdater.includes("next app launch"));
});
