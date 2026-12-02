# Rio Market Terminal — Calendar upgrade

## Calendar section
- Replaced the feed-only economic calendar view with an interactive month calendar, upcoming events list, and latest-updates view.
- Added search and category filters.
- Added official NSE 2026 equity/F&O holiday dates, including the Diwali Laxmi Pujan special Muhurat Trading notice.
- Added links to official NSE holiday information and source links for live economic/policy update feeds.
- Added refresh control, today's date, next holiday, and feed status cards.
- Kept news-feed publication updates distinct from confirmed scheduled event dates to avoid falsely assigning an event date.
- Added responsive calendar styling for desktop and mobile.

## Data notes
- Official holiday list is based on the NSE calendar published for 2026. Always verify the official circular for amendments and special-session timings.
- Economic/policy updates use the project's existing `/api/econ-calendar` endpoint; its RSS/news feeds are updates, not a licensed full economic-release schedule.
- No new API key or dependency is required for the calendar UI.

## Validation
- Reviewed TypeScript component structure and existing `useApi`, `Panel`, `Stat`, `Badge`, `Problem`, and `Empty` interfaces.
- Full Next.js production build could not be completed in this environment because the dependency installation did not finish and `next` was unavailable.
