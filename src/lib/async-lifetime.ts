export function createAsyncLifetime() {
  let generation = 0;
  let active = true;
  let controller = new AbortController();
  function invalidate() {
    generation++;
    controller.abort();
    controller = new AbortController();
  }
  return {
    activate() { invalidate(); active = true; },
    dispose() { active = false; invalidate(); },
    capture() {
      const current = generation;
      return { signal: controller.signal, isCurrent: () => active && generation === current };
    }
  };
}

export function interruptibleDelay(milliseconds: number, signal: AbortSignal) {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const finish = (completed: boolean) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(completed);
    };
    const cancel = () => finish(false);
    const timer = setTimeout(() => finish(true), milliseconds);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
