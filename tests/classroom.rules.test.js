import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, updateDoc, collection, query, where, getDocs, serverTimestamp, Timestamp } from "firebase/firestore";

const projectId = "demo-alam-classroom-rules";
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

test("غرف التدريس: المدرس وحده يدير المحتوى والطالب يرى غرفته فقط", async () => {
  await env.clearFirestore();
  const teacher = env.authenticatedContext("teacher-1").firestore();
  const student = env.authenticatedContext("student-auth-1").firestore();
  const stranger = env.authenticatedContext("stranger-1").firestore();
  const room = doc(teacher, "teacherRooms/room-private-1");
  await assertSucceeds(setDoc(room, {
    roomId: "room-private-1", teacherUid: "teacher-1", name: "رياضيات", accessType: "private",
    description: "", status: "active", createdAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(teacher, "systemCounters/studentIds"), {
    next: 1000001, updatedAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(teacher, "studentIdRegistry/1000000"), {
    studentId: "1000000", roomId: "room-private-1", teacherUid: "teacher-1",
    createdAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(teacher, "studentProfiles/student-auth-1"), {
    studentUid: "student-auth-1", studentId: "1000000", name: "محمد",
    roomId: "room-private-1", teacherUid: "teacher-1", status: "active",
    privateSubscriptionStatus: "active", privateSubscriptionExpiresAt: Timestamp.fromMillis(Date.now() + 60_000),
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  }));
  const course = doc(teacher, "teacherRooms/room-private-1/courses/course-1");
  await assertSucceeds(setDoc(course, { title: "الجبر", description: "", teacherUid: "teacher-1" }));
  const lesson = doc(teacher, "teacherRooms/room-private-1/courses/course-1/lessons/lesson-1");
  await assertSucceeds(setDoc(lesson, {
    title: "المعادلات",
    mediaPath: "teacher-courses/teacher-1/room-private-1/course-1/lesson.mp4",
    mediaType: "video/mp4", teacherUid: "teacher-1"
  }));

  await assertSucceeds(getDoc(doc(student, "studentProfiles/student-auth-1")));
  await assertSucceeds(getDoc(doc(student, "teacherRooms/room-private-1")));
  await assertSucceeds(getDoc(doc(student, "teacherRooms/room-private-1/courses/course-1")));
  await assertSucceeds(getDoc(doc(student, "teacherRooms/room-private-1/courses/course-1/lessons/lesson-1")));
  await assertFails(getDoc(doc(stranger, "teacherRooms/room-private-1")));
  await assertFails(getDoc(doc(stranger, "teacherRooms/room-private-1/courses/course-1")));
  await assertFails(getDoc(doc(stranger, "studentProfiles/student-auth-1")));
  await assertFails(setDoc(doc(student, "teacherRooms/room-private-1/courses/fake"), { title: "محاولة" }));
  await assertFails(setDoc(doc(student, "teacherRooms/fake-room"), {
    roomId: "fake-room", teacherUid: "student-auth-1", name: "غرفة مزيفة"
  }));

  // An expired private-room subscription must revoke Firestore content access.
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "studentProfiles/student-auth-1"), {
      privateSubscriptionExpiresAt: Timestamp.fromMillis(Date.now() - 60_000)
    });
  });
  await assertFails(getDoc(doc(student, "teacherRooms/room-private-1")));
  await assertFails(getDoc(doc(student, "teacherRooms/room-private-1/courses/course-1")));
  await assertFails(getDoc(doc(student, "teacherRooms/room-private-1/courses/course-1/lessons/lesson-1")));
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "studentProfiles/student-auth-1"), {
      privateSubscriptionExpiresAt: Timestamp.fromMillis(Date.now() + 60_000)
    });
  });

  const roster = await assertSucceeds(getDocs(query(collection(teacher, "studentProfiles"), where("teacherUid", "==", "teacher-1"))));
  assert.equal(roster.size, 1);

  await assertSucceeds(updateDoc(doc(teacher, "studentProfiles/student-auth-1"), {
    status: "suspended", updatedAt: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(student, "studentProfiles/student-auth-1")));
  await assertFails(getDoc(doc(student, "teacherRooms/room-private-1")));
  await assertFails(getDoc(doc(student, "teacherRooms/room-private-1/courses/course-1")));
  await assertFails(getDoc(doc(student, "teacherRooms/room-private-1/courses/course-1/lessons/lesson-1")));
  await assertFails(updateDoc(doc(student, "studentProfiles/student-auth-1"), { status: "active" }));
});


test("الغرف القديمة التي لا تحتوي accessType تبقى عامة", async () => {
  await env.clearFirestore();
  const teacher = env.authenticatedContext("legacy-teacher").firestore();
  const student = env.authenticatedContext("legacy-student").firestore();
  await assertSucceeds(setDoc(doc(teacher, "teacherRooms/legacy-room"), {
    roomId: "legacy-room", teacherUid: "legacy-teacher", name: "غرفة قديمة",
    description: "", status: "active", createdAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(teacher, "studentProfiles/legacy-student"), {
    studentUid: "legacy-student", studentId: "1000001", name: "طالب قديم",
    roomId: "legacy-room", teacherUid: "legacy-teacher", status: "active",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(student, "teacherRooms/legacy-room")));
});


test("واجهة الطالب متطابقة وتطلب رابط وسائط قصير الصلاحية من الخادم", () => {
  const teacherUi = readFileSync("teacher-classrooms.js", "utf8");
  const webUi = readFileSync("www/teacher-classrooms.js", "utf8");
  assert.equal(teacherUi, webUi);
  assert.match(teacherUi, /getTeacherClassroomMediaUrl/);
  assert.doesNotMatch(teacherUi, /getDownloadURL\(\)/);
});
