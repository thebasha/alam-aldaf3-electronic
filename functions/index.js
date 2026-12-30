const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");

// Bound function fan-out to reduce abuse-driven cost spikes and limit blast radius.
setGlobalOptions({ maxInstances: 10, timeoutSeconds: 60 });
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { getMessaging } = require("firebase-admin/messaging");
const { getAuth } = require("firebase-admin/auth");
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
// UID allowlist bootstrap for the designated primary owner account only.
const PRIMARY_ADMIN_UID = "Aigy7fJ5lsa4p4PCcmdAG76jGx63";
exports.bootstrapPrimaryAdmin = onCall(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول أولاً.");
  if (request.auth.uid !== PRIMARY_ADMIN_UID || request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "هذا الحساب غير مخوّل لاعتماد المدير الرئيسي.");
  }
  const auth = getAuth();
  const user = await auth.getUser(PRIMARY_ADMIN_UID);
  if (!user.emailVerified) {
    throw new HttpsError("permission-denied", "يجب توثيق البريد الإلكتروني للحساب أولاً.");
  }
  await auth.setCustomUserClaims(PRIMARY_ADMIN_UID, { ...(user.customClaims || {}), admin: true, superAdmin: true });
  return { success: true, message: "تم اعتماد صلاحية المدير الرئيسي." };
});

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
  // Every authenticated account receives its own independent wallet at first app entry.
  // Financial operations remain protected by wallet verification and server-side checks.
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
  const uid = requireUser(request);
  const result = await createWalletForUid(uid);
  const verification = await syncWalletVerification(uid, request.auth.token || {});
  return { walletNumber: result.walletNumber, balanceIQD: result.balanceIQD, currency: result.currency, verificationStatus: verification.status };
});
exports.ensureWalletForApprovedMerchant = onCall(async (request) => {
  requireAdmin(request); const { uid } = request.data || {};
  if (typeof uid !== "string" || uid.length < 1 || uid.length > 128) throw new HttpsError("invalid-argument", "معرّف الحساب غير صالح.");
  const result = await createWalletForUid(uid); return { success: true, walletNumber: result.walletNumber };
});

exports.transferWallet = onCall(async (request) => {
  const uid = requireUser(request);
  const { toWalletNumber, amountIQD, requestId } = request.data || {};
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
    const transfer = { senderUid: uid, receiverUid, fromWalletNumber: senderSnap.data().walletNumber, toWalletNumber, amountIQD, feeIQD, totalDebitIQD: total, currency: CURRENCY, status: "completed", createdAt: now };
    tx.update(senderRef, { balanceIQD: senderSnap.data().balanceIQD - total, updatedAt: now });
    tx.update(receiverRef, { balanceIQD: receiverSnap.data().balanceIQD + amountIQD, updatedAt: now });
    tx.set(feeRef, { totalIQD: (feeSnap.exists ? Number(feeSnap.data().totalIQD || 0) : 0) + feeIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
    tx.create(transferRef, transfer);
    const senderLedger = db.doc("walletTransactions/" + id + "_out");
    const receiverLedger = db.doc("walletTransactions/" + id + "_in");
    tx.create(senderLedger, { uid, type: "transfer_out", amountIQD: -total, transferAmountIQD: amountIQD, feeIQD, counterpartyWallet: toWalletNumber, transferId: id, createdAt: now });
    tx.create(receiverLedger, { uid: receiverUid, type: "transfer_in", amountIQD, counterpartyWallet: senderSnap.data().walletNumber, transferId: id, createdAt: now });
    return { duplicate: false, transfer };
  });
  return { success: true, duplicate: outcome.duplicate, amountIQD: outcome.transfer.amountIQD, feeIQD: outcome.transfer.feeIQD, totalDebitIQD: outcome.transfer.totalDebitIQD };
});

exports.requestWalletDeposit = onCall(async (request) => {
  const uid = requireUser(request);
  const { amountIQD, method, reference, requestId } = request.data || {};
  if (!validAmount(amountIQD) || !validRequestId(requestId) || !["zaincash","superqi","qi_card","bank_transfer","other","paypal_transfer"].includes(method) || typeof reference !== "string" || reference.trim().length < 3 || reference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات طلب الإيداع غير مكتملة.");
  }
  const commissionRatePercent = 1;
  const commissionIQD = Math.round(amountIQD * commissionRatePercent / 100);
  const totalDueIQD = amountIQD + commissionIQD;
  if (!Number.isSafeInteger(totalDueIQD) || totalDueIQD > 55000000) throw new HttpsError("invalid-argument", "إجمالي مبلغ التعبئة والعمولة يتجاوز الحد المسموح.");
  const ref = db.doc("walletDepositRequests/" + crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex"));
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const prior = await tx.get(ref);
    if (prior.exists) {
      const existing = prior.data();
      if (existing.amountIQD !== amountIQD || existing.method !== method || existing.reference !== reference.trim()) {
        throw new HttpsError("already-exists", "رقم العملية مستخدم لطلب تعبئة مختلف.");
      }
      return;
    }
    tx.create(ref, { uid, amountIQD, commissionRatePercent, commissionIQD, totalDueIQD, method, reference: reference.trim(), status: "pending_review", currency: CURRENCY, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review", creditedAmountIQD: amountIQD, commissionRatePercent, commissionIQD, totalDueIQD, currency: CURRENCY };
});

exports.reviewWalletDeposit = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { depositId, decision, receivedConfirmed, receivedAmountIQD, receivedReference } = request.data || {};
  if (typeof depositId !== "string" || !/^[a-f0-9]{64}$/.test(depositId) || !["approve","reject"].includes(decision)) {
    throw new HttpsError("invalid-argument", "طلب مراجعة غير صالح.");
  }
  if (decision === "approve" && (receivedConfirmed !== true || !validAmount(receivedAmountIQD) ||
      typeof receivedReference !== "string" || receivedReference.trim().length < 3 || receivedReference.trim().length > 120)) {
    throw new HttpsError("failed-precondition", "لا يمكن إضافة الرصيد قبل تأكيد استلام المبلغ فعلياً وإدخال مرجع التحويل.");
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
      const [settingsSnap, revenueSnap] = await Promise.all([tx.get(settingsRef), tx.get(revenueRef)]);
      const ratePercent = Number(d.commissionRatePercent);
      const commissionIQD = Math.round(d.amountIQD * ratePercent / 100);
      const totalDueIQD = d.amountIQD + commissionIQD;
      // Preserve the exact quote already shown to a customer on a pending legacy request.
      if (!Number.isSafeInteger(totalDueIQD) || ![1, 5].includes(ratePercent) ||
          d.commissionIQD !== commissionIQD || d.totalDueIQD !== totalDueIQD) {
        throw new HttpsError("failed-precondition", "طلب التعبئة لا يحتوي عرضاً مالياً موثقاً. راجعه يدوياً قبل الاعتماد.");
      }
      if (receivedAmountIQD !== totalDueIQD) {
        throw new HttpsError("failed-precondition", "المبلغ المستلم لا يطابق إجمالي المبلغ المطلوب مع العمولة. لم تتم إضافة الرصيد.");
      }
      const normalizedReceivedReference = receivedReference.trim();
      const receivedReferenceId = crypto.createHash("sha256")
        .update(String(d.method || "unknown") + ":" + normalizedReceivedReference)
        .digest("hex");
      const receivedReferenceRef = db.doc("walletDepositReferences/" + receivedReferenceId);
      const priorReceivedReference = await tx.get(receivedReferenceRef);
      if (priorReceivedReference.exists) {
        throw new HttpsError("already-exists", "مرجع الاستلام مستخدم مسبقاً في طلب تعبئة آخر.");
      }
      const now = FieldValue.serverTimestamp();
      tx.create(receivedReferenceRef, {
        depositId, uid: d.uid, method: d.method || "unknown",
        reference: normalizedReceivedReference, confirmedBy: adminUid, createdAt: now
      });
      // The customer receives the full requested top-up; the quoted fee is additional and credited to platform revenue.
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + d.amountIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/" + depositId + "_deposit"), { uid: d.uid, type: "deposit", amountIQD: d.amountIQD, grossAmountIQD: d.amountIQD, commissionIQD, commissionRatePercent: ratePercent, totalPaidIQD: totalDueIQD, receivedAmountIQD, receivedReference: normalizedReceivedReference, receivedConfirmed: true, depositId, createdAt: now });
      tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + commissionIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.update(depositRef, { status: "approved", grossAmountIQD: totalDueIQD, topUpAmountIQD: d.amountIQD, commissionIQD, commissionRatePercent: ratePercent, totalPaidIQD: totalDueIQD, receivedAmountIQD, receivedReference: normalizedReceivedReference, receivedConfirmed: true, creditedAmountIQD: d.amountIQD, reviewedBy: adminUid, reviewedAt: now });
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
  const commissionRatePercent = 1;
  const commissionIQD = Math.round(amountIQD * commissionRatePercent / 100);
  const totalDebitIQD = amountIQD + commissionIQD;
  if (!Number.isSafeInteger(totalDebitIQD)) throw new HttpsError("invalid-argument", "إجمالي السحب والعمولة غير صالح.");
  const withdrawalId = crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex");
  const ref = db.doc("walletWithdrawalRequests/" + withdrawalId);
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const prior = await tx.get(ref);
    if (prior.exists) {
      const existing = prior.data();
      if (existing.amountIQD !== amountIQD || existing.method !== method || existing.destination !== destination.trim()) {
        throw new HttpsError("already-exists", "رقم العملية مستخدم لطلب سحب مختلف.");
      }
      return;
    }
    const walletRef = db.doc("wallets/" + uid);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists || walletSnap.data().balanceIQD < totalDebitIQD) {
      throw new HttpsError("failed-precondition", "الرصيد لا يكفي لمبلغ السحب والعمولة. إجمالي الخصم: " + totalDebitIQD + " د.ع.");
    }
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - totalDebitIQD, updatedAt: now });
    tx.create(ref, { uid, amountIQD, payoutAmountIQD: amountIQD, commissionRatePercent, commissionIQD, totalDebitIQD, method, destination: destination.trim(), status: "pending_review", reservedAt: now, currency: CURRENCY, createdAt: now });
    tx.create(db.doc("walletTransactions/" + withdrawalId + "_hold"), { uid, type: "withdrawal_hold", amountIQD: -totalDebitIQD, payoutAmountIQD: amountIQD, commissionIQD, commissionRatePercent, withdrawalId, createdAt: now });
  });
  return { success: true, status: "pending_review", payoutAmountIQD: amountIQD, commissionRatePercent, commissionIQD, totalDebitIQD, currency: CURRENCY };
});

