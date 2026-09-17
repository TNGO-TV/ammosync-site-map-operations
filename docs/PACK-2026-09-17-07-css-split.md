# Pack — CSS split — 17 Sep 2026 ~10:40 SAST

Status: **on git.** Do not ask him to click.

Public home and live desks were paying 56KB of Working Model chrome they do not use. Root layout imported beige globals.css, then theme-premium.css fought it back to dark.

## What landed

- `app/base.css` is the reset. `theme-premium.css` still owns the dark tokens.
- Root layout no longer imports `globals.css`.
- Working Model still gets those styles because it statically imports `customer-dashboard`, which now imports `globals.css`.
- Path-desk notice uses dark tokens. Copy unchanged.
- Guard: `tests/ops-m30-css-split.test.mjs`.

Place order / Vault / consumer Buy desk / Signals TAKE / Tervory were not edited.
