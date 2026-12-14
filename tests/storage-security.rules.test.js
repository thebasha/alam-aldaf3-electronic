import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { ref, uploadBytes, getBytes, deleteObject } from "firebase/storage";
import { doc, setDoc, updateDoc, Timestamp } from "firebase/firestore";

const projectId = "demo-alam-aldaf3-electronic";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
    storage: { rules: readFileSync("storage.rules", "utf8") }
  });
});

after(async () => { await env?.cleanup(); });

test("Storage: payment proof is private, owner-created once, and admin-deleted", async () => {
  await env.clearStorage();
  const owner = env.authenticatedContext("payer-001").storage();
  const other = env.authenticatedContext("other-002").storage();
  const admin = env.authenticatedContext("admin-003", { admin: true }).storage();
  const path = "subscription-proofs/payer-001/proof.png";
  const bytes = new Uint8Array([137, 80, 78, 71]);

  await assertSucceeds(uploadBytes(ref(owner, path), bytes, { contentType: "image/png" }));
  await assertSucceeds(getBytes(ref(owner, path)));
  await assertFails(getBytes(ref(other, path)));
  await assertFails(uploadBytes(ref(owner, path), bytes, { contentType: "image/png" }));
  await assertFails(deleteObject(ref(owner, path)));
  await assertSucceeds(deleteObject(ref(admin, path)));
});

test("Storage: private generic uploads are owner-only and capped at 10 MB", async () => {
  await env.clearStorage();
  const owner = env.authenticatedContext("owner-001").storage();
  const other = env.authenticatedContext("other-002").storage();
  const path = "user-uploads/owner-001/document.pdf";

  await assertSucceeds(uploadBytes(ref(owner, path), new Uint8Array([1, 2, 3]), { contentType: "application/pdf" }));
  await assertFails(getBytes(ref(other, path)));
  await assertFails(uploadBytes(
    ref(owner, "user-uploads/owner-001/too-large.pdf"),
    new Uint8Array(10 * 1024 * 1024),
    { contentType: "application/pdf" }
  ));
});

test("Storage: unauthenticated users cannot upload protected files", async () => {
  await env.clearStorage();
  const guest = env.unauthenticatedContext().storage();
  await assertFails(uploadBytes(
    ref(guest, "subscription-proofs/guest/proof.png"),
    new Uint8Array([1]),
    { contentType: "image/png" }
  ));
});


test("Storage: private classroom media is denied after subscription expiry", async () => {
  await env.clearStorage();
  await env.clearFirestore();
  const teacherUid = "course-teacher";
  const studentUid = "course-student";
  const roomId = "paid-room";
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "teacherRooms/" + roomId), {
      roomId, teacherUid, name: "دورة خاصة", status: "active", accessType: "private"
    });
    await setDoc(doc(db, "studentProfiles/" + studentUid), {
      studentUid, teacherUid, roomId, status: "active",
      privateSubscriptionStatus: "active",
      privateSubscriptionExpiresAt: Timestamp.fromMillis(Date.now() + 60_000)
    });
  });
  const teacher = env.authenticatedContext(teacherUid).storage();
  const student = env.authenticatedContext(studentUid).storage();
  const mediaPath = "teacher-courses/" + teacherUid + "/" + roomId + "/course-1/lesson.mp4";
  await assertSucceeds(uploadBytes(ref(teacher, mediaPath), new Uint8Array([1, 2, 3]), { contentType: "video/mp4" }));
  await assertSucceeds(getBytes(ref(student, mediaPath)));
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "studentProfiles/" + studentUid), {
      privateSubscriptionExpiresAt: Timestamp.fromMillis(Date.now() - 60_000)
    });
  });
  await assertFails(getBytes(ref(student, mediaPath)));
});
