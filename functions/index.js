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
const DEFAULT_WALLET_FEE_TIERS = Object.freeze([
  { maxAmountIQD: 1000, feeIQD: 1000 },
  { maxAmountIQD: 25000, feeIQD: 1500 },
  { maxAmountIQD: 50000, feeIQD: 3000 },
  { maxAmountIQD: 250000, feeIQD: 3000 },
  { maxAmountIQD: 500000, feeIQD: 5000 },
  { maxAmountIQD: 1000000, feeIQD: 10000 }
]);
function getWalletFeeTiers(settings = {}) {
  const saved = settings.depositWithdrawalFeeTiers;
  if (saved === undefined || saved === null) return DEFAULT_WALLET_FEE_TIERS.map(x => ({ ...x }));
  if (!Array.isArray(saved)) throw new HttpsError("failed-precondition", "جدول عمولات المحفظة غير صالح. راجع إعدادات المدير.");
  let tiers = saved;
  // Backward-compatible expansion from the former five-tier schedule.
  if (tiers.length === 5) {
    if (!tiers[2] || !Number.isSafeInteger(tiers[2].maxAmountIQD) || tiers[2].maxAmountIQD <= 50000) {
      tiers = DEFAULT_WALLET_FEE_TIERS;
    } else {
      tiers = [tiers[0], tiers[1], { maxAmountIQD: 50000, feeIQD: tiers[2].feeIQD }, ...tiers.slice(2)];
    }
  }
  if (tiers.length !== 6) throw new HttpsError("failed-precondition", "جدول عمولات المحفظة غير صالح. راجع إعدادات المدير.");
  let previous = 0;
  return tiers.map((tier) => {
    if (!tier || !Number.isSafeInteger(tier.maxAmountIQD) || tier.maxAmountIQD <= previous ||
        !Number.isSafeInteger(tier.feeIQD) || tier.feeIQD < 0 || tier.feeIQD > 100000) {
      throw new HttpsError("failed-precondition", "جدول عمولات المحفظة غير صالح. راجع إعدادات المدير.");
    }
    previous = tier.maxAmountIQD;
    return { maxAmountIQD: tier.maxAmountIQD, feeIQD: tier.feeIQD };
  });
}
function walletFeeForAmount(amountIQD, tiers) {
  const tier = tiers.find((x) => amountIQD <= x.maxAmountIQD);
  if (!tier) throw new HttpsError("failed-precondition", "الحد الأعلى للإيداع أو السحب وفق جدول الرسوم الحالي هو مليون دينار.");
  return tier.feeIQD;
}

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
    if (!snap.exists || snap.data().status !== "approved") throw new HttpsError("failed-precondition", "يجب تأكيد رقم الهاتف أو البريد الإلكتروني قبل إجراء العمليات المالية.");
    return snap;
  });
}
function walletNumberFor(sequence) {
  return String(10000000 + sequence);
}

