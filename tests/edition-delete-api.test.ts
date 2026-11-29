import assert from "node:assert/strict";
import test from "node:test";
import type { APIRoute } from "astro";
import { createEditionDeleteHandler } from "../src/pages/api/admin/editions/[id]";
import { AppError } from "../src/lib/errors";

const editionId = "00000000-0000-4000-8000-000000000001";

function context(body: unknown, id = editionId) {
  return {
    locals: { admin: { id: "verified-admin" } },
    params: { id },
    request: new Request(`https://app.example.invalid/api/admin/editions/${id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    })
  } as unknown as Parameters<APIRoute>[0];
}

test("edition deletion validates the ID and explicit confirmation before writing", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  const handler = createEditionDeleteHandler(async () => { throw new Error("Must not delete"); });
  for (const body of [null, {}, { confirmation: false }, { confirmation: "true" }, { confirmation: true, familyId: editionId }]) {
    assert.equal((await handler(context(body)) as Response).status, 400);
  }
  assert.equal((await handler(context({ confirmation: true }, "invalid")) as Response).status, 400);
  const malformed = context(null);
  malformed.request = new Request(malformed.request.url, { method: "DELETE", body: "{" });
  assert.equal((await handler(malformed) as Response).status, 400);
});

test("edition deletion passes the verified administrator and returns only the deleted ID", async () => {
  let received: unknown;
  const handler = createEditionDeleteHandler(async (...args) => {
    received = args;
    return { deletedEditionId: editionId };
  });
  const response = await handler(context({ confirmation: true })) as Response;
  assert.equal(response.status, 200);
  assert.deepEqual(received, ["verified-admin", editionId, true]);
  assert.deepEqual(await response.json(), { ok: true, data: { deletedEditionId: editionId } });
});

test("edition deletion preserves not-found authorization outcomes", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  const handler = createEditionDeleteHandler(async () => {
    throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
  });
  const response = await handler(context({ confirmation: true })) as Response;
  assert.equal(response.status, 404);
  assert.equal((await response.json()).code, "EDITION_NOT_FOUND");
});
