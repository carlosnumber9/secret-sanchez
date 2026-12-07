import { isSameRevealPage, navigateWithRevealLifecycle } from "./view-navigation";

let hasUnsavedChanges = () => false;
let synchronizeBaseline = () => {};
let restoringHistory = () => false;

export function registerNavigationGuard(check: () => boolean) {
  hasUnsavedChanges = check;
  return () => {
    if (hasUnsavedChanges === check) hasUnsavedChanges = () => false;
  };
}

export function allowNavigation(confirmLeave: (message: string) => boolean) {
  return !hasUnsavedChanges() || confirmLeave("Hay cambios sin guardar o peticiones en curso. ¿Quieres abandonar esta página?");
}

export function historyReturnDelta(current: unknown, destination: unknown) {
  return typeof current === "number" && typeof destination === "number" ? current - destination : null;
}

export function installNavigationGuard() {
  let currentIndex = history.state?.index as number | undefined;
  let returning = false;
  synchronizeBaseline = () => { if (!returning) currentIndex = history.state?.index; };
  restoringHistory = () => returning;
  const confirmLeave = () => allowNavigation((message) => window.confirm(message));
  document.addEventListener("astro:page-load", synchronizeBaseline);
  window.addEventListener("hashchange", synchronizeBaseline, true);
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.composedPath().find((element) => element instanceof HTMLAnchorElement) as HTMLAnchorElement | undefined;
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    const destination = new URL(link.href, location.href);
    if (destination.origin !== location.origin || link.hasAttribute("data-astro-reload")) return;
    if (returning) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    synchronizeBaseline();
    queueMicrotask(synchronizeBaseline);
    if (!confirmLeave()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (isSameRevealPage(new URL(location.href), destination)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      void navigateConfirmed(destination.href);
    }
  }, true);
  window.addEventListener("popstate", (event) => {
    if (returning) {
      event.stopImmediatePropagation();
      const delta = historyReturnDelta(currentIndex, event.state?.index);
      if (delta) history.go(delta);
      else returning = false;
      return;
    }
    const delta = historyReturnDelta(currentIndex, event.state?.index);
    if (delta === null || delta === 0) return;
    if (!confirmLeave()) {
      event.stopImmediatePropagation();
      returning = true;
      history.go(delta);
    } else {
      currentIndex = event.state.index;
    }
  }, true);
}

async function navigateConfirmed(href: string, isCurrent = () => true) {
  synchronizeBaseline();
  const from = new URL(location.href);
  const to = new URL(href, from);
  const { navigate } = await import("astro:transitions/client");
  if (!isCurrent() || restoringHistory()) return;
  await navigateWithRevealLifecycle(from, to, () => navigate(href), () => window.dispatchEvent(new Event("reveal:navigation")));
  synchronizeBaseline();
}

export async function navigatePage(href: string, isCurrent = () => true) {
  if (!isCurrent() || restoringHistory()) return;
  if (!allowNavigation((message) => window.confirm(message))) return;
  await navigateConfirmed(href, isCurrent);
}