async function createWalletForUid(uid) {
  const profileSnap = await db.doc("users/" + uid).get();
  if (!profileSnap.exists) throw new HttpsError("failed-precondition", "أنشئ ملف الحساب أولاً قبل إصدار المحفظة.");
  const profile = profileSnap.data() || {};
  if (profile.accountStatus === "banned") throw new HttpsError("permission-denied", "هذا الحساب موقوف ولا يمكنه استخدام المحفظة.");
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
  const { toWalletNumber, amountIQD, requestId, feeConsent, quotedFeeIQD } = request.data || {};
  if (!validAmount(amountIQD) || !validRequestId(requestId) || typeof toWalletNumber !== "string" || !/^[1-9][0-9]{7}$/.test(toWalletNumber) ||
      feeConsent !== true || !Number.isSafeInteger(quotedFeeIQD) || quotedFeeIQD < 0) {
    throw new HttpsError("failed-precondition", "يجب مراجعة قيمة العمولة والإجمالي والموافقة عليهما قبل التحويل.");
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
    if (quotedFeeIQD !== feeIQD) throw new HttpsError("aborted", "تغيرت العمولة منذ عرضها. حدّث بيانات المحفظة وراجع المبلغ والعمولة ثم وافق مجدداً.");
    const total = amountIQD + feeIQD;
    if (!Number.isSafeInteger(total) || senderSnap.data().balanceIQD < total) throw new HttpsError("failed-precondition", "الرصيد لا يكفي للمبلغ والعمولة.");
    const now = FieldValue.serverTimestamp();
    const transfer = { senderUid: uid, receiverUid, fromWalletNumber: senderSnap.data().walletNumber, toWalletNumber, amountIQD, feeIQD, totalDebitIQD: total, feeConsentAccepted: true, feeConsentAcceptedAt: now, feeConsentAmountIQD: amountIQD, feeConsentFeeIQD: feeIQD, feeConsentTotalIQD: total, currency: CURRENCY, status: "completed", createdAt: now };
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
  if (!validAmount(amountIQD) || amountIQD < 1000 || !validRequestId(requestId) || !["zaincash","superqi","qi_card","bank_transfer","other","paypal_transfer"].includes(method) || typeof reference !== "string" || reference.trim().length < 3 || reference.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات طلب الإيداع غير مكتملة.");
  }
  const ref = db.doc("walletDepositRequests/" + crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex"));
  let quote = null;
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const [prior, settingsSnap] = await Promise.all([tx.get(ref), tx.get(db.doc("walletSettings/main"))]);
    if (prior.exists) { quote = prior.data(); return; }
    const tiers = getWalletFeeTiers(settingsSnap.exists ? settingsSnap.data() : {});
    const feeIQD = walletFeeForAmount(amountIQD, tiers);
    const totalPaidIQD = amountIQD + feeIQD;
    if (!Number.isSafeInteger(totalPaidIQD) || totalPaidIQD > 55000000) throw new HttpsError("invalid-argument", "إجمالي مبلغ التعبئة والعمولة يتجاوز الحد المسموح.");
    quote = { uid, amountIQD, feeIQD, commissionIQD: feeIQD, totalPaidIQD, totalDueIQD: totalPaidIQD, method, reference: reference.trim(), status: "pending_review", currency: CURRENCY };
    tx.create(ref, { ...quote, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review", creditedAmountIQD: quote.amountIQD, feeIQD: quote.feeIQD, commissionIQD: quote.feeIQD, totalPaidIQD: quote.totalPaidIQD, totalDueIQD: quote.totalPaidIQD, currency: CURRENCY };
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
      const revenueRef = db.doc("walletPlatformRevenue/main");
      const revenueSnap = await tx.get(revenueRef);
      const feeIQD = Number.isSafeInteger(d.feeIQD) ? d.feeIQD : (Number.isSafeInteger(d.commissionIQD) ? d.commissionIQD : null);
      const totalPaidIQD = Number.isSafeInteger(d.totalPaidIQD) ? d.totalPaidIQD : d.totalDueIQD;
      if (feeIQD === null || !Number.isSafeInteger(totalPaidIQD) || totalPaidIQD !== d.amountIQD + feeIQD) {
        throw new HttpsError("failed-precondition", "طلب الإيداع لا يحتوي عرض العمولة والإجمالي المحفوظ. أنشئ طلباً جديداً قبل الاعتماد.");
      }
      const now = FieldValue.serverTimestamp();
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + d.amountIQD, updatedAt: now });
      tx.create(db.doc("walletTransactions/" + depositId + "_deposit"), { uid: d.uid, type: "deposit", amountIQD: d.amountIQD, grossAmountIQD: d.amountIQD, feeIQD, commissionIQD: feeIQD, totalPaidIQD, depositId, createdAt: now });
      tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + feeIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.update(depositRef, { status: "approved", grossAmountIQD: totalPaidIQD, topUpAmountIQD: d.amountIQD, feeIQD, commissionIQD: feeIQD, totalPaidIQD, totalDueIQD: totalPaidIQD, creditedAmountIQD: d.amountIQD, reviewedBy: adminUid, reviewedAt: now });
    } else {
      tx.update(depositRef, { status: "rejected", reviewedBy: adminUid, reviewedAt: FieldValue.serverTimestamp() });
    }
  });
  return { success: true, decision };
});

