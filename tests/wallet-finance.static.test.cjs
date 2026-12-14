const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const source = readFileSync("functions/index.js", "utf8");
const ui = readFileSync("index.html", "utf8");

test("جدول عمولات الإيداع والسحب يطابق القيم المعتمدة", () => {
  const match = source.match(/const DEFAULT_WALLET_FEE_TIERS = Object\.freeze\(\[([\s\S]*?)\]\);/);
  assert.ok(match, "default wallet fee schedule must exist");
  const tiers = [...match[1].matchAll(/\{\s*maxAmountIQD:\s*(\d+),\s*feeIQD:\s*(\d+)\s*\}/g)]
    .map(x => ({ maxAmountIQD: Number(x[1]), feeIQD: Number(x[2]) }));
  assert.deepEqual(tiers, [
    { maxAmountIQD: 1000, feeIQD: 1000 },
    { maxAmountIQD: 25000, feeIQD: 1500 },
    { maxAmountIQD: 50000, feeIQD: 3000 },
    { maxAmountIQD: 250000, feeIQD: 3000 },
    { maxAmountIQD: 500000, feeIQD: 5000 },
    { maxAmountIQD: 1000000, feeIQD: 10000 }
  ]);
});

test("طلب الإيداع يحفظ العمولة والإجمالي قبل المراجعة", () => {
  const start = source.indexOf("exports.requestWalletDeposit");
  const end = source.indexOf("exports.reviewWalletDeposit", start);
  const body = source.slice(start, end);
  assert.match(body, /feeIQD/);
  assert.match(body, /totalPaidIQD/);
  assert.match(body, /walletFeeForAmount\(amountIQD, tiers\)/);
});

test("طلب السحب يحجز المبلغ والعمولة مرة واحدة", () => {
  const start = source.indexOf("exports.requestWalletWithdrawal");
  const end = source.indexOf("exports.reviewWalletWithdrawal", start);
  const body = source.slice(start, end);
  assert.match(body, /balanceReserved: true/);
  assert.match(body, /balanceIQD: walletSnap\.data\(\)\.balanceIQD - totalDebitIQD/);
  assert.match(body, /prior\.exists/);
});

test("رفض طلب السحب يعيد كامل المبلغ المحجوز", () => {
  const start = source.indexOf("exports.reviewWalletWithdrawal");
  const end = source.indexOf("exports.payStadiumBooking", start);
  const body = source.slice(start, end);
  assert.match(body, /d\.balanceReserved === true/);
  assert.match(body, /balanceIQD: walletSnap\.data\(\)\.balanceIQD \+ totalDebitIQD/);
});

