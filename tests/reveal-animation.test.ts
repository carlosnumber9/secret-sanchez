import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { coordinateRevealSequence, EXIT_DURATION_SECONDS, EXIT_ZOOM_SCALE, NAME_FLIGHT_EMERGENCE_SECONDS } from "../src/components/react/RevealGift/reveal-animation";
import { calculateNameFlightGeometry } from "../src/components/react/RevealGift/reveal-flight";
import { REVEAL_INTRODUCTION_TIMING, startRevealIntroduction } from "../src/components/react/RevealGift/reveal-introduction";

const current = (receiverName = "Persona", isCurrent = () => true) => ({ receiverName, isCurrent });

test("mouth geometry uses the live viewport projection and root border", () => {
  const flight = calculateNameFlightGeometry({
    root: { top: 40, left: 20, width: 420, height: 700 },
    rootBorder: { top: 2, left: 3 },
    mouth: { x: 260, y: 330, rimY: 320, width: 125 },
    target: { top: 490, left: 90, width: 240, height: 58 },
  });
  assert.deepEqual(flight.mouth, { x: 237, y: 288, rimY: 278, width: 125 });
  assert.ok(flight.startScale <= 1);
  assert.ok(flight.start.y > flight.mouth.rimY);
  assert.ok(flight.emerged.y < flight.mouth.rimY);
  assert.deepEqual(flight.target, { x: 187, y: 477 });
  assert.equal(flight.mask.top + flight.mask.height, flight.mouth.rimY);
  assert.equal(NAME_FLIGHT_EMERGENCE_SECONDS, 0.3);
  assert.equal(EXIT_DURATION_SECONDS, 1);
  assert.equal(EXIT_ZOOM_SCALE, 16);
});

test("receiver remains hidden until current API success and opening animation both finish", async () => {
  let resolveOpen!: (value: ReturnType<typeof current>) => void;
  let resolveVisual!: () => void;
  const open = new Promise<ReturnType<typeof current>>((resolve) => { resolveOpen = resolve; });
  const visual = new Promise<void>((resolve) => { resolveVisual = resolve; });
  let revealed = 0;
  let confetti = 0;
  let failed = 0;
  const sequence = coordinateRevealSequence(() => visual, open, {
    reducedMotion: () => false,
    isActive: () => true,
    onReveal: () => { revealed++; },
    onConfetti: () => { confetti++; },
    onFailure: () => { failed++; },
  });
  resolveOpen(current("Secreto"));
  await Promise.resolve();
  assert.equal(revealed, 0);
  assert.equal(confetti, 0);
  resolveVisual();
  assert.equal((await sequence.promise)?.receiverName, "Secreto");
  assert.equal(revealed, 1);
  assert.equal(confetti, 1);
  assert.equal(failed, 0);
});

