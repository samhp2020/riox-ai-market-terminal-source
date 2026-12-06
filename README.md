# RioX Terminal V3.5.34 — Bloomberg-style

Indian-market terminal on Zerodha Kite Connect with a classic **Bloomberg Terminal** look
(black + amber, dense monospace panels, sharp edges).

Live indices/stocks, option chain with IV and Greeks, news, pre-market view,
rule-based AI reading, live portfolio, screener, company view and economy feed status.


## V3.5.29 — Technical Analysis & Pattern Alerts

Open the **Technical Analysis** tab to inspect the selected broker's candle feed across 1m, 3m, 5m, 10m, 15m, 30m, 1H and 1D timeframes. The dashboard calculates moving averages, RSI, MACD, ATR, Bollinger bands, classic daily pivots, recent support/resistance and candlestick patterns.

To receive follow-through notifications, select a symbol/timeframe and click **Monitor this symbol**. The backend checks monitored pairs during the live market session (up to 10 pairs, approximately once per minute). A pattern alert is created only after the next completed candle closes beyond the pattern candle high/low. Click **Enable desktop notifications** to allow Windows/browser notifications; optional sound and in-app toast are also available.

Monitoring requires the terminal/backend to remain running and the selected broker's live stream to be connected. It does not send notifications while the PC is off. Pattern detection is rule-based, may produce false positives, and is not a guaranteed trading signal.

## Run (Windows)
Double-click `START_RIOX_TERMINAL.bat`, or manually:
```bat
cd backend && python -m venv .venv && .venv\Scripts\activate && pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
```bat
cd frontend && npm install && npm run dev
```
Open http://localhost:3000, click **Set up Kite**, then **Connect Kite**.
In the Kite developer console set the Redirect URL to `http://localhost:8000/api/kite/callback`.
Kite tokens expire every day, so click **Connect Kite** once each morning.

## Private LAN access (multiple devices)

RioX can be opened from other devices on the same trusted home/office network.
The launcher binds the frontend and backend to the PC's LAN interfaces.

1. Start RioX on the Windows host PC with `START_RIOX_TERMINAL.bat`.
2. On that PC, run `ipconfig` and note the Wi-Fi/Ethernet **IPv4 Address**.
3. If Windows Firewall blocks access, right-click `INSTALL_LAN_FIREWALL_ADMIN.bat`
   and choose **Run as administrator** (allows TCP 3000 and 8000 on Private networks only).
4. On another device connected to the same Wi-Fi/LAN, open `http://<HOST-PC-IP>:3000`.
5. Keep the host PC and both RioX service windows running.

This is LAN access, not internet hosting. Do not configure router port forwarding or
expose ports 3000/8000 to the public internet. Only use a trusted private network.
Broker OAuth callbacks may require registering the host PC's LAN IP callback URL
in the broker developer console (for example `http://<HOST-PC-IP>:8000/api/kite/callback`)
and using that same redirect URI in the broker configuration. If the host IP changes,
update the registered callback or reserve a DHCP address in your router.

## What changed in 2.1 (base)
Fixed: `/api/screener` was dead (decorator swallowed by a comment); NIFTY option chain mixed in BANKNIFTY/FINNIFTY strikes;
BANKNIFTY/FINNIFTY spot fell back to NIFTY 50; PCR/max pain used only ±11 strikes (now whole expiry); portfolio showed
"KeyError: data" instead of the real error; dead Reuters feed; CORS was open to every website (now localhost:3000 only);
backend hammered Kite and RSS on every poll (now cached, news fetched in parallel); Portfolio crashed when only one
broker call failed; stale subscriptions were lost on websocket reconnect.
Added: live scrolling ticker over WebSocket, Ctrl+K search, candlestick charts with ranges, IV + Greeks (computed locally),
data-driven AI reading (facts / derived reading / risks, each with its basis), FX + gold + crude via nearest futures,
RBI primary releases, company return/volatility stats, screener filters, full portfolio (positions, holdings, orders, funds).

## Not available (and not faked)
GIFT Nifty, machine-readable India macro time series, FII/DII time series and company fundamentals still require dedicated licensed/exchange feeds; the terminal says so instead of inventing values. Global reference indices and primary macro releases are now available when their public feeds respond.
IV and Greeks are Black-Scholes estimates (r = 7%), not exchange values.
Kite market data is for your personal use; redistribution needs exchange permissions.


