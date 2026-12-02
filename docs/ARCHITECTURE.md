# RioX Terminal — Architecture v0.1

## Data flow
Provider adapters -> normalization -> validation -> time-series storage -> analytics -> AI tools -> UI/alerts.

## Data contract
Every observation should include:
- provider
- symbol
- timestamp
- value / OHLCV fields
- market/session
- latency/status
- data mode (LIVE / DELAYED / EOD / DEMO)

## AI contract
AI responses should distinguish:
1. Verified facts
2. Derived analytics
3. Interpretation
4. Uncertainty / missing data

## Planned modules
Markets, equities, derivatives, options, FX, commodities, rates, crypto, news, events, company intelligence, screeners, portfolio/risk, alerts, historical research, AI research.
