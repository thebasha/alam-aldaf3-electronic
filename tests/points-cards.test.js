"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const backend = fs.readFileSync(path.join(root, "functions", "index.js"), "utf8");
const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
const ui = fs.readFileSync(path.join(root, "points-cards-admin.js"), "utf8");
const prep = fs.readFileSync(path.join(root, "scripts", "prepare-web-assets.js"), "utf8");
const unified = fs.readFileSync(path.join(root, "kulshi-approved-unified.js"), "utf8");

const block = backend.slice(backend.indexOf("const POINTS_CARD_PACKAGES"), backend.indexOf("function normalizeManagerRole"));

test("one member point equals exactly 250 IQD without rounding up fees", () => {
  assert.match(backend, /const POINT_VALUE_IQD = 250/);
  assert.match(backend, /feeIQD % POINT_VALUE_IQD !== 0/);
  assert.match(backend, /return feeIQD \/ POINT_VALUE_IQD/);
  assert.match(backend, /async function debitMemberPointsInTransaction/);
  assert.match(ui, /كل نقطة تساوي 250/);
  assert.match(ui, /تعادل /);
});

test("approved points card packages preserve the three exact IQD prices and points", () => {
  assert.match(block, /points_5:\s*\{ points: 5, priceIQD: 5500 \}/);
  assert.match(block, /points_10:\s*\{ points: 10, priceIQD: 10500 \}/);
  assert.match(block, /points_15:\s*\{ points: 15, priceIQD: 15500 \}/);
});

