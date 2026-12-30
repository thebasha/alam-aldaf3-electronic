"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const backend = fs.readFileSync(path.join(root, "functions", "index.js"), "utf8");
const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
const start = backend.indexOf("exports.reviewWalletDeposit");
const end = backend.indexOf("exports.requestWalletWithdrawal", start);
const review = backend.slice(start, end);

test("approved deposits claim a global provider-reference key in the same transaction", () => {
  assert.match(review, /createHash\("sha256"\)/);
  assert.match(review, /walletDepositReferences\//);
  assert.match(review, /const priorReceivedReference = await tx\.get\(receivedReferenceRef\)/);
  assert.match(review, /if \(priorReceivedReference\.exists\)/);
  assert.match(review, /tx\.create\(receivedReferenceRef/);
  assert.match(review, /normalizedReceivedReference/);
});

test("duplicate receipt reference is rejected before wallet credit", () => {
  const duplicateAt = review.indexOf("if (priorReceivedReference.exists)");
  const creditAt = review.indexOf("tx.update(walletRef, { balanceIQD:");
  assert.ok(duplicateAt >= 0 && creditAt > duplicateAt, "duplicate guard must precede wallet credit");
});

test("deposit reference claim and credit share the same Firestore transaction", () => {
  assert.match(review, /db\.runTransaction\(async \(tx\)/);
  assert.match(review, /tx\.create\(receivedReferenceRef/);
  assert.match(review, /tx\.update\(walletRef/);
  assert.match(review, /tx\.create\(db\.doc\("walletTransactions\//);
});

test("deposit reference claims are private and server-write-only", () => {
  const match = rules.match(/match \/walletDepositReferences\/\{referenceId\} \{[\\s\\S]*?\\n    \\}/);
  assert.ok(match, "explicit deposit reference rules must exist");
  assert.match(match[0], /allow read, write: if false/);
});