exports.reviewWalletWithdrawal = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { withdrawalId, decision, payoutConfirmed, payoutAmountConfirmedIQD, payoutReference } = request.data || {};
  if (typeof withdrawalId !== "string" || !/^[a-f0-9]{64}$/.test(withdrawalId) || !["approve","reject"].includes(decision)) {
    throw new HttpsError("invalid-argument", "طلب مراجعة غير صالح.");
  }
  if (decision === "approve" && (payoutConfirmed !== true || !validAmount(payoutAmountConfirmedIQD) ||
      typeof payoutReference !== "string" || payoutReference.trim().length < 3 || payoutReference.trim().length > 120)) {
    throw new HttpsError("failed-precondition", "لا يمكن اعتماد السحب قبل تأكيد تنفيذ الدفع فعلياً وإدخال المبلغ ومرجع العملية.");
  }
  const ref = db.doc("walletWithdrawalRequests/" + withdrawalId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().status !== "pending_review") throw new HttpsError("failed-precondition", "طلب السحب غير موجود أو تمت مراجعته.");
    const d = snap.data();
    const walletRef = db.doc("wallets/" + d.uid);
    const walletSnap = await tx.get(walletRef);
    const revenueRef = db.doc("walletPlatformRevenue/main");
    const revenueSnap = await tx.get(revenueRef);
    if (!walletSnap.exists) throw new HttpsError("not-found", "المحفظة غير موجودة.");
    const payoutAmountIQD = Number(d.payoutAmountIQD || d.amountIQD);
    const commissionRatePercent = Number(d.commissionRatePercent || 1);
    const commissionIQD = Number.isSafeInteger(d.commissionIQD) ? d.commissionIQD : Math.round(payoutAmountIQD * commissionRatePercent / 100);
    const totalDebitIQD = Number.isSafeInteger(d.totalDebitIQD) ? d.totalDebitIQD : payoutAmountIQD + commissionIQD;
    const now = FieldValue.serverTimestamp();
    if (decision === "approve") {
      if (payoutAmountConfirmedIQD !== payoutAmountIQD) {
        throw new HttpsError("failed-precondition", "المبلغ المدفوع فعلياً لا يطابق مبلغ السحب المطلوب.");
      }
      const normalizedPayoutReference = payoutReference.trim();
      const payoutRefId = crypto.createHash("sha256").update(normalizedPayoutReference).digest("hex");
      const payoutRef = db.doc("walletPayoutReferences/" + payoutRefId);
      const priorPayoutRef = await tx.get(payoutRef);
      if (priorPayoutRef.exists) throw new HttpsError("already-exists", "مرجع الدفع مستخدم في عملية سحب أخرى.");
      if (!d.reservedAt) {
        if (walletSnap.data().balanceIQD < totalDebitIQD) throw new HttpsError("failed-precondition", "الرصيد لا يكفي لمبلغ السحب والعمولة.");
        tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - totalDebitIQD, updatedAt: now });
      }
      tx.create(payoutRef, { withdrawalId, uid: d.uid, payoutAmountIQD, reference: normalizedPayoutReference, confirmedBy: adminUid, createdAt: now });
      tx.create(db.doc("walletTransactions/" + withdrawalId + "_withdraw"), {
        uid: d.uid, type: "withdrawal", amountIQD: -totalDebitIQD, payoutAmountIQD,
        commissionRatePercent, commissionIQD, totalDebitIQD, payoutConfirmed: true,
        payoutAmountConfirmedIQD, payoutReference: normalizedPayoutReference, withdrawalId, createdAt: now
      });
      tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + commissionIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.update(ref, { status: "approved", payoutAmountIQD, commissionRatePercent, commissionIQD, totalDebitIQD, payoutConfirmed: true, payoutAmountConfirmedIQD, payoutReference: normalizedPayoutReference, reviewedBy: adminUid, reviewedAt: now });
    } else {
      if (d.reservedAt) {
        tx.update(walletRef, { balanceIQD: Number(walletSnap.data().balanceIQD || 0) + totalDebitIQD, updatedAt: now });
        tx.create(db.doc("walletTransactions/" + withdrawalId + "_refund"), { uid: d.uid, type: "withdrawal_refund", amountIQD: totalDebitIQD, withdrawalId, createdAt: now });
      }
      tx.update(ref, { status: "rejected", reviewedBy: adminUid, reviewedAt: now });
    }
  });
  return { success: true, decision };
});

