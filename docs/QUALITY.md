# Quality sweeps

Per-item reviews (LOOP §6) see one diff at a time. Sweeps (LOOP §10) look
across items, with several models on different lenses, for what those
reviews miss. Decisions: L13 in `docs/DECISIONS.md`. Fixes are queued as QF items in
`docs/ROADMAP.md`.

**Last sweep:** 1efc6c1 (2026-11-30, C) · **Next rotation:** D

## Lenses and rotation

Each sweep runs 3 of the 4 lenses, each on a different model, never your
own. The skipped lens runs first next time. Rotate the pairing each sweep
so no model always reviews the same thing:

| Sweep | Rules | Boundaries | Tests | UX |
|---|---|---|---|---|
| A | fable | sonnet | haiku | (skip) |
| B | (skip) | haiku | fable | sonnet |
| C | haiku | (skip) | sonnet | fable |
| D | sonnet | fable | (skip) | haiku |

Then A again. Over four sweeps every model reviews every lens once. If a model is unavailable or is your own, use another of
`fable`, `sonnet`, `haiku`, `opus` that is neither.

### Common rules for every sweep reviewer

Scope: commits `<last sweep SHA>..HEAD` on main, plus the lens's whole area
when the diff is small. Only `[x]` roadmap items are claimed done; a DESIGN
rule whose item is unchecked is a known gap, not a finding. Skip findings
`docs/REVIEW-LOG.md` records as accepted, and anything in the Backlog below.
Review main only. Do not edit, commit or push. To run tests:
`ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`, then vitest; never
`playwright install`. Report at most 10 findings, most severe first, fewer if
fewer are real: severity, file:line, what is wrong, a concrete failure
scenario, how to confirm (a test or command), confidence (certain / likely /
guess). Then the areas checked and found clean.

### Rules (packages/engine against DESIGN.md)
Feature interactions across items (evolution + pools + bonuses; selections +
passed-over + professions; XP splits + thresholds; quests + undo/replay);
replay of stored logs with versioned events, upcasters and rules flags;
goldens that really pin behaviour; determinism; rounding and boundary
levels; rule numbers hard-coded instead of from the rules config.
High = wrong outcome in normal play, data loss, crash, a stored campaign
that no longer replays.

### Boundaries (GM-only data, GM authority, input, Electron)
Every path to a player: projections, WebSocket broadcasts, REST endpoints,
error messages, session logs, file/portrait endpoints, the web bundle,
resync paths. GM authority: loopback and GM-key checks, header spoofing, key
leaks. LAN web risks: CORS, WebSocket Origin, CSRF, DNS rebinding. Input:
validation gaps, payload size, path traversal. Electron hardening.
Players picking a character without a password is by design (D3).
High = GM-only data reaches a player in normal use, a player runs GM
commands, remote code execution.

### Tests (can the tests catch bugs?)
Least-covered logic files in server and web; assertions that cannot fail;
missing rejected-input cases; un-awaited async; order-dependent tests;
fixed sleeps in e2e; fixed ports; unseeded property tests; goldens that can
silently regenerate; one or more concrete mutations that no test would
catch. Run the e2e suite with `--workers=4` and every failing test alone
(`-g`): a test that fails alone depends on another test's state.
High = a test guarding a hard rule (no GM data to players,
determinism, replay) cannot actually fail.

### UX (player and GM screens against DESIGN §9)
Open the newest screenshots in `docs/screens/` with the Read tool (1366×768
and 390×844 for player screens) and run the e2e specs if needed. Look for
unreadable text, overflow and clipping on phones, wrong or missing
information against DESIGN §9, metallic grade themes applied wrongly,
missing empty/error/loading states, keyboard and contrast problems,
confusing wording at the table. High = a player or the GM cannot do a core
table action, or the screen shows wrong game data.

## Triage

- Verify every High and Medium yourself before acting (write the failing
  test or trace the code path). Not reproduced → note it below; never fix on
  a reviewer's word alone.
- Confirmed High → fix this run (it outranks the current item), or make it
  the first unchecked item under "QF — Quality fixes" in ROADMAP.md.
- Confirmed Medium → a QF item. Low → Backlog below (M11 hardening sweeps it).

## Sweep log

| Date (UTC) | Scope | Lens · model | High | Medium | Low | Confirmed | Not reproduced | Tokens |
|---|---|---|---|---|---|---|---|---|
| 2026-10-22 17:30 | pilot A, whole repo @ 5e72abe | Rules · fable | 1 | 0 | 1 | 1 H (QF.1) | 0 | 381k |
| 2026-10-22 17:30 | pilot A, whole repo @ 5e72abe | Boundaries · sonnet | 0 | 2 | 3 | 2 M, one raised to High as a hard-rule leak (QF.2, QF.3) | 0 | 327k |
| 2026-10-22 17:30 | pilot A, whole repo @ 5e72abe | Tests · haiku | 0 | 5 | 4 | 4 M (QF.4–QF.7); 1 M lowered to Low (latency checks are acceptance criteria, now QF.8) | 0 | 343k |
| 2026-10-22 21:10 | B, 5e72abe..520f6ce | Boundaries · haiku | 0 | 2 | 0 | 1 M (QF.9: trade probe and item definitions); 1 M is a known gap (`previewXpAward` UI belongs to unchecked M4.6) | 0 | 187k |
| 2026-10-22 21:10 | B, 5e72abe..520f6ce | Tests · fable | 0 | 0 | 5 | 5 L to Backlog (18 engine mutations, 17 caught) | 0 | 233k |
| 2026-10-22 21:10 | B, 5e72abe..520f6ce | UX · sonnet | 0 | 0 | 4 | 2 L to Backlog; 2 already accepted in REVIEW-LOG | 0 | 74k |
| 2026-10-23 03:10 | C, 520f6ce..4cf9f1b | Rules · haiku | 0 | 1 | 2 | 1 M (QF.12: no golden uses the new rules flags) | 0 | 154k |
| 2026-10-23 03:25 | C, 520f6ce..4cf9f1b | Tests · sonnet | 0 | 1 | 6 | 6 L to Backlog; the M (M4.1/M4.2/MQ.13 time out at 4 workers on 2 CPUs) is load, as QF.8 (Flakes) | 1 M | 102k |
| 2026-10-23 03:25 | C, 520f6ce..4cf9f1b | UX · fable | 0 | 0 | 5 | 5 L to Backlog | 0 | 152k |
| 2026-10-23 09:16 | D, 4cf9f1b..34f6f14 | Rules · sonnet | 0 | 2 | 1 | 2 M, both also found by the MR.A review and fixed there (stale re-rating D155; `rerate` golden); L to Backlog | 0 | 99k |
| 2026-10-23 09:16 | D, 4cf9f1b..34f6f14 | Boundaries · fable | 0 | 0 | 1 | L to Backlog (off-lens) | 0 | 166k |
| 2026-10-23 09:16 | D, 4cf9f1b..34f6f14 | UX · haiku | 0 | 0 | 3 | 3 L to Backlog | 0 | 126k |
| 2026-10-23 15:10 | A, 34f6f14..41be1ee | Rules · fable | 0 | 0 | 3 | 3 L to Backlog | 0 | ~115k |
| 2026-10-23 15:10 | A, 34f6f14..41be1ee | Boundaries · sonnet | 0 | 0 | 2 | 2 L to Backlog | 0 | ~90k |
| 2026-10-23 15:10 | A, 34f6f14..41be1ee | Tests · haiku | 0 | 2 | 4 | 2 M confirmed and fixed this run (QF.15); 4 L to Backlog | 0 | 186k |
| 2026-10-23 21:15 | B, 41be1ee..d6fedf8 | Boundaries · haiku | 0 | 0 | 1 | L to Backlog | 0 | ~133k |
| 2026-10-23 21:15 | B, 41be1ee..d6fedf8 | Tests · fable | 0 | 2 | 8 | 2 M confirmed by reading the tests (QF.16); 8 L to Backlog (16 mutations, 3 caught) | 0 | ~189k |
| 2026-10-23 21:15 | B, 41be1ee..d6fedf8 | UX · sonnet | 0 | 1 | 5 | 1 M confirmed in code (QF.17); 5 L to Backlog | 0 | ~121k |
| 2026-10-24 03:08 | C, d6fedf8..3902046 | Rules · haiku | 0 | 0 | 3 | 3 L to Backlog (one rated "High by definition", Low by trigger: whitespace-only title duplicates in a pre-D177 log) | 0 | ~207k |
| 2026-10-24 03:08 | C, d6fedf8..3902046 | Tests · sonnet | 0 | 1 | 6 | 1 M confirmed by mutation (QF.21, fixed this run); 6 L to Backlog | 0 | ~137k |
| 2026-10-24 03:08 | C, d6fedf8..3902046 | UX · fable | 0 | 2 | 7 | 2 M confirmed in code (QF.19, QF.20, fixed this run); 7 L to Backlog | 0 | ~193k |
| 2026-10-24 15:13 | D, 3902046..45da2c5 | Rules · sonnet | 0 | 0 | 1 | 1 L to Backlog | 0 | ~85k |
| 2026-10-24 15:13 | D, 3902046..45da2c5 | Boundaries · fable | 0 | 0 | 2 | 2 L to Backlog (PC-vs-PC contest estimate also asked as Q) | 0 | ~182k |
| 2026-10-24 15:13 | D, 3902046..45da2c5 | UX · haiku | 0 | 0 | 3 | 3 L to Backlog | 0 | ~133k |
| 2026-10-24 21:10 | A, 45da2c5..ee1a405 | Rules · fable | 0 | 0 | 2 | 2 L to Backlog | 0 | ~195k |
| 2026-10-24 21:10 | A, 45da2c5..ee1a405 | Boundaries · sonnet | 0 | 0 | 0 | none | 0 | ~75k |
| 2026-10-24 21:10 | A, 45da2c5..ee1a405 | Tests · haiku | 0 | 3 | 7 | 2 M confirmed by mutation and fixed this run (QF.22); 1 M not a defect (withdrawn options exist only on chosen menus, so the filter is dead for open menus; Low); 7 L to Backlog | 1 M | ~188k |
| 2026-10-25 21:10 | B, ee1a405..ff8a1be1 | Boundaries · haiku | 0 | 0 | 2 | 2 L to Backlog | 0 | n/a |
| 2026-10-25 21:10 | B, ee1a405..ff8a1be1 | Tests · fable | 0 | 1 | 5 | 1 M confirmed by reading the tests (QF.23); 5 L not recorded in detail (the run overran and logged only the counts) | 0 | n/a (46 min) |
| 2026-10-25 21:10 | B, ee1a405..ff8a1be1 | UX · sonnet | 0 | 2 | 6 | 2 M confirmed in code (QF.24, QF.25); 6 L not recorded in detail | 0 | n/a |
| 2026-10-26 03:15 | C, ff8a1be1..e781ac3b | Rules · haiku | 0 | 0 | 1 | 1 L to Backlog | 0 | ~149k |
| 2026-10-26 03:15 | C, ff8a1be1..e781ac3b | Tests · sonnet | 0 | 1 | 3 | 1 M confirmed by the reviewer's mutation (QF.28); 3 L to Backlog (3 e2e fails at 4 workers pass alone: load) | 0 | ~107k |
| 2026-10-26 03:15 | C, ff8a1be1..e781ac3b | UX · fable | 1 | 1 | 5 | 1 H confirmed in CSS and fixed this run (QF.26); 1 M confirmed in code (QF.27); 5 L to Backlog | 0 | ~169k |
| 2026-10-26 09:12 | D, e781ac3b..ee438ac1 | Rules · sonnet | 0 | 1 | 1 | 1 M confirmed in code and fixed this run (QF.29; the region half not real); 1 L to Backlog | 0 | ~90k |
| 2026-10-26 09:12 | D, e781ac3b..ee438ac1 | Boundaries · fable | 0 | 0 | 1 | 1 L to Backlog | 0 | ~165k |
| 2026-10-26 09:12 | D, e781ac3b..ee438ac1 | UX · haiku | 0 | 3 | 6 | 1 M confirmed and fixed this run (QF.30); 1 M lowered to Low (Enter in the loading-text field submits the Generate form: standard form behaviour, the GM is filling that form); 1 M already in Backlog (MC.4 L3, leaving the console mid-generation); 6 L to Backlog | 0 | ~115k |
| 2026-10-30 15:12 | A, ee438ac1..2b49d88f | Rules · fable | 0 | 2 | 4 | 2 M confirmed (R1 by trace, R2 by node probe): QF.33, QF.34; 4 L to Backlog | 0 | ~160k |
| 2026-10-30 15:12 | A, ee438ac1..2b49d88f | Boundaries · sonnet | 0 | 0 | 1 | 1 L to Backlog | 0 | ~148k |
| 2026-10-30 15:12 | A, ee438ac1..2b49d88f | Tests · haiku | 0 | 5 | 5 | 4 M confirmed by mutation / shuffle (QF.35); 1 M lowered to Low (player-frame canaries exist at e2e level: MC.5, MC.7, MC.8, MC.10, MC.A); 5 L to Backlog | 0 | ~147k |
| 2026-10-30 21:20 | B, bff5db12..492127d2 | Boundaries · haiku | 0 | 0 | 2 | 2 L to Backlog | 0 | ~225k |
| 2026-10-30 21:20 | B, bff5db12..492127d2 | Tests · fable | 1 | 2 | 3 | 1 H + 2 M confirmed by mutation (QF.36, fixed this run); M5.3 toast wait fixed in QF.36; 3 L to Backlog | 0 | ~155k |
| 2026-10-30 21:20 | B, bff5db12..492127d2 | UX · sonnet | 0 | 1 | 2 | 1 M confirmed from screenshots (QF.37); freePoints wording fixed in QF.36; 1 L to Backlog | 0 | ~86k |
| 2026-10-31 09:10 | C, 492127d2..1815b441 | Rules · haiku | 1 | 0 | 1 | 1 H confirmed in code and by test (QF.64, fixed this run); the Low (player cast re-drafted) is already QF.48 | 0 | ~179k |
| 2026-10-31 09:10 | C, 492127d2..1815b441 | Tests · sonnet | 0 | 2 | 7 | 2 M confirmed by re-running the mutations (QF.65); Lows to Backlog | 0 | ~80k |
| 2026-10-31 09:10 | C, 492127d2..1815b441 | UX · fable | 0 | 2 | 6 | 2 M confirmed in code (QF.66); Lows to Backlog | 0 | ~186k |
| 2026-10-31 15:08 | D, 1815b441..8819c277 | Rules · sonnet | 0 | 0 | 0 | clean (engine diff read whole; 943 engine tests green) | 0 | ~70k |
| 2026-10-31 15:08 | D, 1815b441..8819c277 | Boundaries · fable | 0 | 0 | 0 | clean (59 server/projection tests green) | 0 | ~165k |
| 2026-10-31 15:08 | D, 1815b441..8819c277 | UX · haiku | 0 | 0 | 1 | 1 L to Backlog | 0 | ~105k |
| 2026-10-31 21:10 | A, 8819c277..52c9c148 | Rules · fable | 0 | 0 | 2 | clean on engine (1,004 engine tests; probes: spend/clear/re-spend, fast undo after resume, 70 undos past the live stack); 2 L to Backlog | 0 | ~166k |
| 2026-10-31 21:10 | A, 8819c277..52c9c148 | Boundaries · sonnet | 0 | 0 | 0 | clean (view.limits, statePatch, backpressure, freePoints.spend authority) | 0 | ~86k |
| 2026-10-31 21:10 | A, 8819c277..52c9c148 | Tests · haiku | 0 | 1 | 1 | 1 M confirmed by re-running the mutation (QF.67); 1 L to Backlog | 0 | ~132k |

