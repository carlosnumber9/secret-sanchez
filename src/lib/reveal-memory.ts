export function createRevealMemory() {
  const tokens = new Map<number, string>();
  return {
    consume(index: number | undefined, fragment: string) {
      const token = fragment.replace(/^#/, "");
      if (token && typeof index === "number") tokens.set(index, token);
      return token || (typeof index === "number" ? tokens.get(index) : undefined) || "";
    },
    forget(index: number | undefined) {
      if (typeof index === "number") tokens.delete(index);
    },
    pruneAfter(index: number) {
      for (const key of tokens.keys()) if (key > index) tokens.delete(key);
    },
    clear() { tokens.clear(); }
  };
}

export const revealMemory = createRevealMemory();
