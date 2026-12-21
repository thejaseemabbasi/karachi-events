# Deploy on GitHub + Hostinger

You can host the site two ways on Hostinger. Pick the one that matches your plan:

| Your Hostinger plan | Use | Database |
|---|---|---|
| **Business or Cloud web hosting** (has "Node.js" apps in hPanel) | **Option A**: Hostinger builds the app from your GitHub repo | MySQL, created in hPanel |
| **VPS** | **Option B**: Docker Compose (app + PostgreSQL + automatic HTTPS) | PostgreSQL, included |

The app works with either database. It reads `DATABASE_URL`: `mysql://…` uses MySQL/MariaDB, and `postgresql://…` uses PostgreSQL. When it starts, it creates its tables and loads the researched events if the calendar is empty. You don't need to run any SQL yourself.

> Hostinger renames menu items from time to time. If a label below doesn't match exactly, look for the closest one.

---

## Step 1: Put the code on GitHub

1. On https://github.com/new, create an **empty private repository**, e.g. `karachi-events`. Don't add a README or .gitignore.
2. Unzip `karachi-events-app.zip` and push it from a terminal:

```bash
cd karachi-events-app
git init -b main
git add -A
git commit -m "Karachi Events"
git remote add origin https://github.com/YOUR-USERNAME/karachi-events.git
git push -u origin main
```

If you'd rather not use a terminal, **GitHub Desktop** works: File → Add local repository → choose the folder → Publish. Don't use the web uploader. It often skips hidden files such as `.github/`, `.gitignore` and `.env.example`.

The **CI** workflow then runs on every push: tests, type check and a production build. A green tick on GitHub means the code builds.

**Never commit `.env`.** It holds your secrets, and `.gitignore` already excludes it.

---

## Option A: Hostinger Business/Cloud hosting (Node.js app + MySQL)

