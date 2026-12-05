const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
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
    await requireVerifiedWallet(uid, tx);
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
  const settingsRef = db.doc("walletSettings/main");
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
    const [receiverSnap, feeSnap, settingsSnap] = await Promise.all([tx.get(receiverRef), tx.get(feeRef), tx.get(settingsRef)]);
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
  if (!validAmount(amountIQD) || !validRequestId(requestId) || !["zaincash","superqi","qi_card","bank_transfer","other"].includes(method) || typeof reference !== "string" || reference.trim().length < 3 || reference.trim().length > 120) {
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
      const now = FieldValue.serverTimestamp();
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + d.amountIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/" + depositId + "_deposit"), { uid: d.uid, type: "deposit", amountIQD: d.amountIQD, depositId, createdAt: now });
      tx.update(depositRef, { status: "approved", reviewedBy: adminUid, reviewedAt: now });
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
    transferFeeIQD: settings.exists ? settings.data().transferFeeIQD : DEFAULT_FEE_IQD,
    promotionFeeIQD: settings.exists && Number.isSafeInteger(settings.data().promotionFeeIQD) ? settings.data().promotionFeeIQD : 1000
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
  const [verifications, deposits, withdrawals, promotions] = await Promise.all([
    db.collection("walletVerifications").where("status", "==", "pending_review").limit(50).get(),
    db.collection("walletDepositRequests").where("status", "==", "pending_review").limit(50).get(),
    db.collection("walletWithdrawalRequests").where("status", "==", "pending_review").limit(50).get(),
    db.collection("promotionOrders").where("status", "==", "pending_review").limit(50).get()
  ]);
  const verRows = verifications.docs.map(doc => { const d = doc.data(); return { uid: doc.id, fullName: d.fullName || "", nationalIdLast4: d.nationalIdLast4 || "", phoneNumber: d.phoneNumber || "", idDocumentPath: d.idDocumentPath || "", status: d.status }; });
  const depositRows = deposits.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, method: d.method, reference: d.reference, status: d.status }; });
  const withdrawalRows = withdrawals.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, method: d.method, destination: d.destination, status: d.status }; });
  const promotionRows = promotions.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, platform: d.platform, serviceType: d.serviceType, targetUrl: d.targetUrl, budgetIQD: d.budgetIQD, feeIQD: d.feeIQD, totalIQD: d.totalIQD, status: d.status }; });
  return { verifications: verRows, deposits: depositRows, withdrawals: withdrawalRows, promotions: promotionRows };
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


// Promotion campaigns: only compliant advertising, creator partnerships and content services.
// Artificial follower/like/view sales are intentionally not offered.
exports.createPromotionOrder = onCall(async (request) => {
  const uid = requireUser(request);
  const { platform, serviceType, targetUrl, budgetIQD, requestId } = request.data || {};
  const platforms = ["instagram","facebook","tiktok","youtube","x","telegram","snapchat","other"];
  const types = ["official_ads","creator_campaign","content_production","marketing_consultation"];
  if (!platforms.includes(platform) || !types.includes(serviceType) ||
      typeof targetUrl !== "string" || !(targetUrl.toLowerCase().startsWith("https://") || targetUrl.toLowerCase().startsWith("http://")) || targetUrl.length > 500 ||
      !validAmount(budgetIQD) || budgetIQD < 1000 || !validRequestId(requestId)) {
    throw new HttpsError("invalid-argument", "بيانات طلب الترويج غير صالحة.");
  }
  const id = crypto.createHash("sha256").update(uid + ":promotion:" + requestId).digest("hex");
  const orderRef = db.doc("promotionOrders/" + id);
  const walletRef = db.doc("wallets/" + uid);
  const settingsRef = db.doc("walletSettings/main");
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(orderRef);
    if (prior.exists) return;
    await requireVerifiedWallet(uid, tx);
    const [walletSnap, settingsSnap] = await Promise.all([tx.get(walletRef), tx.get(settingsRef)]);
    if (!walletSnap.exists || walletSnap.data().status !== "active") throw new HttpsError("failed-precondition", "المحفظة غير مفعلة.");
    const feeIQD = settingsSnap.exists && Number.isSafeInteger(settingsSnap.data().promotionFeeIQD) ? settingsSnap.data().promotionFeeIQD : 1000;
    const totalIQD = budgetIQD + feeIQD;
    if (!Number.isSafeInteger(totalIQD) || walletSnap.data().balanceIQD < totalIQD) throw new HttpsError("failed-precondition", "رصيد المحفظة لا يكفي للميزانية والعمولة.");
    const revenueRef = db.doc("walletPromotionRevenue/main");
    const revenueSnap = await tx.get(revenueRef);
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - totalIQD, updatedAt: now });
    tx.create(orderRef, { uid, platform, serviceType, targetUrl, budgetIQD, feeIQD, totalIQD, currency: CURRENCY, status: "pending_review", createdAt: now });
    tx.create(db.doc("walletTransactions/" + id + "_promotion"), { uid, type: "promotion_order", amountIQD: -totalIQD, budgetIQD, feeIQD, promotionOrderId: id, createdAt: now });
    tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + feeIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
    tx.set(db.doc("walletAdminNotifications/" + id), { type: "promotion_order", uid, status: "unread", message: "طلب ترويج جديد بانتظار المراجعة", createdAt: now });
  });
  return { success: true, status: "pending_review" };
});