exports.payStadiumBooking = onCall(async (request) => {
  const uid = requireUser(request);
  const { bookingId, requestId, feePaymentMethod = "wallet" } = request.data || {};
  if (typeof bookingId !== "string" || !/^[A-Za-z0-9_-]{15,80}$/.test(bookingId) || !validRequestId(requestId) || !["wallet","points"].includes(feePaymentMethod)) {
    throw new HttpsError("invalid-argument", "بيانات الحجز أو طريقة دفع العمولة غير صالحة.");
  }
  const paymentId = crypto.createHash("sha256").update(uid + ":stadium:" + requestId).digest("hex");
  const paymentRef = db.doc("walletPayments/" + paymentId);
  const bookingRef = db.doc("stadiumBookings/" + bookingId);
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(paymentRef);
    if (prior.exists) {
      if (prior.data().reference !== bookingId) throw new HttpsError("already-exists", "رقم العملية مستخدم لحجز آخر.");
      return;
    }
    const bookingSnap = await tx.get(bookingRef);
    if (!bookingSnap.exists) throw new HttpsError("not-found", "الحجز غير موجود.");
    const booking = bookingSnap.data();
    if (!validAmount(booking.totalIQD) || !Number.isSafeInteger(booking.durationHours) || booking.durationHours < 1 || booking.durationHours > 4 ||
        typeof booking.time !== "string" || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(booking.time)) {
      throw new HttpsError("failed-precondition", "بيانات قيمة الحجز أو مدته غير صالحة.");
    }
    if (booking.customerUid !== uid || booking.status !== "accepted" || booking.paymentStatus !== "unpaid") {
      throw new HttpsError("failed-precondition", "يجب أن يقبل صاحب الملعب الحجز أولاً، أو أن الحجز دُفع مسبقاً.");
    }
    const feePayerRole = booking.feePayerRole || "customer";
    const feePayerUid = booking.feePayerUid || uid;
    if (!["customer", "owner"].includes(feePayerRole) ||
        (feePayerRole === "customer" && feePayerUid !== uid) ||
        (feePayerRole === "owner" && feePayerUid !== booking.ownerUid)) {
      throw new HttpsError("failed-precondition", "جهة دفع رسم الحجز غير صالحة.");
    }
    await requireVerifiedWallet(uid, tx);
    if (feePayerUid !== uid) await requireVerifiedWallet(feePayerUid, tx);
    const revenueRef = db.doc("walletPlatformRevenue/main");
    const customerWalletRef = db.doc("wallets/" + uid);
    const feeWalletRef = db.doc("wallets/" + feePayerUid);
    const [customerWalletSnap, feeWalletSnap, stadiumSnap, sameDay, revenueSnap] = await Promise.all([
      tx.get(customerWalletRef), tx.get(feeWalletRef),
      tx.get(db.doc("stadiums/" + booking.stadiumId)),
      tx.get(db.collection("stadiumBookings").where("stadiumId", "==", booking.stadiumId).where("date", "==", booking.date)),
      tx.get(revenueRef)
    ]);
    if (!stadiumSnap.exists || stadiumSnap.data().published !== true || stadiumSnap.data().ownerUid !== booking.ownerUid) {
      throw new HttpsError("failed-precondition", "الملعب لم يعد متاحاً للحجز.");
    }
    const bookingFeeIQD = DEFAULT_FEE_IQD;
    const customerPaysFee = feePayerUid === uid;
    if (feePaymentMethod === "points" && !customerPaysFee) {
      throw new HttpsError("failed-precondition", "يمكن للعضو دفع عمولة الحجز بالنقاط عندما تكون العمولة مستحقة عليه؛ عمولة صاحب الملعب تبقى على صاحبها.");
    }
    const customerDebitIQD = booking.totalIQD + (customerPaysFee && feePaymentMethod === "wallet" ? bookingFeeIQD : 0);
    const ownerFeeDebitIQD = customerPaysFee ? 0 : bookingFeeIQD;
    if (!Number.isSafeInteger(customerDebitIQD) || !customerWalletSnap.exists ||
        customerWalletSnap.data().status !== "active" || customerWalletSnap.data().balanceIQD < customerDebitIQD) {
      throw new HttpsError("failed-precondition", "رصيد المحفظة غير كافٍ لمبلغ الحجز. إجمالي الخصم النقدي: " + customerDebitIQD + " د.ع.");
    }
    if (ownerFeeDebitIQD > 0 && (!feeWalletSnap.exists || feeWalletSnap.data().status !== "active" || feeWalletSnap.data().balanceIQD < ownerFeeDebitIQD)) {
      throw new HttpsError("failed-precondition", "رصيد صاحب الملعب لا يكفي لدفع رسم التطبيق 500 د.ع.");
    }
    const start = (v) => Number(v.slice(0,2))*60 + Number(v.slice(3,5));
    const requestedStart = start(booking.time), requestedEnd = requestedStart + booking.durationHours*60;
    const collision = sameDay.docs.some(doc => {
      if (doc.id === bookingId) return false;
      const x = doc.data();
      if (!["accepted","confirmed"].includes(x.status)) return false;
      const otherStart = start(x.time), otherEnd = otherStart + x.durationHours*60;
      return requestedStart < otherEnd && otherStart < requestedEnd;
    });
    if (collision) throw new HttpsError("already-exists", "هذا الموعد حُجز بالفعل. اختر وقتاً آخر.");
    const now = FieldValue.serverTimestamp();
    let pointsDebit = { points: 0, balanceAfterPoints: null };
    if (feePaymentMethod === "points") {
      pointsDebit = await debitMemberPointsInTransaction(tx, feePayerUid, bookingFeeIQD, "stadium_booking_fee", bookingId, "عمولة حجز ملعب");
    }
    tx.update(customerWalletRef, { balanceIQD: customerWalletSnap.data().balanceIQD - customerDebitIQD, updatedAt: now });
    if (ownerFeeDebitIQD > 0) {
      tx.update(feeWalletRef, { balanceIQD: feeWalletSnap.data().balanceIQD - ownerFeeDebitIQD, updatedAt: now });
    }
    const totalDebitIQD = customerDebitIQD + ownerFeeDebitIQD;
    tx.update(bookingRef, {
      status: "confirmed", paymentStatus: "paid", paidAt: now, paymentId,
      feePayerUid, feePayerRole, bookingFeeIQD, customerDebitIQD, ownerFeeDebitIQD, feePaymentMethod, pointsDebited: pointsDebit.points,
      totalDebitIQD, updatedAt: now
    });
    tx.create(paymentRef, {
      uid, amountIQD: totalDebitIQD, customerAmountIQD: customerDebitIQD,
      providerAmountIQD: booking.totalIQD, bookingFeeIQD, feePayerUid, feePayerRole,
      purpose: "stadium_booking", reference: bookingId, feePaymentMethod, pointsDebited: pointsDebit.points, status: "paid", createdAt: now
    });
    tx.create(db.doc("walletTransactions/" + paymentId + "_payment"), {
      uid, type: "stadium_booking_payment", amountIQD: -customerDebitIQD,
      providerAmountIQD: booking.totalIQD, bookingFeeIQD: customerPaysFee ? bookingFeeIQD : 0,
      paymentId, bookingId, createdAt: now
    });
    if (ownerFeeDebitIQD > 0) {
      tx.create(db.doc("walletTransactions/" + paymentId + "_owner_fee"), {
        uid: feePayerUid, type: "stadium_booking_app_fee", amountIQD: -ownerFeeDebitIQD,
        bookingFeeIQD, paymentId, bookingId, createdAt: now
      });
    }
    tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + bookingFeeIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
  });
  return { success: true, status: "paid", bookingFeeIQD: DEFAULT_FEE_IQD };
});

exports.payWithWallet = onCall(async (request) => {
  const uid = requireUser(request);
  const { amountIQD, purpose, reference, requestId, paymentMethod = "wallet" } = request.data || {};
  if (!validAmount(amountIQD) || !validRequestId(requestId) || !["subscription","product"].includes(purpose) ||
      !["wallet","points"].includes(paymentMethod) || (paymentMethod === "points" && purpose !== "subscription") ||
      typeof reference !== "string" || reference.trim().length < 2 || reference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات الدفع غير صالحة.");
  }
  const id = crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex");
  const paymentRef = db.doc("walletPayments/" + id);
  const walletRef = db.doc("wallets/" + uid);
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(paymentRef);
    if (prior.exists) {
      if (prior.data().reference !== reference.trim() || prior.data().purpose !== purpose) {
        throw new HttpsError("already-exists", "رقم العملية مستخدم لعملية دفع مختلفة.");
      }
      return;
    }
    if (paymentMethod === "points") {
      const debit = await debitMemberPointsInTransaction(tx, uid, amountIQD, "subscription_payment", id, "دفع اشتراك التطبيق");
      tx.create(paymentRef, {
        uid, amountIQD, purpose, paymentMethod: "points", pointsDebited: debit.points,
        pointsValueIQD: POINT_VALUE_IQD, reference: reference.trim(), status: "paid",
        createdAt: FieldValue.serverTimestamp()
      });
      return;
    }
    await requireVerifiedWallet(uid, tx);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists || walletSnap.data().status !== "active" || walletSnap.data().balanceIQD < amountIQD) {
      throw new HttpsError("failed-precondition", "رصيد المحفظة غير كافٍ.");
    }
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - amountIQD, updatedAt: now });
    tx.create(paymentRef, { uid, amountIQD, purpose, paymentMethod: "wallet", reference: reference.trim(), status: "paid", createdAt: now });
    tx.create(db.doc("walletTransactions/" + id + "_payment"), { uid, type: purpose === "subscription" ? "subscription_payment" : "product_payment", amountIQD: -amountIQD, paymentId: id, createdAt: now });
  });
  return { success: true, amountIQD, paymentMethod };
});


// Wallet identity verification: phone must be Firebase-verified; national ID is represented
// by last four digits plus a private Storage proof path (never store the full ID number).

