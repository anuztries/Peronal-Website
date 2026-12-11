/**
 * Contact form settings. Everything here is PUBLIC by design: Turnstile
 * site keys are meant to be in the page. The secret keys live only in the
 * Cloudflare Worker (workers/contact-api).
 *
 * The page picks the site key by the hostname it is running on, so the same
 * build works on Netlify and on Cloudflare with no build settings at all.
 * PUBLIC_CONTACT_API_URL / PUBLIC_TURNSTILE_SITE_KEY still override these
 * (useful for local development against `wrangler dev`).
 */
export const CONTACT_API_URL = "https://api.anujkhatri.com.np/contact";

// Newsletter signup on the Writing page (same Worker, see
// workers/contact-api/src/subscribe.ts). Uses the same Turnstile widgets.
export const NEWSLETTER_API_URL = "https://api.anujkhatri.com.np/subscribe";

export const TURNSTILE_SITE_KEYS: Record<string, string> = {
  "anuzclaude1.netlify.app": "0x4AAAAAAGpVSsDRwsvDR5DN", // widget "Contact (test)"
  "anuzkhatry.netlify.app": "0x4AAAAAAGpVSsDRwsvDR5DN", // same test widget (the site that builds main)
  "anujkhatri.com.np": "0x4AAAAAAGpVbDFXf9Kcbs5e", // widget "Contact (production)"
  "www.anujkhatri.com.np": "0x4AAAAAAGpVbDFXf9Kcbs5e",
  // Cloudflare's public dummy key: always passes, for local development.
  localhost: "1x00000000000000000000AA",
  "127.0.0.1": "1x00000000000000000000AA",
};

export const CONTACT_EMAIL = "contact@anujkhatri.com.np";
