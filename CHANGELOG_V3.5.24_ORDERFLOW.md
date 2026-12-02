# V3.5.24 — Derivatives Order Flow (clean-room implementation)

## Added
- Market Flow now has two views: existing Index Movers and a new Derivatives Order Flow board.
- NIFTY 50 F&O, BANK NIFTY F&O and All F&O universes.
- Futures-led market spread, bullish and bearish flow lanes, build-up matrix and sortable/filterable scanner.
- Price/OI build-up classification: Long Build-up, Short Covering, Short Build-up and Long Unwinding.
- Per-underlying detail with 5-minute futures candles, options OI by strike, PCR, max pain, call/put OI walls and explicit confirmation checks.
- Nearest-expiry futures contracts are subscribed from the selected broker's own instrument master. Kite futures use FULL WebSocket mode to receive OI. Upstox futures are resolved from its instrument master and its own V3 stream.
- Kite previous-session futures OI is loaded asynchronously with one shared, paced worker. Unknown OI is labelled `OI PENDING` rather than estimated.

## Accuracy and limitations
- No demo, simulated, replayed or cross-broker values are used in this feature.
- Active broker is the only source. If that broker has no live futures tick, the contract is shown as missing/waiting.
- Build-up requires current OI and previous completed-session OI. Missing either value suppresses the classification.
- Options PCR is shown as OI context, not proof of fresh option writing.
- Sector confirmation is explicitly unavailable where the broker instrument master does not supply a verified sector mapping.
- The board is an analytical view, not a trade recommendation.

## Validation
- Backend `py_compile` passed.
- Backend route smoke test passed in disconnected/waiting mode.
- Frontend TSX transpile syntax check passed.
- Full Next.js typecheck/build could not be completed because npm dependency installation timed out in the build environment.