exports.updatePromotionFee = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { feeIQD } = request.data || {};
  if (!Number.isSafeInteger(feeIQD) || feeIQD < 0 || feeIQD > 100000) throw new HttpsError("invalid-argument", "عمولة الترويج يجب أن تكون بين صفر و100,000 دينار.");
  await db.doc("walletSettings/main").set({ promotionFeeIQD: feeIQD, promotionFeeUpdatedBy: adminUid, promotionFeeUpdatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await db.collection("walletAdminNotifications").add({ type: "promotion_fee_changed", status: "unread", feeIQD, message: "تم تغيير عمولة الترويج إلى " + feeIQD + " دينار", createdAt: FieldValue.serverTimestamp() });
  return { success: true, feeIQD };
});

exports.reviewPromotionOrder = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { promotionOrderId, decision } = request.data || {};
  if (typeof promotionOrderId !== "string" || !/^[a-f0-9]{64}$/.test(promotionOrderId) || !["approve","reject"].includes(decision)) throw new HttpsError("invalid-argument", "طلب ترويج غير صالح.");
  const orderRef = db.doc("promotionOrders/" + promotionOrderId);
  await db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists || orderSnap.data().status !== "pending_review") throw new HttpsError("failed-precondition", "طلب الترويج غير موجود أو تمت مراجعته.");
    const d = orderSnap.data();
    const now = FieldValue.serverTimestamp();
    if (decision === "approve") {
      tx.update(orderRef, { status: "approved_for_fulfillment", reviewedBy: adminUid, reviewedAt: now });
    } else {
      const walletRef = db.doc("wallets/" + d.uid);
      const revenueRef = db.doc("walletPromotionRevenue/main");
      const [walletSnap, revenueSnap] = await Promise.all([tx.get(walletRef), tx.get(revenueRef)]);
      if (!walletSnap.exists) throw new HttpsError("not-found", "محفظة المستخدم غير موجودة.");
      const revenueTotal = revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0;
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + d.totalIQD, updatedAt: now });
      tx.set(revenueRef, { totalIQD: Math.max(0, revenueTotal - d.feeIQD), currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.create(db.doc("walletTransactions/" + promotionOrderId + "_refund"), { uid: d.uid, type: "promotion_refund", amountIQD: d.totalIQD, promotionOrderId, createdAt: now });
      tx.update(orderRef, { status: "rejected_refunded", reviewedBy: adminUid, reviewedAt: now });
    }
  });
  return { success: true, decision };
});


// Digital products catalog. Prices and inventory are always read from Firestore on the server.
const DIGITAL_CATEGORIES = ["games","apps","cards","telecom","promotion"];
const DIGITAL_TYPES = ["gift_card","id_topup","manual"];
function cleanDigitalText(value, max) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }

