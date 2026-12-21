import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, getDoc, serverTimestamp } from "firebase/firestore";

const projectId = "demo-alam-owner-subscription-gates";
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

test("المدرسون: الغرف مجانية افتراضياً ويستطيع المالك فرض الاشتراك", async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/teacher-1"), {
      uid: "teacher-1", requestedRole: "teacher", accountType: "teacher_pending"
    });
  });
  const teacher = env.authenticatedContext("teacher-1").firestore();
  const owner = env.authenticatedContext("Aigy7fJ5lsa4p4PCcmdAG76jGx63").firestore();
  await assertSucceeds(setDoc(doc(teacher, "teacherRooms/free-room"), {
    roomId: "free-room", teacherUid: "teacher-1", name: "غرفة مجانية"
  }));
  await assertSucceeds(setDoc(doc(teacher, "teacherRooms/free-room/courses/old-course"), { title: "دورة محفوظة" }));
  await assertSucceeds(setDoc(doc(owner, "appSettings/teacherSubscriptions"), {
    requirePaidSubscription: true
  }));
  await assertFails(setDoc(doc(teacher, "teacherRooms/paid-room"), {
    roomId: "paid-room", teacherUid: "teacher-1", name: "غرفة تتطلب اشتراكاً"
  }));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "subscriptions/teacher-1"), {
      uid: "teacher-1", role: "trader", status: "active",
      expiresAt: new Date(Date.now() + 86400000)
    });
  });
  await assertFails(setDoc(doc(teacher, "teacherRooms/cross-role-room"), {
    roomId: "cross-role-room", teacherUid: "teacher-1", name: "اشتراك فئة أخرى لا يكفي"
  }));
  await assertFails(updateDoc(doc(teacher, "teacherRooms/free-room"), { name: "تعديل بعد تفعيل الاشتراك" }));
  await assertFails(setDoc(doc(teacher, "teacherRooms/free-room/courses/new-course"), { title: "دورة جديدة" }));
  await assertSucceeds(getDoc(doc(teacher, "teacherRooms/free-room/courses/old-course")));
});

test("الملاعب: إنشاء إعلان ملعب مجاني افتراضياً ويُمنع عند تفعيل اشتراك الملاعب", async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/stadium-owner"), {
      uid: "stadium-owner", requestedRole: "stadium", accountType: "stadium_pending"
    });
  });
  const stadiumOwner = env.authenticatedContext("stadium-owner").firestore();
  const owner = env.authenticatedContext("Aigy7fJ5lsa4p4PCcmdAG76jGx63").firestore();
  const listing = id => ({
    ownerUid: "stadium-owner", name: "ملعب الاختبار", fieldType: "seven",
    governorate: "الأنبار", city: "الفلوجة", address: "شارع الاختبار",
    phone: "07700000000", pricePerHourIQD: 10000, description: "",
    published: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  });
  await assertSucceeds(setDoc(doc(stadiumOwner, "stadiums/free-stadium"), listing()));
  await assertSucceeds(setDoc(doc(owner, "appSettings/stadiumSubscriptions"), {
    requirePaidSubscription: true
  }));
  await assertFails(setDoc(doc(stadiumOwner, "stadiums/paid-stadium"), listing()));
  await assertFails(updateDoc(doc(stadiumOwner, "stadiums/free-stadium"), { description: "تعديل بعد تفعيل الاشتراك" }));
});
