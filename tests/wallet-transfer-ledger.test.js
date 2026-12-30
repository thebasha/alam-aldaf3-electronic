"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const backend = fs.readFileSync(path.join(root, "functions", "index.js"), "utf8");
const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
const start = backend.indexOf("exports.transferWallet");
const end = backend.indexOf("exports.requestWalletDeposit", start);
const transfer = backend.slice(start, end);

test("wallet transfer requires verified sender and recipient and rejects self-transfer", () => {
  assert.match(transfer, /await requireVerifiedWallet\(uid, tx\)/);
  assert.match(transfer, /await requireVerifiedWallet\(receiverUid, tx\)/);
  assert.match(transfer, /receiverUid === uid/);
  assert.match(transfer, /senderSnap\.data\(\)\.status !== "active"/);
  assert.match(transfer, /receiverSnap\.data\(\)\.status !== "active"/);
});

test("wallet transfer is atomic, idempotent and checks full debit before balances change", () => {
  assert.match(transfer, /db\.runTransaction\(async \(tx\)/);
  assert.match(transfer, /if \(prior\.exists\) return \{ duplicate: true/);
  assert.match(transfer, /senderSnap\.data\(\)\.balanceIQD < total/);
  assert.match(transfer, /balanceIQD: senderSnap\.data\(\)\.balanceIQD - total/);
  assert.match(transfer, /balanceIQD: receiverSnap\.data\(\)\.balanceIQD \+ amountIQD/);
});

test("wallet transfer records platform fee and matching outgoing/incoming ledger entries", () => {
  assert.match(transfer, /walletPlatformRevenue\/main/);
  assert.match(transfer, /totalIQD: .*feeIQD/);
  assert.match(transfer, /type: "transfer_out"/);
  assert.match(transfer, /type: "transfer_in"/);
  assert.match(transfer, /tx\.create\(senderLedger/);
  assert.match(transfer, /tx\.create\(receiverLedger/);
});

test("wallet balances, transaction ledger and transfer records are server-write-only", () => {
  const blocks = [
    ["wallets", /match \/wallets\/\{uid\} \{[\s\S]*?\n    \}/],
    ["walletTransactions", /match \/walletTransactions\/\{transactionId\} \{[\s\S]*?\n    \}/],
    ["walletTransfers", /match \/walletTransfers\/\{transferId\} \{[\s\S]*?\n    \}/]
  ];
  for (const [name, pattern] of blocks) {
    const match = rules.match(pattern);
    assert.ok(match, "missing Firestore rule for " + name);
    assert.match(match[0], /allow write: if false/);
  }
});

test("wallet transfer records are readable only by participants or manager", () => {
  const match = rules.match(/match \/walletTransfers\/\{transferId\} \{[\s\S]*?\n    \}/);
  assert.ok(match);
  assert.match(match[0], /resource\.data\.senderUid == request\.auth\.uid/);
  assert.match(match[0], /resource\.data\.receiverUid == request\.auth\.uid/);
  assert.match(match[0], /allow read: if isAdmin\(\)/);
});