exports.listDigitalProducts = onCall(async (request) => {
  requireUser(request);
  const snap = await db.collection("digitalProducts").where("active", "==", true).limit(200).get();
  return { products: snap.docs.map(d => { const p = d.data(); return {
    id: d.id, nameAr: p.nameAr, nameEn: p.nameEn, descriptionAr: p.descriptionAr || "",
    descriptionEn: p.descriptionEn || "", category: p.category, fulfillmentType: p.fulfillmentType,
    priceIQD: p.priceIQD, commissionIQD: p.commissionIQD || 0, stockCount: p.stockCount || 0
  }; }) };
});

exports.createDigitalProduct = onCall(async (request) => {
  const adminUid = requireAdmin(request), d = request.data || {};
  const nameAr = cleanDigitalText(d.nameAr,100), nameEn = cleanDigitalText(d.nameEn,100);
  const descriptionAr = cleanDigitalText(d.descriptionAr,500), descriptionEn = cleanDigitalText(d.descriptionEn,500);
  if (!nameAr || !nameEn || !DIGITAL_CATEGORIES.includes(d.category) || !DIGITAL_TYPES.includes(d.fulfillmentType) ||
      !validAmount(d.priceIQD) || !Number.isSafeInteger(d.costPriceIQD) || d.costPriceIQD < 0 || d.costPriceIQD > 50000000 || !Number.isSafeInteger(d.commissionIQD) || d.commissionIQD < 0 || d.commissionIQD > 100000 ||
      typeof d.active !== "boolean") throw new HttpsError("invalid-argument","تحقق من اسم المنتج وتصنيفه وطريقة تسليمه والسعر والعمولة.");
  const ref = db.collection("digitalProducts").doc();
  await ref.set({ nameAr,nameEn,descriptionAr,descriptionEn,category:d.category,fulfillmentType:d.fulfillmentType,
    priceIQD:d.priceIQD,costPriceIQD:d.costPriceIQD,commissionIQD:d.commissionIQD,active:d.active,stockCount:0,
    createdBy:adminUid,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp() });
  return { success:true, productId:ref.id };
});

exports.updateDigitalProduct = onCall(async (request) => {
  const adminUid = requireAdmin(request), d = request.data || {};
  if (typeof d.productId !== "string" || !/^[A-Za-z0-9_-]{10,40}$/.test(d.productId)) throw new HttpsError("invalid-argument","رقم المنتج غير صالح.");
  const patch = {};
  if (d.nameAr !== undefined) patch.nameAr = cleanDigitalText(d.nameAr,100);
  if (d.nameEn !== undefined) patch.nameEn = cleanDigitalText(d.nameEn,100);
  if (d.descriptionAr !== undefined) patch.descriptionAr = cleanDigitalText(d.descriptionAr,500);
  if (d.descriptionEn !== undefined) patch.descriptionEn = cleanDigitalText(d.descriptionEn,500);
  if (d.category !== undefined) { if (!DIGITAL_CATEGORIES.includes(d.category)) throw new HttpsError("invalid-argument","التصنيف غير صالح."); patch.category=d.category; }
  if (d.fulfillmentType !== undefined) { if (!DIGITAL_TYPES.includes(d.fulfillmentType)) throw new HttpsError("invalid-argument","طريقة التسليم غير صالحة."); patch.fulfillmentType=d.fulfillmentType; }
  if (d.priceIQD !== undefined) { if (!validAmount(d.priceIQD)) throw new HttpsError("invalid-argument","السعر غير صالح."); patch.priceIQD=d.priceIQD; }
  if (d.costPriceIQD !== undefined) { if (!Number.isSafeInteger(d.costPriceIQD)||d.costPriceIQD<0||d.costPriceIQD>50000000) throw new HttpsError("invalid-argument","سعر الشراء غير صالح."); patch.costPriceIQD=d.costPriceIQD; }
  if (d.commissionIQD !== undefined) { if (!Number.isSafeInteger(d.commissionIQD)||d.commissionIQD<0||d.commissionIQD>100000) throw new HttpsError("invalid-argument","العمولة غير صالحة."); patch.commissionIQD=d.commissionIQD; }
  if (d.active !== undefined) { if (typeof d.active!=="boolean") throw new HttpsError("invalid-argument","حالة النشر غير صالحة."); patch.active=d.active; }
  patch.updatedBy=adminUid; patch.updatedAt=FieldValue.serverTimestamp();
  await db.doc("digitalProducts/"+d.productId).update(patch);
  return { success:true };
});

