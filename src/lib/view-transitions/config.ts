import type { gsap } from "gsap";

type ViewTransitionPreset = {
  outgoing: gsap.TweenVars;
  incoming: { from: gsap.TweenVars; to: gsap.TweenVars };
  clearProps: string;
};

export const VIEW_TRANSITION_PRESETS = {
  smoke: {
    outgoing: { opacity: 0, x: 24, filter: "blur(6px)", duration: 0.45, ease: "power2.out" },
    incoming: {
      from: { opacity: 0, x: -24, filter: "blur(6px)" },
      to: { opacity: 1, x: 0, filter: "blur(0px)", duration: 0.45, ease: "power2.out" }
    },
    clearProps: "opacity,transform,filter"
  }
} satisfies Record<string, ViewTransitionPreset>;

export const VIEW_TRANSITION_ANIMATION: keyof typeof VIEW_TRANSITION_PRESETS = "smoke";
export const VIEW_TRANSITION_PRESET: ViewTransitionPreset = VIEW_TRANSITION_PRESETS[VIEW_TRANSITION_ANIMATION];
