import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { prepareViewNavigation } from "../src/lib/view-navigation";

test("the installed Astro preparation event preserves its event and receiver through a zero-argument loader adapter", async () => {
  const source = await readFile(new URL("../node_modules/astro/dist/transitions/events.js", import.meta.url), "utf8");
  const isolated = source.replace(
    'import { swap } from "./swap-functions.js";',
    'const swap = () => { throw new Error("Unexpected swap in preparation test"); };'
  );
  assert.notEqual(isolated, source);
  const { TransitionBeforePreparationEvent } = await import(`data:text/javascript;base64,${Buffer.from(isolated).toString("base64")}`);
  const phases: string[] = [];
  let received: unknown;
  let receiver: unknown;
  const event = new TransitionBeforePreparationEvent(
    new URL("https://example.test/"), new URL("https://example.test/familia"),
    "forward", "push", undefined, undefined, {}, new AbortController().signal, undefined,
    async function (this: unknown, preparationEvent: { to: URL }) {
      received = preparationEvent;
      receiver = this;
      assert.equal(preparationEvent.to.pathname, "/familia");
      phases.push("loaded");
    }
  );
  const loader = event.loader;
  event.loader = () => prepareViewNavigation({
    load: loader,
    ready: () => { phases.push("ready"); },
    recover: () => { phases.push("recover"); },
    isCurrent: () => true,
    isCancelled: () => false
  });
  await event.loader();
  assert.equal(received, event);
  assert.equal(receiver, event);
  assert.deepEqual(phases, ["loaded", "ready"]);
});
