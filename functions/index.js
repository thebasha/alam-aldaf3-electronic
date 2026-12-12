const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");

// Bound function fan-out to reduce abuse-driven cost spikes and limit blast radius.
setGlobalOptions({ maxInstances: 10, timeoutSeconds: 60 });
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { getMessaging } = require("firebase-admin/messaging");
const crypto = require("node:crypto");

initializeApp();
const db = getFirestore();
const DEFAULT_FEE_IQD = 500;
const CURRENCY = "IQD";

function requireUser(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول أولاً.");
  return request.auth.uid;
}
function requireAdmin(request) {
  const uid = requireUser(request);
  if (request.auth.token.admin !== true) throw new HttpsError("permission-denied", "هذه العملية للمدير فقط.");
  return uid;
}
function validAmount(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 50000000;
}
function validRequestId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,80}$/.test(value);
}
function requireVerifiedWallet(uid, tx) {
  return tx.get(db.doc("walletVerifications/" + uid)).then((snap) => {
    if (!snap.exists || snap.data().status !== "approved") throw new HttpsError("failed-precondition", "يجب إكمال توثيق الهوية ورقم الهاتف قبل استخدام المحفظة.");
    return snap;
  });
}
function walletNumberFor(sequence) {
  return String(10000000 + sequence);
}

