export const EXIT_DURATION_SECONDS = 1;
export const EXIT_ZOOM_SCALE = 16;
export const NAME_FLIGHT_EMERGENCE_SECONDS = 0.3;

export type RevealResult = { receiverName: string; isCurrent: () => boolean };

export function coordinateRevealSequence(
  playVisual: () => Promise<void>,
  open: Promise<RevealResult | null>,
  options: {
    reducedMotion: () => boolean;
    isActive: () => boolean;
    onReveal: (result: RevealResult) => void;
    onExit?: (result: RevealResult) => Promise<void>;
    onConfetti?: () => void;
    onReset?: () => void;
    onAnimationEnd?: () => void;
    onFailure: () => void;
  },
) {
  const { reducedMotion, isActive, onReveal, onExit, onConfetti, onReset, onAnimationEnd, onFailure } = options;
  let cancelled = false;
  let resolveCancel!: () => void;
  const cancelledPromise = new Promise<null>((resolve) => {
    resolveCancel = () => resolve(null);
  });
  const visual = Promise.resolve().then(playVisual).catch(() => {});
  const api = open.catch(() => null);

  const promise = (async () => {
    const outcome = await Promise.race([
      api.then((result) => ({ result })),
      cancelledPromise.then(() => ({ result: null, cancelled: true })),
    ]);
    if ("cancelled" in outcome || cancelled || !isActive()) return null;
    const result = outcome.result;
    if (!result) {
      onReset?.();
      onFailure();
      return null;
    }
    const visualOutcome = await Promise.race([
      visual.then(() => ({ cancelled: false as const })),
      cancelledPromise.then(() => ({ cancelled: true as const })),
    ]);
    if (visualOutcome.cancelled || cancelled || !isActive() || !result.isCurrent()) return null;
    if (!reducedMotion()) onConfetti?.();
    onReveal(result);
    if (isActive() && result.isCurrent()) {
      await Promise.race([onExit?.(result) ?? Promise.resolve(), cancelledPromise]);
    }
    if (cancelled || !isActive() || !result.isCurrent()) return null;
    onAnimationEnd?.();
    return result;
  })();
  return {
    promise,
    cancel: () => { cancelled = true; resolveCancel(); },
    skipAnimation: () => { void visual; },
  };
}
