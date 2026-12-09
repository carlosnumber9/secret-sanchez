export type Rect = { top: number; left: number; width: number; height: number };

export function calculateNameFlightGeometry(input: {
  root: Rect;
  rootBorder: { top: number; left: number };
  mouth: { x: number; y: number; rimY: number; width: number };
  target: Rect;
}) {
  const { root, rootBorder, mouth: projectedMouth, target } = input;
  const mouth = {
    x: projectedMouth.x - root.left - rootBorder.left,
    y: projectedMouth.y - root.top - rootBorder.top,
    rimY: projectedMouth.rimY - root.top - rootBorder.top,
    width: projectedMouth.width,
  };
  const targetCenter = {
    x: target.left + target.width / 2 - root.left - rootBorder.left,
    y: target.top + target.height / 2 - root.top - rootBorder.top,
  };
  const startScale = Math.min(1, mouth.width / Math.max(target.width, 1));
  const start = { x: mouth.x, y: mouth.rimY + target.height * startScale / 2 + 2 };
  const emerged = { x: mouth.x, y: mouth.rimY - target.height / 2 - 1 };
  const maskHeight = Math.max(target.height * 2, mouth.width);
  const maskTop = Math.max(0, mouth.rimY - maskHeight);
  return {
    mouth,
    target: targetCenter,
    start,
    emerged,
    startScale,
    mask: { left: mouth.x - mouth.width / 2, top: maskTop, width: mouth.width, height: mouth.rimY - maskTop },
  };
}
