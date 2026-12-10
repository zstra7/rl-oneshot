# The hoop pine's server

One Cloudflare Worker serves the page and the API, with a D1 database for the
cones, an R2 bucket for drawings, Turnstile to keep bots out, and Workers AI
(free allowance) to help moderate. All of it fits Cloudflare's free plan.

## The rules it keeps

- **One cone per device per day**, the day being Brisbane's (resets at
  midnight in Milton). A device is a random id in a cookie; no accounts.
- **At most five cones a day from one internet connection**, so a household
  can all add one but clearing cookies over and over doesn't work. Addresses
  are never stored: only a salted hash that changes every day.
- **Turnstile** must pass (it's invisible unless Cloudflare is suspicious).
- **Take it back**: for 10 minutes after posting, the poster can remove their
  cone (and post again that day).
- **Moderation**, all free:
  - a word filter refuses swearing and slurs, including disguised spellings;
  - Llama Guard (Workers AI) refuses hateful or sexual notes and names;
  - a vision model (Workers AI) looks at drawings; one it doubts is held back
    (the poster still sees it) until you look at it;
  - **three people reporting a note** (from at least two connections) hide it.
  If the AI allowance runs out for the day, posts still go through on the
  word filter and reports.
- **Your admin page** at `/admin` (password: `ADMIN_TOKEN`): Reported, Hidden
  and Newest, with Hide, Show and Delete.

## Setting it up (once)

From this folder, with your Cloudflare account:

```
npm install
npx wrangler login
npx wrangler d1 create hoop-pine            # copy the database_id into wrangler.toml
npx wrangler r2 bucket create hoop-pine-drawings
npm run migrate:remote
```

Turnstile: in the Cloudflare dashboard, Turnstile > Add widget, mode
**Invisible**, hostname your workers.dev address (and your domain later).
Put its **site key** in `wrangler.toml` (TURNSTILE_SITE_KEY), then:

```
npx wrangler secret put TURNSTILE_SECRET   # the widget's secret key
npx wrangler secret put ADMIN_TOKEN        # your admin password
npx wrangler secret put IP_SALT            # any long random string
npm run deploy                             # builds the page and publishes
```

It's then at `https://hoop-pine.<your-subdomain>.workers.dev`, and the admin
page at `/admin`. A domain later: Workers > hoop-pine > Settings > Domains.

## The page on Vercel

The page can be hosted anywhere; the Worker is the API. On Vercel, import
the repository (framework Vite; `vercel.json` sets the build), then tell the
Worker which address the page is on:

```
# wrangler.toml [vars]
ALLOWED_ORIGINS = "https://your-site.vercel.app"   # comma-separated
SITE_URL = "https://your-site.vercel.app"           # the Worker's own address then redirects there
```

and add the same hostname to the Turnstile widget's domains. The page finds
the API through `VITE_API_BASE` (default: the workers.dev address, set in
`npm run build:vercel`). The device id travels in an `x-device` header kept in
localStorage, because Safari blocks cookies between sites.

## Working on it locally

```
cd .. && npm run build:live && cd server
npm run migrate:local
npm run dev          # http://127.0.0.1:8787 (no AI locally; Turnstile skipped via .dev.vars)
npm run smoke        # 26 checks of every rule, against a fresh local database
```

`.dev.vars` for local runs:

```
DEV_SKIP_TURNSTILE=1
ADMIN_TOKEN=test-admin
IP_SALT=dev
```