// Privacy-first verification: only the verification result and method are retained.
function verifiedContactMethod(token) {
  if (typeof token.phone_number === "string" && token.phone_number.startsWith("+")) return "phone";
  if (token.email_verified === true && typeof token.email === "string" && token.email.includes("@")) return "email";
  return null;
}
async function syncWalletVerification(uid, token) {
  const ref = db.doc("walletVerifications/" + uid);
  const method = verifiedContactMethod(token || {});
  if (method) {
    const contact = method === "phone" ? token.phone_number : String(token.email).trim().toLowerCase();
    const verifiedContactHash = crypto.createHash("sha256").update(method + ":" + contact).digest("hex");
    await ref.set({
      uid, status: "approved", verificationMethod: method, verificationScore: 100,
      verifiedContactHash, verifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    return { status: "approved", verificationMethod: method, verificationScore: 100 };
  }
  const existing = await ref.get();
  if (existing.exists && existing.data().status === "approved") {
    await ref.set({ status: "not_submitted", verificationScore: 0, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  return { status: "not_submitted", verificationMethod: null, verificationScore: 0 };
}
exports.getWalletVerificationStatus = onCall(async (request) => {
  const uid = requireUser(request);
  const [verification, settings] = await Promise.all([
    syncWalletVerification(uid, request.auth.token || {}),
    db.doc("walletSettings/main").get()
  ]);
  return {
    status: verification.status,
    verificationMethod: verification.verificationMethod,
    verificationScore: verification.verificationScore,
    transferFeeIQD: settings.exists ? settings.data().transferFeeIQD : DEFAULT_FEE_IQD
  };
});
exports.submitWalletVerification = onCall(async (request) => {
  const uid = requireUser(request), requestedMethod = request.data?.method;
  const token = request.auth.token || {};
  const phoneOk = typeof token.phone_number === "string" && token.phone_number.startsWith("+");
  const emailOk = token.email_verified === true && typeof token.email === "string" && token.email.includes("@");
  if (requestedMethod !== "phone" && requestedMethod !== "email") throw new HttpsError("invalid-argument", "اختر التفعيل عبر الهاتف أو البريد الإلكتروني.");
  if (requestedMethod === "phone" && !phoneOk) throw new HttpsError("failed-precondition", "يجب تأكيد رقم الهاتف برسالة SMS أولاً.");
  if (requestedMethod === "email" && !emailOk) throw new HttpsError("failed-precondition", "يجب تأكيد البريد الإلكتروني أولاً.");
  const verification = await syncWalletVerification(uid, token);
  if (verification.status !== "approved" || verification.verificationMethod !== requestedMethod) {
    throw new HttpsError("failed-precondition", "تعذر مطابقة وسيلة الاتصال المؤكدة مع الحساب.");
  }
  await db.collection("walletAdminNotifications").add({
    type: "verification_completed", uid, status: "unread",
    message: "اكتمل توثيق وسيلة اتصال المحفظة", verificationMethod: requestedMethod,
    createdAt: FieldValue.serverTimestamp()
  });
  return { success: true, ...verification };
});

exports.listWalletAdminQueue = onCall(async (request) => {
  requireAdmin(request);
  const [deposits, withdrawals] = await Promise.all([
    db.collection("walletDepositRequests").where("status", "==", "pending_review").limit(50).get(),
    db.collection("walletWithdrawalRequests").where("status", "==", "pending_review").limit(50).get()
  ]);
  const verRows = [];
  const depositRows = deposits.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, commissionIQD: d.commissionIQD || 0, commissionRatePercent: d.commissionRatePercent || 10, totalDueIQD: d.totalDueIQD || null, method: d.method, reference: d.reference, status: d.status }; });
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
  requireUser(request);
  return { ratePercent: 1, currency: CURRENCY, appliesTo: "all_deposits", chargedOnTop: true };
});

exports.updateWalletDepositCommission = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { ratePercent } = request.data || {};
  if (ratePercent !== undefined && ratePercent !== 1) {
    throw new HttpsError("failed-precondition", "عمولة شحن المحفظة ثابتة ومعتمدة بنسبة 1% ولا يمكن تغييرها من هذه الشاشة.");
  }
  await db.doc("walletSettings/main").set({ depositCommissionRatePercent: 1, depositCommissionChargedOnTop: true, updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { success: true, ratePercent: 1, chargedOnTop: true };
});

exports.getWalletAdminFinance = onCall(async (request) => {
  requireAdmin(request);
  const [revenue, deposits, withdrawals, transfers] = await Promise.all([
    db.doc("walletPlatformRevenue/main").get(),
    db.collection("walletDepositRequests").orderBy("createdAt", "desc").limit(30).get(),
    db.collection("platformCommissionWithdrawals").orderBy("createdAt", "desc").limit(30).get(),
    db.collection("walletTransfers").orderBy("createdAt", "desc").limit(30).get()
  ]);
  const totalIQD = revenue.exists ? Number(revenue.data().totalIQD || 0) : 0;
  const withdrawnIQD = revenue.exists ? Number(revenue.data().withdrawnIQD || 0) : 0;
  return {
    totalCommissionIQD: totalIQD, withdrawnIQD, availableIQD: Math.max(0, totalIQD - withdrawnIQD),
    deposits: deposits.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, topUpAmountIQD:d.topUpAmountIQD||d.amountIQD, totalPaidIQD:d.totalPaidIQD||d.totalDueIQD||d.amountIQD, commissionIQD:d.commissionIQD||0, commissionRatePercent:d.commissionRatePercent||1, creditedAmountIQD:d.creditedAmountIQD||0, status:d.status||"", method:d.method||"", createdAt:d.createdAt||null }; }),
    withdrawals: withdrawals.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, commissionRatePercent:d.commissionRatePercent||1, commissionIQD:d.commissionIQD||0, totalDebitIQD:d.totalDebitIQD||d.amountIQD, status:d.status||"", destination:d.destination||"", createdAt:d.createdAt||null }; }),
    transfers: transfers.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, feeIQD:d.feeIQD||0, status:d.status||"", createdAt:d.createdAt||null }; })
  };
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


/* Transport-provider wallet: server-authoritative balance and acceptance flow.
 * These callable endpoints must be deployed before the V2 client enables acceptance.
 * Client Firestore writes are intentionally not used for balance changes.
 */