Pilot notes: every confirmed finding was missed by the per-item reviews
(QF.1 is in MQ.3, reviewed twice the run before). No false alarms. The
reviewers ran 15–20 minutes each in the background.


## Deep review 2026-10-31

Luke asked for every model and every angle. Eleven reviewers at origin/main
f656f8c2, then every High and Medium re-checked by a different model (or in
code by the coordinator). Reports: `docs/reviews/2026-10-31/`.

| Lens · model | High | Medium | Low | Notes |
|---|---|---|---|---|
| Rules · fable | 0 | 2 | 3 | rules-1 raised to High by the verifier (haiku) |
| Fuzzing (14,800 commands) · opus | 0 | 1 | 1 | same Identify bug found independently; no crash, replay, undo or leak failure |
| Mutation (112 mutants, ≈86% killed) · fable | 0 | 5 | 8 | no surviving mutant leaks GM data or weakens GM authority |
| Security · sonnet | 0 | 1 | 3 | perimeter, key handling and projections held |
| Co-DM · opus | 1 | 5 | 2 | verifier (sonnet) kept 1 H + 2 M, lowered the rest |
| Desktop/installer · opus | 0 | 4 | 4 | Windows-only items checked from source by fable |
| Persistence · sonnet | 0 | 4 | 6 | older-preview campaigns all load and replay |
| Performance (10/20/40-session campaigns) · sonnet | 0 | 5 | 3 | everything grows with campaign size |
| Playtest (GM + 4 phones, 2 crashes) · sonnet | 0 | 4 | 10 | no lost state across SIGTERM and kill -9 |
| UX/accessibility · haiku | 0 | 7 | 5 | text contrast passes in every metal |
| Docs · haiku | 0 | 5 | 7 | every DESIGN number matches the rules config |
| Coordinator · opus | 0 | 1 | 0 | co-DM default models and prices out of date |

Queued as QF.38–QF.63 (2 High). False alarms: none; several Mediums were
lowered by their verifiers and folded into the Low batches.

## Flakes

- 2026-11-29 21:15 · CI `test` red on 1d13376 (release.yml-only change; the latency failures after it are the skipped build and browser steps): `apps/server/test/viewSize.probe.test.ts:112` QF.52 timing ratio, per command 15.1 ms vs 25.6 ms old way (needs ≤ half). Passed here alone three times (6.5 vs 21.7 ms). First occurrence: a flake under CI load; a repeat makes it a QF item (compare total time over more iterations, or measure work by bytes stringified instead of wall time).
- 2026-11-01 05:15 · CI `test` red on 81247c49: `e2e/M8.3.spec.ts` keyboard sweep missed the six View-as buttons again (second time; first 2026-10-25). Passed here alone and with `--workers=2`. Cause: Tab starts from the last click (the console tab), so the walk had to wrap through the browser chrome to reach the first stops, and `stops + 5` presses left no room. Fixed in the test: up to two laps, stopping once every stop is reached (same assertions).
- 2026-11-01 16:40 · Local only, again: `e2e/M11.3.spec.ts:39` (latency, 1366×768) 2,382 ms in the full local run of `wip/QF.62` (ML.1 tests running beside it), then 2,227 and 2,087 ms alone on a quiet box; 390×844 passes (1,694 / 1,832 ms). Same cold-first-measurement pattern as below; CI decides (a red CI makes it a QF item).
- 2026-10-31 00:40 · Local only, repeated: `e2e/M11.3.spec.ts:39` (latency, 1366×768, under 2 s) failed in the full local run (2,158 ms) and alone once (2,164 ms); the pre-MU commit 6511b291 also flips on this box (1,956 pass, 2,048 fail); quiet HEAD runs 1,825 / 1,847 ms; CI green. The cold first measurement sits near the bound on 2 CPUs. Reviewer suggests a warm-up iteration; if CI ever fails it, it becomes a QF item.
- 2026-10-30 17:25 · Local only: `e2e/M11.3.spec.ts:39` (latency, 1366×768, under 2 s) failed while a reviewer ran `npm run check` in parallel (load ~12 on 2 CPUs); passed alone (both viewports). Load, not the app; CI green.
- 2026-10-26 14:30 · Repeated: CI `desktop-smoke` red on 3bb78ed2 and cb3bb8d9 with the same ENOTEMPTY → QF.32 (the test now freezes, kills and waits for the whole Electron tree; D255). Fixed.
- 2026-10-26 10:55 · CI `desktop-smoke` red on d3c743c2 (QF.31, web-only change; `test` job green): `apps/desktop/test/desktop.spec.ts:151` cleanup `rmSync(userData)` threw ENOTEMPTY after the forced-kill test (Chromium still writing the profile as it died). Not reproduced (no time this run). Watch for a repeat; a second one becomes a QF item (retry rmSync with `maxRetries`, or wait for the process tree to exit).
- 2026-10-26 10:15 · CI `test` red on 910765fc: `e2e/M2.A.spec.ts:169` (latency, restart test) GM console "Failed to load resource: … 503". Passed here alone (×3) and in the latency project with `--workers=2`. Not a test race this time: the MC.5 Listening panel polled every 2 s while idle, so a request was in flight as the server closed. Fixed by QF.31.
- 2026-10-25 00:20 · CI `test` red on 8006c1b (docs-only close-out commit; green on 0f7eeed just before): `e2e/M8.3.spec.ts:208` keyboard sweep reported 98 elements "never reached by Tab" on the GM console (the first six View-as buttons and everything from data-kb 214 on), so the Tab walk lost its place partway. Passed here alone (17 s) and in its file with `--workers=2`. Flake; watch for a repeat. If it repeats it becomes a QF item (the efficiency auditor's idea: wait for focus to settle after each Tab press instead of reading it at once).
- 2026-10-24 22:44 · CI `desktop-smoke` red on ac1bf1e (M10.A merge): `apps/desktop/test/launch.spec.ts:73` splash screenshot failed with "Protocol error (Page.captureScreenshot): Unable to capture screenshot" while the hand-over was held (QF.14), so the window was still open; 6 other desktop tests passed and the run before (5ac1948) was green. A new mode, not the QF.14 race: watch for a repeat; a second one becomes a QF item (assert the splash without a screenshot, or capture through `BrowserWindow.capturePage`).
- 2026-10-24 22:45 · local full e2e (run a56191db): `e2e/M8.A.spec.ts` G→A climb hit its 180 s timeout while a reviewer ran `npm ci` and the Electron smoke in parallel on this 2-CPU workspace; alone it passes in 25 s. Load, not a bug; watch for a repeat in CI.
- 2026-10-24 02:35 · local full e2e (run 805662911): `e2e/M2.A.spec.ts` restart test failed again on a GM console error "Failed to load resource: … 503 (Service Unavailable)"; passed alone and with `--workers=2`. Second occurrence: now QF.18. Fixed by QF.18 (2026-10-24 13:48): the GM change-log refetch in flight at each stop; the test now waits for it.
- 2026-10-23 19:25 · local full e2e (run 698982a6): `e2e/M2.A.spec.ts` (latency project, restart test) failed once with a GM console error "Failed to load resource: net::ERR_CONNECTION_RESET" while a 2,000-step vitest property run loaded the 2-CPU workspace; passed alone right after. Flake under load; watch for a repeat.
- 2026-10-22 16:55–17:38 · CI on main red four times (5e72abe, d244b21,
  176523f, 6ca3e7e). Not a flake: `e2e/M3.7.spec.ts` "View-as panes" relied
  on the previous test having loaded the demo. It passed locally (1 worker)
  and failed in CI once the repo went public (bigger runners, 2 workers).
  Fixed with one server and demo per test; LOOP §4 now says how to reproduce
  CI's parallelism. (The 18:10 run logged it as a flake: `--repeat-each` on
  one worker always ran the tests in order, so it passed.)
