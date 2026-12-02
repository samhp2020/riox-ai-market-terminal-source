# V3.5.23 — Stock Intelligence

## Added
- New **Stock Intel** workspace, separate from the existing technical/AI Analysis page.
- Tijori-inspired company research layout: company snapshot, business overview, financial statements, ratios, peer comparison, business/segments and shareholding sections.
- Annual and quarterly income statement, balance sheet and cash-flow tables when the public data provider returns those statement modules.
- Company profile fields (sector, industry, business description, website, country and employee count) when supplied by the public provider.
- Data-source and freshness labels, statement period labels and explicit unavailable states.
- Links to NSE/BSE corporate filing pages for primary-source verification.

## Data-integrity rules
- No fabricated or backfilled figures. Missing values remain blank or show an unavailable state.
- Financial statement rows are only created from numeric fields actually returned by the provider.
- Fundamental source is labelled **Yahoo Finance public quoteSummary endpoint** and is not represented as exchange-certified.
- Live quote and daily-candle price statistics come from the currently selected broker (Kite or Upstox).
- Peer set is explicitly labelled curated for mapped symbols, not a complete exchange-defined peer universe.
- Shareholding, market share, revenue mix and operational metrics are explicitly unavailable until a verified/authorized structured data source is connected.
- Users are directed to NSE/BSE issuer filings to verify material financial values, reporting periods and standalone/consolidated basis.

## Existing features
- Existing Analysis tab is retained unchanged.
- Existing Screener, Market Flow, FII/DII, X Wire and broker selection remain available.