async function createWalletForUid(uid) {
  const profileSnap = await db.doc("users/" + uid).get();
  const profile = profileSnap.exists ? profileSnap.data() : {};
  if (!["consumer", "trader", "office", "doctor", "pharmacy", "taxi"].includes(profile.accountType)) throw new HttpsError("failed-precondition", "نوع الحساب غير مؤهل لإنشاء المحفظة.");
  const walletRef = db.doc("wallets/" + uid);
  return db.runTransaction(async (tx) => {
    const existing = await tx.get(walletRef);
    if (existing.exists) return existing.data();
    const counterRef = db.doc("systemCounters/walletNumbers");
    const counterSnap = await tx.get(counterRef);
    const next = counterSnap.exists ? Number(counterSnap.data().next || 1) : 1;
    if (!Number.isSafeInteger(next) || next < 1 || next > 89999999) throw new HttpsError("resource-exhausted", "تعذر إصدار رقم محفظة جديد.");
    const walletNumber = walletNumberFor(next), numberRef = db.doc("walletNumberIndex/" + walletNumber);
    if ((await tx.get(numberRef)).exists) throw new HttpsError("aborted", "تعارض في رقم المحفظة، أعد المحاولة.");
    const data = { uid, walletNumber, balanceIQD: 0, currency: CURRENCY, status: "active", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
    tx.create(walletRef, data); tx.create(numberRef, { uid, createdAt: FieldValue.serverTimestamp() });
    tx.set(counterRef, { next: next + 1 }, { merge: true }); return data;
  });
}
exports.ensureWallet = onCall(async (request) => {
  const result = await createWalletForUid(requireUser(request));
  return { walletNumber: result.walletNumber, balanceIQD: result.balanceIQD, currency: result.currency };
});
exports.ensureWalletForApprovedMerchant = onCall(async (request) => {
  requireAdmin(request); const { uid } = request.data || {};
  if (typeof uid !== "string" || uid.length < 1 || uid.length > 128) throw new HttpsError("invalid-argument", "معرّف الحساب غير صالح.");
  const result = await createWalletForUid(uid); return { success: true, walletNumber: result.walletNumber };
});

exports.transferWallet = onCall(async (request) => {
  const uid = requireUser(request);
  const { toWalletNumber, amountIQD, requestId, consentAccepted } = request.data || {};
  if (consentAccepted !== true) throw new HttpsError("failed-precondition", "يجب تأكيد مبلغ التحويل والعمولة والإجمالي قبل التنفيذ.");
  if (!validAmount(amountIQD) || !validRequestId(requestId) || typeof toWalletNumber !== "string" || !/^[1-9][0-9]{7}$/.test(toWalletNumber)) {
    throw new HttpsError("invalid-argument", "تحقق من رقم المحفظة والمبلغ ورقم العملية.");
  }
  const id = crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex");
  const transferRef = db.doc("walletTransfers/" + id);
  const senderRef = db.doc("wallets/" + uid);
  const receiverIndexRef = db.doc("walletNumberIndex/" + toWalletNumber);
  const feeRef = db.doc("walletPlatformRevenue/main");
  const outcome = await db.runTransaction(async (tx) => {
    const prior = await tx.get(transferRef);
    if (prior.exists) return { duplicate: true, transfer: prior.data() };
    await requireVerifiedWallet(uid, tx);
    const [senderSnap, receiverIndexSnap] = await Promise.all([tx.get(senderRef), tx.get(receiverIndexRef)]);
    if (!senderSnap.exists || senderSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظتك غير مفعلة.");
    if (!receiverIndexSnap.exists) throw new HttpsError("not-found", "رقم المحفظة المستلمة غير موجود.");
    const receiverUid = receiverIndexSnap.data().uid;
    if (receiverUid === uid) throw new HttpsError("invalid-argument", "لا يمكنك التحويل إلى محفظتك نفسها.");
    const receiverRef = db.doc("wallets/" + receiverUid);
    await requireVerifiedWallet(receiverUid, tx);
    const [receiverSnap, feeSnap, settingsSnap] = await Promise.all([tx.get(receiverRef), tx.get(feeRef), tx.get(db.doc("walletSettings/main"))]);
    if (!receiverSnap.exists || receiverSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظة المستلم غير مفعلة.");
    const feeIQD = settingsSnap.exists && Number.isSafeInteger(settingsSnap.data().transferFeeIQD) ? settingsSnap.data().transferFeeIQD : DEFAULT_FEE_IQD;
    const total = amountIQD + feeIQD;
    if (!Number.isSafeInteger(total) || senderSnap.data().balanceIQD < total) throw new HttpsError("failed-precondition", "الرصيد لا يكفي للمبلغ والعمولة.");
    const now = FieldValue.serverTimestamp();
    const transfer = { senderUid: uid, receiverUid, fromWalletNumber: senderSnap.data().walletNumber, toWalletNumber, amountIQD, feeIQD, totalDebitIQD: total, consentAccepted: true, consentSnapshot: { transferAmountIQD: amountIQD, feeIQD, totalDebitIQD: total, recipientWallet: toWalletNumber }, currency: CURRENCY, status: "completed", createdAt: now };
    tx.update(senderRef, { balanceIQD: senderSnap.data().balanceIQD - total, updatedAt: now });
    tx.update(receiverRef, { balanceIQD: receiverSnap.data().balanceIQD + amountIQD, updatedAt: now });
    tx.set(feeRef, { totalIQD: (feeSnap.exists ? Number(feeSnap.data().totalIQD || 0) : 0) + feeIQD, transferFeesIQD: (feeSnap.exists ? Number(feeSnap.data().transferFeesIQD || 0) : 0) + feeIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
    tx.create(transferRef, transfer);
    const senderLedger = db.doc("walletTransactions/" + id + "_out");
    const receiverLedger = db.doc("walletTransactions/" + id + "_in");
    tx.create(senderLedger, { uid, type: "transfer_out", amountIQD: -total, transferAmountIQD: amountIQD, feeIQD, counterpartyWallet: toWalletNumber, transferId: id, createdAt: now });
    tx.create(receiverLedger, { uid: receiverUid, type: "transfer_in", amountIQD, counterpartyWallet: senderSnap.data().walletNumber, transferId: id, createdAt: now });
    return { duplicate: false, transfer };
  });
  return { success: true, duplicate: outcome.duplicate, amountIQD: outcome.transfer.amountIQD, feeIQD: outcome.transfer.feeIQD, totalDebitIQD: outcome.transfer.totalDebitIQD };
});

exports.getWalletDepositQuote = onCall(async (request) => {
  requireUser(request);
  const { amountIQD } = request.data || {};
  if (!validAmount(amountIQD)) throw new HttpsError("invalid-argument", "أدخل مبلغ تعبئة صحيحاً.");
  const settings = await db.doc("walletSettings/main").get();
  const ratePercent = settings.exists && Number.isFinite(settings.data().depositCommissionRatePercent) ? Number(settings.data().depositCommissionRatePercent) : 10;
  if (ratePercent < 0 || ratePercent > 30) throw new HttpsError("failed-precondition", "إعداد عمولة التعبئة غير صالح.");
  const commissionIQD = Math.round(amountIQD * ratePercent / 100);
  return { creditedAmountIQD: amountIQD, commissionIQD, ratePercent, totalDueIQD: amountIQD + commissionIQD, currency: CURRENCY };
});
exports.requestWalletDeposit = onCall(async (request) => {
  const uid = requireUser(request);
  const { amountIQD, method, reference, requestId, quotedCommissionIQD, quotedRatePercent } = request.data || {};
  if (!validAmount(amountIQD) || !validRequestId(requestId) || !Number.isSafeInteger(quotedCommissionIQD) || !Number.isFinite(quotedRatePercent) || !["zaincash","superqi","qi_card","bank_transfer","other","paypal_transfer","recharge_card","visa","mastercard","fib","asiapay","fastpay","moneygram"].includes(method) || typeof reference !== "string" || reference.trim().length < 3 || reference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات طلب الإيداع غير مكتملة.");
  }
  const settingsSnap = await db.doc("walletSettings/main").get();
  const ratePercent = settingsSnap.exists && Number.isFinite(settingsSnap.data().depositCommissionRatePercent) ? Number(settingsSnap.data().depositCommissionRatePercent) : 10;
  const commissionIQD = Math.round(amountIQD * ratePercent / 100);
  if (quotedRatePercent !== ratePercent || quotedCommissionIQD !== commissionIQD) throw new HttpsError("failed-precondition", "تغيرت العمولة. أعد عرض تفاصيل التعبئة قبل المتابعة.");
  const totalDueIQD = amountIQD + commissionIQD;
  if (!Number.isSafeInteger(totalDueIQD)) throw new HttpsError("invalid-argument", "إجمالي التعبئة غير صالح.");
  const ref = db.doc("walletDepositRequests/" + crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex"));
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const prior = await tx.get(ref);
    if (prior.exists) return;
    tx.create(ref, { uid, amountIQD, creditedAmountIQD: amountIQD, commissionIQD, commissionRatePercent: ratePercent, totalDueIQD, method, reference: reference.trim(), status: "pending_review", currency: CURRENCY, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review", creditedAmountIQD: amountIQD, commissionIQD, commissionRatePercent: ratePercent, totalDueIQD };
});

exports.reviewWalletDeposit = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { depositId, decision } = request.data || {};
  if (typeof depositId !== "string" || !/^[a-f0-9]{64}$/.test(depositId) || !["approve","reject"].includes(decision)) {
    throw new HttpsError("invalid-argument", "طلب مراجعة غير صالح.");
  }
  const depositRef = db.doc("walletDepositRequests/" + depositId);
  await db.runTransaction(async (tx) => {
    const depositSnap = await tx.get(depositRef);
    if (!depositSnap.exists) throw new HttpsError("not-found", "طلب الإيداع غير موجود.");
    const d = depositSnap.data();
    if (d.status !== "pending_review") throw new HttpsError("failed-precondition", "تمت مراجعة هذا الطلب مسبقاً.");
    const walletRef = db.doc("wallets/" + d.uid);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists || walletSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظة المستخدم غير مفعلة.");
    if (decision === "approve") {
      const settingsRef = db.doc("walletSettings/main");
      const revenueRef = db.doc("walletPlatformRevenue/main");
      const revenueSnap = await tx.get(revenueRef);
      const creditedAmountIQD = Number.isSafeInteger(d.creditedAmountIQD) ? d.creditedAmountIQD : d.amountIQD;
      const commissionIQD = Number.isSafeInteger(d.commissionIQD) ? d.commissionIQD : 0;
      const ratePercent = Number.isFinite(d.commissionRatePercent) ? d.commissionRatePercent : 0;
      const totalDueIQD = Number.isSafeInteger(d.totalDueIQD) ? d.totalDueIQD : creditedAmountIQD + commissionIQD;
      if (!validAmount(creditedAmountIQD) || !Number.isSafeInteger(commissionIQD) || commissionIQD < 0 || totalDueIQD !== creditedAmountIQD + commissionIQD) throw new HttpsError("failed-precondition", "تفاصيل عمولة طلب التعبئة غير صحيحة.");
      const now = FieldValue.serverTimestamp();
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + creditedAmountIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/" + depositId + "_deposit"), { uid: d.uid, type: "deposit", amountIQD: creditedAmountIQD, creditedAmountIQD, commissionIQD, commissionRatePercent: ratePercent, totalPaidIQD: totalDueIQD, depositId, createdAt: now });
      tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + commissionIQD, depositCommissionIQD: (revenueSnap.exists ? Number(revenueSnap.data().depositCommissionIQD || 0) : 0) + commissionIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.create(db.doc("walletPlatformRevenueEntries/" + depositId + "_deposit"), { type: "deposit_commission", uid: d.uid, amountIQD: commissionIQD, creditedAmountIQD, totalPaidIQD: totalDueIQD, currency: CURRENCY, sourceId: depositId, createdAt: now });
      tx.update(depositRef, { status: "approved", grossAmountIQD: totalDueIQD, commissionIQD, commissionRatePercent: ratePercent, creditedAmountIQD, totalDueIQD, reviewedBy: adminUid, reviewedAt: now });
    } else {
      tx.update(depositRef, { status: "rejected", reviewedBy: adminUid, reviewedAt: FieldValue.serverTimestamp() });
    }
  });
  return { success: true, decision };
});

exports.requestWalletWithdrawal = onCall(async (request) => {
  const uid = requireUser(request);
  const { amountIQD, method, destination, requestId } = request.data || {};
  if (!validAmount(amountIQD) || !validRequestId(requestId) || !["zaincash","superqi","bank_transfer","other"].includes(method) || typeof destination !== "string" || destination.trim().length < 3 || destination.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات طلب السحب غير مكتملة.");
  }
  const ref = db.doc("walletWithdrawalRequests/" + crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex"));
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const prior = await tx.get(ref);
    if (prior.exists) return;
    const walletRef = db.doc("wallets/" + uid);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists || walletSnap.data().balanceIQD < amountIQD) throw new HttpsError("failed-precondition", "الرصيد لا يكفي للسحب.");
    tx.create(ref, { uid, amountIQD, method, destination: destination.trim(), status: "pending_review", currency: CURRENCY, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review" };
});

exports.reviewWalletWithdrawal = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { withdrawalId, decision } = request.data || {};
  if (typeof withdrawalId !== "string" || !/^[a-f0-9]{64}$/.test(withdrawalId) || !["approve","reject"].includes(decision)) throw new HttpsError("invalid-argument", "طلب مراجعة غير صالح.");
  const ref = db.doc("walletWithdrawalRequests/" + withdrawalId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().status !== "pending_review") throw new HttpsError("failed-precondition", "طلب السحب غير موجود أو تمت مراجعته.");
    const d = snap.data();
    const walletRef = db.doc("wallets/" + d.uid);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists) throw new HttpsError("not-found", "المحفظة غير موجودة.");
    if (decision === "approve") {
      if (walletSnap.data().balanceIQD < d.amountIQD) throw new HttpsError("failed-precondition", "الرصيد لم يعد كافياً.");
      const now = FieldValue.serverTimestamp();
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - d.amountIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/" + withdrawalId + "_withdraw"), { uid: d.uid, type: "withdrawal", amountIQD: -d.amountIQD, withdrawalId, createdAt: now });
      tx.update(ref, { status: "approved", reviewedBy: adminUid, reviewedAt: now });
    } else {
      tx.update(ref, { status: "rejected", reviewedBy: adminUid, reviewedAt: FieldValue.serverTimestamp() });
    }
  });
  return { success: true, decision };
});

exports.activateSubscriptionAndRecordRevenue = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { uid } = request.data || {};
  if (typeof uid !== "string" || uid.length < 1 || uid.length > 128) throw new HttpsError("invalid-argument", "معرّف الاشتراك غير صالح.");
  const subscriptionRef = db.doc("subscriptions/" + uid);
  const revenueRef = db.doc("walletPlatformRevenue/main");
  const userRef = db.doc("users/" + uid);
  let recordedAmountIQD = 0, duplicate = false;
  await db.runTransaction(async (tx) => {
    const subscriptionSnap = await tx.get(subscriptionRef);
    if (!subscriptionSnap.exists) throw new HttpsError("not-found", "طلب الاشتراك غير موجود.");
    const subscription = subscriptionSnap.data();
    if (subscription.status === "active" && subscription.paymentStatus === "paid") {
      duplicate = true;
      return;
    }
    if (subscription.status !== "pending_payment" || subscription.paymentStatus !== "pending_review") {
      throw new HttpsError("failed-precondition", "الاشتراك ليس بانتظار مراجعة إثبات الدفع.");
    }
    const amountIQD = Number(subscription.planPriceIQD);
    const planDays = Number(subscription.planDays);
    if (!validAmount(amountIQD) || !Number.isSafeInteger(planDays) || planDays < 1 || planDays > 365) throw new HttpsError("failed-precondition", "بيانات سعر أو مدة الاشتراك غير صحيحة.");
    const paymentKey = crypto.createHash("sha256").update(uid + ":" + String(subscription.paymentRequestedAt && subscription.paymentRequestedAt.toMillis ? subscription.paymentRequestedAt.toMillis() : "") + ":" + String(subscription.paymentReference || "")).digest("hex");
    const entryRef = db.doc("walletPlatformRevenueEntries/sub_" + paymentKey);
    const [entrySnap, revenueSnap, userSnap] = await Promise.all([
      tx.get(entryRef), tx.get(revenueRef), subscription.role === "taxi" ? tx.get(userRef) : Promise.resolve(null)
    ]);
    if (entrySnap.exists) throw new HttpsError("already-exists", "تم تسجيل إيراد هذا الاشتراك مسبقاً.");
    const now = FieldValue.serverTimestamp();
    const expiresAt = new Date(Date.now() + planDays * 86400000);
    const startAt = new Date();
    const message = "تمت الموافقة على إثبات الدفع وتفعيل " + String(subscription.planName || "اشتراكك") + ". بداية الاشتراك: " + startAt.toLocaleString("ar-IQ") + "، تاريخ الانتهاء: " + expiresAt.toLocaleString("ar-IQ") + ". الأيام الممنوحة: " + planDays + " يوماً.";
    tx.update(subscriptionRef, { status: "active", paymentStatus: "paid", lastPaymentIQD: amountIQD, activatedPlanDays: planDays, activatedAt: now, expiresAt, revenueEntryId: entryRef.id, adminMessage: message, adminMessageAt: now, activatedBy: adminUid, updatedAt: now });
    tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + amountIQD, subscriptionRevenueIQD: (revenueSnap.exists ? Number(revenueSnap.data().subscriptionRevenueIQD || 0) : 0) + amountIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
    tx.create(entryRef, { type: "subscription_manual_verified", uid, amountIQD, planId: subscription.planId || null, planName: subscription.planName || null, paymentReference: subscription.paymentReference || null, verifiedBy: adminUid, sourceId: uid, currency: CURRENCY, createdAt: now });
    if (subscription.role === "taxi" && userSnap && userSnap.exists) tx.update(userRef, { accountType: "taxi", subscriptionStatus: "active", subscriptionStatusUpdatedAt: now, updatedAt: now });
    recordedAmountIQD = amountIQD;
  });
  return { success: true, duplicate, amountIQD: recordedAmountIQD };
});

exports.payWithWallet = onCall(async (request) => {
  const uid = requireUser(request);
  const { amountIQD, purpose, reference, requestId, consentAccepted } = request.data || {};
  if (consentAccepted !== true) throw new HttpsError("failed-precondition", "يجب الموافقة الصريحة على مبلغ الخصم وسببه والجهة المستفيدة.");
  if (!validAmount(amountIQD) || !validRequestId(requestId) || !["subscription","product"].includes(purpose) || typeof reference !== "string" || reference.trim().length < 2 || reference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات الدفع غير صالحة.");
  }
  const id = crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex");
  const paymentRef = db.doc("walletPayments/" + id);
  const walletRef = db.doc("wallets/" + uid);
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const prior = await tx.get(paymentRef);
    if (prior.exists) return;
    const walletSnap = await tx.get(walletRef);
    const revenueRef = db.doc("walletPlatformRevenue/main");
    const revenueSnap = purpose === "subscription" ? await tx.get(revenueRef) : null;
    if (!walletSnap.exists || walletSnap.data().status !== "active" || walletSnap.data().balanceIQD < amountIQD) throw new HttpsError("failed-precondition", "رصيد المحفظة غير كافٍ.");
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - amountIQD, updatedAt: now });
    tx.create(paymentRef, { uid, amountIQD, purpose, reference: reference.trim(), status: "paid", consentAccepted: true, consentSnapshot: { amountIQD, purpose, reference: reference.trim(), beneficiary: "إدارة تطبيق عالم الدفع الإلكتروني" }, createdAt: now });
    tx.create(db.doc("walletTransactions/" + id + "_payment"), { uid, type: purpose === "subscription" ? "subscription_payment" : "product_payment", amountIQD: -amountIQD, paymentId: id, consentAccepted: true, createdAt: now });
    if (purpose === "subscription") {
      tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + amountIQD, subscriptionRevenueIQD: (revenueSnap.exists ? Number(revenueSnap.data().subscriptionRevenueIQD || 0) : 0) + amountIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.create(db.doc("walletPlatformRevenueEntries/" + id + "_subscription"), { type: "subscription_payment", uid, amountIQD, reference: reference.trim(), currency: CURRENCY, sourceId: id, createdAt: now });
    }
  });
  return { success: true, amountIQD, purpose, consentRecorded: true };
});



