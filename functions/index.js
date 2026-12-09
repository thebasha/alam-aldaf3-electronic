const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");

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

exports.ensureWallet = onCall(async (request) => {
  const uid = requireUser(request);
  const walletRef = db.doc("wallets/" + uid);
  const result = await db.runTransaction(async (tx) => {
    const existing = await tx.get(walletRef);
    if (existing.exists) return existing.data();
    const counterRef = db.doc("systemCounters/walletNumbers");
    const counterSnap = await tx.get(counterRef);
    const next = (counterSnap.exists ? Number(counterSnap.data().next || 1) : 1);
    if (!Number.isSafeInteger(next) || next < 1 || next > 89999999) {
      throw new HttpsError("resource-exhausted", "تعذر إصدار رقم محفظة جديد.");
    }
    const walletNumber = walletNumberFor(next);
    const numberRef = db.doc("walletNumberIndex/" + walletNumber);
    const numberSnap = await tx.get(numberRef);
    if (numberSnap.exists) throw new HttpsError("aborted", "تعارض في رقم المحفظة، أعد المحاولة.");
    const data = { uid, walletNumber, balanceIQD: 0, currency: CURRENCY, status: "active", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
    tx.set(walletRef, data);
    tx.create(numberRef, { uid, createdAt: FieldValue.serverTimestamp() });
    tx.set(counterRef, { next: next + 1 }, { merge: true });
    return data;
  });
  return { walletNumber: result.walletNumber, balanceIQD: result.balanceIQD, currency: result.currency };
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
  const ref = db.doc("walletDepositRequests/" + crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex"));
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const prior = await tx.get(ref);
    if (prior.exists) return;
    tx.create(ref, { uid, amountIQD, method, reference: reference.trim(), status: "pending_review", currency: CURRENCY, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review" };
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
      const [settingsSnap, revenueSnap] = await Promise.all([tx.get(settingsRef), tx.get(revenueRef)]);
      const tiers = settingsSnap.exists && Array.isArray(settingsSnap.data().depositCommissionTiers)
        ? settingsSnap.data().depositCommissionTiers : [{ maxAmountIQD: 49999, ratePercent: 10 }, { minAmountIQD: 50000, ratePercent: 3 }];
      const tier = tiers.find(x => (x.minAmountIQD === undefined || d.amountIQD >= x.minAmountIQD) && (x.maxAmountIQD === undefined || d.amountIQD <= x.maxAmountIQD));
      const ratePercent = tier ? Number(tier.ratePercent) : 3;
      if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 30) throw new HttpsError("failed-precondition", "إعداد عمولة الإيداع غير صالح.");
      const commissionIQD = Math.round(d.amountIQD * ratePercent / 100);
      const netAmountIQD = d.amountIQD - commissionIQD;
      if (netAmountIQD < 0) throw new HttpsError("failed-precondition", "العمولة تتجاوز مبلغ الإيداع.");
      const now = FieldValue.serverTimestamp();
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + netAmountIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/" + depositId + "_deposit"), { uid: d.uid, type: "deposit", amountIQD: netAmountIQD, grossAmountIQD: d.amountIQD, commissionIQD, commissionRatePercent: ratePercent, depositId, createdAt: now });
      tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + commissionIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.update(depositRef, { status: "approved", grossAmountIQD: d.amountIQD, commissionIQD, commissionRatePercent: ratePercent, creditedAmountIQD: netAmountIQD, reviewedBy: adminUid, reviewedAt: now });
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

exports.payWithWallet = onCall(async (request) => {
  const uid = requireUser(request);
  const { amountIQD, purpose, reference, requestId } = request.data || {};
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
    if (!walletSnap.exists || walletSnap.data().status !== "active" || walletSnap.data().balanceIQD < amountIQD) throw new HttpsError("failed-precondition", "رصيد المحفظة غير كافٍ.");
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - amountIQD, updatedAt: now });
    tx.create(paymentRef, { uid, amountIQD, purpose, reference: reference.trim(), status: "paid", createdAt: now });
    tx.create(db.doc("walletTransactions/" + id + "_payment"), { uid, type: purpose === "subscription" ? "subscription_payment" : "product_payment", amountIQD: -amountIQD, paymentId: id, createdAt: now });
  });
  return { success: true, amountIQD };
});


// Wallet identity verification: phone must be Firebase-verified; national ID is represented
// by last four digits plus a private Storage proof path (never store the full ID number).

exports.getWalletVerificationStatus = onCall(async (request) => {
  const uid = requireUser(request);
  const snap = await db.doc("walletVerifications/" + uid).get();
  const settings = await db.doc("walletSettings/main").get();
  return {
    status: snap.exists ? snap.data().status : "not_submitted",
    reviewNote: snap.exists ? (snap.data().reviewNote || "") : "",
    transferFeeIQD: settings.exists ? settings.data().transferFeeIQD : DEFAULT_FEE_IQD
  };
});

exports.submitWalletVerification = onCall(async (request) => {
  const uid = requireUser(request);
  const { fullName, nationalIdLast4, idDocumentPath } = request.data || {};
  const phoneNumber = request.auth.token.phone_number;
  if (typeof phoneNumber !== "string" || !phoneNumber.startsWith("+")) {
    throw new HttpsError("failed-precondition", "يجب توثيق رقم الهاتف عبر Firebase Authentication أولاً.");
  }
  if (typeof fullName !== "string" || fullName.trim().length < 5 || fullName.trim().length > 100 ||
      typeof nationalIdLast4 !== "string" || !/^\\d{4}$/.test(nationalIdLast4) ||
      typeof idDocumentPath !== "string" || !idDocumentPath.startsWith("wallet-kyc/" + uid + "/") || idDocumentPath.length > 300) {
    throw new HttpsError("invalid-argument", "أدخل الاسم الرباعي وآخر أربعة أرقام من الهوية وارفع صورة الهوية إلى المسار الآمن المخصص.");
  }
  const proofFile = getStorage().bucket().file(idDocumentPath);
  const [proofExists] = await proofFile.exists();
  if (!proofExists) throw new HttpsError("failed-precondition", "صورة الهوية لم تكتمل عملية رفعها.");
  const [proofMetadata] = await proofFile.getMetadata();
  if (!/^image\/(jpeg|png|webp)$/.test(proofMetadata.contentType || "") || Number(proofMetadata.size || 0) > 5 * 1024 * 1024) {
    throw new HttpsError("invalid-argument", "ملف الهوية غير صالح أو حجمه أكبر من 5 ميغابايت.");
  }
  const ref = db.doc("walletVerifications/" + uid);
  const existing = await ref.get();
  if (existing.exists && existing.data().status === "approved") throw new HttpsError("failed-precondition", "تم توثيق هويتك مسبقاً.");
  await ref.set({
    uid, fullName: fullName.trim(), nationalIdLast4, phoneNumber,
    idDocumentPath, status: "pending_review",
    submittedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  await db.collection("walletAdminNotifications").add({
    type: "verification_request", uid, status: "unread",
    message: "طلب توثيق هوية جديد بانتظار المراجعة",
    createdAt: FieldValue.serverTimestamp()
  });
  return { success: true, status: "pending_review" };
});

exports.listWalletAdminQueue = onCall(async (request) => {
  requireAdmin(request);
  const [verifications, deposits, withdrawals] = await Promise.all([
    db.collection("walletVerifications").where("status", "==", "pending_review").limit(50).get(),
    db.collection("walletDepositRequests").where("status", "==", "pending_review").limit(50).get(),
    db.collection("walletWithdrawalRequests").where("status", "==", "pending_review").limit(50).get()
  ]);
  const verRows = verifications.docs.map(doc => { const d = doc.data(); return { uid: doc.id, fullName: d.fullName || "", nationalIdLast4: d.nationalIdLast4 || "", phoneNumber: d.phoneNumber || "", idDocumentPath: d.idDocumentPath || "", status: d.status }; });
  const depositRows = deposits.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, method: d.method, reference: d.reference, status: d.status }; });
  const withdrawalRows = withdrawals.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, method: d.method, destination: d.destination, status: d.status }; });
  return { verifications: verRows, deposits: depositRows, withdrawals: withdrawalRows };
});

