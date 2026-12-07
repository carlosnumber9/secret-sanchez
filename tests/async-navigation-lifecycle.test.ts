import assert from "node:assert/strict";
import test from "node:test";
import { createAsyncLifetime } from "../src/lib/async-lifetime";
import { createRevealRequests } from "../src/lib/reveal-requests";
import { createDeliveryOperation, runDeliveryBatches } from "../src/lib/delivery-operation";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
}

test("returning to a tokenless reveal aborts and invalidates a delayed open before it can expose a receiver", async () => {
  let context = { token: "synthetic-token" as string | null, entry: 2, path: "/r", search: "" };
  const requests = createRevealRequests(() => context);
  const opening = requests.begin()!;
  const response = deferred<string>();
  const displayed: string[] = [];
  const pending = response.promise.then(receiver => { if (opening.isCurrent()) displayed.push(receiver); });
  context = { ...context, token: null, entry: 1 };
  assert.equal(requests.begin(), null);
  assert.equal(opening.signal.aborted, true);
  response.resolve("Synthetic receiver");
  await pending;
  assert.deepEqual(displayed, []);
});

test("reveal completion is scoped to token, entry, path and search even before a lifecycle handler runs", () => {
  let context = { token: "synthetic-token", entry: 2, path: "/r", search: "" };
  const original = { ...context };
  const requests = createRevealRequests(() => context);
  const request = requests.begin()!;
  for (const change of [{ token: "synthetic-other" }, { entry: 3 }, { path: "/familia" }, { search: "?other" }]) {
    context = { ...original, ...change };
    assert.equal(request.isCurrent(), false);
  }
  context = original;
  assert.equal(request.isCurrent(), true);
  request.abort();
  assert.equal(request.isCurrent(), true);
  requests.stop();
  assert.equal(request.isCurrent(), false);
});

test("a delayed edition creation cannot navigate after unmount or a later mount generation", async () => {
  const lifetime = createAsyncLifetime();
  const completion = lifetime.capture();
  const response = deferred<string>();
  const navigations: string[] = [];
  const pending = response.promise.then(id => { if (completion.isCurrent()) navigations.push(`/ediciones/${id}`); });
  lifetime.dispose();
  lifetime.activate();
  response.resolve("synthetic-edition");
  await pending;
  assert.deepEqual(navigations, []);
  assert.equal(completion.isCurrent(), false);
  assert.equal(lifetime.capture().isCurrent(), true);
});

test("unmounted sending holds its edition gate until the submitted batch settles and never starts another batch", async () => {
  const lifetime = createAsyncLifetime();
  const operation = createDeliveryOperation();
  operation.attempt.current = { signature: "synthetic-selection", key: "synthetic-key", cursor: 0 };
  const release = operation.acquire()!;
  const response = deferred<number | null>();
  let sends = 0;
  let refreshes = 0;
  const completion = lifetime.capture();
  const pending = (async () => {
    try {
      await runDeliveryBatches(completion, () => { sends++; return response.promise; });
    } finally {
      if (completion.isCurrent()) refreshes++;
      release();
    }
  })();
  lifetime.dispose();
  operation.interrupt();
  assert.equal(operation.acquire(), null);
  assert.equal(operation.isBusy(), true);
  response.resolve(0);
  await pending;
  assert.equal(sends, 1);
  assert.equal(refreshes, 0);
  assert.equal(operation.isBusy(), false);
  assert.equal(operation.acquire(), null);
  assert.equal(operation.attempt.current?.key, "synthetic-key");
  operation.refreshed();
  operation.acquire()!();
});

test("leaving during provider cooldown clears the delay and stops future sends immediately", async () => {
  const lifetime = createAsyncLifetime();
  let sends = 0;
  const pending = runDeliveryBatches(lifetime.capture(), async () => { sends++; return 60_000; });
  await Promise.resolve();
  lifetime.dispose();
  assert.equal(await pending, false);
  assert.equal(sends, 1);
});

test("a failed submitted request after unmount stays a possible delivery and retains its idempotency key", async () => {
  const lifetime = createAsyncLifetime();
  const operation = createDeliveryOperation();
  operation.attempt.current = { signature: "synthetic-selection", key: "synthetic-key", cursor: 0 };
  const response = deferred<number | null>();
  const release = operation.acquire()!;
  const pending = runDeliveryBatches(lifetime.capture(), () => response.promise).finally(release);
  lifetime.dispose();
  operation.interrupt();
  response.reject(new Error("synthetic connection failure"));
  await assert.rejects(pending, /connection failure/);
  assert.equal(operation.needsRefresh(), true);
  assert.equal(operation.acquire(), null);
  assert.equal(operation.attempt.current?.key, "synthetic-key");
});
