"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
const ui = fs.readFileSync(path.join(root, "points-cards-admin.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const prep = fs.readFileSync(path.join(root, "scripts", "prepare-web-assets.js"), "utf8");
const androidWorkflow = fs.readFileSync(path.join(root, ".github", "workflows", "build-android.yml"), "utf8");
const debugAndroidWorkflow = fs.readFileSync(path.join(root, ".github", "workflows", "build-android-debug.yml"), "utf8");

function ruleBlock(name, next) {
  const start = rules.indexOf("match /" + name + "/{");
  assert.ok(start >= 0, "missing rules for " + name);
  const end = rules.indexOf(next, start);
  return rules.slice(start, end < 0 ? rules.length : end);
}

test("points manager UI parses as valid JavaScript", () => {
  assert.doesNotThrow(() => new Function(ui));
});

test("points packages preserve the approved values and 250 IQD accounting unit", () => {
  assert.match(ui, /points_5/);
  assert.match(ui, /points:5,priceIQD:5500/);
  assert.match(ui, /points:10,priceIQD:10500/);
  assert.match(ui, /points:15,priceIQD:15500/);
  assert.match(ui, /كل نقطة تساوي 250/);
});

test("members can only create their own pending requests with exact fixed packages", () => {
  const block = ruleBlock("pointsCardPurchases", "match /memberPoints/{");
  assert.match(block, /allow create: if signedIn\(\)/);
  assert.match(block, /request.resource.data.uid == request.auth.uid/);
  assert.match(block, /status == 'pending_review'/);
  assert.match(block, /salesEnabled', false\) == true/);
  assert.match(block, /redemptionEnabled', false\) == true/);
  assert.match(block, /points_5/);
  assert.match(block, /pointsCardPricing/);
  assert.match(block, /priceIQD % 250 == 0/);
  assert.match(block, /5500/);
  assert.match(block, /10500/);
  assert.match(block, /15500/);
  assert.match(block, /allow read: if isAdmin\(\) \|\|/);
  assert.match(block, /allow update: if isAdmin\(\)/);
  assert.match(block, /allow delete: if false/);
});

test("only manager identities can write balances, immutable credit ledger and unique receipt registry", () => {
  const balance = ruleBlock("memberPoints", "match /memberPointsLedger/{");
  const ledger = ruleBlock("memberPointsLedger", "match /pointsCardPaymentReferences/{");
  const refs = ruleBlock("pointsCardPaymentReferences", "match /wallets/{");
  assert.match(balance, /allow create, update: if isAdmin\(\)/);
  assert.match(balance, /balancePoints >= 0/);
  assert.match(ledger, /allow create: if isAdmin\(\)/);
  assert.match(ledger, /type == 'card_purchase_credit'/);
  assert.match(ledger, /allow update, delete: if false/);
  assert.match(refs, /allow create: if isAdmin\(\)/);
  assert.match(refs, /allow update, delete: if false/);
});

test("manager credits happen in a single Firestore transaction after exact receipt confirmation", () => {
  assert.match(ui, /runTransaction\(async tx/);
  assert.match(ui, /receivedAmountIQD/);
  assert.match(ui, /referenceSnap\.exists/);
  assert.match(ui, /tx\.set\(balanceRef/);
  assert.match(ui, /tx\.set\(ledgerRef/);
  assert.match(ui, /tx\.set\(refRef/);
  assert.match(ui, /tx\.update\(purchaseRef/);
  assert.match(ui, /SHA-256/);
  assert.match(ui, /kulshiPointsPricingPanel/);
  assert.match(ui, /pointsCardPricing/);
  assert.match(ui, /confirmedBy:uid\(\)/);
});

test("the member interface clearly keeps point spending disabled until trusted fee settlement exists", () => {
  assert.match(ui, /لا تحوّل أي مبلغ ولا ترسل طلب شراء حالياً/);
  assert.match(ui, /purchasesEnabled/);
  assert.doesNotMatch(ui, /httpsCallable/);
});

test("manager segmentation groups consumers and the required provider types without duplicating UIDs", () => {
  for (const role of ["taxi","delivery","doctors","pharmacies","traders","consumers","stadiums","offices","teachers","restaurants"]) {
    assert.ok(ui.includes('["' + role + '"'), "missing member group " + role);
  }
  assert.match(ui, /const byUid=new Map\(\)/);
  assert.match(ui, /users\.docs\.forEach/);
  assert.match(ui, /providers\.docs\.forEach/);
});

test("points UI is loaded and copied into Android and OTA web assets", () => {
  assert.match(html, /points-cards-admin\.js/);
  assert.match(prep, /"points-cards-admin\.js"/);
});

test("both APK publishing workflows require a protected keystore and matching installed-app certificate", () => {
  for (const workflow of [androidWorkflow, debugAndroidWorkflow]) {
    assert.match(workflow, /ANDROID_DEBUG_KEYSTORE_BASE64/);
    assert.match(workflow, /ANDROID_RELEASE_CERT_SHA256/);
    assert.match(workflow, /release_eligible == 'true'/);
    assert.doesNotMatch(workflow, /actions\/cache@v4/);
  }
});
