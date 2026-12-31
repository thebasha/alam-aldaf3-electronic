import test, { before, after } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";

const projectId = "demo-alam-trader-category-guard";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users/solar-trader"), {
      uid: "solar-trader", accountType: "trader",
      businessActivity: "الطاقة الشمسية والكهربائيات", accountStatus: "active"
    });
    await setDoc(doc(ctx.firestore(), "users/cosmetics-trader"), {
      uid: "cosmetics-trader", accountType: "trader",
      businessActivity: "مستحضرات التجميل", accountStatus: "active"
    });
    await setDoc(doc(ctx.firestore(), "users/food-trader"), {
      uid: "food-trader", accountType: "trader",
      businessActivity: "مواد غذائية", accountStatus: "active"
    });
  });
});

after(async () => { await env?.cleanup(); });

function listing(ownerUid, section) {
  return {
    ownerUid, sellerName: "متجر اختبار", sellerUsername: "",
    sellerRole: "trader", priceKind: "wholesale",
    section, category: section, title: "منتج اختبار", description: "",
    priceIQD: 1000, quantity: 1, city: "", contact: "",
    imagePaths: [], imageData: "", location: null, status: "approved",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  };
}

test("تاجر الطاقة الشمسية والكهربائيات ينشر في القسمين المختصين فقط", async () => {
  const db = env.authenticatedContext("solar-trader").firestore();
  await assertSucceeds(setDoc(doc(db, "listings/solar-ok"), listing("solar-trader", "solar_energy")));
  await assertSucceeds(setDoc(doc(db, "listings/electrical-ok"), listing("solar-trader", "electrical")));
  await assertFails(setDoc(doc(db, "listings/cosmetics-blocked"), listing("solar-trader", "cosmetics")));
  await assertFails(setDoc(doc(db, "listings/category-mismatch"), { ...listing("solar-trader", "electrical"), category: "cosmetics" }));
});

test("تاجر مستحضرات التجميل لا ينشر في قسم الطاقة أو الكهربائيات", async () => {
  const db = env.authenticatedContext("cosmetics-trader").firestore();
  await assertSucceeds(setDoc(doc(db, "listings/cosmetics-ok"), listing("cosmetics-trader", "cosmetics")));
  await assertFails(setDoc(doc(db, "listings/solar-blocked"), listing("cosmetics-trader", "solar_energy")));
  await assertFails(setDoc(doc(db, "listings/electrical-blocked"), listing("cosmetics-trader", "electrical")));
});

test("اختصاص المواد الغذائية لا يسمح بالنشر في الكوزمتك", async () => {
  const db = env.authenticatedContext("food-trader").firestore();
  await assertSucceeds(setDoc(doc(db, "listings/food-ok"), listing("food-trader", "food")));
  await assertFails(setDoc(doc(db, "listings/cosmetics-blocked"), listing("food-trader", "cosmetics")));
});
