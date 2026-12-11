# Newsletter: how it works and how to set it up

The signup form on the Writing page (`/writing`, `/zh/writing`) adds people
to your **existing Sender.net list**, in the **same group** your WordPress
form uses, so the **existing welcome email automation** keeps working.

```
Writing page  ──▶  api.anujkhatri.com.np/subscribe  ──▶  Sender.net API  ──▶  your group  ──▶  welcome automation
(no keys)          (Cloudflare Worker, holds the         (POST /v2/subscribers,               (runs inside Sender,
                    Sender token as a secret)             trigger_automation: true)            unchanged)
```

Code: `src/components/writing/NewsletterSignup.astro` (form),
`workers/contact-api/src/subscribe.ts` (checks), `workers/contact-api/src/sender.ts`
(the only Sender-specific file).

## 1. Can the WordPress integration be reused?

Not by copying it. The WordPress plugin talks to Sender from your WordPress
server. The Astro site is static, so the browser must never hold a Sender key.
Instead the same Cloudflare Worker that runs the contact form calls Sender's
REST API (v2) with a token stored as a Worker secret. What *is* reused:

| Thing | Reused? | Notes |
| --- | --- | --- |
| Sender account | Yes | Same account, nothing to migrate. |
| Subscriber list | Yes | Same list. Sender keeps one record per email, and the Worker looks the address up first, so nobody is duplicated. |
| Welcome email | Yes | It is an automation inside Sender. The API call sets `trigger_automation: true`, so it fires for website signups the same way it does for the WordPress form, as long as its trigger is "subscriber joins group X" and the Worker uses group X. |
| Signup form HTML/JS from WordPress | No | Replaced by the site's own form, styled like the rest of the site. |

