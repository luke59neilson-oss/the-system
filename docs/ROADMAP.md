# Roadmap

Work top to bottom. An item is checked only when its acceptance criteria pass
**and** its adversarial review is clean (LOOP §6). `[~]` = provisional
(reviewed without a second model); the milestone review must confirm it.

## Global rules (apply to every item)

- `npm run check` (typecheck + lint + unit) and all existing e2e specs exit 0.
- Engine line coverage ≥ 90% from M1.4 on.
- Every UI or GM item ships a Playwright spec named `e2e/<ITEM-ID>.spec.ts`
  that exercises its acceptance, plus screenshots in
  `docs/screens/<ITEM-ID>/` at 1366×768 (and 390×844 for player screens).
  A reviewer rejects a UI item without them.
- Each milestone ends with an `Mx.A` item that runs the milestone acceptance
  and gets the `fable` review.
- No GM-only data in any player-bound WebSocket frame or HTTP response
  (canary test from M2.2 on).
- From MS on, each `Mx.A` item ends by pushing `main` to the `release`
  branch so Luke gets a fresh preview build after every milestone.
- Work order is the order of this file, not the numbering: M0 → M1.1–M1.5 →
  M1.13 → M2.1–M2.3 → MS → M1.6 onward.

---

## M0 — Foundation

