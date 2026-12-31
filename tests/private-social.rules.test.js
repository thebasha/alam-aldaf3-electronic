import test, { before, after } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc } from "firebase/firestore";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-alam-aldaf3-electronic",
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

test("social accounts, imported posts, and messages are readable only by their owner", async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "privateSocialAccounts/user-a/accounts/fb"), { provider: "facebook", status: "connected" });
    await setDoc(doc(db, "privateSocialPosts/user-a/posts/post-1"), { provider: "facebook", text: "private post" });
    await setDoc(doc(db, "privateSocialMessages/user-a/threads/thread-1/messages/message-1"), { text: "private message" });
    await setDoc(doc(db, "privateSocialTokens/user-a/providers/facebook"), { accessToken: "server-only-secret" });
  });

  const owner = env.authenticatedContext("user-a").firestore();
  const other = env.authenticatedContext("user-b").firestore();
  const admin = env.authenticatedContext("admin-a", { admin: true }).firestore();
  const guest = env.unauthenticatedContext().firestore();

  for (const path of [
    "privateSocialAccounts/user-a/accounts/fb",
    "privateSocialPosts/user-a/posts/post-1",
    "privateSocialMessages/user-a/threads/thread-1/messages/message-1"
  ]) {
    if (path.startsWith("privateSocialPosts/")) {
      await assertFails(getDoc(doc(owner, path)));
    } else {
      await assertSucceeds(getDoc(doc(owner, path)));
    }
    await assertFails(getDoc(doc(other, path)));
    await assertFails(getDoc(doc(admin, path)));
    await assertFails(getDoc(doc(guest, path)));
    await assertFails(setDoc(doc(owner, path), { text: "client tampering" }));
    await assertFails(setDoc(doc(admin, path), { text: "admin tampering" }));
  }

  await assertSucceeds(getDocs(collection(owner, "privateSocialAccounts/user-a/accounts")));
  await assertFails(getDocs(collection(other, "privateSocialAccounts/user-a/accounts")));
  await assertFails(getDocs(collection(owner, "privateSocialPosts/user-a/posts")));
  await assertFails(getDoc(doc(owner, "privateSocialTokens/user-a/providers/facebook")));
  await assertFails(getDoc(doc(admin, "privateSocialTokens/user-a/providers/facebook")));
  await assertFails(getDoc(doc(other, "privateSocialTokens/user-a/providers/facebook")));
});