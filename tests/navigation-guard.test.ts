import assert from "node:assert/strict";
import test from "node:test";
import { allowNavigation, historyReturnDelta, installNavigationGuard, registerNavigationGuard } from "../src/lib/navigation-guard";

test("unsaved guard is evaluated at navigation time and removed on island unmount", () => {
  let dirty = false;
  let prompts = 0;
  const unregister = registerNavigationGuard(() => dirty);
  const reject = () => { prompts++; return false; };
  assert.equal(allowNavigation(reject), true);
  dirty = true;
  assert.equal(allowNavigation(reject), false);
  assert.equal(prompts, 1);
  assert.equal(allowNavigation(() => true), true);
  unregister();
  assert.equal(allowNavigation(reject), true);
});

test("an old island cleanup cannot remove a newer guard", () => {
  const old = registerNavigationGuard(() => true);
  const current = registerNavigationGuard(() => true);
  old();
  assert.equal(allowNavigation(() => false), false);
  current();
});

test("history restoration computes back, forward and multi-entry offsets", () => {
  assert.equal(historyReturnDelta(3, 2), 1);
  assert.equal(historyReturnDelta(3, 5), -2);
  assert.equal(historyReturnDelta(3, 3), 0);
  assert.equal(historyReturnDelta(3, undefined), null);
});

test("cancelled history traversal is restored before Astro sees either popstate", () => {
  const listeners = new Map<string, EventListener>();
  const documentListeners = new Map<string, EventListener>();
  const steps: number[] = [];
  const descriptors = new Map(["window", "document", "history"].map((key): [string, PropertyDescriptor | undefined] => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const fakeHistory = { state: { index: 5 }, go: (delta: number) => steps.push(delta) };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: { addEventListener: (name: string, handler: EventListener, capture: boolean) => { assert.equal(capture, true); listeners.set(name, handler); }, confirm: () => false } },
    document: { configurable: true, value: { addEventListener: (name: string, handler: EventListener) => documentListeners.set(name, handler) } },
    history: { configurable: true, value: fakeHistory }
  });
  const unregister = registerNavigationGuard(() => true);
  try {
    installNavigationGuard();
    const pop = listeners.get("popstate")!;
    let stopped = 0;
    pop({ state: { index: 2 }, stopImmediatePropagation() { stopped++; } } as unknown as Event);
    assert.deepEqual(steps, [3]);
    pop({ state: { index: 5 }, stopImmediatePropagation() { stopped++; } } as unknown as Event);
    assert.equal(stopped, 2);
    pop({ state: { index: 7 }, stopImmediatePropagation() { stopped++; } } as unknown as Event);
    assert.deepEqual(steps, [3, -2]);
    pop({ state: { index: 6 }, stopImmediatePropagation() { stopped++; } } as unknown as Event);
    assert.deepEqual(steps, [3, -2, -1]);
    pop({ state: { index: 5 }, stopImmediatePropagation() { stopped++; } } as unknown as Event);
    unregister();
    stopped = 0;
    pop({ state: { index: 4 }, stopImmediatePropagation() { stopped++; } } as unknown as Event);
    assert.equal(stopped, 0);
  } finally {
    unregister();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("a same-page Astro hash push updates the baseline without page-load and cancellation cannot overwrite it", async () => {
  const windowListeners = new Map<string, EventListener>();
  const documentListeners = new Map<string, EventListener>();
  const steps: number[] = [];
  const keys = ["window", "document", "history", "location", "HTMLAnchorElement"];
  const descriptors = new Map(keys.map((key): [string, PropertyDescriptor | undefined] => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const fakeHistory = { state: { index: 5 }, go: (delta: number) => steps.push(delta) };
  class Anchor {
    href = "https://example.test/familia#contacts";
    target = "";
    hasAttribute() { return false; }
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: { addEventListener: (name: string, handler: EventListener) => windowListeners.set(name, handler), confirm: () => false } },
    document: { configurable: true, value: { addEventListener: (name: string, handler: EventListener) => documentListeners.set(name, handler) } },
    history: { configurable: true, value: fakeHistory },
    location: { configurable: true, value: new URL("https://example.test/familia") },
    HTMLAnchorElement: { configurable: true, value: Anchor }
  });
  let dirty = false;
  const unregister = registerNavigationGuard(() => dirty);
  try {
    installNavigationGuard();
    documentListeners.get("click")!({
      button: 0, composedPath: () => [new Anchor()],
      preventDefault() { assert.fail("clean hash navigation must continue"); },
      stopImmediatePropagation() { assert.fail("clean hash navigation must continue"); }
    } as unknown as Event);
    fakeHistory.state = { index: 6 };
    await Promise.resolve();
    dirty = true;
    fakeHistory.state = { index: 5 };
    windowListeners.get("popstate")!({ state: fakeHistory.state, stopImmediatePropagation() {} } as unknown as Event);
    assert.deepEqual(steps, [1]);
    windowListeners.get("hashchange")!(new Event("hashchange"));
    fakeHistory.state = { index: 6 };
    windowListeners.get("popstate")!({ state: fakeHistory.state, stopImmediatePropagation() {} } as unknown as Event);
    assert.deepEqual(steps, [1]);
  } finally {
    unregister();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