exports.submitSportsPitch = onCall(async (request) => {
  const uid = requireUser(request);
  const { name, pitchType, governorate, address, phone, pricePerHourIQD, requestId } = request.data || {};
  if (typeof name !== "string" || name.trim().length < 3 || name.trim().length > 100 ||
      !["five", "six", "seven"].includes(pitchType) || typeof governorate !== "string" || governorate.trim().length < 2 || governorate.length > 60 ||
      typeof address !== "string" || address.trim().length < 4 || address.length > 180 ||
      typeof phone !== "string" || phone.trim().length < 7 || phone.length > 30 ||
      !Number.isSafeInteger(pricePerHourIQD) || pricePerHourIQD < 1000 || pricePerHourIQD > 5000000 ||
      !validRequestId(requestId)) {
    throw new HttpsError("invalid-argument", "بيانات الملعب غير مكتملة أو غير صحيحة.");
  }
  const id = crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex");
  const ref = db.doc("sportsPitchApplications/" + id);
  await ref.create({ uid, name: name.trim(), pitchType, governorate: governorate.trim(), address: address.trim(), phone: phone.trim(), pricePerHourIQD, status: "pending_review", createdAt: FieldValue.serverTimestamp() }).catch(async (error) => {
    if (error.code !== 6 && error.code !== "already-exists") throw error;
  });
  return { success: true, status: "pending_review" };
});