exports.reviewWalletVerification = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { uid, decision, note } = request.data || {};
  if (typeof uid !== "string" || uid.length > 128 || !["approve", "reject"].includes(decision) ||
      (note !== undefined && (typeof note !== "string" || note.length > 300))) {
    throw new HttpsError("invalid-argument", "بيانات مراجعة التوثيق غير صالحة.");
  }
  const ref = db.doc("walletVerifications/" + uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().status !== "pending_review") throw new HttpsError("failed-precondition", "طلب التوثيق غير موجود أو تمت مراجعته.");
    tx.update(ref, { status: decision === "approve" ? "approved" : "rejected", reviewedBy: adminUid,
      reviewNote: (note || "").trim(), reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  });
  await db.collection("walletAdminNotifications").add({
    type: "verification_reviewed", uid, status: "unread",
    message: "تمت مراجعة طلب توثيق مستخدم",
    createdAt: FieldValue.serverTimestamp()
  });
  return { success: true, status: decision === "approve" ? "approved" : "rejected" };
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
  const snap = await db.doc("walletSettings/main").get();
  const tiers = snap.exists && Array.isArray(snap.data().depositCommissionTiers) ? snap.data().depositCommissionTiers : [{ maxAmountIQD: 49999, ratePercent: 10 }, { minAmountIQD: 50000, ratePercent: 3 }];
  return { tiers };
});

