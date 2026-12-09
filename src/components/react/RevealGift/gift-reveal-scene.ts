import { gsap } from "gsap";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type {
  GiftMouthProjection,
  GiftRevealScene,
  GiftRevealSceneOptions,
} from "./gift-reveal-types";
import {
  applyGiftRevealPose,
  frameGiftCamera,
  getOpeningYaw,
  idleGiftPose,
  openGiftPose,
  projectGiftMouth,
} from "./gift-reveal-motion";

const READY_TIMEOUT_MS = 5000;
const MODEL_URL = "/models/holiday/present-a-cube.glb";

export function createGiftRevealScene(
  canvas: HTMLCanvasElement,
  options: GiftRevealSceneOptions = {},
): GiftRevealScene {
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let gift: THREE.Group | null = null;
  let lid: THREE.Object3D | null = null;
  let timeline: gsap.core.Timeline | null = null;
  let raf = 0;
  let disposed = false;
  let failed = false;
  let unavailableNotified = false;
  let readySettled = false;
  let readyTimeout: ReturnType<typeof setTimeout> | null = null;
  let idleEnabled = true;
  let reducedMotion = false;
  let opening = false;
  let opened = false;
  let pendingOpen: (() => void) | null = null;
  let baseLidY = 0;
  let cameraAspect = 1;
  let cameraOpenness = 0;
  let idleTime = 0;
  let previousFrame = 0;
  let pausedForVisibility = false;
  const resources = {
    geometries: new Set<THREE.BufferGeometry>(),
    materials: new Set<THREE.Material>(),
    textures: new Set<THREE.Texture>(),
  };
  let resolveReady!: (ready: boolean) => void;
  const ready = new Promise<boolean>((resolve) => {
    resolveReady = resolve;
  });

  const settleReady = (value: boolean) => {
    if (readySettled) return;
    readySettled = true;
    if (readyTimeout) clearTimeout(readyTimeout);
    readyTimeout = null;
    resolveReady(value);
  };
  const notifyUnavailable = () => {
    if (unavailableNotified) return;
    unavailableNotified = true;
    try {
      options.onUnavailable?.();
    } catch {
      return;
    }
  };
  const settleOpening = () => {
    const resolve = pendingOpen;
    pendingOpen = null;
    opening = false;
    resolve?.();
  };
  const collectAndDispose = (object: THREE.Object3D) => {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.geometry) return;
      resources.geometries.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material) continue;
        resources.materials.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) resources.textures.add(value);
        }
      }
    });
    resources.geometries.forEach((geometry) => geometry.dispose());
    resources.materials.forEach((material) => material.dispose());
    resources.textures.forEach((texture) => texture.dispose());
    resources.geometries.clear();
    resources.materials.clear();
    resources.textures.clear();
  };
  const pauseLoop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  const visible = () => document.visibilityState !== "hidden";
  const canIdleAnimate = () => visible() && idleEnabled && !opening && !opened && !reducedMotion;
  const renderOnce = () => {
    if (disposed || failed || !renderer || !scene || !camera) return;
    try {
      renderer.render(scene, camera);
    } catch {
      fail();
    }
  };
  const render = (now: number) => {
    raf = 0;
    if (disposed || failed || !renderer || !scene || !camera) return;
    const delta = previousFrame ? Math.min((now - previousFrame) / 1000, 0.05) : 0;
    previousFrame = now;
    if (idleEnabled && !opening && !opened && !reducedMotion && gift) {
      idleTime += delta;
      gift.position.y = Math.sin(idleTime * 1.7) * 0.025;
      gift.rotation.y += delta * 0.35;
    }
    renderOnce();
    if (canIdleAnimate()) raf = requestAnimationFrame(render);
  };
  const startLoop = () => {
    if (canIdleAnimate() && !raf && !disposed && !failed) {
      previousFrame = 0;
      raf = requestAnimationFrame(render);
    } else renderOnce();
  };
  const resize = () => {
    if (!renderer || !camera || disposed) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(rect.width, rect.height, false);
    cameraAspect = rect.width / rect.height;
    frameGiftCamera(camera, cameraAspect, cameraOpenness);
    renderOnce();
  };
  const fail = () => {
    if (disposed || failed) return;
    failed = true;
    timeline?.kill();
    timeline = null;
    pauseLoop();
    observer?.disconnect();
    observer = null;
    if (gift) collectAndDispose(gift);
    gift = null;
    lid = null;
    renderer?.dispose();
    renderer = null;
    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextcreationerror", onWebglError);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    settleReady(false);
    settleOpening();
    notifyUnavailable();
  };
  const onContextLost = (event: Event) => {
    event.preventDefault();
    fail();
  };

  let observer: ResizeObserver | null = null;
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      pausedForVisibility = Boolean(timeline?.isActive());
      if (pausedForVisibility) timeline?.pause();
      pauseLoop();
    } else {
      if (pausedForVisibility) timeline?.resume();
      pausedForVisibility = false;
      startLoop();
    }
  };
  const onWebglError = () => fail();
  canvas.addEventListener("webglcontextlost", onContextLost);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("webglcontextcreationerror", onWebglError);

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
      depth: true,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff2dc, 0x55403a, 2.1));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    keyLight.position.set(-3, 5, 4);
    scene.add(keyLight);
    camera = new THREE.PerspectiveCamera(33, 1, 0.1, 100);
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    startLoop();
    readyTimeout = setTimeout(fail, READY_TIMEOUT_MS);
    new GLTFLoader().load(
      MODEL_URL,
      (gltf) => {
        if (disposed || failed) {
          collectAndDispose(gltf.scene);
          return;
        }
        const model = gltf.scene;
        const body = model.getObjectByName("present-a-cube");
        const modelLid = model.getObjectByName("lid");
        if (!body || !modelLid) {
          collectAndDispose(model);
          fail();
          return;
        }
        const holder = new THREE.Group();
        holder.add(model);
        holder.scale.setScalar(2.65);
        gift = holder;
        lid = modelLid;
        baseLidY = lid.position.y;
        const interior = new THREE.Mesh(
          new THREE.PlaneGeometry(0.35, 0.35),
          new THREE.MeshBasicMaterial({ color: 0x35211e, side: THREE.DoubleSide }),
        );
        interior.rotation.x = -Math.PI / 2;
        interior.position.set(0, 0.295, 0);
        model.add(interior);
        scene?.add(holder);
        applyGiftRevealPose(holder, lid, idleGiftPose, baseLidY);
        settleReady(true);
        renderOnce();
      },
      undefined,
      fail,
    );
  } catch {
    fail();
  }

  return {
    ready,
    playOpening: () => {
      if (disposed || failed || !gift || !lid || !readySettled) return Promise.resolve();
      if (opened) return Promise.resolve();
      if (opening && pendingOpen) {
        const previous = pendingOpen;
        return new Promise<void>((resolve) => {
          pendingOpen = () => {
            previous();
            resolve();
          };
        });
      }
      opening = true;
      idleEnabled = false;
      pauseLoop();
      timeline?.kill();
      return new Promise<void>((resolve) => {
        pendingOpen = resolve;
        if (reducedMotion) {
          applyGiftRevealPose(gift!, lid!, openGiftPose, baseLidY);
          cameraOpenness = 1;
          if (camera) frameGiftCamera(camera, cameraAspect, cameraOpenness);
          opened = true;
          settleOpening();
          renderOnce();
          return;
        }
        const cameraFrame = { openness: cameraOpenness };
        timeline = gsap.timeline({
          onComplete: () => {
            opened = true;
            settleOpening();
            renderOnce();
          },
          onUpdate: renderOnce,
        });
        timeline.to(gift!.rotation, {
          y: getOpeningYaw(gift!.rotation.y),
          duration: 1.15,
          ease: "power2.inOut",
        });
        timeline.to(cameraFrame, {
          openness: 1,
          duration: 0.45,
          ease: "power2.inOut",
          onUpdate: () => {
            cameraOpenness = cameraFrame.openness;
            if (camera) frameGiftCamera(camera, cameraAspect, cameraOpenness);
          },
        }, "<");
        timeline.to(gift!.position, { y: 0.07, duration: 0.15, ease: "power2.out" });
        timeline.to(gift!.position, { y: 0, duration: 0.2, ease: "bounce.out" });
        timeline.to(lid!.position, { y: baseLidY + openGiftPose.lidLift, duration: 0.62, ease: "power3.out" });
        timeline.to(lid!.rotation, { x: openGiftPose.lidTilt, duration: 0.62, ease: "power3.out" }, "<");
      });
    },
    reset: () => {
      timeline?.kill();
      timeline = null;
      settleOpening();
      opening = false;
      opened = false;
      idleTime = 0;
      if (gift && lid) applyGiftRevealPose(gift, lid, idleGiftPose, baseLidY);
      cameraOpenness = 0;
      if (camera) frameGiftCamera(camera, cameraAspect, cameraOpenness);
      startLoop();
    },
    setIdleEnabled: (enabled) => {
      idleEnabled = enabled;
      startLoop();
    },
    setReducedMotion: (reduced) => {
      reducedMotion = reduced;
      if (!reduced || disposed || failed) {
        if (!reduced) startLoop();
        return;
      }
      pauseLoop();
      if (opening && gift && lid) {
        timeline?.kill();
        timeline = null;
        applyGiftRevealPose(gift, lid, openGiftPose, baseLidY);
        cameraOpenness = 1;
        if (camera) frameGiftCamera(camera, cameraAspect, cameraOpenness);
        opened = true;
        settleOpening();
      }
      renderOnce();
    },
    getMouth: (): GiftMouthProjection | null => {
      if (!gift || !lid || !camera || !opened || disposed || failed) return null;
      camera.updateMatrixWorld(true);
      renderOnce();
      if (!gift || !camera || failed || disposed) return null;
      return projectGiftMouth(canvas, camera, gift, 0);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      timeline?.kill();
      timeline = null;
      observer?.disconnect();
      observer = null;
      pauseLoop();
      if (readyTimeout) clearTimeout(readyTimeout);
      settleReady(false);
      settleOpening();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextcreationerror", onWebglError);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (gift) collectAndDispose(gift);
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = null;
      gift = null;
      lid = null;
    },
  };
}
