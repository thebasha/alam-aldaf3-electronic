# Payment provider onboarding and integration plan

This document prepares the app for provider credentials without enabling live money movement.

## Current verified repository state

- The wallet callable functions are in `functions/index.js`.
- Current deposits are manual-review requests, not live provider-confirmed payments.
- The current deposit code uses a 5% commission. This conflicts with the approved product rule of 1% for wallet top-ups and must be corrected only with migration-safe tests.
- The current app stores `wallets/{uid}.balanceIQD` in Firestore and supports internal balance transfers. This is a custodial-style ledger representation; it must not be described as a non-custodial pass-through wallet.
- The repository README states that current ZainCash, Mastercard and SuperQi methods are review-only and no live automatic collection is integrated.

## Target architecture

Use a provider adapter boundary. The app/client must never hold provider secrets or decide that a payment succeeded.

Each provider adapter should implement:
- `createPayment({ orderId, amountIQD, currency, customerReference, returnUrl, notifyUrl })`
- `verifyPayment({ providerTransactionId })`
- `verifyWebhook({ headers, rawBody })`
- `cancelPayment({ providerTransactionId })` where supported
- `refundPayment({ providerTransactionId, amountIQD })` where supported

The shared server workflow should:
1. Create an immutable payment intent with a unique idempotency key.
2. Calculate and store the displayed fee quote before redirecting.
3. Create a provider checkout session using server-side credentials only.
4. Treat the provider's signed webhook and/or server-side inquiry as authoritative; never trust a client success redirect.
5. Verify merchant, order, amount, currency, signature, status and expiry.
6. Process each provider transaction exactly once; record webhook event IDs and provider references.
7. Reconcile pending, failed, cancelled, reversed and refunded transactions.
8. Keep a provider-neutral audit ledger and expose only a status/reference to the app.

## Providers to prepare

| Provider/method | Preparation | Credentials / approval required |
|---|---|---|
| FIB / First Iraqi Bank | Sandbox checkout, status inquiry, cancel/refund where supported | FIB sandbox registration; production merchant credentials |
| QiCard / SuperQi | REST checkout, 3DS, status and signed webhooks; enable Pay with SuperQi and supported cards according to merchant agreement | Merchant terminal/API credentials and acquiring approval |
| Visa / Mastercard | Do not integrate card numbers directly. Route through an approved acquirer/gateway (e.g. QiCard or another contracted processor) | Acquirer merchant agreement, 3DS and PCI scope confirmed |
| ZainCash | UAT redirect checkout, JWT verification, inquiry and webhook/reversal handling | ZainCash merchant onboarding and environment credentials |
| FastPay | Provider adapter and callback/IPN contract | FastPay merchant account and API credentials |
| AsiaPay | Sandbox token/order/callback flow and signature verification | Merchant account and issued app key/secret/private key |
| Other Iraqi banks/wallets | Add only when official merchant API and settlement terms are supplied | Bank/provider onboarding |

## Approved fee rules

- Booking fee: IQD 500 per booking only.
- Wallet/card top-up: 1%.
- Wallet withdrawal: 1% added on top of the amount the customer asks to receive; the requested payout principal must remain intact.
- Do not apply the booking fee to deposits, withdrawals or transfers.
- Display the fee and total debit before confirmation.

## Non-custodial / pass-through wallet decision

The requested model is to avoid the app holding customer funds. Do not credit a spendable internal balance merely because a payment was initiated. A provider must support the actual transfer/payout or a regulated partner must hold safeguarded funds and provide authoritative balances/transactions. Until that capability and legal/contractual permissions are confirmed, keep money movement disabled or clearly marked as simulation/manual review.

Before changing the existing `wallets/{uid}.balanceIQD` model, design a migration and reconciliation plan. Do not delete or rewrite existing balances or transaction history.

## Security and release gates

- Secrets only in an approved server-side secret manager; never in web assets, APK, Git, or client config.
- Verify signed webhooks using provider-specific documented algorithms and raw request bytes.
- Idempotency on create, webhook, payout, refund and retry paths.
- Enforce amount/currency/order matching and replay protection.
- Rate-limit endpoints and log redacted audit metadata only.
- Add emulator tests for duplicate webhook, forged signature, amount mismatch, late callback, timeout, cancellation, refund, partial refund, payout failure and retry.
- No live credentials or production deployment until merchant approval, sandbox certification, tests and explicit release approval.

## Sandbox reference documentation

- FIB: https://fib.iq/ar/integrations/web-payments/
- FIB Node SDK: https://first-iraqi-bank.github.io/fib-nodejs-payment-sdk/guide/index.html
- QiCard / SuperQi: https://developers-gate.qi.iq/docs/getting-started/payment-gateway-intro
- ZainCash: https://docs.zaincash.iq/
- FastPay: https://developer.fast-pay.iq/
- AsiaPay: https://asiapay.iq/integration

This plan does not assert that any merchant account is approved or that any live payment integration is active.


## Repository implementation added on the onboarding branch

- `functions/payment-provider-catalog.js` contains public provider metadata only.
- `getPaymentProviderCatalog` is a read-only authenticated callable that returns the provider list and clearly marks every provider as requiring merchant credentials; all `liveEnabled` flags are false.
- `tests/payment-provider-catalog.test.js` checks that all requested providers are present, none is live-enabled, and returned data is defensive-copied.
- Run the focused test with `npm run test:providers`.

This is onboarding scaffolding, not provider checkout adapters. Actual create-payment, signed-webhook verification, status inquiry, payout/refund and reconciliation implementations must be built against each merchant's issued API specification and credentials. In particular, ZainCash UAT documentation currently says its webhook cannot be tested in UAT, so its verification path needs an agreed test procedure with the provider.
