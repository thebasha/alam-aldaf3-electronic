const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const db = getFirestore();
const ID_RE = /^[A-Za-z0-9_-]{12,100}$/;
const validPoint = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

async function assignedDelivery(request, requestId) {
  if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول أولاً.");
  if (typeof requestId !== "string" || !ID_RE.test(requestId)) throw new HttpsError("invalid-argument", "رقم الطلب غير صالح.");
  const ref = db.doc("transportRequests/" + requestId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "الطلب غير موجود.");
  const data = snap.data();
  if (data.kind !== "delivery") throw new HttpsError("failed-precondition", "هذه العملية مخصصة لطلبات الدليفري.");
  if (data.driverUid !== request.auth.uid) throw new HttpsError("permission-denied", "هذه العملية لمندوب الطلب المعين فقط.");
  return { ref, data };
}

async function recordEvent(ref, requestId, uid, type, extra = {}) {
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().driverUid !== uid) throw new HttpsError("permission-denied", "لم تعد صلاحية المندوب لهذا الطلب متاحة.");
    const d = snap.data();
    const allowed = {
      pickup: d.status === "accepted" || d.status === "driver_arriving_pickup",
      delivered: d.status === "picked_up" || d.status === "in_delivery"
    };
    if (!allowed[type]) {
      const already = type === "pickup" ? d.status === "picked_up" || d.status === "in_delivery" || d.status === "delivered" : d.status === "delivered";
      if (already) return;
      throw new HttpsError("failed-precondition", "حالة الطلب لا تسمح بهذه الخطوة.");
    }
    const now = FieldValue.serverTimestamp();
    const next = type === "pickup" ? "picked_up" : "delivered";
    const patch = { status: next, updatedAt: now };
    if (type === "pickup") patch.pickedUpAt = now;
    else patch.deliveredAt = now;
    tx.update(ref, patch);
    tx.create(ref.collection("events").doc(), { type: next, actorUid: uid, createdAt: now, ...extra });
  });
  return { success: true, status: type === "pickup" ? "picked_up" : "delivered" };
}

exports.confirmDeliveryPickup = onCall(async request => {
  const uid = request.auth && request.auth.uid;
  const { ref } = await assignedDelivery(request, (request.data || {}).requestId);
  return recordEvent(ref, request.data.requestId, uid, "pickup");
});

exports.confirmDeliveryDelivered = onCall(async request => {
  const uid = request.auth && request.auth.uid;
  const { ref } = await assignedDelivery(request, (request.data || {}).requestId);
  return recordEvent(ref, request.data.requestId, uid, "delivered");
});

exports.updateDeliveryLiveLocation = onCall(async request => {
  const uid = request.auth && request.auth.uid;
  const data = request.data || {};
  if (!validPoint(data.point)) throw new HttpsError("invalid-argument", "إحداثيات الموقع غير صالحة.");
  const { ref, data: order } = await assignedDelivery(request, data.requestId);
  if (["picked_up", "in_delivery"].includes(order.status) === false) {
    throw new HttpsError("failed-precondition", "يبدأ تتبع التوصيل بعد تأكيد استلام البضاعة.");
  }
  const profile = await db.doc("users/" + uid).get();
  if (!profile.exists || profile.data().locationSharingEnabled !== true) {
    throw new HttpsError("permission-denied", "فعّل مشاركة الموقع في إعدادات حساب المندوب أولاً.");
  }
  const point = { lat: data.point.lat, lng: data.point.lng };
  await ref.collection("liveTracking").doc("current").set({
    driverUid: uid, point, updatedAt: FieldValue.serverTimestamp()
  });
  return { success: true };
});
