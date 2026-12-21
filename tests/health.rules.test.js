import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";

const projectId = "demo-alam-health-rules";
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

test("دليل الجهات الطبية والحجوزات: المالك والمراجع والمريض", async (t) => {
  await env.clearFirestore();
  const owner = env.authenticatedContext("provider-1").firestore();
  const patient = env.authenticatedContext("patient-1").firestore();
  const stranger = env.authenticatedContext("stranger-1").firestore();
  const admin = env.authenticatedContext("admin-1", { admin: true }).firestore();
  const providerRef = doc(owner, "healthcareProviders/provider-1");

  await t.test("الجهة تنشئ ملفاً بانتظار المراجعة فقط", async () => {
    await assertSucceeds(setDoc(providerRef, {
      ownerUid: "provider-1", type: "doctor", name: "طبيب اختبار",
      specialty: "عام", area: "بغداد", address: "", phone: "",
      description: "", verificationStatus: "pending",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    }));
    await assertFails(setDoc(doc(stranger, "healthcareProviders/fake"), {
      ownerUid: "provider-1", type: "doctor", name: "مزور",
      specialty: "", area: "بغداد", address: "", phone: "",
      description: "", verificationStatus: "verified",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    }));
  });

  await t.test("ملف الجهة المعلق لا يظهر للغرباء، والمدير وحده يعتمد", async () => {
    await assertFails(getDoc(doc(stranger, "healthcareProviders/provider-1")));
    await assertSucceeds(getDoc(providerRef));
    await assertFails(updateDoc(providerRef, { verificationStatus: "verified", verifiedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(admin, "healthcareProviders/provider-1"), {
      verificationStatus: "verified", verifiedAt: serverTimestamp()
    }));
    await assertSucceeds(getDoc(doc(patient, "healthcareProviders/provider-1")));
  });

  await t.test("المريض يحجز لدى جهة موثقة، ولا يستطيع تعديل حالة الحجز", async () => {
    const appointmentRef = doc(patient, "healthAppointments/booking-1");
    await assertSucceeds(setDoc(appointmentRef, {
      customerUid: "patient-1", customerName: "مراجع",
      providerId: "provider-1", providerOwnerUid: "provider-1",
      providerName: "طبيب اختبار", providerType: "doctor",
      date: "2027-01-15", time: "10:30", visitType: "كشف / استشارة",
      note: "", status: "requested", queueNumber: null, waitMinutes: null,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    }));
    await assertFails(updateDoc(appointmentRef, { status: "completed" }));
    await assertFails(getDoc(doc(stranger, "healthAppointments/booking-1")));
    await assertSucceeds(getDoc(doc(owner, "healthAppointments/booking-1")));
    await assertSucceeds(updateDoc(doc(owner, "healthAppointments/booking-1"), {
      status: "confirmed", queueNumber: 4, waitMinutes: 20, updatedAt: serverTimestamp()
    }));
  });
});

test("الملاعب السباعية والسداسية: النشر والحجز الخاص", async (t) => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/stadium-owner"), {
      uid: "stadium-owner", requestedRole: "stadium", accountType: "stadium_pending"
    });
  });
  const owner = env.authenticatedContext("stadium-owner").firestore();
  const customer = env.authenticatedContext("stadium-customer").firestore();
  const stranger = env.authenticatedContext("stadium-stranger").firestore();
  const admin = env.authenticatedContext("admin-stadium", { admin: true }).firestore();
  const stadiumRef = doc(owner, "stadiums/stadium-1");

  await t.test("مالك الملعب يرسل إعلاناً غير منشور ولا يستطيع نشره بنفسه", async () => {
    await assertSucceeds(setDoc(stadiumRef, {
      ownerUid: "stadium-owner", name: "ملعب الاختبار", fieldType: "seven",
      governorate: "الأنبار", city: "الرمادي", address: "شارع الاختبار",
      phone: "07700000000", pricePerHourIQD: 25000, description: "ملعب تجريبي",
      published: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    }));
    await assertFails(updateDoc(stadiumRef, { published: true, updatedAt: serverTimestamp() }));
    await assertFails(getDoc(doc(stranger, "stadiums/stadium-1")));
    await assertSucceeds(updateDoc(doc(admin, "stadiums/stadium-1"), { published: true }));
    await assertSucceeds(getDoc(doc(customer, "stadiums/stadium-1")));
  });

  await t.test("العميل ينشئ طلب حجز صحيحاً ولا يغيّر حالة الدفع بنفسه", async () => {
    const bookingRef = doc(customer, "stadiumBookings/booking-1");
    await assertSucceeds(setDoc(bookingRef, {
      customerUid: "stadium-customer", ownerUid: "stadium-owner",
      stadiumId: "stadium-1", stadiumName: "ملعب الاختبار",
      date: "2027-01-15", time: "19:00", durationHours: 2,
      totalIQD: 50000, status: "requested", paymentStatus: "unpaid",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    }));
    await assertFails(updateDoc(bookingRef, { paymentStatus: "paid" }));
    await assertFails(getDoc(doc(stranger, "stadiumBookings/booking-1")));
    await assertSucceeds(getDoc(doc(owner, "stadiumBookings/booking-1")));
    await assertSucceeds(updateDoc(doc(owner, "stadiumBookings/booking-1"), {
      status: "accepted", updatedAt: serverTimestamp()
    }));
  });
});

test("واجهة تعبئة المحفظة والملاعب صالحة نحوياً", () => {
  const html = readFileSync("index.html", "utf8");
  const startTag = '<script id="kulshi-stadium-bookings-v1">';
  const start = html.indexOf(startTag);
  assert.notEqual(start, -1, "نص واجهة الملاعب موجود");
  assert.ok(html.includes('id="stadiumAdminQueue"'), "طابور اعتماد الملاعب للمدير موجود");
  const end = html.indexOf("</script>", start);
  assert.ok(end > start, "نهاية نص واجهة الملاعب موجودة");
  assert.doesNotThrow(() => new Function(html.slice(start + startTag.length, end)));
  for (const label of ["بطاقة التعبئة", "Visa Card / VISA", "Master Card", "FIB", "AsiaPay / Asia Pay", "FastPay", "Super Qi", "PayPal", "MoneyGram"]) {
    assert.ok(html.includes(label), "وسيلة التعبئة موجودة: " + label);
  }
  execFileSync(process.execPath, ["--check", "functions/index.js"]);
});


test("رسائل الصيدلية والوصفات لا يقرأها إلا المريض والصيدلية المرتبطة", async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "pharmacyMessages/message-private-1"), {
      patientUid: "patient-private", pharmacyUid: "pharmacy-private",
      patientName: "مريض", patientPhone: "07700000000",
      pharmacyName: "صيدلية الاختبار", text: "وصفة طبية خاصة",
      attachmentPath: "pharmacy-prescriptions/message-private-1/prescription.jpg",
      attachmentName: "prescription.jpg", deliveryRequested: false,
      deliveryAddress: "", deliveryLocation: null, status: "new",
      reply: "", createdAt: new Date(), updatedAt: new Date()
    });
  });
  const patient = env.authenticatedContext("patient-private").firestore();
  const pharmacy = env.authenticatedContext("pharmacy-private").firestore();
  const stranger = env.authenticatedContext("unrelated-user").firestore();
  await assertSucceeds(getDoc(doc(patient, "pharmacyMessages/message-private-1")));
  await assertSucceeds(getDoc(doc(pharmacy, "pharmacyMessages/message-private-1")));
  await assertFails(getDoc(doc(stranger, "pharmacyMessages/message-private-1")));
});
