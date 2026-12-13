import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from "astro:transitions/client";
import { installNavigationGuard } from "./navigation-guard";
import { revealMemory } from "./reveal-memory";
import { prepareViewNavigation } from "./view-navigation";

installNavigationGuard();
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const view = (root: ParentNode = document) => root.querySelector<HTMLElement>(".app-content-layer > main");
let release = () => {};
let navigationId = 0;

function recover() {
  navigationId++;
  release();
  release = () => {};
}

document.addEventListener("astro:before-preparation", (rawEvent) => {
  const event = rawEvent as TransitionBeforePreparationEvent;
  recover();
  const id = navigationId;
  const loader = event.loader;
  const abort = () => { if (id === navigationId) recover(); };
  event.signal.addEventListener("abort", abort, { once: true });
  release = () => event.signal.removeEventListener("abort", abort);
  event.loader = () => prepareViewNavigation({
    load: loader,
    isCurrent: () => id === navigationId,
    isCancelled: () => event.signal.aborted || event.defaultPrevented,
    recover,
    ready: () => {
      if (event.navigationType === "push" && typeof history.state?.index === "number") revealMemory.pruneAfter(history.state.index);
    }
  });
});

document.addEventListener("astro:before-swap", (rawEvent) => {
  const event = rawEvent as TransitionBeforeSwapEvent;
  if (motion.matches || view()?.matches("[data-public-reveal]") || view(event.newDocument)?.matches("[data-public-reveal]")) {
    void event.viewTransition.ready.catch(() => {});
    event.viewTransition.skipTransition();
  }
});

document.addEventListener("astro:page-load", () => {
  recover();
  if (location.pathname === "/login") revealMemory.clear();
});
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
