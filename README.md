# PricePilot

PricePilot compares Indian shopping catalog variants and estimates what shoppers will pay. The React/Vite application uses an Express REST and server-sent events API. PostgreSQL stores the live catalog and account data. Redis and BullMQ support scheduled processing of licensed price observations.

## QuickCommerceAPI price comparison

For local development, place the QuickCommerceAPI key on one line in `backend/quickcommerce.local.key` and run `npm run dev`. For Vercel, set `QUICKCOMMERCE_API_KEY` as a sensitive Production variable on the backend project and redeploy it. On Vercel, this setting takes precedence over `QUICKCOMMERCE_SERVER_KEY`. Open http://localhost:5173 locally and enter a product name. This screen uses QuickCommerceAPI without PricePilot accounts, SerpApi, PostgreSQL or Redis. It defaults to Koramangala, Bengaluru and also offers New Delhi and Mumbai presets because stock and price depend on the delivery location.

Keyword search uses [QuickCommerceAPI group search](https://quickcommerceapi.com/docs) with Amazon, Flipkart and Blinkit selected by default. Choose up to three of the 16 supported Indian search platforms. Searches cost one credit per responding retailer per page. When multiple variants match the query, select the exact product to compare up to three retailers on the current page, ranked by availability and price. Cross-store matches require a shared GTIN or matching brand, title and variant details. Item details cost one credit per successful lookup. Direct product links from Amazon India, Flipkart, Blinkit, Zepto, Croma and Reliance Digital use a single-retailer item lookup. Croma and Reliance Digital are item-only upstream.

## Run the demo

Use Node.js 22 and npm. From this directory:

```sh
npm ci
npm run generate -w backend
npm run demo
```

Open http://localhost:5173 and search for **iPhone 16**, **Sony WH-1000XM5**, or **MacBook Air**. You can also paste `https://www.apple.com/in/iphone-16/`. The demo uses sample stores, category photos, prices, and one example card offer. It runs without PostgreSQL or Redis. Accounts and the tracking worker use live mode. Demo mode starts with empty price history.

`npm run dev` starts the Vite development server and watched backend. `npm run build` creates frontend assets. `npm run serve` previews those assets with the backend.

## Frontend and backend configuration

Use `frontend/.env.example` and `backend/.env.example` as templates for each app's own `.env`. Both templates support the local demo without credentials.

- Frontend app. Run `npm run dev -w frontend` locally. For a separate production deployment, run `npm ci` and `npm run build -w frontend` from the repo root. Publish `frontend/dist` and route client-side URLs to `index.html`. Set `VITE_API_BASE_URL` at build time to the public backend URL including `/api`, such as `https://api.example.com/api`. Leave it empty when the frontend host proxies `/api` to the backend. Vite dev and preview use `PRICEPILOT_API_TARGET` for that proxy.
- Backend app. Run `npm ci`, `npm run generate -w backend`, and `npm run start -w backend` from the repo root. Configure the backend service's environment using `backend/.env.example`. Set `APP_ORIGIN` to the exact frontend origin, such as `https://app.example.com`. For production accounts, serve both apps over HTTPS on the same site, such as `app.example.com` and `api.example.com`, so refresh cookies work. When the two hosts use unrelated domains, proxy `/api` through the frontend origin for account support.

For the PricePilot Vercel frontend, set the project's Root Directory to `frontend` and leave `VITE_API_BASE_URL` empty. The frontend's `vercel.json` forwards `/api` to the deployed Express backend. If you deploy to a different backend project, update the rewrite destination and redeploy the frontend. To connect directly across origins, set `VITE_API_BASE_URL` to that backend's URL and set backend `APP_ORIGIN` to the exact frontend origin. Check `/api/health` on the frontend URL after redeploying.

## Run with infrastructure

1. Set `DEMO_MODE=false` in `backend/.env` and generate a unique `JWT_SECRET` of at least 32 characters for accounts.
2. For local PostgreSQL and Redis processes, set `DATABASE_URL` (for example, `postgresql://pricepilot:password@localhost:5432/pricepilot`) and `REDIS_URL` (for example, `redis://localhost:6379`), then run `npm run migrate -w backend` and `npm run dev`.
3. For Docker, set a URL-safe `POSTGRES_PASSWORD` in `backend/.env` and run `docker compose --env-file backend/.env up --build`. The migration service applies the included Prisma migration before API startup. The frontend is published on loopback port 5173. To include the scheduled worker, run `docker compose --env-file backend/.env --profile tracking up --build`.
4. Outside Docker, run `npm run worker -w backend` in a separate process. `TRACKING_INTERVAL_MS` defaults to one hour. The worker uses each provider-supplied observation timestamp, deduplicates snapshots, and applies an alert cooldown. It does not make fresh retail observations. Schedule the approved feed's upstream delivery separately.
5. For HTTPS deployment, set `APP_ORIGIN` to the actual public frontend origin and set `NODE_ENV=production` on the API for secure cookies. Keep PostgreSQL and Redis on private networks and configure backups. Stream events without reverse proxy buffering.

## External integrations

- **Licensed files** supply verified offers and approved product URL lookups. Run `npm run import-feed -w backend -- /absolute/path/catalog.json` where the API database is accessible. The [feed format](docs/licensed-feed.md) explains fields and retention flags. Operate the importer only with licensed source material.
- **SerpApi** uses `SERPAPI_API_KEY` (the legacy `SERPAPI_KEY` is accepted). Set `DEMO_MODE=false`. No database or Redis is required for observed Shopping comparisons. Amazon and Flipkart links resolve via a matching catalog entry or a matching Google organic result. Google Shopping provides discovery and Google Immersive Product can supply additional merchant listings. The comparison shows observed INR item prices and displays checkout totals separately when Google supplies sufficient data. [Google Shopping](https://serpapi.com/shopping-results) · [Google Immersive Product](https://serpapi.com/google-immersive-product-api)
- **Google Sign-In** uses `GOOGLE_CLIENT_ID`, a Google OAuth web client ID registered for `APP_ORIGIN`. The browser obtains a Google credential and the API checks its signature and audience. Accounts with an existing email require their existing sign-in method.
- **Assistant** uses `LLM_API_KEY`, `LLM_MODEL`, and optionally `LLM_URL` for an OpenAI-compatible chat endpoint. The LLM classifies intent. The API selects all prices and source links using stored comparison data. Without those settings the assistant returns deterministic guidance.
- **Password reset** uses `SMTP_URL` and `MAIL_FROM`. Auth uses Argon2id hashes, short-lived JWT access tokens, and rotated opaque HTTP-only refresh tokens.
- **Admin role** requires an operator to grant `role=admin` to a known user in PostgreSQL. Registration always creates consumer accounts. The UI reads metrics, jobs and match records, and can enable or disable catalog retailers.

## Testing

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

For the observed-price regression suite, run npm run build and then npx playwright test --config playwright.shopping.config.js. This suite uses a test-only SerpApi transport. The regular Playwright suite starts separate demo services and checks search, autocomplete, variant selection, price filters, history empty state, comparison and viewport overflow on mobile, tablet and desktop. Set `PRICEPILOT_BROWSER_PATH` to use an installed Chromium-based browser.

See [OpenAPI](docs/openapi.json) for the REST routes. All monetary amounts in the API and database are integer paise. Expired listings, unverified sources, incomplete shipping totals, and uncertain variants stay outside the default ranking. Product URL search checks approved stored references and can identify the product through Google Search. Approved Amazon and Flipkart short-link hosts receive bounded HTTPS GET requests for redirect headers. The validated final retailer product URL is used for identification without fetching the retailer page.

## Production limits

This repository delivers a working demo and a live catalog ingestion path. Production readiness still requires provider access, live integration validation, deployment configuration and operational testing.

- Direct Amazon India Creators API, Flipkart Affiliate API and other retailer API adapters are pending provider-side access and implementation. A recognized product URL domain does not indicate an active integration. Amazon and Flipkart short links can follow up to five approved redirect requests to reach a valid product in the same retailer family. No retailer scraping is enabled.
- Search jobs and circuit breakers are process-local. Run a single API instance for streaming consistency until distributed search state, shared rate limiting and provider quota enforcement are added. Redis records popularity and runs tracking jobs. Response caching and provider retries are not implemented.
- Alerts currently deliver target-price notifications in-app. Retailer-specific targets are available via the API. Back-in-stock, email price alerts, web push, and consumer watchlist management beyond target alerts are pending.
- The comparison UI covers condition, verifiability, stock and card preferences. Variant uncertainty is handled by selecting a result. Multi-image galleries, pincode availability, and full advanced filtering are pending. Verified price drops require at least two retained observations and a fresh listing.
- The assistant summarizes selected product evidence and does not generate freeform advice or independently discover alternatives from a question. The admin interface is read-only for match review and jobs. Offer edits, match corrections, quota and cost reporting, affiliate tagging and conversion reporting are pending.
- PostgreSQL, Redis, Google, SMTP, LLM and SerpApi need environment-specific smoke tests before deployment. The demo suite needs no credentials.


## Run live shopping comparisons

In `backend/.env`, set `SERPAPI_API_KEY` and `DEMO_MODE=false`. PostgreSQL and Redis can be left blank for shopping-only operation. Run:

```sh
npm ci
npm run build
npm run serve
```

Open http://localhost:5173. Prices remain observations and never populate the verified offer, history, or alert database. Comparison links expire after 20 minutes and require the same API process. Google may return discovery cards without direct merchant URLs, usable INR prices, or variant evidence. Such cards cannot supply a ranked price. Requests use one Google Shopping call, at most two Google Immersive Product calls, and one Google Search call when link identification requires it. Short links and ambiguous variants can require a manual product-name search.

In non-production mode, query /api/dev/providers directly on the loopback backend (default port 4000) after a search to see connectivity, latency, counts and the latest error without exposing credentials.
### Retailer metadata fallback

The API reads process environment variables first, then `backend/.env`, then the legacy root `.env`. Empty and common placeholder SerpApi keys leave the provider disabled. A permitted product page can be enabled by adding its exact HTTPS hostname to PRODUCT_METADATA_HOSTS as a comma-separated value. Configure only hosts where you are authorized to retrieve product metadata. The default is empty. Page requests do not follow redirects, send account credentials, or retry access blocks. Metadata can identify a product without a shopping key; retailer prices still require a configured price source. An Amazon US identifier is recorded with its source market and currency separately from Indian shopping comparisons.
