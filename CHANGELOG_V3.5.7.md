# AI Market Terminal V3.5.7

## Fixed
- Fixed `useEffect is not defined` in `tabs2.tsx` Portfolio.
- Added one-active-broker synchronization between frontend and backend.

## Broker feed architecture
- Active broker is now stored in backend `ACTIVE_BROKER`.
- Kite selected: Kite WebSocket/REST/historical data is the market source.
- Upstox selected: Upstox MarketDataStreamerV3 + Upstox V3 historical/quote APIs are the market source.
- Upstox option chain is sourced from Upstox `/v2/option/chain`.
- No Kite market feed is used while Upstox is active.
- Portfolio remains isolated to the selected broker.

## Dependency
- Added `upstox-python>=2.23.0`.
