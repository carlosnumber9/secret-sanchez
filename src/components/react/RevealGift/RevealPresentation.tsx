import { Gift } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { gsap } from "gsap";
import type { GiftRevealScene, GiftRevealSceneOptions } from "./gift-reveal-types";
import { coordinateRevealSequence, EXIT_DURATION_SECONDS, EXIT_ZOOM_SCALE, NAME_FLIGHT_EMERGENCE_SECONDS, type RevealResult } from "./reveal-animation";
import RevealConfetti from "./RevealConfetti";
import { startRevealIntroduction } from "./reveal-introduction";
import { calculateNameFlightGeometry } from "./reveal-flight";
import "./RevealGift.css";

type Props = {
  giverName: string;
  receiverName?: string;
  kind: "adult" | "baby";
  opened: boolean;
  opening?: boolean;
  error?: string;
  onOpen?: () => Promise<{ receiverName: string; isCurrent: () => boolean } | null> | string | null | void;
  onOpened?: (result: { receiverName: string; isCurrent: () => boolean }) => void;
};

export default function RevealPresentation({ giverName, receiverName, kind, opened, opening = false, error, onOpen, onOpened }: Props) {
  const rootRef = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const sceneRef = useRef<GiftRevealScene | null>(null);
  const mounted = useRef(true);
  const openingRef = useRef(false);
  const exitRef = useRef<(() => void) | null>(null);
  const cancelIntroRef = useRef<(() => void) | null>(null);
  const cancelSequenceRef = useRef<(() => void) | null>(null);
  const previousCopyTop = useRef<number | null>(null);
  const previousBoxLayout = useRef<{ top: number; left: number; width: number; height: number } | null>(null);
  const [fallback, setFallback] = useState(true);
  const [assetsReady, setAssetsReady] = useState(false);
  const [introStage, setIntroStage] = useState<"blank" | "card" | "content">("blank");
  const [localOpening, setLocalOpening] = useState(false);
  const [animationFinished, setAnimationFinished] = useState(false);
  const [confettiActive, setConfettiActive] = useState(false);
  const [recentered, setRecentered] = useState(false);
  const [flightName, setFlightName] = useState<string | null>(null);

  const completeExit = useCallback(() => {
    const resolve = exitRef.current;
    exitRef.current = null;
    resolve?.();
  }, []);

  useLayoutEffect(() => {
    const previousTop = previousCopyTop.current;
    if (previousTop === null || !copy.current) return;
    previousCopyTop.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !flightName) {
      setFlightName(null);
      setAnimationFinished(true);
      completeExit();
      return;
    }
    const root = rootRef.current;
    const giftBox = box.current;
    if (giftBox && root && previousBoxLayout.current) {
      Object.assign(giftBox.style, {
        position: "absolute",
        top: `${previousBoxLayout.current.top}px`,
        left: `${previousBoxLayout.current.left}px`,
        width: `${previousBoxLayout.current.width}px`,
        height: `${previousBoxLayout.current.height}px`,
      });
      previousBoxLayout.current = null;
    }
    const target = copy.current.querySelector<HTMLElement>(".reveal-gift__name");
    const overlay = root?.querySelector<HTMLElement>(".reveal-gift__flight");
    const mask = root?.querySelector<HTMLElement>(".reveal-gift__flight-mask");
    const mouth = sceneRef.current?.getMouth();
    const boxRect = giftBox?.getBoundingClientRect();
    const rootRect = root?.getBoundingClientRect();
    const targetRect = target?.getBoundingClientRect();
    const geometry = root && mouth && boxRect && rootRect && targetRect && overlay && mask
      ? calculateNameFlightGeometry({
          root: rootRect,
          rootBorder: { top: root.clientTop, left: root.clientLeft },
          mouth,
          target: targetRect,
        })
      : null;
    if (geometry && overlay && mask && target && targetRect) {
      const style = window.getComputedStyle(target);
      Object.assign(overlay.style, {
        width: `${targetRect.width}px`,
        height: `${targetRect.height}px`,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        textAlign: style.textAlign,
        textTransform: style.textTransform,
        whiteSpace: style.whiteSpace,
        overflowWrap: style.overflowWrap,
        wordBreak: style.wordBreak,
        boxSizing: style.boxSizing,
      });
      gsap.set(mask, { ...geometry.mask, overflow: "hidden" });
      gsap.set(overlay, {
        left: geometry.start.x - geometry.mask.left,
        top: geometry.start.y - geometry.mask.top,
        xPercent: -50,
        yPercent: -50,
        scale: geometry.startScale,
      });
    }
    const timeline = gsap.timeline({
      onComplete: () => {
        if (mask) mask.style.overflow = "hidden";
        setFlightName(null);
        setAnimationFinished(true);
        completeExit();
      },
    });
    const finalCopyTop = copy.current.getBoundingClientRect().top;
    timeline.fromTo(copy.current, { y: previousTop - finalCopyTop }, {
      y: 0, duration: EXIT_DURATION_SECONDS, ease: "power2.inOut", clearProps: "transform",
    }, 0);
    if (giftBox) timeline.to(giftBox, { scale: EXIT_ZOOM_SCALE, opacity: 0, duration: EXIT_DURATION_SECONDS, ease: "power2.in" }, 0);
    if (geometry && overlay && mask) {
      timeline.to(overlay, {
        left: geometry.emerged.x - geometry.mask.left,
        top: geometry.emerged.y - geometry.mask.top,
        scale: 1,
        duration: NAME_FLIGHT_EMERGENCE_SECONDS,
        ease: "power2.out",
      }, 0);
      timeline.call(() => { mask.style.overflow = "visible"; }, [], NAME_FLIGHT_EMERGENCE_SECONDS);
      timeline.to(overlay, {
        left: geometry.target.x - geometry.mask.left,
        top: geometry.target.y - geometry.mask.top,
        duration: EXIT_DURATION_SECONDS - NAME_FLIGHT_EMERGENCE_SECONDS,
        ease: "power2.inOut",
      }, NAME_FLIGHT_EMERGENCE_SECONDS);
    }
    const motionChange = () => timeline.progress(1);
    window.addEventListener("resize", motionChange, { once: true });
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", motionChange);
    return () => {
      timeline.kill();
      window.removeEventListener("resize", motionChange);
      motion.removeEventListener("change", motionChange);
      completeExit();
    };
  }, [recentered, flightName, completeExit]);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => {
      sceneRef.current?.setReducedMotion(motion.matches);
      if (motion.matches) {
        cancelIntroRef.current?.();
        cancelIntroRef.current = null;
        setIntroStage("content");
      }
    };
    updateMotion();
    motion.addEventListener("change", updateMotion);
    const canvas = rootRef.current?.querySelector<HTMLCanvasElement>(".reveal-gift__scene");
    const timeout = window.setTimeout(() => {
      if (active) {
        setFallback(true);
        setAssetsReady(true);
      }
    }, 5_500);
    if (canvas) {
      const options: GiftRevealSceneOptions = { onUnavailable: () => { if (active) setFallback(true); } };
      void import("./gift-reveal-scene").then(({ createGiftRevealScene }) => {
        if (!active || !canvas.isConnected) return;
        const scene = createGiftRevealScene(canvas, options);
        sceneRef.current = scene;
        scene.setIdleEnabled(false);
        scene.setReducedMotion(motion.matches);
        void scene.ready.then((ready) => {
          if (!active) return;
          window.clearTimeout(timeout);
          setFallback(!ready);
          setAssetsReady(true);
        });
      }).catch(() => {
        if (active) {
          window.clearTimeout(timeout);
          setFallback(true);
          setAssetsReady(true);
        }
      });
    } else {
      setAssetsReady(true);
    }
    return () => {
      active = false;
      mounted.current = false;
      window.clearTimeout(timeout);
      motion.removeEventListener("change", updateMotion);
      cancelSequenceRef.current?.();
      cancelSequenceRef.current = null;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setIdleEnabled(
      assetsReady && !fallback && introStage === "content" && !localOpening && !opening && !opened && !animationFinished,
    );
  }, [assetsReady, fallback, introStage, localOpening, opening, opened, animationFinished]);

  useEffect(() => {
    if (!animationFinished) return;
    sceneRef.current?.dispose();
    sceneRef.current = null;
  }, [animationFinished]);

  useEffect(() => {
    if (!assetsReady) return;
    let active = true;
    let readinessTimer: number | undefined;
    let removeLoadListener = () => {};
    const pageReady = document.readyState === "complete"
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          const handleLoad = () => resolve();
          window.addEventListener("load", handleLoad, { once: true });
          removeLoadListener = () => window.removeEventListener("load", handleLoad);
        });
    void Promise.race([
      Promise.all([pageReady, document.fonts?.ready ?? Promise.resolve()]).then(() => {}),
      new Promise<void>((resolve) => { readinessTimer = window.setTimeout(resolve, 800); }),
    ]).then(() => {
      if (readinessTimer !== undefined) window.clearTimeout(readinessTimer);
      removeLoadListener();
      removeLoadListener = () => {};
      if (!active) return;
      const root = rootRef.current;
      const content = copy.current;
      const gift = box.current;
      if (!root || !content || !gift || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setIntroStage("content"); return; }
      gsap.set([root, gift, content], { scale: 0, transformOrigin: "50% 50%" });
      gsap.set([gift, content], { opacity: 0 });
      cancelIntroRef.current = startRevealIntroduction(gsap.timeline(), {
        card: root, box: gift, content: content,
        clear: () => gsap.set([root, gift, content], { clearProps: "transform,opacity" }),
        onCard: () => setIntroStage("card"),
        onComplete: () => { cancelIntroRef.current = null; setIntroStage("content"); },
      });
    });
    return () => {
      active = false;
      if (readinessTimer !== undefined) window.clearTimeout(readinessTimer);
      removeLoadListener();
      cancelIntroRef.current?.();
      cancelIntroRef.current = null;
    };
  }, [assetsReady]);

  const finishPresentation = () => {
    previousCopyTop.current = null;
    setRecentered(false);
    setFlightName(null);
    setAnimationFinished(true);
  };

  const handleOpen = async () => {
    if (!onOpen || localOpening || opening || openingRef.current || introStage !== "content") return;
    openingRef.current = true;
    setLocalOpening(true);
    sceneRef.current?.setIdleEnabled(false);
    const open = Promise.resolve().then(async (): Promise<RevealResult | null> => {
      const result = await onOpen();
      if (typeof result === "string") return { receiverName: result, isCurrent: () => true };
      return result ?? null;
    });
    const playVisual = async () => {
      const scene = sceneRef.current;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!scene || reduced) return;
      await scene.playOpening();
    };
    const isReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sequence = coordinateRevealSequence(playVisual, open, {
      reducedMotion: () => isReducedMotion() || !sceneRef.current?.getMouth(),
      isActive: () => mounted.current,
      onReveal: (result) => onOpened?.(result),
      onConfetti: () => setConfettiActive(true),
      onExit: (result) => {
        setFlightName(result.receiverName);
        if (isReducedMotion() || !sceneRef.current?.getMouth()) {
          setFlightName(null);
          setAnimationFinished(true);
          return Promise.resolve();
        }
        const giftBox = box.current;
        const root = rootRef.current;
        if (giftBox && root) {
          const boxRect = giftBox.getBoundingClientRect();
          const rootRect = root.getBoundingClientRect();
          previousBoxLayout.current = {
            top: boxRect.top - rootRect.top - root.clientTop,
            left: boxRect.left - rootRect.left - root.clientLeft,
            width: boxRect.width,
            height: boxRect.height,
          };
        }
        previousCopyTop.current = copy.current?.getBoundingClientRect().top ?? null;
        setRecentered(true);
        return new Promise<void>((resolve) => { exitRef.current = resolve; });
      },
      onReset: () => {
        setConfettiActive(false);
        setFlightName(null);
        setRecentered(false);
        setAnimationFinished(false);
        sceneRef.current?.reset();
        sceneRef.current?.setIdleEnabled(true);
      },
      onAnimationEnd: finishPresentation,
      onFailure: () => {
        openingRef.current = false;
        setLocalOpening(false);
        sceneRef.current?.reset();
        sceneRef.current?.setIdleEnabled(true);
      },
    });
    cancelSequenceRef.current = sequence.cancel;
    await sequence.promise;
    cancelSequenceRef.current = null;
    if (!mounted.current) return;
    openingRef.current = false;
    setLocalOpening(false);
  };

  const instruction = opening || localOpening
    ? "Abriendo tu regalo..."
    : error ? "No se pudo abrir. Toca el regalo para revelar su nombre."
      : "Toca el regalo para revelar su nombre";

  return <section ref={rootRef} className={`reveal-gift reveal-gift--intro-${introStage}${recentered ? " reveal-gift--recentered" : ""}${animationFinished ? " reveal-gift--finished" : ""}`} aria-busy={introStage !== "content" || localOpening || opening}>
    {confettiActive && <RevealConfetti active={confettiActive} />}
    {!animationFinished && <div ref={box} className="reveal-gift__box">
      <button ref={button} className="reveal-gift__gift-button" type="button" aria-label="Toca el regalo para revelar su nombre" aria-busy={localOpening || opening}
        disabled={introStage !== "content" || localOpening || opening || opened || !onOpen} onClick={() => void handleOpen()}>
        <canvas className="reveal-gift__scene" aria-hidden="true" />
        {fallback && <Gift className="reveal-gift__fallback" size={140} aria-hidden="true" />}
      </button>
      </div>}
    <div className="reveal-gift__copy" ref={copy}>
      <p className="reveal-gift__greeting" style={{ "--reveal-text-length": giverName.length + (opened ? 1 : 5) } as CSSProperties}>{opened ? `${giverName},` : `Hola ${giverName}`}</p>
      <h1>{opened ? "Regalas a..." : kind === "baby" ? "Eres el amigo invisible de un bebé" : "Tu Amigo Invisible de Reyes está preparado"}</h1>
      {error && <p className="reveal-gift__error" role="alert">{error}</p>}
      {opened || flightName !== null
        ? <strong className={`reveal-gift__name${flightName !== null ? " reveal-gift__name--in-flight" : ""}`} style={{ "--reveal-text-length": (receiverName ?? flightName)?.length ?? 1 } as CSSProperties} aria-live={flightName === null ? "polite" : undefined}>{receiverName ?? flightName}</strong>
        : <p className="reveal-gift__instruction" role={error ? "status" : undefined}>{instruction}</p>}
    </div>
    {flightName !== null && <div className="reveal-gift__flight-mask" aria-hidden="true"><span className="reveal-gift__flight">{flightName}</span></div>}
  </section>;
}
