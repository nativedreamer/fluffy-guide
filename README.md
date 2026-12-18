# TipHarvest

TipHarvest is a Vercel-deployable Next.js PWA that scans user-approved betting sites for explicitly marked free-tip sections. It never fabricates tips, never clicks ads or shorteners, and preserves source provenance for every extracted record.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` and add one or more HTTP(S) seed URLs. The scanner accepts at most five URLs per run. After a scan, select discovered betting-platform domains in the Link mailroom approval list and run the scan again to crawl their approved content links.

## Integrity rules

- Only blocks matching markers such as `free tips`, `free picks`, `free predictions`, `today's free`, or `daily free` are eligible.
- Blocks marked VIP, premium, paid, subscription, fixed, buy, login, or members only are excluded.
- Links are inspected passively from `href` attributes. Ads and trackers are dropped. Shorteners and redirectors are quarantined and never followed.
- Approved content links are crawled one hop from the seed pages with no page-count cap. Links found on crawled pages are recorded but are not recursively crawled.
- Requests are deduplicated and paced with an 800 ms minimum gap per domain. HTTP 429 responses stop that page without aggressive retries; no public proxy list is used.
- The dashboard keeps the table compact by hiding the long raw-text field; `raw_text` remains preserved in JSON/CSV exports and the agent feed.
- Empty or blocked pages return an explicit status and an empty tip list.
- Each tip includes `source_url`, UTC `scraped_at`, `section_heading`, and verbatim `raw_text`.

## Optional environment variables

Copy `.env.example` to `.env.local`. `HEADLESS_FETCH_URL` and `HEADLESS_FETCH_TOKEN` can point to an approved external browser-fetch service for JavaScript-rendered pages. If they are absent, the scanner reports `requires_js_rendering` instead of inventing results.

Set `AGENT_FEED_API_KEY` to require `x-api-key` or `Authorization: Bearer ...` for `/api/agent-feed`.

The default store is an in-memory latest-result store, so the app is safe without a database. Replace `lib/scan-store.ts` with a Vercel KV, Postgres, or Upstash implementation when durable multi-instance history is needed.

## Test and build

```bash
npm test
npm run lint
npm run build
```

## Deploy to Vercel

Import the repository into Vercel. The project uses the Next.js framework automatically. Add optional environment variables in Project Settings, then deploy.
