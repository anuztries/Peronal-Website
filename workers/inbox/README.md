# inbox

The private page for contact messages: `https://inbox.anujkhatri.com.np`.
It reads the D1 database that `contact-api` writes to.

```
you (browser) ──▶ Cloudflare Access ──▶ inbox Worker ──▶ D1 "contact"
                  login: email code       checks Access's       (shared with
                  or GitHub; only your    signed token + your    contact-api)
                  email is allowed        email again
                                          │
                                          └─▶ Brevo (only when you send a reply)
```

| Page | What it does |
| --- | --- |
| `/` | Messages by status (new, replied, archived, spam, all), search, paging |
| `/m/<id>` | One message: sender, details, message, reply box, status, private notes, history, earlier messages from the same address |
| `/export.json` | Everything as JSON (for backups; the home-server backup uses it) |

**Replying** sends an email through Brevo from `contact@anujkhatri.com.np`
with their message quoted, saves it in the history and marks the message
"replied". If you answered from your mail app, press **I replied from my mail
app**. Replies people send back arrive in your normal mailbox; they are not
pulled into the inbox (see the recommendation report for why).

## Security

| Concern | How it's handled |
| --- | --- |
| Who can open it | Cloudflare Access policy (your email only), **and** the Worker verifies Access's RS256 token (signature, audience, issuer, expiry) and checks the email against `ALLOWED_EMAILS`. Missing settings = nobody gets in. |
| Back doors | `workers_dev: false` and `preview_urls: false`: the custom domain is the only address. |
| Visitor text | Escaped everywhere; the page has no JavaScript and a CSP that forbids scripts. |
| Forged form posts (CSRF) | POSTs must come from the inbox's own origin. |
| Email header injection | Line breaks are stripped from reply subjects. |
| Backup access | The backup's service token may fetch `/export.json` and nothing else. |
| Logs | Never contain message or reply text. |

## Setup

`docs/CMS_SETUP.md`, step 6. Secrets: `ACCESS_AUD`, `ALLOWED_EMAILS`,
`BREVO_API_KEY`, and optionally `BACKUP_CLIENT_ID` (the Client ID of the
backup's Access service token; also add that token to the Access policy as a
**Service Auth** rule).

## Commands

```sh
npm install
npm test        # 12 tests: auth, escaping, CSRF, replies, export (no network)
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply contact --local
npm run dev     # http://localhost:8788, login skipped only on localhost
npm run deploy
```
