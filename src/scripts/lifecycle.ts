/**
 * Page lifecycle for scripts under Astro's <ClientRouter /> (view
 * transitions). With the router, navigating between pages swaps the
 * <body> instead of reloading, so a bundled <script> only runs once.
 * Anything that looks up elements, starts timers or adds listeners must
 * run again for every page it lands on, and tidy up before it leaves.
 *
 *   import { onPage } from "../../scripts/lifecycle";
 *   onPage(() => {
 *     const id = setInterval(tick, 1000);
 *     return () => clearInterval(id); // runs before the next swap
 *   });
 *
 * init runs once per page: straight away for the page the script first
 * loads on, then after every navigation (astro:page-load). The <body> is a
 * new element on every page, so it doubles as the "already ran" key.
 */
type Cleanup = void | (() => void);

export function onPage(init: () => Cleanup) {
  let ranFor: HTMLElement | null = null;
  let cleanup: Cleanup;
  const run = () => {
    if (ranFor === document.body) return;
    ranFor = document.body;
    cleanup = init();
  };
  const stop = () => {
    if (typeof cleanup === "function") cleanup();
    cleanup = undefined;
    ranFor = null;
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run, { once: true });
  else run();
  document.addEventListener("astro:page-load", run);
  document.addEventListener("astro:before-swap", stop);
}
