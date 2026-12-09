export type GiftMouthProjection = {
  x: number;
  y: number;
  rimY: number;
  width: number;
};

export type GiftRevealScene = {
  ready: Promise<boolean>;
  playOpening: () => Promise<void>;
  reset: () => void;
  setIdleEnabled: (enabled: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  getMouth: () => GiftMouthProjection | null;
  dispose: () => void;
};

export type GiftRevealSceneOptions = {
  onUnavailable?: () => void;
};
