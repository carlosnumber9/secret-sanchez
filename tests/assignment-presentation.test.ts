import assert from "node:assert/strict";
import test from "node:test";
import { assignmentKindLabel, toggleAssignmentVisibility } from "../src/lib/assignment-presentation";

test("assignment labels distinguish adult and infant gifts", () => {
  assert.equal(assignmentKindLabel("adult"), "adulto");
  assert.equal(assignmentKindLabel("baby"), "infantil");
});

test("assignment visibility toggles locally without mutating prior state", () => {
  const hidden = new Set<string>();
  const shown = toggleAssignmentVisibility(hidden, "assignment-1");
  assert.equal(hidden.has("assignment-1"), false);
  assert.equal(shown.has("assignment-1"), true);

  const hiddenAgain = toggleAssignmentVisibility(shown, "assignment-1");
  assert.equal(shown.has("assignment-1"), true);
  assert.equal(hiddenAgain.has("assignment-1"), false);
});