exports.addDigitalProductCodes = onCall(async (request) => {
  const adminUid = requireAdmin(request), d=request.data||{};
  if (typeof d.productId!=="string" || !Array.isArray(d.codes) || d.codes.length<1 || d.codes.length>200) throw new HttpsError("invalid-argument","اختر منتجاً وأدخل من 1 إلى 200 كود.");
  const productRef=db.doc("digitalProducts/"+d.productId), snap=await productRef.get();
  if(!snap.exists || snap.data().fulfillmentType!=="gift_card") throw new HttpsError("failed-precondition","الأكواد متاحة لمنتجات البطاقات الرقمية فقط.");
  const codes=[...new Set(d.codes.map(x=>cleanDigitalText(x,256)).filter(x=>x.length>=4))];
  if(!codes.length || codes.length!==d.codes.length) throw new HttpsError("invalid-argument","يوجد كود فارغ أو قصير أو مكرر.");
  const batch=db.batch();
  codes.forEach(code=>batch.create(db.collection("digitalProductCodes").doc(),{productId:d.productId,code,status:"available",createdBy:adminUid,createdAt:FieldValue.serverTimestamp()}));
  batch.update(productRef,{stockCount:FieldValue.increment(codes.length),updatedAt:FieldValue.serverTimestamp()});
  await batch.commit();
  return {success:true,added:codes.length};
});