exports.updateWalletDepositCommission = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { thresholdIQD, belowRatePercent, atOrAboveRatePercent } = request.data || {};
  if (!Number.isSafeInteger(thresholdIQD) || thresholdIQD < 1000 || thresholdIQD > 50000000 ||
      !Number.isFinite(belowRatePercent) || belowRatePercent < 0 || belowRatePercent > 30 ||
      !Number.isFinite(atOrAboveRatePercent) || atOrAboveRatePercent < 0 || atOrAboveRatePercent > 30) {
    throw new HttpsError("invalid-argument", "تحقق من حد الشريحة ونسب العمولة (0 إلى 30%).");
  }
  const tiers = [{ maxAmountIQD: thresholdIQD - 1, ratePercent: belowRatePercent }, { minAmountIQD: thresholdIQD, ratePercent: atOrAboveRatePercent }];
  await db.doc("walletSettings/main").set({ depositCommissionTiers: tiers, updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { success: true, tiers };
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
    totalCommissionIQD: totalIQD, totalRevenueIQD: totalIQD,
    subscriptionRevenueIQD: revenue.exists ? Number(revenue.data().subscriptionTotalIQD || 0) : 0,
    withdrawnIQD, availableIQD: Math.max(0, totalIQD - withdrawnIQD),
    deposits: deposits.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, commissionIQD:d.commissionIQD||0, creditedAmountIQD:d.creditedAmountIQD||0, status:d.status||"", method:d.method||"", createdAt:d.createdAt||null }; }),
    withdrawals: withdrawals.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, status:d.status||"", destination:d.destination||"", createdAt:d.createdAt||null }; }),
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


// Admin-configured subscription plans. The client never supplies the price.
const SUBSCRIPTION_ROLES = ["doctor", "pharmacy", "trader", "office", "taxi"];
const DEFAULT_SUBSCRIPTION_PRICING = {
  trader: { monthly: 20000, threeMonths: 50000 },
  office: { monthly: 15000, threeMonths: 35000 },
  doctor: { monthly: 20000, threeMonths: 50000 },
  pharmacy: { monthly: 20000, threeMonths: 50000 },
  taxi: { monthly: 10000, threeMonths: 25000 }
};
exports.updateSubscriptionPlan = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { planId, role, title, priceIQD, durationDays, active } = request.data || {};
  if (typeof planId !== "string" || !/^[a-z0-9_-]{3,40}$/.test(planId) ||
      !SUBSCRIPTION_ROLES.includes(role) ||
      typeof title !== "string" || title.trim().length < 2 || title.trim().length > 80 ||
      !Number.isSafeInteger(priceIQD) || priceIQD < 1 || priceIQD > 50000000 ||
      !Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 3650 ||
      typeof active !== "boolean") {
    throw new HttpsError("invalid-argument", "بيانات خطة الاشتراك غير صالحة.");
  }
  await db.doc("subscriptionPlans/" + planId).set({
    planId, role, title: title.trim(), priceIQD, durationDays, active,
    currency: CURRENCY, updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { success: true, planId, role, priceIQD, durationDays, active };
});

