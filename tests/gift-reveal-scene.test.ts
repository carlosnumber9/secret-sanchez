import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import {
  applyGiftRevealPose,
  frameGiftCamera,
  getOpeningYaw,
  idleGiftPose,
  openGiftPose,
  projectGiftMouth,
  shouldAnimateGift,
} from "../src/components/react/RevealGift/gift-reveal-motion";

test("gift reveal poses restore the lid and finish with the lid lifted and tilted", () => {
  const root = new THREE.Group();
  const lid = new THREE.Group();
  const baseLidY = 0.3;

  applyGiftRevealPose(root, lid, openGiftPose, baseLidY);
  assert.equal(root.rotation.y, Math.PI * 4);
  assert.equal(lid.position.y, baseLidY + openGiftPose.lidLift);
  assert.equal(lid.rotation.x, openGiftPose.lidTilt);

  applyGiftRevealPose(root, lid, idleGiftPose, baseLidY);
  assert.equal(root.position.y, 0);
  assert.equal(root.rotation.y, 0);
  assert.equal(lid.position.y, baseLidY);
  assert.equal(lid.rotation.x, 0);
});

test("idle rendering stops for frozen, opened, reduced-motion, and hidden scenes", () => {
  const baseline = {
    visible: true,
    idleEnabled: true,
    opening: false,
    opened: false,
    reducedMotion: false,
  };
  assert.equal(shouldAnimateGift(baseline), true);
  assert.equal(shouldAnimateGift({ ...baseline, idleEnabled: false }), false);
  assert.equal(shouldAnimateGift({ ...baseline, opened: true }), false);
  assert.equal(shouldAnimateGift({ ...baseline, reducedMotion: true }), false);
  assert.equal(shouldAnimateGift({ ...baseline, visible: false }), false);
  assert.equal(shouldAnimateGift({ ...baseline, opening: true }), true);
});

test("opening yaw finishes on a front-facing full turn from the current idle angle", () => {
  const target = getOpeningYaw(0.7);
  assert.ok(target > 0.7);
  assert.equal(target % (Math.PI * 2), 0);
});

test("mouth projection uses transformed world anchors and the canvas viewport", () => {
  const canvas = {
    getBoundingClientRect: () => ({
      left: 30,
      top: 50,
      right: 430,
      bottom: 450,
      width: 400,
      height: 400,
    }),
  } as HTMLCanvasElement;
  const root = new THREE.Group();
  root.scale.setScalar(2);
  root.position.set(0.2, 0.1, 0);
  const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 100);
  camera.position.set(0, 1, 5);
  camera.lookAt(0, 0.7, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  const projection = projectGiftMouth(canvas, camera, root, 0);

  assert.ok(projection);
  assert.ok(projection.x > 30 && projection.x < 430);
  assert.ok(projection.y > 50 && projection.y < 450);
  assert.ok(projection.width > 0);
  assert.notEqual(projection.rimY, projection.y);
  assert.equal(projectGiftMouth(
    { getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }) } as HTMLCanvasElement,
    camera,
    root,
    0,
  ), null);
});

test("actual gift mesh bounds fit the idle and open camera frames at all stage aspects", () => {
  const bytes = readFileSync(join(process.cwd(), "public/models/holiday/present-a-cube.glb"));
  let chunkOffset = 12;
  let gltf: {
    nodes: Array<{ name?: string; mesh?: number; children?: number[]; translation?: number[] }>;
    meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>;
    accessors: Array<{ min: number[]; max: number[] }>;
  } | undefined;
  while (chunkOffset < bytes.length) {
    const length = bytes.readUInt32LE(chunkOffset);
    const type = bytes.readUInt32LE(chunkOffset + 4);
    chunkOffset += 8;
    if (type === 0x4e4f534a) gltf = JSON.parse(bytes.toString("utf8", chunkOffset, chunkOffset + length));
    chunkOffset += length;
  }
  assert.ok(gltf);
  const bodyNode = gltf.nodes.find((node) => node.name === "present-a-cube");
  const lidNode = gltf.nodes.find((node) => node.name === "lid");
  assert.ok(bodyNode?.mesh !== undefined && lidNode?.mesh !== undefined);
  const corners = (meshIndex: number) => {
    const accessorIndex = gltf!.meshes[meshIndex].primitives[0].attributes.POSITION;
    const bounds = gltf!.accessors[accessorIndex];
    return [0, 1].flatMap((x) =>
      [0, 1].flatMap((y) =>
        [0, 1].map((z) => new THREE.Vector3(
          x ? bounds.max[0] : bounds.min[0],
          y ? bounds.max[1] : bounds.min[1],
          z ? bounds.max[2] : bounds.min[2],
        )),
      ),
    );
  };
  const bodyCorners = corners(bodyNode.mesh);
  let closedHeightAtFourByThree = 0;
  for (const pose of [idleGiftPose, openGiftPose]) {
    const lidTransform = new THREE.Object3D();
    lidTransform.position.set(...(lidNode.translation as [number, number, number]));
    lidTransform.position.y += pose.lidLift;
    lidTransform.rotation.x = pose.lidTilt;
    lidTransform.updateMatrix();
    const modelPoints = [
      ...bodyCorners,
      ...corners(lidNode.mesh).map((point) => point.applyMatrix4(lidTransform.matrix)),
    ].map((point) => point.multiplyScalar(2.65));

    const openness = pose === idleGiftPose ? 0 : 1;
    for (const aspect of [4 / 3, 1, 0.5]) {
      const camera = new THREE.PerspectiveCamera(33, aspect, 0.1, 100);
      frameGiftCamera(camera, aspect, openness);
      const ys: number[] = [];
      for (const point of modelPoints) {
        const projected = point.clone().project(camera);
        assert.ok(projected.x > -1 && projected.x < 1, `x clipped at aspect ${aspect}: ${projected.x}`);
        assert.ok(projected.y > -1 && projected.y < 1, `y clipped at aspect ${aspect}: ${projected.y}`);
        ys.push(projected.y);
      }
      if (openness === 0 && aspect === 4 / 3) {
        closedHeightAtFourByThree = Math.max(...ys) - Math.min(...ys);
      }
    }
  }
  assert.ok(closedHeightAtFourByThree > 0.35);
});
