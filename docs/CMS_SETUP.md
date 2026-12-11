# One-time setup: CMS, media, contact records and inbox

Each step works on its own, in this order. Until you do a step, the site
behaves exactly as before. Nothing here costs money on the free tiers. A
step never asks you to put a secret in the repository: secrets go into
Cloudflare's dashboard or into the CMS on your own device.

| Step | Gives you | Time |
| --- | --- | --- |
| 1. Sign in to the CMS | Writing and publishing at `/admin` | 5 min |
| 2. Host on Cloudflare (recommended before publishing often) | ~1,000+ publishes/month instead of ~20 | separate task |
| 3. R2 media bucket | Uploading big files (video, 3D, PDF, ZIP) | 10–15 min |
| 4. One-click GitHub login (optional) | "Sign in with GitHub" instead of pasting a token | 15 min |
| 5. Contact records in D1 | Every message saved, even if an email fails | 5 min |
| 6. Private inbox | Read, track and reply to messages at `inbox.anujkhatri.com.np` | 15 min |
| 7. Home-server backup (optional) | An off-Cloudflare copy of everything | 20 min |

---

## 0. Make sure the site you open builds `main`

The CMS saves to the `main` branch (`branch:` in `public/admin/config.yml`).
A Netlify site only shows those saves if its **production branch** is
`main`. As of 11 Dec 2026 your Netlify team has three sites built from this
repo:

| Netlify site | Builds branch | Has /admin? |
| --- | --- | --- |
| anuzkhatry.netlify.app | `main` | Yes, and it updates on every CMS save |
| anuzclaude1.netlify.app (the one the contact form allows) | `claude/project-thread-37oik6` | Yes for now, but CMS saves don't reach it |
| anuzclaude2.netlify.app | `claude/project-thread-994o7y` | No |

Use one site only:

1. app.netlify.com → **anuzclaude1** → **Project configuration → Build &
   deploy → Continuous deployment → Branches and deploy contexts →
   Configure** → set **Production branch** to `main` → Save. Then open
   **Deploys → Trigger deploy → Deploy project**.
2. On **anuzkhatry** and **anuzclaude2**: **Build & deploy → Continuous
   deployment → Build settings → Configure → Stop builds**. All your sites
   share the team's 300 free credits, so every site that builds `main`
   spends another 15 credits on every save.

`anujkhatri.com.np/admin` is a 404 because that domain still points to the
old WordPress site. It will work once the domain points to the new site.

## 1. Sign in to the CMS (token)

The CMS edits the repo as you, so it needs permission to write to it. The
simplest way is a **fine-grained personal access token** that can only touch
this one repo.

1. GitHub → your avatar → **Settings → Developer settings → Personal access
   tokens → Fine-grained tokens → Generate new token**.
2. Name `website-cms`, expiration up to a year, **Repository access: Only
   select repositories →** the website repo.
3. **Permissions → Repository → Contents: Read and write** (Metadata: Read
   is added automatically). Nothing else.
4. Generate and copy it.
5. Open `https://anuzclaude1.netlify.app/admin/` → **Sign In Using Access
   Token** → paste it into that box. That box is the only place the token
   goes. It isn't an environment variable, a Netlify setting or a GitHub
   secret, and it never goes into the repo or a chat.

The CMS remembers it in that browser. Do this on each device (or do step 4
once and skip tokens). If a device is lost, delete the token on GitHub.

The branch the CMS writes to is `branch:` in `public/admin/config.yml`
(currently `main`). That must be the branch the live site builds from.
**When the repo moves to `anuzdev`,** change `repo:` in that file and make a
new token for the new repo.

## 2. Host on Cloudflare (recommended)

Every Save is a production deploy. Netlify's free plan gives 300 credits a
month and a production deploy costs 15, so about 20 publishes a month.
Cloudflare Workers Builds gives 3,000 build minutes a month, and this site
builds in about 1–2 minutes. Plan the Cloudflare move before you start
publishing regularly. Two things to bring along: the `DEEPL_API_KEY` build
variable, and a replacement for `netlify/plugins/i18n-cache` (for example,
commit `src/content/i18n` after `npm run translate`).

## 3. R2 bucket for big files

1. Cloudflare dashboard → **R2 Object Storage**. If it asks you to enable R2,
   follow the prompt. It may want a payment method even for the free tier
   (10 GB stored, free downloads).
