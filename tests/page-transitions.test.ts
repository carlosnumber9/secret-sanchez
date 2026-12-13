import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { revealMemory } from "../src/lib/reveal-memory";
import { prepareViewNavigation } from "../src/lib/view-navigation";

test("native captures name only non-reveal main and use an opacity-only 200 ms crossfade", async () => {
  const layout = await readFile(new URL("../src/layouts/BaseLayout.astro", import.meta.url), "utf8");
  assert.match(layout, /<ClientRouter fallback="swap" \/>/);
  assert.match(layout, /:root\s*\{\s*view-transition-name: none;\s*\}/);
  assert.match(layout, /\.app-content-layer > main:not\(\[data-public-reveal\]\)\s*\{\s*view-transition-name: page-content;\s*\}/);
  assert.match(layout, /::view-transition-group\(page-content\)\s*\{\s*animation: none;\s*\}/);
  assert.match(layout, /::view-transition-old\(page-content\)\s*\{\s*animation: page-content-out 200ms ease-out both;\s*\}/);
  assert.match(layout, /::view-transition-new\(page-content\)\s*\{\s*animation: page-content-in 200ms ease-out both;\s*\}/);
  assert.match(layout, /@keyframes page-content-out\s*\{\s*to \{ opacity: 0; \}\s*\}/);
  assert.match(layout, /@keyframes page-content-in\s*\{\s*from \{ opacity: 0; \}\s*\}/);
  assert.match(layout, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*::view-transition-group\(page-content\),\s*::view-transition-old\(page-content\),\s*::view-transition-new\(page-content\)\s*\{\s*animation: none;/);
  assert.doesNotMatch(layout, /::view-transition-(?:old|new|group)\(root\)|transition:animate/);
});

test("Astro lifecycle skips reveal images, preserves loader ownership and clears private history memory", async (t) => {
  const keys = ["window", "document", "history", "location", "HTMLFormElement"];
  const descriptors = new Map(keys.map((key): [string, PropertyDescriptor | undefined] => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let outgoingReveal = false;
  let reloads = 0;
  const motion = { matches: false };
  const fakeDocument = Object.assign(new EventTarget(), {
    querySelector: () => ({ matches: () => outgoingReveal })
  });
  const fakeWindow = Object.assign(new EventTarget(), {
    matchMedia: () => motion,
    location: { reload() { reloads++; } }
  });
  const fakeHistory = { state: { index: 3 } };
  const fakeLocation = { pathname: "/familia" };
  class Form extends EventTarget {
    action = "https://example.test/api/auth/logout";
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: fakeWindow },
    document: { configurable: true, value: fakeDocument },
    history: { configurable: true, value: fakeHistory },
    location: { configurable: true, value: fakeLocation },
    HTMLFormElement: { configurable: true, value: Form }
  });

  function preparation(load: () => Promise<void>, navigationType = "push") {
    const controller = new AbortController();
    const event = Object.assign(new Event("astro:before-preparation", { cancelable: true }), {
      loader: load, navigationType, signal: controller.signal
    });
    fakeDocument.dispatchEvent(event);
    return { event, controller };
  }

  function swap(incomingReveal: boolean, rejectsReady = false) {
    let skipped = 0;
    let swapped = 0;
    const event = Object.assign(new Event("astro:before-swap"), {
      newDocument: { querySelector: () => ({ matches: () => incomingReveal }) },
      viewTransition: {
        ready: rejectsReady ? Promise.reject(new DOMException("Skipped", "AbortError")) : Promise.resolve(),
        skipTransition() { skipped++; }
      },
      swap() { swapped++; }
    });
    const originalSwap = event.swap;
    fakeDocument.dispatchEvent(event);
    assert.equal(event.swap, originalSwap);
    assert.equal(swapped, 0);
    return skipped;
  }

  try {
    await import("../src/lib/page-transitions");

    await t.test("ordinary navigation leaves the native transition and synchronous swap to Astro", () => {
      assert.equal(swap(false), 0);
    });

    await t.test("entering, leaving and staying on reveal skip the whole native animation", async () => {
      assert.equal(swap(true, true), 1);
      outgoingReveal = true;
      assert.equal(swap(false, true), 1);
      assert.equal(swap(true, true), 1);
      outgoingReveal = false;
      await Promise.resolve();
    });

    await t.test("reduced motion skips native animation even on ordinary pages", () => {
      motion.matches = true;
      assert.equal(swap(false), 1);
      motion.matches = false;
    });

    await t.test("only a successful current push prunes future reveal tokens after awaiting the loader", async () => {
      revealMemory.consume(4, "#future");
      let loaded = () => {};
      const loading = new Promise<void>((resolve) => { loaded = resolve; });
      const current = preparation(() => loading);
      const pending = current.event.loader();
      assert.equal(revealMemory.consume(4, ""), "future");
      loaded();
      await pending;
      assert.equal(revealMemory.consume(4, ""), "");
      for (const navigationType of ["traverse", "replace"]) {
        revealMemory.consume(4, "#future");
        await preparation(async () => {}, navigationType).event.loader();
        assert.equal(revealMemory.consume(4, ""), "future");
      }
    });

    await t.test("aborted, prevented, failed and superseded loaders never prune private history", async () => {
      for (const outcome of ["aborted", "prevented", "failed", "superseded"]) {
        revealMemory.consume(4, "#future");
        let loaded = () => {};
        const loading = new Promise<void>((resolve) => { loaded = resolve; });
        const current = preparation(async () => {
          await loading;
          if (outcome === "failed") throw new Error("synthetic failure");
        });
        const pending = current.event.loader();
        if (outcome === "aborted") current.controller.abort();
        if (outcome === "prevented") current.event.preventDefault();
        if (outcome === "superseded") preparation(async () => {});
        loaded();
        if (outcome === "failed") await assert.rejects(pending, /synthetic failure/);
        else await pending;
        assert.equal(revealMemory.consume(4, ""), "future");
      }
    });

    await t.test("login, native logout and pagehide clear memory; restored documents reload", () => {
      revealMemory.consume(3, "#private");
      fakeDocument.dispatchEvent(new Event("astro:page-load"));
      assert.equal(revealMemory.consume(3, ""), "private");
      fakeLocation.pathname = "/login";
      fakeDocument.dispatchEvent(new Event("astro:page-load"));
      assert.equal(revealMemory.consume(3, ""), "");
      fakeLocation.pathname = "/familia";
      revealMemory.consume(3, "#private");
      const form = new Form();
      const submit = new Event("submit", { cancelable: true });
      Object.defineProperty(submit, "target", { value: form });
      fakeDocument.dispatchEvent(submit);
      assert.equal(revealMemory.consume(3, ""), "");
      revealMemory.consume(3, "#private");
      fakeWindow.dispatchEvent(new Event("pagehide"));
      assert.equal(revealMemory.consume(3, ""), "");
      fakeWindow.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
      assert.equal(reloads, 0);
      fakeWindow.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
      assert.equal(reloads, 1);
    });
  } finally {
    revealMemory.clear();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("the loader adapter recovers only current failed or cancelled preparation", async () => {
  for (const outcome of ["ready", "failed", "aborted", "superseded"] as const) {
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
    assert.deepEqual(phases, outcome === "superseded" ? [] : [outcome === "ready" ? "ready" : "recover"]);
  }
});