const TRANSPORT_PROVIDER_FEE_IQD = 500;
function transportRequestId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{12,100}$/.test(value);
}
function transportProviderWallet(uid) {
  return db.doc("providerWallets/" + uid);
}
function transportProviderLedger(uid, requestCollection, requestId) {
  const id = crypto.createHash("sha256").update(uid + ":" + requestCollection + ":" + requestId + ":provider-fee").digest("hex");
  return { id, ref: db.doc("providerWalletTransactions/" + id) };
}
async function assertTransportProvider(uid) {
  const snap = await db.doc("users/" + uid).get();
  if (!snap.exists) throw new HttpsError("failed-precondition", "ملف مقدم الخدمة غير موجود.");
  const profile = snap.data();
  const allowedRoles = ["taxi", "delivery", "cargo"];
  if (!allowedRoles.includes(profile.requestedRole) || !allowedRoles.includes(profile.accountType)) {
    throw new HttpsError("permission-denied", "محفظة مقدم النقل مخصصة لحسابات التكسي والتوصيل والنقليات المعتمدة.");
  }
  return profile;
}
exports.ensureTransportProviderWallet = onCall(async (request) => {
  const uid = requireUser(request);
  await assertTransportProvider(uid);
  const ref = transportProviderWallet(uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) tx.create(ref, {
      uid, balanceIQD: 0, currency: CURRENCY, status: "active",
      billingMode: "per_order", subscriptionStatus: "inactive",
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
  });
  const [wallet, settings] = await Promise.all([ref.get(), db.doc("transportProviderSettings/main").get()]);
  return {
    wallet: wallet.data(),
    feeIQD: settings.exists && Number.isSafeInteger(settings.data().feeIQD) ? settings.data().feeIQD : TRANSPORT_PROVIDER_FEE_IQD
  };
});
exports.requestTransportProviderTopUp = onCall(async (request) => {
  const uid = requireUser(request);
  await assertTransportProvider(uid);
  const { amountIQD, method, reference, requestId } = request.data || {};
  if (!Number.isSafeInteger(amountIQD) || amountIQD < 1000 || amountIQD > 50000000 ||
      !transportRequestId(requestId) ||
      !["zaincash", "superqi", "qi_card", "bank_transfer", "other"].includes(method) ||
      typeof reference !== "string" || reference.trim().length < 3 || reference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات شحن رصيد مقدم الخدمة غير مكتملة.");
  }
  const id = crypto.createHash("sha256").update(uid + ":provider-topup:" + requestId).digest("hex");
  const ref = db.doc("transportProviderTopUpRequests/" + id);
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(ref);
    if (prior.exists) {
      const existing = prior.data();
      if (existing.amountIQD !== amountIQD || existing.method !== method || existing.reference !== reference.trim()) {
        throw new HttpsError("already-exists", "رقم العملية مستخدم لطلب شحن مختلف.");
      }
      return;
    }
    tx.create(ref, { uid, amountIQD, method, reference: reference.trim(), status: "pending_review", currency: CURRENCY, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review", amountIQD };
});
exports.reviewTransportProviderTopUp = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { topUpId, decision } = request.data || {};
  if (typeof topUpId !== "string" || !/^[a-f0-9]{64}$/.test(topUpId) || !["approve", "reject"].includes(decision)) {
    throw new HttpsError("invalid-argument", "طلب مراجعة الشحن غير صالح.");
  }
  const ref = db.doc("transportProviderTopUpRequests/" + topUpId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().status !== "pending_review") throw new HttpsError("failed-precondition", "طلب الشحن غير موجود أو تمت مراجعته.");
    const data = snap.data(), walletRef = transportProviderWallet(data.uid), wallet = await tx.get(walletRef);
    if (!wallet.exists) throw new HttpsError("failed-precondition", "محفظة مقدم الخدمة غير مهيأة.");
    const now = FieldValue.serverTimestamp();
    if (decision === "approve") {
      tx.update(walletRef, { balanceIQD: Number(wallet.data().balanceIQD || 0) + data.amountIQD, updatedAt: now });
      tx.create(db.doc("providerWalletTransactions/" + topUpId + "_topup"), {
        uid: data.uid, type: "top_up", amountIQD: data.amountIQD, topUpId, reviewedBy: adminUid, createdAt: now
      });
      tx.update(ref, { status: "approved", reviewedBy: adminUid, reviewedAt: now });
    } else {
      tx.update(ref, { status: "rejected", reviewedBy: adminUid, reviewedAt: now });
    }
  });
  return { success: true, decision };
});
exports.setTransportProviderBillingMode = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { uid, billingMode } = request.data || {};
  if (typeof uid !== "string" || uid.length < 1 || uid.length > 128 || !["per_order", "subscription"].includes(billingMode)) {
    throw new HttpsError("invalid-argument", "بيانات طريقة احتساب العمولة غير صالحة.");
  }
  const ref = transportProviderWallet(uid), snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "محفظة مقدم الخدمة غير موجودة.");
  await ref.set({ billingMode, updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { success: true, billingMode };
});
exports.upsertTransportProviderPackage = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { packageId, title, priceIQD, durationDays, enabled } = request.data || {};
  if (typeof packageId !== "string" || !/^[a-z0-9_-]{3,40}$/.test(packageId) ||
      typeof title !== "string" || title.trim().length < 2 || title.length > 80 ||
      !Number.isSafeInteger(priceIQD) || priceIQD < 1000 || priceIQD > 50000000 ||
      !Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 365 ||
      typeof enabled !== "boolean") {
    throw new HttpsError("invalid-argument", "بيانات باقة مقدم الخدمة غير صالحة.");
  }
  await db.doc("transportProviderPackages/" + packageId).set({
    packageId, title: title.trim(), priceIQD, durationDays, enabled,
    updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { success: true, packageId };
});
exports.grantTransportProviderSubscription = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { uid, packageId, requestId } = request.data || {};
  if (typeof uid !== "string" || uid.length < 1 || uid.length > 128 ||
      typeof packageId !== "string" || !/^[a-z0-9_-]{3,40}$/.test(packageId) || !validRequestId(requestId)) {
    throw new HttpsError("invalid-argument", "بيانات تفعيل الاشتراك أو رقم العملية غير صالحة.");
  }
  const walletRef = transportProviderWallet(uid), packageRef = db.doc("transportProviderPackages/" + packageId);
  const paymentId = crypto.createHash("sha256").update(uid + ":transport-subscription:" + requestId).digest("hex");
  const paymentRef = db.doc("transportProviderSubscriptionPayments/" + paymentId);
  const outcome = await db.runTransaction(async (tx) => {
    const [walletSnap, packSnap, priorSnap] = await Promise.all([tx.get(walletRef), tx.get(packageRef), tx.get(paymentRef)]);
    if (priorSnap.exists) return { duplicate: true, pointsDebited: Number(priorSnap.data().pointsDebited || 0), expiresAt: priorSnap.data().expiresAt };
    if (!walletSnap.exists || walletSnap.data().status !== "active" || !packSnap.exists || packSnap.data().enabled !== true) {
      throw new HttpsError("failed-precondition", "المحفظة أو باقة الاشتراك غير متاحة.");
    }
    const pack = packSnap.data(), durationDays = Number(pack.durationDays), priceIQD = Number(pack.priceIQD);
    if (!Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 365 || !validAmount(priceIQD)) {
      throw new HttpsError("failed-precondition", "سعر أو مدة باقة الاشتراك غير صالحة.");
    }
    const debit = await debitMemberPointsInTransaction(tx, uid, priceIQD, "transport_provider_subscription", paymentId, "اشتراك مقدم خدمة النقل");
    const expiresAt = new Date(Date.now() + durationDays * 86400000);
    const now = FieldValue.serverTimestamp();
    tx.set(walletRef, {
      billingMode: "subscription", subscriptionStatus: "active", packageId,
      subscriptionExpiresAt: expiresAt, updatedBy: adminUid, updatedAt: now
    }, { merge: true });
    tx.create(paymentRef, { uid, packageId, priceIQD, paymentMethod: "points", pointsDebited: debit.points, status: "paid", expiresAt, approvedBy: adminUid, createdAt: now });
    return { duplicate: false, pointsDebited: debit.points, expiresAt: expiresAt.toISOString() };
  });
  return { success: true, subscriptionStatus: "active", ...outcome };
});
exports.submitTransportProviderOffer = onCall(async (request) => {
  const providerUid = requireUser(request);
  const profile = await assertTransportProvider(providerUid);
  if (profile.driverOnline !== true) throw new HttpsError("failed-precondition", "فعّل استقبال الطلبات قبل إرسال عرض الأجرة.");
  const { requestId, fareIQD, feePaymentMethod = "wallet" } = request.data || {};
  if (!transportRequestId(requestId) || !Number.isSafeInteger(fareIQD) || fareIQD < 1000 || fareIQD > 50000000 || !["wallet","points"].includes(feePaymentMethod)) {
    throw new HttpsError("invalid-argument", "أدخل أجرة صحيحة وحدد طريقة دفع عمولة التطبيق.");
  }
  const requestRef = db.doc("transportRequests/" + requestId);
  const offerRef = requestRef.collection("offers").doc(providerUid);
  await db.runTransaction(async (tx) => {
    const [requestSnap, offerSnap] = await Promise.all([tx.get(requestRef), tx.get(offerRef)]);
    if (!requestSnap.exists) throw new HttpsError("not-found", "طلب النقل غير موجود.");
    const data = requestSnap.data();
    if (data.status !== "pending") throw new HttpsError("failed-precondition", "لم يعد الطلب متاحاً لتقديم عرض.");
    if (data.customerUid === providerUid) throw new HttpsError("permission-denied", "لا يمكنك تقديم عرض على طلبك الشخصي.");
    if (data.governorate && profile.taxiGovernorate && data.governorate !== profile.taxiGovernorate) {
      throw new HttpsError("permission-denied", "الطلب خارج نطاق المحافظة المسجل في حسابك.");
    }
    if (offerSnap.exists && offerSnap.data().status === "accepted") {
      throw new HttpsError("already-exists", "سبق قبول عرضك لهذا الطلب.");
    }
    const payload = {
      providerUid, providerName: String(profile.displayName || profile.name || "مقدم خدمة").slice(0, 80),
      providerRole: profile.requestedRole, fareIQD, feePaymentMethod, currency: CURRENCY, status: "pending",
      createdAt: offerSnap.exists ? offerSnap.data().createdAt : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };
    if (offerSnap.exists) tx.set(offerRef, payload, { merge: true });
    else tx.create(offerRef, payload);
  });
  return { success: true, status: "pending_customer_approval", fareIQD };
});

