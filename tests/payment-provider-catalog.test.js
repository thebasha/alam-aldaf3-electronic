"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { getPaymentProviderCatalog } = require("../functions/payment-provider-catalog");

test("catalog lists the requested providers without enabling live payments", () => {
  const providers = getPaymentProviderCatalog();
  const ids = providers.map((provider) => provider.id);
  for (const id of ["fib", "qicard", "superqi", "zaincash", "fastpay", "asiapay"]) {
    assert.ok(ids.includes(id), "missing provider: " + id);
  }
  assert.ok(providers.every((provider) => provider.liveEnabled === false));
  assert.ok(providers.every((provider) => provider.status === "needs_merchant_credentials"));
});

test("catalog returns defensive copies", () => {
  const first = getPaymentProviderCatalog();
  first[0].methods.push("tampered");
  const second = getPaymentProviderCatalog();
  assert.ok(!second[0].methods.includes("tampered"));
});