test("purchase requests are authenticated, idempotent and fixed to SuperQi", () => {
  const fn = backend.slice(backend.indexOf("exports.requestPointsCardPurchase"), backend.indexOf("exports.getMyPointsBalance"));
  assert.match(fn, /requireUser\(request\)/);
  assert.match(fn, /uid \+ \":points-card:\" \+ requestId/);
  assert.match(fn, /paymentMethod: \"superqi\"/);
  assert.match(fn, /status: \"pending_review\"/);
  assert.match(fn, /old.packageId !== packageId \|\| old.paymentReference !== paymentReference.trim\(\)/);
});

test("points are credited only after manager confirms the exact received amount and unique receipt", () => {
  const fn = backend.slice(backend.indexOf("exports.reviewPointsCardPurchase"), backend.indexOf("function normalizeManagerRole"));
  assert.match(fn, /requireAdmin\(request\)/);
  assert.match(fn, /receivedConfirmed !== true/);
  assert.match(fn, /receivedAmountIQD !== pack.priceIQD/);
  assert.match(fn, /pointsCardPaymentReferences/);
  assert.match(fn, /tx\.create\(referenceRef/);
  assert.match(fn, /balancePoints: oldBalance \+ pack.points/);
  assert.match(fn, /tx\.create\(db\.doc\(\"memberPointsLedger\//);
  assert.match(fn, /purchase\.status !== \"pending_review\"/);
});

test("member points, purchases and ledger are server-write-only and owner-readable", () => {
  for (const [name, pattern] of [
    ["memberPoints", /match \/memberPoints\/\{uid\} \{[\s\S]*?\n    \}/],
    ["memberPointsLedger", /match \/memberPointsLedger\/\{entryId\} \{[\s\S]*?\n    \}/],
    ["pointsCardPurchases", /match \/pointsCardPurchases\/\{purchaseId\} \{[\s\S]*?\n    \}/],
    ["pointsCardPaymentReferences", /match \/pointsCardPaymentReferences\/\{referenceId\} \{[\s\S]*?\n    \}/],
    ["subscriptionPaymentReferences", /match \/subscriptionPaymentReferences\/\{referenceId\} \{[\s\S]*?\n    \}/],
    ["transportProviderSubscriptionPayments", /match \/transportProviderSubscriptionPayments\/\{paymentId\} \{[\s\S]*?\n    \}/]
  ]) {
    const match = rules.match(pattern);
    assert.ok(match, "missing rules for " + name);
    assert.match(match[0], /allow (?:read, )?write: if false/);
  }
});

test("member points are not added to the cash wallet transfer path", () => {
  const transfer = backend.slice(backend.indexOf("exports.transferWallet"), backend.indexOf("exports.requestWalletDeposit"));
  assert.doesNotMatch(transfer, /memberPoints|pointsCard/);
});

test("manager member segmentation includes requested provider and consumer groups", () => {
  const fn = backend.slice(backend.indexOf("function normalizeManagerRole"), backend.length);
  for (const role of ["taxi","doctors","pharmacies","traders","consumers","stadiums","offices","teachers","restaurants"]) {
    assert.ok(fn.includes(role), "missing manager group " + role);
  }
  assert.match(fn, /requireAdmin\(request\)/);
  assert.match(fn, /usersSnap\.size === 500/);
});

test("points purchase and manager interfaces are included in web and OTA assets", () => {
  assert.match(ui, /بطاقات نقاط وعمولات/);
  assert.match(ui, /أصحاب التكسي/);
  assert.match(ui, /reviewPointsCardPurchase/);
  assert.match(prep, /\"points-cards-admin\.js\"/);
  assert.match(unified, /points-cards-admin\.js/);
});

test("subscription activation debits points atomically or verifies exact received receipt", () => {
  const fn = backend.slice(backend.indexOf("exports.activateMemberSubscription"), backend.indexOf("function normalizeManagerRole"));
  assert.match(fn, /requireAdmin\(request\)/);
  assert.match(fn, /debitMemberPointsInTransaction\(tx, subscriptionId, planPriceIQD/);
  assert.match(fn, /receivedAmountIQD !== planPriceIQD/);
  assert.match(fn, /subscriptionPaymentReferences/);
  assert.match(fn, /lastPaymentRequestId/);
});

test("stadium and taxi platform fees can use points without charging product or fare amounts", () => {
  const stadium = backend.slice(backend.indexOf("exports.payStadiumBooking"), backend.indexOf("exports.payWithWallet"));
  const taxi = backend.slice(backend.indexOf("exports.acceptTransportProviderOffer"), backend.indexOf("exports.acceptTransportProviderRequest"));
  assert.match(stadium, /debitMemberPointsInTransaction\(tx, feePayerUid, bookingFeeIQD/);
  assert.match(stadium, /customerDebitIQD = booking.totalIQD/);
  assert.match(taxi, /debitMemberPointsInTransaction\(tx, providerUid, feeIQD/);
  assert.match(taxi, /agreedFareIQD: offer.fareIQD/);
});

test("taxi acceptance uses server-side fee validation and atomic points or wallet settlement", () => {
  const fn = backend.slice(backend.indexOf("exports.acceptTaxiRequest"), backend.indexOf("exports.acceptTransportProviderRequest"));
  assert.match(fn, /requireUser\(request\)/);
  assert.match(fn, /appSettings\/taxiDelivery/);
  assert.match(fn, /data\.commissionIQD !== feeIQD/);
  assert.match(fn, /debitMemberPointsInTransaction\(tx, providerUid, feeIQD/);
  assert.match(fn, /walletTransactions\/taxi_/);
  assert.match(fn, /status: "accepted"/);
});

test("subscription payment with points is separate from product payments", () => {
  const fn = backend.slice(backend.indexOf("exports.payWithWallet"), backend.indexOf("Wallet identity verification"));
  assert.match(fn, /paymentMethod === "points"/);
  assert.match(fn, /purpose !== "subscription"/);
  assert.match(fn, /debitMemberPointsInTransaction\(tx, uid, amountIQD/);
});

test("transport provider subscription grants debit points in the same transaction", () => {
  const fn = backend.slice(backend.indexOf("exports.grantTransportProviderSubscription"), backend.indexOf("exports.submitTransportProviderOffer"));
  assert.match(fn, /validRequestId\(requestId\)/);
  assert.match(fn, /debitMemberPointsInTransaction\(tx, uid, priceIQD/);
  assert.match(fn, /transportProviderSubscriptionPayments/);
  assert.match(fn, /subscriptionStatus: "active"/);
});
