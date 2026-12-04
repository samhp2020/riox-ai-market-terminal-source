<div align="center">

# ◼ RioX Terminal

### Bloomberg-style market terminal for Indian markets

*Live data · Option chain & Greeks · Technical analysis · Order flow · AI voice assistant*

![Version](https://img.shields.io/badge/version-3.5.34-FFB000?style=for-the-badge&labelColor=000000)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-FFB000?style=for-the-badge&labelColor=000000)
![Python](https://img.shields.io/badge/python-3.11%2B-FFB000?style=for-the-badge&labelColor=000000)
![Brokers](https://img.shields.io/badge/brokers-Kite%20%7C%20Upstox-FFB000?style=for-the-badge&labelColor=000000)
![Self-hosted](https://img.shields.io/badge/self--hosted-100%25%20local-FFB000?style=for-the-badge&labelColor=000000)

**Black + amber · dense monospace panels · sharp edges · zero fabricated data**

[Quick Start](#-quick-start) · [Features](#-features) · [Configuration](#-configuration) · [Brokers](#-broker-support) · [Changelog](#-changelog) · [Disclaimer](#-disclaimer)

</div>

---

## ✦ Overview

RioX is a self-hosted terminal for Indian equity and derivatives traders. It connects to your own **Zerodha Kite Connect** or **Upstox** account and streams live prices, option chains, order flow, news and analytics into a classic Bloomberg-inspired interface.

> **Principle:** if a data source is unavailable, RioX says so. It never invents values.

---

## ✦ Features

| Area | What you get |
|---|---|
| **Live Markets** | Indices and stocks over WebSocket, scrolling ticker, 250 ms snapshot push, movers and breadth |
| **Option Chain** | Full-expiry chain, PCR, max pain, IV and Greeks (Black-Scholes, r = 7%) |
| **Technical Analysis** | 1m–1D timeframes, MA / RSI / MACD / ATR / Bollinger, pivots, support/resistance, candlestick patterns |
| **Pattern Alerts** | Monitor up to 10 symbol/timeframe pairs with confirmation-based alerts and desktop notifications |
| **Market Flow** | NIFTY 50 / Bank Nifty contribution ledger and breadth |
| **Derivatives Order Flow** | Futures price/OI build-up, bullish/bearish lanes, F&O scanner, options OI context |
| **Stock Intel** | Company snapshot, P&L, balance sheet, cash flow, ratios, peers, filing links |
| **Portfolio** | Positions, holdings, orders, funds and risk/exposure view, kept separate per broker |
| **AI Brain** | Rule-based reading plus LLM briefing (Gemini primary, OpenRouter backup) |
| **Rio Voice** | Hands-free wake word ("Rio") with natural Gemini TTS |
| **News** | Parallel RSS fetch, RBI / Fed / BLS primary releases, optional X Fast News Wire |
| **Productivity** | `Ctrl+K` search, persistent watchlists, live-tick alerts, screener, sector dashboard |

---

## ✦ Quick Start

### Requirements

- Windows 10 / 11
- Python **3.11+**
- Node.js **LTS**
- Internet access for first-time dependency install
- A Zerodha Kite Connect and/or Upstox developer account

### One-click launch

1. Download the latest **RioX Terminal V3.5.34** ZIP from the repository's **Releases** page.
2. Extract it to a folder.
3. Double-click **`START_RIOX_TERMINAL.bat`**.
4. Open **http://localhost:3000**.

Stop anytime with **`STOP_RIOX_TERMINAL.bat`**. Full details: [`INSTALLATION.md`](INSTALLATION.md).

### Manual launch

**Backend**
```bat
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend**
```bat
cd frontend
npm install
npm run dev
```

### First-time broker connection

1. Open http://localhost:3000 and click **Set up Kite**, then **Connect Kite**.
2. In the Kite developer console, set the Redirect URL to:
   ```
   http://localhost:8000/api/kite/callback
   ```
3. Kite tokens expire daily, so click **Connect Kite** once each morning.

---

## ✦ Broker Support

Zerodha Kite is the default (`ACTIVE_BROKER=kite`). Upstox is optional. **Only one broker is active at a time**, and you can switch inside the app.

| | Kite / Zerodha | Upstox |
|---|---|---|
| Live ticks | Kite WebSocket | Upstox V3 WebSocket |
| Historical candles | Kite REST | Upstox V3 |
| Option chain | Kite | Upstox |
| Futures / OI | Nearest-expiry, FULL mode | Instrument master mapping |
| Redirect URL | `http://localhost:8000/api/kite/callback` | `http://localhost:8000/api/upstox/callback` |

Portfolio data is always broker-specific and is never mixed. The header **POS P&L** uses the broker-reported `total_pnl`, so it matches the Portfolio tab.

---

## ✦ Configuration

Copy `backend/.env.example` to `backend/.env` and fill in only what you need. **Never commit a real `.env`.**

```env
# Broker
ACTIVE_BROKER=kite

# AI (optional)
GEMINI_API_KEY=your_key            # primary, default model: gemini-3.5-flash-lite
OPENROUTER_API_KEY=your_key        # backup
OPENROUTER_MODEL=openrouter/free
OPENAI_API_KEY=                    # optional fallback

# X Fast News Wire (optional)
X_BEARER_TOKEN=your_x_api_bearer_token
X_NEWS_ACCOUNTS=@Reuters,@CNBCTV18Live,@ANI
X_NEWS_QUERY=
```

Restart the backend after any `.env` change. The terminal works fully without any AI or X keys.

---

## ✦ Feature Details

<details>
<summary><b>📈 Technical Analysis & Pattern Alerts</b></summary>

<br>

Open the **Technical Analysis** tab to inspect the active broker's candle feed across **1m, 3m, 5m, 10m, 15m, 30m, 1H and 1D**. Indicators include moving averages, RSI, MACD, ATR, Bollinger bands, classic daily pivots, recent support/resistance and candlestick patterns.

To get alerts, select a symbol and timeframe and click **Monitor this symbol**.

- Up to **10 pairs**, checked roughly once per minute during the live session.
- An alert fires only after the **next completed candle closes beyond the pattern candle's high/low**.
- Delivery: desktop notification, optional sound, in-app toast.
- The backend must stay running and the broker stream must be connected. No alerts are sent while the PC is off.

Pattern detection is rule-based and may produce false positives.

</details>

<details>
<summary><b>🌊 Market Flow & Derivatives Order Flow</b></summary>

<br>

**Index contribution view:** live NIFTY 50 / Bank Nifty breadth, estimated point contributors, and a contribution ledger. Contributions use configured reference weights, not the official index divisor, and NIFTY 50 coverage currently includes configured top-weight constituents.

**Derivatives Order Flow:** supports NIFTY 50 F&O, BANK NIFTY F&O and All F&O, with futures build-up classification, bullish/bearish lanes, a futures scanner, and per-underlying candles plus options OI context.

- Kite nearest-expiry futures stream in FULL mode for OI; previous-session OI loads asynchronously at a conservative pace.
- If a tick or prior OI is missing, the UI shows *waiting* or `OI PENDING`.
- PCR is contextual OI data, not proof of new writing.
- Sector confirmation is unavailable until a verified sector mapping is supplied.

See `CHANGELOG_V3.5.24_ORDERFLOW.md` for validation notes.

</details>

<details>
<summary><b>🏢 Stock Intelligence</b></summary>

<br>

A research workspace covering snapshot, profile, annual/quarterly P&L, balance sheet, cash flow, ratios, peers, business segments and shareholding.

- Quotes and price statistics follow the selected broker.
- Fundamentals and statements come from the **Yahoo Finance public feed** and are labelled as such.
- Shareholding, market share, revenue mix and operational metrics show *unavailable* until an authorized source is connected.
- NSE / BSE filing links are included for verification.

</details>

<details>
<summary><b>🎙️ Rio Hands-Free AI Voice</b></summary>

<br>

Say **"Rio"** followed by your market question. Rio captures the command, queries Gemini (OpenRouter as fallback) and replies with natural Gemini TTS.

- Listening pauses while Rio speaks to prevent mic feedback.
- A new voice request cancels any previous audio, so voices never overlap.
- Manual voice input works without enabling hands-free mode.
- Requires **Chrome or Edge**, an open tab and microphone permission. This is browser-based speech recognition, not an OS-level wake-word engine.

</details>

<details>
<summary><b>📰 News & X Fast News Wire</b></summary>

<br>

News is fetched in parallel and cached. Primary releases come from RBI, the Federal Reserve and BLS. With `X_BEARER_TOKEN` set, the News tab adds an **X Wire** panel showing author, timestamp, direct link and engagement counts, plus optional desktop alerts.

X posts are attributed social-news information, not verified market fact. X API access and charges depend on your developer plan.

</details>

<details>
<summary><b>⚡ Fast Live-Price Path</b></summary>

<br>

Command Center prices use the broker WebSocket snapshot, pushed to the browser every **250 ms**. Movers, breadth and the selected instrument are overlaid from the live stream. REST polling remains for heavier data such as options, news, portfolio and analytics. Actual tick latency still depends on the broker and exchange feed.

</details>

---

## ✦ Data Integrity

RioX is built to be honest about what it does not know.

**Not available without licensed or exchange feeds:**
GIFT Nifty · machine-readable India macro time series · FII/DII time series · verified company fundamentals

**Estimates, not exchange values:**
IV and Greeks (Black-Scholes, r = 7%) · index-point contributions

When a source is down or a field is missing, the terminal shows it as unavailable.

---

## ✦ Changelog

<details>
<summary><b>V3.5.x</b> — Brokers, Technical Analysis, Order Flow, Stock Intel</summary>

<br>

- **3.5.29** Technical Analysis tab and follow-through pattern alerts
- **3.5.24** Derivatives Order Flow in Market Flow
- **3.5.23** Stock Intel research workspace
- **3.5.22** Market Flow: index contribution and breadth
- **3.5.16** X Fast News Wire
- **3.5.7** Single active broker feed; Upstox V3 WebSocket, candles, quotes, option chain
- **3.5.4** Broker Connections UI (Kite + Upstox), header POS P&L fixed to broker `total_pnl`

</details>

<details>
<summary><b>V2.x</b> — AI, voice, analytics</summary>

<br>

- **2.7** Rio hands-free voice; fixed spurious "aborted" errors; removed browser TTS fallback
- **AI provider** Gemini primary, OpenRouter free router as backup
- **AI Brain** LLM briefing cached for 10 minutes with manual refresh
- **2.2** Global reference dashboard, macro release aggregation, sector dashboard, watchlists and alerts, portfolio risk view, technical research endpoint
- **2.1** Fixed dead `/api/screener`, mixed option-chain strikes, wrong BANKNIFTY/FINNIFTY spot, partial PCR/max-pain, portfolio error handling, open CORS, excess Kite/RSS polling, lost subscriptions on reconnect. Added live ticker, `Ctrl+K` search, candlestick charts, IV/Greeks, AI reading, FX/gold/crude, RBI releases, company stats, screener filters, full portfolio.

</details>

---

## ✦ Security & Privacy

- Everything runs **locally** on your machine. CORS is restricted to `localhost:3000`.
- Use your **own** broker credentials through the in-app setup flow.
- Do **not** share or commit real `.env` files, API secrets or access tokens. Only `backend/.env.example` belongs in source control.
- The frontend follows the current browser hostname, so the terminal can be opened from another device on the same LAN if the backend is reachable.

---

## ✦ Disclaimer

RioX is a self-hosted market information and analysis tool. It is **not a broker**, does not guarantee trading outcomes, and its indicators and AI commentary can be inaccurate. Nothing here is investment advice.

Market data, trademarks, logos, fonts and third-party integrations may remain subject to their respective provider, exchange, vendor or upstream licence terms. Kite market data is for personal use; redistribution requires exchange permission. Verify applicable permissions before redistributing.

<div align="center">

<sub>◼ RioX Terminal V3.5.34 — built for traders who want the truth, not the hype.</sub>

</div>
