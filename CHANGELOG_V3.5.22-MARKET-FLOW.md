# V3.5.22 — Market Flow

- Added a dedicated Market flow tab inspired by the supplied index-movers / river-flow reference.
- NIFTY 50 and Bank Nifty selector.
- Live advancing/declining/flat constituent breadth.
- Pushing-up and pulling-down constituent contribution panels.
- Contribution ledger with stock, reference weight, live price, change and estimated index points.
- Uses the active broker WebSocket stream only; no demo values or synthetic ticks.
- Formula: previous index close × reference constituent weight × stock percentage change.
- Nifty 50 contribution coverage currently uses the configured weighted constituents; other constituents remain in breadth counts only.
- Explicitly labels contribution as an estimate, not official index divisor output.
