import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, runTransaction, serverTimestamp, Timestamp, writeBatch } from "firebase/firestore";

const projectId = "demo-alam-product-order-guard";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users/buyer-uid-001"), {
      uid: "buyer-uid-001",
      accountType: "consumer",
      accountStatus: "active"
    });
    await setDoc(doc(ctx.firestore(), "users/consumer-publisher"), {
      uid: "consumer-publisher", accountType: "consumer", accountStatus: "active"
    });
    await setDoc(doc(ctx.firestore(), "users/trader-without-subscription"), {
      uid: "trader-without-subscription", accountType: "trader", accountStatus: "active"
    });
    await setDoc(doc(ctx.firestore(), "users/trader-with-subscription"), {
      uid: "trader-with-subscription", accountType: "trader", accountStatus: "active"
    });
    await setDoc(doc(ctx.firestore(), "appSettings/traderSubscriptions"), { enabled: true });
    await setDoc(doc(ctx.firestore(), "subscriptions/trader-with-subscription"), {
      uid: "trader-with-subscription", role: "trader", status: "active",
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 86400000))
    });
    await setDoc(doc(ctx.firestore(), "listings/listing-001"), {
      ownerUid: "seller-uid-001",
      sellerRole: "office",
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

async function atomicPurchase(db, orderId, order) {
  const listingRef = doc(db, "listings/listing-001");
  const orderRef = doc(db, "productOrders/" + orderId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(listingRef);
    const listing = snap.data();
    const remaining = listing.quantity - order.quantity;
    tx.update(listingRef, {
      quantity: remaining,
      status: remaining === 0 ? "sold_out" : "approved",
      updatedAt: serverTimestamp(),
      lastOrderId: orderId,
      lastOrderQuantity: order.quantity
    });
    tx.set(orderRef, order);
  });
}

test("الطلب وخصم المخزون ينجحان معاً داخل معاملة ذرّية", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  await assertSucceeds(atomicPurchase(db, "order-valid-001", validOrder()));
});

test("لا يمكن إنشاء طلب دون خصم الكمية من المخزون في المعاملة نفسها", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  await assertFails(setDoc(doc(db, "productOrders/order-without-stock"), validOrder()));
});

test("المستخدم العادي بلا مطالبة admin لا يستطيع تغيير إعدادات المنصة", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  await assertFails(setDoc(doc(db, "appSettings/platformControls"), {
    publishingEnabled: false
  }));
});

test("لا يمكن تزوير سعر المنتج أو إجمالي سطر الطلب", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  const forged = validOrder({
    unitPriceIQD: 1,
    totalIQD: 1,
    totalWithDeliveryIQD: 2501,
    receiptItems: [{
      listingId: "listing-001", productTitle: "منتج اختبار",
      unitPriceIQD: 1, quantity: 1, totalIQD: 1,
      deliveryFeeIQD: 2500, sellerUid: "seller-uid-001",
      sellerGovernorate: "بغداد"
    }],
    itemsSubtotalIQD: 1,
    grandTotalIQD: 2501
  });
  await assertFails(atomicPurchase(db, "order-forged-price", forged));
});

test("لا يمكن تزوير إجمالي الفاتورة المخزّن", async () => {
  const db = env.authenticatedContext("buyer-uid-001").firestore();
  await assertFails(atomicPurchase(db, "order-forged-total", validOrder({
    grandTotalIQD: 999999
  })));
});


function validListing(overrides = {}) {
  return {
    ownerUid: "trader-with-subscription",
    sellerName: "متجر اختبار",
    sellerUsername: "test_store",
    sellerRole: "trader",
    priceKind: "wholesale",
    section: "phones",
    category: "هواتف",
    title: "هاتف تجريبي",
    description: "وصف اختبار",
    priceIQD: 100000,
    quantity: 3,
    city: "بغداد",
    contact: "07700000000",
    imagePaths: [],
    imageData: "",
    location: null,
    status: "approved",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides
  };
}

test("المستهلك يستطيع نشر إعلان مجاني واحد خلال 24 ساعة فقط", async () => {
  const db = env.authenticatedContext("consumer-publisher").firestore();
  await assertFails(setDoc(doc(db, "listings/consumer-without-quota"), validListing({
    ownerUid: "consumer-publisher", sellerRole: "consumer", priceKind: "retail"
  })));
  const first = writeBatch(db);
  first.set(doc(db, "listings/consumer-first-free"), validListing({
    ownerUid: "consumer-publisher", sellerRole: "consumer", priceKind: "retail"
  }));
  first.set(doc(db, "dailyListingUsage/consumer-publisher"), {
    uid: "consumer-publisher", lastPostAt: serverTimestamp(),
    lastListingId: "consumer-first-free", updatedAt: serverTimestamp()
  });
  await assertSucceeds(first.commit());

  const second = writeBatch(db);
  second.set(doc(db, "listings/consumer-second-free"), validListing({
    ownerUid: "consumer-publisher", sellerRole: "consumer", priceKind: "retail"
  }));
  second.set(doc(db, "dailyListingUsage/consumer-publisher"), {
    uid: "consumer-publisher", lastPostAt: serverTimestamp(),
    lastListingId: "consumer-second-free", updatedAt: serverTimestamp()
  }, { merge: true });
  await assertFails(second.commit());
});

test("التاجر دون اشتراك يستطيع استخدام إعلان مجاني واحد فقط", async () => {
  const db = env.authenticatedContext("trader-without-subscription").firestore();
  await assertFails(setDoc(doc(db, "listings/trader-no-subscription"), validListing({
    ownerUid: "trader-without-subscription"
  })));
  const batch = writeBatch(db);
  batch.set(doc(db, "listings/trader-first-free"), validListing({
    ownerUid: "trader-without-subscription"
  }));
  batch.set(doc(db, "dailyListingUsage/trader-without-subscription"), {
    uid: "trader-without-subscription", lastPostAt: serverTimestamp(),
    lastListingId: "trader-first-free", updatedAt: serverTimestamp()
  });
  await assertSucceeds(batch.commit());
});

test("التاجر ذو الاشتراك الفعال يستطيع نشر منتج", async () => {
  const db = env.authenticatedContext("trader-with-subscription").firestore();
  await assertSucceeds(setDoc(doc(db, "listings/trader-active-subscription"), validListing()));
});


test("يمكن إنشاء حساب دون تحديد نوع الحساب أثناء التسجيل", async () => {
  const db = env.authenticatedContext("signup-without-role").firestore();
  await assertSucceeds(setDoc(doc(db, "users/signup-without-role"), {
    uid: "signup-without-role",
    displayName: "مستخدم جديد",
    email: "new-user@example.com",
    verificationMethod: "none",
    phoneVerified: false,
    emailVerified: false,
    capabilities: ["request", "purchase", "delivery"],
    createdAt: serverTimestamp()
  }));
});

test("لا يمكن تزوير سجل الحصة اليومية دون إنشاء إعلان مطابق في الدفعة نفسها", async () => {
  const db = env.authenticatedContext("consumer-publisher").firestore();
  await assertFails(setDoc(doc(db, "dailyListingUsage/consumer-publisher"), {
    uid: "consumer-publisher", lastPostAt: serverTimestamp(),
    lastListingId: "missing-listing", updatedAt: serverTimestamp()
  }));
});
