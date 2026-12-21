# Karachi Events

A public website that lists every event in Karachi (concerts, university seminars, religious gatherings, rallies, expos, workshops, sports, professional meet-ups) in **day, week, month and list views**, with no end date. Anyone can press **Sync now** to update the calendar on the spot (visitors without an account share a 10-minute cooldown). People can **sign in with Facebook, X, Instagram or LinkedIn** and connect accounts so syncs can search those platforms. The **scheduled sync** runs **once a week** by default (admins can switch it to every day, every other day or off). It starts by itself when due, the first time someone visits the site; a cron job can pin it to **11:59 PM Karachi time**.

Click any event to open its **details**: date and time, venue with a map link, organiser, entry, contact, description, poster, ticket or registration link, add-to-calendar, and **every page and post it was found on**, each with the exact text that mentions it.

It ships with the 103 events researched for 26 Nov – 10 Dec 2026 as seed data. It runs on **MySQL/MariaDB** (for example Hostinger's hPanel databases) or **PostgreSQL**, chosen automatically from `DATABASE_URL`.

**To deploy on GitHub + Hostinger, follow [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md).**

## What's inside

| Part | Where |
|---|---|
| Calendar (day / week / month / list, filters, search) | `src/app/page.tsx` |
| Event details, as a side panel from any calendar view or as a full page, with every source and the text it was found in | `src/components/EventDetail.tsx`, `src/components/EventDrawer.tsx`, `src/app/events/[id]/page.tsx` |
| Add to calendar (.ics) | `/events/<id>/ics` |
| Sign in (Facebook, X, Instagram, LinkedIn) | `src/auth.ts`, `src/app/login/page.tsx` |
| Sync page: Sync now, Scan a link, connected accounts, consent, run history and log | `src/app/sync/page.tsx` |
| Settings (admins): schedule, look-ahead, search queries, platforms, organiser pages, X query, Facebook Pages, Instagram hashtags, people and roles | `src/app/settings/page.tsx` |
| Sync engine | `src/lib/sync/` |
| Scheduler logic | `src/lib/schedule.ts`, `src/app/api/cron/sync/route.ts`, `vercel.json`, `.github/workflows/scheduled-sync.yml` |
| Public JSON feed | `GET /api/events?from=YYYY-MM-DD&to=YYYY-MM-DD`, `GET /api/events/<id>` |
| Privacy and data-deletion page (needed for Meta app review) | `/privacy` |

## How a sync works

1. **Collect links**
   - **Web search** (Brave Search API) runs every query in Settings for each month in the look-ahead window. This includes `site:linkedin.com/posts`, `site:facebook.com/events`, `site:instagram.com` and `site:x.com` queries, so public social posts that search engines index are found too.
   - **Event platforms** (Hiccup, PakEvents, BuyTicket, TicketKaro, AllEvents, StayHappening, Belong, Eventbrite, Meetup, 10times) are read on every run.
   - **Organisers' own pages** (IBA, Habib, KU, NED, Bahria, SZABIST, AKU, Arts Council, Alliance Française, ICAP, PMI, ISACA, Dawat-e-Islami, GDG Kolachi, Karachi Press Club…) are read on every run. Events from these, government sites and newspapers are marked **Confirmed**.
   - **X**: recent public posts matching the X query, using the connected X accounts of people who consented (or `X_BEARER_TOKEN`).
   - **Facebook**: upcoming events of the Pages listed in Settings.
   - **Instagram**: recent public posts for each hashtag, through the Instagram Graph API.
2. **Read pages.** The engine respects `robots.txt` and never fetches login-walled sites (LinkedIn, Facebook, Instagram, X). For those it uses the search snippet or the API result instead. Structured `schema.org/Event` data is read directly. Other pages and posts go to Claude, which returns events as structured fields: date, time, venue, organiser, category, price and link.
3. **Clean and merge.** Sales, tours outside Karachi, rishta and property ads are dropped. Duplicates are merged across sources, with fuzzy title matching on overlapping dates. Each event keeps every source URL. An event only moves up in status, never down: Expected → Listed → Confirmed.
4. **Log.** Every run stores its stats and log, shown live on the Sync page.

## What the social logins can and can't do

Please read this before you promise anything to users. The platforms decide it, not this code.

| Platform | Sign-in | What a sync can read with it |
|---|---|---|
| **Facebook** | Yes (`public_profile email`, no review) | With `pages_show_list pages_read_engagement` you can read the upcoming events of **Pages that person manages**. Reading other Pages needs Meta's **Page Public Content Access** feature (App Review + Business Verification). Facebook offers no public "search all events in Karachi" API. |
| **Instagram** | Yes, **business or creator accounts only** (Meta retired personal-account login) | Instagram Login can't search hashtags. Hashtag search works through **Facebook Login** with `instagram_basic` and an Instagram business account linked to a Facebook Page, plus the **Instagram Public Content Access** feature. Limit: 30 unique hashtags per 7 days. |
| **X** | Yes (OAuth 2.0, `tweet.read users.read offline.access`) | Recent-search API (last 7 days). **Needs a paid X API tier that includes search**; the free tier returns an error, which the log shows. |
| **LinkedIn** | Yes (OpenID Connect) | **Nothing.** LinkedIn has no API for searching posts or events. LinkedIn events reach the calendar through web search (`site:linkedin.com/...` queries) and through **Scan a link**. |

Scraping logged-in feeds would break each platform's terms and get the app banned, so the code doesn't do it.

## Set up

### 1. Database
Use MySQL/MariaDB (`mysql://…`) or PostgreSQL (`postgresql://…`) and put its URL in `DATABASE_URL`.

```bash
cp .env.example .env        # fill in values
npm install
npm run setup               # creates tables and loads the 103 researched events
npm run dev                 # http://localhost:3000
```
`npm start` runs the same setup before it starts the server, so a fresh host needs no manual database steps.

### 2. Keys for the sync engine
- `ANTHROPIC_API_KEY`: reads pages and posts. Without it, only pages with structured event data and Facebook Page events are used.
- `ANTHROPIC_MODEL`: defaults to `claude-sonnet-5-5`.
- `BRAVE_SEARCH_API_KEY`: web search, from https://brave.com/search/api/. Without it, only platforms, organiser pages and social APIs are used.
- `SYNC_MAX_PAGES` (default 150) and `SYNC_MAX_SECONDS` (default 780) cap the cost and run time of each sync.

### 3. Social login apps
Register each app with the callback URL `https://YOUR-DOMAIN/api/auth/callback/<provider>`.

- **Facebook** (https://developers.facebook.com): create an app, add **Facebook Login**, and add the callback `…/callback/facebook`. Set `AUTH_FACEBOOK_ID` and `AUTH_FACEBOOK_SECRET`. To read Page events and Instagram hashtags, set `AUTH_FACEBOOK_SCOPES="public_profile email pages_show_list pages_read_engagement instagram_basic"`; these scopes need App Review before the public can use them. Use `https://YOUR-DOMAIN/privacy` as the privacy policy and data-deletion URL.
- **Instagram**: in the same Meta app, add **Instagram → API setup with Instagram login** and the callback `…/callback/instagram`. Set `AUTH_INSTAGRAM_ID` and `AUTH_INSTAGRAM_SECRET` (the Instagram app ID and secret shown there).
- **X** (https://developer.x.com): in your project's app, open **User authentication settings** and choose OAuth 2.0, type Web App. Add the callback `…/callback/twitter`. Set `AUTH_TWITTER_ID` and `AUTH_TWITTER_SECRET` (OAuth 2.0 Client ID and Secret).
- **LinkedIn** (https://www.linkedin.com/developers): create an app, add the product **Sign In with LinkedIn using OpenID Connect**, and add the callback `…/callback/linkedin`. Set `AUTH_LINKEDIN_ID` and `AUTH_LINKEDIN_SECRET`.

A provider's button only appears when both of its values are set. **The first person to sign in becomes admin.** Add more admins under Settings → People, or with `ADMIN_EMAILS`.

### 4. Deploy

**Hostinger:** see [DEPLOY-HOSTINGER.md](DEPLOY-HOSTINGER.md). It covers a Node.js app with MySQL on Business/Cloud plans, and Docker Compose with PostgreSQL and HTTPS on a VPS.

**Vercel:**
1. Push this folder to GitHub and import it in Vercel.
2. Add every variable from `.env.example`, including `AUTH_URL`, `AUTH_SECRET` (`npx auth secret`) and `CRON_SECRET`.
3. Run `npx prisma db push && npm run db:seed` once against the production database.
4. `vercel.json` calls `/api/cron/sync` every day at 18:59 UTC, which is **11:59 PM in Karachi**. The app then checks Settings: *Weekly* (default) runs every seventh night, *Every other day* on alternate nights, and *Off* skips. Without any cron, the first page visit after a sync falls due starts it in the background.

**Long syncs:** Vercel caps function run time by plan. If yours is short, set `SYNC_MAX_SECONDS` to fit, or turn on the optional **GitHub Actions** workflow (`.github/workflows/scheduled-sync.yml`, manual-only until you uncomment its schedule). It runs the same scheduled sync for up to 60 minutes. Add the same secrets to the repository.

**Always-on servers (VPS, Docker):** set `INTERNAL_SCHEDULER=true` and the app runs the 11:59 PM check itself, with no cron needed.

**Any other server:** a crontab line works the same way:
```
59 23 * * *  cd /srv/karachi-events && TZ=Asia/Karachi npm run sync:scheduled
```

## Commands

| Command | What it does |
|---|---|
| `npm run setup` | Create or update tables and seed an empty calendar (also runs on `npm start`) |
| `npm run sync` | Full sync now (from a terminal) |
| `npm run sync -- --url=https://…` | Read one link |
| `npm run sync:scheduled` | Sync only if Settings says a scheduled run is due |
| `npm test` | Unit tests: scheduler, de-duplication, robots.txt, structured data, clean-up |
| `npm run build` | Production build |

## Safeguards

- Only one sync runs at a time. A run stuck for 30 minutes is marked failed.
- Signed-in non-admins can start one sync every 30 minutes.
- Scheduled syncs use social tokens only of people who ticked **"Let scheduled syncs use my connected accounts."**
- Admins can hide wrong or duplicate events from the event page. Rows with `manual = true` (for corrections made in the database) keep their text when later syncs find the same event.
- Everything a page or post says is treated as data. The extraction prompt tells the model never to follow instructions found in the material.
