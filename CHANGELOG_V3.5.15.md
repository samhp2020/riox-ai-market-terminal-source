# AI Market Terminal V3.5.15

## Analysis → Screener integration
- Added a dynamic **Screener ↗** button inside the Analysis / Research page.
- Uses the currently selected symbol and opens the consolidated Screener company page in a new browser tab.
- Example: `TRENT` → `https://www.screener.in/company/TRENT/consolidated/`
- Existing terminal Analysis remains native: Technicals, Fundamentals, Peers, Earnings and AI Note.
- No Screener page is iframe-scraped or copied into the terminal; the button links directly to Screener.

## Why
Screener provides deeper historical financial statements such as quarterly results, Profit & Loss, Balance Sheet, Cash Flow and ratios. The terminal can use its own market-data/fundamental layer while the direct link gives one-click access to the full Screener view.
