/**
 * Scroll reveal, shared by every page through BaseLayout.
 *
 *   <div data-reveal>…</div>            the element itself fades up once
 *   <div data-reveal="stagger">…</div>  its children fade up one after another
 *
 * Only content that starts below the fold is hidden, so nothing visible on
 * arrival ever blinks, and nothing is hidden at all without JavaScript or
 * with reduced motion. Each element animates once per visit.
 */
import { animate, stagger } from "animejs";
import { onPage } from "./lifecycle";

const DIST = 14; // px of rise
const DUR = 460; // ms per element
const GAP = 70; // ms between staggered children

onPage(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const targets = (el: HTMLElement) =>
    el.dataset.reveal === "stagger" ? (Array.from(el.children) as HTMLElement[]) : [el];

  const hidden: HTMLElement[] = [];
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const els = targets(e.target as HTMLElement);
        animate(els, {
          opacity: [0, 1],
          translateY: [DIST, 0],
          duration: DUR,
          delay: stagger(GAP),
          ease: "outCubic",
          onComplete: () => els.forEach((n) => n.style.removeProperty("transform")),
        });
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );

  document.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
    if (el.getBoundingClientRect().top < innerHeight) return; // already on screen
    for (const t of targets(el)) {
      t.style.opacity = "0";
      hidden.push(t);
    }
    io.observe(el);
  });

  return () => {
    io.disconnect();
    hidden.forEach((t) => (t.style.opacity = ""));
  };
});
