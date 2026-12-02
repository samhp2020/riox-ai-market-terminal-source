# AI Market Terminal V3.5.16 — X Fast News Wire

- Added optional X API integration inside the News tab.
- New X Wire panel shows latest posts from configured trusted X news accounts.
- Direct X links, author, timestamp/age, verification marker and engagement counts.
- Polls the X recent-search endpoint every 15 seconds with backend caching.
- Optional browser desktop notifications for newly received X posts while the terminal is open.
- X integration is disabled cleanly when credentials are absent; no fake/demo X data.
- Configure `X_BEARER_TOKEN` and `X_NEWS_ACCOUNTS` in `backend/.env`.
- Important X claims remain attributed social leads and should be verified against primary sources.
