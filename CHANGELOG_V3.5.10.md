# AI Market Terminal V3.5.10

## Broker logout / disconnect
- Added `POST /api/broker/logout`.
- LOGOUT button is shown in the header while the active broker is connected.
- Broker modal also has `Logout / Disconnect`.
- Clears the selected broker access token from `backend/.env` and stops its WebSocket stream.
- API keys/client credentials remain saved, so the user can reconnect without re-entering them.
- Clears cached live ticks on logout so stale prices are not presented as live data.

## Header ticker
- Replaced stock ticker items with **indices only**, matching the intended Kite-style terminal header.
- Uses broker-neutral `kind=INDEX` items, so the selected broker supplies the index feed.
- No placeholder prices are added.

## Existing V3.5.9 items retained
- Upstox OAuth access-token response parsing fix.
- Market News / Economy separation.
- Kite NSEIX GIFT NIFTY support from the previous build.
