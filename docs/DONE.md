# Build complete

Every roadmap box is checked and none is provisional, except M9.4 (optional
GitHub sync), which Luke deferred until he asks (D207, D345). Last updated
2026-11-30, after MX.A (the Claude dock). The scheduled task is paused while this file
exists; to queue more work, add items to `docs/ROADMAP.md`, delete this file and
turn the task back on (LOOP.md §11).

## What was built

A LAN app for running a LitRPG tabletop campaign: a GM console in a desktop
app, and player status screens in the browser on the same wifi. It covers the
rules engine and event log, characters, XP, skill offers, evolutions, items,
quests and encounters, the co-DM (with the GM's own API key), content import,
backups, movable console panels and the Claude dock (DESIGN §11a). `docs/ROADMAP.md` has the full list.

## How to install and run

1. Build an installer: Actions → Release → Run workflow (Luke's one click,
   D93). A preview for MX is ready to build.
2. Install it and double-click the app. It opens on the Campaigns home.
3. Players open the join address or QR from the console.

Guides: `docs/GM-GUIDE.md`, `docs/PLAYER-QUICKSTART.md`,
`docs/TROUBLESHOOTING.md`. For development: `npm ci`, `npm run dev`,
`npm run check`, `npm run e2e`.

## Known gaps

- M9.4 GitHub sync is not built; session reports export to a folder.
- Speech labels and co-DM defaults have not been tried on real voices or at a
  real table (`docs/QUESTIONS.md`, which also lists the defaults awaiting
  Luke's call).
- The dock's Insert and Fill write the class, race, profession, item, quest and
  bestiary forms only; the dock has not been tried against the live API.
- Reviewed Lows are unfixed: see the Backlog in `docs/QUALITY.md`.
- Not run on this final commit: desktop smoke. Tests cover Chromium only, so
  Firefox, Safari and touch dragging of panels are untested.
