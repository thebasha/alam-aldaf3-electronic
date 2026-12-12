import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc } from "firebase/firestore";

const projectId = "demo-alam-aldaf3-electronic";
let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { rules: readFileSync("firestore.rules", "utf8") } });
});
after(async () => { await env?.cleanup(); });

test("Sports pitches: public catalogue, private applications and server-only booking writes", async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "sportsPitches/published-pitch"), { uid: "owner-1", status: "published", name: "ملعب تجريبي" });
    await setDoc(doc(db, "sportsPitches/unpublished-pitch"), { uid: "owner-1", status: "pending_review", name: "ملعب قيد المراجعة" });
    await setDoc(doc(db, "sportsPitchApplications/app-1"), { uid: "owner-1", status: "pending_review" });
    await setDoc(doc(db, "sportsBookings/booking-1"), { uid: "buyer-2", pitchOwnerUid: "owner-1", status: "confirmed" });
  });
  const buyer = env.authenticatedContext("buyer-2").firestore();
  const owner = env.authenticatedContext("owner-1").firestore();
  const stranger = env.authenticatedContext("stranger-3").firestore();
  await assertSucceeds(getDoc(doc(buyer, "sportsPitches/published-pitch")));
  await assertFails(getDoc(doc(stranger, "sportsPitches/unpublished-pitch")));
  await assertSucceeds(getDoc(doc(owner, "sportsPitchApplications/app-1")));
  await assertFails(getDoc(doc(stranger, "sportsPitchApplications/app-1")));
  await assertSucceeds(getDoc(doc(buyer, "sportsBookings/booking-1")));
  await assertSucceeds(getDoc(doc(owner, "sportsBookings/booking-1")));
  await assertFails(getDoc(doc(stranger, "sportsBookings/booking-1")));
  await assertFails(setDoc(doc(buyer, "sportsBookings/fake-booking"), { uid: "buyer-2", status: "paid" }));
  await assertFails(setDoc(doc(owner, "sportsPitches/fake-pitch"), { uid: "owner-1", status: "published" }));
});
