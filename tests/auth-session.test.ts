import assert from "node:assert/strict";
import test from "node:test";
import { verifySession } from "../src/services/auth/verifySession";

const id = "10000000-0000-4000-8000-000000000001";

test("reads use verified claims while every mutation checks the remote user", async () => {
  const calls: string[] = [];
  const auth = {
    async getClaims() { calls.push("claims"); return { data: { claims: { sub: id, email: "safe@example.invalid" } }, error: null }; },
    async getUser() { calls.push("user"); return { data: { user: { id } }, error: null }; }
  };
  for (const method of ["GET", "HEAD"]) assert.equal((await verifySession(auth, method)).data.user?.id, id);
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) await verifySession(auth, method);
  assert.deepEqual(calls, ["claims", "claims", "user", "user", "user", "user", "user"]);
});

test("missing, rejected or malformed verified claims never authenticate", async () => {
  for (const data of [null, { claims: {} }, { claims: { sub: "forged" } }]) {
    const auth = {
      async getClaims() { return { data, error: null }; },
      async getUser() { throw new Error("Unexpected fallback"); }
    };
    assert.equal((await verifySession(auth, "GET")).data.user, null);
  }
  const error = { status: 401, name: "AuthApiError" };
  assert.equal((await verifySession({
    async getClaims() { return { data: { claims: { sub: id } }, error }; },
    async getUser() { throw new Error("Unexpected fallback"); }
  }, "GET")).data.user, null);
});
