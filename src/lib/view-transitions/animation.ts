import { gsap } from "gsap";
import { VIEW_TRANSITION_PRESET } from "./config";

export function prepareView(view: HTMLElement) {
  if (view.matches("[data-public-reveal]")) return;
  gsap.set(view, VIEW_TRANSITION_PRESET.incoming.from);
}

export function restoreView(view: HTMLElement) {
  if (view.matches("[data-public-reveal]")) return;
  gsap.set(view, { clearProps: VIEW_TRANSITION_PRESET.clearProps });
}

export function animateView(view: HTMLElement, phase: "outgoing" | "incoming", onComplete: () => void) {
  if (view.matches("[data-public-reveal]")) {
    onComplete();
    return { kill() {} };
  }
  const properties = phase === "outgoing" ? VIEW_TRANSITION_PRESET.outgoing : VIEW_TRANSITION_PRESET.incoming.to;
  return gsap.to(view, { ...properties, onComplete });
}
