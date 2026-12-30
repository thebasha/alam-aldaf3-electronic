"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const backend = fs.readFileSync(path.join(root, "functions", "index.js"), "utf8");

test("wallet deposit and withdrawal UI quotes the approved 1% fee", () => {
  assert.match(html, /Math\.round\(amount\s*\*\s*0\.01\)/);
  assert.match(html, /Math\.round\(amountIQD\s*\*\s*0\.01\)/);
  assert.match(html, /عمولة 1%/);
  assert.match(html, /إجمالي الخصم من المحفظة/);
  assert.match(html, /عمولة التطبيق 1%/);
  assert.doesNotMatch(html, /Math\.round\(amount(?:IQD)?\s*\*\s*0\.05\)/);
});

test("server deposit and withdrawal requests independently enforce 1%", () => {
  const depositStart = backend.indexOf("exports.requestWalletDeposit");
  const withdrawalStart = backend.indexOf("exports.requestWalletWithdrawal");
  assert.notEqual(depositStart, -1);
  assert.notEqual(withdrawalStart, -1);
  const depositBlock = backend.slice(depositStart, withdrawalStart);
  const withdrawalBlock = backend.slice(withdrawalStart, backend.indexOf("exports.reviewWalletWithdrawal"));
  assert.match(depositBlock, /const commissionRatePercent = 1;/);
  assert.match(withdrawalBlock, /const commissionRatePercent = 1;/);
});