test("a slow API holds completed opening; API failure resets without revealing or confetti", async () => {
  let resolveOpen!: (value: ReturnType<typeof current> | null) => void;
  const open = new Promise<ReturnType<typeof current> | null>((resolve) => { resolveOpen = resolve; });
  let reveal = 0;
  let reset = 0;
  let confetti = 0;
  const pending = coordinateRevealSequence(() => Promise.resolve(), open, {
    reducedMotion: () => false,
    isActive: () => true,
    onReveal: () => { reveal++; },
    onReset: () => { reset++; },
    onConfetti: () => { confetti++; },
    onFailure: () => {},
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(reveal, 0);
  resolveOpen(null);
  assert.equal(await pending.promise, null);
  assert.equal(reveal, 0);
  assert.equal(reset, 1);
  assert.equal(confetti, 0);
});

test("API rejection resets even when the visual opening already completed", async () => {
  let rejectOpen!: (error: Error) => void;
  let reset = 0;
  let failures = 0;
  let reveal = 0;
  const sequence = coordinateRevealSequence(
    async () => {},
    new Promise<ReturnType<typeof current> | null>((_resolve, reject) => { rejectOpen = reject; }),
    {
      reducedMotion: () => false,
      isActive: () => true,
      onReveal: () => { reveal++; },
      onReset: () => { reset++; },
      onFailure: () => { failures++; },
    },
  );
  await Promise.resolve();
  await Promise.resolve();
  rejectOpen(new Error("network"));
  assert.equal(await sequence.promise, null);
  assert.equal(reset, 1);
  assert.equal(failures, 1);
  assert.equal(reveal, 0);
});

test("API failure resets while visual opening is still pending", async () => {
  let resolveVisual!: () => void;
  let reset = 0;
  let failures = 0;
  let reveal = 0;
  const sequence = coordinateRevealSequence(
    () => new Promise<void>((resolve) => { resolveVisual = resolve; }),
    Promise.resolve(null),
    {
      reducedMotion: () => false,
      isActive: () => true,
      onReveal: () => { reveal++; },
      onReset: () => { reset++; resolveVisual(); },
      onFailure: () => { failures++; },
    },
  );
  assert.equal(await sequence.promise, null);
  assert.equal(reset, 1);
  assert.equal(failures, 1);
  assert.equal(reveal, 0);
});

test("stale authorization and navigation cancellation never reveal a name", async () => {
  let active = true;
  let reveal = 0;
  const stale = coordinateRevealSequence(() => Promise.resolve(), Promise.resolve(current("Privado", () => false)), {
    reducedMotion: () => true,
    isActive: () => active,
    onReveal: () => { reveal++; },
    onFailure: () => assert.fail("stale result is not an API failure"),
  });
  assert.equal(await stale.promise, null);
  assert.equal(reveal, 0);
  const cancelled = coordinateRevealSequence(() => new Promise<void>(() => {}), new Promise(() => {}), {
    reducedMotion: () => false,
    isActive: () => active,
    onReveal: () => { reveal++; },
    onFailure: () => assert.fail("cancellation is not API failure"),
  });
  active = false;
  cancelled.cancel();
  assert.equal(await cancelled.promise, null);
  assert.equal(reveal, 0);
});

test("cancellation during the visual wait suppresses reveal after API success", async () => {
  let resolveVisual!: () => void;
  let reveal = 0;
  let failures = 0;
  const sequence = coordinateRevealSequence(
    () => new Promise<void>((resolve) => { resolveVisual = resolve; }),
    Promise.resolve(current()),
    {
      reducedMotion: () => false,
      isActive: () => true,
      onReveal: () => { reveal++; },
      onFailure: () => { failures++; },
    },
  );
  await Promise.resolve();
  await Promise.resolve();
  sequence.cancel();
  assert.equal(await sequence.promise, null);
  resolveVisual();
  assert.equal(reveal, 0);
  assert.equal(failures, 0);
});

test("reduced motion waits for authorization but skips confetti and exit animation", async () => {
  let exit = 0;
  let confetti = 0;
  const sequence = coordinateRevealSequence(() => Promise.resolve(), Promise.resolve(current()), {
    reducedMotion: () => true,
    isActive: () => true,
    onReveal: () => {},
    onExit: async () => { exit++; },
    onConfetti: () => { confetti++; },
    onFailure: () => assert.fail("unexpected failure"),
  });
  await sequence.promise;
  assert.equal(exit, 1);
  assert.equal(confetti, 0);
});

test("tap/keyboard gift contract, fallback and introduction remain available without WebGL", async () => {
  const reveal = await readFile(new URL("../src/components/react/RevealGift/RevealPresentation.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/components/react/RevealGift/RevealGift.css", import.meta.url), "utf8");
  const publicLayout = await readFile(new URL("../src/layouts/PublicRevealLayout.astro", import.meta.url), "utf8");
  assert.match(reveal, /type="button" aria-label="Toca el regalo para revelar su nombre"/);
  assert.match(reveal, /disabled=\{introStage !== "content" \|\| localOpening \|\| opening \|\| opened \|\| !onOpen\}/);
  assert.match(reveal, /onUnavailable: \(\) => \{ if \(active\) setFallback\(true\); \}/);
  assert.match(reveal, /fallback && <Gift/);
  assert.match(reveal, /\.playOpening\(\)/);
  assert.match(reveal, /coordinateRevealSequence\(playVisual, open/);
  assert.match(reveal, /scene\.setIdleEnabled\(false\)/);
  assert.match(reveal, /aria-hidden="true"><span className="reveal-gift__flight"/);
  assert.doesNotMatch(reveal, /animationHost|AnimationItem/i);
  assert.match(css, /\.reveal-gift__gift-button:focus-visible/);
  assert.match(css, /touch-action: manipulation/);
  assert.match(css, /width: min\(100%, 420px, 64dvh\)/);
  assert.match(css, /aspect-ratio: 4 \/ 3/);
  assert.match(reveal, /opened \? `\$\{giverName\},` : `Hola \$\{giverName\}`/);
  assert.match(publicLayout, /overflow: clip/);
});

test("intro pauses and elastic stages preserve their existing timing", () => {
  const calls: unknown[][] = [];
  let onComplete: (() => void) | undefined;
  let onCard: (() => void) | undefined;
  let killed = false;
  const timeline = {
    eventCallback: (_event: string, callback: () => void) => { onComplete = callback; return timeline; },
    to: (...args: unknown[]) => { calls.push(["to", ...args]); return timeline; },
    call: (callback: () => void) => { onCard = callback; return timeline; },
    set: (...args: unknown[]) => { calls.push(["set", ...args]); return timeline; },
    fromTo: (...args: unknown[]) => { calls.push(["fromTo", ...args]); return timeline; },
    kill: () => { killed = true; },
  } as unknown as Parameters<typeof startRevealIntroduction>[0];
  let card = 0;
  let complete = 0;
  const cancel = startRevealIntroduction(timeline, {
    card: {} as HTMLElement, box: {} as HTMLElement, content: {} as HTMLElement,
    clear: () => {},
    onCard: () => { card++; },
    onComplete: () => { complete++; },
  });
  assert.equal(REVEAL_INTRODUCTION_TIMING.initialBlank, 0.5);
  assert.equal(REVEAL_INTRODUCTION_TIMING.cardToContentPause, 0.5);
  onCard?.();
  cancel();
  onComplete?.();
  assert.equal(card, 1);
  assert.equal(complete, 0);
  assert.equal(killed, true);
});
