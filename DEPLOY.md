# Deploying Hafiz Stationers POS

This is a **single-shop** app — no signup or shop codes. Configure the shop
password and separate owner password before exposing the deployment. Data access goes through
[`@libsql/client`](https://github.com/tursodatabase/libsql-client-ts), which
works two ways:

- **Local file** (`file:...`) — zero setup, used automatically in dev, in the
  Electron desktop app, and for self-hosted/offline deployments (VPS, Docker).
- **Turso** (remote libSQL over HTTP) — a hosted, SQLite-compatible database
  with a free tier. This is what makes **Vercel** (and other serverless
  platforms) work, since there's no local disk involved at all.

Pick whichever fits how you want to run this.

---

## Option A — Vercel + Turso (free, no server to manage)

### 1. Create a free Turso database

1. Sign up at [turso.tech](https://turso.tech) (no card required).
2. Install the CLI or use their web dashboard to create a database:
   ```bash
   turso db create hafiz-pos
   ```
3. Get the connection URL and an auth token:
   ```bash
   turso db show hafiz-pos --url
   turso db tokens create hafiz-pos
   ```

### 2. Deploy to Vercel

1. Import the GitHub repo into Vercel as a new project (framework preset: Next.js,
   auto-detected).
2. Add environment variables (**Project Settings → Environment Variables**):

   | Variable | Value |
   |---|---|
   | `TURSO_DATABASE_URL` | the URL from `turso db show` (starts with `libsql://`) |
   | `TURSO_AUTH_TOKEN` | the token from `turso db tokens create` |

3. Deploy. The schema creates itself automatically on first request — no
   separate migration step, no signup screen. Visit the deployed URL and it's
   ready to use immediately.

That's it — no volumes, no Dockerfile, no server to patch. Turso's free tier
has real limits (storage, row reads/writes per month); check their current
pricing page before relying on it long-term.

Set the shop and owner passwords described below. A private URL alone does
not protect shop data.

---

## Option B — Docker (self-hosted, works with or without Turso)

```bash
# Build and start (uses the local-file database by default)
docker compose up -d --build

curl -I http://localhost:3000/
docker compose logs -f
```

Data lives in the `pos-data` named volume (`/app/data` in the container). To
use Turso instead of the local file even when self-hosting, just set
`TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` in `docker-compose.yml`'s `environment:`
block — the app picks whichever is configured automatically.

To back up the local-file volume:

```bash
docker run --rm -v hafiz-pos-solo_pos-data:/data -v "$PWD/backup:/backup" \
  alpine tar czf /backup/pos-data-$(date +%F).tar.gz -C /data .
```

Put Docker behind a reverse proxy (Caddy or nginx) for HTTPS if exposing it
beyond your own machine/network.

---

## Option C — Local desktop app (Electron)

This is the simplest way to run it just for yourself, fully offline:

```bash
npm install
npm run electron:dev   # dev mode, hot reload
npm run electron:pack  # builds a Windows installer into dist/
```

The desktop build stores its database as a local file — no account, no
internet connection required.

---

## Option D — Plain VPS (no Docker)

Requires Node.js 20+.

```bash
git clone <your-repo-url> hafiz-pos-solo
cd hafiz-pos-solo
npm ci
npm run build

# Local file (default) — set DATA_DIR to a persistent disk
DATA_DIR=/var/lib/hafiz-pos/data NODE_ENV=production PORT=3000 node .next/standalone/server.js

# Or against Turso instead — TURSO_DATABASE_URL takes priority over DATA_DIR
TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... NODE_ENV=production PORT=3000 node .next/standalone/server.js
```

`output: 'standalone'` doesn't auto-copy static assets, so before running you must:

```bash
cp -r public .next/standalone/public
cp -r .next/static .next/standalone/.next/static
```

### HTTPS via a reverse proxy

Never expose Next's port 3000 directly to the internet — put a reverse proxy in
front for TLS. Caddy is the simplest (automatic HTTPS):

```
your-domain.com {
    reverse_proxy localhost:3000
}
```

---

## Environment variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `TURSO_DATABASE_URL` | Only for Turso | — | If set, the app uses Turso instead of a local file. Takes priority over `DATA_DIR`. |
| `TURSO_AUTH_TOKEN` | Only for Turso | — | Required alongside `TURSO_DATABASE_URL`. |
| `DATA_DIR` | Only for local-file mode | `./data` | Where the local database file lives. Ignored if `TURSO_DATABASE_URL` is set. Point at a persistent, non-network-mounted disk. |
| `PORT` | No | `3000` | Port the Node server listens on. |
| `NODE_ENV` | Recommended | — | Set to `production` for deployments. |

Set `APP_PASSWORD` for shop access and `OWNER_PASSWORD` for restricted operations.

---

## First run

Nothing to set up — open the app and start using it. Go to **Settings** to
set your shop name, near-expiry threshold, etc.

---

## Backups

- **Turso**: use `turso db shell hafiz-pos .dump` or Turso's built-in
  point-in-time recovery (check their current docs for retention on the free
  tier).
- **Local file / Docker / VPS / Electron**: back up the database file (or the
  whole `DATA_DIR`) on a schedule:
  ```bash
  tar czf /backups/hafiz-pos-$(date +%F).tar.gz -C /var/lib/hafiz-pos/data .
  ```

---

## Password lock

The whole app (every page and every `/api` route) is locked behind one shop password.
Set it as an environment variable — on Vercel: **Project → Settings → Environment
Variables** → `APP_PASSWORD`, then redeploy. Each device signs in once and stays signed
in for a year; the **Lock** button (top right) signs that device out. Changing
`APP_PASSWORD` signs every device out. If `APP_PASSWORD` is not set, the app stays open
(as before) — so set it.

## Daily & monthly reports (email, optional WhatsApp)

Recipients are set in **Settings → Automatic Reports**. The daily report goes out at
11:59 PM Pakistan time, the monthly report on the last night of the month; each is sent once.
**Send today's report now** sends one on demand.

Environment variables:

| Variable | Value |
|---|---|
| `SMTP_USER` | Gmail address that sends the reports |
| `SMTP_PASS` | a Gmail **App password** (Google Account → Security → 2-Step Verification → App passwords) |
| `CRON_SECRET` | any long random text — Vercel's cron uses it to call `/api/cron/reports` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | optional; default `smtp.gmail.com` / `465` / `SMTP_USER` |
| `REPORT_DAILY_TIME` | optional; shop time `HH:MM`, default `23:59` (self-hosted app) |

On Vercel, `vercel.json` schedules the cron at 23:59 and 09:00 Pakistan time (the
morning run catches anything missed). On Vercel's free Hobby plan a cron may run at any
minute within its hour, so the nightly report can arrive between 11:00 and 11:59 PM;
sales made after it was sent are still in the next morning's dashboard and reports. The desktop/self-hosted app sends reports itself
while running (`DISABLE_REPORT_SCHEDULER=1` turns that off).

WhatsApp (optional, free via CallMeBot, for your own numbers): activate each number as
described at <https://www.callmebot.com/blog/free-api-whatsapp-messages/>, then add a
line `03001234567:APIKEY` per number in Settings.

## How sales are counted

Udhaar bills are listed in reports but only counted as sale on the day the customer
pays (cash or card, chosen when logging the payment); the cost of those goods is counted
with the payment too. Older udhaar payments recorded before this change count as cash.

## Owner-only controls (v4)

The existing `APP_PASSWORD` continues to unlock the shop for normal billing. Set a
**different**, strong secret as `OWNER_PASSWORD` in the Vercel project's production
environment. Never put it into source code, a NEXT_PUBLIC variable, or a shared
shopkeeper account. Owner access fails closed if this secret is missing.

The owner unlock lasts 15 minutes. Owner-only features: Manage Stock, item
creation/edit/import/delete/adjustment/merge, item history, Activity Log, Expenses,
Net Total, and Settings. Regular stock lookup, billing, purchases and existing
reports remain accessible to the shopkeeper. The separate **Send Report** page can
only send to already-configured recipients and cannot change or read their addresses.

Optional: set `OWNER_REPORT_EMAIL` to the owner's email address to include it in
the existing report recipient list (without replacing previously configured recipients).
The existing SMTP configuration and scheduler are unchanged.

### Safe release procedure

1. Verify that Vercel's production branch is `main` (the single-shop app). Do not
   merge into the unrelated multi-tenant `master` branch.
2. Obtain a verified Turso backup or restore point before production deployment.
   Keep the existing `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` unchanged.
3. Preview and test on a **separate test database** using synthetic data. Check that
   the Preview environment is not using production Turso credentials or notification
   recipients. Disable report scheduling for non-production/self-hosted tests.
4. Set `OWNER_PASSWORD` and, if desired, `OWNER_REPORT_EMAIL` in production before
   releasing. Verify the existing `APP_PASSWORD` is also configured for the shop.
5. Deploy the reviewed code. Schema v4 creates only `monthly_net_adjustments` and
   its index and updates the schema version on a v3 database. It does not rewrite
   existing sales, purchases, customers, stock, settings, or expense rows.
6. Verify owner lock, cashier billing and report page using read-only checks first.
   If a real billing test is required, use a test environment, not fictitious sales
   in production. The prior build can be restored without removing the new table.
   Do not drop the adjustment table; it contains the new correction history.

### Monthly Net Total

Net Total uses Pakistan-local calendar months and cash-flow timing: cash/card
sales and real udhaar repayments, minus actual cash refunds, cash stock purchases,
supplier repayments and separately entered expenses. Credit purchases are shown
but not deducted until payment. The opening balance is the sum of all earlier recorded monthly cash flows and
corrections. It begins at zero before recorded history; the closing balance is
carried into the next month automatically, including months with no sales.
Existing correction deltas are preserved. If prior activity or an opening
balance was not recorded, reconcile the current closing balance against actual
money once. This is not accounting profit or an automatic bank balance.

Reconcile by entering the actual amount and a reason. Only the signed difference
is appended to the new ledger, retaining the prior calculated amount and actual
amount. Existing transactions are never edited. Future transactions still change
the net total. Corrections are month-specific and can be corrected again with a
new, auditable adjustment. Changes to an earlier month also affect the opening
balance of every later month. Transaction details are read from existing
purchase invoices and their original item lines, expenses and supplier payments.
No new schema migration is needed for the carry-forward change.

Run the synthetic regression suite with `npm run build && npm run test:owner`.
