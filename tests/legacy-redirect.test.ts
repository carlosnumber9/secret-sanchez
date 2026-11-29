import assert from "node:assert/strict";
import test from "node:test";
import { legacyPageRedirect } from "../src/lib/legacy-redirect";

test("legacy read routes redirect without loading data and never redirect mutations", () => {
  for (const path of ["/inicio", "/sorteo", "/envios", "/ediciones"]) {
    assert.equal(legacyPageRedirect(path, "GET"), "/");
    assert.equal(legacyPageRedirect(path, "HEAD"), "/");
    assert.equal(legacyPageRedirect(path, "POST"), undefined);
  }
  assert.equal(legacyPageRedirect("/ediciones/nueva", "GET"), "/?crear-edicion=1");
  for (const path of ["/", "/ediciones/secret", "/api/admin/editions", "//example.invalid"]) assert.equal(legacyPageRedirect(path, "GET"), undefined);
});
