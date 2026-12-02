# V3.5.28 — Treemap heatmap (two reference styles)
- Heatmap tab now opens a treemap by default (old sector lists kept under "SECTOR LISTS").
- STYLE 1 · LOGOS (Stock Heatmap look: Finance / Energy minerals / ... groups, stock logos, colour scale bar).
- STYLE 2 · CLASSIC (Heat Map look: Financial Services / Oil, Gas & Consumable Fuels / ... groups, index value, legend buttons).
- Universe: Nifty 50 and Nifty Bank. Tile size = market cap when available (else a median size, stated in the note). Colour = 1-day % change.
- New backend route /api/heatmap_tree (prices from Kite, Yahoo .NS fallback; market caps loaded in the background).
- Not included: Nifty 100 (no verified constituent list in this project). Sector groups are display groups, not official index classifications.
- Information tool, not investment advice.
