import assert from "node:assert/strict";
import test from "node:test";
import { createRevealMemory } from "../src/lib/reveal-memory";
import { navigateWithRevealLifecycle } from "../src/lib/view-navigation";

test("reveal tokens survive same-session history without changing serialized state", () => {
  const memory = createRevealMemory();
  const state = { index: 4, scrollX: 0, scrollY: 0 };
  assert.equal(memory.consume(state.index, "#synthetic-first"), "synthetic-first");
  assert.equal(memory.consume(9, "#synthetic-second"), "synthetic-second");
  assert.equal(memory.consume(4, ""), "synthetic-first");
  assert.equal(memory.consume(9, ""), "synthetic-second");
  assert.equal(JSON.stringify(state), '{"index":4,"scrollX":0,"scrollY":0}');
  assert.equal(memory.consume(5, ""), "");
});

test("same-page fragment navigation notifies the mounted reveal only after the router updates the URL", async () => {
  const phases: string[] = [];
  const from = new URL("https://example.test/r");
  const to = new URL("https://example.test/r#synthetic-new-token");
  await navigateWithRevealLifecycle(from, to,
    async () => { phases.push("navigated"); },
    () => { phases.push("prepare"); }
  );
  assert.deepEqual(phases, ["navigated", "prepare"]);
  phases.length = 0;
  await navigateWithRevealLifecycle(new URL("https://example.test/familia"), to,
    async () => { phases.push("navigated"); },
    () => { phases.push("prepare"); }
  );
  assert.deepEqual(phases, ["navigated"]);
});

test("a new fragment replaces the current entry and rejected tokens can be forgotten", () => {
  const memory = createRevealMemory();
  memory.consume(1, "#synthetic-first");
  assert.equal(memory.consume(1, "#synthetic-replacement"), "synthetic-replacement");
  memory.forget(1);
  assert.equal(memory.consume(1, ""), "");
});

test("truncated history cannot revive a previous branch token and logout clears everything", () => {
  const memory = createRevealMemory();
  memory.consume(1, "#synthetic-first");
  memory.consume(3, "#synthetic-second");
  memory.pruneAfter(1);
  assert.equal(memory.consume(3, ""), "");
  assert.equal(memory.consume(1, ""), "synthetic-first");
  memory.clear();
  assert.equal(memory.consume(1, ""), "");
  assert.equal(memory.consume(undefined, "#synthetic-transient"), "synthetic-transient");
  assert.equal(memory.consume(undefined, ""), "");
});
