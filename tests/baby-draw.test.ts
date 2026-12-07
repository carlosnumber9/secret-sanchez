import assert from "node:assert/strict";
import test from "node:test";
import { generateBabyAssignments } from "../src/services/draw/generateBabyAssignments";

test("six synthetic babies receive twelve gifts in the five-unit household distribution", () => {
  const babies: Array<{ id: string; familyIslandId: string }> = [3, 0, 0, 2, 1].flatMap((count, unitIndex) =>
    Array.from({ length: count }, (_, personIndex) => ({
      id: `baby-${unitIndex}-${personIndex}`,
      familyIslandId: `unit-${unitIndex}`
    }))
  );
  const givers: Array<{ id: string; familyIslandId: string }> = [3, 2, 2, 3, 2].flatMap((count, unitIndex) =>
    Array.from({ length: count }, (_, personIndex) => ({
      id: `adult-${unitIndex}-${personIndex}`,
      familyIslandId: `unit-${unitIndex}`
    }))
  );
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = generateBabyAssignments(babies, givers);
    assert.equal(result.ok, true);
    if (!result.ok) continue;
    assert.equal(result.assignments.length, 12);
    assert.equal(new Set(result.assignments.map(({ giverId }) => giverId)).size, 12);
    for (const baby of babies) {
      const received: Array<{ giverId: string; receiverId: string }> = result.assignments.filter((assignment) => assignment.receiverId === baby.id);
      assert.equal(received.length, 2);
      const giverIslands: string[] = received.map(({ giverId }) => givers.find(({ id }) => id === giverId)!.familyIslandId);
      assert.equal(new Set(giverIslands).size, 2);
      assert.ok(giverIslands.every((islandId: string) => islandId !== baby.familyIslandId));
    }
  }
});

test("baby assignment rejects a selected-adult count that differs from twice the active babies", () => {
  const result = generateBabyAssignments(
    [{ id: "baby-a", familyIslandId: "only" }],
    [{ id: "adult-a", familyIslandId: "elsewhere" }]
  );
  assert.equal(result.ok, false);
  assert.equal(generateBabyAssignments(
    [{ id: "baby-a", familyIslandId: "home" }],
    ["north-a", "north-b", "south-a"].map((id) => ({ id, familyIslandId: id.startsWith("north") ? "north" : "south" }))
  ).ok, false);
});

test("three babies in one unit can receive from two other units when each contributes three adults", () => {
  const babies = ["baby-a", "baby-b", "baby-c"].map((id) => ({ id, familyIslandId: "home" }));
  const givers = ["north", "south"].flatMap((familyIslandId) =>
    Array.from({ length: 3 }, (_, index) => ({ id: `${familyIslandId}-${index}`, familyIslandId }))
  );
  const result = generateBabyAssignments(babies, givers);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.assignments.length, 6);
  for (const baby of babies) {
    const giverUnits: string[] = result.assignments.filter((assignment) => assignment.receiverId === baby.id)
      .map((assignment) => givers.find((giver) => giver.id === assignment.giverId)!.familyIslandId);
    assert.deepEqual(new Set(giverUnits), new Set(["north", "south"]));
  }
});

test("baby assignment rejects three babies when only one outside unit can give", () => {
  const babies = ["baby-a", "baby-b", "baby-c"].map((id) => ({ id, familyIslandId: "home" }));
  const givers = Array.from({ length: 6 }, (_, index) => ({ id: `adult-${index}`, familyIslandId: "north" }));
  assert.equal(generateBabyAssignments(babies, givers).ok, false);
});
