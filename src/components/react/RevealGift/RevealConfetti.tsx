import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { gsap } from "gsap";

const PIECES = Array.from({ length: 24 }, (_, index) => index);
const COLORS = ["#fff2b3", "#ffd6d6", "#ffffff", "#ffbd85"];

export default function RevealConfetti({ active }: { active: boolean }) {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active || !layer.current) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let context: gsap.Context | undefined;
    const updateMotion = () => {
      context?.revert();
      context = undefined;
      if (motion.matches) return;
      context = gsap.context(() => {
        const fallDistance = layer.current?.clientHeight ?? window.innerHeight;
        const pieces = gsap.utils.toArray<HTMLElement>(".reveal-gift__confetti-piece", layer.current);
        pieces.forEach((piece) => {
          const drift = gsap.utils.random(-46, 46);
          const duration = gsap.utils.random(3.2, 6.4);
          gsap.timeline({ repeat: -1, delay: gsap.utils.random(0, 1.8) })
            .fromTo(piece, {
              x: gsap.utils.random(-12, 12),
              y: -16,
              rotation: gsap.utils.random(-80, 80),
              opacity: gsap.utils.random(0.55, 0.95),
            }, {
              keyframes: [
                { x: drift * 0.35, y: fallDistance * 0.32, rotation: `+=${gsap.utils.random(90, 240)}`, ease: "none" },
                { x: drift, y: fallDistance * 0.7, rotation: `+=${gsap.utils.random(100, 260)}`, ease: "none" },
                { x: drift * 0.5, y: fallDistance + 16, rotation: `+=${gsap.utils.random(90, 240)}`, ease: "none" },
              ],
              duration,
              ease: "none",
            });
        });
      }, layer);
    };
    motion.addEventListener("change", updateMotion);
    updateMotion();
    return () => {
      motion.removeEventListener("change", updateMotion);
      context?.revert();
    };
  }, [active]);

  return <div className="reveal-gift__confetti" ref={layer} aria-hidden="true">
    {PIECES.map((piece) => <span
      className="reveal-gift__confetti-piece"
      key={piece}
      style={{
        left: `${((piece * 47) % 97) + 1}%`,
        width: `${gsap.utils.random(3, 7)}px`,
        height: `${gsap.utils.random(7, 13)}px`,
        backgroundColor: COLORS[piece % COLORS.length],
        "--piece-tilt": `${(piece % 2 ? 1 : -1) * gsap.utils.random(8, 24)}deg`,
      } as CSSProperties}
    />)}
  </div>;
}