- 2026-10-22 · Under 4 workers on 2 CPUs, `e2e/M3.3.spec.ts` (DING history)
  and `e2e/MS.3.spec.ts` (View-as, live) fail; each passes alone. Load
  sensitivity, see QF.8. The latency specs now run in a serial `latency`
  project after the rest (QF.8, D147).
- 2026-10-22/23 · Full local e2e (1 worker): the newest late spec timed out
  at its first step (MQ.13, MQ.14, then MQ.6 "locks the list at once"), each
  green alone. Not a flake: pages from earlier tests were never closed and
  kept reconnecting to stopped servers. Fixed by QF.10 (full suite 5.4 → 4.1
  min, green).
- 2026-10-23 · Sweep C (Tests): under 4 workers on 2 CPUs `e2e/M4.1.spec.ts`
  ~56, `e2e/M4.2.spec.ts` ~54 and `e2e/MQ.13.spec.ts` ~90 hit the 30 s test
  timeout; each passes alone in about 10 s. Load sensitivity, see QF.8.
- 2026-10-23 · CI `desktop-smoke` red on 0b417f0 and 90d9971: the MS.7
  splash bound (< 1000 ms from process start) measured 1085 and 1020 ms.
  Not our code's time: Electron's own cold start under xvfb on a loaded
  runner. Measured from app-ready instead (D146, QF.8).

- 2026-10-23 06:50 · CI `desktop-smoke` red on f4d07d9 (docs and engine
  only; green on bc42279 just before): `apps/desktop/test/launch.spec.ts:33`
  "page.screenshot: Target page ... has been closed" on the splash, which
  had already handed over to the GM console. A race in the test (it
  screenshots a window that closes by design), not in this diff. If it
  repeats it becomes a QF item: screenshot before the hand-over can happen,
  or assert the splash text without a screenshot. It repeated on ab3f114
  (10:31 UTC): now QF.14.

