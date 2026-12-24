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


## Manager-only global app earnings and payout directory

This directory is separate from customer wallet top-ups/withdrawals and from the Iraqi payment-provider catalog above. It is an administrative register for the app owner/manager to track revenue earned from third-party monetization platforms and the destination used to receive those earnings.

### Revenue sources to register

| Platform/category | Purpose | Manager-only fields |
|---|---|---|
| Google AdMob / AdSense | Mobile-app ads, web ads and eligible publisher revenue | Account label, publisher ID, app/site label, reporting currency, payable balance, payment threshold/status, last payout reference |
| Google Play Console | Eligible app sales, subscriptions and developer proceeds | Developer account label, app/package, settlement period, gross/net proceeds, payout status |
| Apple App Store Connect | Eligible app sales and subscriptions | Developer account label, app/bundle, fiscal period, proceeds, payout status |
| Unity Ads / LevelPlay, AppLovin and other ad networks | Third-party in-app advertising revenue, only if the app is enrolled and approved | Network, app identifier, reporting period, estimated/finalized revenue, payout status |
| Other approved monetization platforms | Add only after verifying the platform's official payout terms and country eligibility | Platform name, official dashboard URL, account reference, currency, status |

These entries are tracking links and account metadata; they do not grant API access or prove that the app is enrolled, approved, or earning revenue.

### Payout destinations to register

| Payout rail | Intended use | Iraq / activation rule |
|---|---|---|
| International bank wire (SWIFT) | Receive eligible platform payouts into a bank account in the payee's legal name | Confirm incoming USD/EUR wire support, intermediary-bank requirements, fees and account-name match directly with the receiving bank |
| Payoneer | Receive payouts from platforms that explicitly support Payoneer for the payee's country/account | Keep disabled until Payoneer confirms Iraq account eligibility and the specific platform offers it as a payout option |
| PayPal / Hyperwallet | Receive platform payouts where the platform and country support the relevant service | Do not assume ordinary PayPal availability means payout eligibility in Iraq; verify country-specific receiving and withdrawal functionality |
| Wise | Receive eligible international transfers where Wise supports the customer's residence and account features | Do not list as active for Iraq unless Wise confirms account opening and receiving details for the manager's actual residency |
| Local bank payout | Local settlement after a platform or licensed payout partner sends funds | Requires bank confirmation and auditable proof of settlement |

### Manager-only access and workflow

- Place the directory under Manager Room → Financial Management → Global App Earnings.
- Enforce authorization on the server using the existing trusted manager/admin authorization model; hiding a menu item in the UI is not access control.
- Ordinary users must not read account identifiers, payout destinations, balances, statements, API credentials, or manager earnings records.
- Store only masked account references and non-secret metadata in ordinary app records. API secrets and banking credentials must never be stored in client code, APK assets, or readable Firestore documents.
- Track each platform payout as: expected → payable → requested/issued → processing → received, or failed/reversed; retain platform reference, period, currency, gross amount, fees, net amount, received date and reconciliation evidence.
- Separate estimated revenue from finalized/payable earnings and from money actually received in the bank.
- Do not combine manager platform earnings with customer wallet balances or customer funds.
- Any API sync must be read-only first, use official APIs and server-side secrets, and remain disabled until platform authorization and tests are complete.

### Iraq-specific verification notes

- Google's current AdMob availability list includes Iraq. The payment method actually offered depends on the payments profile and is shown in the manager's AdMob Payments page; Google's help lists wire transfer among supported methods where available. Do not hard-code a universal method or promise a payout before the account page confirms it.
- For YouTube/AdSense payment profiles, Google states that payment options vary by country and by product; use the actual Payments → Manage payment methods page for the relevant account. For Iraq, do not infer that EFT, SEPA or Hyperwallet is available merely because those methods exist in other countries.
- Google requires payee identity/address verification before issuing payments in applicable cases.
- Payoneer, PayPal/Hyperwallet and Wise must remain marked “eligibility not verified” for Iraq until their own current country-specific terms and the account's actual withdrawal features are checked.
- No manager's personal bank or wallet account may be repurposed as a pooled customer-funds account.

Official reference pages:
- AdMob availability: https://support.google.com/admob/answer/16451422
- AdMob payment methods: https://support.google.com/admob/answer/2772229
- AdMob wire transfers: https://support.google.com/admob/answer/3372975
- AdSense / YouTube payment methods: https://support.google.com/adsense/answer/1714397
- YouTube payment method country table: https://support.google.com/youtube/answer/14728152
- AdMob payment verification: https://support.google.com/admob/answer/6149211

This directory is a manager-facing tracking specification only. It does not activate third-party accounts, create a withdrawal capability, or authorize handling customer funds.
