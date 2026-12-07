import assert from "node:assert/strict";
import test from "node:test";
import { editionCreateSchema, editionUpdateSchema } from "../src/lib/edition-contract";

test("edition creation accepts only family and name", () => {
  assert.deepEqual(editionCreateSchema.parse({ familyId: "00000000-0000-4000-8000-000000000001", name: "Reyes" }), {
    familyId: "00000000-0000-4000-8000-000000000001",
    name: "Reyes"
  });
  for (const obsolete of [{ year: 2026 }, { kind: "test" }]) {
    assert.throws(() => editionCreateSchema.parse({ familyId: "00000000-0000-4000-8000-000000000001", name: "Reyes", ...obsolete }));
  }
});

test("edition updates accept only a name", () => {
  assert.deepEqual(editionUpdateSchema.parse({ name: "Otra edición" }), { name: "Otra edición" });
  for (const obsolete of [{ year: 2026 }, { kind: "final" }]) {
    assert.throws(() => editionUpdateSchema.parse(obsolete));
  }
});
