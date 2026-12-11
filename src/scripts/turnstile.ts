/**
 * Loads Cloudflare Turnstile's script once per visit (it survives page
 * swaps under the ClientRouter). Used by the newsletter signup.
 */
export type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

const w = window as unknown as { turnstile?: Turnstile };
let loading: Promise<Turnstile> | null = null;

export function loadTurnstile(): Promise<Turnstile> {
  if (w.turnstile) return Promise.resolve(w.turnstile);
  // The contact page may already have added the tag: wait for it.
  const existing = document.querySelector<HTMLScriptElement>('script[src^="https://challenges.cloudflare.com/turnstile/"]');
  loading ??= new Promise((resolve, reject) => {
    const s = existing ?? document.createElement("script");
    const done = () => (w.turnstile ? resolve(w.turnstile) : reject(new Error("turnstile")));
    s.addEventListener("load", done, { once: true });
    s.addEventListener(
      "error",
      () => {
        loading = null;
        reject(new Error("turnstile"));
      },
      { once: true },
    );
    if (!existing) {
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      document.head.appendChild(s);
    }
  });
  return loading;
}
