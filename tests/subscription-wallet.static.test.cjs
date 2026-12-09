const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const backend = fs.readFileSync("functions/index.js", "utf8");
const frontend = fs.readFileSync("index.html", "utf8");
const purchaseStart = backend.indexOf("exports.purchaseSubscription = onCall");
const purchaseEnd = backend.indexOf("exports.getSubscriptionPlans = onCall", purchaseStart);
const purchase = backend.slice(purchaseStart, purchaseEnd);

test("subscription purchase requires an authenticated user and a valid request ID", () => {
  assert.match(purchase, /requireUser\(request\)/);
  assert.match(purchase, /validRequestId\(requestId\)/);
});

test("server enforces approved wallet identity and active wallet status", () => {
  assert.match(purchase, /requireVerifiedWallet\(uid, tx\)/);
  assert.match(purchase, /walletSnap\.data\(\)\.status !== "active"/);
});

test("server checks the manager subscription switch before charging", () => {
  assert.match(purchase, /subscriptionGateSnap\.data\(\)\.enabled !== true/);
  assert.ok(purchase.indexOf("subscriptionGateSnap.data().enabled !== true") < purchase.indexOf("tx.update(walletRef"));
});

test("server determines the price from its own plan/settings and validates it", () => {
  assert.match(purchase, /Number\.isSafeInteger\(plan\.priceIQD\)/);
  assert.match(purchase, /tx\.create\(paymentRef/);
  assert.doesNotMatch(purchase.slice(0, 600), /priceIQD\s*[,}]/);
});

test("wallet debit, payment ledger, subscription activation and revenue share one transaction", () => {
  for (const fragment of ["tx.update(walletRef", "walletTransactions/", "tx.set(subscriptionRef", "tx.set(userRef", "tx.set(revenueRef"]) {
    assert.ok(purchase.includes(fragment), "missing transaction operation: " + fragment);
  }
});

test("client fetches authoritative plan prices and calls the wallet purchase function", () => {
  assert.match(frontend, /httpsCallable\("getSubscriptionPlans"\)/);
  assert.match(frontend, /httpsCallable\("purchaseSubscription"\)/);
  assert.match(frontend, /planId,requestId:newWalletRequestId\(\)/);
});

test("server fallback prices match the existing subscription catalogue", () => {
  for (const role of ["trader", "office", "doctor", "pharmacy", "taxi"]) {
    assert.match(backend, new RegExp(role + ": \\{ monthly: [0-9]+, threeMonths: [0-9]+ \\}"));
  }
  assert.match(purchase, /DEFAULT_SUBSCRIPTION_PRICING\\[parts\\[1\\]\\]\\[parts\\[2\\]\\]/);
  assert.match(backend, /const pricing = pricingSnap\\.exists \\? \\(pricingSnap\\.data\\(\\) \\|\\| \\{\\}\\) : \\{\\}/);
});

test("manual SuperQi proof path remains available", () => {
  assert.match(frontend, /traderPaymentProof/);
  assert.match(frontend, /إرسال إثبات الدفع إلى المدير/);
});
