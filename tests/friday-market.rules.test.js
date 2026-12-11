import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, deleteDoc, collection, addDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, getBytes } from "firebase/storage";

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

test("سوق الجمعة: اختبار حساب بائع وحساب متصفح منفصلين", async (t) => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "appSettings/fridayMarket"), { enabled: true });
  });

  const seller = env.authenticatedContext("seller-001").firestore();
  const buyer = env.authenticatedContext("buyer-002").firestore();
  const postRef = doc(seller, "feedPosts/post-from-seller");

  await t.test("البائع ينشر منشوراً نصياً صالحاً", async () => {
    await assertSucceeds(setDoc(postRef, {
      ownerUid: "seller-001",
      ownerName: "بائع تجريبي",
      ownerPhoto: "",
      kind: "post",
      caption: "اختبار سوق الجمعة بين حسابين",
      mediaPath: "",
      mediaUrl: "",
      mediaType: "",
      status: "active",
      createdAt: serverTimestamp()
    }));
  });

  await t.test("الحساب الثاني يستطيع مشاهدة المنشور", async () => {
    const snap = await assertSucceeds(getDoc(doc(buyer, "feedPosts/post-from-seller")));
    assert.equal(snap.exists(), true);
    assert.equal(snap.data().ownerUid, "seller-001");
  });

  await t.test("الحساب الثاني لا يستطيع حذف منشور البائع، والبائع يستطيع حذفه", async () => {
    await assertFails(deleteDoc(doc(buyer, "feedPosts/post-from-seller")));
    await assertSucceeds(deleteDoc(postRef));
  });

  await t.test("الإعجاب والتعليق مسموحان للحساب الثاني ضمن حدود القواعد", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "feedPosts/post-for-social-tests"), {
        ownerUid: "seller-001", ownerName: "بائع تجريبي", ownerPhoto: "",
        kind: "post", caption: "منشور اختبار", mediaPath: "", mediaUrl: "",
        mediaType: "", status: "active", createdAt: serverTimestamp()
      });
    });
    const post = doc(buyer, "feedPosts/post-for-social-tests");
    await assertSucceeds(setDoc(doc(post, "likes/buyer-002"), {
      uid: "buyer-002", createdAt: serverTimestamp()
    }));
    await assertFails(setDoc(doc(post, "likes/someone-else"), {
      uid: "someone-else", createdAt: serverTimestamp()
    }));
    await assertSucceeds(addDoc(collection(post, "comments"), {
      uid: "buyer-002", userName: "مشتري تجريبي",
      text: "هل المنتج متوفر؟", createdAt: serverTimestamp()
    }));
    await assertFails(addDoc(collection(post, "comments"), {
      uid: "buyer-002", userName: "مشتري تجريبي",
      text: "افتح https://example.com", createdAt: serverTimestamp()
    }));
  });

  await t.test("رفع الوسائط: صاحب المسار فقط يرفع، والمشترك المسجل يستطيع العرض", async () => {
    const sellerStorage = env.authenticatedContext("seller-001").storage();
    const buyerStorage = env.authenticatedContext("buyer-002").storage();
    const bytes = new Uint8Array([137, 80, 78, 71]);
    await assertSucceeds(uploadBytes(ref(sellerStorage, "market-media/seller-001/test.png"), bytes, { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(buyerStorage, "market-media/seller-001/not-owned.png"), bytes, { contentType: "image/png" }));
    await assertSucceeds(getBytes(ref(buyerStorage, "market-media/seller-001/test.png")));
  });

  await t.test("إيقاف السوق يمنع المستخدم العادي من القراءة والنشر", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "appSettings/fridayMarket"), { enabled: false });
    });
    await assertFails(getDoc(doc(buyer, "feedPosts/post-for-social-tests")));
    await assertFails(setDoc(doc(buyer, "feedPosts/blocked-post"), {
      ownerUid: "buyer-002", ownerName: "مشتري تجريبي", ownerPhoto: "",
      kind: "post", caption: "يجب رفض هذا المنشور", mediaPath: "", mediaUrl: "",
      mediaType: "", status: "active", createdAt: serverTimestamp()
    }));
  });
});


test("سوق الجمعة: المحادثة الخاصة والوسائط متاحة لطرفيها فقط", async () => {
  // Isolate the cross-service Storage/Firestore check from other test files,
  // which use separate emulator environments and clear their own project data.
  const privateEnv = await initializeTestEnvironment({
    projectId: "demo-alam-friday-private-chat",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
    storage: { rules: readFileSync("storage.rules", "utf8") }
  });
  try {
    await privateEnv.clearFirestore();
    await privateEnv.clearStorage();
    const alice = privateEnv.authenticatedContext("private-alice").firestore();
    const bob = privateEnv.authenticatedContext("private-bob").firestore();
    const mallory = privateEnv.authenticatedContext("private-outsider").firestore();
    const chatId = "private-alice__private-bob";
    const parent = doc(alice, "marketDirectChats", chatId);
    await assertSucceeds(setDoc(parent, {
      members: ["private-alice", "private-bob"],
      createdBy: "private-alice",
      createdAt: serverTimestamp()
    }));
    await assertSucceeds(getDoc(doc(bob, "marketDirectChats", chatId)));
    await assertFails(getDoc(doc(mallory, "marketDirectChats", chatId)));
    const message = {
      uid: "private-alice", userName: "أليس", text: "رسالة خاصة",
      mediaPath: "", mediaUrl: "", mediaType: "", createdAt: serverTimestamp()
    };
    await assertSucceeds(addDoc(collection(parent, "messages"), message));
    const outsider = doc(mallory, "marketDirectChats", chatId, "messages", "private-message");
    await assertFails(getDoc(outsider));
    const aliceStorage = privateEnv.authenticatedContext("private-alice").storage();
    const bobStorage = privateEnv.authenticatedContext("private-bob").storage();
    const outsiderStorage = privateEnv.authenticatedContext("private-outsider").storage();
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const mediaPath = "market-direct-media/" + chatId + "/private-alice/private.png";
    await assertSucceeds(uploadBytes(ref(aliceStorage, mediaPath), bytes, { contentType: "image/png" }));
    await assertSucceeds(getBytes(ref(bobStorage, mediaPath)));
    await assertFails(getBytes(ref(outsiderStorage, mediaPath)));
  } finally {
    await privateEnv.cleanup();
  }
});