exports.listSportsPitchApplications = onCall(async (request) => {
  requireAdmin(request);
  const snap = await db.collection("sportsPitchApplications").where("status", "==", "pending_review").limit(50).get();
  return { applications: snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) };
});

exports.reviewSportsPitch = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { applicationId, decision } = request.data || {};
  if (typeof applicationId !== "string" || !/^[a-f0-9]{64}$/.test(applicationId) || !["approve", "reject"].includes(decision)) {
    throw new HttpsError("invalid-argument", "قرار مراجعة الملعب غير صالح.");
  }
  const applicationRef = db.doc("sportsPitchApplications/" + applicationId);
  const pitchRef = db.doc("sportsPitches/" + applicationId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(applicationRef);
    if (!snap.exists || snap.data().status !== "pending_review") throw new HttpsError("failed-precondition", "طلب الملعب غير موجود أو تمت مراجعته.");
    const data = snap.data(), now = FieldValue.serverTimestamp();
    if (decision === "approve") {
      tx.create(pitchRef, { uid: data.uid, name: data.name, pitchType: data.pitchType, governorate: data.governorate, address: data.address, phone: data.phone, pricePerHourIQD: data.pricePerHourIQD, status: "published", applicationId, approvedBy: adminUid, createdAt: now });
      tx.update(applicationRef, { status: "approved", reviewedBy: adminUid, reviewedAt: now });
    } else {
      tx.update(applicationRef, { status: "rejected", reviewedBy: adminUid, reviewedAt: now });
    }
  });
  return { success: true, decision };
});


exports.getSportsPitchAvailability = onCall(async (request) => {
  requireUser(request);
  const { pitchId, date } = request.data || {};
  if (typeof pitchId !== "string" || !/^[a-f0-9]{64}$/.test(pitchId) ||
      typeof date !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) {
    throw new HttpsError("invalid-argument", "بيانات الاستعلام عن المواعيد غير صحيحة.");
  }
  const pitchSnap = await db.doc("sportsPitches/" + pitchId).get();
  if (!pitchSnap.exists || pitchSnap.data().status !== "published") throw new HttpsError("not-found", "الملعب غير متاح.");
  const times = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0") + ":00");
  const refs = times.map(time => db.doc("sportsBookings/" + crypto.createHash("sha256").update(pitchId + ":" + date + ":" + time).digest("hex")));
  const snaps = await db.getAll(...refs);
  return { bookedTimes: snaps.map((snap, index) => snap.exists ? times[index] : null).filter(Boolean) };
});

exports.bookSportsPitch = onCall(async (request) => {
  const uid = requireUser(request);
  const { pitchId, date, startTime, requestId, consentAccepted } = request.data || {};
  if (consentAccepted !== true) throw new HttpsError("failed-precondition", "يجب الموافقة الصريحة على سعر الحجز والخصم من المحفظة قبل التنفيذ.");
  if (typeof pitchId !== "string" || !/^[a-f0-9]{64}$/.test(pitchId) ||
      typeof date !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(date) ||
      typeof startTime !== "string" || !/^(0[0-9]|1[0-9]|2[0-3]):00$/.test(startTime) ||
      !validRequestId(requestId) || date < new Date().toISOString().slice(0, 10)) {
    throw new HttpsError("invalid-argument", "بيانات موعد الحجز غير صحيحة.");
  }
  const pitchRef = db.doc("sportsPitches/" + pitchId);
  const bookingId = crypto.createHash("sha256").update(pitchId + ":" + date + ":" + startTime).digest("hex");
  const bookingRef = db.doc("sportsBookings/" + bookingId);
  const walletRef = db.doc("wallets/" + uid);
  const platformFundsRef = db.doc("walletPlatformFunds/main");
  let chargedAmount = 0;
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const pitchSnap = await tx.get(pitchRef);
    if (!pitchSnap.exists || pitchSnap.data().status !== "published") throw new HttpsError("not-found", "الملعب غير متاح للحجز.");
    const pitch = pitchSnap.data();
    const bookingSnap = await tx.get(bookingRef);
    if (bookingSnap.exists) throw new HttpsError("already-exists", "هذا الموعد محجوز بالفعل. اختر موعداً آخر.");
    const [walletSnap, platformFundsSnap] = await Promise.all([tx.get(walletRef), tx.get(platformFundsRef)]);
    chargedAmount = Number(pitch.pricePerHourIQD);
    if (!walletSnap.exists || walletSnap.data().status !== "active" || !Number.isSafeInteger(chargedAmount) || chargedAmount < 1000 || walletSnap.data().balanceIQD < chargedAmount) {
      throw new HttpsError("failed-precondition", "رصيد المحفظة غير كافٍ أو غير مفعّل.");
    }
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - chargedAmount, updatedAt: now });
    tx.create(bookingRef, { uid, pitchId, pitchOwnerUid: pitch.uid, pitchName: pitch.name, pitchType: pitch.pitchType, governorate: pitch.governorate, date, startTime, amountIQD: chargedAmount, paymentStatus: "paid", status: "confirmed", consentAccepted: true, consentAt: now, createdAt: now });
    tx.create(db.doc("walletTransactions/" + bookingId + "_sports"), { uid, type: "sports_booking_payment", amountIQD: -chargedAmount, bookingId, consentAccepted: true, consentSnapshot: { amountIQD: chargedAmount, purpose: "حجز ملعب", pitchName: pitch.name, date, startTime, beneficiary: pitch.uid }, createdAt: now });
    tx.set(platformFundsRef, { bookingCollectedIQD: (platformFundsSnap.exists ? Number(platformFundsSnap.data().bookingCollectedIQD || 0) : 0) + chargedAmount, currency: CURRENCY, updatedAt: now }, { merge: true });
    tx.create(db.doc("walletPlatformFundsEntries/" + bookingId + "_sports"), { type: "sports_booking_collection", uid, beneficiaryUid: pitch.uid, amountIQD: chargedAmount, pitchId, bookingId, status: "awaiting_settlement", currency: CURRENCY, createdAt: now });
  });
  return { success: true, bookingId, amountIQD: chargedAmount, status: "confirmed" };
});

