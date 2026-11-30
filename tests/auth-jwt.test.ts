import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { verifySession } from "../src/services/auth/verifySession";

test("the SDK verifies signatures, rejects tampering and expiry, and reuses JWKS across clients", async () => {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const kid = crypto.randomUUID();
  const jwk = { ...await crypto.subtle.exportKey("jwk", keys.publicKey), alg: "ES256", kid };
  const issuer = `https://${crypto.randomUUID()}.example.invalid/auth/v1`;
  const subject = crypto.randomUUID();
  let requests = 0;
  const client = () => createClient(issuer.replace("/auth/v1", ""), "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input) => {
      assert.equal(String(input), `${issuer}/.well-known/jwks.json`);
      requests++;
      return Response.json({ keys: [jwk] });
    } }
  });
  const header = Buffer.from(JSON.stringify({ alg: "ES256", typ: "JWT", kid })).toString("base64url");
  async function token(exp: number) {
    const payload = Buffer.from(JSON.stringify({ sub: subject, iss: issuer, aud: "authenticated", exp })).toString("base64url");
    const content = `${header}.${payload}`;
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, new TextEncoder().encode(content));
    return `${content}.${Buffer.from(signature).toString("base64url")}`;
  }
  const valid = await token(Math.floor(Date.now() / 1000) + 300);
  const session = (sdk: ReturnType<typeof client>, jwt: string) => ({
    getClaims: () => sdk.auth.getClaims(jwt),
    async getUser() { throw new Error("A locally verified read must not request the user"); }
  });
  assert.equal((await verifySession(session(client(), valid), "GET")).data.user?.id, subject);
  assert.equal((await verifySession(session(client(), valid), "HEAD")).data.user?.id, subject);
  assert.equal(requests, 1);
  const forgedPayload = Buffer.from(JSON.stringify({ sub: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 300 })).toString("base64url");
  assert.equal((await verifySession(session(client(), `${header}.${forgedPayload}.${valid.split(".")[2]}`), "GET")).data.user, null);
  assert.equal((await verifySession(session(client(), await token(Math.floor(Date.now() / 1000) - 60)), "GET")).data.user, null);
});
