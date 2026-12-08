import assert from "node:assert/strict";
import test from "node:test";
import { assignmentKindLabel, toggleAssignmentVisibility } from "../src/lib/assignment-presentation";

test("assignment labels only differentiate gifts for babies", () => {
  assert.equal(assignmentKindLabel("adult"), "Regalo");
  assert.equal(assignmentKindLabel("baby"), "Regalo para bebé");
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