exports.acceptTransportProviderOffer = onCall(async (request) => {
  const customerUid = requireUser(request);
  const { requestId, providerUid } = request.data || {};
  if (!transportRequestId(requestId) || typeof providerUid !== "string" || providerUid.length < 1 || providerUid.length > 128) {
    throw new HttpsError("invalid-argument", "بيانات عرض الأجرة غير صالحة.");
  }
  await assertTransportProvider(providerUid);
  const requestRef = db.doc("transportRequests/" + requestId);
  const offerRef = requestRef.collection("offers").doc(providerUid);
  const walletRef = transportProviderWallet(providerUid);
  const settingsRef = db.doc("transportProviderSettings/main");
  const ledger = transportProviderLedger(providerUid, "transportRequests", requestId);
  const outcome = await db.runTransaction(async (tx) => {
    const [requestSnap, offerSnap, walletSnap, settingsSnap, ledgerSnap] = await Promise.all([
      tx.get(requestRef), tx.get(offerRef), tx.get(walletRef), tx.get(settingsRef), tx.get(ledger.ref)
    ]);
    if (!requestSnap.exists) throw new HttpsError("not-found", "طلب النقل غير موجود.");
    const data = requestSnap.data();
    if (data.customerUid !== customerUid) throw new HttpsError("permission-denied", "هذا الطلب لا يخص حسابك.");
    if (data.status === "accepted" && data.driverUid === providerUid && ledgerSnap.exists) {
      return { duplicate: true, fareIQD: data.agreedFareIQD, feeIQD: ledgerSnap.data().feeIQD || 0, balanceIQD: Number(walletSnap.data()?.balanceIQD || 0) };
    }
    if (data.status !== "pending") throw new HttpsError("failed-precondition", "لم يعد الطلب متاحاً لقبول عرض.");
    if (!offerSnap.exists || offerSnap.data().status !== "pending") throw new HttpsError("not-found", "عرض الأجرة لم يعد متاحاً.");
    if (!walletSnap.exists || walletSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظة مقدم الخدمة غير مفعلة.");
    const offer = offerSnap.data();
    const billingMode = walletSnap.data().billingMode || "per_order";
    const feeIQD = settingsSnap.exists && Number.isSafeInteger(settingsSnap.data().feeIQD) ? settingsSnap.data().feeIQD : TRANSPORT_PROVIDER_FEE_IQD;
    let balanceIQD = Number(walletSnap.data().balanceIQD || 0);
    const feePaymentMethod = offerSnap.data().feePaymentMethod || "wallet";
    let pointsDebit = { points: 0, balanceAfterPoints: null };
    if (billingMode === "per_order" && feePaymentMethod === "points") {
      pointsDebit = await debitMemberPointsInTransaction(tx, providerUid, feeIQD, "taxi_order_fee", requestId, "عمولة طلب تكسي أو توصيل");
    } else if (billingMode === "per_order") {
      if (!Number.isSafeInteger(feeIQD) || feeIQD < 0 || balanceIQD < feeIQD) {
        throw new HttpsError("failed-precondition", "رصيد مقدم الخدمة لا يكفي لرسم التطبيق البالغ " + feeIQD + " د.ع.");
      }
      balanceIQD -= feeIQD;
      tx.update(walletRef, { balanceIQD, updatedAt: FieldValue.serverTimestamp() });
    } else if (billingMode === "subscription") {
      const expiry = walletSnap.data().subscriptionExpiresAt;
      const expiryDate = expiry && typeof expiry.toDate === "function" ? expiry.toDate() : (expiry instanceof Date ? expiry : null);
      if (walletSnap.data().subscriptionStatus !== "active" || !expiryDate || expiryDate.getTime() <= Date.now()) {
        throw new HttpsError("failed-precondition", "اشتراك مقدم الخدمة منتهٍ.");
      }
    } else {
      throw new HttpsError("failed-precondition", "طريقة احتساب رسم مقدم الخدمة غير معروفة.");
    }
    const now = FieldValue.serverTimestamp();
    const chargedFee = billingMode === "per_order" ? feeIQD : 0;
    tx.update(requestRef, {
      status: "accepted", driverUid: providerUid, acceptedBy: providerUid,
      agreedFareIQD: offer.fareIQD, fareCurrency: CURRENCY, fareApprovedBy: customerUid,
      feeIQD: chargedFee, feePayerUid: providerUid, feePaymentMethod: billingMode === "per_order" ? feePaymentMethod : "subscription",
      pointsDebited: pointsDebit.points,
      feeStatus: billingMode === "per_order" ? "charged" : "covered_by_subscription",
      acceptedAt: now, updatedAt: now
    });
    tx.update(offerRef, { status: "accepted", acceptedAt: now, approvedBy: customerUid });
    tx.create(ledger.ref, {
      uid: providerUid, requestCollection: "transportRequests", requestId,
      type: billingMode === "per_order" ? "order_fee" : "subscription_covered_order",
      billingMode, feeIQD: chargedFee, feePaymentMethod: billingMode === "per_order" ? feePaymentMethod : "subscription",
      pointsDebited: pointsDebit.points, balanceAfterIQD: balanceIQD, createdAt: now
    });
    return { duplicate: false, fareIQD: offer.fareIQD, feeIQD: chargedFee, balanceIQD };
  });
  return { success: true, ...outcome };
});

exports.acceptTaxiRequest = onCall(async (request) => {
  const providerUid = requireUser(request);
  const { requestId, paymentMethod = "wallet" } = request.data || {};
  if (typeof requestId !== "string" || !/^[A-Za-z0-9_-]{15,100}$/.test(requestId) || !["wallet","points"].includes(paymentMethod)) {
    throw new HttpsError("invalid-argument", "رقم الطلب أو طريقة دفع العمولة غير صالحة.");
  }
  const requestRef = db.doc("taxiRequests/" + requestId);
  const userRef = db.doc("users/" + providerUid);
  const settingsRef = db.doc("appSettings/taxiDelivery");
  const walletRef = db.doc("wallets/" + providerUid);
  const outcome = await db.runTransaction(async (tx) => {
    const revenueRef = db.doc("walletPlatformRevenue/main");
    const [requestSnap, userSnap, settingsSnap, revenueSnap] = await Promise.all([
      tx.get(requestRef), tx.get(userRef), tx.get(settingsRef), tx.get(revenueRef)
    ]);
    if (!requestSnap.exists) throw new HttpsError("not-found", "طلب التكسي غير موجود.");
    const data = requestSnap.data();
    if (data.status === "accepted" && data.acceptedBy === providerUid) return { duplicate: true, feeIQD: Number(data.commissionIQD || 0), pointsDebited: Number(data.pointsDebited || 0) };
    if (data.status !== "pending") throw new HttpsError("failed-precondition", "تم قبول الطلب أو لم يعد متاحاً.");
    const profile = userSnap.exists ? userSnap.data() : {};
    if (profile.accountType !== "taxi" || profile.subscriptionStatus !== "active") {
      throw new HttpsError("permission-denied", "استقبال الطلبات متاح لصاحب التكسي المعتمد واشتراكه فعال فقط.");
    }
    const percent = settingsSnap.exists ? Number(settingsSnap.data().commissionPercent) : NaN;
    if (!Number.isFinite(percent) || percent < 0 || percent > 50 || !Number.isSafeInteger(data.fareIQD) || data.fareIQD < 1) {
      throw new HttpsError("failed-precondition", "إعدادات العمولة أو أجرة الطلب غير صالحة.");
    }
    const feeIQD = Math.round(data.fareIQD * percent / 100);
    if (data.commissionIQD !== feeIQD) throw new HttpsError("failed-precondition", "تغيرت العمولة أو بيانات الطلب؛ حدّث الطلب قبل القبول.");
    let pointsDebit = { points: 0, balanceAfterPoints: null };
    if (paymentMethod === "points") {
      pointsDebit = await debitMemberPointsInTransaction(tx, providerUid, feeIQD, "taxi_request_fee", requestId, "عمولة طلب تكسي");
    } else {
      await requireVerifiedWallet(providerUid, tx);
      const walletSnap = await tx.get(walletRef);
      if (!walletSnap.exists || walletSnap.data().status !== "active" || Number(walletSnap.data().balanceIQD || 0) < feeIQD) {
        throw new HttpsError("failed-precondition", "رصيد محفظة صاحب التكسي لا يكفي لدفع العمولة.");
      }
      const now = FieldValue.serverTimestamp();
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - feeIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/taxi_" + crypto.createHash("sha256").update(requestId + ":" + providerUid).digest("hex")), {
        uid: providerUid, type: "taxi_platform_fee", amountIQD: -feeIQD, requestId, createdAt: now
      });
    }
    const now = FieldValue.serverTimestamp();
    tx.update(requestRef, {
      status: "accepted", acceptedBy: providerUid, feePaymentMethod: paymentMethod,
      feePaidIQD: feeIQD, pointsDebited: pointsDebit.points,
      taxiPhone: String(profile.phone || "").slice(0, 40), acceptedAt: now, updatedAt: now
    });
    tx.set(revenueRef, {
      totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + feeIQD,
      currency: CURRENCY, updatedAt: now
    }, { merge: true });
    return { duplicate: false, feeIQD, pointsDebited: pointsDebit.points };
  });
  return { success: true, ...outcome };
});

exports.acceptTransportProviderRequest = onCall(async () => {
  throw new HttpsError("failed-precondition", "تم إيقاف القبول المباشر. يجب على مقدم الخدمة إرسال عرض أجرة، ثم يوافق الزبون قبل تثبيت الرحلة واحتساب رسم التطبيق.");
});

exports.ensureTransportProviderWalletForUser = onCall(async (request) => {
  requireAdmin(request);
  const { uid } = request.data || {};
  if (typeof uid !== "string" || uid.length < 1 || uid.length > 128) throw new HttpsError("invalid-argument", "معرّف المستخدم غير صالح.");
  const profile = await assertTransportProvider(uid);
  const ref = transportProviderWallet(uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) tx.create(ref, {
      uid, balanceIQD: 0, currency: CURRENCY, status: "active",
      billingMode: "per_order", subscriptionStatus: "inactive",
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      initializedBy: request.auth.uid
    });
  });
  return { success: true, uid, walletReady: true, providerName: profile.displayName || profile.phone || "" };
});

exports.setTransportProviderFee = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { feeIQD } = request.data || {};
  if (!Number.isSafeInteger(feeIQD) || feeIQD < 0 || feeIQD > 50000) {
    throw new HttpsError("invalid-argument", "عمولة مقدم الخدمة يجب أن تكون رقماً صحيحاً بين صفر و50,000 دينار.");
  }
  await db.doc("transportProviderSettings/main").set({
    feeIQD, updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { success: true, feeIQD };
});


