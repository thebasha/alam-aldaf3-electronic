import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";

const projectId = "demo-alam-product-order-guard";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "listings/listing-001"), {
      ownerUid: "seller-uid-001",
      title: "منتج اختبار",
      priceIQD: 2000,
      quantity: 5,
      status: "approved"
    });
  });
});

after(async () => { await env?.cleanup(); });

function validOrder(overrides = {}) {
  const line = {
    listingId: "listing-001",
    productTitle: "منتج اختبار",
    unitPriceIQD: 2000,
    quantity: 1,
    totalIQD: 2000,
    deliveryFeeIQD: 2500,
    sellerUid: "seller-uid-001",
    sellerGovernorate: "بغداد"
  };
  return {
    buyerUid: "buyer-uid-001",
    buyerName: "مشتري اختبار",
    sellerUid: "seller-uid-001",
    listingId: "listing-001",
    productTitle: "منتج اختبار",
    unitPriceIQD: 2000,
    quantity: 1,
    totalIQD: 2000,
    deliveryFeeIQD: 2500,
    totalWithDeliveryIQD: 4500,
    orderGroupId: "group-0000000000000001",
    receiptItems: [line],
    itemsSubtotalIQD: 2000,
    deliveryTotalIQD: 2500,
    grandTotalIQD: 4500,
    sellerGovernorate: "بغداد",
    buyerGovernorate: "بغداد",
    buyerContact: "07700000000",
    note: "طلب اختبار",
    deliveryGovernorate: "بغداد",
    deliveryDistrict: "الكرخ",
    deliveryArea: "منطقة اختبار",
    deliveryAddress: "منطقة اختبار",
    deliveryLocation: null,
    deliveryStatus: "pending",
    status: "awaiting_delivery",
    paymentStatus: "unpaid",
    paymentMethod: "cash_on_delivery",
    createdAt: serverTimestamp(),
    ...overrides
  };
}

test("المشتري ينشئ طلباً بسعر وكمية مطابقين لإعلان البائع", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  await assertSucceeds(setDoc(doc(db, "productOrders/order-valid-001"), validOrder()));
});

test("لا يمكن تزوير سعر المنتج أو إجمالي سطر الطلب", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  await assertFails(setDoc(doc(db, "productOrders/order-forged-price"), validOrder({
    unitPriceIQD: 1,
    totalIQD: 1,
    totalWithDeliveryIQD: 2501
  })));
});

test("المشتري لا يستطيع تغيير حالة الطلب أو حالة الدفع بعد إنشائه", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  await assertFails(updateDoc(doc(db, "productOrders/order-existing-001"), {
    status: "confirmed",
    paymentStatus: "confirmed"
  }));
});
