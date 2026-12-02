# AI Market Terminal V3.5.13

## FII / DII institutional flow

- Added live-fetch integration for NSE's public FII/FPI & DII cash-market endpoint: `/api/fiidiiTradeReact`.
- Uses a browser-like NSE session with cookie priming and one retry for 401/403/429 responses.
- Normalizes NSE rows into FII/FPI and DII buy, sell and net values in ₹ crore.
- Added persistent local fallback cache at `backend/data/fii_dii.json` so the terminal can show the last successfully received dataset if NSE is temporarily unavailable.
- Added latest-session cards plus last 10 trading sessions to the Command Center.
- Added 10-session cumulative FII and DII net flow.
- Clearly labels the feed as NSE provisional/post-market data; it is not an intraday live feed.
- No values are fabricated when NSE data is unavailable.

Source: NSE FII/FPI & DII trading activity report.
