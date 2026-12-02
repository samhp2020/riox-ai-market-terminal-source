# AI Market Terminal V3.5.9

## Upstox OAuth fix
- Fixed Upstox callback handling for the current Get Token API response format.
- Upstox now reads `access_token` from the top-level JSON response (the current Upstox API returns profile fields and token at the top level).
- No token/secret is echoed in the error page.
- The screenshot error `No access_token returned` was caused by the app incorrectly looking under `response.data`.

## News architecture
- News tab is now **market-news only**.
- Removed RBI/economy feeds from the News tab.
- Kept market, earnings and FII/DII feeds in News.
- Economy tab now contains:
  - RBI primary releases
  - Economy/macro media leads
  - Macro indicators / primary releases
- Pre-market news is also market-focused; RBI/macro updates stay in Economy.

## GIFT NIFTY
- Kite instrument universe now loads `NSEIX`.
- Added `GIFT NIFTY` to the index watch list for market context.
- GIFT NIFTY remains reference/non-tradeable context only.