exports.requestWalletWithdrawal = onCall(async (request) => {
  const uid = requireUser(request);
  const { amountIQD, method, destination, requestId } = request.data || {};
  if (!validAmount(amountIQD) || amountIQD < 1000 || !validRequestId(requestId) || !["zaincash","superqi","bank_transfer","other"].includes(method) || typeof destination !== "string" || destination.trim().length < 3 || destination.trim().length > 120) {
    throw new HttpsError("invalid-argument", "بيانات طلب السحب غير مكتملة.");
  }
  const ref = db.doc("walletWithdrawalRequests/" + crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex"));
  let quote = null;
  await db.runTransaction(async (tx) => {
    await requireVerifiedWallet(uid, tx);
    const [prior, walletSnap, settingsSnap] = await Promise.all([tx.get(ref), tx.get(db.doc("wallets/" + uid)), tx.get(db.doc("walletSettings/main"))]);
    if (prior.exists) { quote = prior.data(); return; }
    if (!walletSnap.exists || walletSnap.data().status !== "active") throw new HttpsError("failed-precondition", "محفظتك غير مفعلة.");
    const tiers = getWalletFeeTiers(settingsSnap.exists ? settingsSnap.data() : {});
    const feeIQD = walletFeeForAmount(amountIQD, tiers);
    const totalDebitIQD = amountIQD + feeIQD;
    if (!Number.isSafeInteger(totalDebitIQD) || walletSnap.data().balanceIQD < totalDebitIQD) throw new HttpsError("failed-precondition", "الرصيد لا يكفي لمبلغ السحب والعمولة.");
    quote = { uid, amountIQD, feeIQD, totalDebitIQD, balanceReserved: true, method, destination: destination.trim(), status: "pending_review", currency: CURRENCY };
    tx.update(db.doc("wallets/" + uid), { balanceIQD: walletSnap.data().balanceIQD - totalDebitIQD, updatedAt: FieldValue.serverTimestamp() });
    tx.create(ref, { ...quote, createdAt: FieldValue.serverTimestamp() });
  });
  return { success: true, status: "pending_review", amountIQD: quote.amountIQD, feeIQD: Number(quote.feeIQD || 0), totalDebitIQD: Number(quote.totalDebitIQD || quote.amountIQD) };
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
    const revenueRef = db.doc("walletPlatformRevenue/main");
    const revenueSnap = await tx.get(revenueRef);
    const now = FieldValue.serverTimestamp();
    const feeIQD = Number.isSafeInteger(d.feeIQD) ? d.feeIQD : 0;
    const totalDebitIQD = Number.isSafeInteger(d.totalDebitIQD) ? d.totalDebitIQD : d.amountIQD;
    if (decision === "approve") {
      if (d.balanceReserved !== true) {
        if (walletSnap.data().balanceIQD < totalDebitIQD) throw new HttpsError("failed-precondition", "الرصيد لم يعد كافياً.");
        tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - totalDebitIQD, updatedAt: now });
      }
      tx.create(db.doc("walletTransactions/" + withdrawalId + "_withdraw"), { uid: d.uid, type: "withdrawal", amountIQD: -totalDebitIQD, payoutAmountIQD: d.amountIQD, feeIQD, withdrawalId, createdAt: now });
      if (feeIQD > 0) tx.set(revenueRef, { totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + feeIQD, currency: CURRENCY, updatedAt: now }, { merge: true });
      tx.update(ref, { status: "approved", feeIQD, totalDebitIQD, reviewedBy: adminUid, reviewedAt: now });
    } else {
      if (d.balanceReserved === true) tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD + totalDebitIQD, updatedAt: now });
      tx.update(ref, { status: "rejected", feeIQD, totalDebitIQD, refundedIQD: d.balanceReserved === true ? totalDebitIQD : 0, reviewedBy: adminUid, reviewedAt: now });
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
    if (prior.exists) {
      const previous = prior.data();
      if (previous.uid !== uid || previous.amountIQD !== amountIQD ||
          previous.purpose !== purpose || previous.reference !== reference.trim()) {
        throw new HttpsError("already-exists", "رقم العملية مستخدم لعملية دفع أخرى.");
      }
      return;
    }
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists || walletSnap.data().status !== "active" || walletSnap.data().balanceIQD < amountIQD) throw new HttpsError("failed-precondition", "رصيد المحفظة غير كافٍ.");
    const now = FieldValue.serverTimestamp();
    tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - amountIQD, updatedAt: now });
    tx.create(paymentRef, { uid, amountIQD, purpose, reference: reference.trim(), status: "paid", createdAt: now });
    tx.create(db.doc("walletTransactions/" + id + "_payment"), { uid, type: purpose === "subscription" ? "subscription_payment" : "product_payment", amountIQD: -amountIQD, paymentId: id, createdAt: now });
  });
  return { success: true, amountIQD };
});


exports.getPublishingSettings = onCall(async (request) => {
  requireUser(request);
  const snap = await db.doc("appSettings/publishingSettings").get();
  const d = snap.exists ? snap.data() : {};
  const price = Number(d.paidAdPriceIQD);
  return { freeAdsPer24Hours: 1, paidAdPriceIQD: Number.isSafeInteger(price) && price >= 1 && price <= 100000 ? price : 1000, currency: CURRENCY };
});

exports.updatePublishingSettings = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const price = request.data?.paidAdPriceIQD;
  if (!Number.isSafeInteger(price) || price < 1 || price > 100000) {
    throw new HttpsError("invalid-argument", "سعر الإعلان الإضافي يجب أن يكون بين 1 و100,000 دينار.");
  }
  await db.doc("appSettings/publishingSettings").set({
    freeAdsPer24Hours: 1, paidAdPriceIQD: price,
    updatedBy: adminUid, updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { success: true, freeAdsPer24Hours: 1, paidAdPriceIQD: price, currency: CURRENCY };
});