// Wallet identity verification: phone must be Firebase-verified; national ID is represented
// by last four digits plus a private Storage proof path (never store the full ID number).

// Privacy-first verification: only the verification result and method are retained.
function verifiedContactMethod(token) {
  if (typeof token.phone_number === "string" && token.phone_number.startsWith("+")) return "phone";
  if (token.email_verified === true && typeof token.email === "string" && token.email.includes("@")) return "email";
  return null;
}
exports.getWalletVerificationStatus = onCall(async (request) => {
  const uid = requireUser(request), ref = db.doc("walletVerifications/" + uid);
  const snap = await ref.get(), settings = await db.doc("walletSettings/main").get();
  if (snap.exists) {
    const d = snap.data();
    if (d.idDocumentPath || d.fullName || d.nationalIdLast4 || d.phoneNumber || d.email) {
      if (typeof d.idDocumentPath === "string" && d.idDocumentPath.startsWith("wallet-kyc/" + uid + "/")) {
        try { const [files] = await getStorage().bucket().getFiles({ prefix: "wallet-kyc/" + uid + "/" }); await Promise.all(files.map(file => file.delete({ ignoreNotFound: true }))); }
        catch (e) { console.error("Legacy wallet proof cleanup failed:", e); }
      }
      const method = verifiedContactMethod(request.auth.token);
      await ref.set({ status: method ? "approved" : "not_submitted", verificationMethod: method || null, verificationScore: method ? 100 : 0, privacyCleanupAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
  }
  const latest = await ref.get();
  return { status: latest.exists ? latest.data().status : "not_submitted", verificationMethod: latest.exists ? (latest.data().verificationMethod || null) : null, verificationScore: latest.exists ? (latest.data().verificationScore || 0) : 0, transferFeeIQD: settings.exists ? settings.data().transferFeeIQD : DEFAULT_FEE_IQD };
});
exports.submitWalletVerification = onCall(async (request) => {
  const uid = requireUser(request), method = verifiedContactMethod(request.auth.token);
  if (!method) throw new HttpsError("failed-precondition", "وثّق رقم هاتفك برسالة SMS أو بريدك الإلكتروني من إعدادات الحساب أولاً.");
  const ref = db.doc("walletVerifications/" + uid), existing = await ref.get();
  if (existing.exists && existing.data().status === "approved") return { success: true, status: "approved", verificationScore: 100 };
  await ref.set({ uid, status: "approved", verificationMethod: method, verificationScore: 100, verifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await db.collection("walletAdminNotifications").add({ type: "verification_completed", uid, status: "unread", message: "اكتمل توثيق وسيلة اتصال المحفظة", createdAt: FieldValue.serverTimestamp() });
  return { success: true, status: "approved", verificationScore: 100, verificationMethod: method };
});

exports.listWalletAdminQueue = onCall(async (request) => {
  requireAdmin(request);
  const [deposits, withdrawals] = await Promise.all([
    db.collection("walletDepositRequests").where("status", "==", "pending_review").limit(50).get(),
    db.collection("walletWithdrawalRequests").where("status", "==", "pending_review").limit(50).get()
  ]);
  const verRows = [];
  const depositRows = deposits.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, creditedAmountIQD: d.creditedAmountIQD || d.amountIQD, commissionIQD: d.commissionIQD || 0, totalDueIQD: d.totalDueIQD || d.amountIQD, commissionRatePercent: d.commissionRatePercent || 0, method: d.method, reference: d.reference, status: d.status }; });
  const withdrawalRows = withdrawals.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, method: d.method, destination: d.destination, status: d.status }; });
  return { verifications: verRows, deposits: depositRows, withdrawals: withdrawalRows };
});

exports.reviewWalletVerification = onCall(async (request) => {
  requireAdmin(request);
  throw new HttpsError("failed-precondition", "توثيق وسيلة الاتصال يتم تلقائياً من Firebase ولا يحتاج إلى مراجعة مستندات شخصية.");
});

exports.updateWalletTransferFee = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { feeIQD } = request.data || {};
  if (!Number.isSafeInteger(feeIQD) || feeIQD < 0 || feeIQD > 100000) {
    throw new HttpsError("invalid-argument", "العمولة يجب أن تكون بين صفر و100,000 دينار.");
  }
  await db.doc("walletSettings/main").set({
    transferFeeIQD: feeIQD, updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  await db.collection("walletAdminNotifications").add({
    type: "fee_changed", status: "unread", feeIQD,
    message: "تم تغيير عمولة التحويل إلى " + feeIQD + " دينار",
    createdAt: FieldValue.serverTimestamp()
  });
  return { success: true, feeIQD };
});

exports.getWalletDepositCommissionSettings = onCall(async (request) => {
  requireAdmin(request);
  const snap = await db.doc("walletSettings/main").get();
  const ratePercent = snap.exists && Number.isFinite(snap.data().depositCommissionRatePercent) ? Number(snap.data().depositCommissionRatePercent) : 10;
  return { ratePercent };
});

exports.updateWalletDepositCommission = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { ratePercent } = request.data || {};
  if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 30) {
    throw new HttpsError("invalid-argument", "نسبة العمولة يجب أن تكون بين 0 و30 بالمئة.");
  }
  await db.doc("walletSettings/main").set({ depositCommissionRatePercent: ratePercent, depositCommissionUpdatedBy: adminUid, depositCommissionUpdatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { success: true, ratePercent };
});

