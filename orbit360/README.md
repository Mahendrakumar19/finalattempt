# Orbit360 (orbit360.in)

A free current-affairs website for UPSC, BPSC, UPPSC and other State PCS aspirants. It is a Final Attempt initiative.

- Design and build plan: https://claude.ai/artifact/WwqWNgRTmUBq29bmKAPCrB
- This folder holds the Next.js 16 app (Next 16.2.9, React 19.2.4, plain CSS).

## Run it

```
cd orbit360
npm install
cp .env.example .env.local   # set ORBIT_API_URL to a backend that has /api/orbit/v1
npm run dev                  # http://localhost:3100
npm run build && npm start   # production, port 3100
```

The app talks to the backend only from its own server (`ORBIT_API_URL`), so the browser never calls the backend and no CORS change is needed. Pages are refreshed from the API every 5 minutes.

## Pages (Phases 2 and 3)

| Address | Page |
|---|---|
| `/`, `/hi` | Home: latest edition, recent editions, state corner, monthly compilation |
| `/daily` | Opens the newest edition |
| `/daily/YYYY-MM-DD` | One day's edition, grouped into National, International, Editorial, State, Places, Also in news |
| `/news/<slug>` | Article with "Why in news", the 360° view tabs, body, previous/next and related stories |
| `/archive?month=YYYY-MM` | Calendar of editions, with the weekly, monthly and yearly compilations |
| `/weekly/<key>`, `/monthly/YYYY-MM`, `/yearly/YYYY` | One published compilation, grouped by section (PDF link once Phase 5 adds it) |
| `/exam/upsc` (`bpsc`, `uppsc`, `pcs`) | Stories for one exam |
| `/state/bihar`, `/state/uttar-pradesh`, `/state/arunachal-pradesh` | State stories |
| `/section/national` (`international`, `editorial`), `/places-in-news` | One section |
| `/search?q=` | Search (not indexed; limited to 30 searches a minute per visitor) |
| `/videos` | YouTube explainers from the existing video sync |
| `/quiz`, `/quiz/<slug>` | Daily quiz on the existing quiz API; answers go through `/api/quiz/<slug>` on this server. Full HTML papers open on the Final Attempt site |
| `/about`, `/privacy`, `/terms` | Site pages (review the wording before launch) |

`?exam=upsc|bpsc|uppsc|pcs` filters Home and Daily. English pages live at the root and Hindi pages under `/hi` (`src/proxy.ts` rewrites the root to `app/[lang]`, and `/en/…` redirects to the root). A Hindi article that has no Hindi text yet shows a notice, carries `lang="en"`, and is `noindex` with its canonical set to the English page.

## Decisions (24 Dec 2026)

- English at `/`, Hindi at `/hi`. Product copy is written in proper English or proper Hindi, never Hinglish.
- Content comes from the Final Attempt backend: the same current-affairs editions, articles, compilations and daily quiz. There is no separate database.
- Everything is free. Login is optional and uses the Final Attempt account ("Login with Final Attempt", one-time code).
- Website only. No mobile app for now.
- About 2–4 weeks after launch, the Final Attempt current-affairs URLs get a 301 to Orbit360.
- States at launch: Bihar, Uttar Pradesh, Arunachal Pradesh.
- Monthly and yearly PDFs are generated from compilations, then reviewed and published by an admin.

## Backend API used by Orbit360

New, in `backend/routes/orbit.ts`, mounted at `/api/orbit/v1`:

| Method and path | Purpose |
|---|---|
| `GET /home?lang&exam` | Latest edition (cards), last 7 days, state counts, latest monthly compilation |
| `GET /day/:date?lang&exam` | One day's edition as cards, with previous and next dates (`latest` works as a date) |
| `GET /editions?month=YYYY-MM` | Published dates with story counts, for the archive calendar |
| `GET /news/:slug?lang` | Full article, plus related stories and previous/next in the same edition |
| `GET /list?section&category&exam&subject&tag&page&limit` | Filtered, paged cards (exam, state, topic, editorial pages) |
| `GET /compilations?type` | Published compilations only |
| `GET /compilations/:type/:periodKey` | One published compilation with its stories as cards |
| `GET /search?q&page&exam` | Search across published stories, 20 a page, 30 requests a minute per visitor |
| `GET /sitemap` | Slugs, dates and compilation keys for sitemaps |
| `POST /auth/code` | Called on finalattemptias.com by a signed-in user. Returns a one-time code for an allowed Orbit360 redirect URI |
| `POST /auth/exchange` | Server-to-server from the Orbit360 app (`x-orbit-secret` header). Turns the code into a session |
| `GET/PUT/DELETE /me/bookmarks[/:articleId]` | Bookmarks |
| `POST /me/reading`, `GET /me/stats` | Reading streak |