// -----------------------------------------------------------------------------
// Member points cards: prepaid, non-transferable credits for platform fees only.
// SuperQi receipt verification remains a manual manager action until an official
// merchant API is connected. These points are never wallet cash or product funds.
// -----------------------------------------------------------------------------
const POINT_VALUE_IQD = 250; // One member point covers exactly 250 IQD in eligible app fees.
const pointsRequiredForFeeIQD = (feeIQD) => {
  if (!Number.isSafeInteger(feeIQD) || feeIQD < 0 || feeIQD % POINT_VALUE_IQD !== 0) {
    throw new HttpsError("failed-precondition", "قيمة الرسوم يجب أن تكون من مضاعفات 250 دينار حتى لا يُخصم من العضو أكثر من المستحق.");
  }
  return feeIQD / POINT_VALUE_IQD;
};

async function debitMemberPointsInTransaction(tx, uid, feeIQD, sourceType, sourceId, description) {
  const points = pointsRequiredForFeeIQD(feeIQD);
  if (points === 0) return { points: 0, balanceAfterPoints: null, debitId: null };
  const debitId = crypto.createHash("sha256").update(uid + ":" + sourceType + ":" + sourceId).digest("hex");
  const balanceRef = db.doc("memberPoints/" + uid);
  const ledgerRef = db.doc("memberPointsLedger/" + debitId);
  const [balanceSnap, ledgerSnap] = await Promise.all([tx.get(balanceRef), tx.get(ledgerRef)]);
  if (ledgerSnap.exists) throw new HttpsError("already-exists", "تم استقطاع نقاط هذه العملية مسبقاً.");
  const oldBalance = balanceSnap.exists ? Number(balanceSnap.data().balancePoints || 0) : 0;
  if (!Number.isSafeInteger(oldBalance) || oldBalance < points) {
    throw new HttpsError("failed-precondition", "رصيد النقاط غير كافٍ. اشترِ بطاقة نقاط ثم أعد المحاولة.");
  }
  const balanceAfterPoints = oldBalance - points;
  const now = FieldValue.serverTimestamp();
  tx.set(balanceRef, {
    uid, balancePoints: balanceAfterPoints,
    totalDebitedPoints: (balanceSnap.exists ? Number(balanceSnap.data().totalDebitedPoints || 0) : 0) + points,
    updatedAt: now
  }, { merge: true });
  tx.create(ledgerRef, {
    uid, type: "platform_fee_debit", points: -points,
    amountEquivalentIQD: feeIQD, balanceAfterPoints, sourceType, sourceId,
    description: String(description || "رسوم خدمة التطبيق").slice(0, 120),
    createdAt: now
  });
  return { points, balanceAfterPoints, debitId };
}

const POINTS_CARD_PACKAGES = Object.freeze({
  points_5: { points: 5, priceIQD: 5500 },
  points_10: { points: 10, priceIQD: 10500 },
  points_15: { points: 15, priceIQD: 15500 }
});

exports.requestPointsCardPurchase = onCall(async (request) => {
  const uid = requireUser(request);
  const { packageId, paymentReference, requestId } = request.data || {};
  const pack = POINTS_CARD_PACKAGES[packageId];
  if (!pack || !validRequestId(requestId) || typeof paymentReference !== "string" ||
      paymentReference.trim().length < 3 || paymentReference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "اختر فئة صحيحة وأدخل مرجع دفع SuperQi ورقم الطلب.");
  }
  const id = crypto.createHash("sha256").update(uid + ":points-card:" + requestId).digest("hex");
  const ref = db.doc("pointsCardPurchases/" + id);
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(ref);
    if (prior.exists) {
      const old = prior.data();
      if (old.packageId !== packageId || old.paymentReference !== paymentReference.trim()) {
        throw new HttpsError("already-exists", "رقم الطلب مستخدم لطلب بطاقة مختلف.");
      }
      return;
    }
    tx.create(ref, {
      uid, packageId, points: pack.points, priceIQD: pack.priceIQD,
      currency: CURRENCY, paymentMethod: "superqi",
      paymentReference: paymentReference.trim(), status: "pending_review",
      createdAt: FieldValue.serverTimestamp()
    });
  });
  return { success: true, purchaseId: id, status: "pending_review", points: pack.points, priceIQD: pack.priceIQD, currency: CURRENCY };
});

exports.getMyPointsBalance = onCall(async (request) => {
  const uid = requireUser(request);
  const [balanceSnap, ledgerSnap, purchasesSnap] = await Promise.all([
    db.doc("memberPoints/" + uid).get(),
    db.collection("memberPointsLedger").where("uid", "==", uid).limit(20).get(),
    db.collection("pointsCardPurchases").where("uid", "==", uid).limit(10).get()
  ]);
  return {
    balancePoints: balanceSnap.exists ? Number(balanceSnap.data().balancePoints || 0) : 0,
    pointValueIQD: POINT_VALUE_IQD,
    ledger: ledgerSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })),
    purchases: purchasesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }))
  };
});

exports.listPointsCardPurchaseQueue = onCall(async (request) => {
  requireAdmin(request);
  const snap = await db.collection("pointsCardPurchases").where("status", "==", "pending_review").orderBy("createdAt", "asc").limit(100).get();
  return { purchases: snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) };
});

exports.reviewPointsCardPurchase = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { purchaseId, decision, receivedConfirmed, receivedAmountIQD, receivedReference } = request.data || {};
  if (typeof purchaseId !== "string" || !/^[a-f0-9]{64}$/.test(purchaseId) || !["approve", "reject"].includes(decision)) {
    throw new HttpsError("invalid-argument", "طلب البطاقة غير صالح.");
  }
  if (decision === "approve" && (receivedConfirmed !== true || !validAmount(receivedAmountIQD) ||
      typeof receivedReference !== "string" || receivedReference.trim().length < 3 || receivedReference.trim().length > 120)) {
    throw new HttpsError("failed-precondition", "لا تمنح النقاط قبل تأكيد استلام المبلغ فعلياً وإدخال مرجع SuperQi.");
  }
  const purchaseRef = db.doc("pointsCardPurchases/" + purchaseId);
  await db.runTransaction(async (tx) => {
    const purchaseSnap = await tx.get(purchaseRef);
    if (!purchaseSnap.exists) throw new HttpsError("not-found", "طلب شراء البطاقة غير موجود.");
    const purchase = purchaseSnap.data();
    if (purchase.status !== "pending_review") throw new HttpsError("failed-precondition", "تمت مراجعة هذا الطلب مسبقاً.");
    const pack = POINTS_CARD_PACKAGES[purchase.packageId];
    if (!pack || purchase.points !== pack.points || purchase.priceIQD !== pack.priceIQD) {
      throw new HttpsError("failed-precondition", "بيانات فئة البطاقة غير مطابقة للتسعير المعتمد.");
    }
    if (decision === "reject") {
      tx.update(purchaseRef, { status: "rejected", reviewedBy: adminUid, reviewedAt: FieldValue.serverTimestamp() });
      return;
    }
    if (receivedAmountIQD !== pack.priceIQD) {
      throw new HttpsError("failed-precondition", "المبلغ المستلم لا يطابق سعر البطاقة. لم تتم إضافة النقاط.");
    }
    const normalizedReference = receivedReference.trim();
    const referenceId = crypto.createHash("sha256").update("superqi:" + normalizedReference).digest("hex");
    const referenceRef = db.doc("pointsCardPaymentReferences/" + referenceId);
    const balanceRef = db.doc("memberPoints/" + purchase.uid);
    const [referenceSnap, balanceSnap] = await Promise.all([tx.get(referenceRef), tx.get(balanceRef)]);
    if (referenceSnap.exists) throw new HttpsError("already-exists", "مرجع SuperQi مستخدم مسبقاً لبطاقة أخرى.");
    const oldBalance = balanceSnap.exists ? Number(balanceSnap.data().balancePoints || 0) : 0;
    if (!Number.isSafeInteger(oldBalance) || oldBalance < 0 || oldBalance > 100000000) {
      throw new HttpsError("failed-precondition", "رصيد النقاط الحالي غير صالح؛ أوقفنا الإضافة للمراجعة.");
    }
    const now = FieldValue.serverTimestamp();
    tx.create(referenceRef, { purchaseId, uid: purchase.uid, reference: normalizedReference, confirmedBy: adminUid, createdAt: now });
    tx.set(balanceRef, {
      uid: purchase.uid, balancePoints: oldBalance + pack.points,
      totalGrantedPoints: (balanceSnap.exists ? Number(balanceSnap.data().totalGrantedPoints || 0) : 0) + pack.points,
      updatedAt: now
    }, { merge: true });
    tx.create(db.doc("memberPointsLedger/" + purchaseId), {
      uid: purchase.uid, type: "card_purchase_credit", points: pack.points,
      balanceAfterPoints: oldBalance + pack.points, purchaseId, packageId: purchase.packageId,
      priceIQD: pack.priceIQD, paymentMethod: "superqi",
      receivedAmountIQD, receivedReference: normalizedReference, receivedConfirmed: true,
      createdBy: adminUid, createdAt: now
    });
    tx.update(purchaseRef, {
      status: "credited", receivedAmountIQD, receivedReference: normalizedReference,
      receivedConfirmed: true, creditedPoints: pack.points,
      reviewedBy: adminUid, reviewedAt: now, creditedAt: now
    });
  });
  return { success: true, decision, status: decision === "approve" ? "credited" : "rejected" };
});

