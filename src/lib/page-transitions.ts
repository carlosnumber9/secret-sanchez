import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from "astro:transitions/client";
import { installNavigationGuard } from "./navigation-guard";
import { revealMemory } from "./reveal-memory";
import { createViewTransitions } from "./view-transitions/controller";
import { animateView, prepareView, restoreView } from "./view-transitions/animation";
import { prepareViewNavigation } from "./view-navigation";
import { createVisualSnapshot } from "./view-transitions/snapshot";

installNavigationGuard();
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const transitions = createViewTransitions({
  animate: animateView,
  prepare: prepareView,
  restore: restoreView,
  reducedMotion: () => motion.matches
});
const view = (root: ParentNode = document) => root.querySelector<HTMLElement>(".app-content-layer > main");
let release = () => {};
let recovery: ReturnType<typeof setTimeout> | undefined;
let snapshot: ReturnType<typeof createVisualSnapshot>;
let navigationId = transitions.begin();

function removeSnapshot() {
  snapshot?.remove();
  snapshot = null;
}

function recover() {
  release();
  release = () => {};
  clearTimeout(recovery);
  recovery = undefined;
  navigationId = transitions.cancel();
  removeSnapshot();
  const main = view();
  if (main) restoreView(main);
}

document.addEventListener("astro:before-preparation", (rawEvent) => {
  const event = rawEvent as TransitionBeforePreparationEvent;
  recover();
  const id = transitions.begin();
  navigationId = id;
  const loader = event.loader;
  const abort = () => { if (transitions.isCurrent(id)) recover(); };
  event.signal.addEventListener("abort", abort, { once: true });
  release = () => event.signal.removeEventListener("abort", abort);
  event.loader = () => prepareViewNavigation({
    load: loader,
    isCurrent: () => transitions.isCurrent(id),
    isCancelled: () => event.signal.aborted || event.defaultPrevented,
    recover,
    ready: () => {
      if (event.navigationType === "push" && typeof history.state?.index === "number") revealMemory.pruneAfter(history.state.index);
    }
  });
});

document.addEventListener("astro:before-swap", (rawEvent) => {
  const event = rawEvent as TransitionBeforeSwapEvent;
  try {
    clearTimeout(recovery);
    recovery = setTimeout(recover, 2000);
    removeSnapshot();
    const main = view();
    const incoming = view(event.newDocument);
    const enteringReveal = incoming?.matches("[data-public-reveal]") ?? false;
    if (enteringReveal) removeSnapshot();
    if (main && !main.matches("[data-public-reveal]") && !enteringReveal && !motion.matches) snapshot = createVisualSnapshot(main);
    transitions.prepare(incoming);
  } catch {
    recover();
  }
});

document.addEventListener("astro:after-swap", () => {
  try {
    const parent = document.querySelector(".app-content-layer");
    if (parent) snapshot?.mount(parent);
    else recover();
  } catch {
    recover();
  }
});

document.addEventListener("astro:page-load", () => {
  const id = navigationId;
  if (location.pathname === "/login") revealMemory.clear();
  if (!recovery) recovery = setTimeout(recover, 2000);
  void transitions.play(view(), snapshot?.layer ?? null, removeSnapshot).then(() => {
    if (!transitions.isCurrent(id)) return;
    release();
    release = () => {};
    clearTimeout(recovery);
    recovery = undefined;
  }).catch(() => { if (transitions.isCurrent(id)) recover(); });
});
motion.addEventListener("change", recover);
window.addEventListener("beforeunload", recover);
window.addEventListener("pagehide", () => { recover(); revealMemory.clear(); });
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    recover();
    window.location.reload();
  }
});
document.addEventListener("submit", (event) => {
  if (!event.defaultPrevented && event.target instanceof HTMLFormElement && new URL(event.target.action).pathname === "/api/auth/logout") {
    recover();
    revealMemory.clear();
  }
});
