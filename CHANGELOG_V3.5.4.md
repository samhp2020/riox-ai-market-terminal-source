# V3.5.4 Update

- Header POS P&L now uses the broker-reported Portfolio `total_pnl`; it no longer recomputes P&L from the market stream.
- Header P&L strip redesigned for better readability.
- Added Broker Connections UI.
- Added Upstox OAuth configuration/login callback/status.
- Added Upstox positions, holdings, funds and orders endpoints.
- Portfolio tab now switches between Kite and Upstox without silently mixing account values.
- Added Upstox risk view.
- Frontend API/WebSocket base URL follows the current browser hostname for LAN use.
