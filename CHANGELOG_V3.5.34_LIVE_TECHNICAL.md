# V3.5.34 — Live Technical Analysis (NSE MCP deferred)

- Technical indicators now use the active forming candle when a live broker tick is available; completed-candle pattern follow-through validation remains separate.
- Live candlestick setups are shown as `PROVISIONAL`; historical/completed setups are marked `CONFIRMED`.
- Technical dashboard refresh interval reduced to 2.5 seconds; monitor and event lists refresh every 5 seconds / 2.5 seconds respectively.
- Backend technical monitor worker now checks selected monitors every 5 seconds during market hours. Historical broker candles remain cached and the latest WebSocket tick is merged into the current candle.
- Kite/Upstox remain the live-data sources. NSE Bhavcopy MCP integration is intentionally deferred per user instruction.
- Chart Flow remains removed; no other modules intentionally changed.

## Validation
- Python backend syntax compilation passed.
- Frontend TypeScript build not run because `node_modules` is not present in the supplied archive.
- Live broker/WebSocket behaviour requires validation on the user's connected Kite/Upstox account during market hours.
