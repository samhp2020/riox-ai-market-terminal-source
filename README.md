<div align="center">

# RIOX TERMINAL `v3.5.34`

**Bloomberg-style Indian Stock Market Intelligence & Trading Terminal**

[![Next.js](https://img.shields.io/badge/Next.js-15.5-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-20232a?style=for-the-badge&logo=react&logoColor=61dafb)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.117-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776ab?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Charts](https://img.shields.io/badge/TradingView-Lightweight_Charts-f59e0b?style=for-the-badge)](https://www.tradingview.github.io/lightweight-charts/)
[![Brokers](https://img.shields.io/badge/Brokers-Kite%20%7C%20Upstox%20V3-00c853?style=for-the-badge)](#single-active-broker-architecture)

*Live WebSocket market feeds, multi-timeframe candlestick charts (seconds to weekly), options chain with IV & Greeks, derivatives order flow, candlestick pattern alerts, Stock Intel, and a voice-enabled AI market assistant — in a dense black & amber Bloomberg-inspired interface with Dark/Light themes.*

[Features](#-core-modules) · [Charting](#-markets-charting--multi-timeframe-engine) · [Quick Start](#-quick-start-windows) · [LAN Access](#-private-lan-access-multi-device) · [AI & Voice](#-ai-brain--rio-hands-free-voice) · [Disclaimer](#-honest-data-policy--disclaimer)

<br />

<img src="docs/riox-terminal-preview.jpg" alt="RioX Terminal UI Preview" width="100%" />

<sub>RioX Terminal — Dark Bloomberg-style layout with live ticker strip, instrument finder, interactive TradingView Lightweight Charts, multi-timeframe toolbar, and AI assistant.</sub>

</div>

---

## ✨ Highlights

- **Single Active Broker Feed:** Run on **Zerodha Kite Connect** (default) or **Upstox V3** — switch cleanly between brokers without mixing market feeds or portfolio data.
- **Sub-Second Live Ticker & WebSocket Stream:** Pushes live index/stock ticks over local WebSocket (`/ws/markets`) into the Command Center, ticker bar, Markets quote, and forming candles.
- **Interactive Multi-Timeframe Charting:** Powered by **TradingView Lightweight Charts** (`Broker Live`) with an instant **TradingView Advanced Widget** toggle and **NSE Chart ↗** launcher.
- **Derivatives & Breadth Analytics:** Full-expiry Option Chain (Black-Scholes IV & Greeks), Market Flow index-point contributors, Futures OI build-up, and Index Breadth.
- **Technical Analysis & Pattern Alerts:** Moving averages, RSI, MACD, ATR, Bollinger Bands, daily pivots, S/R levels, candlestick pattern detection, and confirmed follow-through desktop/sound alerts.
- **Personal AI & Hands-Free Voice (`Rio`):** Floating AI market assistant backed by **Gemini** (primary + natural TTS) and **OpenRouter** (backup), with `"Rio"` wake-word voice conversation in Chrome/Edge.
- **Private LAN Ready:** Host on your Windows PC and access from phones, tablets, or secondary laptops on the same trusted Wi-Fi/LAN.

---

## 📊 Markets Charting & Multi-Timeframe Engine

The **Markets** workspace combines live broker precision with TradingView interactivity:

| Mode | Powered By | Best For |
| :--- | :--- | :--- |
| **Broker Live** | `lightweight-charts` + Kite / Upstox V3 | Zero-delay live broker ticks, exact F&O contracts, volume histogram, IST crosshair OHLCV readout, zoom preservation across updates |
| **TradingView** | TradingView Embedded Advanced Chart (`NSE:<SYMBOL>`) | Built-in technical indicators, drawing tools, and TradingView layout (selection saved locally) |
| **NSE Chart ↗** | Opens `https://charting.nseindia.in/` in a new tab | Direct access to NSE's official charting portal *(NSE blocks iframe embedding via `X-Frame-Options: DENY` and `CSP: frame-ancestors 'self'`)* |

### Supported Timeframes (`Broker Live`)

| Group | Timeframes | Data Source & Notes |
| :--- | :--- | :--- |
| **Seconds** | `1s`, `5s`, `15s`, `30s` | Built live from incoming Kite / Upstox WebSocket ticks (up to 1 hour in-memory ring buffer while RioX is running) |
| **Minutes** | `1m`, `3m`, `5m`, `15m`, `30m` | Broker historical + live intraday candles (Upstox V3 merges `intraday` + `historical-candle` chronologically) |
| **Hours** | `1H`, `2H`, `4H` | Upstox V3 native hourly bars; Kite `2H` / `4H` aggregated cleanly from `60minute` candles |
| **Higher** | `1D`, `1W` | Daily and weekly historical candles overlaid with live tick |

---

## 🧭 Core Modules

RioX Terminal packs **25 focused workspaces** accessible from the top nav or `Ctrl+K` command palette:

| Workspace | What It Does |
| :--- | :--- |
| **Command / Heatmap / Pre-market** | Live benchmark indices, top movers, treemap heatmap, and pre-market snapshot |
| **Markets & Technical Analysis** | Live interactive candlestick charts, MAs, RSI, MACD, ATR, Bollinger, pivots, patterns, and follow-through alerts |
| **Market Flow & Index Breadth** | NIFTY 50 / BANK NIFTY constituent breadth, index-point contributors, and Derivatives Order Flow (futures price/OI build-up) |
| **Options & Strategies** | Full-expiry Option Chain with PCR, Max Pain, ATM IV, and locally computed Black-Scholes Greeks |
| **Stock Intel / Companies / Screeners** | Tijori-inspired company snapshot, P&L, balance sheet, cash flows, ratios, peers, NSE/BSE filing links, and stock screeners |
| **Portfolio & Watchlists / Alerts** | Broker-isolated holdings, positions, orders, funds, risk exposure, custom watchlists, and live price alerts |
| **News / Macro / Economy / Calendar** | RSS financial news, optional X Fast News Wire, RBI/Fed/BLS macro releases, global reference indices, and economic calendar |
| **AI Brain & Floating Rio** | Context-aware market briefing + conversational Q&A + voice output using live selected-broker context |

---

## 🚀 Quick Start (Windows)

### Prerequisites
- **Windows 10 / 11** (64-bit recommended)
- **Python 3.11+** (enable *"Add Python to PATH"* during installation)
- **Node.js LTS** (includes `npm`)
- **Zerodha Kite Connect** or **Upstox Developer** API credentials

### 1-Click Launch (Recommended)
1. Download the latest **RioX Terminal V3.5.34 ZIP** and extract it to a normal folder (e.g., `C:\RioX\`).
2. Double-click **`START_RIOX_TERMINAL.bat`**.
   - First run automatically creates `backend\.venv`, installs Python packages (`requirements.txt`), installs frontend packages (`npm install`, including `lightweight-charts`), and opens `http://localhost:3000`.
3. Keep both Backend and Frontend terminal windows running while using RioX.
4. To stop both services, double-click **`STOP_RIOX_TERMINAL.bat`**.

### Manual Launch
```bat
:: Terminal 1 — Backend (FastAPI on :8000)
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

```bat
:: Terminal 2 — Frontend (Next.js on :3000)
cd frontend
npm install
npm run dev
```

*(Upgrading an existing folder? Run `npm install` inside `frontend` once so `lightweight-charts` is installed, or let `START_RIOX_TERMINAL.bat` check and install it automatically.)*

---

## 🌐 Private LAN Access (Multi-Device)

Open RioX from phones, tablets, or other laptops on the **same trusted Wi-Fi / LAN**:

1. Start RioX on the host PC using `START_RIOX_TERMINAL.bat` (binds both services to `0.0.0.0`).
2. Run `ipconfig` on the host PC and note its **IPv4 Address** (e.g., `192.168.1.25`).
3. If Windows Firewall blocks connections, right-click `INSTALL_LAN_FIREWALL_ADMIN.bat` → **Run as administrator** (allows TCP `3000` & `8000` on **Private** networks only).
4. Open `http://<HOST-PC-IP>:3000` on another device on the same LAN.

> **Security note:** This is for trusted private LANs only. Do **not** port-forward ports `3000` or `8000` to the public internet. For OAuth login from a second LAN device, register `http://<HOST-PC-IP>:8000/api/kite/callback` (or `/api/upstox/callback`) in your broker console.

---

## 🔌 Single Active Broker Architecture

RioX operates on **one active broker at a time** (switchable in-app from the top-right broker button) so market feeds and account data never mix:

- **Zerodha Kite (Default — `ACTIVE_BROKER=kite`):**
  - Redirect URL: `http://localhost:8000/api/kite/callback`
  - Click **Set up Kite** → save API key/secret locally in `backend/.env` → **Connect Kite** (daily token renewal required each trading morning).
- **Upstox V3 (Optional):**
  - Redirect URL: `http://localhost:8000/api/upstox/callback`
  - Uses Upstox OAuth 2.0, `MarketDataStreamerV3` WebSocket, V3 historical + intraday candles, option chain, and Upstox portfolio views.

> **Credential safety:** Never commit `.env`, API secrets, or access tokens to GitHub. Only `backend/.env.example` belongs in version control.

---

## 🤖 AI Brain, Rio Hands-Free Voice & X Wire

Configure optional API keys inside `backend/.env`:

```env
# AI Providers (Primary: Gemini, Backup: OpenRouter)
GEMINI_API_KEY=your_gemini_api_key
OPENROUTER_API_KEY=your_openrouter_api_key
OPENROUTER_MODEL=openrouter/free

# Optional X (Twitter) Fast News Wire
X_BEARER_TOKEN=your_x_api_bearer_token
X_NEWS_ACCOUNTS=@Reuters,@CNBCTV18Live,@ANI
X_NEWS_QUERY=
```

- **Rio Hands-Free Voice:** Uses Chrome/Edge Web Speech Recognition in the browser tab. Say **"Rio"** followed by your market question; replies are spoken via Gemini natural TTS (with stale/overlapping audio cancellation and no overlapping browser SpeechSynthesis fallback).
- **X Fast News Wire:** Displays latest posts, engagement counts, and optional browser alerts in the **News** tab (attributed social-news feed, not treated as verified market fact).

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js `15.5.3`, React `19.1`, TypeScript `5.9`, TradingView `lightweight-charts` `^5.3`, Custom Bloomberg CSS (Dark & Light themes) |
| **Backend** | Python `3.11+`, FastAPI `0.117.1`, Uvicorn `0.37.0`, Pydantic `2.11.9` |
| **Broker SDKs** | `kiteconnect >= 5.0.1`, `upstox-python >= 2.23.0` |
| **Realtime** | Native FastAPI WebSockets (`/ws/markets`) + Broker WebSocket streams + in-memory 1s OHLCV ring buffer |

---

<details>
<summary><b>📜 Changelog & Version History (V2.1 → V3.5.34)</b></summary>

- **V3.5.34+ (Current):** Upgraded Markets chart to TradingView `lightweight-charts`, added TradingView Advanced Widget toggle + `NSE Chart ↗` button, added Seconds (`1s`–`30s`), Minutes (`1m`–`30m`), Hours (`1H`–`4H`), and `1D`/`1W` timeframes, and fixed Upstox V3 intraday+historical merge & chronological sorting.
- **V3.5.29:** Technical Analysis tab with indicators, pivots, candlestick patterns, and confirmed follow-through desktop/sound alerts.
- **V3.5.24:** Derivatives Order Flow inside Market Flow (NIFTY/BANKNIFTY/All F&O futures price/OI build-up, spread lanes, futures scanner). See `CHANGELOG_V3.5.24_ORDERFLOW.md`.
- **V3.5.23:** Stock Intelligence workspace (financial statements, ratios, peers, NSE/BSE filing links).
- **V3.5.22:** Market Flow index-point contributor ledger and constituent breadth.
- **V3.5.16:** Optional X Fast News Wire integration in News tab.
- **V3.5.7:** Single active broker enforcement (Kite or Upstox V3 across all market & portfolio routes).
- **V3.5.4:** Header Position/P&L strip synchronized with broker `total_pnl`, Upstox OAuth + portfolio risk view, LAN-aware API/WebSocket URLs.
- **V2.7:** Rio browser-based hands-free wake-word mode + Gemini natural TTS.
- **V2.2 / V2.1:** Live WebSocket ticker, `Ctrl+K` search, Black-Scholes IV & Greeks, global reference dashboard, primary macro feeds, local watchlists & alerts.

</details>

---

## ⚠️ Honest Data Policy & Disclaimer

- **No Faked Values:** When a broker feed, prior-session OI, fundamental metric, or external source is unavailable, RioX displays waiting/missing states rather than fabricating numbers.
- **Estimates & Indicators:** Option IV and Greeks are Black-Scholes estimates (`r = 7%`), not official exchange values. Technical indicators, pattern alerts, index contribution estimates, and AI commentary are informational tools only — **not investment advice or guaranteed trading signals**.
- **Licensing & Permissions:** Market data from Kite/Upstox, third-party embeds, logos, and integrations remain subject to their respective provider and exchange terms. Verify applicable permissions before redistribution or public hosting. See [`INSTALLATION.md`](INSTALLATION.md) and [`GITHUB_PUBLISHING_CHECKLIST.md`](GITHUB_PUBLISHING_CHECKLIST.md) before publishing.
