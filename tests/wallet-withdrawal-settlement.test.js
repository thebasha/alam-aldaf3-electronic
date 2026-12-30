"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const backend = fs.readFileSync(path.join(root, "functions", "index.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const start = backend.indexOf("exports.reviewWalletWithdrawal");
const end = backend.indexOf("\n});", start) + 4;
const review = backend.slice(start, end);

test("withdrawal approval requires explicit payout confirmation, exact amount and reference", () => {
  assert.match(review, /payoutConfirmed !== true/);
  assert.match(review, /payoutAmountConfirmedIQD !== payoutAmountIQD/);
  assert.match(review, /typeof payoutReference !== "string"/);
  assert.match(review, /payoutConfirmed: true/);
  assert.match(review, /payoutReference/);
});

test("withdrawal payout references cannot be reused", () => {
  assert.match(review, /walletPayoutReferences\//);
  assert.match(review, /if \(priorPayoutRef\.exists\)/);
  assert.match(review, /tx\.create\(payoutRef/);
});

test("rejected reserved withdrawals refund the held balance exactly once", () => {
  assert.match(review, /if \(d\.reservedAt\)/);
  assert.match(review, /type: "withdrawal_refund"/);
  assert.match(review, /status: "rejected"/);
});

test("manager interface requests real payout confirmation and reference", () => {
  assert.match(html, /أؤكد أنني نفذت الدفع فعلياً للمستفيد/);
  assert.match(html, /مرجع التحويل الخارجي/);
  assert.match(html, /payoutAmountConfirmedIQD:paid/);
  assert.match(html, /payoutConfirmed:true/);
});
