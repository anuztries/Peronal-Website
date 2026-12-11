# contact-api

The backend of the contact form and the newsletter signup on the website.
`POST /contact` is described below; `POST /subscribe` (Writing page) is in
[Newsletter signup](#newsletter-signup).

The contact form backend: A small Cloudflare Worker
that receives the form as JSON, checks it, and emails the message through
Brevo. It is independent of where the website is hosted: the Netlify test
site and the Cloudflare-hosted production site both use the same Worker.

```
browser (contact page)                Cloudflare Worker (this folder)             outside services
──────────────────────                ───────────────────────────────             ────────────────
Turnstile widget → token
fields + token  ── POST JSON ──▶  origin allowed?  (SITES in wrangler.jsonc)
                                  size / JSON ok?
                                  honeypot empty, not too fast?
                                  IP under 3 per minute?          (IP_LIMITER)
                                  fields valid?                    (src/validate.ts)
                                  email domain has mail servers? ──▶ Cloudflare DNS-over-HTTPS
                                  Turnstile token genuine?      ──▶ Turnstile Siteverify
                                  not a duplicate?                 (DUP_LIMITER)
                                  save to D1 (if set up)           (src/store.ts)     ──▶ D1 "contact"
                  build HTML + text email          (src/email.ts)
                ◀── {ok, ref} ──  send                          ──▶ Brevo API → your inbox
```

| File | What it does |
| --- | --- |
| `src/index.ts` | Routing, CORS, the order of checks, error codes |
| `src/validate.ts` | Field rules and clean-up (the page uses the same limits) |
| `src/turnstile.ts` | Server-side Turnstile check, including the hostname |
| `src/mx.ts` | "Can this email domain receive mail?" lookup (fails open) |
| `src/brevo.ts` | The only Brevo-specific code; swap this to change provider |
| `src/email.ts` | The blueprint-style HTML email and its plain-text copy |
| `src/store.ts` | Saves each message to D1 for the private inbox (`workers/inbox`) |
| `migrations/` | The D1 tables (messages, history, attachments for later) |
| `wrangler.jsonc` | Worker settings: domain, allowed sites, rate limits (no secrets) |
| `src/subscribe.ts` | `POST /subscribe`: newsletter signup checks |
| `src/sender.ts` | The only Sender.net-specific code (newsletter list) |
| `test/contact.test.mjs` | 21 tests, including D1 storage on a real SQLite |
| `test/subscribe.test.mjs` | 13 tests for the newsletter signup, against a fake Sender account |

## Contact records (D1)

Optional, set up once (`docs/CMS_SETUP.md`, step 5). With the `DB` binding,
each message is saved **before** the email is sent:

- Brevo fails but D1 worked: the visitor still sees success, because the
  message is safe and shows in the inbox with "email failed".
- D1 fails: the email is still sent, exactly as before.
- No IP addresses are stored. Bots, invalid forms and failed captchas are
  never stored.

## Environments

The Worker decides test or production from the page's `Origin` header:

| Site | Turnstile secret | Email subject |
| --- | --- | --- |
| `https://anuzclaude1.netlify.app` | `TURNSTILE_SECRET_TEST` | `[TEST] New message: …` |
| `https://anuzkhatry.netlify.app` (builds `main`) | `TURNSTILE_SECRET_TEST` | `[TEST] New message: …` |
| `https://anujkhatri.com.np`, `https://www.anujkhatri.com.np` | `TURNSTILE_SECRET_PROD` | `New message: …` |
| `http://localhost:4321` (only with `LOCAL_DEV=1`) | dummy key | `[LOCAL] New message: …` |

To allow another site, add its exact origin to `SITES` in `wrangler.jsonc`.

## Secrets

Set these once in the Cloudflare dashboard (Workers & Pages → `contact-api`
→ Settings → Variables and Secrets → Add → type **Secret**), or with
`npx wrangler secret put NAME`. Never put them in a file in this repo.

| Name | Where it comes from |
| --- | --- |
| `BREVO_API_KEY` | Brevo → SMTP & API → API Keys (starts `xkeysib-`) |
| `TURNSTILE_SECRET_TEST` | Cloudflare → Turnstile → "Contact (test)" → secret key |
| `TURNSTILE_SECRET_PROD` | Cloudflare → Turnstile → "Contact (production)" → secret key |
| `CONTACT_TO_EMAIL` | The inbox that receives the notifications |
| `SENDER_API_TOKEN` | Sender.net → Settings → API access tokens → Create API token |
| `SENDER_GROUP_ID` | The ID of the Sender group newsletter signups join (see `docs/NEWSLETTER.md`) |

The website's public settings (API URL, one Turnstile site key per
hostname) are in `src/config/contact.ts`. The page picks the site key from
the hostname it runs on, so no build settings are needed on Netlify or
Cloudflare. For local development you can override them with the build
variables `PUBLIC_CONTACT_API_URL` and `PUBLIC_TURNSTILE_SITE_KEY`.

## Commands

```sh
cd workers/contact-api
npm install
npm test               # run the tests (no network, no keys needed)
cp .dev.vars.example .dev.vars
npm run dev            # Worker on http://localhost:8787 with dummy keys, emails only logged
npm run deploy         # deploy (needs `npx wrangler login` first)
```

For a local end-to-end run, start the site with
`PUBLIC_CONTACT_API_URL=http://localhost:8787/contact PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run dev`
in the repo root.

## Logs

Cloudflare → Workers & Pages → `contact-api` → Observability shows one line
per submission (`sent`, `captcha_failed`, `rate_limited`, …) with a
reference like `TX-7Q2K9A`, which also appears in the email and on the
visitor's success message. Message text is never logged. Brevo →
Transactional → Logs shows delivery, bounces and spam reports.

## Moving the website to Cloudflare

Nothing here changes. Deploy the Astro site and point the domain at it;
the page already knows the production site key. When the
Netlify site is retired, remove it from `SITES` and delete the test widget.

## Newsletter signup

```
Writing page form  ── POST /subscribe {name, email, token} ──▶  origin allowed?
                                                                 honeypot / speed trap
                                                                 IP under 3 per minute?   (IP_LIMITER, key "sub:<ip>")
                                                                 name + email valid?
                                                                 email domain has mail servers?
                                                                 Turnstile token genuine? (same widgets as the contact form)
                                                                 same email twice in a minute? (DUP_LIMITER)
                                    ◀── {ok, status} ──          Sender.net: look up → create in group, or add to group
                                                                 (trigger_automation: true → Sender sends the welcome email)
```

Answers: `{ok:true, status:"subscribed"}`, `{ok:true, status:"already"}`, or
`{ok:false, error}` with `invalid_fields`, `email_domain`, `captcha_failed`,
`rate_limited`, `duplicate`, `inactive` (unsubscribed or bounced before:
not re-added silently) or `server_error`. Email addresses are never logged.
Setup and the reasoning behind Sender.net: `docs/NEWSLETTER.md`.