exports.getWalletAdminFinance = onCall(async (request) => {
  requireAdmin(request);
  const [revenue, funds, deposits, withdrawals, transfers, bookingEntries] = await Promise.all([
    db.doc("walletPlatformRevenue/main").get(),
    db.doc("walletPlatformFunds/main").get(),
    db.collection("walletDepositRequests").orderBy("createdAt", "desc").limit(30).get(),
    db.collection("platformCommissionWithdrawals").orderBy("createdAt", "desc").limit(30).get(),
    db.collection("walletTransfers").orderBy("createdAt", "desc").limit(30).get(),
    db.collection("walletPlatformFundsEntries").orderBy("createdAt", "desc").limit(50).get()
  ]);
  const totalIQD = revenue.exists ? Number(revenue.data().totalIQD || 0) : 0;
  const withdrawnIQD = revenue.exists ? Number(revenue.data().withdrawnIQD || 0) : 0;
  return {
    totalCommissionIQD: totalIQD, withdrawnIQD, availableIQD: Math.max(0, totalIQD - withdrawnIQD),
    depositCommissionIQD: revenue.exists ? Number(revenue.data().depositCommissionIQD || 0) : 0,
    subscriptionRevenueIQD: revenue.exists ? Number(revenue.data().subscriptionRevenueIQD || 0) : 0,
    transferFeesIQD: revenue.exists ? Number(revenue.data().transferFeesIQD || 0) : 0,
    bookingCollectedIQD: funds.exists ? Number(funds.data().bookingCollectedIQD || 0) : 0,
    bookingSettledIQD: funds.exists ? Number(funds.data().bookingSettledIQD || 0) : 0,
    bookingSettlements: bookingEntries.docs.map(x => { const d=x.data(); return { id:x.id, bookingId:d.bookingId||"", amountIQD:d.amountIQD||0, status:d.status||"", beneficiaryUid:d.beneficiaryUid||"", pitchId:d.pitchId||"", createdAt:d.createdAt||null, payoutReference:d.payoutReference||"" }; }).filter(x => x.status === "awaiting_settlement"),
    deposits: deposits.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, commissionIQD:d.commissionIQD||0, creditedAmountIQD:d.creditedAmountIQD||0, status:d.status||"", method:d.method||"", createdAt:d.createdAt||null }; }),
    withdrawals: withdrawals.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, status:d.status||"", destination:d.destination||"", createdAt:d.createdAt||null }; }),
    transfers: transfers.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, feeIQD:d.feeIQD||0, status:d.status||"", createdAt:d.createdAt||null }; })
  };
});

exports.settleWalletPlatformBooking = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { entryId, payoutReference } = request.data || {};
  if (typeof entryId !== "string" || !/^[a-f0-9]{64}_sports$/.test(entryId) || typeof payoutReference !== "string" || payoutReference.trim().length < 3 || payoutReference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "أدخل رقم مرجع التسوية الصحيح.");
  }
  const entryRef = db.doc("walletPlatformFundsEntries/" + entryId);
  const fundsRef = db.doc("walletPlatformFunds/main");
  let amountIQD = 0, duplicate = false;
  await db.runTransaction(async (tx) => {
    const entrySnap = await tx.get(entryRef);
    if (!entrySnap.exists) throw new HttpsError("not-found", "سجل الحجز غير موجود.");
    const entry = entrySnap.data();
    if (entry.status === "settled") { duplicate = true; amountIQD = Number(entry.amountIQD || 0); return; }
    if (entry.status !== "awaiting_settlement") throw new HttpsError("failed-precondition", "حالة التسوية غير صالحة.");
    const fundsSnap = await tx.get(fundsRef);
    amountIQD = Number(entry.amountIQD);
    const bookingRef = db.doc("sportsBookings/" + entry.bookingId);
    const bookingSnap = await tx.get(bookingRef);
    if (!Number.isSafeInteger(amountIQD) || amountIQD <= 0 || !fundsSnap.exists || Number(fundsSnap.data().bookingCollectedIQD || 0) < amountIQD || !bookingSnap.exists) {
      throw new HttpsError("failed-precondition", "رصيد التسوية أو سجل الحجز غير متطابق.");
    }
    const now = FieldValue.serverTimestamp();
    tx.update(fundsRef, { bookingCollectedIQD: Number(fundsSnap.data().bookingCollectedIQD || 0) - amountIQD, bookingSettledIQD: Number(fundsSnap.data().bookingSettledIQD || 0) + amountIQD, updatedAt: now });
    tx.update(entryRef, { status: "settled", payoutReference: payoutReference.trim(), settledBy: adminUid, settledAt: now });
    tx.update(bookingRef, { settlementStatus: "settled", payoutReference: payoutReference.trim(), settledAt: now });
  });
  return { success: true, duplicate, amountIQD };
});

exports.requestPlatformCommissionWithdrawal = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { amountIQD, destination, method, requestId } = request.data || {};
  if (!validAmount(amountIQD) || typeof destination !== "string" || destination.trim().length < 3 || destination.length > 120 ||
      !["bank_transfer","zaincash","superqi","other"].includes(method) || !validRequestId(requestId)) {
    throw new HttpsError("invalid-argument", "بيانات سحب الأرباح غير مكتملة.");
  }
  const id = crypto.createHash("sha256").update(adminUid + ":commission:" + requestId).digest("hex");
  const ref = db.doc("platformCommissionWithdrawals/" + id);
  await db.runTransaction(async tx => {
    const [prior, revenue] = await Promise.all([tx.get(ref), tx.get(db.doc("walletPlatformRevenue/main"))]);
    if (prior.exists) return;
    const total = revenue.exists ? Number(revenue.data().totalIQD || 0) : 0;
    const withdrawn = revenue.exists ? Number(revenue.data().withdrawnIQD || 0) : 0;
    if (amountIQD > total - withdrawn) throw new HttpsError("failed-precondition", "الرصيد المتاح من العمولات لا يكفي.");
    const now = FieldValue.serverTimestamp();
    tx.create(ref, { adminUid, amountIQD, destination: destination.trim(), method, status: "requested", createdAt: now });
    tx.set(db.doc("walletPlatformRevenue/main"), { withdrawnIQD: withdrawn + amountIQD, updatedAt: now }, { merge: true });
  });
  return { success: true, status: "requested" };
});

exports.sendWalletAnnouncement = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { title, message, audience } = request.data || {};
  if (typeof title !== "string" || title.trim().length < 3 || title.length > 100 ||
      typeof message !== "string" || message.trim().length < 3 || message.length > 1000 ||
      !["all", "verified"].includes(audience)) {
    throw new HttpsError("invalid-argument", "عنوان أو نص التنبيه غير صالح.");
  }
  const ref = await db.collection("walletAnnouncements").add({
    title: title.trim(), message: message.trim(), audience, active: true,
    createdBy: adminUid, createdAt: FieldValue.serverTimestamp()
  });
  return { success: true, announcementId: ref.id };
});

