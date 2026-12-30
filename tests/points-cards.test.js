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

test("one member point equals 250 IQD and app fees convert to whole points", () => {\n  assert.match(backend, /const POINT_VALUE_IQD = 250/);\n  assert.match(backend, /Math\\.ceil\\(feeIQD \\/ POINT_VALUE_IQD\\)/);\n  assert.match(ui, /كل نقطة تساوي 250/);\n  assert.match(ui, /تعادل /);\n});\n\ntest("approved points card packages preserve the three exact IQD prices and points", () => {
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
    ["pointsCardPaymentReferences", /match \/pointsCardPaymentReferences\/\{referenceId\} \{[\s\S]*?\n    \}/]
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