These existing endpoints are used as they are:

- Daily quiz: `/api/quizzes/daily/*`, which already saves attempts for signed-in users
- Videos: `/api/youtube/videos`
- Token refresh: `/api/auth/refresh`, with the refresh token sent as a cookie by the Orbit360 server

`exam` takes `upsc`, `bpsc`, `uppsc` or `pcs`. State stories (Bihar, UP, Arunachal) show only under their own exam and `pcs`. `lang` is `en` or `hi`.

## Backend environment

| Variable | Meaning |
|---|---|
| `ORBIT360_EXCHANGE_SECRET` | Shared secret between the Orbit360 app server and the backend. Login is off until it is set |
| `ORBIT360_REDIRECT_URIS` | Optional comma-separated list of allowed callback URLs. Defaults to `https://orbit360.in/api/auth/callback` (and www, staging), plus `http://localhost:3100/api/auth/callback` outside production |

## Database

Run `backend/migrations/2027_02_orbit360.sql` once on the server, after a backup. It creates `orbit_login_codes`, `orbit_bookmarks` and `orbit_reading_days`. Until it has run, the login and `/me` routes answer 503. The public routes work without it.

## Not built yet

- Topic pages (/topic/[subject]): the news agent leaves subjects empty, so there is nothing to list yet.
- "Static link" and "PYQ connect" tabs, and a practice question inside each article: no such data per article yet.
- Phase 7 (staging), Phase 8 (launch) and Phase 9 (301 redirects from the FA current-affairs pages).

## Sign in with Final Attempt (Phase 4)

1. "Sign in" opens `/api/auth/login`. It stores a random state in an httpOnly cookie and sends the reader to `finalattemptias.com/connect/orbit360` (in `frontend/src/app/connect/orbit360`).
2. On Final Attempt, a signed-in reader gets a one-time code from `POST /api/orbit/v1/auth/code`. Anyone else is sent to the Final Attempt login first and then comes back.
3. The reader returns to `/api/auth/callback`. That route checks the state, exchanges the code server-to-server using `ORBIT360_EXCHANGE_SECRET`, and stores the tokens in httpOnly cookies (`o360_at`, `o360_rt`).
4. Pages never read the tokens. A readable `o360_in=1` cookie tells the browser to ask `/api/me/*` for the account, bookmarks and streak, so the pages themselves stay the same for every reader.
5. Each page load makes one session check, and every other account call waits for it. Because of this a rotated refresh token is never used twice at once.

To make sign-in work, set the same `ORBIT360_EXCHANGE_SECRET` in the backend and in this app, and set `ORBIT_SITE_URL` to this site's public address. The callback (`<ORBIT_SITE_URL>/api/auth/callback`) must be in the backend's allowed list.

Two points to know:
- With the Final Attempt "single device session" setting on, signing in to Orbit360 ends the reader's other sessions, including their finalattemptias.com session. A token refresh does the same, as it does on Final Attempt itself.
- Quiz attempts made while signed in are saved to the reader's Final Attempt account.

## Compilation PDFs (Phase 5)

- When a weekly, monthly or yearly compilation is combined, the backend makes a PDF in English and one in Hindi for each site, Final Attempt and Orbit360 (`backend/services/compilationReview.ts`; the book layout is in `compilationPdfRender.ts`).
- Nothing of a new compilation is visible until an admin approves it for that site in the FA admin panel, under "Compilation Review". There an admin can also download it as a Word file and upload their own PDF per site and language.
- Every PDF gets the site's logo watermark (`pdfWatermark.ts`), including uploaded ones. Until approval they are in private storage.
- Combining a live compilation again changes nothing for readers until the new version is approved. A page with no PDF in its own language links to the other language's PDF.
- Hindi uses only text the team wrote in Hindi. A story with no Hindi yet appears in English and is marked so.
- Printing runs with JavaScript off, and every request except the web fonts is blocked.