exports.getWalletSettings = onCall(async (request) => {
  requireUser(request);
  const snap = await db.doc("walletSettings/main").get();
  return { transferFeeIQD: snap.exists ? snap.data().transferFeeIQD : DEFAULT_FEE_IQD, currency: CURRENCY };
});

exports.listWalletAdminNotifications = onCall(async (request) => {
  requireAdmin(request);
  const snap = await db.collection("walletAdminNotifications").orderBy("createdAt", "desc").limit(30).get();
  return { notifications: snap.docs.map(d => { const x = d.data(); return { id: d.id, type: x.type || "", message: x.message || "", status: x.status || "" }; }) };
});

exports.getWalletAnnouncements = onCall(async (request) => {
  const uid = requireUser(request);
  const verified = await db.doc("walletVerifications/" + uid).get();
  const snap = await db.collection("walletAnnouncements").where("active", "==", true).limit(30).get();
  return { announcements: snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .filter(x => x.audience === "all" || (verified.exists && verified.data().status === "approved")) };
});

exports.upsertSettlementAccount = onCall(async (request) => {
 const adminUid=requireAdmin(request);
 const {accountId,bankName,accountHolder,accountNumber,iban,currency,enabled}=request.data||{};
 if(typeof accountId!=="string"||!/^[a-z0-9_-]{3,40}$/.test(accountId)||typeof bankName!=="string"||bankName.trim().length<2||bankName.length>100||typeof accountHolder!=="string"||accountHolder.trim().length<2||accountHolder.length>100||typeof accountNumber!=="string"||accountNumber.trim().length<4||accountNumber.length>64||(iban!==undefined&&(typeof iban!=="string"||iban.length>64))||!["IQD","USD","EUR","GBP"].includes(currency)||typeof enabled!=="boolean") throw new HttpsError("invalid-argument","بيانات الحساب المصرفي غير صالحة.");
 await db.doc("settlementAccounts/"+accountId).set({accountId,bankName:bankName.trim(),accountHolder:accountHolder.trim(),accountNumber:accountNumber.trim().replace(/\s+/g,""),iban:(iban||"").trim().replace(/\s+/g,""),currency,enabled,updatedBy:adminUid,updatedAt:FieldValue.serverTimestamp()},{merge:true});
 await db.collection("walletAdminNotifications").add({type:"settlement_account_updated",status:"unread",message:(enabled?"تم ربط/تفعيل حساب تسوية: ":"تم إيقاف حساب تسوية: ")+bankName.trim(),createdAt:FieldValue.serverTimestamp()});
 return {success:true,accountId,enabled};
});
exports.listSettlementAccounts = onCall(async (request) => {
 requireAdmin(request); const snap=await db.collection("settlementAccounts").limit(100).get();
 return {accounts:snap.docs.map(d=>({id:d.id,...d.data()}))};
});
exports.disableSettlementAccount = onCall(async (request) => {
 const adminUid=requireAdmin(request),{accountId}=request.data||{};
 if(typeof accountId!=="string"||!/^[a-z0-9_-]{3,40}$/.test(accountId)) throw new HttpsError("invalid-argument","معرّف الحساب غير صالح.");
 const ref=db.doc("settlementAccounts/"+accountId),snap=await ref.get();
 if(!snap.exists) throw new HttpsError("not-found","الحساب المصرفي غير موجود.");
 await ref.set({enabled:false,updatedBy:adminUid,updatedAt:FieldValue.serverTimestamp()},{merge:true});
 return {success:true,enabled:false};
});


// Device-token registration and manager-controlled push notifications.
exports.registerPushToken = onCall(async (request) => {
  const uid = requireUser(request);
  const { token, platform } = request.data || {};
  if (typeof token !== "string" || token.length < 40 || token.length > 4096 ||
      !["web", "android", "ios"].includes(platform)) {
    throw new HttpsError("invalid-argument", "رمز الإشعارات أو نوع الجهاز غير صالح.");
  }
  const tokenId = crypto.createHash("sha256").update(token).digest("hex");
  await db.doc("pushTokens/" + tokenId).set({
    uid, token, platform, enabled: true, updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { success: true };
});

exports.setPushPreference = onCall(async (request) => {
  const uid = requireUser(request);
  const { enabled } = request.data || {};
  if (typeof enabled !== "boolean") throw new HttpsError("invalid-argument", "إعداد الإشعارات غير صالح.");
  await db.doc("notificationPreferences/" + uid).set({
    uid, pushEnabled: enabled, updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  if (!enabled) {
    const tokens = await db.collection("pushTokens").where("uid", "==", uid).get();
    const batch = db.batch();
    tokens.docs.forEach(doc => batch.set(doc.ref, { enabled: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true }));
    await batch.commit();
  }
  return { success: true, enabled };
});

exports.publishAppContent = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { type, title, body, target, sendNotification } = request.data || {};
  if (!["announcement", "news", "offer"].includes(type) ||
      typeof title !== "string" || title.trim().length < 3 || title.length > 100 ||
      typeof body !== "string" || body.trim().length < 3 || body.length > 2000 ||
      !["all", "customers", "traders", "offices", "doctors"].includes(target) ||
      typeof sendNotification !== "boolean") {
    throw new HttpsError("invalid-argument", "تحقق من نوع المنشور والعنوان والمحتوى والجمهور.");
  }
  const ref = await db.collection("appContent").add({
    type, title: title.trim(), body: body.trim(), target, active: true,
    createdBy: adminUid, createdAt: FieldValue.serverTimestamp()
  });
  let push = { sent: 0, failed: 0 };
  if (sendNotification) push = await dispatchAppPush({ title: title.trim(), body: body.trim(), target, contentId: ref.id, adminUid });
  return { success: true, contentId: ref.id, push };
});

exports.sendAppPushNotification = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { title, body, audience, targetUid } = request.data || {};
  if (typeof title !== "string" || title.trim().length < 3 || title.length > 100 ||
      typeof body !== "string" || body.trim().length < 3 || body.length > 1000 ||
      !["all", "user"].includes(audience) ||
      (audience === "user" && (typeof targetUid !== "string" || targetUid.length < 1 || targetUid.length > 128))) {
    throw new HttpsError("invalid-argument", "بيانات الإشعار غير صالحة.");
  }
  return await dispatchAppPush({ title: title.trim(), body: body.trim(), audience, targetUid, adminUid });
});

