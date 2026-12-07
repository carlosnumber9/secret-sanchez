type RevealContext = { token: string | null; entry: unknown; path: string; search: string };

export function createRevealRequests(context: () => RevealContext) {
  let active: AbortController | undefined;
  function stop() {
    const previous = active;
    active = undefined;
    previous?.abort();
  }
  return {
    stop,
    begin() {
      stop();
      const origin = context();
      if (!origin.token || !/^\/r\/?$/.test(origin.path)) return null;
      const controller = new AbortController();
      active = controller;
      return {
        token: origin.token,
        entry: origin.entry,
        signal: controller.signal,
        abort: () => controller.abort(),
        isCurrent() {
          const current = context();
          return active === controller && current.token === origin.token && current.entry === origin.entry &&
            current.path === origin.path && current.search === origin.search;
        },
        finish() { if (active === controller) active = undefined; }
      };
    }
  };
}
