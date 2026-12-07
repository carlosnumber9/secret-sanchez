import assert from "node:assert/strict";
import test from "node:test";
import { createViewTransitions } from "../src/lib/view-transitions/controller";
import { VIEW_TRANSITION_ANIMATION, VIEW_TRANSITION_PRESET } from "../src/lib/view-transitions/config";
import { prepareViewNavigation } from "../src/lib/view-navigation";

function harness(reduced = false, fail = false) {
  const calls: { phase: string; complete(): void; killed: boolean }[] = [];
  const controller = createViewTransitions({
    animate: (_view: { hidden: boolean }, phase, complete) => {
      if (fail && phase === "incoming") throw new Error("synthetic animation failure");
      const call = { phase, complete, killed: false };
      calls.push(call);
      return { kill() { call.killed = true; } };
    },
    prepare: (view) => { view.hidden = true; },
    restore: (view) => { view.hidden = false; },
    reducedMotion: () => reduced
  });
  return { controller, calls };
}

test("the selected smoke preset centralizes short drift, dissolve, blur and smooth 450 ms timing", () => {
  assert.equal(VIEW_TRANSITION_ANIMATION, "smoke");
  assert.deepEqual(VIEW_TRANSITION_PRESET.outgoing, {
    opacity: 0, x: 24, filter: "blur(6px)", duration: 0.45, ease: "power2.out"
  });
  assert.deepEqual(VIEW_TRANSITION_PRESET.incoming, {
    from: { opacity: 0, x: -24, filter: "blur(6px)" },
    to: { opacity: 1, x: 0, filter: "blur(0px)", duration: 0.45, ease: "power2.out" }
  });
  assert.equal(VIEW_TRANSITION_PRESET.clearProps, "opacity,transform,filter");
});

test("both tweens start before either completes and the snapshot is removed as soon as its exit completes", async () => {
  const { controller, calls } = harness();
  const incoming = { hidden: false };
  const outgoing = { hidden: false };
  let removed = 0;
  const id = controller.begin();
  controller.prepare(incoming);
  assert.equal(incoming.hidden, true);
  const pending = controller.play(incoming, outgoing, () => { removed++; });
  let finished = false;
  void pending.then(() => { finished = true; });
  assert.deepEqual(calls.map((call) => call.phase), ["outgoing", "incoming"]);
  assert.equal(removed, 0);
  assert.equal(incoming.hidden, true);
  calls[0].complete();
  await Promise.resolve();
  assert.equal(removed, 1);
  assert.equal(finished, false);
  assert.equal(incoming.hidden, true);
  calls[1].complete();
  await pending;
  assert.equal(incoming.hidden, false);
  assert.equal(removed, 1);
  assert.equal(controller.isCurrent(id), true);
});

test("initial entry works without a snapshot and completion order does not end overlap early", async () => {
  const { controller, calls } = harness();
  const incoming = { hidden: false };
  let removed = false;
  const pending = controller.play(incoming, { hidden: false }, () => { removed = true; });
  calls[1].complete();
  assert.equal(removed, false);
  calls[0].complete();
  await pending;
  assert.equal(incoming.hidden, false);
  assert.equal(removed, true);
  const initial = controller.play(incoming);
  assert.equal(calls.length, 3);
  calls[2].complete();
  await initial;
  assert.equal(incoming.hidden, false);
});

test("cancellation kills both tweens, settles overlap, removes snapshots and ignores stale callbacks", async () => {
  const { controller, calls } = harness();
  const incoming = { hidden: false };
  let removed = 0;
  const id = controller.begin();
  const pending = controller.play(incoming, { hidden: false }, () => { removed++; });
  controller.cancel();
  await pending;
  assert.ok(calls.every((call) => call.killed));
  assert.equal(incoming.hidden, false);
  assert.equal(removed, 1);
  assert.equal(controller.isCurrent(id), false);
  const next = controller.play(incoming);
  calls[0].complete();
  calls[1].complete();
  assert.equal(incoming.hidden, true);
  calls[2].complete();
  await next;
  assert.equal(incoming.hidden, false);
});

test("staged but never swapped content is restored on cancellation or superseding navigation", () => {
  const { controller } = harness();
  const incoming = { hidden: false };
  controller.prepare(incoming);
  controller.begin();
  assert.equal(incoming.hidden, false);
  controller.prepare(incoming);
  controller.cancel();
  assert.equal(incoming.hidden, false);
});

test("reduced motion and missing main remove snapshots without hiding or animating", async () => {
  const { controller, calls } = harness(true);
  const incoming = { hidden: true };
  let removed = 0;
  controller.prepare(incoming);
  await controller.play(incoming, { hidden: false }, () => { removed++; });
  await controller.play(null, { hidden: false }, () => { removed++; });
  assert.equal(calls.length, 0);
  assert.equal(incoming.hidden, false);
  assert.equal(removed, 2);
});

test("an animation error restores visibility, kills started tweens and removes the private snapshot", async () => {
  const { controller, calls } = harness(false, true);
  const incoming = { hidden: false };
  let removed = false;
  await assert.rejects(controller.play(incoming, { hidden: false }, () => { removed = true; }), /synthetic animation failure/);
  assert.equal(incoming.hidden, false);
  assert.equal(calls[0].killed, true);
  assert.equal(removed, true);
});

test("the awaited Astro loader only prepares HTML; no exit animation delays the swap", async () => {
  const phases: string[] = [];
  let loaded = () => {};
  const loading = new Promise<void>((resolve) => { loaded = resolve; });
  const pending = prepareViewNavigation({
    load: () => loading,
    ready: () => { phases.push("ready"); },
    recover: () => { phases.push("recover"); },
    isCurrent: () => true,
    isCancelled: () => false
  });
  assert.deepEqual(phases, []);
  loaded();
  await pending;
  assert.deepEqual(phases, ["ready"]);
});

test("failed, aborted and superseded preparation never hides an incoming view", async () => {
  for (const outcome of ["failed", "aborted", "superseded"] as const) {
    const phases: string[] = [];
    const pending = prepareViewNavigation({
      load: async () => { if (outcome === "failed") throw new Error("synthetic failure"); },
      ready: () => { phases.push("ready"); },
      recover: () => { phases.push("recover"); },
      isCurrent: () => outcome !== "superseded",
      isCancelled: () => outcome === "aborted"
    });
    if (outcome === "failed") await assert.rejects(pending, /synthetic failure/);
    else await pending;
    assert.deepEqual(phases, outcome === "superseded" ? [] : ["recover"]);
  }
});
