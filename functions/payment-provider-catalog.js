"use strict";

// Public, non-secret onboarding metadata only. Never put API keys, terminal IDs,
// account numbers, private keys or merchant tokens in this module or client bundles.
const PROVIDERS = Object.freeze([
  { id: "fib", name: "FIB", methods: ["bank_account"], status: "needs_merchant_credentials", environment: "sandbox_then_production", liveEnabled: false, docsUrl: "https://fib.iq/integrations/web-payments/" },
  { id: "qicard", name: "QiCard", methods: ["visa", "mastercard", "superqi"], status: "needs_merchant_credentials", environment: "sandbox_then_production", liveEnabled: false, docsUrl: "https://developers-gate.qi.iq/docs/getting-started/payment-gateway-intro" },
  { id: "superqi", name: "SuperQi", methods: ["wallet"], status: "needs_merchant_credentials", environment: "sandbox_then_production", liveEnabled: false, docsUrl: "https://developers-gate.qi.iq/docs/getting-started/payment-gateway-intro" },
  { id: "zaincash", name: "ZainCash", methods: ["wallet"], status: "needs_merchant_credentials", environment: "uat_then_production", liveEnabled: false, docsUrl: "https://docs.zaincash.iq/" },
  { id: "fastpay", name: "FastPay", methods: ["wallet"], status: "needs_merchant_credentials", environment: "sandbox_then_production", liveEnabled: false, docsUrl: "https://developer.fast-pay.iq/" },
  { id: "asiapay", name: "AsiaPay", methods: ["cards", "wallets_if_enabled"], status: "needs_merchant_credentials", environment: "sandbox_then_production", liveEnabled: false, docsUrl: "https://www.asiapay.iq/integration" }
]);

function getPaymentProviderCatalog() {
  return PROVIDERS.map((provider) => ({ ...provider, methods: [...provider.methods] }));
}

module.exports = { getPaymentProviderCatalog };
