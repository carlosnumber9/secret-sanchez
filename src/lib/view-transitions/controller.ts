type Tween = { kill(): void };

export function createViewTransitions<View>(options: {
  animate(view: View, phase: "outgoing" | "incoming", done: () => void): Tween;
  prepare(view: View): void;
  restore(view: View): void;
  reducedMotion(): boolean;
}) {
  let generation = 0;
  let staged: View | undefined;
  let active: { tweens: Tween[]; cleanup(): void } | undefined;

  function reset() {
    const previous = active;
    active = undefined;
    try {
      previous?.tweens.forEach((tween) => tween.kill());
    } finally {
      previous?.cleanup();
      if (staged) options.restore(staged);
      staged = undefined;
    }
  }

  return {
    begin() { generation++; reset(); return generation; },
    isCurrent(id: number) { return id === generation; },
    prepare(view: View | null) {
      if (view && !options.reducedMotion()) {
        staged = view;
        options.prepare(view);
      }
    },
    play(incoming: View | null, outgoing: View | null = null, removeOutgoing = () => {}) {
      reset();
      if (!incoming || options.reducedMotion()) {
        if (incoming) options.restore(incoming);
        removeOutgoing();
        return Promise.resolve();
      }
      return new Promise<void>((resolve, reject) => {
        let remaining = outgoing ? 2 : 1;
        let removed = false;
        const remove = () => {
          if (!removed) { removed = true; removeOutgoing(); }
        };
        const current = {
          tweens: [] as Tween[],
          cleanup() {
            options.restore(incoming);
            remove();
            resolve();
          }
        };
        active = current;
        const complete = (phase: "incoming" | "outgoing") => {
          if (active !== current) return;
          if (phase === "outgoing") remove();
          if (--remaining === 0) {
            active = undefined;
            current.cleanup();
          }
        };
        try {
          options.prepare(incoming);
          if (outgoing) current.tweens.push(options.animate(outgoing, "outgoing", () => complete("outgoing")));
          current.tweens.push(options.animate(incoming, "incoming", () => complete("incoming")));
        } catch (error) {
          current.tweens.forEach((tween) => tween.kill());
          active = undefined;
          options.restore(incoming);
          remove();
          reject(error);
        }
      });
    },
    cancel() { generation++; reset(); return generation; }
  };
}
