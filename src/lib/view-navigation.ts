type Navigation = {
  load(): Promise<void>;
  ready(): void;
  recover(): void;
  isCurrent(): boolean;
  isCancelled(): boolean;
};

export async function prepareViewNavigation(navigation: Navigation) {
  const canContinue = () => navigation.isCurrent() && !navigation.isCancelled();
  const recover = () => { if (navigation.isCurrent()) navigation.recover(); };
  try {
    await navigation.load();
    if (!canContinue()) { recover(); return; }
    navigation.ready();
  } catch (error) {
    recover();
    throw error;
  }
}

export function isSameRevealPage(from: URL, to: URL) {
  return /^\/r\/?$/.test(from.pathname) && from.origin === to.origin && from.pathname === to.pathname && from.search === to.search;
}

export async function navigateWithRevealLifecycle(from: URL, to: URL, navigate: () => Promise<void>, notify: () => void) {
  await navigate();
  if (isSameRevealPage(from, to)) notify();
}
