"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const backend = fs.readFileSync(path.join(root, "functions", "index.js"), "utf8");
const reviewStart = backend.indexOf("exports.reviewWalletDeposit");
const reviewEnd = backend.indexOf("exports.requestWalletWithdrawal", reviewStart);
const review = backend.slice(reviewStart, reviewEnd);

test("wallet deposit approval requires explicit receipt confirmation and reference", () => {
  assert.match(review, /receivedConfirmed !== true/);
  assert.match(review, /receivedAmountIQD !== totalDueIQD/);
  assert.match(review, /receivedReference\.trim\(\)/);
  assert.match(review, /receivedConfirmed: true/);
});

test("admin UI checks actual received amount and reference before approval", () => {
  assert.match(html, /أدخل المبلغ الذي استلمته فعلياً من العميل/);
  assert.match(html, /أدخل مرجع التحويل\/الإيصال الذي تحققت منه فعلياً/);
  assert.match(html, /أن المبلغ وصل فعلياً إلى حساب متجر الباشا\/المكتب/);
  assert.match(html, /receivedConfirmed:true/);
});