- 2026-10-31, CI on 25e72f05 (main, after the MV.3 merge): `e2e/M8.3.spec.ts:218`
  "the player screen and GM console work from the keyboard alone" saw Tab
  never reach the View-as buttons, Back to my campaign and the Session tab.
  Passes alone and with `--workers=2` here, and in this run's full local
  suite (148/148). Flake; if it repeats it becomes a QF item (check whether
  a pane's Identify notice, MV.3, covers the console while Tab is walked).
| 2026-11-01 03:10 | B, 52c9c148..bc1b26b7 | Boundaries · haiku | 0 | 0 | 0 | clean (read only; projections, ME commands, reference route, hub) | 0 | ~190k |
| 2026-11-01 03:10 | B, 52c9c148..bc1b26b7 | Tests · fable | 0 | 3 | 7 | 3 M by the reviewer's mutations, queued as QF.68 to verify first (no time left this run); 7 L to Backlog | 0 | ~243k |
| 2026-11-01 03:10 | B, 52c9c148..bc1b26b7 | UX · sonnet | 0 | 2 | 2 | 2 M confirmed from `ME.5/player-review-390x844.png` and code (into ME.6e); 2 L as QF.69 | 0 | ~88k |
| 2026-11-01 09:10 | C, bc1b26b7..2b21061 | Rules · haiku | 0 | 0 | 1 | clean by reading (no vitest: no node_modules in worktree); 1 L to Backlog | 0 | ~100k |
| 2026-11-01 09:10 | C, bc1b26b7..2b21061 | Tests · sonnet | 0 | 2 | 3 | 2 M confirmed by re-running the mutations (QF.73); 3 L to Backlog (1 a repeat) | 0 | ~150k |
| 2026-11-01 09:10 | C, bc1b26b7..2b21061 | UX · fable | 0 | 3 | 7 | 2 M confirmed in code (QF.71, QF.72); 1 M likely, verify first (QF.74); 7 L to Backlog | 0 | ~100k |
| 2026-11-01 15:10 | D, 2b21061..b686eb9 | Rules · sonnet | 0 | 0 | 1 | 1 L/M "likely" to Backlog and Q100 (a level lowered by override and earned again grants class and profession stats again; D214 says lowering takes nothing back; D326 default) | 0 | ~128k |
| 2026-11-01 15:10 | D, 2b21061..b686eb9 | Boundaries · fable | 0 | 0 | 1 | 1 L to Backlog (static serves dotfiles; nothing in dist today); live probe of every player path clean | 0 | ~202k |
| 2026-11-01 15:10 | D, 2b21061..b686eb9 | UX · haiku | 0 | 0 | 1 | 1 L to Backlog | 0 | ~104k |
| 2026-11-01 21:09 | A, b686eb9..9f6fe02 | Rules · fable | 0 | 0 | 3 | 3 L to Backlog | 0 | ~100k |
| 2026-11-01 21:09 | A, b686eb9..9f6fe02 | Boundaries · sonnet | 0 | 0 | 2 | 2 L to Backlog; read only | 0 | ~90k |
| 2026-11-01 21:09 | A, b686eb9..9f6fe02 | Tests · haiku | 0 | 3 | 2 | No M stands. `d20MeetsTarget` unused is recorded in D333 (no set-target roll yet). MD.1's 1.5 s sleep: `innerText()` waits for a line, so the stated failure does not occur; lowered to L. Silence checks after a sleep: lowered to L (M8.4, M4.7). All to Backlog | 3 M lowered | ~84k |
| 2026-11-29 21:10 | B, 9f6fe02..d7aabf1 | Boundaries · haiku | 0 | 1 | 1 | 1 M confirmed by experiment (QF.75: `__proto__` idea id lost); L folded into QF.75 | 0 | n/r |
| 2026-11-29 21:10 | B, 9f6fe02..d7aabf1 | Tests · fable | 0 | 2 | 5 | 2 M confirmed by mutation (QF.76); 5 L to Backlog (27 mutations, 17 caught) | 0 | ~150k |
| 2026-11-29 21:10 | B, 9f6fe02..d7aabf1 | UX · sonnet | 0 | 0 | 6 | 6 L to Backlog (one already there: Show used checkbox) | 0 | ~60k |
| 2026-11-30 03:07 | C, 078fde0..1efc6c1 | Rules · haiku | 0 | 0 | 3 | 3 L to Backlog (engine diff small; 1,200 engine tests green; one L already in Backlog from MW.3) | 0 | ~118k |
| 2026-11-30 03:07 | C, 078fde0..1efc6c1 | Tests · sonnet | 0 | 0 | 8 | 8 L to Backlog; mutations on the private-journal exclusion (4 tests fail), Insert/Fill undo and the thread store were caught; MX.1–MX.5 e2e 10/10 at 4 workers | 0 | ~107k |
| 2026-11-30 03:07 | C, 078fde0..1efc6c1 | UX · fable | 0 | 4 | 5 | 4 M confirmed by code trace (QF.77–QF.80); 5 L to Backlog | 0 | ~126k |
- 2026-11-01 07:4x · local full e2e (1 worker) on wip/MK.2: `e2e/M8.3.spec.ts:221` keyboard test failed (43.7 s); passed alone with MK.2 (6/6). Repeat of the 2026-10-25 mode: now a QF item (QF.70).

## Backlog (Lows; M11.5 goes through these)
- 2026-11-30 sweep C Lows. Rules (haiku): pasted-idea ids are a 32-bit FNV-1a hash, so a colliding paragraph is skipped silently (`ideas/import.ts` `pastedId`); the case-insensitive idea dedupe is undocumented and untested; `items[id]` / `equipped[key]` in `projection/player.ts` ~1233 would drop a `__proto__` id (not reachable: ids come from `ctx.newId()`). Tests (sonnet): `historyOf`'s 20-message cap has no boundary test (`dockThreads.ts` ~206); the `THREAD_TEXT_MAX` clip and a `THREAD_MESSAGES_MAX` overflow by one pair are untested; `searchTranscript` `room <= 0` → `< 0` survives (`campaignContext.ts`); `e2eFake.ts` has no unit tests (test-only, gated by `THE_SYSTEM_E2E_FAKE_AI`); `undoValues` `?? ''` is a near-equivalent mutant; `DockChat`, `DockDraft`, `DockVoice`, `PageContextReport` have no component tests (e2e only); the MX.1/MX.2 canaries mostly prove nothing is broadcast and no e2e sends a private journal entry through a live dock request. UX (fable): the no-key message goes stale until the dock is reopened (`ClaudeDock.tsx` `useHasKey`); Ctrl+K focuses the dock section, not the Ask box, and nothing says Enter sends; a Fill cut off at `maxTokens` offers to Insert broken JSON; a Fill streams as raw JSON before the list and `aria-live` on the whole log re-announces every delta; the phone's "Evolution available" toast sits over the Log (`docs/screens/ME.5/player-lit-390x844.png`).
- 2026-11-30 MX.5 review Lows (sonnet r1+r2): no unit test of the registry writer (`ContextRegistry.write`, `useContextWriter`); Fill writes any text into numeric fields such as Level until Save validates (no warning in the list); Insert pastes a model preamble; a question asked with no form focused has place `||`, so a form clicked afterwards gets "This answer was for another form"; with a 5-field fill about 3.5 cards show and the pinned Apply bar hides most of the 4th; item, quest, evolution and place forms have no writer yet; Insert/Undo state is lost when the dock collapses.
- 2026-11-30 MX.4 review Lows (sonnet r1+r2): empty "New chat" threads pile up and count toward the 100 cap, which can drop a thread with a running answer; corrupt dock-settings.json silently resets the dock model; the claim's 10 s timer is never cleared and two waiters win in arbitrary order; asking a new question while an error waits drops the failed question without a word; no tests of the 409 or connection-close paths; the e2e fake checks abort only before each piece; the chat select truncates its "(n)" count at 1366×768 and the log area is small once the header stacks; Rename and Delete show for an empty New chat.
- 2026-11-29 MX.2 review Lows (sonnet r1+r2): a live deletion from another device turns an unfocused form's id to null and takes the dock from the form the GM is typing in (`pageContext.ts` `opened`); the dock's 60,000-character page cap vs the server's 128 KB body limit gives a 413 or an unhelpful 400 "Send { page, message }" and `describeContext` bounds each field but not the total; raw record ids and the name fallback go to the model (tokens only); round-1 Lows as logged.
- 2026-11-29 sweep B Lows. Tests (fable): idea payload bounds (edit text 5,000, tags 20, import 2,000) have no rejected-input test; import duplicate-id skip (reducer and parser) unpinned, and idea events are exempt from the replay property test; imported `pinned: false` unasserted; `draftFlags` checks a library cost's amount but not its pool; `ideas-import.test.ts:107` re-reads an immutable campaign; `ideas-events.test.ts:26` uses `Math.random()` ids; `dropPanel`'s unknown-id guard, `TOP_PAIRS` and skill-drafts `MAX_COUNTS` caps untested; no route test for `/api/gm/ai/skill-drafts` 400/404/502. UX (sonnet): the quick-answer idea-line filter (`quickModel.ts`) also drops a final beat starting "Idea:"; Award XP's grade reference buries the Fill buttons mid-sentence; the phone's "(+0.2, capped)" explains itself only in a tooltip; `RollCall` keeps a dead banner if the Status window is missing. MX.1 reviews: Dock/Float buttons and nudges save the fitted spot, not the saved one; no keyboard resize; on a window under 780 px the docked page drops below 480 px; the tab overlaps page content and a floating dock resized to the edge; the header's aria-label has no role; an unreachable key-status check shows no warning; window Esc also collapses the dock from a focused text field or select.
- 2026-11-02 MW.A round 2 Lows (fable): a drop far outside the grid snaps to the nearest panel instead of cancelling, only Escape cancels (`MovablePanels.tsx` `nearestPlace`); every panel's menu toggle has the same accessible name, "Panel menu"; in Table view the Width buttons report a change nothing shows; choosing a panel's default width enables Reset layout (`layoutModel.ts` `isLayoutChanged`); `offer-builder-half-1366x768.png` does not show the stacked standing, and two draft buttons wrap to two lines; `container-type` on `.place` makes each panel the containing block for any future fixed element inside it; Progression's default leaves Award XP alone on a mostly empty first row above Skill offers.
- 2026-11-02 MW.4 and MW.A reviews Lows: `user-select: none` stops copying a panel heading; two browser tabs on one device overwrite each other's layout (last write wins); a page's last notice shows again after a tab round trip; the skip of empty windows has only a unit test, no e2e; drag has no `touch-action` (the menu covers touch); `IdeasBoard.tsx` "Show used" checkbox stacks above its label; MW.3 screenshots predate the panel menus and the ideas-board shot is scrolled past the import controls.
- MW.3 (2026-11-02): place and NPC names match only as a whole phrase, so "the mill" misses "Old Mill Road" (`ideas/choose.ts`); the common-word list is fixed (`server/ai/ideas.ts`); a failed idea mark replaces the "Kept as lore" line (`QuickResponses.tsx`); pasted text starting with `{` or `[` gets the export-file message; pasted ids are a 32-bit hash, so a collision would skip a paragraph; no delete for ideas beyond Undo in the change log; no screenshot of Mark idea used.
- 2026-11-01 MW.2 review (sonnet) Lows: `skillDrafts.ts` bounds the prompt with a blunt slice that can drop recent practice; one unknown rarity fails a whole reply; a not-due selection, unknown stat or skill returns 502, and the route has no direct tests; the direction `maxLength` duplicates `SKILL_DRAFT_DIRECTION_MAX`; e2e covers stat mode only. MW.1: stat assertions lean on `effectiveStats`.
- 2026-11-01 sweep A Lows: (Rules, fable) `classDef.define`, `raceDef.define` and `professionDef.define` store an all-zero `points` that the edit path clears, and a character then gets all free points (`reducer.ts:583-606`; the form never sends it); Use library text with no library text keeps `textEdited` (`skills/library.ts:343`); `undoPreview.ts:36` parses `blockedBy` from an error string. (Boundaries, sonnet) `POST /api/gm/restore` falls back to the active campaign on an unknown `from` (`server.ts:819`); `restoredId` ignores ids in the Deleted list, which can strand a restore (`store.ts:1085`). (Tests, haiku) MD.1 reads the last transcript line after a 1.5 s sleep (`MD.1.spec.ts:93`); silence checks rest on a 300 or 500 ms sleep (M8.4:262, 359; M4.7:112); `CopyCasting.tsx` and `CampaignsHome.tsx` have no unit test, e2e only.
- 2026-11-01 sweep D Lows: (Rules, sonnet) a class or profession level lowered by `character.progressionSet` and earned again grants its class spread and profession stats a second time, and in `gainXpBudgeted` (`progression/xp.ts` ~413-439) a track-keyed free-point batch has no dedupe on a re-earn (race batches are deduped by race level, D38); question Q100, default D326. (Boundaries, fable) `apps/server/src/server.ts:153` `@fastify/static` uses the default `dotfiles: 'allow'`, so a dotfile in the web dist would be served to the LAN (none today); set `dotfiles: 'ignore'` with a test. (UX, haiku) the evolution option title is an unstyled `h5` (`EvolutionStepsChoice.tsx` ~183, OptionCard ~314), smaller than its own description on the phone (`docs/screens/ME.5/player-mid-choice-390x844.png`).
- 2026-11-01 QF.60 review (sonnet) Lows: `evolution/model.ts` checkOption's keep-own-name exemption from the pending-menu check is unpinned (unreachable today); `skills/model.ts` skillIndex's `index === -1` has no mutant test; the playerLog snapshots have no player-to-player trade (`other: null` throughout); `npm run mutants` killed mid-run leaves a mutated file (git checkout recovers).
- 2026-11-01 QF.58 review (sonnet) Lows: `apps/desktop/test/desktop.spec.ts` rewrites tracked screenshots (MS.5, MS.7) on every run, leaving a dirty tree; `render-process-gone` with `killed`/`oom` uses the crash-reload budget, with no backoff on load-time crashes; the single crash-notice guard (`main.ts`) has no test; `releaseMenuTemplate` roles are plain strings cast to Electron types.
- 2026-11-01 QF.70 round 2 (sonnet): M8.3 waits for the "Speech-to-text is not installed" line, so it would time out if a speech env reached e2e (wait on the Start listening button's final state instead); SETTLED uses rAF, which never fires in a hidden page.
- 2026-11-01 QF.55 review (sonnet) Lows: focus drops to the body when the last notes "Show more" button disappears (`NotesPanel.tsx` ~469); hidden-tab render cost moves to the tab switch and the tab under the view-as pane is not frozen (`ConsoleTabs.tsx` `Frozen`); no test pins that a hidden window skips rendering (`e2e/QF.55.spec.ts`); the phone Notifications list is unpaged with a date per row.

- 2026-11-01 ME.A review (fable, round 1 at ee15de66) Lows: a late-taken offer's one-time bonus does not refill pools as at evolution (`character/model.ts:499-511`); "none for now" silently overwrites a GM offer card of the same name (`evolution/model.ts:1172-1179`); a GM override grant of a new profession during a release built for the old one forces a rename (`pickSteps`); the offer toast overlaps the Quests window at 390×844 (`docs/screens/ME.6/player-offer-390x844.png`).
- 2026-11-01 ME.6 round 2 (sonnet): taken offer still listed with its card and no "Taken" mark, `professionOfferCards` kept after the take (`Professions.tsx:254-287`); Withdraw cramped inline (`:272-282`); Per-level stats boxes stale if the distribution changes underneath, Reset with no confirm (`:312-323`); a profession distribution can be set before any profession with no hint (`reducer.ts:1070-1088`); no sanity cap on an offer's one-time bonus.
- 2026-11-01 sweep B Tests (fable): `scaleDistribution` tie order unpinned (`budget.ts:57-68`); profession-unlock boundary `<` vs `<=` for three-step releases (`evolution/model.ts:1181`); D38 guard `b.track === undefined` untested (`xp.ts:437`); `trackGrant` usable guard untested (`budget.ts:110`); `batchRef`/`batchName` untested (`player/freePoints.ts:82-103`, GM override `PartyDashboard.tsx:416`); tautological canary `evolutionSteps.test.ts:385`, `ME.5.spec.ts:251` fixed wait, `ME.1.spec.ts:103` passes at once; no rejected-input test for negative/fractional step values.
- 2026-11-01 ME.A review (fable) Lows: DING hides class/profession free points (`format.ts:16-21`, `history/index.ts:413-446`); step rarity not validated, `'common'` hard-coded (`envelope.ts`, `commands.ts`); stale GM-GUIDE lines 139, 148-149 and `SkillOverrides.tsx:89-90`; pending steps offers cannot be withdrawn (`evolutionBuilderModel.ts:171-180`); new cards not scaled to the new budget, builder only for ready characters, drafts lost on reload; two largest-remainder scalers (with QF.68).

- (ME.5 review, sonnet) Player evolution: View-as panes never read the player's opened memory (always lit) and the memory is per browser; the `[Evolution available]` pop-up does not take focus; the reduced-motion ring is modest; a release replaced while the dialog is open drops focus to the body; saved picks naming an option the GM removed from the same release enable Evolve and the server refuses; saved picks live in Status state; profession-holder and skipped-profession paths are only unit-tested.
- (ME.4 review, sonnet) Evolutions reference: campaign rows name the character as now (a rename shows the new name; refetch keyed on grade and release only); every released option is listed, replaced and unchosen ones too, with no chosen mark; the shape picker keeps the first row when rows change; the table sits below the release form and wraps at 1366×768; the Use this shape failure path has no test.
- ME.3 (2026-11-01, sonnet): switching the Evolutions builder between Three steps and Class only drops the draft, and the shape resets on a tab change (`EvolutionBuilder.tsx`); a steps draft does not re-seed when the character gains a profession or its distributions change while open (`EvolutionSteps.tsx`); option cards are labelled by position, so Remove/Duplicate names shift after a removal.
- (ME.2 review round 2, sonnet) with `steps`, `releaseEvolution` still runs `checkOption` on the class-only `options`, so rules with `evolutionTransforms.min` ≥ 1 refuse a class option whose transform would come from the profession or race step; combination refusals name options by display name, which can repeat across steps.

- (ME.1 review, sonnet) after the GM lowers a class or profession level and it is earned again, a second track batch with the same `track`/`trackLevel` is pushed and only `freePoints.spend` can reach it (add a had-guard like race batches); a custom grade with a zero race budget and zero shares pushes a 0-point race batch.
- (MV.A review, fable) View as / Table view panes get the Identify notice with no Close, so the GM cannot see the pane until the player closes it; simulation and soak tests still send `freePoints.assign`, not the `freePoints.spend` the phone sends (no randomized spend/override/undo invariants); campaigns from before MV.3 decide Identify range at the old reveal, so an entity read live before may show `[??? – lvl ???]` until re-marked (say so in GM-GUIDE); after a lost connection on confirm the phone says the GM changed the free points; the notice header repeats the GM's own `[Name – lvl N]` line; `entity.closeNotice` answers differently for real and unknown entity ids.
- (Sweep A, Rules, fable) the GM change log and session report word `freePoints.spent` like a one-batch assign, with no per-level-up split; DESIGN §5 still reads as if typed 34/33/33 gives 340/330/330 (D296 gives the exact even split): add a line.
- (Sweep A, Tests, haiku) `backpressure.test.ts` "drops a socket that misses two pongs" waits a fixed 600 ms and only checks the socket closed, not why; `cutBody` has no test for an emoji at the cut point.
- (MV.3 review r2, sonnet) Bestiary categories: no rename in the UI (engine has `bestiary.categoryRename`), removal has no confirm, and a GM category named "Uncategorized" gives players two groups of that name; Identify notices show in entity order, not the order marked (the comments say oldest first); the notice dialog has no Escape, focus trap or backdrop, and in View as it covers the pane with no Close; Identified by… decides on the saved grade and level, ignoring unsaved form edits, and `labelLeaks` uses the live range while players keep the marked result; `docs/screens/MV.3/gm-identified-by-1366x768.png` misses the category picker; the "Identified" toast overlaps the phone screen bottom.
- (QF.51 review, sonnet) the Haiku 5.5 long-prompt tier is decided from the API's `input_tokens`, which excludes cache-read/creation tokens; harmless today (no `cache_control` is sent) but would under-report if caching is added; the MC.1 one-call spend now reads $0.000 (counter rounds to $0.001), a weaker assertion.
- (QF.50 review, sonnet) `sceneNpcs.ts`: a merged NPC (bestiary + note of the same name) keeps only the first source's `names` and merges two different people who share a name; a keeper is auto-picked only by the full parsed name ("Wren" never selects "Wren Holloway"); `looksLikeName` still accepts a short capitalised phrase ("Session Notes" tagged `npc`); `coDmSetting.test.ts` lists the prompts by hand, so a new prompt is not caught; the off-kind note and quest preview lack the label's left indent in Import.
- (QF.59 review, sonnet) `apps/desktop/src/main.ts:188` sets `theSystemRevealReason` in packaged builds too (harmless, main-process only); `playwright.config.ts` sets `THE_SYSTEM_TEST_NO_GPU` by mutating `process.env`, so another config reusing the helpers would not get it; the warm-up mostly warms the disk cache (+~2 s).
- (QF.49 review, sonnet) `/api/gm/listen` first poll after a panel opens still sends every held line (later polls are bounded); a middle notes chunk whose items are all unusable stops the catch-up there each time (D250; a retry may succeed); a quiet newest chunk is re-sent on every Take notes until new talk arrives; `takeNotesReply` parses twice when no note survives.
- (Sweep C, Tests) `referenceModel.ts:47` `safeSource`: dropping `^` or the `i` flag survives; add `javascript:alert(1)//http://x`, `HTTPS://x`.
- (Sweep C, Tests) `store.ts` `backupAsExport` "holds no events" check, `/api/gm/backup` 409 mapping, `BACKUP_NAME` length bounds, `restoredId` 1000 bound, `newestBackup` dot-dir filter and `heldLocks.delete` on close: each mutation survives.
- (Sweep C, Tests) `campaignsModel.ts` `-quit` label and 60-char file-name cap; `xpAwardModel.ts` profession-track condition; `skillDetailModel.ts` `markProgress` banked/reset sentences; `format.ts` freePoints wording and `spellCast` text have no unit test.
- (Sweep C, UX) Campaigns and backups shows "Backups unavailable." while loading and on any error, with no reason or retry (`CampaignBackups.tsx:42,80,231`).
- (Sweep C, UX) Restore has no confirm and each click adds another `-restored-N` copy; the campaign list shows no date, source or event count, and copies cannot be removed in the app.
- (Sweep C, UX) Two backups in the same second get the same label (`campaignsModel.ts:5` drops the millisecond part).
- (Sweep C, UX) "Downloaded <file>" shows before the save dialog is answered (no `will-download` handler in the desktop).
- (Sweep C, UX) After Open restored campaign the Library tab re-renders at the top and the status line is gone.
- (Sweep C, UX) The QF.42 cannot-load message is one run-on paragraph in a native error box; put the newest-backup path on its own line.
- (MU.A, fable) Library & settings still stacks 10 windows in one scroll; a jump list or two-column packing would match DESIGN §9a better.
- (MU.A, fable) A cast shows the inline result and a `spellCast` toast for the same event; the toast covers "Full history" on the phone.
- (MU.A, fable) Running log is a numbered `<ol>`; "1." on the newest line reads as a rank.
- (MU.A, fable) MU.A spec checks newest-first only before the award (View-as equality covers order after).
- (MU.A, fable) No Cast button in View as (pane has no client); a disabled-looking one would match the player view.
- (MU.A, fable) `aria-describedby` on Cast names ids that are often absent.
- (MU.A round 2, fable) Hiding a visible quest (`quest.edit {visible:false}`) removes it from every sheet with no log line; stability nudges are audited silent.
- (Sweep B, Boundaries) No cap on WebSocket connections per address or in total (`apps/server/src/server.ts` WS handler, `hub.ts` clients); a LAN host can open hundreds of sockets that each replay history on join.
- (Sweep B, Boundaries) The GM key in the GM tab's sessionStorage is readable by same-origin player iframes in View as; latent (no innerHTML anywhere today).
- (Sweep B, Tests) `gmChangeText` pins only 8 of 26 change kinds' wording (`apps/web/test/runningLog.test.ts`), including the new free-points line.
- (Sweep B, Tests) `e2e/MD.A.spec.ts:137` proves "no quick POST while viewing as" with a 500 ms sleep.
- (Sweep B, Tests) `playerLog.test.ts` audit checks only "notice list non-empty" per event; `freePoints` diffs, `evolutionChosen` and `progression` contents unpinned; no-op guards on poolsSet/progressionSet untested.
- (Sweep B, UX) On a 390 px phone the DING toast covers the bottom running-log lines and "Full history" while notices queue (2.6 s each); the Notifications window opens on "Level-ups and upgrades", so View as shows "No notifications match." beside a full log.
- MD.A review 2026-10-30 (fable): Richer re-asks the last *pressed* slot even when that press failed (`QuickResponses.tsx` `last`); Keep tags place/session from the current scene poll, not the answer's; a clicked line older than the last 12 has no surrounding context in the prompt (`quickRoutes.ts:106`); the rows of five wrap 3+2 / 2-2-1 in the co-DM column (revisit with MU.1 tabs); duplicate `/api/gm/listen` polling from QuickResponses and ListenPanel.
- Sweep A 2026-10-30 (Rules): a stream that ends without `message_stop` is not counted in spend (`anthropic.ts` readStream: no `partial`); no golden pins `practice.logged` with `session`; montage-logged uses are not "already logged" for co-DM drafts (`practiceRoutes.ts:79`); a draft confirmed for an earlier session lands in the current session's report.
- Sweep A 2026-10-30 (Boundaries): the GM window has no `setPermissionCheckHandler` (`apps/desktop/src/main.ts` ~152).
- Sweep A 2026-10-30 (Tests): no unit-level player-frame canary for chips, notes, summary, prepared and practice drafts, transcript (e2e only); the quick-response canary waits a fixed 100 ms; `.catch('npc')` on chip kind untested; `MD.1.spec.ts:91` fixed 1500 ms wait; `prepareAhead.test.ts:302` races on `setTimeout(30)`; `coDm.test.ts:155` key-leak check depends on earlier tests filling `bodies`.
- QF.33 (sonnet review 2026-10-30): the MC.7 tests in `practiceRoutes.test.ts` ("drafts from the saved transcript once…") share one server and fail under `--sequence.shuffle` (seed 2); `namedIn` does not NFC-normalise (a decomposed "Zoë" misses) and has no digit-adjacent test.
- QF.35 (sonnet review 2026-10-30): `useLiveSpend`'s own wiring (`latest` ref passed as `over`) is untested; the overlap test's 2 s timer is never cleared; `prepareAhead.test.ts` keeps a fixed 30 ms sleep; the 409 guard is caught by one test only.
- MD.3 (2026-10-30 reviews): e2e has no Keep → later prompt step; KeepGenerated hides on unexpected shapes and lets an item be tagged as NPC; Lore view has no filter, sits collapsed at the bottom, and one shared status line keeps "Lore saved" after Cancel; Edit on a second note drops the first draft silently; a blank title saves as "Lore" without a hint; place/session taken from the polled scene can be stale.
- MD.2 (2026-10-30 reviews): "?" lines from the GM or an NPC also count as questions for the early look; keys 6–0 call preventDefault even with nothing in the slot; More chips have no key; the stored `slots` / `questionsUpTo` shapes are only loosely checked on read; waiting chips past `MORE_MAX` drop without being marked dismissed; slot 0 sits alone on a third row in the narrow column; the pre-call `lastCallAt` write can undo a dismissal made in the same milliseconds; no test for a second question after a failed call or an old file without `questionsUpTo`.
- MD.1 (2026-10-30 review): the quick-row scene poll rereads the whole transcript every 4 s; the target heuristic matches GM narration ("we go", "I look"); the shown target can lag the sent one by up to 4 s; non-OK reply note wording; a last NDJSON line without a newline is dropped.
- Rules (sweep C 2026-10-26): `skill.granted` allows description/flavor up to 4000 characters (`envelope.ts` ~431) while every other skill text field caps at 2000/1000.
- Tests (sweep C): `detectPortrait` WebP branch: removing the `WEBP` marker check fails no test (a RIFF WAVE would pass).
- Tests (sweep C): the sync.test wire canary plants GM-only text in only two places (rules, an XP reason); add faction notes, region names, hidden-quest text.
- Tests (sweep C): `M8.4.spec.ts` 262/347/359 and `M4.7.spec.ts` 107 prove "nothing happened" with fixed `waitForTimeout`.
- UX (sweep C): banner "For" input `min={1}` while the rule is 5 s–24 h (`GmScreen.tsx` ~716).
- UX (sweep C): timed banners show raw seconds left ("7200 s left"); use minutes/hours.
- UX (sweep C): header chip "Remove all" banners has no confirm (each removal undoable, one by one).
- UX (sweep C): `MarksReview.tsx` "Extra mark (override)" looks like a routine control; only a hover title says it breaks the rule.
- UX (sweep C): `SkillOverrides.tsx` Profession kind silently disabled without a profession; same-name profession re-grant (legal since MT.7 round 2) cannot be sent.
- Rules (MT.A review): an approved evolution re-rating list loses entries when a listed skill changes rarity (setRarity, mark upgrade, accepted merge) before the player chooses; the builder says nothing and no re-approval is asked (`evolution/model.ts` dropStaleRerates). Consider a "changed since you approved" note.
- Docs (MT.A review): `docs/GM-OVERRIDES.md` "Where" line numbers drift (e.g. reducer refusals moved ~19 lines after MT.9); `scripts/gm-overrides.test.ts` checks keys only. Regenerate the column or drop line numbers.
- UX/code (MT.A review): `PracticePanel.tsx:34` calls `setHeld` during render; derive it instead.
- UX (MT.A review): `MergeOfferPanel.tsx:59` "This offer no longer fits your skills" also shows when the joint-use count or the once-per-grade limit is the cause; pass the reason.
- UX (QF.25 review): the GM override warning loses focus to the page when a live change (award, undo, other GM window) closes it; Escape does not close it.
- Tests (QF.24 review): no engine/server test that a second character's history lacks another's `mergeOffer` notice (the hub's generic `characterId` filter covers it).
- Boundaries (sweep B 2026-10-25): the GM change log shows unshared private-journal rows as "note written" (no text, but the GM learns a note exists); consider dropping them from the GM view.
- Boundaries (sweep B 2026-10-25): the desktop build sets no Electron fuses (`electronFuses`: RunAsNode off, cookie encryption, ASAR integrity).
- UX (M11.3 review r2): the player Notifications rows are keyed `${seq}-${rows.length - i}` (`PlayerScreen.tsx` Feed), so every new ding remounts every row and focus on an entry revealed by "Show older" falls to the body; key by `seq` if unique. Revealed entries keep `tabindex="-1"` (harmless).
- Perf (M11.3 review): the engine's id index (`events/log.ts` ID_INDEX) is shared per lineage and never pruned; dropped branches leave stale entries (a mismatched hit scans). Fine at table scale.

- M11.2 review round 2 (sonnet): `lostWrites` in `apps/server/src/store.ts` compares the snapshot's post-upcast `eventCount` with raw log lines; harmless while `RAW_EVENT_UPCASTERS` is empty, but a future splitting raw upcaster must compare upcast events instead.
- M11.2 review (sonnet): the outage shows only a small muted "Reconnecting…" beside the title; the sheet, party panel and toasts look live (no dim, no banner). No client heartbeat in `apps/web/src/live.ts`: if the server machine itself loses power, phones see no close event and show "Connected" until TCP times out. Two recoveries in the same millisecond would give the same `events.jsonl.torn-<stamp>` name. Untested shapes: a NUL-filled tail containing a newline (refuses, per D42), a torn or empty `snapshot.json` (recovers; probed by hand).
- Sweep B Tests (fable): `practice.edited` keeping a merged-away skill the entry already names is untested; no rejected-input case for an unknown stat in `practice.edit`; `practice.reviewed` `.min(1)` untested; `marksReview` banked filter, `noUpgrade` status and `used` tie-break unpinned; `jointUsesOf` name sort untested (API-only path); session-log merge phrase and `skillMerge` DING text/filter have no unit test; unreachable reserved-rarity merge branches (`evolution/model.ts` ~511); merged-name clash check case-insensitivity untested.
- Sweep B UX (sonnet): practice review list has no CSS (bullets, text touching OK/Edit); marks review's Confirm buttons sit apart from their skill and evidence; Log practice/Save disabled with no "pick a skill or a stat" hint; GM windows each keep their own character picker; Evolutions bonus grid has no phone breakpoint and no 390px screenshot.
- Sweep B Boundaries (haiku): `THE_SYSTEM_TEST_HOLD_START` hook in `apps/desktop/src/main.ts` ~205 (unpackaged only).
- QF.16 review: no builder test of a mixed-rarity pair that does get a prompt (needs a rule where the result fits the ceiling).
- M6.1 review: Reload discards unsaved edits without asking, and after a save while stale the other GM's value shows only on Reload; the bonus preview ignores the item cap (legend says so); `changedSince` compares JSON (key order); bad Give counts are disabled but unexplained; a new item is not selected after Add; negative bonuses accepted without a hint.

- UX (M5.5 review): practice edits of a deleted character's entries are refused; the To review list is unbounded and not per session (Mark all reviewed caps at 500); the end-of-scene order desyncs if the GM switches character mid-scene and has no cancel; a stale stat shows as "None" in the edit select but is kept; the edit form always sends skills and stat; the e2e does not assert the edited fields or Mark all reviewed.
- UX (M5.4 review): Send merge is two commands; a failed `skill.describe` leaves the merge with no text and no retry (the banner says so); no engine-level name-clash test through the builder (the e2e and `mergeSkills` cover it).
- UX (M5.3 review): the marks review's success text stays after an undo; `busy` is never reset if `client.command` throws; the window grows long with many characters; no UI assertion for the lost-skills and montage lines; `?? p.count` fallback in `marksReview` pairs is dead code; e2e reruns rewrite committed screenshots (repo-wide).
- UX (M5.1 review): the offer builder's result banner stays after live updates; a draft is dropped without notice when the player chooses the selection being edited; practice dates show the UTC day; Withdraw uses a native confirm; no e2e for a repeat chip click or a declined confirm.
- Tests (QF.8 review): `npm run e2e` chains `--project=e2e && --project=latency`, so locally a failing e2e spec skips the latency specs (CI runs both steps regardless).
- Rules (MQ.14 review): a stat base under 5 units gives an item cap of 0, so any item bonus there shows "(+0.0, capped)"; consider a minimum cap of 1 unit.
- Content (MQ.13 review): a campaign seeded before MQ.13 keeps the old Mage/Rogue/Brawler/Healer; "Add the default set" matches classes by name, so the old Healer blocks the new one, and under stored rules (name-only skills) the old Common Mana Bolt blocks the new Inferior one, with no hint to the GM.
- Content (MQ.13): the default set has no skill-library entry for the race skill Identify (Common), so a new campaign's characters show Identify with no description (the demo writes its own text).
- Skills (MQ.12 review): a hand-edited copy (`textEdited`) keeps its text through an upgrade, and the GM has no way to clear the mark and return the copy to library text.
- Skills (MQ.12 review): renaming a library entry or changing its rarity orphans copies at the old key (they keep their text; effects drop to null) with no GM warning; a copy upgraded to a rarity with no entry keeps the old text silently.
- Skills (MQ.12 review): if M4.9 switches `libraryByRarity` on for a stored campaign, earlier `skill.describe` edits lack `textEdited` and would be overwritten by the next library edit.
- Boundaries: the QF.2 canary is engine-level (projection); no server-level
  test drives a player's refused item command through the hub and scans the
  frames (the hub sends only `projectForPlayer` output).
- Rules: `offerSelection` (`evolution/model.ts` ~214) lets the GM offer a
  name the character already chose (and an evolution renamed) as a fresh
  option, so the character can end up with both forms (QF.1 review).
- Rules: `mergeSkills` (`skills/model.ts` ~219) does not refuse a retired
  skill name, unlike selections and transforms (D63).
- Boundaries: accepting a stale trade reveals the proposer's exact holdings
  ("has 7"); trade ids are client-chosen; some errors name party ids
  (`economy/model.ts` ~114, ~124; `commands.ts` trade.propose).
- Boundaries: no CSP, `frame-ancestors`, nosniff or Referrer-Policy on the
  app shell, and static serving allows dotfiles (`server.ts` ~61).
- Boundaries: `isAllowedHost` ignores text after `]`; `isLoopback` is unused
  while D3 still says "loopback or GM key"; a hand-set `GM_KEY` needs only 16
  characters and bad GM keys are not throttled (`security.ts`, `config.ts`).
- Tests: exact-limit cases are untested (nickname 60, note 2000, flavour
  1000, join name 200, portrait 2 MB), and some rejections are asserted with
  `toBeTruthy()`.
- Tests: web logic covered only by e2e (`live.ts`, `gmKey.ts`,
  `player/chime.ts`, `player/changeCount.ts`, `gm/portraitUpload.ts`).
- Tests: `e2e/M3.1.spec.ts` test 2 depends on test 1's end state.
- Tests: `apps/server/test/sessionLog.test.ts` ~437 waits up to 5 s with no
  assertion, so a failure shows up later as a length mismatch.
- Tests (sweep B): `shareXp`/`splitXp` floor in grade-gap scaling is
  unpinned (`progression/xp.ts` ~174, ~238): `Math.floor`→`Math.round`
  survives; add a share like 200 × ⅓ → 66.
- Tests (sweep B): `e2e/MQ.8.spec.ts` ~128-130 and `e2e/MQ.7.spec.ts`
  ~158-161 cut frame scans at the first leaking frame, so they cannot fail;
  cut by frame count taken before the command (as M3.9 ~135 does).
- Tests (sweep B): `e2e/MQ.7.spec.ts` ~131-133 checks Miranda's toast after
  it has expired; assert her history has no NOTICE.
- Tests (sweep B): `randomCommand` (`test/helpers/events.ts`) generates no
  selection/evolution/profession, `noticeTo`, ranked-entity or `enemyGrade`
  commands, so replay and canary properties never combine them with undo.
- UX (sweep B): MQ.8 demo tier text reads "TIER A storm-bred…" (fixture
  wording); out-of-range Identify could say why ("too powerful to read").
- UX (sweep B): MQ.6 [Take] buttons misalign between offer rows on a phone.
- Rules (MQ.A review): titles are plain strings, so MQ.14's title percentages and the pools' "maximum rises from a title" path are engine-only until M6.4; add an end-to-end pools test there.
- Rules (MQ.A review): a GM pool set to the same value ends the no-heal mark (D129, deliberate), so re-equipping then refills; the GM form could say "healed to full".
- Process (MQ.A review): MQ rules that need GM commands without UI yet (withdraw option M5.1, evolution stat bonus and profession offers M5.2, quest `noticeTo` M7.1, entity grade/level M7.2, rules switches M4.9) are reachable only through the WebSocket API until those items land.
- Boundaries (QF.3 review): the rate limit is per socket, so a script that reconnects gets a fresh 30-message burst each time (no per-address limit); create/delete churn still grows the event log (D136 residual). NotesPanel shows no usage readout, only the limit error.
- UX (QF.3 review): the player practice form's 200-character hint ignores selected skill names, which count toward the 500-character entry cap; "Practice log is full (1 entries)" wording at a cap of 1.
- Tests (QF.4 review): a schema version downgrade (a revert) lets `golden:record` re-pin states at the lower version; the CLI main block and `readManifest`'s missing-file path are untested; the golden scan is case-sensitive and non-recursive.
- Rules (sweep C): `overLimit` practice count includes GM-logged entries, so GM entries use up a player's 5,000 allowance (`events/commands.ts` ~1280).
- Rules (sweep C): `reducer.ts` ~1293 comment says evolution refills include titles; titles are not wired until M6.4.
- Tests (sweep C): hub undo path (`hub.ts` ~282, ~288: `undo ? [] : …`, `onlyIfChanged: !undo && …`) and the rate-limit bucket cap (`Math.min(burst, …)` ~109) survive mutation.
- Tests (sweep C): `overLimit` note.edit title growth and practice `skills` in the entry size are unpinned (`commands.ts` ~1275, ~1306); the item-cap `+ 1e-9` guard and `Math.max(0, …)` in `bonuses/effective.ts` ~147 survive mutation.
- Tests (sweep C): one commit can edit a golden log, its manifest hash and the schema version together; a CI comparison against `origin/main` would catch it.
- UX (sweep C): XP-loss preview wording ("450 XP · 50 lost", "tracks are at the top") misleads for a level-0 character the award itself caps (`GmScreen.tsx` ~484-500).
- UX (sweep C): "capped" is explained only by a `title=` tooltip, invisible on phones (`PlayerScreen.tsx` ~366-372).
- UX (sweep C): Notifications default filter "Level-ups" hides a gift-only history ("No notifications match.").
- UX (sweep C): `.skill-effects` lacks `overflow-wrap: anywhere` (`styles.css` ~1010); stat bonus annotation is 12 px muted (`styles.css` ~1171).
- Rules (QF.5 review): the engine lint flags declarations of one's own names `Date`/`Math` (enum members, class members, type parameters); none exist.
- Tests (QF.6 review): desktop.spec attaches stdout/stderr listeners after launch; output before then is not checked.
- Tests (QF.7 review): the failed-fsync test does not pin the log's bytes after the refusals; the undo path where ftruncate succeeds and its fsync fails is untested; a short write that does not throw is untested.
- Boundaries (QF.9 review): a non-party player with a trade id gets the reducer's `only "kim" can answer`; an accept failure tells the counterparty the proposer no longer has their offer; a proposal's `get` ids reach the counterparty as bare ids (the proposer's choice, not a probe); items from declined trades stay "seen" for good.
- Tests (QF.12 review): the `libraryByRarity` pin in `defaults.jsonl` shows as a replay rejection, not a state diff.
- Rules (sweep D): after the MR.3 overflow migration, undoing an earlier XP award that fed a banked track is refused with "a later event depends on it" and no hint that the migration is why (`reducer.ts` `rules.migrated`).
- Boundaries (sweep D, off-lens): `migrateOnLoad` (`apps/server/src/migrate.ts` ~14-24) does not close the store when the migration throws, so a failed demo switch keeps the lock and every later switch gets 409 until restart; wrap in try/catch and `store.close()`.
- UX (sweep D): the GM Skill text form keeps "Library text in use"/"Skill text saved" after the GM switches character or skill (`GmScreen.tsx` SkillText); a disabled Use library text explains itself only by `title=`; `AwardXp` swallows a `previewXpAward` throw and hides the lost-XP warning.
- UX (MR.A round 2): for a re-rated copy whose old-rarity entry is missing, the Skill text form says "No library entry for this rarity." while Use library text is enabled.
- Rules (sweep A): `rules.edited` lowering a grade's `xpPerLevel` leaves a character over the new threshold unlevelled until the next award (then several DINGs at once); re-run the level loop or flag it in `rulesStateProblems` (`reducer.ts` ~1689).
- Rules (sweep A): the `rules-settings` golden ends on default rules (re4 reset, re6 undo), so a no-op `rules.edited` would still replay to it; end on a non-default edit and re-pin.
- Rules (sweep A): `typicalSessionAward` multiplies by every participant, including those with no XP room, so its own suggestion loses their share (documented choice; the preview shows the loss).
- Boundaries (sweep A): `GET /api/gm/export` with no open campaign returns 200 `{error}` instead of 404 (`server.ts` ~323).
- Boundaries (sweep A): no cap on concurrent pre-join WebSocket connections or connection rate (LAN DoS only).
- Tests (sweep A): `changeLogPage` counts `undone` after filters despite the QF.13 doc; untested under a filter that excludes the undone row, so the console's restart guard can miss it (`history/changeLog.ts` ~292).
- Tests (sweep A): `e2e/M4.7.spec.ts` ~107 fixed 300 ms sleep before a negative leak check; await a later visible broadcast instead.
- Tests (sweep A): `RulesSettings.tsx`, `XpAward.tsx`, `ChangeLog.tsx` have no unit tests (e2e only).
- Tests (sweep A): `CAMPAIGN_FIELD_VISIBILITY` is not read by `projectForPlayer`, so it documents rather than enforces (`projection/player.ts` ~95).
- M5.2 review: no e2e exercises the evolution builder's "Offer merge" button or the merge-row rarity label (engine and model unit tests cover the rules).
- M5.2 review: the builder's stale-option check does not re-check a release's stored professions or re-rating against the current character (choose re-defaults them).
- (M5.A review, 2026-10-23) Merge transform at evolution renames practice entries for the transformed skill but not its consumed partner (`evolution/model.ts` ~786), so the merged skill inherits one side's joint-use history; `skill.merge` renames nothing. Pick one rule (DESIGN §6: merged skill starts fresh).
- (M5.A review) Merged skill's `kind` comes from the alphabetically first skill (`skills/model.ts` mergeSkills uses `a.kind`); class + profession merges always become class skills. Take the higher-rarity skill's kind or let the GM choose.
- (M5.A review) "Send merge" sends `skill.merge` then `skill.describe`; undoing the merge from the Change Log is refused until the describe is undone. Carry description/flavour in `skill.merge`.
- (M5.A review) The default re-rating at evolution also drops Identify (race skill), lowering the Identify tier; the builder gives no hint. Per DESIGN §6, but worth a note in the re-rating row. (Q64)
- (M5.A review) Practice "Remove" has no confirmation (`PracticeCapture.tsx` ~293) while Withdraw does; "Mark all reviewed" repeats the 500 batch limit from `envelope.ts`.
- (M5.A round 2) `MergeBuilder.tsx` ~18 uses an unpinned default character (`ids[0]`), like the evolution builder before its fix; a character created ahead of the current one mid-build would carry the typed name to the wrong character. Also "1 of these 1 uses" grammar when requiredJointUses is 1.
- Rules (sweep C): `title.awarded` now refuses a whitespace-only duplicate (`titleKey` collapses inner spaces, reducer ~848), so a pre-D177 log with "Dragon  Slayer" and "Dragon Slayer" no longer replays; D177 should name the refusal (none is known to exist).
- Rules (sweep C): a loot table may define per-pick ranges whose worst-case total exceeds the `loot.rolled` bundle caps (1e9 currency, 1e6 per item), so such a roll is refused with a raw schema message; validate at define/edit.
- Rules (sweep C): the `CAMPAIGN_STATE_SCHEMA_VERSION` comment skips v28 (ledger) and v29 (title library) (`reducer.ts` ~73).
- Tests (sweep C): an empty loot roll (all "nothing") sending no gift notice is untested (`history/index.ts` ~193 `!isEmptyBundle`); `isDing` `title` kind is unpinned in `history.test.ts`; `stabilityOffers` exact-tag match is unpinned (substring mutation survives); `parseStabilityRules('__proto__: +5')` silently drops the rule; the title DING wording has no unit test; boundary mutations survive in `currencyModel.ts` (MAX_AMOUNT, reason 200), `titleLibraryModel.ts` (`parsePercent`, `parseFlat` bounds) and `loot.ts` ~72 (item min 0).
- UX (sweep C): Title and Item library disable Save with no message for an unparseable bonus ("10%", "0.5"); the Item library reason stays after a Give/Take and rides the next one; Take is enabled for a count above what the character holds; practice stability offers' "Not now" dismisses every offer, not one; Loot tables with an empty item library say only "choose an item"; Credits/Title library leave the right third blank at 1366 while Item library/Loot inputs stretch ~1300 px, and ledger cells wrap; the phone Titles row is crammed into the narrow value column.
- UX (M7.A review): the bestiary stat fields take whole stat points (17 shows as 1.7) with no hint, unlike the character editor (`Bestiary.tsx` ~189); the contest roller defaults side B's grade to G for an entry with stats but no grade without saying so (`encounterModel.ts` ~103).
- (Moot: MT.3 removed the hunger tracker.) Rules (sweep D): `hunger.set` over several characters is refused whole when one has outgrown hunger (`commands.ts` hunger.set, `reducer.ts` `hungerFaded`); the console guards per character, but a scripted group set fails for everyone.
- Boundaries (sweep D): a PC-vs-PC shared contest lets each player solve the other's stat from their own value and the rounded chance (`projection/player.ts` ~946 `playerContests`); the GM chooses to share; D182/Q67 accepted only the NPC case.
- Boundaries (sweep D): the 1,000-state projection canary seeds no contests, regions or factions (hunger retired by MT.3) (`projection.test.ts` `seed()`); targeted unit tests and e2e frame scans cover them today.
- UX (sweep D): the encounter roller's Who select and "Players see" field truncate names at 1366 (`Encounter.tsx` ~190, `.contest-side`); Offer montage is hidden with no hint when the clock is under half or has a failure (`Encounter.tsx` ~434); "Party is here" button's accessible name "The party is in …" lacks its visible label (`Trackers.tsx` ~260, WCAG 2.5.3).
- UX (M8.1 review): diamond animates only on the status ring; the other windows' frames are static; the `.player-grid .window:not(.skill-detail)` rule (0,3,0) outranks single-class border variants on player windows; the phone full-page theme shot is too tall to judge the frame.
- Tests/UX (M8.2 review): `useEvolutionFlash` has no hook test (character switch, second evolution within 2.4s); an `undefined` grade is stored in `seen`, so an evolution landing during a view gap would not play; evolving into diamond swaps `prism` for `evolve-ring` for 2.4s; the M8.2 e2e reads styles inside the 2.4s window (could flake under heavy load).
- UX (M8.A review): the evolve ring starts at brightness(1.8), so dull bronze reads as gold for the first second of G→F (`themes.css` evolve-ring); a per-theme boost would keep dull metals dull. The evolution DING plays over the swell (consider muting the chime while `evolving`). The selection cue keys on the pending count (re-offer 1→1, two levels at once 0→2). The M8.1 `<metal>-1366x768.png` names are status-window clips, not viewports. The M8.3 keyboard sweep runs with sound off, so the volume slider and the evolution dialog's focus trap are not exercised. A full e2e run rewrites ~17 committed PNGs (animation phase).
- UX/tests (M9.1 review): the M9.1 shots are Session-panel clips named by viewport (like M4.3's), and the refused-copy textarea has no 390px shot; after a rejected `clipboard.write` the legacy copy runs after an await (usually still within Chrome's activation window, else the textarea shows; untested); M4.3/M9.1 PNGs change on every e2e run (timestamps, ports, QR).
- (M9.5 review) Import content: no select-all / none for long packs (34 entries); engine refusals show their "Event … (type):" prefix in the entry list; GM-note tags accept case duplicates; a content file repeating a quest title within itself gets no note.
- (M9.A review, fable) Drafting a menu or evolution ahead of the level-up gives an un-tickable entry (now documented in CONTENT-FORMAT); duplicate-noted entries are ticked by default on re-import; the M9.A acceptance creates Jake without `classWeights` and covers no drafted menu, practice, marks or stability in the report; the report does not log region moves or name a hidden quest's reveal; an import applies as one undo per entry; the evolution preview note lists class names but not transforms, professions or re-rates; reports written before D198 have no Party section until rebuilt; a DING toast can still show after an evolution.
- (M10.1 review) Quit backups are never pruned (D199) and a same-second quit backup failure is only logged; the Windows firewall steps give the Wi-Fi path only (no Ethernet); a loopback-only join address gets no "no network found" hint.
- (M10.1 review r2) After the 3 s close grace an in-flight HTTP handler can hit the closed store (500); a stuck close leaves the demo campaign's LOCK (recoverable); no test drives the grace path or Windows `session-end`.
- (M10.2 review) The `mac:` block in electron-builder.yml is unbuilt and untested (D200/Q73); the newest green Release run is a manual dispatch, the `release` push path last ran on 2026-10-23; the AppImage smoke step ends with a broad `pkill -f`.
- (Sweep A 2026-10-24, Rules · fable) The session report's Party section prints rarity names ("Common") while content files take rarity ids, so a re-rate Claude copies from the report is refused as an unknown rarity; the tutorial pack's Rare Identify tier is out of reach in five sessions, and the F→E re-rate drops Identify below every tier unless the GM keeps it.
- (Sweep A 2026-10-24, Tests · haiku) Untested: the 2 MB preview body limit (only a mocked 413), `report: false` for a running session's JSON, case-insensitive duplicate notes beyond items; content boundary tests derive from CONTENT_LIMITS itself; M9.5 checks secrets in page text only, not frames; M4.7/M8.4 use fixed waits before negative frame checks; M3.3 timed out once at 4 workers (load).
- (M10.A review · fable) Windows log-off backup is best-effort (Windows may end the process once WM_ENDSESSION returns; untestable here); the Windows firewall step assumes the app is already in "Allowed apps" (no "Allow another app… → TheSystem.exe" path); `JoinPanel` reads `/api/join` once per mount, so new interfaces show only after a console reload; AppImage launches in tests and release.yml pass `--no-sandbox`, a plain double-click on Ubuntu 24.04 (AppArmor userns) may hit the SUID-sandbox error; the 3 s close-grace comment and path (already noted above) stays.
- (MC.5 review r2) A second GM view (the browser /gm beside the desktop window) sees listening on with no mic of its own and posts off within a poll, ending the first window's session; a campaign switch leaves the old Listener's open segment unflushed until the next POST.
- (Sweep D 2026-10-26, Rules · sonnet) `shop.define` accepts the same item twice as wares at different prices.
- (Sweep D 2026-10-26, Boundaries · fable) `PUT /api/gm/ai/key` is accepted from any GM console, so a GM console opened in a LAN browser would send the Anthropic key over plain HTTP; refuse it unless the request is loopback (`isLoopback` is unused) and hide the form.
- (Sweep D 2026-10-26, UX · haiku) Enter in the loading-text field submits Generate; a ticked loading screen with blank text sends nothing and says nothing; Test connection disabled without a reason; Shops: Sell disabled with no characters and no hint, identical aria-labels across shops, "for nothing" vs "for 0 Credits", a shop whose items were removed shows "Nothing for sale." with no hint; on a phone the loading text shows twice (banner and toast).
- (QF.29/QF.30 review) The panel's "no key" message stays after the GM saves a key until the next Generate; the key pre-check ignores Cancel until it returns.
- QF.66 review 2026-10-31 (sonnet rounds 1–2, Low): `homeCampaign` is the page's first hello, so a phone reloaded while a copy is open words a later return as "another campaign"; a fresh load straight into a copy lacking the character shows the bare "No such character"; no `LiveClient` unit test for same-campaign reconnect, refused retry and switch back.
- (QF.52 review r2, sonnet) A timed, unpinned banner pushed out of the newest 50 messages within its lifetime drops from the phone; after Show older, focus can land on a pinned extra; the probe's "old way" is a projection+stringify simulation and its timing margin depends on load; the in-place canary is JSON-based over the golden logs only.
- (Sweep D 2026-10-31, UX · haiku) Import content's "Apply N" counts ticked entries with no noun; say "Apply N entries".
- (QF.53 review, sonnet) Small frames (results, notifications, an undo's whole-history reset) still queue for a backlogged socket until the heartbeat drops it; the drop takes 40–60 s (third tick); a campaign switch clears the heartbeat set before the 1012 close completes; the heartbeat test's raw client never answers pings even when awake.

- MK.2 review 2026-11-01 (sonnet rounds 1–2, Low): `roll.requested` takes one-character sides only; the phone prompt sits below the status window and "[+0]" wraps at 390×844 ("Intelligence 1.0" then "[+0]" on a second line); the GM's phone-die note sits under both dice boxes at 1366×768, away from side A; MK.2 screenshots show only +0 modifiers; a client-chosen `requestId` is not checked for reuse (GM-only, one live request per character); the asked-request marker is in memory, so a console reload makes an answered phone die stale (Clear and Ask again); the reducer's d20 gate on `roll.requested` would refuse a stored request made outside d20 (none exist).

- MK.A review 2026-11-01 (fable, Low): `gm-rules-rolls-1366x768.png` shows the Skill text window, not the Rolls select (screenshot before scrolling); "Ask Jake's phone" floats right of side B's die box; Ask is offered for a walled (two-grade) contest; the phone's modifier comes from the sheet even if the GM edits the side's value; two typed dice that tie are re-rolled by the app (D312), the result says only "after 1 tie"; editing side A's "Players see" label closes Jake's request; no golden log holds a d20 `contest.shared`; die bounds 1–20 repeated as literals beside `D20_SIDES`; DESIGN speaks of stat 10 → +0 while the sheet shows 1.0.

- MK.A round 2 2026-11-01 (fable, Low): a contest side changed before the server echoes Ask or Withdraw leaves a stale request (Clear by hand) or sends a second clear that is refused; the Shared rolls odds text rounds to 0%/100% where `percent()` says <1%/>99%.

- 2026-11-01 sweep C Rules (haiku): d20 contests store unadjusted `yours`/`theirs` though `ContestResult` documents adjusted values (`resolution/dice.ts:101`; nothing displays them today).
- 2026-11-01 sweep C Tests (sonnet): `MAX_D20_ROUNDS` cap untested (`dice.ts`); `rollModifier` `Number.isFinite` guard untested; d20 shared contests give players the NPC side's exact modifier, which narrows a GM-only stat (DESIGN §7 shows modifiers; confirm intent).
- 2026-11-01 sweep C UX (fable): Per-level stats window never renders its `problem` and the empty form warns "Total 0 of 8" (`Professions.tsx:328-449`), blank-name Offer unexplained; Rules settings show `rolls` twice (select plus free-text "Resolution" field) and the option text is mis-parenthesised (`RulesSettings.tsx:203-239`); evolution/profession cards show raw points next to tenths elsewhere; dice-flow buttons unmount and drop focus, no live regions (`Encounter.tsx:277-357`, `RollPrompt.tsx:46-48`); a console-typed die silently replaces the phone's answer; the Professions offer form shows below the unlock grade (`Professions.tsx:192-253`).
- 2026-11-01 QF.70 review (sonnet) Lows: ~2× timeout headroom (47–66 s of 120 s); rAF stalls in a hidden page; strict `getByTestId('status')`.
- ML.A review (Low): Close campaign skips the quit backup, since `release()` removes the store first (`apps/server/src/app.ts:123-126,257-262`); pre-ML.1 folders read "No characters yet" until first open; a tie lost by the non-attacker has no explanation on the phone (`player/contest.ts:46-56`); "Own casting saved" probably never shows, as the form remounts (`GmScreen.tsx:1050`); the profession reminder always uses the G budget (`originLibraryModel.ts:208`).
- ML.A round 2 (Low): `realId ??= id` in `openById` lets a copy opened over the demo become "my campaign" when none is set (`server.ts:528`); `CampaignBackups.tsx:272` still says "(opens when the app starts)"; the settings form hides silently if `/api/gm/campaign` fails.
- QF.68 review (Low): the default-rules simulation has one seed; a negative `free` scales oddly in `scaleShape`, as before.
- ML.5 review (Low): a copy's casting on a pool later removed from the rules shows "No cost" and Save refuses; when only the casting returns (no library text), the outcome still reads "Library text in use".
- ML.4 review (Low): the quick-response setup is not in backups or exports, so a restored copy takes the laptop's old setup, and the demo copies it too; the settings form reloads by campaign name, so switching to a restored copy with the same name keeps the old form.
- ML.3 review (Low): the contest form keeps its attacker choice when the GM changes sides (`Encounter.tsx` ~130); consider resetting it to side A.
- MX.6 review (sonnet, rounds 1–2, Low): Preview on an old dock answer replaces Import content without asking; the MX.6 canary checks bestiary names only (other created kinds not scanned).
- QF.77–80 reviews (sonnet, Low): read-only footer 'same' also shows when fill keys match no writable field; moved/noWriter/same footers have no test; QF.78 heuristic is English-only and still misses 'Name the bandit', 'I need a description'; stripMarkdown turns a line-start '+ 5 gold' or '* note' into a bullet, breaks links with ')' in the URL; QF.80: `keepDock` keeps the old session's Dock line until the next reread; both co-DM views refetch on one dock answer; no test that `dockSpend` resets with the session or excludes quick responses.

- MX.A (fable, 2026-11-30): a dock-drafted quest defaults to visible; the Claude edge tab touches the docked panel border; the compact Fill list shows ~3 rows at 768 px; the guide omits Stop, Retry and resizing; no screenshot of a confirm over the dock; a bare ``` fence hides a legitimate Insert; "Set Jake up to lose health" is refused; the system prompt is ~5k tokens with no cache marker when no context block is sent; the other library forms (skills, titles, regions, shops, notes) report no page context.

## Final review (M11.5)

Whole-repo review by a model other than the builder's, at the head of
`wip/M11.5` (main plus M11.4). Lenses: all four above at once, plus the
install and first-session path a GM follows from `docs/GM-GUIDE.md`.
Findings already in the Backlog are not repeated; M11.5 triages the Backlog
itself: each Low is fixed, or kept and summarised by area in `docs/DONE.md`
under "Known gaps" (the Backlog lines stay as the detail).

2026-10-25 · fable at 480d613a: 0 High, 0 Medium, 7 Low (5 Low, 2 guesses).
Fixed: the hub logs an engine error inside a command. Kept, in `DONE.md`:
the rest. The Backlog was kept whole (no Low affects play at the table).
- MT.4 (sonnet review, Low): players' Credits history follows the shared 300-entry ledger, so old rows can drop with no "older entries not shown" note; rows carry no date; a missing counterparty shows its raw id; projection tests lack trade/loot rows.
- MC.1 (sonnet review round 2, Low): the status route decrypts the key on every call (on macOS the keychain may prompt more than once); the no-encryption hint names Linux keyrings on every OS; a very small test call shows "$0.000"; spend is kept in memory only (a restart starts it at 0).
- QF.27 (sonnet review, Low): [Answer]'s inline scroll-margin is never cleared and the banner stack is found by its test id; QF.28 nit: "2 MB" is hard-coded in portraits.ts and derived in store.ts.
- MC.3 (sonnet review rounds 1–2, Low): a shop ware whose item is missing is dropped from the Shops window without a hint; removing a shop leaves its open offers (cancel by hand); `saleOpen` matches by item, so an unrelated open GM trade of that item also disables Sell; Cancel/Remove status replaces the "Offered" line.
- MC.4 (sonnet review round 2, Low): loading screens to end are matched by text and position, so a same-text pinned broadcast the GM sends by hand in that window (or after a rejected loading broadcast) could be taken down instead; leaving the console mid-generation leaves its banner for the GM to remove in Live banners.
- (QF.31 reviews) Listening panel: a second idle GM window goes stale (no poll); a mic-on restart can still catch a poll as the server closes; "Loading the speech model…" could stick if `ready` arrives with `available` false; the Stop timeout handle is not stored; `misses` never resets; panel wiring has no component test (pure rule only).
- MC.7 (sonnet review round 2, Low): the `logged` filter for drafting with no session matches every outside-session entry; Confirm can double-log if the draft delete fails; the contest practice dedupe remembers only the last pair; the ±2-minute app-action window drops drafts silently; MC.7's two screenshots are byte-identical (the queue now holds the drafts, so both show one view).
- MC.8 (sonnet review round 1, Low): dismissal is keyed on the model's title, so a reworded idea can return; the dismiss e2e never asks again; the pace setting is client-only and not persisted.
- MC.9 (sonnet review rounds 1–2, Low): Take notes sends the whole unread transcript with no line cap (re-sent after an empty reply, paid per click); the summary can ignore unread lines when the catch-up returns nothing, without telling the GM; `safeNotes` drops the whole notes section silently (no `onError`) and the JSON export still embeds the raw value; the `SESSION_REPORT_FORMAT` comment now sits above `safeNotes`; empty strings pass the notes schema; no test that catch-up notes survive a failed summary; the notes panel is a plain `<details>`, not a System window; buttons stay enabled with no API key.
- MC.10 (sonnet review rounds 1–2, Low): looks run only while the GM console is open (D251; a minimised console throttles the timer); a failed strong call after a read look consumes the lines; the 409 test races a 30 ms wait against a 100 ms fake delay; no test of the automatic tick, the per-tick reload after a campaign switch, or the no-key path (its note repeats every tick); drafts are not rule-checked until Import; `seen` grows without bound and a dismissed destination cannot be undone; the panel does not show a taken mark yet.
- QF.32 (sonnet review rounds 1–2, Low): `killTree` does not wait for SIGSTOP to take effect before walking the tree, has no pid-reuse guard (start time), and `holders` compares raw readlink text (no realpath); on non-Linux only the main process is killed. CI is Linux; a miss fails `holders` loudly rather than racing cleanup.
- MC.A (fable review round 1, Low): `PUT /api/gm/ai/key` takes the key in a request body (D226; the desktop console is on 127.0.0.1, but a `/gm#key=` console on another LAN machine would send it in cleartext; restrict to loopback or reword MC.1); the "listening" mark has no audio-idle timeout if a browser-tab GM console crashes; spend resets at End session, so a summary after End session counts in a fresh bucket; the summary targets the last session, so starting the next one first summarises an empty session (guide now says so); the MC.A gm summary screenshot is mostly empty frames; the player-frame leak check is three substrings.
- MC.A (fable review round 2, Low): the Co-DM panel's spend poll never stops after the key is removed (and does not start when a key is saved after the console opened); a poll in flight as a generation reply lands can show a value one call short for one tick.
- MU.4 review 2026-10-30 (sonnet rounds 1–2, Low): effects text does not take the lower-rarity fallback casting does (D270), so an upgraded spell with no new entry shows its cost but no effects; a cost without the Spell box stores no "spell" tag chip (D269 allows it, `isSpell` counts it); the library list shows the full pool name ("15 Mana Points (MP)") where players see "15 MP"; a removed pool shows its raw id; "No cost" with an amount typed asks for a pool; Spell tag case/order rewritten on edit; content-pack pools checked only at apply time; stale line numbers in GM-OVERRIDES.
- MU.5 review 2026-10-30 (sonnet rounds 1–2, Low): the cast toast sits partly under the skill dialog at 390×844; a refusal for a removed pool names its raw id; the change-log row lacks the cast's amount; `source: 'gm'` for any non-player actor; two phones casting at once rely on the server's re-check.
- MU.6 review 2026-10-30 (sonnet rounds 1–2, Low): reference search splits on ASCII only and ranks name hits then file order (no exact/prefix or tag weight); the CSV reader accepts an unterminated quote and ragged rows silently; the list menu is empty until the first reply; no paging past 60 rows; grade notes like "Epic in Bk1; Ancient by Bk8" clutter the meta line; the god word list also drops harmless rows ("Blessed …").
- QF.37 review 2026-10-30 (sonnet round 2, Low): the 12 px floor only applies to a row under ~387 px and is untested; under ~355 px "character" would overlap its neighbour (no narrow-panel case); custom quick-response labels with a long word are unchecked; the 1920×1080 shot is near-identical to 1366.
- QF.46 review 2026-10-31 (sonnet rounds 1–2, Low): the award line names the typed amount, not what each got after a target grade or level cap; a table-wide award lists every name where the broadcast line says "everyone"; a scheduled broadcast keeps When and the day (deliberate, M4.7), so the next send can go out scheduled; the QF.46 screenshots are plain page captures.
- QF.47 review 2026-10-31 (sonnet round 1, Low): an unshared roll still shows the player that a contest on their stat happened (by design, D286); the Encounter "Players see" field clips "Jake · Strength" at 1366×768.
- QF.48 review 2026-10-31 (sonnet round 1, Low): the co-DM treats any practice entry tagged `cast` as logged, and players may tag their own entries `cast` (tighter: the `skill.cast` event id); a pre-QF.48 log's open prompt still takes an answer after its session (legacy, by design); PracticePanel's session-end close has only e2e cover.