Double opt-in: if your WordPress form uses double opt-in (a "confirm your
email" message), note that API signups are added as active straight away.
Turnstile and the other checks in the Worker stop bots from signing up other
people's addresses.

## 2. Service comparison (checked December 2026)

Prices and limits change often. These come from each provider's pricing
pages and recent reviews; sender.net itself is blocked from the sandbox I
work in, so its numbers come from search results that quote its pricing page.
Check the live pages before paying for anything.

| | Sender.net (current) | Brevo (already used for contact emails) | MailerLite | Kit (ConvertKit) | Buttondown |
| --- | --- | --- | --- | --- | --- |
| Free subscribers | 2,500 | Contacts not the limit | 250 (cut in mid-2026) | 10,000 (reported) | 100 (reported) |
| Free emails | 15,000 / month | 300 / day (~9,000 / month) | 2,500 / month | Not limited per reviews | Not confirmed |
| Automation on free | Unlimited automations | Up to 2,000 contacts | Limited | Reported removed from free in Sep 2026 | RSS-to-email is a paid add-on |
| API on free | Yes (REST v2) | Yes | Yes | Yes | Paid plans |
| Custom HTML emails | Yes | Yes | Yes | Limited | Markdown/CSS |
| Branding on free | Sender badge | Brevo badge | MailerLite badge | Kit badge | Yes |
| Paid start | ~$7–9 / month | ~$9 / month (by volume) | ~$10 / month | ~$33–39 / month | ~$9 / month |
| Welcome automation already built | **Yes** | No (rebuild) | No | No | No |
| Subscribers already there | **Yes** | No (import) | No | No | No |

**Recommendation: stay on Sender.net.** It has the biggest useful free tier
for a personal newsletter, the API is on the free plan, it supports custom
HTML campaigns, and above all your list and welcome flow already live there,
so moving would only add work. Brevo is the one serious alternative because
the contact form already uses it; consider it only if you ever want one
provider for everything, and only once Sender's limits pinch.

## 3. Setup (about 10 minutes, on your laptop)

You never paste any of these values into chat or into a file in the repo.

1. **Find the group.** Sender → *Subscribers* → *Groups*. Open the group your
   WordPress form adds people to. Its ID is the last part of the address in
   your browser bar (a short code of letters and digits). Copy it.
2. **Check the welcome automation.** Sender → *Automation*. Open the welcome
   workflow and check its trigger is "Subscriber joins a group" with that
   same group, and that it is **Active**.
3. **Create an API token.** Sender → *Settings* (top right) → *API access
   tokens* → *Create API token*. Name it `website-worker`. Copy it once; Sender
   won't show it again.
4. **Store both as Worker secrets.** In a terminal:
   ```sh
   cd workers/contact-api
   npx wrangler secret put SENDER_API_TOKEN   # paste the token when asked
   npx wrangler secret put SENDER_GROUP_ID    # paste the group ID when asked
   ```
   (Or Cloudflare dashboard → *Workers & Pages* → `contact-api` → *Settings*
   → *Variables and Secrets* → *Add* → type **Secret**.)
5. **Let the Turnstile check run on anuzkhatry.netlify.app.** Cloudflare
   dashboard → *Turnstile* → widget **Contact (test)** → *Settings* →
   *Hostname management* → *Add hostname* → `anuzkhatry.netlify.app` → *Save*.
   (The page uses this test widget on both Netlify sites. Without the
   hostname, Cloudflare refuses to run the check there.)
6. **Deploy the new Worker code.** Saving secrets doesn't update the code: the
   `/subscribe` route and the `anuzkhatry.netlify.app` entry in the allow
   list (`SITES` in `wrangler.jsonc`) only go live when you deploy. On your laptop:
   ```sh
   git checkout main && git pull
   cd workers/contact-api
   npm install && npm test && npm run deploy
   ```
   Check: open `https://api.anujkhatri.com.np/` in a browser. The new code
   answers `{"service":"contact-api","ok":true,"routes":["/contact","/subscribe"]}`.
   If `routes` is missing, the old code is still running.
7. **Deploy the website.** Merging into `main` deploys anuzkhatry.netlify.app.
8. **Test it** on https://anuzkhatry.netlify.app/writing/ with an address you
   own. You should see "You're on the list", the address should appear in the
   Sender group, and the welcome email should arrive. Submitting again should
   say "already on the list". Logs: Cloudflare → `contact-api` →
   *Observability* (look for `route: subscribe`).

If something is missing, the form says "Couldn't sign you up right now" and
the log shows `config_missing` (no secret) or `sender_auth` (wrong token).

## 4. Posts → newsletter, and newsletter → posts (Part 7)

**Not implemented on purpose, for now.** Findings:

- **New post → email to subscribers.** Possible. Sender has no built-in
  RSS-to-email; its API can create a campaign (`POST /v2/campaigns`) and send
  it (`POST /v2/campaigns/{id}/send`). The workable design is a GitHub Action
  that runs when a new, non-draft post lands on `main`, renders an email in
  the site's style (title, description, cover image, "read on the site"
  link), and creates a **draft** campaign in Sender. You open Sender, check
  it, and press Send. Fully automatic sending is a bad idea: emails can't be
  unsent, and a typo, a wrongly published draft, or a later edit would reach
  everyone. Blog posts would get an email; project pages are better grouped
  into an occasional digest. Duplicates are avoided by recording the post's
  slug in the campaign title and skipping slugs already sent.
  This needs the API token from step 3 and one live test against Sender's
  campaign API (its HTML content field isn't fully documented publicly), so
  it is the natural next step once the signup works.
- **Newsletter → website post.** Not recommended. Sender has no "campaign
  sent" webhook I could confirm, so it would mean polling the API and
  converting email HTML (nested tables, inline styles, tracking links) back
  into a clean post. That is fragile, and edits and deletions would not
  carry over. Simpler: write once in the CMS as a post, and let the email be
  generated from it (the workflow above). One source, no duplicates.

No extra paid services are needed for either the signup or the draft-campaign
idea; both fit Sender's free plan and GitHub Actions' free minutes.