### A1. Create the MySQL database
hPanel → **Databases → MySQL Databases** (or *Management*) → create:
- Database name, e.g. `u123456789_events`
- User, e.g. `u123456789_events`, with a strong password
- Use `127.0.0.1` as the host (Hostinger's recommendation for Node.js apps).

Your `DATABASE_URL` will look like this:
```
mysql://u123456789_events:YOUR_PASSWORD@127.0.0.1:3306/u123456789_events
```
If the password contains `@ : / ? # %`, URL-encode them (`@` → `%40`, `#` → `%23`, `%` → `%25`, `/` → `%2F`, `:` → `%3A`).

### A2. Create the Node.js app from GitHub
hPanel → **Websites → Add website → Node.js app** (or *Node.js → Create application*) → **Import from GitHub** → authorise Hostinger and pick your repository and the `main` branch.

| Setting | Value |
|---|---|
| Framework | Next.js (or "Other") |
| Node.js version | **22** (20.9 or newer works) |
| Install command | `npm install` |
| Build command | `npm run build` |
| Start command | `npm start` |
| Output directory (if asked) | `.next` |
| Port | leave Hostinger's default; the app reads `PORT` |

### A3. Environment variables
In the app's **Environment variables** section, add these. `.env.example` explains each one.

Required:
```
DATABASE_URL=mysql://…            (from A1)
AUTH_URL=https://your-domain.com
AUTH_SECRET=<random 32+ characters>
CRON_SECRET=<another random string>
ANTHROPIC_API_KEY=…
BRAVE_SEARCH_API_KEY=…
```
Social logins (add a pair to show that button):
```
AUTH_FACEBOOK_ID / AUTH_FACEBOOK_SECRET
AUTH_TWITTER_ID  / AUTH_TWITTER_SECRET
AUTH_LINKEDIN_ID / AUTH_LINKEDIN_SECRET
AUTH_INSTAGRAM_ID / AUTH_INSTAGRAM_SECRET
```
Optional: `ADMIN_EMAILS`, `X_BEARER_TOKEN`, `FACEBOOK_APP_TOKEN`, `AUTH_FACEBOOK_SCOPES`, `SYNC_MAX_PAGES`, `SYNC_MAX_SECONDS`.

To make random secrets, run `openssl rand -base64 32` in any terminal, or use a password generator.

Deploy. The first start log should show `Prisma schema set for mysql`, `Your database is now in sync`, and `Seeded 103 events`. Open your domain and the calendar is live.

### A4. The 11:59 PM scheduled sync (hPanel cron job)
hPanel → **Advanced → Cron Jobs** → add a **custom command**:

```
curl -s "https://your-domain.com/api/cron/sync?key=YOUR_CRON_SECRET" > /dev/null
```

Schedule it **daily at 18:59**. Hostinger servers run on UTC, and 18:59 UTC is 11:59 PM in Karachi. If your server shows Asia/Karachi time, use 23:59 instead.

It fires every night, but the app only syncs when it's due under **Settings → Scheduled sync**: weekly (default), every day, every other day, or off. The cron job is optional: without it, the first visit to the site after a sync falls due starts it in the background, just not at exactly 11:59 PM. The request returns at once and the sync runs in the background. Each run then appears on the **Sync** page.

### A5. Turn on HTTPS and your domain
Point the domain at the app (hPanel does this when you create the website) and enable the free **SSL** certificate. Social logins only work over `https://`.

---

## Option B: Hostinger VPS with Docker (PostgreSQL included)

1. hPanel → **VPS** → choose the **Ubuntu 24.04 with Docker** template, or install Docker yourself (`curl -fsSL https://get.docker.com | sh`).
2. In your domain's DNS, add an **A record** for the site (e.g. `events.your-domain.com`) pointing to the VPS IP.
3. SSH in and run:

```bash
git clone https://github.com/YOUR-USERNAME/karachi-events.git
cd karachi-events
cp .env.example .env
nano .env        # set DOMAIN, POSTGRES_PASSWORD, AUTH_SECRET, CRON_SECRET, API keys, social login IDs
docker compose up -d --build
```

This starts PostgreSQL, the app and **Caddy**, which gets the HTTPS certificate automatically. The scheduled sync runs inside the app (`INTERNAL_SCHEDULER=true`) at 11:59 PM Karachi time, so you don't need a cron job.

To update after you push changes to GitHub:
```bash
git pull && docker compose up -d --build
```

Logs: `docker compose logs -f app`. Back up the database:
```bash
docker compose exec db pg_dump -U karachi karachi_events > backup.sql
```

---

## Step 2: Social login apps (both options)

Use your live domain in every callback URL: `https://your-domain.com/api/auth/callback/<provider>`.

| Platform | Where | Callback path | Notes |
|---|---|---|---|
| Facebook | developers.facebook.com → your app → Facebook Login | `/api/auth/callback/facebook` | Privacy policy URL: `https://your-domain.com/privacy` |
| Instagram | same Meta app → Instagram → API setup with Instagram login | `/api/auth/callback/instagram` | Business/creator accounts only |
| X | developer.x.com → app → User authentication settings → OAuth 2.0, Web App | `/api/auth/callback/twitter` | Search needs a paid API tier |
| LinkedIn | linkedin.com/developers → app → Products → Sign In with LinkedIn using OpenID Connect | `/api/auth/callback/linkedin` | Sign-in only; no post search API |

**The first person to sign in becomes the admin.**

---

## Troubleshooting

**First stop: open `https://your-domain.com/api/health`.** It lists which settings are missing (true/false only, never the values) and what the database says, with a plain-language fix. If the calendar can't load, the home page shows the same checklist.

| Symptom | Fix |
|---|---|
| Home page says "The calendar can't load yet" | Fix the items it lists in the app's **Environment variables**, then click **Redeploy**. |
| Sign-in shows "There was a problem with the server configuration" | `AUTH_SECRET` is missing or empty at runtime. Re-enter it (letters and numbers only), then **Redeploy**. |
| Start fails with `Database setup failed` | Check `DATABASE_URL`: host, port 3306/5432, URL-encoded password, and that the user has rights on the database. |
| Your database user can't create tables | Create them once from your computer with `DATABASE_URL=… npm run db:push`, then set `SKIP_DB_SETUP=true`. |
| Login shows "Configuration" or redirect errors | `AUTH_URL` must be your exact https domain, and the callback URL in the provider's settings must match. |
| Sync page says a key is missing | Add `ANTHROPIC_API_KEY` and `BRAVE_SEARCH_API_KEY`, then redeploy or restart. |
| Scheduled sync never runs | Test the cron URL in a browser. It should answer `{"ran":…}`. A `401` means the key doesn't match `CRON_SECRET`. |
