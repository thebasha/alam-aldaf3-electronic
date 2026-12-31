import test, { before, after } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { ref, uploadBytes, getBytes, deleteObject } from "firebase/storage";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-kulshi-private-social-storage",
    storage: { rules: readFileSync("storage.rules", "utf8") }
  });
});
after(async () => { await env?.cleanup(); });

test("private social media is accessible only to its owner, never to other users or admins", async () => {
  await env.clearStorage();
  const owner = env.authenticatedContext("owner-a").storage();
  const other = env.authenticatedContext("owner-b").storage();
  const admin = env.authenticatedContext("admin-a", { admin: true }).storage();
  const path = "private-social/owner-a/post-image.png";
  const bytes = new Uint8Array([137, 80, 78, 71]);

  await assertSucceeds(uploadBytes(ref(owner, path), bytes, { contentType: "image/png" }));
  await assertSucceeds(getBytes(ref(owner, path)));
  await assertFails(getBytes(ref(other, path)));
  await assertFails(getBytes(ref(admin, path)));
  await assertSucceeds(deleteObject(ref(owner, path)));
  await assertFails(uploadBytes(ref(other, "private-social/owner-a/other.png"), bytes, { contentType: "image/png" }));
});