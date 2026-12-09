import type { gsap } from "gsap";

export const REVEAL_INTRODUCTION_TIMING = {
  initialBlank: 0.5,
  cardScaleUp: 0.3,
  cardScaleSettle: 0.3,
  cardToContentPause: 0.5,
  contentScaleUp: 0.3,
  contentScaleSettle: 0.3,
} as const;

export function startRevealIntroduction(
  timeline: gsap.core.Timeline,
  elements: {
    card: HTMLElement;
    box: HTMLElement;
    content: HTMLElement;
    clear: () => void;
    onCard: () => void;
    onComplete: () => void;
  },
) {
  const { initialBlank, cardScaleUp, cardScaleSettle, cardToContentPause, contentScaleUp, contentScaleSettle } = REVEAL_INTRODUCTION_TIMING;
  let cancelled = false;
  const clearTransforms = () => {
    elements.clear();
  };
  timeline.eventCallback("onComplete", () => {
    if (cancelled) return;
    clearTransforms();
    elements.onComplete();
  });
  timeline
    .to({}, { duration: initialBlank })
    .call(elements.onCard)
    .to(elements.card, { scale: 1.1, duration: cardScaleUp, ease: "elastic.out(1, 0.55)" })
    .to(elements.card, { scale: 1, duration: cardScaleSettle, ease: "power2.out" })
    .to({}, { duration: cardToContentPause })
    .set([elements.box, elements.content], { opacity: 1 })
    .fromTo([elements.box, elements.content], { scale: 0 }, { scale: 1.1, duration: contentScaleUp, ease: "elastic.out(1, 0.55)", immediateRender: false }, "<")
    .to([elements.box, elements.content], { scale: 1, duration: contentScaleSettle, ease: "power2.out" });
  return () => {
    cancelled = true;
    timeline.kill();
    clearTransforms();
  };
}