async function dispatchAppPush({ title, body, target, audience, targetUid, contentId, adminUid }) {
  let query = db.collection("pushTokens").where("enabled", "==", true);
  const uid = targetUid || (audience === "user" ? targetUid : null);
  if (uid) query = query.where("uid", "==", uid);
  const snap = await query.limit(2000).get();
  const eligible = [];
  for (const doc of snap.docs) {
    const tokenData = doc.data();
    if (uid && tokenData.uid !== uid) continue;
    if (!uid && target && target !== "all") {
      const profile = await db.doc("users/" + tokenData.uid).get();
      const role = profile.exists ? (profile.data().requestedRole || profile.data().accountType || "consumer") : "consumer";
      const matches = target === "customers" ? ["consumer"].includes(role)
        : target === "traders" ? ["trader", "trader_pending"].includes(role)
        : target === "offices" ? ["office", "office_pending"].includes(role)
        : target === "doctors" ? ["doctor", "doctor_pending"].includes(role) : false;
      if (!matches) continue;
    }
    const pref = await db.doc("notificationPreferences/" + tokenData.uid).get();
    if (!pref.exists || pref.data().pushEnabled !== false) eligible.push(doc);
  }
  let sent = 0, failed = 0;
  for (let i = 0; i < eligible.length; i += 500) {
    const group = eligible.slice(i, i + 500);
    if (!group.length) continue;
    const response = await getMessaging().sendEachForMulticast({
      tokens: group.map(d => d.data().token),
      notification: { title, body },
      data: { contentId: contentId || "", click_action: "FLUTTER_NOTIFICATION_CLICK" },
      android: { priority: "high", notification: { channelId: "default" } }
    });
    sent += response.successCount; failed += response.failureCount;
    const batch = db.batch();
    response.responses.forEach((result, index) => {
      if (!result.success && ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(result.error && result.error.code)) {
        batch.set(group[index].ref, { enabled: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
    });
    await batch.commit();
  }
  await db.collection("notificationSendLogs").add({
    title, body, target: target || audience || "all", targetUid: targetUid || null,
    contentId: contentId || null, sent, failed, createdBy: adminUid,
    createdAt: FieldValue.serverTimestamp()
  });
  return { success: true, sent, failed, registeredDevices: eligible.length };
}


// Private AI assistant and image generation. The provider key is a Firebase Secret;
// it is never shipped to the browser or Android package.
const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const AI_TEXT_MODEL = "gpt-6.2-sol";
const AI_IMAGE_MODEL = "gpt-image-2";

async function consumeAiQuota(uid, kind) {
  const today = new Date().toISOString().slice(0, 10);
  const ref = db.doc("aiUsage/" + uid);
  const limit = kind === "image" ? 3 : 25;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    const count = data.day === today ? Number(data[kind + "Count"] || 0) : 0;
    if (count >= limit) throw new HttpsError("resource-exhausted",
      kind === "image" ? "وصلت إلى الحد اليومي المجاني للتصاميم. حاول غداً." : "وصلت إلى الحد اليومي للمحادثات المجانية. حاول غداً.");
    tx.set(ref, { day: today, [kind + "Count"]: count + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
}

async function callOpenAI(path, payload) {
  const key = OPENAI_API_KEY.value();
  if (!key) throw new HttpsError("failed-precondition", "مفتاح خدمة الذكاء الاصطناعي لم يُضف إلى الخادم بعد.");
  const response = await fetch("https://api.openai.com/v1/" + path, {
    method: "POST",
    headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(110000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("OpenAI provider error:", response.status, body && body.error && body.error.code);
    if (response.status === 429) throw new HttpsError("resource-exhausted", "خدمة الذكاء الاصطناعي مشغولة أو رصيد الاستخدام غير كافٍ. حاول لاحقاً.");
    if (response.status === 401 || response.status === 403) throw new HttpsError("failed-precondition", "مفتاح خدمة الذكاء الاصطناعي غير صالح أو لا يملك الصلاحية المطلوبة.");
    throw new HttpsError("unavailable", "تعذر إكمال طلب الذكاء الاصطناعي حالياً.");
  }
  return body;
}

exports.aiAssistant = onCall({ secrets: [OPENAI_API_KEY], timeoutSeconds: 120, memory: "512MiB" }, async (request) => {
  const uid = requireUser(request);
  const prompt = String((request.data || {}).prompt || "").trim();
  const mode = (request.data || {}).mode === "design" ? "design" : "chat";
  if (!prompt || prompt.length > 3000) throw new HttpsError("invalid-argument", "اكتب طلباً لا يتجاوز 3000 حرف.");
  await consumeAiQuota(uid, "chat");
  const historyRef = db.collection("users").doc(uid).collection("aiAssistantMessages");
  const prior = await historyRef.orderBy("createdAt", "desc").limit(16).get();
  const history = prior.docs.reverse().map((doc) => {
    const d = doc.data();
    return { role: d.role === "assistant" ? "assistant" : "user", content: String(d.text || "").slice(0, 3000) };
  });
  const system = mode === "design"
    ? "أنت مساعد إبداعي عربي داخل تطبيق كلشي يمك. ساعد في ابتكار أفكار الشعارات والإعلانات والهوية البصرية ووصف التصاميم بدقة، لكن لا تدّعِ أنك أنشأت صورة ما لم تستخدم أداة توليد الصور."
    : "أنت المساعد الذكي لتطبيق كلشي يمك. أجب بالعربية الواضحة، وكن عملياً ومختصراً، واطلب التوضيح عند الحاجة.";
  const result = await callOpenAI("responses", {
    model: AI_TEXT_MODEL, instructions: system,
    input: [...history, { role: "user", content: prompt }],
    max_output_tokens: 1200
  });
  const answer = typeof result.output_text === "string" ? result.output_text.trim() :
    (result.output || []).flatMap((item) => item.content || []).filter((item) => item.type === "output_text").map((item) => item.text).join("\n").trim();
  if (!answer) throw new HttpsError("unavailable", "لم يصل رد نصي من خدمة المساعد.");
  await historyRef.add({ role: "user", text: prompt, mode, createdAt: FieldValue.serverTimestamp() });
  await historyRef.add({ role: "assistant", text: answer, mode, createdAt: FieldValue.serverTimestamp() });
  return { answer };
});

exports.aiGetHistory = onCall(async (request) => {
  const uid = requireUser(request);
  const snap = await db.collection("users").doc(uid).collection("aiAssistantMessages").orderBy("createdAt", "desc").limit(40).get();
  return { messages: snap.docs.reverse().map((doc) => {
    const d = doc.data();
    return { role: d.role === "assistant" ? "assistant" : "user", text: String(d.text || ""), mode: d.mode || "chat" };
  }) };
});

exports.aiGenerateImage = onCall({ secrets: [OPENAI_API_KEY], timeoutSeconds: 120, memory: "1GiB" }, async (request) => {
  const uid = requireUser(request);
  const prompt = String((request.data || {}).prompt || "").trim();
  if (!prompt || prompt.length > 1200) throw new HttpsError("invalid-argument", "صف التصميم بما لا يتجاوز 1200 حرف.");
  await consumeAiQuota(uid, "image");
  const result = await callOpenAI("images/generations", {
    model: AI_IMAGE_MODEL,
    prompt: "Create a polished, high-quality visual design. Do not add random text or watermarks. User brief: " + prompt,
    size: "1024x1024", quality: "medium", output_format: "png"
  });
  const encoded = result && result.data && result.data[0] && result.data[0].b64_json;
  if (typeof encoded !== "string" || encoded.length < 100) throw new HttpsError("unavailable", "لم تصل الصورة من خدمة التوليد.");
  return { imageDataUrl: "data:image/png;base64," + encoded };
});