exports.activateMemberSubscription = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { subscriptionId, paymentMethod, requestId, receivedConfirmed, receivedAmountIQD, receivedReference } = request.data || {};
  if (typeof subscriptionId !== "string" || subscriptionId.length < 1 || subscriptionId.length > 128 ||
      !validRequestId(requestId) || !["points","receipt"].includes(paymentMethod)) {
    throw new HttpsError("invalid-argument", "بيانات تفعيل الاشتراك غير صالحة.");
  }
  if (paymentMethod === "receipt" && (receivedConfirmed !== true || !validAmount(receivedAmountIQD) ||
      typeof receivedReference !== "string" || receivedReference.trim().length < 3 || receivedReference.trim().length > 120)) {
    throw new HttpsError("failed-precondition", "أكد استلام المبلغ فعلياً وأدخل المبلغ والمرجع المتحقق منه.");
  }
  const subscriptionRef = db.doc("subscriptions/" + subscriptionId);
  const userRef = db.doc("users/" + subscriptionId);
  let result = { duplicate: false, pointsDebited: 0, priceIQD: 0 };
  await db.runTransaction(async (tx) => {
    const [subscriptionSnap, userSnap] = await Promise.all([tx.get(subscriptionRef), tx.get(userRef)]);
    if (!subscriptionSnap.exists) throw new HttpsError("not-found", "طلب الاشتراك غير موجود.");
    const current = subscriptionSnap.data();
    if (current.lastPaymentRequestId === requestId && current.status === "active") {
      result = { duplicate: true, pointsDebited: Number(current.pointsDebited || 0), priceIQD: Number(current.lastPaymentIQD || 0) };
      return;
    }
    if (["active","trial"].includes(current.status) && current.paymentStatus === "paid") {
      throw new HttpsError("failed-precondition", "الاشتراك مفعل ومدفوع مسبقاً؛ لا يمكن خصم رسوم جديدة من دون طلب تجديد جديد.");
    }
    const defaultPriceByRole = { trader: 20000, office: 15000, doctor: 20000, pharmacy: 20000, taxi: 10000, teacher: 15000, stadium: 20000 };
    const planPriceIQD = Number(current.planPriceIQD || defaultPriceByRole[current.role] || 20000);
    const planDays = Math.max(1, Math.min(365, Number(current.planDays || 30)));
    if (!validAmount(planPriceIQD) || !Number.isSafeInteger(planDays)) {
      throw new HttpsError("failed-precondition", "سعر أو مدة الاشتراك غير صالحة.");
    }
    let pointsDebited = 0;
    let normalizedReference = null;
    if (paymentMethod === "points") {
      const debit = await debitMemberPointsInTransaction(tx, subscriptionId, planPriceIQD, "member_subscription", requestId, "تفعيل اشتراك التطبيق");
      pointsDebited = debit.points;
    } else {
      if (receivedAmountIQD !== planPriceIQD) {
        throw new HttpsError("failed-precondition", "المبلغ المستلم لا يطابق سعر الاشتراك؛ لم يتم التفعيل.");
      }
      normalizedReference = receivedReference.trim();
      const refId = crypto.createHash("sha256").update("subscription:" + normalizedReference).digest("hex");
      const receiptRef = db.doc("subscriptionPaymentReferences/" + refId);
      if ((await tx.get(receiptRef)).exists) throw new HttpsError("already-exists", "مرجع استلام الاشتراك مستخدم مسبقاً.");
      tx.create(receiptRef, { subscriptionId, uid: subscriptionId, reference: normalizedReference, confirmedBy: adminUid, createdAt: FieldValue.serverTimestamp() });
    }
    const now = FieldValue.serverTimestamp();
    const expiresAt = new Date(Date.now() + planDays * 86400000);
    const startAt = new Date();
    const adminMessage = "تم تفعيل الاشتراك بعد اعتماد الدفع. بداية الاشتراك: " + startAt.toLocaleString("ar-IQ") +
      "، تاريخ الانتهاء: " + expiresAt.toLocaleString("ar-IQ") + "، المدة: " + planDays + " يوماً.";
    tx.set(subscriptionRef, {
      status: "active", paymentStatus: "paid", paymentMethod,
      lastPaymentIQD: planPriceIQD, pointsDebited, lastPaymentRequestId: requestId,
      receivedConfirmed: paymentMethod === "receipt", receivedAmountIQD: paymentMethod === "receipt" ? receivedAmountIQD : null,
      receivedReference: normalizedReference, activatedPlanDays: planDays,
      activatedAt: now, expiresAt, adminMessage, adminMessageAt: now,
      reviewedBy: adminUid, updatedAt: now
    }, { merge: true });
    tx.set(userRef, {
      subscriptionStatus: "active", subscriptionStatusUpdatedAt: now,
      ...(current.role === "taxi" ? { accountType: "taxi" } : {}),
      updatedAt: now
    }, { merge: true });
    result = { duplicate: false, pointsDebited, priceIQD: planPriceIQD, expiresAt: expiresAt.toISOString() };
  });
  return { success: true, ...result };
});

function normalizeManagerRole(value) {
  const role = String(value || "").trim().toLowerCase().replace(/_(pending|approved|active|owner)$/g, "");
  if (["taxi", "taxi_driver", "driver", "delivery", "مندوب", "تكسي"].includes(role)) return "taxi";
  if (["doctor", "medical", "طبيب"].includes(role)) return "doctors";
  if (["pharmacy", "صيدلية"].includes(role)) return "pharmacies";
  if (["trader", "merchant", "shop", "seller", "تاجر", "محل"].includes(role)) return "traders";
  if (["consumer", "customer", "user", "مستهلك", "زبون"].includes(role)) return "consumers";
  if (["stadium", "sports", "ملعب"].includes(role)) return "stadiums";
  if (["office", "مكتب"].includes(role)) return "offices";
  if (["teacher", "مدرس"].includes(role)) return "teachers";
  if (["restaurant", "مطعم"].includes(role)) return "restaurants";
  return "other";
}
exports.listManagerMembers = onCall(async (request) => {
  requireAdmin(request);
  const [usersSnap, providersSnap] = await Promise.all([
    db.collection("users").limit(500).get(),
    db.collection("providerProfiles").limit(500).get()
  ]);
  const byUid = new Map();
  const add = (uid, data, sourceRole) => {
    if (typeof uid !== "string" || !uid) return;
    const prior = byUid.get(uid) || { uid, roles: [], sources: [] };
    const role = normalizeManagerRole(sourceRole || data.requestedRole || data.accountType || data.role);
    if (!prior.roles.includes(role)) prior.roles.push(role);
    const displayName = data.displayName || data.name || data.nickname || data.businessName;
    if (displayName && !prior.displayName) prior.displayName = String(displayName).slice(0, 100);
    if (data.phone && !prior.phone) prior.phone = String(data.phone).slice(0, 32);
    if (data.accountType && !prior.accountType) prior.accountType = String(data.accountType).slice(0, 60);
    if (data.requestedRole && !prior.requestedRole) prior.requestedRole = String(data.requestedRole).slice(0, 60);
    if (data.verificationStatus && !prior.verificationStatus) prior.verificationStatus = String(data.verificationStatus).slice(0, 40);
    if (data.status && !prior.status) prior.status = String(data.status).slice(0, 40);
    if (data.subscriptionStatus && !prior.subscriptionStatus) prior.subscriptionStatus = String(data.subscriptionStatus).slice(0, 40);
    if (data.createdAt && !prior.createdAt) prior.createdAt = data.createdAt;
    if (!prior.sources.includes(sourceRole ? "providerProfiles" : "users")) prior.sources.push(sourceRole ? "providerProfiles" : "users");
    byUid.set(uid, prior);
  };
  usersSnap.docs.forEach(doc => add(doc.id, doc.data(), doc.data().requestedRole || doc.data().accountType || doc.data().role));
  providersSnap.docs.forEach(doc => {
    const data = doc.data();
    add(data.uid || doc.id, data, data.role);
  });
  const groups = { taxi: [], doctors: [], pharmacies: [], traders: [], consumers: [], stadiums: [], offices: [], teachers: [], restaurants: [], other: [] };
  for (const member of byUid.values()) {
    const targets = member.roles.filter(role => groups[role]);
    (targets.length ? targets : ["other"]).forEach(role => groups[role].push(member));
  }
  Object.values(groups).forEach(list => list.sort((a, b) => String(a.displayName || a.phone || a.uid).localeCompare(String(b.displayName || b.phone || b.uid), "ar")));
  return { groups, totalMembers: byUid.size, truncated: usersSnap.size === 500 || providersSnap.size === 500 };
});