Server settings (backend):
- `MINIO_ENABLED=true`: PDFs are stored in MinIO. Without it they are kept on the backend server's persistent disk and served from `BACKEND_URL`.
- Puppeteer needs Chrome and its system libraries on the server (`npx puppeteer browsers install chrome`).

## Search engines and sharing (Phase 6)

| Address | What it is |
| --- | --- |
| `/robots.txt` | On orbit360.in: everything open except `/api/`, search, saved and sign-in error pages. On any other address (staging, preview, local): everything closed. |
| `/sitemap.xml` | Index of the files below. |
| `/sitemaps/pages.xml` | Home, lists, exam, state and section pages, every daily edition and compilation, in English and Hindi, with hreflang. |
| `/sitemaps/articles-YYYY.xml` | Stories of one year. The Hindi address is listed only when the story has Hindi text (otherwise that page is noindex). |
| `/sitemaps/news.xml` | Google News: stories from today and yesterday (India time). |
| `/rss/en.xml`, `/rss/hi.xml` | The last three editions. Every page links to the feed in its language. |

- Structured data: Organization and WebSite (with search) on the home page, and NewsArticle and BreadcrumbList on every story.
- Share images (1200×630) for every page, with a card of its own for each story and each daily edition. The English cards are drawn by `next/og`. That library cannot join Devanagari letters, so Hindi cards are drawn by Chrome on the backend (`POST /api/orbit/v1/share-card`, which accepts only calls carrying the shared secret). If the backend does not answer, an English card is shown for 5 minutes.
- Before launch:
  - Add orbit360.in to Google Search Console and submit `/sitemap.xml`.
  - To appear in Google News, apply through the Publisher Center.

## Quiz and sharing extras

- **Monthly mega quiz:** in the FA admin (Daily Quiz), give a quiz a category that contains the word "Mega", for example "Monthly Mega Quiz". It then appears in its own section on `/quiz`, and not among the daily ones.
- **Day's quiz on every story:** a story links to the daily quiz published on its edition's date.
- **Score sharing:** after a quiz, "Share my score" opens the phone's share sheet (or WhatsApp) with a link such as `/quiz/<slug>/score/8-10`. That page is noindex. Its preview card shows the score, and it invites the reader to take the quiz. Nothing is stored.
- **Standing:** after a quiz, the reader sees what share of signed-in takers they beat (best attempt each). It is shown only once at least 10 people have taken that quiz (`GET /api/orbit/v1/quiz-standing/:quiz`).
- **Quiz history:** the Saved page lists the daily quizzes the reader took while signed in (`GET /api/orbit/v1/me/quizzes`).
- **Daily post image:** `/daily/<date>/post-image` (and `/hi/…`) is a 1080×1080 picture of the day's top five stories, for WhatsApp, Telegram and Instagram. Each daily page links to it. The Hindi image is drawn by Chrome on the backend.
- **Places in news:** cards show the place map that the news agent puts in the story.

Check before relying on standing and history: `lms_quiz_attempts` is defined twice in `backend/db.ts`. One definition has a foreign key to `lms_quizzes`. If the live table has that key, daily-quiz attempts fail to save, and the daily quiz route ignores the error without telling anyone. In that case history and standing stay empty.

## Site settings (FA admin → "Orbit360 Site")

Everything on orbit360.in besides the news, quizzes and PDFs:
- **Banners:** a strip under the header on the pages you pick (or every page), in English and Hindi, with an optional link and an end date.
- **Pinned story:** the home page's lead story, while it is in the latest edition.
- **Sidebar promo:** one picture (uploaded through `/api/upload`) with a link.
- **Videos:** YouTube or Instagram links. The newest three show on the home page; all show at the top of `/videos`.
- **Social links:** shown in the footer.

Stored as one JSON row in `orbit_settings` (`backend/services/orbitSettings.ts`, checks in `orbitSiteClean.ts`). The backend creates the table on the first save; `backend/migrations/2027_03_orbit360_settings.sql` does the same by hand. Routes: `GET /api/orbit/v1/site` (public), `GET`/`PUT /api/orbit/v1/admin/site` (content managers). The site re-reads it every minute.
