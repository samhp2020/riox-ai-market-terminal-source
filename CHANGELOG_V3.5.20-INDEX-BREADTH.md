# v3.5.20 — Dedicated Index Breadth

- Added a separate **Index breadth** tab alongside Command.
- Added side-by-side Bank Nifty and NIFTY 50 panels.
- Each panel shows reference weightage-ranked constituents with live price, absolute change and percentage change when Kite ticks are available.
- Bank Nifty breadth is calculated from its 14 configured constituents; NIFTY 50 breadth is calculated from the 50 configured constituents, independently.
- Removed the Bank Nifty constituent list and separate Bank Nifty breadth panel from Command so Command retains its earlier dashboard purpose and combined NIFTY 50 + Bank Nifty breadth.
- Uses the existing live market WebSocket; no new API calls or dependencies were added for faster updates.

## Notes
- Weight percentages are reference values and should be refreshed against the latest official index factsheets after rebalances.
- Live values require Kite connected and stock ticks subscribed by the backend.
- Production build validation could not be completed in this environment because npm dependency installation timed out.