exports.createDigitalOrder = onCall(async (request) => {
  const uid=requireUser(request), d=request.data||{};
  const {productId,quantity=1,targetId="",requestId}=d;
  if(typeof productId!=="string" || !/^[A-Za-z0-9_-]{10,40}$/.test(productId) ||
     !Number.isSafeInteger(quantity) || quantity<1 || quantity>5 || !validRequestId(requestId) ||
     typeof targetId!=="string" || targetId.length>120) throw new HttpsError("invalid-argument","بيانات الطلب غير صالحة.");
  const orderId=crypto.createHash("sha256").update(uid+":digital:"+requestId).digest("hex");
  const orderRef=db.doc("digitalOrders/"+orderId), walletRef=db.doc("wallets/"+uid), productRef=db.doc("digitalProducts/"+productId);
  let deliveredCodes=[];
  const result=await db.runTransaction(async tx=>{
    const prior=await tx.get(orderRef);
    if(prior.exists){
      if(prior.data().uid!==uid) throw new HttpsError("permission-denied","غير مصرح.");
      return {duplicate:true,status:prior.data().status,totalIQD:prior.data().totalIQD};
    }
    await requireVerifiedWallet(uid,tx);
    const [productSnap,walletSnap]=await Promise.all([tx.get(productRef),tx.get(walletRef)]);
    if(!productSnap.exists || productSnap.data().active!==true) throw new HttpsError("not-found","الخدمة غير متاحة حالياً.");
    if(!walletSnap.exists || walletSnap.data().status!=="active") throw new HttpsError("failed-precondition","المحفظة غير مفعلة.");
    const p=productSnap.data();
    if(!DIGITAL_CATEGORIES.includes(p.category)||!DIGITAL_TYPES.includes(p.fulfillmentType)||!validAmount(p.priceIQD)) throw new HttpsError("failed-precondition","بيانات المنتج غير مكتملة.");
    if(p.fulfillmentType==="id_topup" && targetId.trim().length<3) throw new HttpsError("invalid-argument","أدخل Player ID أو UID الصحيح.");
    if(p.fulfillmentType==="gift_card" && Number(p.stockCount||0)<quantity) throw new HttpsError("resource-exhausted","الكمية المطلوبة غير متوفرة حالياً.");
    const fee=Number.isSafeInteger(p.commissionIQD)?p.commissionIQD:0;
    const subtotal=p.priceIQD*quantity,total=subtotal+fee;
    if(!Number.isSafeInteger(total)||walletSnap.data().balanceIQD<total) throw new HttpsError("failed-precondition","رصيد المحفظة لا يكفي لإتمام الشراء.");
    let codeDocs=[];
    if(p.fulfillmentType==="gift_card"){
      const q=db.collection("digitalProductCodes").where("productId","==",productId).where("status","==","available").limit(quantity);
      const codesSnap=await tx.get(q);
      if(codesSnap.size<quantity) throw new HttpsError("resource-exhausted","مخزون الأكواد غير كافٍ. لم يتم خصم أي مبلغ.");
      codeDocs=codesSnap.docs;
    }
    let revenueSnap=null;
    if(fee>0) revenueSnap=await tx.get(db.doc("walletPlatformRevenue/main"));
    const now=FieldValue.serverTimestamp();
    tx.update(walletRef,{balanceIQD:walletSnap.data().balanceIQD-total,updatedAt:now});
    const immediate=p.fulfillmentType==="gift_card";
    const status=immediate?"completed":"awaiting_fulfillment";
    const order={uid,productId,productNameAr:p.nameAr,productNameEn:p.nameEn,category:p.category,fulfillmentType:p.fulfillmentType,
      quantity,targetId:targetId.trim(),unitPriceIQD:p.priceIQD,subtotalIQD:subtotal,commissionIQD:fee,totalIQD:total,
      status,currency:CURRENCY,createdAt:now,updatedAt:now};
    tx.create(orderRef,order);
    tx.create(db.doc("walletTransactions/"+orderId+"_digital"),{uid,type:"digital_purchase",amountIQD:-total,subtotalIQD:subtotal,feeIQD:fee,digitalOrderId:orderId,createdAt:now});
    if(fee>0){
      const revRef=db.doc("walletPlatformRevenue/main");
      tx.set(revRef,{totalIQD:(revenueSnap.exists?Number(revenueSnap.data().totalIQD||0):0)+fee,currency:CURRENCY,updatedAt:now},{merge:true});
    }
    if(immediate){
      deliveredCodes=codeDocs.map(x=>x.data().code);
      codeDocs.forEach(codeDoc=>tx.update(codeDoc.ref,{status:"sold",orderId,buyerUid:uid,soldAt:now}));
      tx.update(productRef,{stockCount:FieldValue.increment(-quantity),updatedAt:now});
      tx.create(db.doc("digitalOrderDeliveries/"+orderId),{uid,orderId,codes:deliveredCodes,createdAt:now});
    }else{
      tx.create(db.doc("walletAdminNotifications/"+orderId),{type:"digital_order",uid,status:"unread",message:"طلب شحن رقمي مدفوع بانتظار التنفيذ",createdAt:now});
    }
    return {duplicate:false,status,totalIQD:total};
  });
  if(result.duplicate && result.status==="completed"){
    const delivery=await db.doc("digitalOrderDeliveries/"+orderId).get();
    deliveredCodes=delivery.exists?delivery.data().codes||[]:[];
  }
  return {success:true,orderId,status:result.status,totalIQD:result.totalIQD,codes:deliveredCodes};
});

exports.getMyDigitalOrders = onCall(async (request)=>{
  const uid=requireUser(request);
  const snap=await db.collection("digitalOrders").where("uid","==",uid).limit(50).get();
  return {orders:snap.docs.map(d=>{const x=d.data();return {id:d.id,productNameAr:x.productNameAr,productNameEn:x.productNameEn,quantity:x.quantity,totalIQD:x.totalIQD,status:x.status,fulfillmentType:x.fulfillmentType,createdAt:x.createdAt};})};
});

