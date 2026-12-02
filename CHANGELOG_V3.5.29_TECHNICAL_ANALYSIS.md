# V3.5.29 — Technical Analysis & Confirmed Pattern Alerts

- Added a dedicated Technical Analysis tab with 1m, 3m, 5m, 10m, 15m, 30m, 1H and 1D timeframes.
- Uses the selected active broker's historical candles and live tick overlay; no demo or placeholder candles are introduced.
- Added SMA 5/20/50/200, RSI 14, MACD, ATR, Bollinger bands, classic pivot levels, recent support/resistance and directional signal summary.
- Added candlestick pattern recognition for Doji, Hammer, Shooting Star, Bullish/Bearish Engulfing, Harami, Morning Star and Evening Star.
- Added opt-in background monitoring for up to 10 symbol/timeframe pairs. Monitoring runs during the market session and uses the selected broker only.
- Follow-through notifications require a subsequent completed candle to close beyond the pattern candle high/low; pattern appearance alone does not trigger an alert.
- Added desktop browser notifications (permission requested by user), in-app toast notifications and optional sound.
- Existing modules, market data routes, broker selection, and dark/light theme are retained.

## Notes
- Notifications require the terminal/backend to remain running and the monitored symbol to have a valid feed from the selected broker.
- Background monitor checks at approximately 60-second intervals during the live session. The app does not send alerts while the PC/backend is off.
- Pattern recognition is rule-based and can produce false positives; it is not a guaranteed trading signal.
