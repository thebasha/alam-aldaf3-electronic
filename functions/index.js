const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const crypto = require("node:crypto");

initializeApp();
const db = getFirestore();
const FEE_IQD = 500;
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
    const [senderSnap, receiverIndexSnap] = await Promise.all([tx.get(senderRef), tx.get(receiverIndexRef)]);
    if (!senderSnap.exists || senderSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظتك غير مفعلة.");
    if (!receiverIndexSnap.exists) throw new HttpsError("not-found", "رقم المحفظة المستلمة غير موجود.");
    const receiverUid = receiverIndexSnap.data().uid;
    if (receiverUid === uid) throw new HttpsError("invalid-argument", "لا يمكنك التحويل إلى محفظتك نفسها.");
    const receiverRef = db.doc("wallets/" + receiverUid);
    const [receiverSnap, feeSnap] = await Promise.all([tx.get(receiverRef), tx.get(feeRef)]);
    if (!receiverSnap.exists || receiverSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظة المستلم غير مفعلة.");
    const total = amountIQD + FEE_IQD;
    if (!Number.isSafeInteger(total) || senderSnap.data().balanceIQD < total) throw new HttpsError("failed-precondition", "الرصيد لا يكفي للمبلغ والعمولة.");
    const now = FieldValue.serverTimestamp();
    const transfer = { senderUid: uid, receiverUid, fromWalletNumber: senderSnap.data().walletNumber, toWalletNumber, amountIQD, feeIQD: FEE_IQD, totalDebitIQD: total, currency: CURRENCY, status: "completed", createdAt: now };
    tx.update(senderRef, { balanceIQD: senderSnap.data().balanceIQD - total, updatedAt: now });
    tx.update(receiverRef, { balanceIQD: receiverSnap.data().balanceIQD + amountIQD, updatedAt: now });
    tx.set(feeRef, { totalIQD: (feeSnap.exists ? Number(feeSnap.data().totalIQD || 0) : 0) + FEE_IQD, currency: CURRENCY, updatedAt: now }, { merge: true });
    tx.create(transferRef, transfer);
    const senderLedger = db.doc("walletTransactions/" + id + "_out");
    const receiverLedger = db.doc("walletTransactions/" + id + "_in");
    tx.create(senderLedger, { uid, type: "transfer_out", amountIQD: -total, transferAmountIQD: amountIQD, feeIQD: FEE_IQD, counterpartyWallet: toWalletNumber, transferId: id, createdAt: now });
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