exports.getDigitalOrderDelivery = onCall(async(request)=>{
  const uid=requireUser(request),{orderId}=request.data||{};
  if(typeof orderId!=="string"||!/^[a-f0-9]{64}$/.test(orderId)) throw new HttpsError("invalid-argument","رقم الطلب غير صالح.");
  const order=await db.doc("digitalOrders/"+orderId).get();
  if(!order.exists||order.data().uid!==uid||order.data().status!=="completed") throw new HttpsError("permission-denied","التسليم غير متاح لهذا الطلب.");
  const snap=await db.doc("digitalOrderDeliveries/"+orderId).get();
  return {codes:snap.exists?snap.data().codes||[]:[],note:snap.exists?snap.data().note||"":""};
});

exports.listDigitalAdminData = onCall(async(request)=>{
  requireAdmin(request);
  const [products,orders]=await Promise.all([
    db.collection("digitalProducts").orderBy("createdAt","desc").limit(200).get(),
    db.collection("digitalOrders").orderBy("createdAt","desc").limit(100).get()
  ]);
  return {products:products.docs.map(d=>({id:d.id,...d.data()})),
    orders:orders.docs.map(d=>({id:d.id,...d.data()}))};
});

exports.fulfillDigitalOrder = onCall(async(request)=>{
  const adminUid=requireAdmin(request),{orderId,note}=request.data||{};
  if(typeof orderId!=="string"||!/^[a-f0-9]{64}$/.test(orderId)||typeof note!=="string"||note.trim().length<2||note.length>1000)
    throw new HttpsError("invalid-argument","أدخل رقم الطلب وتفاصيل التنفيذ.");
  const orderRef=db.doc("digitalOrders/"+orderId);
  await db.runTransaction(async tx=>{
    const order=await tx.get(orderRef);
    if(!order.exists||order.data().status!=="awaiting_fulfillment") throw new HttpsError("failed-precondition","الطلب غير موجود أو تمت معالجته.");
    const d=order.data(),now=FieldValue.serverTimestamp();
    tx.update(orderRef,{status:"completed",fulfilledBy:adminUid,fulfillmentNote:note.trim(),fulfilledAt:now,updatedAt:now});
    tx.create(db.doc("digitalOrderDeliveries/"+orderId),{uid:d.uid,orderId,note:note.trim(),createdAt:now});
  });
  return {success:true};
});

exports.refundDigitalOrder = onCall(async(request)=>{
  const adminUid=requireAdmin(request),{orderId,reason}=request.data||{};
  if(typeof orderId!=="string"||!/^[a-f0-9]{64}$/.test(orderId)||typeof reason!=="string"||reason.trim().length<3||reason.length>500)
    throw new HttpsError("invalid-argument","سبب الاسترجاع مطلوب.");
  const orderRef=db.doc("digitalOrders/"+orderId);
  await db.runTransaction(async tx=>{
    const order=await tx.get(orderRef);
    if(!order.exists||order.data().status!=="awaiting_fulfillment") throw new HttpsError("failed-precondition","لا يمكن استرجاع هذا الطلب بعد تنفيذه أو تسليمه.");
    const d=order.data(),walletRef=db.doc("wallets/"+d.uid),revenueRef=db.doc("walletPlatformRevenue/main");
    const [wallet,revenue]=await Promise.all([tx.get(walletRef),tx.get(revenueRef)]);
    if(!wallet.exists) throw new HttpsError("not-found","محفظة الزبون غير موجودة.");
    const now=FieldValue.serverTimestamp();
    tx.update(walletRef,{balanceIQD:wallet.data().balanceIQD+d.totalIQD,updatedAt:now});
    if(Number(d.commissionIQD||0)>0) tx.set(revenueRef,{totalIQD:Math.max(0,Number(revenue.exists?revenue.data().totalIQD||0:0)-Number(d.commissionIQD||0)),currency:CURRENCY,updatedAt:now},{merge:true});
    tx.create(db.doc("walletTransactions/"+orderId+"_refund"),{uid:d.uid,type:"digital_refund",amountIQD:d.totalIQD,digitalOrderId:orderId,reason:reason.trim(),createdAt:now});
    tx.update(orderRef,{status:"refunded",refundReason:reason.trim(),refundedBy:adminUid,refundedAt:now,updatedAt:now});
  });
  return {success:true};
});