test("المحفظة تُنشأ للحسابات المسجلة ولا تتطلب نوع تاجر أو مكتب", () => {
  const start = source.indexOf("async function createWalletForUid");
  const end = source.indexOf("exports.ensureWallet", start);
  const body = source.slice(start, end);
  assert.match(body, /if \(!profileSnap\.exists\)/);
  assert.doesNotMatch(body, /\[["']trader["'],\s*["']office["']\]/);
});

test("واجهة المستخدم تعرض الرسوم وتطلب موافقة صريحة قبل الإيداع أو السحب", () => {
  assert.match(ui, /walletFeePreviewTiers/);
  assert.match(ui, /إجمالي المبلغ الذي سيُحجز/);
  assert.match(ui, /saveWalletFeeSchedule/);
  assert.match(ui, /updateWalletDepositCommission/);
});

test("WhatsApp verification uses server secrets, hashed OTPs, expiry and attempt limits", () => {
  assert.match(source, /defineSecret\("WHATSAPP_ACCESS_TOKEN"\)/);
  assert.match(source, /defineSecret\("WHATSAPP_PHONE_NUMBER_ID"\)/);
  assert.match(source, /defineSecret\("WHATSAPP_VERIFY_TEMPLATE"\)/);
  assert.match(source, /codeHash/);
  assert.match(source, /crypto\.timingSafeEqual/);
  assert.match(source, /attempts >= 5/);
  assert.match(source, /expiresAt/);
  assert.match(source, /getAuth\(\)\.updateUser\(uid, \{ phoneNumber: outcome\.phone \}\)/);
  assert.match(ui, /sendProfileWhatsAppBtn/);
  assert.match(ui, /confirmProfileWhatsAppBtn/);
});

test("WhatsApp phone normalization accepts Iraqi local and international formats", () => {
  const vm = require("node:vm");
  const match = source.match(/function normalizeWhatsAppIraqiPhone\(value\) \{[\s\S]*?\n\}/);
  assert.ok(match, "phone normalizer must exist");
  const normalize = vm.runInNewContext("(" + match[0] + ")");
  assert.equal(normalize("07800000000"), "+9647800000000");
  assert.equal(normalize("+9647800000000"), "+9647800000000");
  assert.equal(normalize("9647800000000"), "+9647800000000");
  assert.equal(normalize("0612345678"), "");
});

test("WhatsApp supports phone-only account creation and sign-in", () => {
  assert.match(source, /exports\.sendWhatsAppAuthCode = onCall/);
  assert.match(source, /exports\.confirmWhatsAppAuthCode = onCall/);
  assert.match(source, /getAuth\(\)\.createUser\(\{ phoneNumber: phone, displayName \}\)/);
  assert.match(source, /getAuth\(\)\.createCustomToken\(uid\)/);
  assert.match(source, /whatsappAuthChallenges/);
  assert.match(ui, /value="whatsapp"/);
  assert.match(ui, /sendLoginWhatsAppCodeBtn/);
  assert.match(ui, /confirmLoginWhatsAppCodeBtn/);
  assert.match(ui, /signupWhatsAppCodeSent/);
});


test("إعادة استخدام requestId لعملية دفع مختلفة مرفوضة", () => {
  const start = source.indexOf("exports.payWithWallet");
  const end = source.indexOf("// Wallet identity verification", start);
  const body = source.slice(start, end);
  assert.match(body, /previous\.uid !== uid/);
  assert.match(body, /previous\.amountIQD !== amountIQD/);
  assert.match(body, /previous\.purpose !== purpose/);
  assert.match(body, /previous\.reference !== reference\.trim\(\)/);
  assert.match(body, /already-exists/);
});

test("الإعلان الإضافي يخصم السعر المعتمد من المحفظة عبر الخادم فقط", () => {
  assert.match(source, /exports\.publishPaidListing = onCall/);
  assert.match(source, /paidAdPriceIQD/);
  assert.match(source, /await requireVerifiedWallet\(uid, tx\)/);
  assert.match(source, /type: "paid_ad"/);
  assert.match(source, /balanceIQD: walletSnap\.data\(\)\.balanceIQD - feeIQD/);
  assert.match(ui, /publishPaidListing/);
  assert.match(ui, /savePaidAdPrice/);
});

test("طلبات الإعلان المدفوع متكررة الإرسال لا تخصم مرتين", () => {
  assert.match(source, /paidListingRequests/);
  assert.match(source, /requestId/);
  assert.match(source, /priorRequestSnap\.exists/);
  assert.match(ui, /__paidListingRequestId/);
});

test("Cloud Functions and Android branding scripts are syntactically valid", () => {
  const { spawnSync } = require("node:child_process");
  for (const file of ["functions/index.js", "scripts/apply-android-branding.js", "scripts/prepare-web-assets.js"]) {
    const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.equal(result.status, 0, file + " syntax error: " + (result.stderr || result.stdout || ""));
  }
});

test("واجهة المدير تعرض الشرائح الست لجدول الرسوم", () => {
  assert.match(ui, /walletFeeMax6/);
  assert.match(ui, /walletFeeValue6/);
  assert.match(ui, /i<=6/);
});

test("جدول الرسوم القديم ذي خمس شرائح تتم ترقيته دون تعطيل المحافظ", () => {
  assert.match(source, /Backward-compatible expansion from the former five-tier schedule/);
  assert.match(source, /maxAmountIQD: 50000, feeIQD: tiers\[2\]\.feeIQD/);
});