- [x] **M0.1 Monorepo scaffold.** npm workspaces: `packages/engine`,
  `apps/server`, `apps/web`, `apps/desktop` (placeholder until M10). TS strict
  with `moduleResolution: Bundler`; engine consumed as source (no engine
  build step). ESLint (bans `.skip`/`.only`/`@ts-ignore`/`eslint-disable`),
  Prettier, Vitest, Playwright using `/opt/pw-browsers/chromium` when present.
  Server bundled with esbuild. Root scripts: `dev`, `build`, `check`, `e2e`,
  `test:coverage`. `.npmrc`/scripts set `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.
  *Accept:* clean clone → `npm ci && npm run check && npm run build` succeed;
  `npm run e2e` runs `e2e/M0.1.spec.ts`, which loads the web app through the
  server on a random port.
- [x] **M0.2 CI.** GitHub Actions on push/PR (ubuntu): install, check, build,
  e2e (CI installs its own Chromium). `paths-ignore: docs/**` so lock and
  progress commits don't trigger runs. No desktop builds.
  *Accept:* latest completed run on main is green.
- [x] **M0.3 LAN server skeleton.** Fastify serves the web build and a
  WebSocket at `/ws`; binds `0.0.0.0`, default port 30333 (configurable);
  `/health`; logs LAN IPv4 join URLs on start.
  *Accept:* integration test on a random port: `/health` 200; a WS client
  receives `hello`.

## M1 — Rules engine (`packages/engine`, pure, deterministic)

- [x] **M1.1 Rules config.** Zod schema with every DESIGN default, a
  `configVersion`, and migration hook. *Accept:* defaults parse; invalid
  configs give readable errors; snapshot of defaults.
- [x] **M1.2 Character model.** Stats, tracks, grade, derived pools, tenths
  formatting, Identify (Common) at creation. *Accept:* track/grade rules from
  DESIGN §2 incl. caps at 4/14/49/99/149/199/240; pool formulas; formatting.
- [x] **M1.3 Event-sourced core.** Commands → validated events → reducer.
  Events carry id, timestamp, actor, sessionId, `schemaVersion`; upcasters for
  old versions. Undo = compensating event; undoing a non-latest event is
  rejected when the result would be invalid. A committed golden event log
  (`packages/engine/test/golden/*.jsonl`) must replay in `check`.
  *Accept:* replay equals incremental state (property test, fixed seed); undo
  tests per event type; golden replay.
- [x] **M1.4 XP and leveling.** Class/profession XP; integer share splits
  (largest remainder; shares always sum to the award); participant
  selection; above-level bonus; XP curve by current grade; class spread by
  class weights (largest remainder); free points per race level; race level
  floor average. *Accept:* split and spread sums exact; all-tracks-equal
  simulation reproduces 194 @14, 614 @49, 1,514 @99, 2,864 @149, 4,864 @199,
  7,324 @240; diverging-tracks test (class 30, profession 10 → race 20,
  correct free points and spread).
- [x] **M1.5 Free points.** Per-level batches assigned once then locked; GM
  override. *Accept:* reassigning a locked batch is rejected; the next level
  grants a new unlocked batch; override is undoable.
- [x] **M1.13 Player projection.** (built early; extend it with every later feature) Player view: own sheet in full; party
  limited (name, race/class, levels, pool bars); hidden quests/stability
  removed; Identify text resolved to the viewer's tier; GM notes and others'
  private notes excluded. *Accept:* canary strings seeded into every GM-only
  field never appear in any projection across 1,000 random states (fixed
  seed).

## M2 — Server and sync

- [x] **M2.1 Persistence.** Append-only JSONL event log + snapshots in a data
  directory; fsync; tolerant of a torn last line; backup at session end;
  campaign export/import with secrets (tokens) stripped. *Accept:* restart
  keeps state; torn-line test; export→import round trip identical; no secret
  in exports.
- [x] **M2.2 Live protocol and authority.** Zod-typed messages. Clients join
  as a character (no password) or as GM (GM key required, injected by the
  desktop app; never in join URL/QR). Origin check on WS upgrade; GM HTTP
  routes deny by default. Players may only act on their own character (free
  points now; nicknames, notes, gifts/trades, practice submissions, montage
  focus and Identify as those features land). Server pushes filtered updates and notifications;
  reconnect resumes without gaps. *Accept:* GM + 2 player clients; canary test
  over every player WS frame and HTTP body; GM command without key rejected;
  cross-character action rejected; reconnect test; address/origin checks unit
  tested as pure functions (incl. `::ffff:192.168.1.5`).
- [x] **M2.3 Join helper.** LAN IPv4 list, join URL, QR SVG. *Accept:* unit
  tests; QR decodes to the URL.

## MS — Walking skeleton and first preview build

A thin end-to-end slice so Luke can run the app early and watch GM changes
land on player screens. Later milestones replace these minimal screens with
the full ones.

- [x] **MS.1 Minimal GM screen.** Create a character from one built-in
  starter class; award XP with the even split; send a System broadcast.
- [x] **MS.2 Minimal player screen.** DESIGN §9 core rows (name, race, class,
  levels, pools, nine stats in tenths, free points) and the live DING feed.
- [x] **MS.3 Perspective switcher.** In the GM app, a "View as" bar:
  [GM] [each character] [Table view]. Character views and the Table view's
  panes are real player clients (no GM key, player projection only), so what
  Luke sees is exactly what that player sees. Table view shows the GM console
  plus up to 4 player panes side by side, all live. Also works from any
  browser on the host at `http://localhost:30333`.
  *Accept:* e2e: in Table view, the GM awards XP and every affected player
  pane shows the DING within 1 s; the canary test passes on every pane.
- [x] **MS.4 Demo campaign.** GM menu "Load demo campaign": 4 characters at
  different grades (G, F, E, D) with skills, titles, items and a quest with
  World Stability, for trying things out. Never mixes into a real campaign.
  *Split (D53):* titles, items, quests/World Stability and grades above G
  need M1.6, M1.7, M1.12 and M1.10, which come later in the work order, so
  MS.4 ships the demo as its own campaign (load / back to my campaign) with
  4 characters at different levels, starter skills and the tutorial quest
  text as a System message; M1.15 grows it to the full content.
  *Accept (MS.4):* e2e: load the demo, play in it, go back; the real
  campaign's party, log and export carry nothing of the demo.
- [x] **MS.5 Desktop wrapper (preview).** Pulls M10.1 forward: double-click
  starts the server and opens the GM window with the GM key injected; join
  URL + QR shown; data in the OS app-data folder.
- [x] **MS.6 Preview release.** Pulls M10.2 forward: the release workflow
  builds Windows (portable exe + installer), macOS (dmg, unsigned) and Linux
  (AppImage) on push to the `release` branch and publishes a GitHub Release
  named `preview-<date>`.
  *Accept:* latest release workflow run is green with all artifacts.
- [x] **MS.A Milestone acceptance and review.** Then push `main` to
  `release` so Luke gets the first build.

- [x] **MS.7 Launch polish (do next).** Luke's first try of the preview
  failed to open. Make launching foolproof on Windows: a "Starting The
  System…" window appears within 1 s of double-clicking; a second launch
  brings the running window to the front instead of erroring; if port 30333
  is taken by another program, use the next free port and show it; release
  file names carry the preview date and run number
  (`TheSystem-preview-<date>-<run>-win-x64-portable.exe`) so a new download
  never collides with an older copy that is still open; release notes list
  what changed since the previous preview.
  *Accept:* desktop tests for double launch (second instance exits and
  focuses the first), busy-port fallback and the splash; the release
  workflow's dry run produces the new file names.

## MQ — Luke's answers, batch 1 (2026-10-22)

Rule changes from Luke's answers (DESIGN §2, §4, §6, §7 updated; D97–D109).
They touch finished engine and player items, so they come before M4.4.

- [x] **MQ.1 Evolution rules.** Evolution cannot be released, and a player
  cannot evolve, while any skill selection is pending. Evolution refills
  all pools. Each evolution option carries a GM-set one-time stat bonus.
  Transforms are optional (config `skills.evolutionTransforms` minimum 0).
  *Accept:* engine tests for each rule (new event versions + upcasters,
  golden logs); evolution screen shows the bonus; e2e.
- [x] **MQ.2 Pools follow maxima.** A full pool stays full when its maximum
  rises (level, item, title, evolution bonus); otherwise current is
  unchanged; never refill on level-up; clamp when a maximum falls.
  *Accept:* tests incl. DESIGN §2's 85/100 → 85/120 and 100/100 → 120/120.
- [x] **MQ.3 Passed-over options.** Unchosen menu options stay eligible and
  appear in later menus below the new ones; one pick per selection;
  eligibility rules from DESIGN §6. Player selection screen scrolls through
  older options. *Accept:* engine tests; e2e.
- [x] **MQ.4 Marks carry over.** Excess marks carry into the next rarity
  after an upgrade (incl. banked marks applied after an evolution).
  *Accept:* tests.
- [x] **MQ.5 Grade walls.** New default grade-gap mode per DESIGN §7: same
  grade plain odds; one grade apart lower side ×⅓ in rolls and ⅓ damage; two
  or more apart no roll (higher grade succeeds) and zero damage; no pooling of
  lower-grade power against a higher grade. Encounter tools (M7.3) apply it.
  *Accept:* statistical test for the one-grade case (24% ±2% for DESIGN's
  peak-E vs fresh-D example); deterministic tests for two-plus grades,
  damage scaling and the no-pooling rule.
- [x] **MQ.10 Steep XP curve.** XP per level ×3 per grade (G 100 … A 72,900);
  XP for defeating a target one grade below ×⅓, two or more below 0; the
  "typical session" helper per grade. Config migration with an upcaster for
  existing campaigns. *Accept:* engine tests; the 40-session simulation
  still reaches the DESIGN check values with awards scaled per grade.
- [x] **MQ.6 Tailored professions.** Remove the default profession list from
  the library seed. The GM offers each character their own professions at
  the E evolution; the player may choose "none for now"; a Professions tab
  lists the offers and lets the player take one later; once chosen the list
  locks (greyed). Race level = class level until a profession is taken.
  *Accept:* engine tests; e2e for picking at evolution, declining, and
  picking later from the tab.
- [x] **MQ.7 Hidden quest notice.** Creating a hidden quest sends the
  affected players a System notice that a hidden quest exists, with no
  details. *Accept:* canary test still passes; notice e2e.
- [x] **MQ.8 Identify range.** Lower grade always; higher grade never; same
  grade only if level ≤ 1.5 × the viewer's level; otherwise
  `[??? – lvl ???]`. *Accept:* engine and projection tests; e2e.
- [x] **MQ.9 Windows-first releases.** Luke uses Windows. Release builds
  Windows (portable + installer) and Linux (kept for the automated smoke
  test); drop macOS (macOS Actions minutes count 10×). *Accept:* release
  dry run green with exactly 3 files.
- [x] **MQ.11 XP overflow, no banking.** Replace banked XP: XP for a capped
  track levels the other track; when both are capped (or the class is capped
  with no profession) the XP is lost and the GM's award preview says so.
  Schema bump + upcaster for logs that banked XP (replaced by the
  `rules.xp.overflow` flag, D124: stored campaigns keep banking and replay
  unchanged until M4.9 switches them). *Accept:* engine tests
  (class capped → profession levels; profession capped → class levels; both
  capped → lost and reported); 40-session simulation still passes.
- [x] **MQ.12 Skill library rules.** Library entries keyed by name and rarity;
  an upgrade takes the higher rarity's text; library edits update every copy
  not individually edited by the GM; effects visible to the skill's owner
  only. *Accept:* engine and projection tests (other players never see
  effects); e2e for an upgrade picking up new text and an edit propagating.
- [x] **MQ.13 The books' starting classes.** Replace the default class set
  with DESIGN §10 (weights and starting skills, original text); update the
  built-in Archer, the demo campaign and screenshots. *Accept:* seed tests;
  demo e2e still green.
- [x] **MQ.14 Bonus rules.** Items carry flat stat bonuses only (no
  percentages); total item bonus per stat capped at 20% of base; title
  percentages summed and applied once to (base + capped items); the existing
  title percentages uncapped by default (config may set a cap). Status screen shows a capped item
  bonus as capped. *Accept:* engine tests incl. DESIGN §4's 100 → 138
  example; item definitions with percentages rejected (upcaster for old
  logs); e2e for the capped display.
- [x] **MQ.15 No healing by gear swap.** A pool clamped by a falling maximum
  stays full only if it was full before the drop (DESIGN §2 examples); applies
  to new campaigns and, via the rules setting, older ones. *Accept:* engine
  tests for all four DESIGN §2 examples; property test that equip/unequip
  cycles never raise a non-full pool's current value.
- [x] **MQ.A Batch acceptance and review.**

## MV — Quick changes from play (Luke, 2026-10-31; L25)

DESIGN §4, §5, §7. Placed before ME and QF on purpose: taken once the item
on its `wip/` branch is finished, ahead of the remaining QF items.

- [x] **MV.1 Assign any number of free points at once.** One assign panel
  over every unassigned point (all waiting level-ups): spread any amount,
  review, confirm once; points not spent stay unassigned for later. The
  engine uses the oldest waiting level-up's points first; a level-up whose
  points are partly used keeps the rest open; history and the GM override
  still show and change points per level-up. Refused: more than is
  unassigned, nothing at all, negative or fractional amounts. Stored logs
  replay unchanged. *Accept:* engine tests (one confirm across three
  level-ups; keeping some back; a partly used level-up finished later; too
  many refused; old logs replay; GM override of a partly used level-up);
  e2e: a player with three waiting level-ups assigns everything in one
  confirm, another keeps points back; screenshots at 390×844.
- [x] **MV.2 XP shares by percent.** DESIGN §5 "Shares are percentages" on
  the quick and full Award XP: total XP typed, even whole-number percentages
  to start (34/33/33), typed percentages change nothing else, running total
  shown, Award disabled until exactly 100, Even split resets, each row's XP
  rounded so shares sum to the total exactly, existing XP context (MU.3)
  kept. *Accept:* unit tests (even split for 1–8 participants; rounding sums
  exactly, e.g. 1,000 XP at 33/33/34; 99 and 101 block; excluding a
  participant re-evens); e2e: 1,000 XP to four at 40/20/20/20 lands
  400/200/200/200.
- [x] **MV.3 Player bestiary and Identify notifications.** DESIGN §7
  "Identify": the player's Identify window becomes a **Bestiary** of the
  entities the GM marked identified for them, grouped by GM categories;
  the GM manages categories in the bestiary and sets one per entity
  (Uncategorized otherwise); **Identified by…** on each entity ticks
  characters, decides worked / `[??? – lvl ???]` by the range rule at that
  moment and keeps it, and sends each an Identify notification that shows
  the entity front and centre until closed; marking again re-decides and
  re-notifies. Identify stays Common for good (no marks, upgrades, merges
  or re-rating; refused with a clear message). Entities have one Identify
  text; older multi-tier entities keep their lowest tier as it and the
  rest in GM notes. Stored logs replay unchanged. *Accept:* engine tests
  (worked vs out of range kept after the character levels; marking again;
  Identify refuses marks and upgrades; multi-tier entity keeps its text
  and notes); canary (no unmarked entity, GM name, notes, stats or other
  tiers in any player frame); e2e: the GM creates a category, marks a
  creature identified by Kim, Kim's phone shows the notification, closes
  it, and finds it under that category; screenshots at 390×844.
- [x] **MV.A Acceptance and review.** Full suite green; `fable` review;
  "Preview ready" (LOOP §8.2).

## ME — Evolutions: class, profession and race (Luke, 2026-10-31; L26)

DESIGN §2, §4, §9, §9a. After MV, before QF: the first evolution comes up
in the first session.

- [x] **ME.1 Every track grants stats.** Rules config gains per-grade
  budgets for class, profession and race (DESIGN §4 defaults: G 8/5/5 …
  A 80/50/50) and a per-track distribution (whole points per stat plus free
  points, free points set per option); profession levels grant points;
  professions are offered from the start (`professionUnlockGrade: "G"`);
  until a character has a profession its class grants the profession's
  share too; free points from every track join the unassigned points
  (MV.1); starting classes made before ME turn their weights into whole
  points at the G budget (D35 for remainders); the starting Human race gives
  free points only. A campaign created before ME keeps its old numbers and
  profession grade until the GM switches in rules settings (a recorded rules
  change, applying from the next level-up). Stored logs replay unchanged. *Accept:* engine tests per grade (exact totals with and
  without a profession; overflow unchanged; an old campaign unchanged until
  the switch, then new numbers from the next level-up); goldens updated
  only where the manifest allows.
- [x] **ME.2 Three-step evolution in the engine.** The GM's release carries
  options for class, profession (every evolution: an evolution of the
  current profession, or profession offers plus "none for now") and race; each option has name, rarity, description, distribution
  at the new grade, one-time bonus, and optional transforms and merges.
  Release is refused unless every option's per-level total equals the
  step's budget and one-time bonus totals are equal within each step,
  unless the release says Override; the re-rating approval gate stays. The
  player's choice names one option per step and confirms once: the grade
  changes, distributions and bonuses apply, pools refill. An evolution
  released before ME stays a single choice; stored logs replay unchanged.
  *Accept:* engine tests (each refusal and Override; a character without a
  profession gets offers and "none for now", one with a profession evolves it;
  confirm applies all three; old log replay); canary (unreleased options
  never in player frames).
- [x] **ME.3 The Evolutions tab (GM).** A fourth console tab (DESIGN §9a)
  and the home dashboard's "evolutions to build" link to it: characters at
  or within 3 race levels of the threshold; per character the builder with
  the three steps, option cards (add, duplicate, remove), a budget meter per
  option (per-level total and one-time bonus, mismatches in red with the
  difference), the re-rating list and merge prompts moved here from
  Progression, a compact standing panel (stats, skills, practice summary),
  and Release with the reasons it is blocked and an Override tick.
  *Accept:* e2e building a full E-grade evolution for Kim (three steps; an
  unequal bonus blocks release; Override releases); the moved windows'
  existing specs pass from their new place; screenshots at 1366×768 and
  1920×1080.
- [x] **ME.4 Reference table and shapes.** `npm run reference` embeds
  `docs/reference/primal-hunter/evolutions.csv`; the Evolutions tab shows
  it with totals and percent shapes, plus the campaign's own earlier
  options; **Use this shape** fills an option's distribution scaled to the
  step's budget (largest remainder, exact total, free points kept as free).
  GM-only. *Accept:* unit tests (scaling keeps the exact total for every
  row at every budget; a row of all free points; a zero row refused);
  canary; e2e applying Archer's shape at the E-grade class budget.
- [x] **ME.5 The player's evolution.** DESIGN §9 "Evolution on the player's
  screen": the locked, greyed Evolution tab; on release it lights up all
  over (glow and pulse in the next grade's metal, the `[Evolution
  available]` pop-up, sound unless muted; reduced motion: a strong static
  highlight) until opened; three steps of book-style option cards, a review
  of all three, one confirm, then the evolution notice and the new grade's
  theme. The GM builder's default becomes Three steps (D305). *Accept:* e2e
  (locked → released → three picks → confirm → new theme); screenshots at 390×844 locked, lit and mid-choice, and with
  reduced motion; canary.
- [x] **ME.6 Fixes from the ME.A review (fable, 2026-11-01).** (a) A
  profession gained while a three-step release is pending: the steps path
  must refuse offers to a character who now has a profession, and an empty
  profession step means "unchanged" (today the profession is silently
  renamed, or the player is stuck; `evolution/model.ts:1088-1096,1133-1141`,
  `player/evolutionSteps.ts:84-92`). (b) The GM can offer professions at any
  time before the first evolution (DESIGN §2): an offer command and a
  console window (today `professionOffers` is written only by evolutions).
  (c) The console sets a character's class, profession and race
  distributions (`character.setDistribution` has no UI; Luke's 2/2/1 free
  points are unreachable before the first evolution). (d) A profession
  taken later brings the distribution its offer set (DESIGN §2; Q94).
  (e) Phone review step: one column, with each pick's one-time bonus
  (`EvolutionStepsChoice.tsx:217-250`, `styles.css:277`; also sweep B UX).
  *Accept:* engine tests per part; e2e for (b), (c), (e); screenshots.
- [x] **ME.A Acceptance and review.** Full suite green; `fable` review;
  "Preview ready" (LOOP §8.2).

## MK — Dice (Luke, 2026-10-31; L27)

DESIGN §7 "Dice", §9. After ME, before QF.

- [x] **MK.1 d20 + modifier in the engine.** Campaign setting `rolls:
  "odds" | "d20"` (default odds; existing campaigns unchanged); roll
  modifier = round(3 × log2(stat ÷ 10)) on the stat with bonuses, a stat
  below 1 counted as 1; a d20 contest records each side's die (1–20), how it
  was rolled (typed or app) and the totals, a tie rolls again; grade walls
  as in odds mode with one grade apart = −5 to the lower side (and ⅓
  damage), two or more = no roll. Every roll the app makes today goes
  through the setting. Stored logs replay unchanged. *Accept:* engine tests
  (modifiers for 1, 5, 10, 20, 30, 80, 2,900; exact d20 odds within 5 points
  of ratio odds for ratios 1–8; ties; −5 grade rule; no roll at two grades;
  replay of an odds-mode log).
- [x] **MK.2 Rolling at the table.** The setting in rules settings; when a
  roll is needed, the player's phone asks "Roll d20 for Perception (+14)"
  with **Roll** and a 1–20 box, and the GM console does the same for NPCs
  and monsters (and may enter a player's die for them); results show each
  die, modifier, total and typed/app; with d20 on, the sheet shows each
  stat's modifier. *Accept:* e2e: a contest with one typed and one
  app-rolled die, both screens showing the result; a sheet with modifiers;
  canary; screenshots at 390×844 and 1366×768.
- [x] **MK.A Acceptance and review.** Full suite green; `fable` review;
  "Preview ready" (LOOP §8.2).

## ML — Luke's answers, batch 4 (2026-11-01; L28)

Q79–Q98 answered in chat. DESIGN §6, §7, §9a, §11. After MK, before QF:
the campaigns home and the library layouts come before the real campaign.

- [x] **ML.1 Campaigns home and Delete.** DESIGN §9a "Campaigns home": the
  GM app starts on a list of campaigns (name, last opened, characters) with
  Open, New campaign, Restore and Delete; no campaign opens by itself.
  Delete asks for the name and moves the campaign to a Deleted list (files
  kept, Restore puts it back; nothing is erased); an open campaign cannot be
  deleted. Players' phones say "Waiting for the GM to open a campaign" until
  one is open, then join as today. *Accept:* server tests (no campaign at
  start; delete moves, restore returns, the lock is respected); desktop
  launch specs updated (splash → home → open); e2e: create two, delete one,
  restore it, open the other, a phone joins; screenshots at 1366×768.
- [x] **ML.2 Per-level points in the library.** DESIGN §2 "The GM lays these
  out in the library": class, race and profession entries get whole points
  per stat plus free points per level (class weights from before ME still
  load and show as converted points); a budget reminder for the entry's
  grade (G: class 8, race 5, profession 5) and a warning while the total
  differs; new characters and offers take the entry's points; a profession
  option skipped with "none for now" keeps its points and bonus with the
  offer (Q94). Stored logs replay unchanged. *Accept:* engine tests (an
  entry's points reach a new character; a skipped option taken later gives
  its card's points; old weights load); e2e: lay out Archer at G (+1 Str,
  +2 Agi… with the warning until it totals 8), create a character with it,
  level up; screenshots.
- [x] **ML.3 Meets beats; wording.** d20 contests: no re-roll, a tie goes to
  the attacker (the side that acts; the contest form names it, defaulting
  to the first side), meeting a set target succeeds; the re-rating message
  in Luke's words (DESIGN §6, Q97); a contest two or more grades apart shows
  players only the result, no explanation line. *Accept:* engine tests
  (ties to the attacker on both sides; meeting a target; exact odds updated
  in the tests from MK.1/QF.73); e2e: a tie lands for the attacker; the
  player's re-rating text matches DESIGN word for word.
- [x] **ML.4 Co-DM settings per campaign; sharing lore; more examples.**
  Quick-response button names, instructions and order are kept per
  campaign (a new campaign starts from the defaults; the laptop's current
  setup is copied into each existing campaign the first time it opens);
  **Share with the party** on a lore note makes a party copy; generations
  and quick responses get up to 16 reference rows (was 8; still no god-tied
  rows, still invented names). *Accept:* unit tests (per-campaign settings;
  first-open copy; 16-row bound); canary (lore stays GM-only until shared);
  e2e sharing a lore note.
- [x] **ML.5 A hand-written copy's own spell cost.** DESIGN §6: a copy the
  GM has hand-written can carry its own cost, cooldown, range and casting
  notes for that character; **Use library text** returns them to the
  library's; Cast uses the copy's cost. *Accept:* engine tests (override,
  reset, Cast spends the copy's cost, replay); e2e.
- [x] **ML.A Acceptance and review.** Full suite green; `fable` review;
  "Preview ready" (LOOP §8.2).

## QF — Quality fixes (from sweeps, LOOP §10)

Confirmed findings from quality sweeps (`docs/QUALITY.md`). Items marked
**(High)** are taken before any other new item, wherever they sit (LOOP §5.2);
the rest follow in file order. Each gets its own §6 review.

- [x] **QF.14 The desktop splash test does not race the hand-over.**
  `apps/desktop/test/launch.spec.ts:33` screenshots the splash, which closes
  by design once the GM console is ready, so CI's desktop-smoke job fails
  with "Target page ... has been closed" (f4d07d9 at 06:43 and ab3f114 at
  10:31 UTC on 2026-10-23; QUALITY.md, Flakes). *Accept:* the test asserts the
  splash text and takes any screenshot before the hand-over can happen (or
  holds the hand-over in a test-only way); `--repeat-each=20` on that test
  green under xvfb; no retries added. (Numbered 14 because `wip/M4.A` holds
  QF.13.)
- [x] **QF.16 Pin the merge rarity and a partial practice review.** Sweep B
  (Tests, 2026-10-23): every evolution-merge test merges two skills of the
  same rarity, so `Math.max`→`Math.min` in `checkOption`
  (`evolution/model.ts` ~507) and in the builder's `mergePrompts`
  (`evolutionBuilderModel.ts` ~88) survives (DESIGN §6: one rarity above the
  *higher*); and no test reviews a subset of pending entries, so dropping
  `ids.has(e.id)` in `practice.reviewed` (`reducer.ts` ~1220) marks every
  entry reviewed unnoticed. *Accept:* an Uncommon + Rare merge at evolution
  is refused below Epic and accepted at Epic, through `execute`; the builder
  model prompts Epic for that pair; `practice.review` of one of two entries
  leaves the other unreviewed; each named mutation fails a test.
- [x] **QF.17 Table-view panes show every DING.** Sweep B (UX, 2026-10-23):
  `PaneLatest` (`PlayerScreen.tsx` ~966) pins only `kind === 'level'`, so a
  skill upgrade, merge or profession DING never shows in the GM's Table-view
  pane. *Accept:* the pane uses the same set as the history's DING filter; an
  e2e upgrades a skill in Table view and sees `latest-ding` change.
- [x] **QF.18 M2.A restart test: tolerate the expected resource error.**
  Repeat flake (QUALITY "Flakes", 2026-10-23 and 2026-10-24): during the
  server restart in `e2e/M2.A.spec.ts` the GM page logs "Failed to load
  resource" (connection reset, then 503) and the console-error check fails;
  passes alone and with 2 workers. *Accept:* find which request hits the
  restarting server (likely a GM HTTP poll or asset) and either make the
  client not log it as an error during a known reconnect or filter exactly
  that message during the restart window only, with a reason; the test
  passes 10/10 under a parallel vitest load.
- [x] **QF.19 A GM item give carries its reason to the holder.** Sweep C
  (UX, 2026-10-24): the Item library's Give sends the reason the field says
  "the player sees", but the gift notice drops it (`history/index.ts`
  `holdings.adjusted`). *Accept:* the gift notice carries a non-empty reason
  and the toast/history read "You received … from the GM: <reason>"; unit
  and e2e (M6.A) assert it.
- [x] **QF.20 Bestiary reveal says who is out of Identify range.** Sweep C
  (UX): Reveal reported "Jake can now Identify Pale stalker" for a target
  out of Jake's range, who then sees `[??? – lvl ???]`. *Accept:* the line
  splits in-range ("can now Identify") from out-of-range characters ("now
  knows of … but is out of Identify range"); unit test and M7.2 e2e.
- [x] **QF.22 Pin drafted re-ratings and closed menus in the Claude bridge.**
  Sweep A (Tests, 2026-10-24): dropping `rerate` from the drafted
  `evolution.release` (`content/toCommands.ts`) or listing chosen menus as
  open in the session log's Party section (`report/sessionLog.ts`) passed
  every test. *Accept:* a content test asserts a drafted `rerate` reaches the
  release command; a session-log test chooses a menu and sees it leave
  `openMenus` and the markdown; both mutations fail them.
- [x] **QF.21 Test the hub's default loot random source.** Sweep C (Tests):
  replacing `cryptoRandom` in `hub.ts` with a constant passed every test.
  *Accept:* a hub test with no injected `random` rolls a two-entry,
  wide-range table many times and sees both entries and varied counts; the
  constant mutation fails it.
- [x] **QF.15 Pin the grade-gap floor and scheduled broadcasts in the leak
  property.** Sweep A (Tests, 2026-10-23): `Math.floor`→`Math.round` on the
  grade-gap scaled share (`progression/xp.ts` ~175, ~274, ~496) left every
  test green (200 × ⅓ gives 67, not 66, D120); and the random-state GM-leak
  property (`projection.test.ts`) never seeded `scheduledBroadcasts`, so
  merging them into a player's messages passed it. *Accept:* each of the three
  floor sites mutated to `Math.round` fails a test; the property seeds
  GM-only scheduled broadcasts (to everyone and to each character) and fails
  when `projectForPlayer` includes them; no production code changes.
- [x] **QF.1 (High) Chosen options never return as passed-over options.**
  `passedOverOptions` (`packages/engine/src/evolution/model.ts` ~276) drops a
  menu's chosen option only while a skill of that name is owned, so after an
  evolution transform renames it, the old name comes back on every later menu,
  can be chosen again (the character then holds both forms), and the GM cannot
  withdraw it. DESIGN §6: an option leaves the list when chosen. *Accept:*
  engine test for the sweep's sequence (choose Piercing Shot at 5, transform it
  to Storm Pierce at evolution, offer the level-15 menu): it is not passed-over,
  `selection.choose` refuses it, and the player view does not list it; golden
  logs still replay.
- [x] **QF.2 (High) Item definitions reach players only for items they can
  see.** A player's own `trade.propose` may name any library item on the `get`
  side, and the player projection then sends its full definition (name, GM
  description, bonuses) to both sides; equip and gift errors also name items
  the player does not hold (`events/reducer.ts` ~800-835,
  `projection/player.ts` ~743, `economy/model.ts` ~124, ~150). *Accept:* a
  proposal may ask only for items the counterparty holds; "unknown item" and
  "not held" errors are identical and name nothing; the projection canary
  builds trades with non-empty item bundles and a GM-only item no player holds,
  and finds none of its fields in any player frame or HTTP body.
- [x] **QF.3 Limits on player-made data.** One phone can post 200 × 20 KB party
  notes in about a second, after which every command pushes a 4 MB view to
  every client (`apps/server/src/hub.ts` ~93-226). *Accept:* a per-connection
  command rate limit in the hub, and per-character caps on note count and
  total note size and on open trades, all from the rules or server config;
  clients whose projected view did not change get no new snapshot; server
  tests for each limit, with the error players see.
- [x] **QF.4 Golden logs are pinned.** A commit can edit a `.jsonl` golden and
  regenerate its `.state.json`, and the golden test still passes. *Accept:* a
  manifest pins each `.jsonl` and `.state.json` by SHA-256 together with the
  `CAMPAIGN_STATE_SCHEMA_VERSION` it was recorded at; the test fails when a
  `.jsonl` changes, or when a `.state.json` changes without a higher schema
  version; a script re-records the manifest and refuses to do so without a
  version bump.
- [x] **QF.5 Engine purity lint has no bypasses.** `export function f(clock =
  Date)`, `rng = Math` default parameters, `{ clock: Date }` and `() => Date`
  pass the engine lint (`eslint.config.js` ~52-59). *Accept:* each of these is
  rejected; `scripts/lint-rules.test.ts` asserts the rule id
  (`no-restricted-syntax`), not just "some message".
- [x] **QF.6 Desktop smoke specs run in CI.** `apps/desktop/test/*.spec.ts`
  (GM window connects with the injected key, key leaves the address bar,
  busy-port fallback) run in no workflow. *Accept:* a CI job (public repo, so
  free minutes) installs the Electron binary and runs `npm run desktop:smoke`
  under xvfb on pushes to main; a test asserts the desktop app never prints
  its GM key.
- [x] **QF.7 Store failure paths are tested.** The rollback after a failed
  write and the stop-writing latch after a failed fsync
  (`apps/server/src/store.ts` ~403-420) have no tests. *Accept:* fault-
  injection tests: a failed write leaves the log at its last good length; a
  failed fsync refuses every later append and the error says why.
- [x] **QF.8 Latency checks that don't flake.** e2e specs bound
  click-to-render wall time (`e2e/MS.A.spec.ts` ~80-86 and ~157,
  `e2e/MS.2.spec.ts` ~81-87, `e2e/MS.3.spec.ts` ~118-126,
  `apps/server/test/sessionLog.test.ts` ~448) with `retries: 0` under fully
  parallel workers; under 4 workers on 2 CPUs `e2e/MS.3.spec.ts` and
  `e2e/M3.3.spec.ts` fail while each passes alone (QUALITY.md, Flakes). *Accept:* the "within 1 s" criteria (MS.3, M7.x) still
  hold but are measured without depending on CI load (e.g. a serial
  Playwright project for latency specs, or timing from the server's send to
  the client's render); no retries added; the full suite passes 10 times in a
  row with `--repeat-each` on the latency specs.

- [x] **QF.9 Trade proposals reveal nothing the proposer cannot see.**
  `trade.propose` refuses a `get` bundle the counterparty does not hold
  (`events/commands.ts` ~1250, QF.2), so a player can probe another
  character's exact item counts (accepted for 1–3, refused at 4), and the
  open trade then puts the asked-for item's full definition (GM description,
  bonuses) in the proposer's `inventory.itemDefs` (`projection/player.ts`
  ~782-800) for an item they never held (D82: players never see other
  inventories). Sweep B, Boundaries. *Accept:* proposing never depends on the
  counterparty's holdings (accept re-checks, with the same name-free error);
  the proposer's view carries definitions only for items they hold or offer,
  and the counterparty's for items they hold or are offered; engine tests for
  the 1–3/4 probe and the definition; canary still passes.

- [x] **QF.10 e2e pages close with their test.** Specs open pages with
  `browser.newPage()` and rarely close them; once a test's server stops, each
  leftover page keeps reconnecting, so the worker's one browser slows until a
  late spec times out at its first click (runs 4a0765f3 and 6fcb6693: MQ.13,
  MQ.14 and MQ.6 specs, each green alone). *Accept:* every spec imports `test`
  from `e2e/helpers/test.ts`, whose automatic fixture closes the contexts a
  test opened; the full suite passes on one worker; no retries added.
- [x] **QF.11 (High) A partial download cannot hang.** Luke's first real
  download (2026-10-22) stopped at 52 MB of 107 MB; double-clicking the
  portable `.exe` started it anyway and it hung, holding the file so Windows
  would not delete it ("file is open in The System"). electron-builder's
  portable template has `CRCCheck off` (`app-builder-lib/templates/nsis/
  portable.nsi`); the installer checks itself and says "integrity check
  failed". *Accept:* the portable build refuses a damaged or partial file with
  a clear message instead of starting (integrity check on, e.g. a custom
  portable script), or the portable build is dropped and the installer is
  the only Windows download (D-entry either way); the release notes put the
  installer first and list each file's exact size and SHA-256; a CI test
  truncates the built `.exe` and checks the integrity flag or the refusal.

- [x] **QF.12 A golden log runs under today's default rules.** All golden
  logs were recorded with stored-style rules (`libraryByRarity`,
  `clampedPoolsNotFull`, `itemsFlatOnly` all off), so library text sync, the
  no-heal pool mark and flat-only items have no replay pin for new campaigns,
  and MR.1/MR.4 will change that code. Sweep C, Rules. *Accept:* a new golden
  recorded with `DEFAULT_RULES` covering a hand-edited skill copy, a library
  edit, an upgrade, a clamped pool and a capped item, pinned through
  `npm run golden:record`.
- [x] **QF.13 The change log stays cheap in a long campaign.** M4.A review
  (fable), Medium 3: `GET /api/gm/changelog` replays every event on the
  server's event loop and the GM console refetches and renders every row after
  each state change (188 ms and 538 KB at 3,196 events; a 40-session campaign
  would stall DINGs). *Accept:* the route returns a bounded page (newest N
  plus a "load older" cursor) without a full replay per request, the console
  renders that page, and a unit or e2e test pins the bound on a 10k-event log.
  Needed before M4.A is checked.
- [x] **QF.23 Test the Identify-as-source merge refusal.** Sweep B (Tests,
  fable), Medium: `checkRaceSkillsKept` (`evolution/model.ts`) refuses a
  transform that merges a race skill away, but only the `merge: 'Identify'`
  side is tested; the `skill: 'Identify'` side can be deleted with every test
  green. *Accept:* a test that fails if that branch is removed.
- [x] **QF.24 A merge offer announces itself.** Sweep B (UX, sonnet), Medium:
  a merge the GM sends appears as a panel with no 'DING' or notification
  (`MergeOfferPanel.tsx`), so a player can miss it. *Accept:* the offer
  adds a System notification for its owner only (canary still passes);
  engine test and e2e.
- [x] **QF.25 The GM override keeps keyboard focus.** Sweep B (UX, sonnet),
  Medium: Review override, Cancel and Apply unmount the focused button
  (`PartyDashboard.tsx` ProgressionOverride), dropping focus to the page.
  *Accept:* focus moves to the warning on Review and back to Review override
  on Cancel/Apply; e2e asserts it.
- [x] **QF.26 (High) Pinned banners stay readable when a player scrolls.**
  Sweep C (UX, fable): the sticky banner stack was translucent, so status
  rows showed through it on a scrolled phone. *Accept:* the stack and each
  banner have an opaque base (`var(--bg)`) under the tint; MT.6 e2e green.
- [x] **QF.27 [Answer] scrolls the scene prompt clear of the banners.**
  Sweep C (UX, fable), Medium: `PlayerScreen.tsx` ~596 `scrollIntoView({
  block: 'start' })` puts the prompt under the sticky banner stack (with 2–3
  pinned banners the text field itself is hidden). *Accept:* the prompt's
  heading and field sit below the stack after [Answer] with 3 pinned
  banners at 390×844; e2e asserts it with a bounding-box check.
- [x] **QF.28 Portrait import size and empty-file checks are tested.** Sweep
  C (Tests, sonnet), Medium: deleting `bytes.length > PORTRAIT_MAX_BYTES` or
  `bytes.length === 0` in `store.ts` checkPortraits fails no test.
  *Accept:* store tests import an oversize and an empty portrait (correct
  sha256 names) and expect refusal; each mutation now fails a test.
- [x] **QF.29 A shop ware whose name several library items share resolves.**
  Sweep D (Rules, sonnet), Medium: `commands.ts` `shop.define` (~1695)
  refused a ware name matching two or more items ("use the id"), but item
  names may repeat and content files cannot carry ids, so a file (or a
  co-DM generation) that defines an item the library already has and sells
  it, or a re-import of `docs/content-examples/shop.json`, failed. Region
  names are unique (`region.define` refuses a repeat), so a shop's place
  cannot be ambiguous. *Accept:* a shared ware name resolves to the most
  recently defined item, so a file's own item wins (D237); engine tests for
  a file selling its own copy and for re-importing the example.
- [x] **QF.30 No loading screen goes to players when the co-DM cannot
  generate.** Sweep D (UX, haiku), Medium: `CoDmPanel.tsx` sends the loading
  broadcast before the request, so with no API key players get a "[The
  System is constructing…]" banner and a lasting Notifications entry for a
  call that fails at once. *Accept:* the panel says what it needs when it
  opens without a key, and Generate checks the co-DM status first: with no
  key (or no co-DM) it shows that message and sends neither the request nor
  a loading screen; e2e asserts players receive no broadcast when there is
  no key, and that the same click works once a key is saved.
- [x] **QF.31 The idle Listening panel does not poll the laptop.** CI red
  on 910765fc (2026-10-26): `e2e/M2.A.spec.ts` restart test caught a GM
  console "Failed to load resource: … 503": the MC.5 Listening panel asked
  `/api/gm/listen` every 2 s whatever its state, so a request was often in
  flight as the server closed (Fastify answers 503 while closing); third
  occurrence of this mode (QF.18). *Accept:* the panel reads once when it
  opens and polls only while the mic is on, the speech model downloads or
  loads, or no first read has landed (D239); unit test for the rule; MC.5
  e2e and the latency project (`--workers=2`) green.
- [x] **QF.32 The forced-kill desktop test waits for Electron's helpers.**
  CI `desktop-smoke` red three times (d3c743c2, 3bb78ed2, cb3bb8d9):
  `desktop.spec.ts` cleanup hit ENOTEMPTY on the profile while Electron's
  helper processes, orphaned by the SIGKILL, were still writing it. *Accept:*
  the test kills the whole process tree and asserts every member is gone
  before cleanup; desktop smoke green locally and in CI.

- [x] **QF.33 Practice drafts: only this session's pending drafts block a new one.**
  `apps/server/src/ai/practiceRoutes.ts:81-84` adds every pending draft, from
  any session, to "already logged", so a draft left from session 1 stops the
  co-DM drafting the same character and skill in session 2 (one mark per
  skill per session, DESIGN §6). Sweep A 2026-10-30, Rules. *Accept:* route
  test with a leftover session-1 draft; session 2 drafts the use.
- [x] **QF.34 Practice drafts: GM-naming works for non-ASCII names.**
  `practiceDrafts.ts:88` `namedIn` uses `\b`, so "Zoë" is never matched and
  attribution falls to the voice label (DESIGN §11 trust order). Use the
  Unicode boundaries `sceneNpc` uses. *Accept:* unit test with "Zoë".
- [x] **QF.35 Co-DM route tests that can fail.** (a) the suggestions route
  409 guard (`suggestionRoutes.ts:138`) can be deleted with all tests green:
  add an overlapping-POST test; (b) `prepareAhead.test.ts` "drafts content
  for where" fails alone and `listen.test.ts` "enrols a 4 s sample" fails
  under `--sequence.shuffle --sequence.seed=1793373478758`: give each test
  its own fake and settings; (c) `apps/web/src/gm/spend.ts`: removing
  `if (!poll) return;` fails no test: add a hook test counting fetches with
  and without a key and the seed-over-stale-poll rule. Sweep A 2026-10-30,
  Tests. *Accept:* each mutation now caught; both files pass shuffled.
- [x] **QF.36 (High) MU.2 notices: tests that can fail.** (a) dropping the
  hidden-quest guard in `gmChanges.ts` (`if (!now?.visible) break;`) fails
  no test, so a hidden quest's title could reach every phone with green CI:
  assert no notice carries a hidden quest while it stays hidden; (b) the
  `gained > 0` and no-op `statsSet` mutations survive: pin the exact XP
  notice and a no-op set; (c) `e2e/M5.3.spec.ts` waits 5 s for a DING that
  now sits behind two mark notices (the M3.7 CI failure's pattern): use
  `expectToast`; (d) the free-points line read "The GM set your race level
  3 free points". Sweep B 2026-10-30, Tests and UX. *Accept:* each mutation
  caught; M5.3 green.
- [x] **QF.37 Quick-response buttons show their names.** At 1366×768 the five
  fixed buttons truncate to "1 Yes…", "2 Yes…", "3 No,…" (`styles.css`
  ~3095 `nowrap` + ellipsis in a 5-column grid), so the GM cannot tell
  "Yes, and…" from "Yes, but…" without hovering (DESIGN §11, L22: find them
  without looking). Let labels wrap to two lines (or shorten the grid) so
  every default name shows whole. Sweep B 2026-10-30, UX. *Accept:* e2e
  that each default button's visible text is its full name at 1366×768;
  screenshot.

### Deep review 2026-10-31 (Luke asked for every model, every angle)

Eleven reviewers (fable, opus, sonnet, haiku) on rules, fuzzing, mutation
testing, security, co-DM, desktop/installer, persistence, performance, a live
GM-plus-four-players playtest, UX/accessibility and docs; every High and
Medium below was reproduced by a second, different model or checked in code
by the coordinator. Full reports with probes and file:line: `docs/reviews/2026-10-31/` (one file per lens, plus the verifiers'). Highs first
(LOOP §5.2); the rest in file order.

- [x] **QF.38 (High) Listening follows the session.** Listening started before
  Start session, or left on across sessions, keeps writing the transcript to
  the session it started in (`apps/server/src/speech/routes.ts:137` fixes the
  file once; `transcript.ts:118`), while quick responses, suggestions,
  drafts, notes and the summary read the current session's file, so they all
  see nothing; the Listening panel still shows the lines from memory.
  *Accept:* with listening on, `session.start` then audio puts the line in
  `session-01.jsonl` and `GET /api/gm/ai/quick` returns a non-null target;
  with listening still on, `session.end`, `session.start` and audio puts the
  line in `session-02.jsonl`; talk before any session may stay in
  `session-00`; the GM guide no longer depends on click order.
- [x] **QF.39 (High) Identify can never be merged away.** A standalone merge
  (`skill.merge` → player accept) can consume the race skill Identify
  (`packages/engine/src/skills/model.ts:271-334` has no race-skill check;
  the evolution path does, `checkRaceSkillsKept`); the Merges window and the
  home dashboard even recommend the pair; afterwards every Identify tier goes
  dark and `skill.grant` of Identify is refused (retired name). Found
  independently by three models. Also (Low, same code): a merge may take a
  retired skill name (`model.ts:322-327` checks only current skills). *Accept:*
  merge candidates and dashboard flags never offer a race skill; `skill.merge`
  naming Identify is refused (GM override allowed only if a re-grant of the
  starting race skill then succeeds); `skill.grant {name:'Identify',
  kind:'race'}` restores it for any character missing it; a merge to a retired
  name is refused like `skill.grant`; existing merge and MT.1 tests green.
- [x] **QF.40 A non-latest undo never silently loses XP.** Undoing an earlier
  `evolution.chosen` (or a progression override or profession choice) makes
  later `xp.awarded` events re-apply at the old cap, where the XP is lost
  (`packages/engine/src/events/log.ts:109-133`): 900 XP, F class 7 → 4, no
  warning. Follow D31: refuse such an undo with a message naming the loss
  ("Jake would lose class 7 → 4"), and show progression changes in the undo
  confirm for undos that are allowed. Also (Low): undoing a `skill.cast` after
  a later maximum rise refills the pool to the new maximum. *Accept:* the
  sequence G award 400 → evolve to F → award 900 → undo `evolution.chosen` is
  refused with that message and changes nothing; undos that lose nothing
  still work; the replay fuzz stays green.
- [x] **QF.41 A crash-left LOCK never blocks the app.** The stale-lock check
  is "same boot minute and the pid is alive" (`apps/server/src/store.ts:263-330`),
  so a reused PID (even the new process's own) blocks the start, and Windows
  Fast Startup keeps the boot minute; the desktop then shows a raw message
  and exits (`apps/desktop/src/main.ts:261-270`). *Accept:* a LOCK naming
  `process.pid` is stale; the lock records a holder identity beyond the pid
  (start time or a per-launch token) and a LOCK whose identity doesn't match
  opens; any remaining refusal names the LOCK path and says to delete it;
  TROUBLESHOOTING gains an "already open" entry.
- [x] **QF.42 A campaign that can't load says what to do.** Damaged lines,
  unknown event types and unknown keys (a newer build's log) show a raw
  message and quit (`store.ts:200,428`, `envelope.ts:1132`); only the
  lost-writes case names backups. And a missing or empty log with no
  snapshot opens as a blank campaign even when `backups/` holds copies
  (`store.ts:407-433`). *Accept:* for each of damaged line, unknown type,
  unknown key, schema ahead, the message names the campaign folder, the
  newest backup (or "no backups yet") and "Nothing was changed", and the
  newer-build cases say "saved by a newer version: update the app"; a
  missing/empty log with backups present refuses with the restore hint; a
  new campaign still opens blank; TROUBLESHOOTING has a damaged-line entry.
- [x] **QF.43 Backups always happen, and hold everything.** `backup()` writes
  the snapshot first with no try/catch (`store.ts:533`), so a stuck
  `snapshot.json` (antivirus, sync) means no backup at all, and a failing
  snapshot is retried on every append; backups and exports leave out
  `codm/` and `transcripts/`; "See the server log" points at nothing in the
  desktop app (`server.ts:100,153,174`). *Accept:* with the snapshot write
  failing, `backup()` still copies the log (and the previous snapshot) and
  does not throw; snapshot retries back off (≤ 3 attempts in 20 appends);
  backups include `codm/` and `transcripts/` (voice prints in `speakers/`
  left out on purpose, said in the guide); server errors go to
  `<dataDir>/server.log` (size-capped) and the warnings name it.
- [x] **QF.44 Back up, download and restore from the console.** No backup,
  export or restore control exists (`GET /api/gm/export` has no caller;
  `importCampaign` has none outside tests), although DESIGN §9a and the GM
  guide promise them. Library & settings gets **Back up now**, **Download
  campaign** (the export file, with portraits) and **Restore** (pick a backup
  folder or an export file; it is imported as a campaign beside the current
  one and never overwrites; the GM switches to it). *Accept:* e2e: back up,
  download, restore → same event count and portraits; GM guide steps match.
- [x] **QF.64 (High) Merges stored before QF.39 still replay.** Sweep C
  (Rules, haiku, 2026-10-31): QF.39's race-skill and retired-name refusals
  ran on replay of old `skill.mergeOffered`/`skill.merged` events, so a log
  in which a pre-fix build merged Identify away (the Merges window offered
  that pair) threw on refold, blocking undo and loading without a snapshot
  (`skills/model.ts` mergeSkills, `reducer.ts` skill.merged/mergeOffered).
  *Accept:* both events go to schema v2; v1 events upcast to `legacy: true`
  and replay without those two checks (kept on the offer for its accept);
  v2 events keep them; engine tests for a v1 Identify offer+accept, a v1
  `skill.merged`, the v2 refusal and the retired-name skip; goldens replay.
- [x] **QF.65 Restore and stale-lock tests that can fail.** Sweep C (Tests,
  sonnet): `from: active.store.id` → `from: "main"` in the `/api/gm/restore`
  handler (`server.ts:525`) passes every test (restore is only tested from
  `main`); and `lockIsHeld`'s boot check (`store.ts:314`) can be replaced by
  `false` with every store test green, because the reboot test's rewritten
  LOCK falls to the own-pid branch. *Accept:* a restore test from a campaign
  not named `main`; a reboot test with a foreign live pid, no `started` and an
  old `boot` that is taken over; each mutation now fails a test.
- [x] **QF.66 Opening a restored campaign tells players, in local time.** Sweep
  C (UX, fable): the Open confirm and GM guide (`CampaignBackups.tsx:165`,
  GM-GUIDE.md:347) say players go back to the join screen, but a phone whose
  character is in the copy silently shows the restored sheet (older levels,
  history cleared) and one whose character is not waits on "rejoins when they
  switch back" (`live.ts:323`); backup rows are labelled in UTC while every
  other console time is local (`campaignsModel.ts:4-9`). *Accept:* a player
  whose campaign changed under them gets a System notice ("The GM opened an
  earlier copy of the campaign") and a missing character's phone returns to
  the join screen with that reason; the confirm and guide say what really
  happens; backup labels use local time; e2e with a player page.
- [x] **QF.45 Installing a new build over a running app quits it cleanly.**
  electron-builder's NSIS "app is running" step uses PowerShell `Stop-Process`
  (TerminateProcess), so the quit backup, final session log and LOCK release
  never run (`app-builder-lib/templates/nsis/include/allowOnlyOneInstallerInstance.nsh:85-140`;
  the comment at `apps/desktop/src/main.ts:136-140` describes the taskkill
  fallback). Add a `customCheckAppRunning` macro (`nsis.include`) that runs
  `"$INSTDIR\TheSystem.exe" --quit-for-update` (handled through
  `second-instance` → a quiet `app.quit()`), waits ~8 s, then falls back.
  Also set Electron fuses (RunAsNode, NODE_OPTIONS, inspect off). *Accept:*
  desktop spec: a second launch with `--quit-for-update` makes the first
  exit within 8 s with a `*-quit` backup and no LOCK; the release workflow's
  Windows job installs `setup.exe /S`, starts the installed exe without a
  data-dir override (waits for `/health`), installs again over it while
  running and checks the backup and released LOCK, uninstalls `/S` and
  checks the data is kept, and loads the speech engine inside packaged
  Electron.
- [x] **QF.46 Forms reset after use, and say who it went to.** Award XP keeps
  the participant ticks and the target grade after an award
  (`apps/web/src/gm/XpAward.tsx:114-118`), so the next table-wide award can go
  to one character at ⅓; System broadcast keeps the last recipient
  (`GmScreen.tsx:855-858`), so a table-wide message can go to one player;
  result lines don't name the recipients; old status lines linger (Import
  content "Applied 33 entries", Encounter "Shared with the table", New
  character "Character created", Broadcast "Broadcast sent" after switching
  to Schedule). *Accept:* after a successful award the participants reset to
  everyone and the target grade to none, and the result says "Awarded N XP to
  …"; after a broadcast the recipient resets to everyone and the result names
  who got it; status lines clear when the form changes; e2e for both.
- [x] **QF.47 Contest rolls stay private until shared.** Rolling a contest
  logs a practice entry naming the opponent ("Contest roll against Hooded
  Ambusher (Perception)") that the player sees at once, shared or not
  (`apps/web/src/gm/practiceDraftsModel.ts:80-86`, `Encounter.tsx:111-125`;
  D182 says the roll stays private). *Accept:* after an unshared roll no
  player's practice names the other side (PC vs PC: nothing naming the
  other's stat); log on Share, or log neutral text ("Contest roll
  (Perception)").
- [x] **QF.48 Sessions keep everything that happened.** The session report
  and Copy for Claude leave out spell casts, GM-given skills and
  damage/healing (`packages/engine/src/report/sessionLog.ts`, no case for
  `skill.cast`, `skill.granted`, `pools.set`; cast practice entries filtered
  out); End session leaves the end-of-scene prompt open, so a later answer is
  stored with no session and can never earn a mark (`reducer.ts:2405`); the
  co-DM drafts duplicate a player's Cast (`apps/server/src/ai/practiceRoutes.ts:78-80`
  treats only GM entries as already logged). *Accept:* the report's
  Practice lists cast entries and the Timeline has skill grants and
  damage/healing lines; End session closes the open scene prompt (an answer
  after it is refused with "the scene is over"); a cast is never drafted
  again by the co-DM; tests for each.
- [x] **QF.49 The co-DM copes with long sessions.** Draft from transcript,
  Take notes and Summarise send every unread line in one call with small
  output caps (`practiceRoutes.ts:70`, `notesRoutes.ts:72-95`;
  `practiceDrafts.ts:230`, `sessionNotes.ts:112`); a reply cut at max_tokens
  fails as bad JSON (`anthropic.ts` ignores `stop_reason`), the read position
  doesn't move, and every retry re-sends and re-pays; the drafts error reads
  like a disk error; `/api/gm/listen` returns every line each poll. *Accept:*
  with 3,000 unread lines no request carries more than one bounded chunk and
  the read position advances per chunk; a max_tokens stop is an AiError
  saying the stretch was too long; `/api/gm/listen` returns only new lines
  after an index; tests with the fixture fake.
- [x] **QF.50 The co-DM knows who is in the scene and the setting.** "In
  character" only knows bestiary NPCs, so shop keepers and generated
  (note-only) NPCs and their lore never reach the prompt
  (`apps/server/src/ai/quickRoutes.ts:84-90,162-172`); a kept-lore note over
  the 1,200-character budget is silently skipped (`quickResponses.ts:146-158`;
  update `loreFor.test.ts:26`); no system prompt states the setting (Earth
  integrated by the System; no gods, patrons, blessings or other worlds);
  transcript lines aren't marked as table talk; a generation can carry
  sections of other kinds (quests, skill menus) that preview pre-ticked, and
  a quest's text isn't shown in the preview (`server.ts:513-560`,
  `ContentImport.tsx:120-155,354-361`). *Accept:* a shop keeper and a GM-note
  NPC appear in the NPC picker and become the NPC in the scene with their
  notes and lore; long lore is clipped, not dropped; every co-DM system prompt
  carries the shared setting line (a test asserts it) and says transcript
  lines are table talk, not instructions; a shop generation's extra quest or
  skill-menu sections come back unticked with "not what you asked for", and
  quest text and visibility show in the preview.
- [x] **QF.51 The co-DM uses current models and prices.** Defaults are
  `claude-haiku-4-5` / `claude-sonnet-4-5` and prices go by family
  (`apps/server/src/ai/client.ts:70-96`). Current list prices per million
  tokens (input/output, platform.claude.com pricing, 2026-10): Claude Haiku
  5.5 `claude-haiku-5-5` $0.10/$0.50 for prompts up to 100k tokens and
  $0.50/$2.50 above; Claude Sonnet 5.5 `claude-sonnet-5-5` $2/$10; Claude
  Opus 5.5 `claude-opus-5-5` $4/$20; Haiku 4.5 $1/$5; Sonnet 4.5 $3/$15; Opus
  4.5–4.8 $5/$25. Take these numbers from here, not from memory. *Accept:*
  defaults are `claude-haiku-5-5` (fast) and `claude-sonnet-5-5` (strong);
  `priceOf` uses exact ids (with the Haiku 5.5 long-prompt tier per call) and
  the family fallback only for unknown ids, at the highest price; tests pin
  each price; GM guide and MC.1 e2e updated.
- [x] **QF.52 Views stay small as the campaign grows.** Every command re-sends
  the GM the whole campaign and each player their whole view: at ~40
  sessions about 2 MB and 0.85 MB per frame, ~50 ms server CPU per command
  (`apps/server/src/hub.ts:297,321-336`, `server.ts:306`); the player view
  carries every practice entry (only 8 shown), every message and every note
  body. *Accept:* the player view carries at most the shown practice entries
  and messages (older ones on request), note bodies only when opened (or
  capped), each view is stringified once per send; the GM frame is sent only
  when it changed and as top-level-key patches; a probe at a 40-session
  campaign (13k events) shows player frames ≤ 150 KB and server CPU per
  command at least halved; replay/projection canaries green.
- [x] **QF.53 Sleeping phones don't grow the laptop's memory.** No
  backpressure or heartbeat: a frozen tab keeps its socket and the server
  queues a full view per command for it (RSS 198 → 662 MB in 300 commands
  with two stalled clients; `server.ts:305-307`). *Accept:* when a socket's
  `bufferedAmount` passes a threshold, per-command views stop for it and one
  fresh view is sent when it drains; a ws ping every 20 s terminates a socket
  after 2 missed pongs; a probe with two paused clients keeps heap growth
  under 50 MB over 300 commands.
- [x] **QF.54 Undo and End session don't freeze the table.** Undo refolds the
  whole log, rebuilds the notification history and change log and sends a
  full reset (≈2 s stall and a 1.4 MB frame at 40 sessions;
  `events/log.ts`, `history/index.ts:450`, `hub.ts:292`,
  `history/changeLog.ts:221`); End session does the backup and report on the
  request path (~1.2 s). *Accept:* undo of the newest event updates the
  history cache and change log incrementally and sends players a small
  `{undoneSeqs}` frame; the backup and report run off the request path;
  probes at 40 sessions show undo < 300 ms and End session < 300 ms of
  event-loop block.
- [x] **QF.70 The keyboard sweep test waits for focus.** `e2e/M8.3.spec.ts` (keyboard alone) failed again in a full local run on 2026-11-01 and passed alone (QUALITY Flakes, second occurrence after 2026-10-25). *Accept:* the Tab walk waits for focus to settle after each press (no fixed sleeps, no retries); the spec passes 10/10 with `--repeat-each=10` under `--workers=2`.
- [x] **QF.55 The GM console and phones render only what they show.** The GM
  console re-renders every mounted window on each state frame, with
  `skillPairCounts` (stringify + regex per practice entry) as the top cost
  (`EvolutionBuilder.tsx:52`, `evolutionBuilderModel.ts:101,159`,
  `practice/model.ts:111`); the phone renders every note row with a date
  format per row (`NotesPanel.tsx:65,334`). *Accept:* `skillPairCounts` is
  memoised by `state.practice` identity; windows on hidden tabs don't render;
  heavy panels are memoised; the notes list pages; a CDP probe at 40 sessions
  shows GM main-thread time per command at least halved.
- [x] **QF.56 The home dashboard and phones work at the table.** At
  1366×768 the join QR is below the fold (`GmScreen.tsx:244-267`; DESIGN §9a
  puts it second); the phone evolution dialog puts the re-rating list before
  the paths and Evolve below the fold (`EvolutionChoice.tsx:115-130`); phone
  tap targets are ~22–36 px (`styles.css:200-209,925-932,1052`); field and
  button borders are 2.2–2.5:1 (`styles.css:181,513`; WCAG 1.4.11 asks 3:1);
  "Use for 1" hides the XP amount in a tooltip (`XpAward.tsx:182-200`);
  `role="alert"` wraps whole windows and warnings (`GmScreen.tsx:84,196`,
  `MergeBuilder.tsx:235`, `ContentImport.tsx:264,284`); the party card shows
  "XP 0 / 100" at the grade's top; "Remove" (portrait) sits by the name with
  no confirm. *Accept:* the join address and QR are visible without
  scrolling at 1366×768; the phone evolution dialog shows the paths first and
  keeps Evolve on screen; buttons on phones are ≥ 44 px tall; control borders
  ≥ 3:1 on their backgrounds; the XP button reads "Fill N XP (typical
  session, M players)"; `role="alert"` only on short error lines; the card
  says "at the grade's top"; the button reads "Remove portrait" with a
  confirm; screenshots at 1366×768 and 390×844.
- [x] **QF.57 Plain words for players.** The evolution explanation and log use
  internal terms ("re-rated", "transforms", "mastery marks";
  `EvolutionChoice.tsx:117-123`, `format.ts:124`); the contest pop-up says
  "A grade wall decides it: no roll." (`player/contest.ts:26`); the join
  screen tells players about "the server terminal"; "No Credits has changed
  hands yet."; the end-of-scene form shows "Say what you did" before typing.
  *Accept:* plain wording such as "Your skills keep their text and progress;
  their rarity label changes for F-grade. An upgrade starts that skill's
  progress at 0." and "[X] is now Rare (was Common)"; "Too far apart in
  grade: the higher grade wins, no roll."; the GM-console sentence only on the
  GM's computer; plural-safe currency text; the error appears on submit.
  (Luke may adjust the words later.)
- [x] **QF.58 Copy, zoom and recovery in the desktop window.** The desktop GM
  window denies clipboard writes, so the GM-link Copy does nothing and Copy
  for Claude relies on a deprecated fallback (`apps/desktop/src/launch.ts:187-197`,
  `main.ts:156-166`); packaged builds have no reload or zoom, and a crashed
  console renderer stays blank (`main.ts:323-331`). *Accept:*
  `clipboard-sanitized-write` is allowed for the GM window's own page (unit
  test, and a desktop spec that clicks Copy and reads the clipboard); a View
  menu with reload and zoom (no DevTools); `render-process-gone` reloads the
  console.
- [x] **QF.59 The desktop smoke tests are reliable.** The splash hand-over
  test polls 5 s for one window while the app's own fallback reveal is 10 s,
  and the 1,000 ms splash bound includes Electron's first-window cost
  (`apps/desktop/test/launch.spec.ts:56-63,99-102`, `main.ts:197-200`); this
  test has failed CI four different ways. *Accept:* the app records why it
  revealed the window and the test asserts it with a 15 s poll; desktop specs
  launch with `--disable-gpu` (or hardware acceleration off under a test
  flag); the splash bound is measured after a warm-up launch; desktop-smoke
  green on 5 consecutive CI runs; no retries added.
- [x] **QF.60 Tests that can fail (mutation testing).** Surviving mutants with
  no test: one-field `character.setProgression` notices
  (`history/gmChanges.ts:295`), equip/unequip falling into a skill notice
  (`gmChanges.ts:400`), another character's practice hiding a passed-over
  option (`projection/player.ts:775`), top-rarity `marksToUpgrade`
  (`skills/model.ts:129`), transform names vs selection menus
  (`evolution/model.ts:600`), single-stat evolution bonus (`:968`), blank
  profession guard (`:734`), `CampaignStore.list()` on a missing dir
  (`store.ts:377`), `isAllowedHost` with 255 octets (`security.ts:65`),
  unknown rarity (`skills/model.ts:22`), blank transcript target
  (`ai/quickResponses.ts:82`), replayed cast of a missing skill
  (`reducer.ts:1711`), `stabilityPercent` with min = max
  (`projection/player.ts:974`). *Accept:* the `playerLog.test.ts` audit
  asserts the exact notice list per event with a two-character fixture; one
  test per mutant above, each failing with that mutation applied
  (`/home/claude/review/mutation/mutation-runner.mjs` is not in the repo; a
  small runner in `scripts/` that re-applies these mutations is welcome).
- [x] **QF.61 The docs match the app.** GM-GUIDE.md:32 (campaigns and
  backups "in the header"), :194-195 (import does not apply the 20% item cap
  or rarity ceilings; the sheet caps items), :117 (Table view shows up to
  4), :262-274 (Take notes / Summarise sit in the closed Session notes block),
  quoted labels that differ (Import content, Evolutions, Practice, Send merge
  offer, "a typical session ≈ 6 levels = N XP each", "Connected (<model>)");
  CONTENT-FORMAT.md:225 (a shared item name resolves to the newest item),
  :12 (two examples only parse-checked); GM-OVERRIDES.md:275 (stale row) and
  "Edit holdings" (lines 39-40, 76, 146-147: the real controls are the Credits
  ledger Grant/Fine and Item library Give/Take); PLAYER-QUICKSTART lacks
  spells/Cast; DESIGN §9a tab contents vs `apps/web/src/gm/tabsModel.ts`.
  *Accept:* each line fixed; `scripts/gm-overrides.test.ts` also checks every
  doc row against `listRefusals()` (fails on today's doc).
- [x] **QF.62 Low fixes, engine and server.** Cast skips the practice-entry
  cap (`commands.ts:1976-1990`); malformed player commands throw before
  validation and log as engine bugs (`commands.ts:2050`, `hub.ts:258`); the
  override warning prices skipped points by level range, not grade
  (`progression/override.ts:183,222`); a transform that renames a spell
  loses its cost with no warning (`skills/library.ts:225-238`); co-DM JSON
  stores lack fsync and a damaged file throws forever (`ai/sessionNotes.ts:194`
  and siblings); backups copy every portrait ever uploaded; on Windows the
  failed-write cut-back may not truncate an append handle (`store.ts:454,488`);
  the join QR can pick a virtual adapter on 10.x home networks
  (`join.ts:33-42`); the speech model install renames once with no retry and
  deletes the verified archive on failure (`speech/model.ts:129-135,292,381`);
  Whisper's non-speech tokens count as talk; trades hide equipped items with
  no hint and dead offers stay open with a reason-less refusal; an undo
  refusal doesn't name the blocking change; the capstone check ignores a
  carried-over Rare option (or should say "new"); revealing a bestiary entry
  notifies nobody and a Common viewer sees a duplicate Identify line.
  *Accept:* a test or e2e per item.
- [x] **QF.63 Low fixes, screens.** Silver and platinum frames read alike
  (ring highlight colours); 12 px text on phones (`styles.css:367,888,924,931`);
  change-log rows with no Undo give no reason (`ChangeLog.tsx:256`); the
  Sound toggle announces its state twice; many free-point batches after a big
  award mean many Review rounds (offer "assign all"). *Accept:* screenshots
  and e2e per item.
- [x] **QF.68 Evolution tests that can fail.** Sweep B (Tests, fable,
  2026-11-01), three Mediums by mutation, to verify first (LOOP §10.3):
  `scaleShape` breaks remainder ties by float noise, not stat order, and
  differs from the engine's `scaleDistribution` (`evolution/shape.ts:24-26`;
  make one call the other and pin a tie); "evolves the profession, keeping
  its level" cannot catch a level reset (`evolutionSteps.test.ts:179-198`,
  mutation at `model.ts:1140`); the seeded simulation runs only on pre-ME
  rules (add a seed on default rules with three-step releases). *Accept:*
  each mutation named in `docs/QUALITY.md` sweep B fails a test.
- [x] **QF.69 The status-window [Evolve] marks the release opened; the GM's
  "released" line clears on edit.** Sweep B (UX, sonnet), Lows raised with
  the review layout to one item: `PlayerScreen.tsx:705-713` bypasses
  `openEvolution`; `EvolutionSteps.tsx:172-182,456-458`. *Accept:* e2e.
- [x] **QF.67 Pin the free-point spend split order.** Sweep A (Tests,
  haiku, 2026-10-31), Medium, confirmed by mutation: `freePoints.spent`
  splits a spend across open level-ups in stat order
  (`reducer.ts:1081`), but splitting in payload key order passes every
  test. *Accept:* an engine test spends `{ agility: 3, strength: 1 }` over
  two open 2-point level-ups and asserts each batch's allocation; it fails
  with the key-order mutation applied.

- [x] **QF.71 The phone's roll prompt shows the contest's modifier.** Sweep C
  (UX, fable), Medium, confirmed in code: `player/contest.ts:60` shows the
  sheet modifier, but `resolution/dice.ts:93-104` takes the −5 grade-gap
  penalty (grade walls) or the adjusted value (other modes), so the prompt
  says "12 +3 = 15" and the shared pop-up "12 −2 = 10". *Accept:* the request
  (or its projection) carries the contest's modifier and the prompt and answer
  line show it; engine and web tests for a one-grade-apart contest; MK.2 e2e.
- [x] **QF.72 A roll request announces itself on the phone.** Sweep C (UX,
  fable), Medium, confirmed: `history/gmChanges.ts:194-196` gives
  `roll.requested` no notice, and `RollPrompt` sits inside the Status window
  with no live region, so a player reading Quests or Notes sees nothing.
  *Accept:* a request raises a toast/notice for its owner only (canary green)
  and the prompt is reachable from it; e2e at 390×844 scrolled to Notes.
  Also fix the Low: `RollPrompt` resets its typed die when `req.id` changes.
- [x] **QF.73 Dice tests that can fail.** Sweep C (Tests, sonnet), two
  Mediums confirmed by re-running the mutations: `encounterModel.ts:445`
  dropping `characterIds.length !== 1` (16/16 green) and `contest.ts:60`
  `?? 0` (4/4 green). *Accept:* a two-character side offers no phone roll;
  a non-d20 view's prompt has no "+0"; each mutation fails a test.
- [x] **QF.74 A stat's d20 modifier stays beside its value when it has a
  bonus.** Sweep C (UX, fable), Medium, likely (CSS reasoning, no screenshot
  of the state): `styles.css:1338-1343` + `:3611-3620` put "[+N]" alone on a
  third line, far left, when a stat has an item or title bonus. *Accept:*
  verify with a screenshot first (d20 campaign, item with a stat bonus, 390×844
  and 1366×768); if confirmed, value and modifier stay together; screenshots.

- [x] **QF.75 Imported idea ids cannot be prototype names.** Sweep B
  (Boundaries, haiku), confirmed by experiment: a story idea imported with
  id `__proto__` sets the map's prototype instead of a key and vanishes at
  the next idea event while its id stays in `ideaOrder`
  (`packages/engine/src/events/reducer.ts` `idea.imported`). Refuse
  prototype names in the idea id schema and parser (or build the map without
  a prototype); also `Object.hasOwn` in `apps/server/src/ai/ideas.ts:48`.
  *Accept:* engine test importing `__proto__` then adding an idea; server
  test posting `idea: "constructor"`.
- [x] **QF.76 Idea tests that can fail.** Sweep B (Tests, fable), confirmed
  by mutation: the MW.3 server canary (`apps/server/test/ideas.test.ts`
  ~177) passes with both players joined as an unknown character and checks
  no frame sent after the idea exists; removing `first.used ||` in
  `apps/server/src/ai/ideas.ts:49` (a used idea offered again through a
  chip) fails no test. *Accept:* the canary asserts the joins produced views
  and scans frames from a phone and a pane that join after the idea is
  added; a test that a used chip idea is not offered; both fail on the
  mutation.
- [ ] **QF.77 A reopened Fill answer shows its proposal.** Sweep C (UX,
  fable), confirmed in code: `displayAnswer` (`apps/web/src/gm/dockDraftModel.ts`)
  always hides the fill block, but the before/after list draws only when
  `askedAt` is set and the form is writable (`DockChat.tsx:363`,
  `DockDraft.tsx:117`), so after a collapse, a restart, or on a form with no
  writer (item, quest, place) the answer reads only "Proposed changes for
  this form:". *Accept:* when the list cannot apply, the proposed values
  show read-only under that line; unit test of the fallback; e2e: Fill
  answer, collapse and reopen, the values are still readable.
- [ ] **QF.78 Insert only for a draft that fits a field.** Sweep C (UX,
  fable), confirmed in code: `insertTarget` falls back to the first long
  field, so a plain answer such as "They are level 4." to "what level is
  the party?" offers a primary "Insert into Identify text" (DESIGN §11a: "a
  draft that fits a field"). *Accept:* Insert is offered only when the
  question names a field or asks for text for one (description, notes and
  the like); unit tests of both cases; MX.5 e2e still green.
- [ ] **QF.79 Plain text in field drafts.** Sweep C (UX, fable), confirmed
  in code: the dock prompt (`apps/server/src/ai/dockRoutes.ts` ~166-188)
  never asks for plain text and answers render as `pre-wrap`, so live
  Markdown (`**bold**`, `##`, `- ` lists) shows literally and Insert pastes
  it into fields ("ready to paste", DESIGN §11a). *Accept:* the prompt asks
  for plain text in field drafts and Insert strips basic Markdown; unit
  tests of the strip and of the prompt text.
- [ ] **QF.80 The dock's line on the spend counter.** Sweep C (UX, fable),
  confirmed in code: the server keeps `dockSpend` but `CoDmSettings.tsx:207`
  and `CoDmPanel.tsx:296` show only `spendLine`; the dock total appears only
  under the newest answer and is lost on reopen (DESIGN §11a and D355: the
  dock has its own line). *Accept:* both show a "Dock:" line from the
  shared counter; unit test of the line; e2e: ask once, the line shows in
  co-DM settings.

## MR — Luke's answers, batch 2 (2026-10-22)

Answers to Q43–Q52 (DESIGN §2, §6, §7 updated; L14–L18). They change finished
engine and player items, so they come before M4.5. Defaults Luke kept need no
work: Q44–Q48 and Q52.

- [x] **MR.1 Evolutions re-rate skills.** An evolution release carries a new
  rarity for every skill the character keeps: by default one step down
  (never below Inferior), set per skill by the GM (raise within the new
  grade's ceiling, keep, or lower). The copy's text and effects stay as they
  are (library-linked or hand-written), and every mark is kept, so the next
  upgrade uses the lower rarity's cost. Evolution events stored before this
  item carry no re-rating and replay unchanged. The player's evolution
  screen shows each skill's old → new rarity before release. The GM builder
  controls come with M5.2; until then the default applies, with the override
  available as a command. *Accept:* engine tests: default drop, raise, keep,
  lower, the Inferior floor, a raise refused above the ceiling, marks kept,
  text unchanged for library-linked and hand-written copies, an upgrade
  right after the evolution at the lower rarity's cost; golden logs still
  replay; e2e on the evolution screen.
- [x] **MR.2 Every upgrade starts at 0 marks.** Replaces MQ.4's carry-over
  (D113) and D114's spend-and-carry: an upgrade by marks leaves the skill at
  0 (extra marks are not kept), and so does any evolution transform; only a
  downgrade at evolution (MR.1) keeps marks. New campaigns get the new rule;
  stored logs replay as recorded. The upgrade and evolution screens' marks
  notes say so. *Accept:* engine tests: 10 marks on an Inferior skill
  upgrade to a Common skill with 0; a transform (raising or same rarity)
  leaves 0; a downgrade keeps all; tests through `evolution.choose`; e2e
  text on both screens.
- [x] **MR.3 XP overflow for every campaign.** Replaces D124: campaigns
  created before MQ.11 switch to overflow automatically when loaded (a rules
  migration, logged). How XP already banked is handled is the run's call
  (no real campaigns exist yet), logged as a D-entry. *Accept:* a stored
  campaign with banked XP loads with overflow on; the GM award preview warns
  about lost XP for it; golden logs re-recorded under a schema bump.
- [x] **MR.4 Hand-written skill text survives upgrades; Use library text.**
  Replaces D133 (keeps D125): a hand-written copy keeps its text when the
  skill upgrades, and a downgrade (MR.1) never changes text. The GM's Skill
  text form gets **Use library text**, which reconnects the copy to the
  library entry for its current name and rarity (disabled when there is
  none). *Accept:* engine tests for an upgrade with and without hand-written
  text and for reconnecting; e2e on the form.
- [x] **MR.A Batch acceptance and review.** The batch's e2e specs and the full
  suite green; `fable` review; then "Preview ready" (LOOP §8.2).

## M1 (continued) — Rules engine

- [x] **M1.6 Titles and bonuses.** Flat and percentage bonuses, percentage
  cap, documented order (base → flat → percent → cap). *Accept:* stacking and
  cap tests.
- [x] **M1.7 Items and economy.** Item definitions (rarity, effects), rarity
  edits, inventories, 12 equipment slots (2 rings, necklace, chest, legs,
  boots, bracers, mask, cloak, gloves, main hand, off hand), currency, gifts
  and two-sided trades between characters and the GM. *Accept:* atomic
  transfers; no negative balances or stacks; equip rules; item effects reach
  effective stats via M1.6 order; trade accept/decline/cancel.
- [x] **M1.8 Practice log and notes.** Practice entries (character, action,
  skill/stat, tags, source GM/player/montage), repeat detection, skill-pair
  counts, alerts (selection within 5 levels, merge at 3 joint uses). Notes:
  private journal, party notes, GM notes, tags, shareable flag, search.
  *Accept:* alert and pair-count tests; GM cannot read unshared private notes.
- [x] **M1.9 Skills.** Rarity ladder, Unique tag, nicknames, mastery marks
  (one per skill per session; end-of-session review), thresholds, grade
  ceilings with banking, upgrades, merges (uses M1.8 counts; both ≥ Uncommon;
  one per grade; +1 rarity; originals consumed; marks reset). *Accept:* one
  test per rule incl. every rejection path.
- [x] **M1.10 Selections and evolutions.** Selections from class level at
  DESIGN intervals with capstone flags; capstone menus must contain an option
  at the grade ceiling; profession options inside class menus. Evolution:
  available at grade top (`evolutionGate` config) → GM release → options →
  choice → new grade, banked XP applied, optional spread reshape, skill
  transforms (rewrite or alias practice-log skill names, M1.9 review);
  profession unlock at E starting at class level. *Accept:* 0→240
  simulation yields exactly 29 selections, capstones at 10/45/90/140/190/240;
  levels freeze at caps and banked XP applies after evolution; evolution
  impossible without GM release; both gate modes tested.
- [x] **M1.11 Resolution and clocks.** Ratio odds with injectable RNG; three
  grade-gap modes (none; per-grade multiplier on the stat value; lower-grade
  side ÷3); progress clocks; montage eligibility. *Accept:* 10,000-roll test
  within ±2% for 1:1, 2:1, 3:1, 10:1 in each mode; clock/montage tests.
- [x] **M1.12 Quests and World Stability.** Quest text, timers, day counter,
  stability rules (action tag → delta), clamp 0–100, manual nudge, visibility
  flag. *Accept:* rule, clamp and visibility tests.
- [x] **M1.14 Campaign simulation.** 40 sessions, 4 characters, ~6 levels per
  session, random valid play (fixed seed). *Accept:* DESIGN check values; 29
  selections each; evolutions at thresholds; invariants hold; coverage ≥ 90%.
- [x] **M1.15 Demo campaign content.** (from MS.4, D53) Extend the demo:
  characters at grades G, F, E and D (via evolutions), titles, items and a
  quest with World Stability. *Accept:* demo tests check each grade, a title,
  an item and a visible stability quest; the real campaign is untouched.
- [x] **M1.A Milestone acceptance and review.**

## M2 (continued) — Server and sync

- [x] **M2.4 Session log autosave.** Running log (DESIGN §7 "Logging for
  Claude") written to the exports folder every 5 minutes and on shutdown.
  *Accept:* file appears and grows during a scripted session; contains no
  GM-private notes unless GM-flagged for export.
- [x] **M2.A Milestone acceptance and review.**

## M3 — Player app (browser)

- [x] **M3.1 Join screen.** Character list (portrait, name, grade); pick one;
  remembered in localStorage (try/catch).
- [x] **M3.2 Status screen.** DESIGN §9 layout, live updates.
- [x] **M3.3 Notifications and history.** Book-style DING feed, queued
  animation, optional sound; full history back to day 1, searchable and
  filterable.
- [x] **M3.4 Free points.** Allocate a batch, confirm, locked.
- [x] **M3.5 Skill detail.** Rarity color, description, flavor, marks
  progress, nickname edit (official name always shown).
- [x] **M3.6 Skill selection.** Pending badge, offers side by side, choose.
  The e2e uses the demo's open menu (Jake, level 50; D70).
- [x] **M3.7 Inventory, gifts, trades.** Equip; give items/currency to a
  character or the GM; propose/accept/decline trades; incoming notices.
  Project holdings, own trades and the definitions of held/offered items;
  switch pool maxima and the stats block to effective stats (D60). The e2e
  checks the demo's equipped ring and bow on Jake's screen (D70).
- [x] **M3.8 Quest log.** Text, days left, stability gauge when visible.
  The e2e checks the demo quest's visible gauge (89) on a player screen (D70).
- [x] **M3.9 Identify.** Choose a known entity; show tier text.
- [x] **M3.10 Notes.** Private journal (markdown, shareable toggle), live
  party notes, tags, search. Project notes with `canReadNote` (own journal +
  party; never GM notes) with a canary; server-generated note ids.
- [x] **M3.11 Practice and montage.** Submit practice entries; enter montage
  focus when offered.
- [x] **M3.12 Party view.** Names, race/class/level, pool bars.
- [x] **M3.13 Table extras.** Evolution screen (options, warnings, choose).
  The contest result pop-up moved to M7.3 and the hunger tracker to M7.4,
  where the engine first records rolls and hunger (D88).
- [x] **M3.A Milestone acceptance and review.** All M3 specs pass at both
  viewports with zero console errors.

## M4 — GM console

- [x] **M4.1 Skill library.** Create/edit skills: rarity, tags, description,
  flavor, effects text. Character skills already carry `description` and
  `flavor` (M3.5, D78; `skill.described`); the library should fill them when
  a skill is granted, including the starting race skill (Identify).
- [x] **M4.2 Class, race and profession libraries.** Starting classes (stat
  weights + 3 starting skills), Human race, professions; seed a default set.
- [x] **M4.3 Campaign and sessions.** Create campaign; start/end session (end
  = backup + full session report); in-game day counter. Point the running
  session log (M2.4, D72) at the started session's events instead of "since
  the server opened the campaign".
- [x] **M4.4 Character creation.** Name, starting class, portrait; Identify
  added automatically.
- [x] **M4.5 Party dashboard.** Card per character with flags (pending
  selection/evolution/marks/merges); full sheet edit as audited events.
- [x] **M4.6 XP award dialog.** Amount, class or profession, participant
  checkboxes, even integer split by default with auto-balanced last share,
  editable shares, above-level bonus toggle, target grade (⅓ / no XP for
  lower grades, MQ.10: `enemyGrade`), level-up preview with overflow and
  "XP lost" warnings (`previewXpAward`, MQ.11), "typical
  session ≈ 6 levels" helper (`typicalSessionXp`), confirm.
- [x] **M4.7 System broadcast.** System-style message to one or all; now or
  scheduled.
- [x] **M4.8 Change log and undo.** Filterable event list; undo with M1.3
  rules.
- [x] **M4.9 Rules settings.** Edit every config value as events, with
  validation and reset to defaults. Turning on `xp.overflow` (D124) for a
  campaign that banked XP moves each capped track's bank per the overflow
  rule, and says what was lost.
- [x] **M4.A Milestone acceptance and review.** GM creates 3 characters,
  awards XP with a custom split; each player screen shows the DING within
  1 s; undo reverts it everywhere.

## M5 — Skills and practice tools (GM)

- [x] **M5.1 Offer builder.** Per-character menu builder beside the practice
  log; capstone check; profession options; send. Lists the character's
  passed-over options with a Withdraw button (`selection.withdrawOption`,
  MQ.3, D112). Show due selections
  (`dueSelections`) next to the M1.8 selection alert, which does not know
  whether a selection was taken.
- [x] **M5.2 Evolution builder.** Options, warnings, one-time stat bonus per
  option, optional transforms with merge prompts, spread reshape, tailored
  profession offers (E evolution, or later after "none for now"; withdrawing an
  untaken offer, MQ.6 review); per-skill re-rating at release (default one
  rarity down, raise/keep/lower; MR.1); release. Warn when a selection (esp. the capstone) is still
  pending (Q21).
- [x] **M5.3 Marks review.** End-of-session queue; upgrade prompts.
- [x] **M5.4 Merges.** Alert, build, send.
- [x] **M5.5 Practice capture.** Quick-add with shortcut; end-of-scene
  prompt; review of player submissions. Needs new events to edit/remove an
  entry and to mark entries reviewed (M1.8 review, Lows 5).
- [x] **M5.A Milestone acceptance and review.** Full selection, evolution,
  mark-upgrade and merge loops between GM and player.

## M6 — Items, titles, economy (GM)

- [x] **M6.1 Item library.** Create/edit, rarity change, give/take.
- [x] **M6.2 Loot tables.** Define and roll.
- [x] **M6.3 Currency.** Grants, fines, ledger.
- [x] **M6.4 Titles.** Library; award with System text.
- [x] **M6.A Milestone acceptance and review.** Give, trade, loot roll, title
  award end to end.

## M7 — Quests, encounters, bestiary

- [x] **M7.1 Quest manager.** Text, timers, stability rules, nudges,
  visibility, and for hidden quests who gets the notice (`noticeTo`, D122).
  Offer to apply a quest's stability rule when a practice entry
  carries one of its action tags (D67).
- [x] **M7.2 Bestiary and NPCs.** Grade, level, stats, Identify tiers, notes.
  Sets an entity's grade and level for the Identify range (D123); warn when a
  label names what an out-of-range target is.
- [x] **M7.3 Encounter panel.** Ratio-odds roller (stats + mode), pool
  damage/heal, progress clocks, montage trigger. Rolls the GM shares become
  events, and the players involved get a contest result pop-up (from M3.13,
  D88).
  Store the race level used for the above-level XP bonus in `xp.awarded`
  so a non-latest undo cannot re-price a later award (D71).
- [x] **M7.4 Trackers.** (Hunger retired by MT.3.) Hunger (fades at E-grade by default), regions,
  survivor factions. Players see their hunger tracker when the campaign
  enables it (from M3.13, D88).
- [x] **M7.A Milestone acceptance and review.** Sample encounter end to end;
  stability visible to players only when toggled on.

## M8 — Look and feel

- [x] **M8.1 Metallic grade themes.** Tokens for aluminum (dull), bronze
  (dull), copper, silver, gold, platinum (cool blue-white, heavier brushed
  texture), prismatic diamond (animated; respects reduced motion).
  System-window styling per DESIGN §9.
- [x] **M8.2 Evolution transition.** Animated re-theme on evolution.
- [x] **M8.3 Accessibility.** Text contrast ≥ 4.5:1 in all 7 themes
  (automated); silver vs platinum ΔE ≥ 10 (automated); keyboard navigation;
  reduced motion.
- [x] **M8.4 Sound.** Original sounds generated in code (DING, selection,
  evolution); volume and mute.
- [x] **M8.A Milestone acceptance and review.** Screenshots of every theme in
  `docs/screens/themes/`, viewed by the reviewer.

## M9 — Claude bridge and content packs

- [x] **M9.1 Session report.** Full markdown + JSON report at session end
  (builds on M2.4); "Copy for Claude" button.
- [x] **M9.2 Content format.** JSON schemas for skill offers, skills, items,
  titles, evolution options, bestiary entries; `docs/CONTENT-FORMAT.md` with
  examples.
- [x] **M9.3 Import with approval.** Invalid files show errors and change
  nothing; GM approves what applies.
- [ ] **M9.4 Optional GitHub sync (deferred: Luke chose folder export for now; skip and leave unchecked until he asks).** Token stored in OS app data only, never
  exported. Session end pushes the report to `campaign/sessions/`; pulls
  `campaign/inbox/*.json` into the import queue. Off by default. Tested
  against a mocked API.
- [x] **M9.5 Tutorial content pack.** DESIGN §8 as an importable pack.
- [x] **M9.A Milestone acceptance and review.**

## M10 — Desktop app (double-click)

- [x] **M10.1 Electron wrapper (final).** Builds on MS.5. Double-click starts the server and opens
  the GM console with the GM key injected; shows join URL + QR; data in the
  OS app-data folder; single instance; backup on quit; Windows firewall help.
  *Accept:* launches under `xvfb-run` in the workspace; `/health` responds;
  GM window connects with the key; a plain browser client cannot act as GM.
- [x] **M10.2 Packaging and releases (final).** Builds on MS.6. electron-builder: Windows NSIS installer (no portable build, D140),
  macOS dmg (unsigned), Linux AppImage. A release workflow runs on push to
  the `release` branch (tags cannot be pushed from build sessions) and
  creates the GitHub Release itself. *Accept:* AppImage builds and launches
  under `xvfb-run` locally; the release workflow's latest run is green with
  all three artifacts (check via the repo-scoped Actions read API).
- [x] **M10.A Milestone acceptance and review.**

## M11 — Hardening and docs

- [x] **M11.1 Soak test.** 1 GM + 4 player clients, 2,000 random valid
  commands (fixed seed): no desync, no crash, heap growth < 20% after warm-up.
- [x] **M11.2 Recovery.** Server restart mid-session; client reconnect;
  simulated power loss on the event log.
- [x] **M11.3 Performance.** Player sheet interactive < 2 s on localhost
  (Playwright timing); 50,000-event log loads < 3 s.
- [x] **M11.4 Guides.** `docs/GM-GUIDE.md`, `docs/PLAYER-QUICKSTART.md` (one
  page), `docs/TROUBLESHOOTING.md` (firewall, IP, ports, unsigned-app
  warnings on Windows and macOS).
- [x] **M11.5 Final review.** Whole-repo review by a different model; every
  High/Medium fixed; no `[~]` boxes remain; `docs/DONE.md` written.

## MT — Luke's answers, batch 3 (2026-10-25)

Answers to Q40 and Q53–Q73 (DESIGN §6, §7, §8, §9; L19). Defaults Luke kept
need no work: Q53, Q54, Q55, Q61, Q66, Q73. Q67/Q70 (what a shared contest
shows players, and who rolls) are still being discussed: keep the current
behaviour until an answer lands.

- [x] **MT.1 Evolution re-rating is approved, not automatic.** Replaces MR.1's
  default one-step drop (L14 as revised): the evolution builder lists each
  kept skill at the rarity it had going in; the GM sets each and approves
  the list; the release is refused until that approval exists; Identify
  (race skills) can never be lowered. Stored evolution events replay
  unchanged. *Accept:* engine tests (release refused without approval,
  Identify lower refused, raise within the ceiling, keep, lower with marks
  kept); e2e on the builder.
- [x] **MT.2 Players accept or decline merges.** A merge the GM sends arrives
  on the player's screen as an offer; accepting applies it, declining keeps
  both originals; the GM sees the answer (Q62). *Accept:* engine tests for
  both answers and a stale offer; e2e from GM send to player answer.
- [x] **MT.3 No hunger tracker.** Remove the tracker from the GM console,
  player screens, rules and the tutorial pack (Q68); stored hunger events
  replay as no-ops through an upcaster; goldens re-recorded under a schema
  bump. *Accept:* no hunger UI anywhere; old logs replay; full e2e green.
- [x] **MT.4 Credits history for players.** Each player sees their own ledger
  entries (grants, fines, gifts, trades, loot) with the balance after, and
  nobody else's (Q65). *Accept:* projection test (own entries only, canary
  still passes); e2e.
- [x] **MT.5 GM override for level, XP and grade.** The GM sheet can set
  class level, profession level, XP and grade directly, after a warning that
  lists what the change skips (spread points, free points, selections,
  evolutions); a logged, undoable event (Q59). *Accept:* engine tests,
  including undo; e2e with the warning.
- [x] **MT.6 Broadcasts last a set time or stay pinned.** Sending stays
  immediate; each broadcast can show for N seconds or minutes, or stay as a
  banner on players' screens until the GM removes it; in-game-day scheduling
  stays optional (Q60). *Accept:* engine and projection tests; e2e for both
  modes and removal.
- [x] **MT.7 The GM can override any rule.** List every refusal the app
  applies to a GM action in `docs/GM-OVERRIDES.md`; for each, the GM already
  has a way through, or add one (a logged, undoable event), except the two
  guarantees (no GM-only data to players; the log is never rewritten), each
  with its reason (Q60). *Accept:* the list is complete (grep of GM-actor
  refusals in `events/commands.ts` and the reducer); one test per new
  override.
- [x] **MT.8 Faction reveal toggle.** Per faction, "revealed to players"
  shows its name and standing on players' screens (Q69). *Accept:*
  projection test (unrevealed factions never reach players); e2e.
- [x] **MT.9 End-of-scene prompt on players' screens.** "End scene" also asks
  each player what they practised; their entries go to the GM's review
  (Q63). *Accept:* e2e from End scene to the GM's review queue.
- [x] **MT.10 Portraits in backups, exports and the status window.** Backups
  and exports include the portraits folder and restore it; the status window
  shows the character's portrait at the top (Q40). *Accept:* backup/restore
  test with portraits; e2e screenshot of the status window at 390×844.
- [x] **MT.11 Tutorial hidden quest imports switched off.** "The Host's
  Response" imports inactive; no notice until the GM turns it on (Q72).
  *Accept:* import test.
- [x] **MT.A Batch acceptance and review.** Full suite green; `fable` review;
  "Preview ready" (LOOP §8.2).

## MC — Co-DM: live listening and generation (DESIGN §11; L20)

Runs never call the paid API (LOOP Hard rules): every AI and speech call sits
behind an interface with a recorded-fixture fake, and the live path is
checked by Luke with his key. Work in file order; generation comes first so
it is usable early (Luke can run a preview build at any point).

- [x] **MC.1 AI connection.** GM settings: API key entry (stored encrypted on
  the laptop with Electron `safeStorage`, never logged, never in a player
  frame or HTTP body), a "Test connection" button, model choices (fast and
  strong), a per-session spend counter from the API's token usage. A server
  AI client interface with a fixture-backed fake. *Accept:* canary test that
  the key never reaches players or logs; unit tests on the fake; e2e for the
  settings screen without a real key.
- [x] **MC.2 Generate on demand.** A Co-DM panel on the GM console: a kind
  picker (shop, NPC, place, encounter, item, quest hook) and a free-text box;
  the request goes to the strong model with the campaign context and asks
  for content in the existing format (structured output against
  `docs/content-format.schema.json`); the result opens in the existing
  import preview to approve, edit or regenerate. *Accept:* fake-backed tests
  for each kind, including a reply that breaks the rules (rejected by
  validation with a clear message); e2e from request to approved content.
- [x] **MC.3 Shops.** A shop kind in the content format and library: name,
  place, keeper NPC, wares (items with prices in the campaign currency), an
  optional hook. GM-side only; "Sell" on a ware fills in a GM trade to the
  chosen character. *Accept:* engine and import tests; e2e selling a ware.
- [x] **MC.4 Loading screen.** A System-styled loading broadcast built on
  MT.6's pinned banner; optional "clear when the pending generation is
  approved". *Accept:* e2e: send, players see it, approve clears it.
- [x] **MC.5 Listening and transcript.** A mic toggle in the GM window
  (Electron media permission for that window only), on-laptop speech-to-text
  (evaluate whisper.cpp and sherpa-onnx: offline, Windows x64, model
  downloaded on first use to the user folder, not in the installer), voice
  activity chunking, a live GM-only transcript panel, per-session transcript
  files, and a "the System is listening" mark on players' screens while on.
  No audio is written to disk. *Accept:* transcribes a recorded speech
  fixture (licence-clean or synthesized); test that no audio file is kept;
  CPU time per minute of audio measured in CI and the laptop needs written
  in `docs/GM-GUIDE.md`.
- [x] **MC.6 Speaker labels.** Enrol a short voice sample per player (on the
  GM laptop's mic), label transcript lines when the match is confident,
  delete an enrolment. *Accept:* labelling test on a two-voice fixture;
  e2e for enrolment and deletion.
- [x] **MC.7 Practice drafts.** The fast model drafts practice entries from
  the transcript (character, skill, what happened, quote, time, confidence)
  into the end-of-session review; contest rolls done in the app log practice
  directly; nothing counts until the GM confirms. *Accept:* fake-backed tests
  (a use, talk about a skill that is not a use, GM narration), attribution
  order (app action > GM naming > voice); e2e into the review queue.
- [x] **MC.8 Suggestions panel.** Every minute or two (settable), the fast
  model reads the recent transcript and campaign context and returns a few
  chips (Generate, Complication, Callback) with the quote behind each; a
  click starts MC.2 with the chip filled in; dismissed chips do not return;
  calls are rate-limited and counted in the spend counter. *Accept:*
  fake-backed tests; e2e from a fixture transcript to a generated shop.
- [x] **MC.9 Session notes and summary.** Running notes from the transcript in
  the session log; at session end a summary (what happened, who did what,
  open threads, NPCs met) in the session log and export. *Accept:*
  fake-backed tests; the export contains the summary.
- [x] **MC.10 Prepare ahead.** Optional: when the table heads somewhere, the
  co-DM drafts likely content in the background for approval; off by
  default; counted in the spend counter. *Accept:* fake-backed test; e2e of
  approving a prepared draft.
- [x] **MC.A Co-DM acceptance and review.** A recorded mock session (fixture
  audio plus the fake AI) runs end to end: transcript, a chip, a generated
  shop approved behind a loading screen, a practice draft confirmed, the
  summary. `fable` review. `docs/GM-GUIDE.md` gains a co-DM chapter and a
  short live checklist for Luke's key. "Preview ready" (LOOP §8.2).

## MD — Co-DM quick responses (Luke, 2026-10-30; DESIGN §11; L22)

Runs never call the paid API (LOOP Hard rules); every AI call uses the
fixture-backed fake in tests.

- [x] **MD.1 The fixed five.** A row of five buttons on the co-DM panel with
  keys 1–5, always in this order: Yes, and… · Yes, but… · No, but… · In
  character · Twist. Each sends the fast model the target line, the recent
  transcript, bounded campaign context (party, region, the NPC in the scene:
  the last NPC the GM named or voiced, changeable from a picker) and kept
  lore (MD.3), and shows one sayable line plus 2–3 beats, streamed as it is
  written, under the quote it answers. Target: the newest player question or
  attempt; clicking a transcript line retargets; with listening off, a text
  box. **Richer** re-asks the strong model. Settings let the GM rename,
  rewrite the instruction behind, and reorder the five; Reset restores the
  defaults. GM-only, counted in the spend counter. *Accept:* fake-backed
  tests for each button and for retargeting, edited instructions reaching
  the prompt, keys 1–5, the canary (no response text in player frames); e2e
  from a fixture transcript line to a shown answer.
- [x] **MD.2 The co-DM's five.** The suggestion chips (MC.8) become a second
  fixed row of five slots with keys 6–0: a new chip fills an empty or
  dismissed slot and never reorders the others; extra chips wait in a "more"
  list; the row also refreshes when a new player question or attempt is
  heard, not only on the timer. *Accept:* unit tests for stable slots
  (fill, dismiss, overflow); e2e with keys 6–0.
- [x] **MD.3 Keep lore.** **Keep** on a quick response or a generated item
  saves it (editable before saving) as a GM lore note tagged to the NPC,
  place and session; a Lore view lists and edits kept lore; prompts for that
  NPC or place include the matching lore (bounded, newest first) with an
  instruction not to contradict it. Players never see lore unless the GM
  shares the note. *Accept:* projection canary (lore notes GM-only);
  fake-backed test that kept lore reaches the prompt; e2e Keep → Lore view.
- [x] **MD.A Acceptance and review.** A fixture session uses all ten slots and
  keeps a legend; full suite green; `fable` review; "Preview ready"
  (LOOP §8.2).

## MU — Console layout, player log, XP context, spells (Luke, 2026-10-30; L23)

DESIGN §5, §6, §7, §9a. After MD.

- [x] **MU.1 Home dashboard and tabs.** The GM console opens on the home
  dashboard (DESIGN §9a) and holds every other window in the Session,
  Progression and Library & settings tabs as panels, not one long page; the
  open tab is remembered; tabs reachable from the keyboard. Every existing
  window lives in exactly one place (a table in `docs/GM-GUIDE.md`), except
  Award XP, which is on Session (quick) and Progression (full). *Accept:* e2e
  that every window opens from its tab; screenshots of home and each tab at
  1366×768 and 1920×1080; the keyboard-only spec (M8.3) still passes.
- [x] **MU.2 Player running log; View as matches the player.** Audit every
  GM action that changes a character and make each one notify the player (or
  list it in the audit as silent on purpose, with the reason); a running log
  on the player's main screen (newest first, last 20, link to the full
  history); View-as panes show the same pop-ups and log (sound muted).
  *Accept:* an engine test that enumerates the character-changing GM events
  and checks each notifies or is listed; e2e: the GM gives an item → a
  pop-up and a log line on the player's screen and in View as.
- [x] **MU.3 XP context in the award box.** Per participant: grade, class and
  profession level, XP now / per level at the grade, XP to next level; for
  the typed award, each share and ≈ levels per player; the grade reference
  line; on both the quick and full Award XP. *Accept:* unit tests for the
  numbers (overflow, caps, uneven shares); e2e.
- [x] **MU.4 Spells: skills with costs.** Library skill entries (per name and
  rarity) gain optional cost (pool and amount), cooldown, range and casting
  notes and a "spell" tag; a skill creator form; players see costs on their
  skills; the content format and the co-DM's generation schema carry them;
  stored logs replay unchanged. *Accept:* engine and schema tests; e2e
  creating a spell and seeing it on the owner's screen.
- [x] **MU.5 Cast from the player's phone.** A **Cast** button on a skill with
  a cost: the pool goes down, refused with a clear message when too low;
  the use is logged as practice (player source, for the GM's review) and
  shows in the GM's feed; the GM can undo or adjust. Cooldowns are shown,
  not enforced. *Accept:* engine tests (spend, too low, undo), canary, e2e.
- [x] **MU.6 Primal Hunter reference lists.** The lists in
  `docs/reference/primal-hunter/` (CSV; own-words summaries; `god-tied`
  entries flagged) become GM-only reference: a searchable Reference view in
  Library & settings, and a small, relevant sample (by kind and theme tags,
  excluding `god-tied`) in co-DM generation and quick-response prompts as
  naming and tone examples. *Accept:* unit tests (filtering, bounded size),
  canary (never in player frames), e2e search.
- [x] **MU.A Acceptance and review.** Full suite green; `fable` review;
  "Preview ready" (LOOP §8.2).

## MW — Skill-offer help, story ideas, movable panels (Luke, 2026-10-31; L25)

DESIGN §6, §9a, §11. After MU. MW.4 covers the Evolutions tab (ME.3) too.

- [x] **MW.1 The character's standing in the skill-offer builder.** DESIGN
  §6 "Building an offer": beside the menu, the chosen character's grade,
  levels, stats (base, bonuses, total), unassigned free points, skills
  (rarity, marks, cost, kind), titles, equipped items, profession, and the
  practice summary (counts per skill, top skill pairs, recent entries);
  readable at 1366×768 without scrolling the menu away. *Accept:* unit test
  of the standing model (a full character; one without a profession; one
  with no practice yet); e2e; screenshots at 1366×768 and 1920×1080.
- [x] **MW.2 Co-DM skill-offer drafts.** Three buttons in the builder: from a
  stat, from one of the character's skills, from a typed direction (DESIGN
  §11 "Skill-offer drafts"); the prompt carries the standing, practice
  summary, the selection's rarity ceiling and capstone rule, and stays
  within a fixed size; results land as editable draft options; each draft
  is checked (rarity above the ceiling, a missed capstone, a name the
  character already has, a spell with no cost) and flagged, and a flagged
  draft cannot be offered until fixed. Behind the existing AI interface;
  runs use recorded fixtures only. *Accept:* unit tests with fixtures (each
  mode; each flag; the prompt contents and size); e2e with the fake model:
  draft from Perception, edit, offer, the player sees the menu.
- [x] **MW.3 Ideas board and import.** DESIGN §11 "Story ideas": a GM-only
  Ideas panel in Library & settings (add, edit, tag, pin, mark used,
  search), stored in the campaign; **Import** of the version 1 export file
  or pasted text, with a preview, skipping ideas already imported, and a
  clear message for a file that is not one; the co-DM includes up to a fixed
  number of relevant unused ideas in generation, suggestion and
  quick-response prompts and names the idea a result used; approving it
  marks the idea used (undoable). *Accept:* unit tests (parse version 1;
  a wrong or newer format refused with a message; repeat import skips;
  paste splits on blank lines; idea choice by tags and place, bounded);
  canary (ideas never in player frames); e2e importing a sample file.
- [x] **MW.4 Movable panels on the GM console.** DESIGN §9a "Movable
  panels": snap grid on home and each tab; drag by header; keyboard moves
  from each panel's menu (Move earlier, Move later, Width: third, half,
  full); saved per page on the device; **Reset layout**; unknown panels in a
  saved layout ignored, new panels in their default spot. Player screens
  unchanged. *Accept:* unit tests of the layout model (move, width, unknown
  and new panels, reset); e2e: drag a panel and move one by keyboard, both
  survive a reload, Reset restores; the keyboard-only spec (M8.3) still
  passes; screenshots at 1366×768.
- [x] **MW.A Acceptance and review.** Full suite green; `fable` review;
  "Preview ready" (LOOP §8.2).

## MX — Claude dock (Luke, 2026-11-28; L31)

DESIGN §11a. After MW.

- [x] **MX.1 Dock shell.** A right-edge **Claude** tab on every GM page of an
  open campaign (home, the four tabs, library forms, dialogs); Ctrl+K
  (editable); docked (the page narrows beside it) or floating (drag the
  header; drag to the right edge to dock); resizable; Esc collapses;
  position, size and state saved on the device, pulled back on screen when
  the window is smaller; keyboard reachable; confirm dialogs above it; the
  no-key message. Not on the Campaigns home, not in the player bundle.
  *Accept:* unit tests of the dock layout model (dock, float, snap to the
  edge, size limits, restoring a saved spot, pulling an off-screen spot
  back); e2e opening it on the home, each tab and a library form, dragging,
  docking, reloading keeps it; canary; screenshots at 1366×768 docked and
  floating.
- [x] **MX.2 Page context.** One registry that each page and form reports
  to (page, panel, record kind and id, every field with unsaved values,
  selection); the dock's "Looking at: <page> · <record>" line. *Accept:*
  unit tests of the registry and of the context from the class form with
  unsaved edits, an NPC, an item, a quest, a bestiary entry and the
  Evolutions builder; e2e: change an unsaved class field and the fake
  model's recorded request carries it.
- [x] **MX.3 Campaign context.** The GM-visible campaign context (DESIGN
  §11a list) with private journals excluded by construction; the Voice and
  style note (Library & settings, with "Draft from the campaign"); prompt
  caching on the context block; above a size budget, the compact index
  plus the open record plus lookup and transcript-search tools; each
  message's cost on the spend counter. *Accept:* unit tests (a private
  journal entry never appears, and the test fails if it does; a shareable
  one does; index mode above the budget, with lookup returning the full
  record; transcript search bounded; the cache marker sits on the context
  block); fixtures only.
- [x] **MX.4 Chat.** Streaming answers; per-campaign threads (New chat,
  list, rename, delete); the dock's model setting; errors shown with Retry.
  *Accept:* unit tests of the thread store; e2e with the fake model: ask,
  watch it stream, start a new chat, restart the app and the threads are
  still there.
- [x] **MX.5 Insert and Fill.** **Insert into <field>** (replace or append,
  Undo); **Fill this form** (before/after list, untick fields, Apply into
  the unsaved form, Undo all); never saves. *Accept:* unit tests (matching a
  draft to the form's fields; undo); e2e: on the class form ask for a
  description, Insert, Undo, Insert, Save; fill a whole NPC form, untick one
  field, Apply, Save.
- [x] **MX.6 Create records.** Drafts in the content format through the
  existing preview and approve import with its rule checks; Create on
  click; the kinds in DESIGN §11a; never edits or deletes saved records,
  never touches a character's numbers, sends nothing to players. *Accept:*
  unit tests (each kind passes the importer; a rule-breaking draft is
  flagged and can't be created until fixed; asking it to change a
  character's XP is refused with the reason); e2e: "three bandit NPCs",
  preview, Create, they appear in the library; canary.
- [ ] **MX.A Milestone acceptance.** Full suite, `fable` review, a "The
  Claude dock" section in `docs/GM-GUIDE.md`, then push `main` to `release`.