## V2.2 additions
- Live global-market reference dashboard (when the public reference feed is reachable).
- Primary-source macro release aggregation (RBI, Federal Reserve, BLS).
- Sector dashboard from live streamed constituents.
- Persistent local watchlists and live-tick alerts.
- Portfolio exposure/risk view.
- Technical research endpoint (RSI, EMA20/50/200, volume ratio).
- Optional OpenAI-powered market-context analysis through `OPENAI_API_KEY`; the terminal still works without it.
- No fabricated macro, fundamentals, FII/DII, or global values when a source is unavailable.


## AI Brain free LLM
The AI Brain supports OpenRouter's free-model router. Add `OPENROUTER_API_KEY` and optionally keep `OPENROUTER_MODEL=openrouter/free` in `backend/.env`. The terminal caches the LLM briefing for 10 minutes and provides a manual Refresh button to avoid wasting free requests. OpenAI remains an optional fallback.


## AI provider
- Primary: Gemini API (`GEMINI_API_KEY`, default `gemini-3.5-flash-lite`)
- Backup: OpenRouter free router (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL=openrouter/free`)
- The AI briefing and personal market chat automatically fall back to OpenRouter when Gemini is unavailable or rate-limited.


## V2.7 Rio hands-free AI voice
- Added a hands-free wake-word mode using the browser microphone: say **“Rio”** and then ask your market question.
- Rio automatically captures the command, sends it to Gemini/OpenRouter, and speaks the answer using Gemini natural TTS.
- Hands-free mode automatically enables voice replies and pauses listening while Rio is speaking to prevent microphone feedback.
- Fixed the `Voice input: aborted` message: normal browser `aborted` / `no-speech` events are no longer shown as errors.
- Removed the browser SpeechSynthesis fallback so the old voice cannot overlap the Gemini natural voice. Only the Gemini audio path is used for voice output.
- Added protection against stale/overlapping TTS requests. Starting a new voice cancels the previous audio.
- Manual voice input remains available without enabling Rio hands-free.

**Browser note:** Rio wake-word detection uses Chrome/Edge Speech Recognition, so the browser tab must remain open and microphone permission must be granted. This is not a low-level OS wake-word engine like Alexa/Siri; it is the terminal's browser-based hands-free mode.


## Fast live-price path
- Command Center prices now use the Kite WebSocket snapshot instead of waiting for the 3-second REST poll.
- The local browser WebSocket pushes the latest subscribed benchmark/core-equity snapshot every 250 ms.
- Movers, breadth and the selected major-instrument price are overlaid from the live stream when available.
- REST polling remains for heavier data such as options, news, portfolio and analytics.
- This reduces UI price-display latency; actual tick arrival still depends on Kite/exchange feed timing.


## V3.5.4 broker update
- Fixed the header **POS P&L** so it uses the broker-reported `total_pnl` from Portfolio instead of recomputing P&L from the live market stream. This keeps the header and Portfolio totals consistent.
- Redesigned the header position/P&L strip with broker name, LIVE badge and open-position count.
- Added **Broker Connections** UI for both **Kite / Zerodha** and **Upstox**.
- Added Upstox OAuth configuration, login callback, profile/status, positions, holdings, funds and orders.
- Portfolio now has separate **Kite** and **Upstox** views so their account values are not mixed silently.
- Added Upstox portfolio risk view.
- Frontend API/WebSocket URLs now follow the current browser hostname, which also makes the terminal usable from another device on the same LAN when the backend is reachable.

### Upstox redirect
For the default desktop/local setup, register:
`http://localhost:8000/api/upstox/callback`

Upstox uses OAuth 2.0: the terminal sends the user to Upstox, receives a one-time authorization code, and exchanges it server-side for an access token. Upstox documents this flow and the portfolio endpoints in its developer documentation.


## V3.5.7 — Single active broker feed
- Select exactly one active broker: Kite or Upstox.
- Active broker selection is synchronized to the backend.
- Upstox mode uses Upstox V3 WebSocket for live market ticks, Upstox V3 historical candles, Upstox quotes, Upstox option chain, and Upstox-based screener/movers/breadth.
- Kite mode keeps the existing Kite WebSocket/REST/historical path.
- Portfolio endpoints remain broker-specific and are never mixed.
- Added `upstox-python>=2.23.0` for Upstox MarketDataStreamerV3.
- Fixed missing React `useEffect` import in Portfolio.

## X Fast News Wire (V3.5.16)

Optional X integration is available in the News tab. Add the following to `backend/.env`:

```env
X_BEARER_TOKEN=your_x_api_bearer_token
X_NEWS_ACCOUNTS=@Reuters,@CNBCTV18Live,@ANI
X_NEWS_QUERY=
```

Restart the backend after changing `.env`. The News tab will show an `X Wire` panel with latest posts, author, timestamp, direct X link and engagement counts. The optional `Enable desktop alerts` button can show browser notifications for newly received X posts while the terminal is open.

X data is attributed social-news information and is not treated as verified market fact. X API access and usage charges depend on the current X developer plan.


## Market Flow (V3.5.22)

Open the **Market flow** tab to view live NIFTY 50 / Bank Nifty constituent breadth, estimated index-point contributors pushing up or pulling down the index, and a contribution ledger. It uses the active broker's WebSocket ticks and displays no demo values. Contribution estimates use configured reference weights and are not the official index divisor calculation. NIFTY 50 contribution coverage currently includes configured top-weight constituents; all configured constituents can still be counted for breadth.

## V3.5.23 — Stock Intelligence
- Added a separate **Stock Intel** research workspace inspired by the broad company-research structure of Tijori Finance.
- Includes company snapshot, profile, annual/quarterly P&L, balance sheet, cash-flow tables, ratios, peer comparison, business/segments and shareholding sections.
- Quote and price statistics follow the selected broker (Kite or Upstox). Public fundamentals and statements are explicitly labelled Yahoo Finance public-feed data.
- Missing fields are not guessed. Shareholding, market share, revenue mix and operational metrics show unavailable until a verified/authorized data source is connected.
- Includes NSE/BSE filing links for verification. The existing Analysis tab is retained.


## V3.5.24 — Derivatives Order Flow

Market Flow includes a new Derivatives Order Flow view alongside the existing index-contribution view. It supports NIFTY 50 F&O, BANK NIFTY F&O and All F&O; futures price/OI build-up classification; bullish/bearish spread and flow lanes; a futures scanner; and per-underlying futures candles plus options open-interest context.

The active broker remains the sole data source. Kite nearest-expiry futures are subscribed in FULL WebSocket mode for OI; previous-session OI is loaded asynchronously at a conservative pace. Upstox futures are mapped from the Upstox instrument master and streamed only when Upstox is the selected broker. If a live tick or prior OI is unavailable, the UI reports waiting/missing or `OI PENDING`; it does not fabricate values. PCR is contextual OI data, not proof of new writing. Sector confirmation remains unavailable until a verified sector mapping is supplied.

See `CHANGELOG_V3.5.24_ORDERFLOW.md` for details and validation notes.




---

## Public download and Windows installation

For the easiest setup, download the latest **RioX Terminal V3.5.34 ZIP** from the
repository's **Releases** page and extract it to a folder on your Windows PC.

- Requirements: Windows 10/11, Python 3.11+, Node.js LTS, and internet access for
  first-time dependency installation.
- Start: double-click `START_RIOX_TERMINAL.bat`.
- Stop: double-click `STOP_RIOX_TERMINAL.bat`.
- Local address: `http://localhost:3000`; LAN address: `http://<HOST-PC-IP>:3000`.
- Full instructions: see [`INSTALLATION.md`](INSTALLATION.md).

### Broker support

Zerodha Kite is the default broker (`ACTIVE_BROKER=kite`). The optional Upstox
integration is retained. The application uses one active broker at a time; users may
switch brokers in the app.

### Before connecting a broker

Configure your own Kite Connect credentials through the app's setup flow. For Kite,
the registered redirect URL must be:

`http://localhost:8000/api/kite/callback`

Do not share or commit real `.env` files, API secrets, access tokens, or personal
broker credentials. Only the placeholder `backend/.env.example` belongs in source control.

### Disclaimer

RioX is a self-hosted market information and analysis tool. It is not a broker, does
not guarantee trading outcomes, and its indicators/AI commentary can be inaccurate.
Market data, trademarks, logos, fonts, and third-party integrations may remain subject to their respective provider, exchange, vendor, or upstream licence terms. Verify applicable permissions before redistribution.
