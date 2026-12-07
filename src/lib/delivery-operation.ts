import { interruptibleDelay } from "./async-lifetime";

type Attempt = { signature: string; key: string; cursor: number; drawId?: string };

export function createDeliveryOperation() {
  let busy = false;
  let needsRefresh = false;
  const initial = { busy: false, needsRefresh: false };
  let snapshot = initial;
  const listeners = new Set<() => void>();
  const publish = () => { snapshot = { busy, needsRefresh }; for (const listener of listeners) listener(); };
  return {
    attempt: { current: null as Attempt | null },
    snapshot: () => snapshot,
    serverSnapshot: () => initial,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    isBusy: () => busy,
    needsRefresh: () => needsRefresh,
    interrupt() { needsRefresh = true; publish(); },
    refreshed() { needsRefresh = false; publish(); },
    acquire() {
      if (busy || needsRefresh) return null;
      busy = true;
      publish();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        busy = false;
        publish();
      };
    }
  };
}

export async function runDeliveryBatches(
  completion: { isCurrent(): boolean; signal: AbortSignal },
  batch: () => Promise<number | null>
) {
  while (completion.isCurrent()) {
    const delay = await batch();
    if (!completion.isCurrent()) return false;
    if (delay === null) return true;
    if (delay > 0 && !await interruptibleDelay(delay, completion.signal)) return false;
  }
  return false;
}

const operations = new Map<string, ReturnType<typeof createDeliveryOperation>>();

export function deliveryOperation(editionId: string) {
  if (typeof window === "undefined") return createDeliveryOperation();
  let operation = operations.get(editionId);
  if (!operation) {
    operation = createDeliveryOperation();
    operations.set(editionId, operation);
  }
  return operation;
}
