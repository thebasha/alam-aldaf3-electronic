import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, runTransaction, serverTimestamp } from "firebase/firestore";

const projectId = "demo-alam-queue-guard";
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/doctor-uid-0001"), {
      uid: "doctor-uid-0001", requestedRole: "doctor", accountType: "doctor"
    });
    await setDoc(doc(db, "providerProfiles/doctor-uid-0001"), {
      uid: "doctor-uid-0001", role: "doctor", published: true
    });
    await setDoc(doc(db, "subscriptions/doctor-uid-0001"), {
      uid: "doctor-uid-0001", role: "doctor", status: "trial",
      trialEndsAt: new Date(Date.now() + 86400000)
    });
    await setDoc(doc(db, "appSettings/doctorSubscriptions"), { enabled: true });
  });
});
after(async () => { await env?.cleanup(); });

test("لا يمكن زيادة طابور الطبيب دون حجز حقيقي مرتبط", async () => {
  await env.clearFirestore();
  // Restore only the trusted provider/subscription setup.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/doctor-uid-0001"), {
      uid: "doctor-uid-0001", requestedRole: "doctor", accountType: "doctor"
    });
    await setDoc(doc(db, "providerProfiles/doctor-uid-0001"), {
      uid: "doctor-uid-0001", role: "doctor", published: true
    });
    await setDoc(doc(db, "subscriptions/doctor-uid-0001"), {
      uid: "doctor-uid-0001", role: "doctor", status: "trial",
      trialEndsAt: new Date(Date.now() + 86400000)
    });
    await setDoc(doc(db, "appSettings/doctorSubscriptions"), { enabled: true });
  });
  const patient = env.authenticatedContext("patient-uid-0001").firestore();
  const queueRef = doc(patient, "doctorQueues/doctor-uid-0001_20270115");
  const appointmentRef = doc(patient, "doctorAppointments/appointment-0000000001");

  await assertFails(setDoc(queueRef, {
    doctorUid: "doctor-uid-0001", date: "2027-01-15",
    count: 1, updatedAt: serverTimestamp(),
    lastAppointmentId: "appointment-0000000001"
  }));

  await assertSucceeds(runTransaction(patient, async (tx) => {
    tx.set(queueRef, {
      doctorUid: "doctor-uid-0001", date: "2027-01-15",
      count: 1, updatedAt: serverTimestamp(),
      lastAppointmentId: "appointment-0000000001"
    });
    tx.set(appointmentRef, {
      patientUid: "patient-uid-0001", patientName: "مراجع",
      patientPhone: "07700000000", doctorUid: "doctor-uid-0001",
      doctorName: "طبيب اختبار", date: "2027-01-15", time: "10:30",
      companions: 0, notes: "", queueNumber: 1, peopleAhead: 0,
      status: "pending", createdAt: serverTimestamp()
    });
  }));

  await assertFails(setDoc(queueRef, {
    doctorUid: "doctor-uid-0001", date: "2027-01-15",
    count: 2, updatedAt: serverTimestamp(),
    lastAppointmentId: "appointment-0000000002"
  }, { merge: true }));
});
