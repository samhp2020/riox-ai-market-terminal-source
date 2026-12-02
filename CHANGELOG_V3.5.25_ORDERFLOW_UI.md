# V3.5.25 — Order Flow visual UI redesign

## UI changes
- Reworked Derivatives Order Flow into a visual terminal dashboard rather than a plain collection of panels.
- Added live market-bias hero with advancing/declining pressure bar and net breadth.
- Added buyer/seller pressure split with bull-share donut.
- Added two-sided futures flow map with ranked strongest advancing and declining contracts, relative-move bars, OI/build-up labels and click-through selection.
- Added futures momentum heatmap for up to 48 contracts, intensity scaled to observed absolute percentage move.
- Retained the build-up matrix, filterable futures scanner, per-underlying detail, futures candles and options OI context.
- Added responsive layouts for desktop, tablet and mobile.

## Data integrity
- All visual elements are derived from the existing active-broker futures feed.
- No synthetic ticks or fabricated order-book/volume-delta data are introduced.
- Bull/bear pressure is explicitly futures price breadth, not exchange order-book imbalance or actual buyer/seller initiated volume.
- Heatmap and flow-map widths are relative price-move visualisations, not index-point contributions.
- Missing broker/OI data remains unavailable or pending.

## Validation
- Backend Python syntax check passed.
- TypeScript/TSX transpile syntax check passed for frontend files.
- Full Next.js production build not claimed.
