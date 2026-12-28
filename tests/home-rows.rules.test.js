import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";

const projectId = "demo-kulshi-home-row-preferences";
const categoryKeys = ["doctors","education","commerce","offices","taxi","sports","restaurants","announcements","electronics","vehicles","realestate","solar","cosmetics","construction"];
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});

after(async () => { await env?.cleanup(); });

async function seedUser(uid) {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users", uid), {
      uid,
      displayName: "مستخدم اختبار",
      accountType: "consumer",
      requestedRole: "consumer"
    });
  });
}

test("المستخدم يحفظ ترتيب الصفوف والفروع في ملفه فقط", async () => {
  await env.clearFirestore();
  await seedUser("layout-owner");
  const db = env.authenticatedContext("layout-owner").firestore();
  const subcategoryOrder = {
    doctors: ["صيدليات","أطباء"],
    commerce: ["ملابس","هواتف","مواد غذائية"]
  };
  await assertSucceeds(updateDoc(doc(db, "users", "layout-owner"), {
    homeCategoryOrder: categoryKeys,
    homeSubcategoryOrder: subcategoryOrder,
    updatedAt: serverTimestamp()
  }));
});

test("لا يستطيع المستخدم تعديل ترتيب حساب مستخدم آخر", async () => {
  await env.clearFirestore();
  await seedUser("layout-owner");
  await seedUser("layout-other");
  const db = env.authenticatedContext("layout-other").firestore();
  await assertFails(updateDoc(doc(db, "users", "layout-owner"), {
    homeSubcategoryOrder: { doctors: ["صيدليات"] },
    updatedAt: serverTimestamp()
  }));
});

test("ترفض القواعد مفاتيح أقسام فرعية غير معتمدة", async () => {
  await env.clearFirestore();
  await seedUser("layout-owner");
  const db = env.authenticatedContext("layout-owner").firestore();
  await assertFails(updateDoc(doc(db, "users", "layout-owner"), {
    homeSubcategoryOrder: { unknownSection: ["عنصر"] },
    updatedAt: serverTimestamp()
  }));
});