exports.purchaseSubscription = onCall(async (request) => {
  const uid = requireUser(request);
  const { planId, requestId } = request.data || {};
  if (typeof planId !== "string" || !/^[a-z0-9_-]{3,40}$/.test(planId) || !validRequestId(requestId)) {
    throw new HttpsError("invalid-argument", "حدد خطة اشتراك صالحة وأعد المحاولة.");
  }
  const paymentId = crypto.createHash("sha256").update(uid + ":subscription:" + requestId).digest("hex");
  const paymentRef = db.doc("walletPayments/" + paymentId);
  const planRef = db.doc("subscriptionPlans/" + planId);
  const pricingRef = db.doc("appSettings/subscriptionPricing");
  const walletRef = db.doc("wallets/" + uid);
  const userRef = db.doc("users/" + uid);
  const subscriptionRef = db.doc("subscriptions/" + uid);
  const revenueRef = db.doc("walletPlatformRevenue/main");
  const result = await db.runTransaction(async (tx) => {
    const prior = await tx.get(paymentRef);
    if (prior.exists) {
      const priorData = prior.data();
      return { duplicate: true, status: priorData.status, amountIQD: priorData.amountIQD };
    }
    await requireVerifiedWallet(uid, tx);
    const [planSnap, pricingSnap, walletSnap, userSnap, subscriptionSnap, revenueSnap] = await Promise.all([
      tx.get(planRef), tx.get(pricingRef), tx.get(walletRef), tx.get(userRef), tx.get(subscriptionRef), tx.get(revenueRef)
    ]);
    const parts = planId.match(/^(doctor|pharmacy|trader|office|taxi)-(monthly|threeMonths)$/);
    const plan = planSnap.exists ? planSnap.data() : (parts ? {
      role: parts[1], title: "اشتراك " + parts[1],
      priceIQD: Number((pricingSnap.exists && pricingSnap.data()[parts[1]] && pricingSnap.data()[parts[1]][parts[2]]) || DEFAULT_SUBSCRIPTION_PRICING[parts[1]][parts[2]]),
      durationDays: parts[2] === "threeMonths" ? 90 : 30, active: true
    } : null);
    if (!plan || plan.active !== true || !SUBSCRIPTION_ROLES.includes(plan.role) ||
        !Number.isSafeInteger(plan.priceIQD) || plan.priceIQD < 1 ||
        !Number.isSafeInteger(plan.durationDays) || plan.durationDays < 1) throw new HttpsError("failed-precondition", "خطة الاشتراك غير متاحة أو لم يحدد المدير سعرها.");
    const subscriptionGateId = ({ doctor: "doctorSubscriptions", pharmacy: "pharmacySubscriptions", trader: "traderSubscriptions", office: "officeSubscriptions", taxi: "taxiSubscriptions" })[plan.role];
    const subscriptionGateSnap = await tx.get(db.doc("appSettings/" + subscriptionGateId));
    if (!subscriptionGateSnap.exists || subscriptionGateSnap.data().enabled !== true) {
      throw new HttpsError("failed-precondition", "الاشتراكات متوقفة مؤقتاً لهذا النوع من الحسابات.");
    }
    if (!walletSnap.exists || walletSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظتك غير مفعلة.");
    if (!userSnap.exists) throw new HttpsError("failed-precondition", "ملف المستخدم غير مكتمل.");
    const user = userSnap.data();
    const role = user.requestedRole || user.accountType;
    const roleMatches = role === plan.role ||
      (plan.role === "trader" && role === "trader_pending") ||
      (plan.role === "office" && role === "office_pending") ||
      (plan.role === "taxi" && role === "taxi_pending") ||
      (plan.role === "doctor" && role === "doctor_pending") ||
      (plan.role === "pharmacy" && role === "pharmacy_pending");
    if (!roleMatches) throw new HttpsError("permission-denied", "هذه الخطة غير مخصصة لنوع حسابك.");
    if (walletSnap.data().balanceIQD < plan.priceIQD) throw new HttpsError("failed-precondition", "رصيد المحفظة لا يكفي لتجديد الاشتراك.");
    const nowDate = Date.now();
    const existingExpiry = subscriptionSnap.exists && subscriptionSnap.data().status === "active"
      ? subscriptionSnap.data().expiresAt : null;
    const existingMillis = existingExpiry && typeof existingExpiry.toMillis === "function" ? existingExpiry.toMillis() : 0;
    const startMillis = Math.max(nowDate, existingMillis);
    const expiresAt = new Date(startMillis + plan.durationDays * 86400000);
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - plan.priceIQD, updatedAt: now });
    tx.create(paymentRef, {
      uid, planId, role: plan.role, amountIQD: plan.priceIQD, purpose: "subscription",
      reference: planId, status: "paid", currency: CURRENCY, createdAt: now
    });
    tx.create(db.doc("walletTransactions/" + paymentId + "_payment"), {
      uid, type: "subscription_payment", amountIQD: -plan.priceIQD,
      paymentId, planId, createdAt: now
    });
    tx.set(subscriptionRef, {
      uid, planId, role: plan.role, status: "active", priceIQD: plan.priceIQD,
      planName: plan.title || ("اشتراك " + plan.role), currency: CURRENCY,
      startedAt: now, activatedAt: now, expiresAt,
      updatedAt: now, lastPaymentId: paymentId
    }, { merge: true });
    tx.set(userRef, {
      subscriptionStatus: "active", subscriptionPlanId: planId,
      subscriptionExpiresAt: expiresAt, updatedAt: now
    }, { merge: true });
    const totalIQD = (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + plan.priceIQD;
    const subscriptionTotalIQD = (revenueSnap.exists ? Number(revenueSnap.data().subscriptionTotalIQD || 0) : 0) + plan.priceIQD;
    tx.set(revenueRef, {
      totalIQD, subscriptionTotalIQD, currency: CURRENCY, updatedAt: now
    }, { merge: true });
    return { duplicate: false, status: "paid", amountIQD: plan.priceIQD, expiresAt: expiresAt.toISOString() };
  });
  return { success: true, ...result };
});

