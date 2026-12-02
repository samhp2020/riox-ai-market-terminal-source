# GitHub Publishing Checklist — RioX V3.5.34

## Prepared in this package

- [x] Windows installation guide added.
- [x] Kite documented as the default broker.
- [x] Optional Upstox integration documented as retained.
- [x] `.gitignore` strengthened for secrets, local databases, caches, and build output.
- [x] Python bytecode/cache folders excluded from the distribution.
- [x] `backend/.env.example` retained as a placeholder template.
- [x] No actual `.env` file was present in the supplied archive.

## Must be resolved before making the repository public

- [ ] **Redistribution review:** The obsolete Order Flow third-party NOTICE file and stale
  README references to the absent `integrations/order-flow-main/LICENSE` have been removed.
  Still confirm that you have permission to publish all remaining bundled code, fonts,
  logos, and sample market data; removing a notice file does not itself grant redistribution rights.
- [ ] Check every bundled logo, font, icon, and data file against its required attribution
  and redistribution terms. Do not assume public GitHub hosting grants reuse rights.
- [ ] Run backend dependency installation and a Python syntax check on a clean machine.
- [ ] Run `npm ci` and `npm run build` in `frontend/`.
- [ ] Test the Windows launcher from a freshly extracted ZIP.
- [ ] Confirm the Kite OAuth callback and daily token renewal flow with a test account.
- [ ] Confirm that no secrets, tokens, personal data, or private market data are committed.

## Suggested GitHub Release

- Repository: `riox-ai-market-terminal` (Public, after licensing review)
- Release tag: `v3.5.34`
- Release title: `RioX AI Market Terminal V3.5.34`
- Asset: the clean ZIP distribution generated for this release.
- Release notes: use `CHANGELOG_V3.5.34_LIVE_TECHNICAL.md`.

**Important:** This checklist is not a legal clearance. Do not publish the repository or
release asset publicly until the missing upstream licence/notice material and all
redistribution permissions are verified.