2. **Create bucket** → name `site-media` → location Automatic.
3. Bucket → **Settings → Custom Domains → Connect domain** →
   `media.anujkhatri.com.np`. This makes files public at
   `https://media.anujkhatri.com.np/<name>`. Don't turn on the `r2.dev` URL.
   It's rate-limited and meant for testing only.
4. Bucket → **Settings → CORS policy → Add**, and paste the rule below. CORS
   tells browsers which websites may read the bucket: the CMS needs it to
   upload, and the 3D viewer needs it to load models.
   ```json
   [
     {
       "AllowedOrigins": ["https://anujkhatri.com.np", "https://www.anujkhatri.com.np", "https://anuzclaude1.netlify.app", "http://localhost:4321"],
       "AllowedMethods": ["GET", "HEAD", "PUT", "POST", "DELETE"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
5. R2 overview → **Manage API tokens → Create API token** → permission
   **Object Read & Write**, **Apply to specific buckets only → site-media**
   → Create. Copy the **Access Key ID** and **Secret Access Key** (shown
   once). Also note your **Account ID** (R2 overview, right side).
6. In `public/admin/config.yml`, uncomment the `cloudflare_r2:` block and
   fill in `account_id` and `access_key_id`. These two are not secret. You
   can make this edit on GitHub's website, or ask Claude to do it.
7. After the site rebuilds, open `/admin` → your avatar → **Settings → Media
   storage** (or the R2 tab in any file picker) → paste the **Secret Access
   Key**. It stays in that browser only.

## 4. One-click "Sign in with GitHub" (optional)

Tokens work fine. If you'd rather click a button, deploy Sveltia's free
authenticator Worker:

1. Follow the README at https://github.com/sveltia/sveltia-cms-auth (it has
   a "Deploy to Cloudflare" button). It needs a GitHub **OAuth App**: GitHub →
   Settings → Developer settings → OAuth Apps → New, with the callback URL
   that README gives (`https://<your-worker>/callback`).
2. Set its `ALLOWED_DOMAINS` to `anujkhatri.com.np, anuzclaude1.netlify.app`.
3. Give the Worker a custom domain such as `cms-auth.anujkhatri.com.np`.
4. In `public/admin/config.yml`, uncomment `base_url:` with that address.

When the repo moves to `anuzdev`, nothing here needs changing: the OAuth App
signs in a person, not a repo.

## 5. Contact records (D1)

From the repo on your laptop:

```sh
cd workers/contact-api
npx wrangler d1 create contact            # prints a database_id
# paste it into wrangler.jsonc (uncomment the d1_databases block)
npx wrangler d1 migrations apply contact --remote
npm test && npm run deploy
```

From now on every message is saved before the email is sent. If Brevo
fails, the visitor still gets a success message, because the message is
safe in the database. If D1 fails, the email is still sent.

## 6. Private inbox

1. Zero Trust dashboard (Cloudflare → **Zero Trust**). The first time, pick
   a team name (for example `anuj`) and the **Free** plan.
2. **Access → Applications → Add an application → Self-hosted.** Name
   `Inbox`, domain `inbox.anujkhatri.com.np`. Policy: **Allow**, Include →
   **Emails** → your address. Login method: One-time PIN (a code by email),
   or add GitHub as a login method.
3. Open the application → copy the **Application Audience (AUD) Tag**.
4. In `workers/inbox/wrangler.jsonc`: put your team domain in
   `ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`) and the D1
   `database_id` from step 5.
5. Deploy and add the secrets:
   ```sh
   cd workers/inbox
   npm install && npm test
   npm run deploy
   npx wrangler secret put ACCESS_AUD        # the AUD tag
   npx wrangler secret put ALLOWED_EMAILS    # your email address
   npx wrangler secret put BREVO_API_KEY     # same key as contact-api, for replies
   ```
6. Open `https://inbox.anujkhatri.com.np`. You should get the Access login,
   then your messages.

There are two locks. Access stops strangers at Cloudflare's edge, and the
Worker checks Access's signed token and your email itself. If either one
fails, the page refuses (it fails closed). The Worker has no `workers.dev`
address, so there's no back door.

## 7. Home-server backup (optional)

See `homeserver/backup/README.md`. The backup only pulls (git, a read-only
R2 key, and an Access service token for the export), so the site never
depends on the server being on.