// Public plan catalogue: prices are read from server-managed documents.
exports.getSubscriptionPlans = onCall(async (request) => {
  requireUser(request);
  const [plansSnap, pricingSnap] = await Promise.all([
    db.collection("subscriptionPlans").where("active", "==", true).limit(50).get(),
    db.doc("appSettings/subscriptionPricing").get()
  ]);
  const plans = plansSnap.docs.map(doc => {
    const p = doc.data();
    return { planId: doc.id, role: p.role, title: p.title, priceIQD: p.priceIQD, durationDays: p.durationDays, currency: p.currency || CURRENCY };
  });
  if (pricingSnap.exists) {
    const pricing = pricingSnap.data() || {};
    ["doctor", "pharmacy", "trader", "office", "taxi"].forEach(role => {
      ["monthly", "threeMonths"].forEach(period => {
        const configuredPrice = Number(pricing[role] && pricing[role][period]);
        const priceIQD = Number.isSafeInteger(configuredPrice) && configuredPrice > 0 ? configuredPrice : DEFAULT_SUBSCRIPTION_PRICING[role][period];
        if (Number.isSafeInteger(priceIQD) && priceIQD > 0 && !plans.some(p => p.planId === role + "-" + period)) {
          plans.push({ planId: role + "-" + period, role, title: "اشتراك " + role, priceIQD, durationDays: period === "threeMonths" ? 90 : 30, currency: CURRENCY });
        }
      });
    });
  }
  return { plans };
});
