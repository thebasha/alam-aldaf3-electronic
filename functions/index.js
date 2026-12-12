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
  if (!["trader", "office"].includes(profile.accountType)) throw new HttpsError("failed-precondition", "المحفظة متاحة بعد اعتماد حساب التاجر أو المكتب من الإدارة.");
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
  const commissionRatePercent = 5;
  const commissionIQD = Math.round(amountIQD * commissionRatePercent / 100);
  const totalDueIQD = amountIQD + commissionIQD;
  if (!Number.isSafeInteger(totalDueIQD) || totalDueIQD > 55000000) throw new HttpsError("invalid-argument", "إجمالي مبلغ التعبئة والعمولة يتجاوز الحد المسموح.");
  const ref = db.doc("walletDepositRequests/" + crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex"));
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const prior = await tx.get(ref);
    if (prior.exists) return;
    tx.create(ref, { uid, amountIQD, commissionRatePercent, commissionIQD, totalDueIQD, method, reference: reference.trim(), status: "pending_review", currency: CURRENCY, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review", creditedAmountIQD: amountIQD, commissionRatePercent, commissionIQD, totalDueIQD, currency: CURRENCY };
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
      const ratePercent = 5;
      const commissionIQD = Math.round(d.amountIQD * ratePercent / 100);
      const totalDueIQD = d.amountIQD + commissionIQD;
      // Never auto-approve legacy pending deposits created before the 5%-on-top quote was stored.
      if (!Number.isSafeInteger(totalDueIQD) || d.commissionRatePercent !== 5 ||
          d.commissionIQD !== commissionIQD || d.totalDueIQD !== totalDueIQD) {
        throw new HttpsError("failed-precondition", "هذا طلب تعبئة قديم أو لا يحتوي إثبات إجمالي الدفع المعتمد. راجع المستخدم وأنشئ طلباً جديداً قبل الاعتماد.");
      }
      const now = FieldValue.serverTimestamp();
      // The customer receives the full requested top-up; the 5% fee is additional and credited to platform revenue.
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + d.amountIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/" + depositId + "_deposit"), { uid: d.uid, type: "deposit", amountIQD: d.amountIQD, grossAmountIQD: d.amountIQD, commissionIQD, commissionRatePercent: ratePercent, totalPaidIQD: totalDueIQD, depositId, createdAt: now });
      tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + commissionIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.update(depositRef, { status: "approved", grossAmountIQD: totalDueIQD, topUpAmountIQD: d.amountIQD, commissionIQD, commissionRatePercent: ratePercent, totalPaidIQD: totalDueIQD, creditedAmountIQD: d.amountIQD, reviewedBy: adminUid, reviewedAt: now });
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

exports.payStadiumBooking = onCall(async (request) => {
  const uid = requireUser(request);
  const { bookingId, requestId } = request.data || {};
  if (typeof bookingId !== "string" || !/^[A-Za-z0-9_-]{15,80}$/.test(bookingId) || !validRequestId(requestId)) {
    throw new HttpsError("invalid-argument", "بيانات الحجز غير صالحة.");
  }
  const paymentId = crypto.createHash("sha256").update(uid + ":stadium:" + requestId).digest("hex");
  const paymentRef = db.doc("walletPayments/" + paymentId);
  const bookingRef = db.doc("stadiumBookings/" + bookingId);
  const walletRef = db.doc("wallets/" + uid);
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(paymentRef);
    if (prior.exists) {
      if (prior.data().reference !== bookingId) throw new HttpsError("already-exists", "رقم العملية مستخدم لحجز آخر.");
      return;
    }
    await requireVerifiedWallet(uid, tx);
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
    const [walletSnap, stadiumSnap, sameDay] = await Promise.all([
      tx.get(walletRef),
      tx.get(db.doc("stadiums/" + booking.stadiumId)),
      tx.get(db.collection("stadiumBookings").where("stadiumId", "==", booking.stadiumId).where("date", "==", booking.date))
    ]);
    if (!stadiumSnap.exists || stadiumSnap.data().published !== true || stadiumSnap.data().ownerUid !== booking.ownerUid) {
      throw new HttpsError("failed-precondition", "الملعب لم يعد متاحاً للحجز.");
    }
    if (!walletSnap.exists || walletSnap.data().status !== "active" || walletSnap.data().balanceIQD < booking.totalIQD) {
      throw new HttpsError("failed-precondition", "رصيد المحفظة غير كافٍ.");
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
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - booking.totalIQD, updatedAt: now });
    tx.update(bookingRef, { status: "confirmed", paymentStatus: "paid", paidAt: now, paymentId, updatedAt: now });
    tx.create(paymentRef, { uid, amountIQD: booking.totalIQD, purpose: "stadium_booking", reference: bookingId, status: "paid", createdAt: now });
    tx.create(db.doc("walletTransactions/" + paymentId + "_payment"), { uid, type: "stadium_booking_payment", amountIQD: -booking.totalIQD, paymentId, bookingId, createdAt: now });
  });
  return { success: true, status: "paid" };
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
  const uid = requireUser(request), requestedMethod = request.data?.method;
  const token = request.auth.token || {};
  const phoneOk = typeof token.phone_number === "string" && token.phone_number.startsWith("+");
  const emailOk = token.email_verified === true && typeof token.email === "string" && token.email.includes("@");
  if (requestedMethod !== "phone" && requestedMethod !== "email") throw new HttpsError("invalid-argument", "اختر التفعيل عبر الهاتف أو البريد الإلكتروني.");
  if (requestedMethod === "phone" && !phoneOk) throw new HttpsError("failed-precondition", "يجب تأكيد رقم الهاتف برسالة SMS أولاً.");
  if (requestedMethod === "email" && !emailOk) throw new HttpsError("failed-precondition", "يجب تأكيد البريد الإلكتروني أولاً.");
  const ref = db.doc("walletVerifications/" + uid);
  await ref.set({ uid, status: "approved", verificationMethod: requestedMethod, verificationScore: 100, verifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await db.collection("walletAdminNotifications").add({ type: "verification_completed", uid, status: "unread", message: "اكتمل توثيق وسيلة اتصال المحفظة", verificationMethod: requestedMethod, createdAt: FieldValue.serverTimestamp() });
  return { success: true, status: "approved", verificationScore: 100, verificationMethod: requestedMethod };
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
  return { ratePercent: 5, currency: CURRENCY, appliesTo: "all_deposits", chargedOnTop: true };
});

exports.updateWalletDepositCommission = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const { ratePercent } = request.data || {};
  if (ratePercent !== undefined && ratePercent !== 5) {
    throw new HttpsError("failed-precondition", "عمولة تعبئة المحفظة ثابتة ومعتمدة بنسبة 5% ولا يمكن تغييرها من هذه الشاشة.");
  }
  await db.doc("walletSettings/main").set({ depositCommissionRatePercent: 5, depositCommissionChargedOnTop: true, updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { success: true, ratePercent: 5, chargedOnTop: true };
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
    deposits: deposits.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, topUpAmountIQD:d.topUpAmountIQD||d.amountIQD, totalPaidIQD:d.totalPaidIQD||d.totalDueIQD||d.amountIQD, commissionIQD:d.commissionIQD||0, commissionRatePercent:d.commissionRatePercent||10, creditedAmountIQD:d.creditedAmountIQD||0, status:d.status||"", method:d.method||"", createdAt:d.createdAt||null }; }),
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


// Private teacher classrooms and individual student credentials.
// Student passwords are salted and hashed with scrypt; plaintext passwords are never stored.
const { getAuth } = require("firebase-admin/auth");
const { promisify } = require("node:util");
const scryptAsync = promisify(crypto.scrypt);
function requireTeacher(request) {
  const uid = requireUser(request);
  if (request.auth.token.student === true) {
    throw new HttpsError("permission-denied", "حساب الطالب لا يملك صلاحية إدارة الغرف.");
  }
  return uid;
}
function cleanText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
async function makeStudentPassword(password, salt) {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, actualSalt, 64);
  return { salt: actualSalt, passwordHash: Buffer.from(derived).toString("hex") };
}
async function verifyStudentPassword(password, salt, expectedHex) {
  const derived = Buffer.from(await scryptAsync(password, salt, 64));
  const expected = Buffer.from(String(expectedHex || ""), "hex");
  return expected.length === derived.length && crypto.timingSafeEqual(derived, expected);
}
async function assertRoomOwner(roomId, uid) {
  if (typeof roomId !== "string" || !/^[A-Za-z0-9_-]{10,80}$/.test(roomId)) {
    throw new HttpsError("invalid-argument", "معرف الغرفة غير صالح.");
  }
  const ref = db.doc("teacherRooms/" + roomId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().teacherUid !== uid) {
    throw new HttpsError("permission-denied", "هذه الغرفة لا تتبع حسابك.");
  }
  return { ref, data: snap.data() };
}
exports.teacherCreateRoom = onCall(async (request) => {
  const uid = requireTeacher(request);
  const name = cleanText((request.data || {}).name, 80);
  const description = cleanText((request.data || {}).description, 500);
  if (name.length < 2) throw new HttpsError("invalid-argument", "اكتب اسماً للغرفة من حرفين على الأقل.");
  const ref = db.collection("teacherRooms").doc();
  await ref.create({
    roomId: ref.id, teacherUid: uid, name, description,
    status: "active", createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  return { roomId: ref.id, name };
});
exports.teacherAddStudent = onCall(async (request) => {
  const uid = requireTeacher(request);
  const data = request.data || {};
  const roomId = cleanText(data.roomId, 80);
  const name = cleanText(data.name, 80);
  const password = typeof data.password === "string" ? data.password : "";
  if (name.length < 2) throw new HttpsError("invalid-argument", "اكتب اسم الطالب.");
  if (password.length < 8 || password.length > 128) throw new HttpsError("invalid-argument", "كلمة المرور يجب أن تكون من 8 أحرف على الأقل.");
  const { ref: roomRef } = await assertRoomOwner(roomId, uid);
  const counterRef = db.doc("systemCounters/studentIds");
  const studentId = await db.runTransaction(async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists || roomSnap.data().teacherUid !== uid || roomSnap.data().status !== "active") {
      throw new HttpsError("failed-precondition", "الغرفة غير مفعلة.");
    }
    const counterSnap = await tx.get(counterRef);
    const next = counterSnap.exists ? Number(counterSnap.data().next || 1000000) : 1000000;
    if (!Number.isSafeInteger(next) || next < 1000000 || next > 99999999) {
      throw new HttpsError("resource-exhausted", "تعذر إصدار معرف طالب جديد.");
    }
    const issuedId = String(next);
    tx.set(counterRef, { next: next + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.create(db.doc("studentDirectory/" + issuedId), { studentId: issuedId, roomId, teacherUid: uid, authUid: "student_" + issuedId, createdAt: FieldValue.serverTimestamp() });
    return issuedId;
  });
  const authUid = "student_" + studentId;
  const { salt, passwordHash } = await makeStudentPassword(password);
  const studentRef = roomRef.collection("students").doc(studentId);
  const studentData = {
    studentId, authUid, roomId, teacherUid: uid, name,
    salt, passwordHash, status: "active",
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
  };
  await studentRef.create(studentData);
  try {
    await getAuth().getUser(authUid);
  } catch (error) {
    if (error.code !== "auth/user-not-found") {
      await studentRef.delete().catch(() => {});
      throw new HttpsError("internal", "تعذر تجهيز حساب الطالب.");
    }
    await getAuth().createUser({ uid: authUid, displayName: name, disabled: false });
  }
  return { studentId, name, status: "active" };
});
exports.teacherSetStudentAccess = onCall(async (request) => {
  const uid = requireTeacher(request);
  const data = request.data || {};
  const roomId = cleanText(data.roomId, 80);
  const studentId = cleanText(data.studentId, 12);
  const active = data.active === true;
  const newPassword = typeof data.newPassword === "string" ? data.newPassword : "";
  if (!/^[0-9]{7,8}$/.test(studentId)) throw new HttpsError("invalid-argument", "معرف الطالب غير صالح.");
  const { ref: roomRef } = await assertRoomOwner(roomId, uid);
  const studentRef = roomRef.collection("students").doc(studentId);
  const snap = await studentRef.get();
  if (!snap.exists) throw new HttpsError("not-found", "لم يتم العثور على الطالب.");
  const patch = { status: active ? "active" : "suspended", updatedAt: FieldValue.serverTimestamp() };
  if (newPassword) {
    if (newPassword.length < 8 || newPassword.length > 128) throw new HttpsError("invalid-argument", "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.");
    Object.assign(patch, await makeStudentPassword(newPassword));
  }
  await studentRef.update(patch);
  return { success: true, status: patch.status };
});

exports.teacherListStudents = onCall(async (request) => {
  const uid = requireTeacher(request);
  const roomId = cleanText((request.data || {}).roomId, 80);
  const { ref: roomRef } = await assertRoomOwner(roomId, uid);
  const snap = await roomRef.collection("students").orderBy("createdAt", "desc").limit(300).get();
  return { students: snap.docs.map((doc) => {
    const d = doc.data();
    return { studentId: d.studentId, name: d.name, status: d.status, createdAt: d.createdAt && d.createdAt.toDate ? d.createdAt.toDate().toISOString() : null };
  }) };
});

exports.studentLogin = onCall({ maxInstances: 10 }, async (request) => {
  const data = request.data || {};
  const studentId = cleanText(data.studentId, 12);
  const password = typeof data.password === "string" ? data.password : "";
  if (!/^[0-9]{7,8}$/.test(studentId) || password.length < 1 || password.length > 128) {
    throw new HttpsError("unauthenticated", "معرف الطالب أو كلمة المرور غير صحيحة.");
  }
  const attemptsRef = db.doc("studentLoginAttempts/" + studentId);
  const now = Date.now();
  const attemptsSnap = await attemptsRef.get();
  const attempts = attemptsSnap.exists ? attemptsSnap.data() : {};
  if (Number(attempts.lockedUntil || 0) > now) {
    throw new HttpsError("resource-exhausted", "محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.");
  }
  const directorySnap = await db.doc("studentDirectory/" + studentId).get();
  if (!directorySnap.exists) {
    await attemptsRef.set({ count: Math.min(10, Number(attempts.count || 0) + 1), lockedUntil: Number(attempts.count || 0) >= 7 ? now + 10 * 60 * 1000 : 0, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    throw new HttpsError("unauthenticated", "معرف الطالب أو كلمة المرور غير صحيحة.");
  }
  const directory = directorySnap.data();
  const studentDoc = db.doc("teacherRooms/" + directory.roomId + "/students/" + studentId);
  const studentSnap = await studentDoc.get();
  if (!studentSnap.exists) throw new HttpsError("unauthenticated", "معرف الطالب أو كلمة المرور غير صحيحة.");
  const student = studentSnap.data();
  if (student.status !== "active" || !student.teacherUid || !student.roomId) {
    throw new HttpsError("permission-denied", "تم إيقاف حساب الطالب. راجع المدرس.");
  }
  const valid = await verifyStudentPassword(password, student.salt, student.passwordHash);
  if (!valid) {
    const count = Number(attempts.count || 0) + 1;
    await attemptsRef.set({ count, lockedUntil: count >= 8 ? now + 10 * 60 * 1000 : 0, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    throw new HttpsError("unauthenticated", "معرف الطالب أو كلمة المرور غير صحيحة.");
  }
  await attemptsRef.delete().catch(() => {});
  const authUid = student.authUid || ("student_" + studentId);
  const token = await getAuth().createCustomToken(authUid, {
    student: true, studentId, teacherUid: student.teacherUid, roomId: student.roomId
  });
  return { token, studentName: student.name, roomId: student.roomId };
});