exports.publishPaidListing = onCall(async (request) => {
  const uid = requireUser(request);
  const raw = request.data?.listing;
  const expectedPriceIQD = request.data?.expectedPriceIQD;
  const requestId = String(request.data?.requestId || "");
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) throw new HttpsError("invalid-argument", "معرّف طلب الإعلان غير صالح.");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new HttpsError("invalid-argument", "بيانات الإعلان غير صالحة.");
  const title = String(raw.title || "").trim().slice(0, 100);
  const description = String(raw.description || "").trim().slice(0, 1500);
  const section = String(raw.section || raw.category || "other").trim();
  const category = String(raw.category || section).trim().slice(0, 60);
  const priceIQD = Number(raw.priceIQD), quantity = Number(raw.quantity);
  const barcode = String(raw.barcode || "").slice(0, 32);
  const sparePartCategory = String(raw.sparePartCategory || "").slice(0, 80);
  const phoneModel = String(raw.phoneModel || "").slice(0, 90);
  const imageData = String(raw.imageData || "");
  const imagePaths = Array.isArray(raw.imagePaths) ? raw.imagePaths.filter(x => typeof x === "string").slice(0, 6) : [];
  const city = String(raw.city || "").slice(0, 80), contact = String(raw.contact || "").slice(0, 40);
  const location = raw.location && typeof raw.location === "object" && !Array.isArray(raw.location) ? raw.location : null;
  const allowedSections = ["accessories","spare_parts","phones","cards","games","telecom","internet","property","vehicles","pets","food","construction","other"];
  if (!title || !allowedSections.includes(section) || !category || !Number.isSafeInteger(priceIQD) || priceIQD < 1 || priceIQD > 50000000 ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999999 || imageData.length > 450000 ||
      !Number.isSafeInteger(expectedPriceIQD) || expectedPriceIQD < 1) {
    throw new HttpsError("invalid-argument", "تحقق من عنوان الإعلان وقسمه وسعره وكميته وصوره.");
  }
  const profileRef = db.doc("users/" + uid);
  const subscriptionRef = db.doc("subscriptions/" + uid);
  const usageRef = db.doc("dailyListingUsage/" + uid);
  const settingsRef = db.doc("appSettings/publishingSettings");
  const controlsRef = db.doc("appSettings/platformControls");
  const walletRef = db.doc("wallets/" + uid);
  const revenueRef = db.doc("walletPlatformRevenue/main");
  const requestKey = crypto.createHash("sha256").update(uid + ":" + requestId).digest("hex");
  const requestRef = db.doc("paidListingRequests/" + requestKey);
  const listingRef = db.collection("listings").doc(requestKey.slice(0, 28));
  const nowMs = Date.now();
  let result = null;
  await db.runTransaction(async (tx) => {
    const [priorRequestSnap, existingListingSnap, profileSnap, subscriptionSnap, usageSnap, settingsSnap, controlsSnap] = await Promise.all([
      tx.get(requestRef), tx.get(listingRef), tx.get(profileRef), tx.get(subscriptionRef), tx.get(usageRef), tx.get(settingsRef), tx.get(controlsRef)
    ]);
    if (priorRequestSnap.exists) {
      const prior = priorRequestSnap.data();
      result = { listingId: prior.listingId, feeIQD: prior.feeIQD || 0, paid: prior.paid === true, subscribed: prior.subscribed === true, freeQuotaUsed: prior.freeQuotaUsed === true, reused: true };
      return;
    }
    if (existingListingSnap.exists) {
      result = { listingId: listingRef.id, feeIQD: 0, paid: false, subscribed: false, freeQuotaUsed: false, reused: true };
      return;
    }
    if (!profileSnap.exists || profileSnap.data().accountStatus === "banned") throw new HttpsError("permission-denied", "الحساب غير متاح للنشر.");
    if (controlsSnap.exists && controlsSnap.data().publishingEnabled === false) throw new HttpsError("failed-precondition", "النشر متوقف مؤقتاً من الإدارة.");
    const profile = profileSnap.data() || {};
    const role = profile.accountType || "consumer";
    if (!["consumer","trader","office","doctor","pharmacy","taxi"].includes(role)) throw new HttpsError("permission-denied", "نوع الحساب غير معتمد للنشر.");
    const gateId = ({ trader:"traderSubscriptions", office:"officeSubscriptions", doctor:"doctorSubscriptions", pharmacy:"pharmacySubscriptions", taxi:"taxiSubscriptions" })[role];
    let gateSnap = null;
    if (gateId) gateSnap = await tx.get(db.doc("appSettings/" + gateId));
    const sub = subscriptionSnap.exists ? subscriptionSnap.data() : {};
    const gateEnabled = !!(gateSnap && gateSnap.exists && gateSnap.data().enabled === true);
    const trial = sub.role === role && sub.status === "trial" && sub.trialEndsAt && sub.trialEndsAt.toMillis() > nowMs;
    const active = sub.role === role && sub.status === "active" && sub.expiresAt && sub.expiresAt.toMillis() > nowMs;
    const subscribed = gateEnabled && (trial || active);
    const usage = usageSnap.exists ? usageSnap.data() : {};
    const lastPostAt = usage.lastPostAt && typeof usage.lastPostAt.toMillis === "function" ? usage.lastPostAt.toMillis() : 0;
    const freeAvailable = !usageSnap.exists || (lastPostAt > 0 && nowMs >= lastPostAt + 24 * 60 * 60 * 1000);
    const settings = settingsSnap.exists ? settingsSnap.data() : {};
    const paidAdPriceIQD = Number.isSafeInteger(settings.paidAdPriceIQD) && settings.paidAdPriceIQD >= 1 && settings.paidAdPriceIQD <= 100000 ? settings.paidAdPriceIQD : 1000;
    if (expectedPriceIQD !== paidAdPriceIQD) throw new HttpsError("failed-precondition", "تغير سعر الإعلان الإضافي. حدّث السعر وأكد الطلب من جديد.");
    let feeIQD = 0, paid = false, walletSnap = null, revenueSnap = null;
    if (!subscribed && !freeAvailable) {
      await requireVerifiedWallet(uid, tx);
      [walletSnap, revenueSnap] = await Promise.all([tx.get(walletRef), tx.get(revenueRef)]);
      if (!walletSnap.exists || walletSnap.data().status !== "active" || walletSnap.data().balanceIQD < paidAdPriceIQD) {
        throw new HttpsError("failed-precondition", "رصيد المحفظة لا يكفي للإعلان الإضافي. اشحن المحفظة أو انتظر تجدد الإعلان المجاني.");
      }
      feeIQD = paidAdPriceIQD;
      paid = true;
      tx.update(walletRef, { balanceIQD: walletSnap.data().balanceIQD - feeIQD, updatedAt: FieldValue.serverTimestamp() });
      tx.create(db.doc("walletTransactions/" + listingRef.id + "_paid_ad"), {
        uid, type: "paid_ad", amountIQD: -feeIQD, feeIQD, listingId: listingRef.id,
        createdAt: FieldValue.serverTimestamp()
      });
      tx.set(revenueRef, {
        totalIQD: (revenueSnap.exists ? Number(revenueSnap.data().totalIQD || 0) : 0) + feeIQD,
        currency: CURRENCY, updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
    } else if (!subscribed && freeAvailable) {
      tx.set(usageRef, {
        uid, lastPostAt: FieldValue.serverTimestamp(), lastListingId: listingRef.id,
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
    }
    const sellerName = String(profile.shopName || profile.nickname || profile.displayName || "مستخدم كلشي يمك").trim().slice(0, 100);
    const sellerUsername = String(profile.username || "").trim().toLowerCase().slice(0, 20);
    tx.create(listingRef, {
      ownerUid: uid, sellerName, sellerUsername, sellerRole: role,
      priceKind: role === "trader" ? "wholesale" : "retail",
      section, category, sparePartCategory, phoneModel, title, description, barcode,
      priceIQD, quantity, city, contact, imagePaths, imageData, location,
      status: "approved", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
    result = { listingId: listingRef.id, feeIQD, paid, subscribed, freeQuotaUsed: !subscribed && freeAvailable, reused: false };
    tx.create(requestRef, {
      uid, requestId, listingId: listingRef.id, feeIQD, paid, subscribed,
      freeQuotaUsed: !subscribed && freeAvailable, createdAt: FieldValue.serverTimestamp()
    });
  });
  return { success: true, ...result, currency: CURRENCY };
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
  const depositRows = deposits.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, feeIQD: d.feeIQD ?? d.commissionIQD ?? 0, commissionIQD: d.feeIQD ?? d.commissionIQD ?? 0, totalPaidIQD: d.totalPaidIQD ?? d.totalDueIQD ?? d.amountIQD, totalDueIQD: d.totalPaidIQD ?? d.totalDueIQD ?? d.amountIQD, method: d.method, reference: d.reference, status: d.status }; });
  const withdrawalRows = withdrawals.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, amountIQD: d.amountIQD, feeIQD: d.feeIQD || 0, totalDebitIQD: d.totalDebitIQD || d.amountIQD, balanceReserved: d.balanceReserved === true, method: d.method, destination: d.destination, status: d.status }; });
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
  const snap = await db.doc("walletSettings/main").get();
  return { tiers: getWalletFeeTiers(snap.exists ? snap.data() : {}), currency: CURRENCY, appliesTo: "deposits_and_withdrawals", chargedOnTop: true };
});

