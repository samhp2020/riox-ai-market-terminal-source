# AI Market Terminal V3.5.12

## Market Heatmap — Nifty Bank
- Added a dedicated **Nifty Bank** heatmap scope beside Sectors and Nifty 50.
- Uses the 14-stock Nifty Bank constituent universe already maintained by the terminal.
- Orders bank constituents by current public market-cap data when available, with a deterministic constituent-size fallback.
- Shows rank, live percentage change, and market-cap value on each tile.
- Live prices remain sourced from the active broker; with Kite selected, prices come from Kite ticks.
- Added market-cap metadata to the Nifty Bank heatmap API response.
