import { MathUtils, Vector3, type Camera, type Object3D, type PerspectiveCamera } from "three";

export type GiftRevealPose = {
  yaw: number;
  hop: number;
  lidLift: number;
  lidTilt: number;
};

export const idleGiftPose: GiftRevealPose = {
  yaw: 0,
  hop: 0,
  lidLift: 0,
  lidTilt: 0,
};

export const openGiftPose: GiftRevealPose = {
  yaw: Math.PI * 4,
  hop: 0,
  lidLift: 0.32,
  lidTilt: -0.78,
};

export function getOpeningYaw(startYaw: number): number {
  const fullTurn = Math.PI * 2;
  return Math.ceil((startYaw + fullTurn) / fullTurn) * fullTurn;
}

export function shouldAnimateGift({
  visible,
  idleEnabled,
  opening,
  opened,
  reducedMotion,
}: {
  visible: boolean;
  idleEnabled: boolean;
  opening: boolean;
  opened: boolean;
  reducedMotion: boolean;
}): boolean {
  return visible && !reducedMotion && (opening || (idleEnabled && !opened));
}

export function frameGiftCamera(
  camera: PerspectiveCamera,
  aspect: number,
  openness = 0,
): void {
  const targetY = MathUtils.lerp(0.75, 1.15, openness);
  const target = new Vector3(0, targetY, 0);
  const direction = new Vector3(2.4, 1.8 - targetY, 4).normalize();
  camera.aspect = aspect;
  const fit = MathUtils.lerp(5.1, 7.4, openness) / Math.min(aspect, 1);
  camera.position.copy(target).addScaledVector(direction, fit);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

export function applyGiftRevealPose(
  root: Object3D,
  lid: Object3D,
  pose: GiftRevealPose,
  baseLidY: number,
): void {
  root.rotation.y = pose.yaw;
  root.position.y = pose.hop;
  lid.position.y = baseLidY + pose.lidLift;
  lid.rotation.x = pose.lidTilt;
}

export function projectGiftMouth(
  canvas: HTMLCanvasElement,
  camera: Camera,
  root: Object3D,
  width: number,
): { x: number; y: number; rimY: number; width: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  root.updateWorldMatrix(true, true);
  const center = root.localToWorld(new Vector3(0, 0.24, 0.2));
  const left = root.localToWorld(new Vector3(-0.2, 0.3, 0.2));
  const right = root.localToWorld(new Vector3(0.2, 0.3, 0.2));
  const rim = root.localToWorld(new Vector3(0, 0.3, 0.2));
  center.project(camera);
  left.project(camera);
  right.project(camera);
  rim.project(camera);
  const px = (point: Vector3) => ({
    x: rect.left + ((point.x + 1) / 2) * rect.width,
    y: rect.top + ((1 - point.y) / 2) * rect.height,
  });
  const projectedCenter = px(center);
  const projectedLeft = px(left);
  const projectedRight = px(right);
  const projectedRim = px(rim);
  const projectedWidth = Math.hypot(
    projectedRight.x - projectedLeft.x,
    projectedRight.y - projectedLeft.y,
  );
  if (
    !Number.isFinite(projectedCenter.x) ||
    !Number.isFinite(projectedCenter.y) ||
    projectedCenter.x < rect.left ||
    projectedCenter.x > rect.right ||
    projectedCenter.y < rect.top ||
    projectedCenter.y > rect.bottom
  ) {
    return null;
  }
  return {
    x: projectedCenter.x,
    y: projectedCenter.y,
    rimY: projectedRim.y,
    width: projectedWidth || width,
  };
}
