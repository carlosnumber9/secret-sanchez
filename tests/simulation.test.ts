import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadSimulation, selectSimulationPair } from "../src/services/draw/simulation";

test("adult simulation chooses two distinct adults", () => {
  const pair = selectSimulationPair([
    { name: "Ana", isBaby: false },
    { name: "Beto", isBaby: false },
    { name: "Cata", isBaby: true }
  ], "adult", (length) => length - 1);
  assert.deepEqual(pair, { giverName: "Beto", receiverName: "Ana", kind: "adult" });
});

test("baby simulation chooses an adult giver and baby receiver", () => {
  const pair = selectSimulationPair([
    { name: "Ana", isBaby: false },
    { name: "Beto", isBaby: false },
    { name: "Cata", isBaby: true }
  ], "baby", () => 0);
  assert.deepEqual(pair, { giverName: "Ana", receiverName: "Cata - Regalo 1", kind: "baby" });
});

test("baby simulation independently chooses either gift number without changing census names", () => {
  const participants = [
    { name: "Ana", isBaby: false },
    { name: "Cata", isBaby: true }
  ];
  const original = structuredClone(participants);
  for (const giftIndex of [0, 1]) {
    const bounds: number[] = [];
    const pair = selectSimulationPair(participants, "baby", (length) => {
      bounds.push(length);
      return bounds.length === 3 ? giftIndex : 0;
    });
    assert.deepEqual(bounds, [1, 1, 2]);
    assert.deepEqual(pair, {
      giverName: "Ana", receiverName: `Cata - Regalo ${giftIndex + 1}`, kind: "baby"
    });
    assert.deepEqual(participants, original);
  }
});

test("simulations fail closed when their census lacks candidates", () => {
  assert.equal(selectSimulationPair([], "adult", () => 0), null);
  assert.equal(selectSimulationPair([{ name: "Ana", isBaby: false }], "adult", () => 0), null);
  assert.equal(selectSimulationPair([{ name: "Cata", isBaby: true }], "baby", () => 0), null);
  assert.equal(selectSimulationPair([{ name: "Ana", isBaby: false }], "baby", () => 0), null);
});

test("simulation loader reads census once and only returns the selected pair", async () => {
  const calls: string[] = [];
  const result = await loadSimulation("admin-id", "adult", {
    getFamily: async (adminId) => {
      calls.push(`family:${adminId}`);
      return { id: "family-id" };
    },
    getParticipants: async (familyId) => {
      calls.push(`participants:${familyId}`);
      return [
        { name: "Ana", isBaby: false },
        { name: "Beto", isBaby: false },
        { name: "Cata", isBaby: true }
      ];
    },
    randomIndex: (length) => length - 1
  });
  assert.deepEqual(calls, ["family:admin-id", "participants:family-id"]);
  assert.deepEqual(result, {
    pair: { giverName: "Beto", receiverName: "Ana", kind: "adult" },
    error: null,
    status: 200
  });
});

test("simulation loader logs census failures without exposing data and returns a 503-safe error", async () => {
  let logged: unknown;
  const secretError = new Error("synthetic private database detail");
  const result = await loadSimulation("admin-id", "baby", {
    getFamily: async () => { throw secretError; },
    getParticipants: async () => { throw new Error("must not query participants"); },
    logFailure: (error) => { logged = error; }
  });
  assert.equal(logged, secretError);
  assert.deepEqual(result, {
    pair: null,
    error: "No se pudo cargar la simulación. Inténtalo de nuevo más tarde.",
    status: 503
  });
  assert.doesNotMatch(JSON.stringify(result), /synthetic private database detail/);
});

test("simulation pages share presentation, are protected, and make no reveal API requests", async () => {
  const [adult, baby, middleware, layout, footer, reveal, adminLayout, baseLayout, realPage] = await Promise.all([
    readFile("src/pages/simulacion/adulto.astro", "utf8"),
    readFile("src/pages/simulacion/bebe.astro", "utf8"),
    readFile("src/middleware.ts", "utf8"),
    readFile("src/layouts/PublicRevealLayout.astro", "utf8"),
    readFile("src/components/Footer/Footer.astro", "utf8"),
    readFile("src/components/react/RevealGift/SimulationReveal.tsx", "utf8"),
    readFile("src/layouts/AdminLayout.astro", "utf8"),
    readFile("src/layouts/BaseLayout.astro", "utf8"),
    readFile("src/pages/r.astro", "utf8")
  ]);
  assert.match(adult, /SimulationReveal/);
  assert.match(baby, /SimulationReveal/);
  assert.match(middleware, /"\/simulacion"/);
  assert.match(layout, /showFooter=\{false\}/);
  assert.match(footer, /showSimulationLinks/);
  assert.match(adminLayout, /showSimulationLinks/);
  assert.match(baseLayout, /showSimulationLinks = false/);
  assert.match(realPage, /RevealGift/);
  assert.doesNotMatch(reveal, /requestReveal|\/api\/reveal/);
});