exports.updateWalletDepositCommission = onCall(async (request) => {
  const adminUid = requireAdmin(request);
  const tiers = request.data?.tiers;
  if (!Array.isArray(tiers) || tiers.length !== 5) throw new HttpsError("invalid-argument", "أدخل خمس شرائح للعمولات.");
  const validated = getWalletFeeTiers({ depositWithdrawalFeeTiers: tiers });
  await db.doc("walletSettings/main").set({
    depositWithdrawalFeeTiers: validated,
    feeScheduleUpdatedBy: adminUid,
    feeScheduleUpdatedAt: FieldValue.serverTimestamp(),
    updatedBy: adminUid,
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { success: true, tiers: validated, currency: CURRENCY };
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
    deposits: deposits.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, topUpAmountIQD:d.topUpAmountIQD||d.amountIQD, totalPaidIQD:d.totalPaidIQD||d.totalDueIQD||d.amountIQD, feeIQD:d.feeIQD??d.commissionIQD??0, commissionIQD:d.feeIQD??d.commissionIQD??0, creditedAmountIQD:d.creditedAmountIQD||0, status:d.status||"", method:d.method||"", createdAt:d.createdAt||null }; }),
    withdrawals: withdrawals.docs.map(x => { const d=x.data(); return { id:x.id, amountIQD:d.amountIQD, feeIQD:d.feeIQD||0, totalDebitIQD:d.totalDebitIQD||d.amountIQD, status:d.status||"", destination:d.destination||"", createdAt:d.createdAt||null }; }),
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


// WhatsApp Cloud API verification. Credentials remain in Firebase Secret Manager.
const WHATSAPP_ACCESS_TOKEN = defineSecret("WHATSAPP_ACCESS_TOKEN");
const WHATSAPP_PHONE_NUMBER_ID = defineSecret("WHATSAPP_PHONE_NUMBER_ID");
const WHATSAPP_VERIFY_TEMPLATE = defineSecret("WHATSAPP_VERIFY_TEMPLATE");

function normalizeWhatsAppIraqiPhone(value) {
  let phone = String(value || "").replace(/[\s().-]/g, "");
  if (/^07[0-9]{9}$/.test(phone)) phone = "+964" + phone.slice(1);
  else if (/^7[0-9]{9}$/.test(phone)) phone = "+964" + phone;
  else if (/^9647[0-9]{9}$/.test(phone)) phone = "+" + phone;
  return /^\+9647[0-9]{9}$/.test(phone) ? phone : "";
}

exports.sendWhatsAppAuthCode = onCall({
  secrets: [WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TEMPLATE],
  timeoutSeconds: 30
}, async (request) => {
  const phone = normalizeWhatsAppIraqiPhone(request.data?.phone);
  const purpose = request.data?.purpose;
  if (!phone || !["signup", "login"].includes(purpose)) {
    throw new HttpsError("invalid-argument", "أدخل رقم واتساب عراقياً صحيحاً واختر إنشاء حساب أو تسجيل دخول.");
  }
  const accessToken = WHATSAPP_ACCESS_TOKEN.value();
  const phoneNumberId = WHATSAPP_PHONE_NUMBER_ID.value();
  const templateName = WHATSAPP_VERIFY_TEMPLATE.value();
  if (!accessToken || !phoneNumberId || !templateName) {
    throw new HttpsError("failed-precondition", "إعداد WhatsApp Cloud API غير مكتمل على الخادم.");
  }
  let existingUser = null;
  try { existingUser = await getAuth().getUserByPhoneNumber(phone); }
  catch (error) { if (!error || error.code !== "auth/user-not-found") throw error; }
  if (purpose === "signup" && existingUser) throw new HttpsError("already-exists", "هذا الرقم مسجل مسبقاً. استخدم تسجيل الدخول.");
  if (purpose === "login" && !existingUser) throw new HttpsError("not-found", "لا يوجد حساب مرتبط بهذا الرقم. أنشئ حساباً جديداً أولاً.");
  const phoneKey = crypto.createHash("sha256").update(phone).digest("hex");
  const challengeRef = db.doc("whatsappAuthChallenges/" + phoneKey);
  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = crypto.createHash("sha256").update(phone + ":" + purpose + ":" + code).digest("hex");
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
  await db.runTransaction(async (tx) => {
    const prior = await tx.get(challengeRef);
    if (prior.exists) {
      const d = prior.data();
      const lastSentAt = d.lastSentAt && typeof d.lastSentAt.toMillis === "function" ? d.lastSentAt.toMillis() : 0;
      if (lastSentAt && now - lastSentAt < 60000) throw new HttpsError("resource-exhausted", "انتظر دقيقة قبل طلب رمز جديد.");
      const dailyCount = d.day === day ? Number(d.dailyCount || 0) : 0;
      if (dailyCount >= 5) throw new HttpsError("resource-exhausted", "وصلت إلى الحد اليومي لرسائل التحقق. حاول غداً.");
      tx.set(challengeRef, {
        phone, purpose, codeHash, status: "pending", attempts: 0,
        day, dailyCount: dailyCount + 1, lastSentAt: FieldValue.serverTimestamp(),
        expiresAt: new Date(now + 5 * 60 * 1000), updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
    } else {
      tx.create(challengeRef, {
        phone, purpose, codeHash, status: "pending", attempts: 0,
        day, dailyCount: 1, lastSentAt: FieldValue.serverTimestamp(),
        expiresAt: new Date(now + 5 * 60 * 1000),
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
      });
    }
  });
  const response = await fetch("https://graph.facebook.com/v27.0/" + encodeURIComponent(phoneNumberId) + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", recipient_type: "individual", to: phone.slice(1), type: "template",
      template: { name: templateName, language: { code: "ar" }, components: [{ type: "body", parameters: [{ type: "text", text: code }] }] }
    }),
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("WhatsApp auth code send failed:", response.status, result?.error?.code || "unknown");
    await challengeRef.set({ status: "send_failed", codeHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    throw new HttpsError("unavailable", "تعذر إرسال رمز واتساب. تحقق من اعتماد قالب الرسالة وإعدادات Meta.");
  }
  return { success: true, phone, purpose, expiresInSeconds: 300, retryAfterSeconds: 60 };
});

exports.confirmWhatsAppAuthCode = onCall(async (request) => {
  const phone = normalizeWhatsAppIraqiPhone(request.data?.phone);
  const purpose = request.data?.purpose;
  const code = String(request.data?.code || "").trim();
  const displayName = String(request.data?.displayName || "").trim().slice(0, 80);
  if (!phone || !["signup", "login"].includes(purpose) || !/^[0-9]{6}$/.test(code) || (purpose === "signup" && displayName.length < 2)) {
    throw new HttpsError("invalid-argument", "بيانات التحقق غير مكتملة.");
  }
  const phoneKey = crypto.createHash("sha256").update(phone).digest("hex");
  const challengeRef = db.doc("whatsappAuthChallenges/" + phoneKey);
  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(challengeRef);
    if (!snap.exists) throw new HttpsError("not-found", "لم يتم طلب رمز لهذا الرقم.");
    const d = snap.data();
    if (d.phone !== phone || d.purpose !== purpose || (d.status !== "pending" && d.status !== "code_verified")) {
      throw new HttpsError("failed-precondition", "رمز التحقق غير نشط. اطلب رمزاً جديداً.");
    }
    const expiresAt = d.expiresAt && typeof d.expiresAt.toMillis === "function" ? d.expiresAt.toMillis() : 0;
    if (!expiresAt || Date.now() > expiresAt) {
      tx.update(challengeRef, { status: "expired", codeHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      return { ok: false, reason: "expired" };
    }
    if (Number(d.attempts || 0) >= 5) {
      tx.update(challengeRef, { status: "locked", codeHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      return { ok: false, reason: "locked" };
    }
    const candidate = crypto.createHash("sha256").update(phone + ":" + purpose + ":" + code).digest("hex");
    const expected = Buffer.from(String(d.codeHash || ""), "hex"), actual = Buffer.from(candidate, "hex");
    const valid = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    if (!valid) {
      const attempts = Number(d.attempts || 0) + 1;
      tx.update(challengeRef, { attempts, status: attempts >= 5 ? "locked" : "pending", updatedAt: FieldValue.serverTimestamp() });
      return { ok: false, reason: attempts >= 5 ? "locked" : "invalid" };
    }
    tx.update(challengeRef, { status: "code_verified", codeVerifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    return { ok: true };
  });
  if (!outcome.ok) {
    const message = outcome.reason === "expired" ? "انتهت صلاحية الرمز. اطلب رمزاً جديداً." :
      outcome.reason === "locked" ? "تم إيقاف المحاولات بعد إدخال رموز غير صحيحة. اطلب رمزاً جديداً." :
      "رمز واتساب غير صحيح. تحقق منه وحاول مجدداً.";
    throw new HttpsError("permission-denied", message);
  }
  let authUser = null;
  try { authUser = await getAuth().getUserByPhoneNumber(phone); }
  catch (error) { if (!error || error.code !== "auth/user-not-found") throw error; }
  if (!authUser && purpose === "login") throw new HttpsError("not-found", "لا يوجد حساب مرتبط بهذا الرقم.");
  if (!authUser) {
    try { authUser = await getAuth().createUser({ phoneNumber: phone, displayName }); }
    catch (error) {
      if (error && error.code === "auth/phone-number-already-exists") authUser = await getAuth().getUserByPhoneNumber(phone);
      else throw new HttpsError("unavailable", "تعذر إنشاء الحساب بعد التحقق من واتساب. أعد المحاولة.");
    }
  }
  const uid = authUser.uid;
  const profileRef = db.doc("users/" + uid);
  const profileSnap = await profileRef.get();
  const priorProfile = profileSnap.exists ? profileSnap.data() : {};
  const profileData = {
    uid, displayName: purpose === "signup" ? displayName : (priorProfile.displayName || authUser.displayName || ""),
    email: authUser.email || priorProfile.email || "", phone, phoneVerified: true, emailVerified: authUser.emailVerified === true,
    verificationMethod: "whatsapp", capabilities: priorProfile.capabilities || ["request", "purchase", "delivery"],
    accountType: priorProfile.accountType || "consumer",
    updatedAt: FieldValue.serverTimestamp()
  };
  if (!profileSnap.exists) profileData.createdAt = FieldValue.serverTimestamp();
  await profileRef.set(profileData, { merge: true });
  await db.doc("walletVerifications/" + uid).set({
    uid, status: "approved", verificationMethod: "whatsapp", verificationScore: 100,
    verifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  const wallet = await createWalletForUid(uid);
  const customToken = await getAuth().createCustomToken(uid);
  await challengeRef.set({ status: "verified", verifiedUid: uid, verifiedAt: FieldValue.serverTimestamp(), codeHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { success: true, customToken, uid, phone, walletNumber: wallet.walletNumber, verificationScore: 100 };
});

exports.sendWhatsAppVerification = onCall({
  secrets: [WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TEMPLATE],
  timeoutSeconds: 30
}, async (request) => {
  const uid = requireUser(request);
  const phone = normalizeWhatsAppIraqiPhone(request.data?.phone);
  if (!phone) throw new HttpsError("invalid-argument", "أدخل رقم واتساب عراقي صحيحاً مثل 07800000000.");
  const accessToken = WHATSAPP_ACCESS_TOKEN.value();
  const phoneNumberId = WHATSAPP_PHONE_NUMBER_ID.value();
  const templateName = WHATSAPP_VERIFY_TEMPLATE.value();
  if (!accessToken || !phoneNumberId || !templateName) {
    throw new HttpsError("failed-precondition", "إعداد WhatsApp Cloud API غير مكتمل على الخادم.");
  }
  const userRef = db.doc("users/" + uid);
  const challengeRef = db.doc("whatsappVerificationChallenges/" + uid);
  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = crypto.createHash("sha256").update(uid + ":" + phone + ":" + code).digest("hex");
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  await db.runTransaction(async (tx) => {
    const [userSnap, prior] = await Promise.all([tx.get(userRef), tx.get(challengeRef)]);
    if (!userSnap.exists || userSnap.data().accountStatus === "banned") throw new HttpsError("permission-denied", "الحساب غير متاح للتحقق.");
    if (prior.exists) {
      const d = prior.data();
      const lastSentAt = d.lastSentAt && typeof d.lastSentAt.toMillis === "function" ? d.lastSentAt.toMillis() : 0;
      if (lastSentAt && now - lastSentAt < 60000) throw new HttpsError("resource-exhausted", "انتظر دقيقة قبل طلب رمز جديد.");
      const dailyCount = d.day === day ? Number(d.dailyCount || 0) : 0;
      if (dailyCount >= 5) throw new HttpsError("resource-exhausted", "وصلت إلى الحد اليومي لرسائل التحقق. حاول غداً.");
      tx.set(challengeRef, {
        uid, phone, codeHash, status: "pending", attempts: 0,
        day, dailyCount: dailyCount + 1,
        lastSentAt: FieldValue.serverTimestamp(),
        expiresAt: new Date(now + 5 * 60 * 1000),
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
    } else {
      tx.create(challengeRef, {
        uid, phone, codeHash, status: "pending", attempts: 0,
        day, dailyCount: 1,
        lastSentAt: FieldValue.serverTimestamp(),
        expiresAt: new Date(now + 5 * 60 * 1000),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    }
  });
  const graphVersion = "v27.0";
  const response = await fetch("https://graph.facebook.com/" + graphVersion + "/" + encodeURIComponent(phoneNumberId) + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone.slice(1),
      type: "template",
      template: {
        name: templateName,
        language: { code: "ar" },
        components: [{ type: "body", parameters: [{ type: "text", text: code }] }]
      }
    }),
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("WhatsApp Cloud API send failed:", response.status, result?.error?.code || "unknown");
    await challengeRef.set({ status: "send_failed", codeHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    throw new HttpsError("unavailable", "تعذر إرسال رمز واتساب. تحقق من اعتماد قالب الرسالة وإعدادات Meta.");
  }
  return { success: true, phone, expiresInSeconds: 300, retryAfterSeconds: 60 };
});

exports.confirmWhatsAppVerification = onCall(async (request) => {
  const uid = requireUser(request);
  const code = String(request.data?.code || "").trim();
  if (!/^[0-9]{6}$/.test(code)) throw new HttpsError("invalid-argument", "أدخل رمز واتساب المكوّن من 6 أرقام.");
  const challengeRef = db.doc("whatsappVerificationChallenges/" + uid);
  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(challengeRef);
    if (!snap.exists) throw new HttpsError("not-found", "لم يتم طلب رمز واتساب لهذا الحساب.");
    const d = snap.data();
    if (d.status !== "pending" && d.status !== "code_verified") throw new HttpsError("failed-precondition", "رمز التحقق غير نشط. اطلب رمزاً جديداً.");
    const expiresAt = d.expiresAt && typeof d.expiresAt.toMillis === "function" ? d.expiresAt.toMillis() : 0;
    if (!expiresAt || Date.now() > expiresAt) {
      tx.update(challengeRef, { status: "expired", codeHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      return { ok: false, reason: "expired" };
    }
    if (Number(d.attempts || 0) >= 5) {
      tx.update(challengeRef, { status: "locked", codeHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      return { ok: false, reason: "locked" };
    }
    const candidate = crypto.createHash("sha256").update(uid + ":" + d.phone + ":" + code).digest("hex");
    const expectedBuffer = Buffer.from(String(d.codeHash || ""), "hex");
    const candidateBuffer = Buffer.from(candidate, "hex");
    const valid = expectedBuffer.length === candidateBuffer.length && crypto.timingSafeEqual(expectedBuffer, candidateBuffer);
    if (!valid) {
      const attempts = Number(d.attempts || 0) + 1;
      tx.update(challengeRef, { attempts, status: attempts >= 5 ? "locked" : "pending", updatedAt: FieldValue.serverTimestamp() });
      return { ok: false, reason: attempts >= 5 ? "locked" : "invalid" };
    }
    tx.update(challengeRef, { status: "code_verified", codeVerifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    return { ok: true, phone: d.phone };
  });
  if (!outcome.ok) {
    const message = outcome.reason === "expired" ? "انتهت صلاحية الرمز. اطلب رمزاً جديداً." :
      outcome.reason === "locked" ? "تم إيقاف المحاولات بعد إدخال رموز غير صحيحة. اطلب رمزاً جديداً." :
      "رمز واتساب غير صحيح. تحقق منه وحاول مجدداً.";
    throw new HttpsError("permission-denied", message);
  }
  try {
    await getAuth().updateUser(uid, { phoneNumber: outcome.phone });
  } catch (error) {
    if (error && error.code === "auth/phone-number-already-exists") {
      throw new HttpsError("already-exists", "رقم الهاتف مرتبط بحساب آخر.");
    }
    console.error("WhatsApp verified phone could not be linked to Firebase Auth:", error && error.code);
    throw new HttpsError("unavailable", "تم التحقق من واتساب لكن تعذر ربط الرقم بحساب Firebase. أعد المحاولة.");
  }
  const now = FieldValue.serverTimestamp();
  await Promise.all([
    db.doc("users/" + uid).set({
      phone: outcome.phone, phoneVerified: true, verificationMethod: "whatsapp", updatedAt: now
    }, { merge: true }),
    db.doc("walletVerifications/" + uid).set({
      uid, status: "approved", verificationMethod: "whatsapp", verificationScore: 100,
      verifiedAt: now, updatedAt: now
    }, { merge: true }),
    challengeRef.set({
      status: "verified", verifiedAt: now, codeHash: FieldValue.delete(), updatedAt: now
    }, { merge: true })
  ]);
  return { success: true, phone: outcome.phone, verificationScore: 100, verificationMethod: "whatsapp" };
});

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

