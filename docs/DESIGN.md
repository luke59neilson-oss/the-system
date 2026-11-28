# The System — Game Design Source of Truth

This file holds the game rules the software must implement. Every number here is a
**default in the rules config**, editable by the GM in the app. When code and this
file disagree, this file wins until Luke changes it.

Source docs (claude.ai): "Progression Rules Reference" and the chat design thread,
October 2026.

## 1. Tone and table

- 3–4 players, in person, one GM (Luke). Laptops on the GM's wifi.
- Loose, story-first play in the style of the Dungeons and Daddies podcast; numbers sit in the
  background. The software carries the math so the table doesn't have to.
- Style source: Zogarth's *The Primal Hunter* (the System, status screens,
  "DING!" notifications, skill rarities, evolutions). Setting: Earth gets
  integrated; no Zogarth gods or other galaxies.

## 2. Characters

- **Nine stats:** Strength, Agility, Endurance, Vitality, Toughness, Wisdom,
  Intelligence, Perception, Willpower. Everyone starts at **10** in every stat.
- **Display in tenths:** modifier = stat ÷ 10, shown with one decimal
  (10 → 1.0, 23 → 2.3).
- **Derived pools (default, open decision):** HP = 10 × Vitality,
  MP = 10 × Wisdom, Stamina = 10 × Endurance.
- **Pools when maxima change:** if a maximum rises (level, item, title,
  evolution bonus), a **full pool stays full**; any other pool keeps its
  current value. Level-ups never refill pools. If a maximum falls, the
  current value clamps to it, and the pool stays full only if it was full
  before the drop (Luke, Q41: no healing by swapping gear). Examples: 85/100
  HP equips +20 → 85/120; 100/100 → 120/120; 110/120 removes a +20 charm →
  100/100, puts it back on → 100/120; 120/120 → 100/100 → 120/120.
- **Tracks:** Class level, Profession level, Race level.
  - Race level = average of class and profession levels (rounded down).
  - Before a character has a profession, race level = class level.
  - **Professions** are available **from the start** (Luke, 2026-10-31, as
    Jake's was in the tutorial; it was the E-grade evolution before). There is
    no standard list: the GM offers each character professions tailored to
    what they have done (practice log). The player picks one or chooses
    "none for now"; offered professions stay listed in a Professions tab and
    can be taken later, until one is chosen and the list locks (greyed out).
    While a character has none, the GM may add offers at any time, evolutions
    included (Q46). A profession starts at the character's class level when taken.
  - **Every track grants stats (Luke, 2026-10-31).** Each class,
    profession and race level grants that track's points for the level, by
    its current **distribution** (whole points per stat plus free points)
    and adding up to the track's budget for the grade (§4). Free points from
    any track join the player's unassigned points. Profession levels also add
    profession skill options. Starting classes, the starting race and each
    profession offer come with a distribution too (the GM sets them; a
    starting class made before this rule turns its stat weights into whole
    points at the G budget, D35 deciding the remainders); the starting Human
    race gives free points only unless the GM changes it. How many free
    points an option gives is the GM's choice, per option (the builder
    suggests the 2 / 2 / 1 of the §4 example). **The GM lays these out in
    the library (Luke, Q93, Q94):** each class, race and profession entry has
    whole points per stat plus free points per level, with a reminder of the
    track's budget at the entry's grade (G: class 8, race 5, profession 5)
    and a warning while it differs; offers and new characters take the
    entry's points. A profession option skipped with "none for now" at an
    evolution keeps its points and bonus with the offer, so taking it later
    gives what its card showed.
  - **Grade** is the highest grade the character has evolved into. Class and
    profession levels cannot pass the top level of the current grade
    (4, 14, 49, 99, 149, 199, 240).
  - **No banked XP; XP overflows.** XP for a track that is at the grade's top
    goes to the other track instead (class XP levels the profession, and
    profession XP levels the class), so whatever isn't ready yet catches up.
    This applies to every campaign, including ones created before the rule
    (Q49).
    When both tracks are at the top (or the class is at the top and there is
    no profession), the XP has nowhere to go and is lost; the GM's XP preview
    says so before the award is confirmed.
  - **Evolution becomes available** when race level reaches the top of the
    current grade (config `evolutionGate: "race"`, Luke confirmed) **and no
    skill selection is pending**: every selection a character has earned must
    be chosen first. The GM builds it and releases it.
  - **Class, profession and race evolve together (Luke, 2026-10-31).** The
    player makes three choices in a row, **class, then profession, then
    race**, reviews all three and confirms once; the grade changes on that
    confirmation. Every evolution has a profession step: a character with a
    profession evolves it; one without gets profession offers or "none for
    now". Each option in every step sets a name and
    rarity, a short System description, that track's **distribution at the
    new grade** (whole points per stat plus free points, adding up to the
    track's budget, §4), a **one-time stat bonus**, and any skill transforms
    or merges the GM adds. Race options trade free points for fixed stats
    (Human: mostly free points); race skills ride on race options.
    **Equal totals:** every option in a step has the same per-level total
    (the budget) and the same one-time bonus total; the builder blocks
    release until they match, unless the GM ticks **Override** (GM
    authority). A profession taken later, between evolutions, brings the
    distribution its offer set.
  - **Evolution refills HP, MP and Stamina** and applies the chosen options'
    one-time bonuses. An evolution released before this rule keeps working
    as one choice, and stored logs replay unchanged.
  - Skill selections trigger from **class level**. XP needed per level uses
    the character's **current grade**. Level 240 is the campaign cap for now.
- Every character starts with the race skill **Identify (Common)** and 3 class
  skills from their starting class.

## 3. Grades and pacing

Pacing target: ~6 race levels per session (range 4–8), 40-session campaign.
Evolutions are **held** at each threshold until the GM releases them. Nothing
banks while they wait: XP overflows to the track that isn't capped yet, and is
lost once both are (§2).

| Grade | Race levels | Reached by session | Selection interval | Capstone level | Rarity ceiling | Theme |
| --- | --- | --- | --- | --- | --- | --- |
| G | 0–4 | 1 | none (starting kit) | — | Rare | Dull aluminum |
| F | 5–14 | 1 | every 5 class levels (5, 10) | 10 | Rare | Dull bronze |
| E | 15–49 | 3 | every 5 (15…45) | 45 | Epic | Shiny copper |
| D | 50–99 | 9 | every 10 (50…90) | 90 | Ancient | Shiny silver |
| C | 100–149 | 17 | every 10 (100…140) | 140 | Legendary | Shiny gold |
| B | 150–199 | 25 | every 10 (150…190) | 190 | Legendary | Shiny platinum |
| A | 200–240 | 34 | every 10 (200…240) | 240 | Mythical | Prismatic diamond |

Total: 29 skill selections + starting kit. S-grade and godhood are out of scope
for now but the data model must not block adding grades.

Theme note: silver and platinum look alike on screens. Platinum gets a cooler,
blue-white tint and a heavier brushed texture so the change is visible.

## 4. Stat budget per level (same for every class)

Points per level of each track (Luke, 2026-10-31: all three tracks give
stats, at three times the old totals so each track has room for a real
shape; the D&D feel comes from the dice, §7). Defaults, set in rules
settings. Until a character has a profession, its class level grants the
profession's share too.

| Grade | Class (per class level) | Profession (per profession level) | Race (per race level) | Total |
| --- | --- | --- | --- | --- |
| G | 8 | 5 | 5 | 18 |
| F | 11 | 7 | 6 | 24 |
| E | 16 | 10 | 10 | 36 |
| D | 24 | 15 | 15 | 54 |
| C | 36 | 23 | 22 | 81 |
| B | 54 | 33 | 33 | 120 |
| A | 80 | 50 | 50 | 180 |

Worked example at G (Luke's): class +1 Str, +2 Agi, +3 Int and 2 free (8);
profession +1 Int, +1 Wis, +1 Vit and 2 free (5); race +2 Per, +2 Int and 1
free (5). One level of each gives 18 points; Int, the focus, gets 6 of them
(+0.6 shown), the rest creep up by tenths, and 5 are the player's to place.
Each track's distribution decides how its points split between stats and
free points.

A campaign created before this table keeps its old numbers (class spread 6
… 60 plus free points per race level, no profession share, professions from
E) until the GM switches to these in rules settings; the switch applies
from the next level-up.


- Class spread follows the class's stat weights. Each point goes to the stat
  furthest below its weighted share of all spread received so far (ties in
  stat order), so totals are exact every level and fair over time (D35,
  Luke approved).
- Free points: assigned points **lock**; later level-ups grant new, unlocked
  points. The GM can override. **Any amount at once (Luke, 2026-10-31):** the
  player spreads any number of their unassigned points in one go, across
  every level-up that is waiting, reviews and confirms once, and may keep
  the rest for later. The oldest waiting level-up's points are used first,
  so history still shows each level-up's points.
- At each evolution the chosen options set every track's distribution for
  the new grade (§2), which the GM builds guided by the practice log.
- **Reference while building (Luke, 2026-10-31):** the Evolutions page shows
  a table of the books' options (`docs/reference/primal-hunter/evolutions.csv`:
  Jake's class and profession picks with per-level stats, their totals and
  their shape in percent) and the campaign's own earlier options; **Use
  this shape** fills an option's distribution with that shape scaled to the
  step's budget (whole points, exact total). The books' passed-over options
  and race numbers are not in the table yet (not found, 2026-10-31).
- **Bonuses (Luke, 2026-10-22):**
  - **Titles** give a set percentage bonus (the GM sets it per title; a title
    may also give flat stats). Characters can earn many.
  - **Items** give flat stat bonuses only, never percentages. The total item
    bonus on a stat is capped at **20% of that stat's base value**; anything
    above the cap is ignored and shown as capped.
  - **All percentages are additive**, never compounding: they are summed, then
    applied once. Effective stat = (base + capped item bonus) × (1 + sum of
    title percentages). Example: base Vitality 100, items +30 (capped to +20),
    titles +10% and +5% → (100 + 20) × 1.15 = 138.
  - **No cap on title percentages** (Luke, Q42): titles are rare and hard
    to earn. The config may still set one, but the default is none.
- Check values (all tracks leveling together, starting total 90, the table
  above): total stats = 162 at level 4, 402 at 14, 1,662 at 49, 4,362 at 99,
  8,412 at 149, 14,412 at 199, **21,792 at 240** (D301). A campaign on the
  old numbers: 194 at 14, 614 at 49, 1,514 at 99, 2,864 at 149, 4,864 at 199,
  7,324 at 240.

## 5. XP

- The GM awards XP as a **number** per fight/event/task.
- Default split: even percentage across the chosen participants; the GM can
  include/exclude party members and adjust percentages before confirming.
- Class XP comes from fights and challenges; profession XP from crafting and
  profession acts. Race level is derived.
- Optional bonus for defeating enemies above the character's level
  (default +10% per level of difference, capped at +100%).
- XP needed per level triples each grade (the books' ×3): G 100, F 300,
  E 900, D 2,700, C 8,100, B 24,300, A 72,900. The GM ramps awards to match;
  the "typical session ≈ 6 levels" helper shows the amount for each grade.
- **XP across grades:** defeating something one grade below the character
  gives ⅓ of the award; two or more grades below gives **0 XP** (no farming
  weaker grades). The app shows the GM a "typical session ≈ 6 levels"
  helper.

**Shares are percentages (Luke, 2026-10-31):** the GM types the total XP;
each chosen participant starts at an even, whole-number percentage (the
remainder of 100 goes one point each to the first participants: 34/33/33);
the GM types any participant's percentage and **nothing else changes on its
own**; the box shows the running total, and the award cannot be confirmed
until the percentages total exactly 100. **Even split** resets them. Each
row shows the XP its percentage gives, rounded so the shares add up to the
total exactly (largest remainder first). This holds wherever shares are
set by hand (quick and full Award XP).

**XP award box (Luke, 2026-10-30):** each participant's row shows their
grade, levels, XP now and per level at their grade, and XP to the next
level; the typed award shows each share and roughly how many levels it is
per player, with a reference line ("F: 1 level = 300 XP; a typical session
≈ 6 levels = 1,800 each").

## 6. Skills

- **Rarity ladder:** Inferior → Common → Uncommon → Rare → Epic → Ancient →
  Legendary → Mythical (Divine reserved). Unique is a tag for one-of-a-kind skills.
- **Selections:** at the class levels in §3. Menu of 3–4 options, built by the
  GM (often from imported files Claude drafts) using the practice log. The
  level-up can happen mid-session; the choice can wait for downtime.
- **Building an offer (Luke, 2026-10-31).** The skill-offer builder shows
  the chosen character's whole standing beside the menu, so offers build on
  what they have and what they practise: grade; class, profession and race
  levels; stats (base, bonuses, total) and unassigned free points; every
  skill with rarity, marks, cost and kind; titles; equipped items; the
  profession; and the practice log summary (what they have practised, with
  counts, the most-used skill pairs, recent entries). The co-DM (§11) drafts
  options three ways: **from a stat** (one of the nine: a skill built around
  it), **from a skill** (one of theirs: an option that improves it or adds
  to it), or **from a direction** the GM types. Drafts stay within the
  selection's rarity ceiling, meet the capstone rule when it applies, avoid
  names the character already has, carry a cost when they are spells, and
  land in the menu as editable drafts; nothing reaches the player until the
  GM offers the menu.
- **Passed-over options stay available.** Every later menu lists the new
  options first and older unchosen options below them (scrollable); still
  one pick per selection. An option leaves the list when chosen, withdrawn by
  the GM, already owned, or above the current rarity ceiling.
- **Capstone:** the last selection before each evolution must include at
  least one option at the grade's rarity ceiling.
- **Profession options** appear inside class menus once a profession exists.
- **Evolutions rarely transform skills.** Transforms are optional (config
  minimum 0). When two compatible skills have been used together often enough
  (the merge alert), the evolution builder prompts the GM to offer that merge
  as part of the evolution.
- **Evolutions re-rate skills (Luke, Q43; Q56/Q64).** What was Rare at
  D-grade is not Rare at C-grade, so every evolution includes a re-rating of
  every skill the character keeps. Nothing drops on its own: the evolution
  builder lists each skill at the rarity it had going into the evolution, the
  GM sets each one's new rarity (raise within the new grade's ceiling, keep,
  or lower, never below Inferior) and approves the list, and the evolution
  cannot be released until that approval is given. **Identify never changes** (§7).
  The skill's text and effects do not change (same power, new label), and a
  lowered skill keeps all its marks, so a well-practised skill may climb
  straight back with its next upgrade (after which it starts at 0). The
  player reads, in these words (Luke, Q97): "While once powerful and rare
  for your previous grade, the power and rarity of your skills are less in
  comparison to your current grade. Some skill rarities have been adjusted
  to amend this."
- **Spells are skills with costs (Luke, 2026-10-30).** Any skill (per name
  and rarity in the library) can carry a cost (mana, stamina or health, an
  amount), a cooldown, range and casting notes, and a "spell" tag; the GM
  creates them in the skill library. A player taps **Cast** on their phone:
  the pool goes down (refused when it is too low), and the use is logged as
  practice for the GM's review; the GM can undo or adjust. Cooldowns are
  shown, not enforced. A copy the GM has hand-written can also carry its own
  cost, cooldown, range and casting notes for that character (Luke, Q85);
  **Use library text** returns it to the library's.
- **Skill names:** the System gives the official name; the player may add a
  nickname ("Jake Juice"). Show both.
- **Skill library (Luke, Q37):** one entry per skill name **and rarity**, so an
  upgrade picks up the higher rarity's text automatically. Editing a library
  entry updates every character's copy the GM has not personally edited. A
  copy the GM has hand-written keeps its text through library edits and
  upgrades until the GM presses **Use library text** (Q50, Q51). A downgrade
  at evolution never changes a copy's text. A
  skill's **effects** text is shown to its owner (never to other players), like
  the books' skill descriptions.

### Mastery marks (upgrades outside selections)

A mark is earned when a skill is used in a way that mattered (risk, creativity,
turning point). GM confirms marks in the end-of-session review.

| Upgrade | Marks |
| --- | --- |
| Inferior → Common | 3 |
| Common → Uncommon | 4 |
| Uncommon → Rare | 6 |
| Rare → Epic | 8 |
| Epic → Ancient | 10 |
| Ancient → Legendary | 12 |
| Legendary → Mythical | 15 |

- Max one mark per skill per session (a montage focus counts as that mark).
- A skill at its grade's rarity ceiling banks marks until the next evolution.
- **Every upgrade starts at 0 marks** (Luke, 2026-10-22): an upgraded skill
  is new to the character, so there is no familiarity to carry. That covers
  an upgrade by marks (extra marks beyond the threshold are not kept) and
  any evolution transform. Only a skill that drops a rarity at evolution
  keeps its marks: it is the same skill with a lower label.

### Merges

- Unlocks when two skills have been logged working together 3 times.
- Both skills must be at least Uncommon. Max one merge per character per grade.
- Result: one skill, one rarity above the higher of the two, doing both jobs.
  Originals are consumed; marks start at 0.
- The GM sends a merge as an offer: the player accepts or declines it on
  their screen, and declining keeps both originals (Q62).

## 7. Play tools

- **Resolution:** ratio odds, chance = yours ÷ (yours + theirs). The app
  rolls and shows results.
- **Dice (Luke, 2026-10-31: "keep the D&D feel").** A campaign setting,
  **Rolls: app odds** (above, the default) or **d20 + modifier**. With d20:
  each side rolls a d20 and adds its **roll modifier**, higher total wins.
  **Meets beats (Luke, 2026-11-01): a tie goes to the attacker** (the side
  that acts), with no re-roll; against a set target, meeting it succeeds. The roll modifier is +3 for every doubling of the stat
  over 10: round(3 × log2(stat ÷ 10)), using the stat with its bonuses, and
  a stat below 1 counts as 1. So 10 → +0, 20 → +3, 30 → +5, 80 → +9,
  5 → −3. Odds stay within about 3 points of app odds for an attacker
  with the higher stat (twice the other's: 66% against 67%; three times: 74%
  against 75%), an even match gives the attacker 52.5%, while the numbers
  stay D&D-sized (a main stat's modifier is about +6 after session 1, +18 at
  the top of E, +29 at the cap). Grade walls apply as below, with one grade
  apart meaning **−5** to the lower side's modifier instead of ×⅓. Anyone
  may roll a real d20 and type the number (1–20) or tap **Roll** on their
  phone or the console; the GM does the same for NPCs and monsters; results
  show each die, modifier and total, and whether a die was typed or rolled
  by the app. With d20 on, each stat on the sheet shows its modifier.
- **Grade walls (default mode, Luke 2026-10-22).** A higher grade is a
  different order of being.
  - **Same grade:** plain ratio odds.
  - **One grade apart:** the lower side's stat counts ×⅓ in the roll, and its
    hits deal ⅓ damage. Only a strong late-stage lower grade against a weak,
    barely evolved higher grade has a real chance.
  - **Two or more grades apart:** no roll. The higher grade succeeds, and the
    lower grade's attacks deal no damage. Players see only the result, with
    no explanation line (Luke, Q97: the effect says enough).
  - **No strength in numbers across grades:** lower-grade characters cannot
    pool their power against a higher grade; each acts alone, and anything
    two or more grades below cannot touch it at all. A thousand G-grades are
    nothing to an A-grade.
  - **A fight against a higher grade is a clock, never one roll.** With ⅓,
    a peak E against a fresh D wins about 24% of single rolls but about 10% of
    a best-of-five fight; a mid-E against a mid-D about 2%.
  - Other modes stay available in settings: none (pure ratio odds); grade
    multiplier per 10 points (G×1, F×3, E×5, D×10, C×20, B×40, A×80).
- **Progress clocks** with N segments. **Montage:** available when a clock is
  half filled with no failures; player gives a one-line focus (saved to the
  practice log); GM narrates the rest and adds one cost.
- **Practice log:** quick-add (character, action, skill/stat), end-of-scene
  prompt (the GM's console walks the party, and each player's screen asks
  what they practised, for the GM to review; Q63), end-of-session review (repeats flagged, skill pairs counted, marks
  confirmed), selection alert (within 5 levels), merge alert.
- **Titles:** percentage stat bonuses (optionally flat stats too), awarded by
  the GM, shown to the player with System-style text. Rules in §4.
- **Identify (Luke, 2026-10-31): it works or it doesn't, and it stays
  basic.** Every character keeps **Identify (Common)** for good: it earns no
  marks and is never upgraded, merged or re-rated. Each entity has **one**
  Identify text, written by the GM in the bestiary; an entity made earlier
  with several rarity tiers keeps its lowest tier as that text and the
  other tiers in the GM's notes (nothing lost). Players never use Identify
  in the app. When a player identifies something at the table, the GM
  clicks **Identified by…** on that entity and ticks the characters; each
  gets an **Identify notification** that puts that entity front and centre
  until they close it, and it then stays in their **bestiary**, grouped by
  the categories the GM creates in the bestiary (one category per entity,
  otherwise Uncategorized). Whether it worked is decided at that moment by
  the range rule below and kept: an entry that showed `[??? – lvl ???]`
  stays that way until the GM marks it identified again (they look again
  later). The text shown is the entity's current Identify text, so the GM's
  corrections reach it. Skills that shroud a creature from Identify, and
  skills that pierce a shroud, may come later; they are not part of this.
  Player screens never receive an entity the GM has not marked identified
  for that character, nor its GM name, notes or stats. **Who can be
  identified:** anything of a lower grade always; nothing of a higher grade;
  the same grade only if its level is at most 1.5 × the viewer's level.
  Otherwise Identify shows `[??? – lvl ???]`. The viewer's level is their
  race level; targets without a grade and level (a place, an energy) are
  always in range; an entry out of range keeps its name in the bestiary
  with `[??? – lvl ???]` instead of its text (Q48). So a level-0 character
  identifies nothing of its own grade above level 0 until its first
  level-up (Q52).
- **Quests:** text, timer/day counter, and an optional **World Stability %**
  (starts at 100) with GM-defined rules (action tags → deltas) and a
  visible/hidden toggle. **Hidden quests:** when one exists, the affected
  players get a System notice that a hidden quest exists and can be
  triggered, with no details: the whole party, unless the GM names
  characters; the notice appears again if the quest is hidden again or
  reopened (Q47).
- **No hunger tracker** (Luke, Q68): like ammo, hunger is narrated now and
  then to ground the players, never tracked by the app.
- **Items:** rarity, description, effects (flat stat bonuses only, capped per
  §4); equipment slots (Zogarth's 10):
  2 rings, necklace, chest, legs, boots, bracers, mask, cloak, gloves; plus
  weapon slots (main hand, off hand). Inventory, a configurable currency, and
  giving/trading between players and the GM. A player's trade with the GM
  asks only for currency (the GM offers items from the GM side); between
  players a proposal may ask only for items the asker has seen (held, worn,
  or offered in a trade), so it reveals nothing about the item library or
  what the other player holds (Q44, Q45, Q55). Players see their own Credits
  history (Q65).
- **Factions** are GM-only until the GM reveals one; a revealed faction
  shows players its name and standing (Q69).
- **Player log:** every change the GM makes to a character (items, Credits,
  stats, pools, skills, titles, quests, overrides) reaches the player as a
  notification, and the player's main screen keeps a running log of them,
  newest first, beside the full history. View as shows the GM exactly what
  the player sees, pop-ups and log included (sound muted).
- **Notes:** player private journal, party shared notes, GM private notes;
  tags linking notes to characters, NPCs, regions, quests; search. The GM
  cannot read a private journal entry unless the player marks it shareable.
- **Logging for Claude:** the app autosaves a running session log (practice
  entries, notable events, shareable notes, XP, level-ups, quest and stability
  changes) to the exports folder every few minutes and on quit, plus a full
  report at session end. "Notable events" = level-ups, selections,
  evolutions, titles, mark upgrades, merges, item transfers, GM broadcasts,
  stability changes.
- **GM authority (Luke, Q60):** the GM can add, change, send, override and
  overrule anything, whenever. Where the app enforces a rule, the GM has an
  override (a new, logged, undoable event), including setting a character's
  level, XP and grade directly with a warning that lists what the change
  skips (Q59). Two guarantees stay absolute: players never receive GM-only
  data, and the event log is never rewritten.
- **Broadcasts** go out when the GM sends them (scheduling by in-game day
  stays optional). Each can show for a set time or stay as a banner until the
  GM removes it (Q60).
- **Backups and exports** carry the event log and the portraits folder
  (Q40).
- **GM security:** GM actions always require a GM key that the desktop app
  injects into its own window. The key never appears in the join URL or QR.
  The server checks Origin on WebSocket upgrade and denies GM HTTP routes by
  default.

## 9a. GM console layout (Luke, 2026-10-30)

**Campaigns home (Luke, 2026-11-01).** The GM app starts on a Campaigns
home, not inside a campaign: every campaign with its name, when it was last
opened and its characters; **Open**, **New campaign**, **Restore** from a
backup or a downloaded file, and **Delete**. Delete asks for the campaign's
name, then moves it to a Deleted list (its files kept, restorable) instead
of erasing it. Until a campaign is open, players' phones show "Waiting for
the GM to open a campaign". Test and demo campaigns are deleted this way
before the real campaign starts, so there is no switch-over for old ones.

No single long page. Once a campaign is open the console shows its **home dashboard**: the campaign
and session (day, session running or not), the join address and QR, one card
per character (portrait, grade, levels, XP to next level, pool bars), and
what needs the GM (selections waiting, evolutions to build, practice drafts,
merge answers, players' requests), each a link to where it is handled. Four
tabs hold everything else, each a set of panels instead of one scroll:

- **Session:** the party at a glance with a quick **Award XP**; the co-DM
  (quick responses, suggestions, listening, generation, loading screen);
  encounters and contests; quests and World Stability; broadcasts;
  shops; the Credits ledger; trackers (regions and factions); content import
  (co-DM generations are previewed and approved here, mid-narration); the
  change log with undo; the System feed. Session notes sit inside the co-DM
  panel; View as is the bar in the header, on every tab.
- **Progression:** the full XP award; skill offers; marks review; merges;
  professions and each track's per-level stats; the practice log review.
- **Evolutions** (its own tab, Luke 2026-10-31): who is at or near the
  threshold, and per character the evolution builder: the class,
  profession and race steps with option cards, a budget meter per option
  (per-level total and one-time bonus), the skill re-rating list and merge
  prompts, the character's standing, and the reference table (§4).
- **Library & settings:** skills and spells, classes, races, professions,
  items, titles, NPCs and the bestiary, loot tables, the reference lists,
  rules settings, co-DM settings, campaigns and backups.

**Movable panels (Luke, 2026-10-31):** on the home dashboard and each tab
the GM can rearrange the panels to try layouts. Panels sit in a snap grid:
drag one by its header to a new spot, or use its menu (Move earlier, Move
later, Width) from the keyboard; widths are a third, a half or full. Each
page's layout is saved on that device; **Reset layout** restores the
default. A panel added by a later release appears in its default spot, and
a saved layout naming a panel that no longer exists ignores it. Player
screens keep their fixed layout.

## 9. Status screen (player sheet layout)

Follows the books' status window, in this order; values update live. The
character's portrait, if any, sits at the top (Q40).

```
Status
Name: <name>
Race: [Human (F) – lvl 12]
Class: [<class name> – lvl 14]
Profession: [<profession name> – lvl 10]      (row hidden until they have one)
Health Points (HP): 340/400
Mana Points (MP): 210/210
Stamina: 180/200
Stats
Strength 2.3 · Agility 3.1 · Endurance 2.0 · Vitality 4.0 · Toughness 1.8
Wisdom 2.1 · Intelligence 1.4 · Perception 3.7 · Willpower 1.2
Free points: 3   [Assign]
Titles: [Forerunner], [Rapid Spread]
Class Skills: [Name (Rarity)] …   (rarity-colored, nickname shown beside)
Profession Skills: …
Race Skills: [Identify (Common)]
```

- A framed "System window": translucent panel, thin glowing border, the grade
  metal as the frame and accent, monospace-leaning headings, bracketed names.
- Notifications use the books' wording: `*'DING!' Class: [Archer] has reached
  level 5 - Stat points allocated, +3 free points*`.
- Supported viewports: 1366×768 and 1920×1080 laptops; 390×844 phones must
  remain usable (single column).
- Theme check: silver and platinum accent colors differ by at least ΔE 10.
- **Evolution on the player's screen (Luke, 2026-10-31):** an **Evolution**
  tab is always there, locked and greyed out, so players know it exists.
  When the GM releases their evolution it lights up all over, the big
  exciting thing it is: the tab and the status window glow and pulse in the
  next grade's metal, a System pop-up announces it (`[Evolution available]`),
  with a sound unless muted, and it keeps drawing them in until they open
  it. With reduced motion it is a strong static highlight instead. Inside,
  the three steps (class, profession, race) show option cards in the books'
  style: name (rarity), a short description, the per-level stats ending in
  free points, and the one-time bonus; the player picks one per step,
  reviews all three, and confirms once. Nothing about an evolution reaches
  the player before the GM releases it.

## 10. Starting classes (the books' six; Luke 2026-10-22)

Every class gets the same budget (§4); the books' per-level stat lines become
the class weights. Each starts with two Inferior proficiencies and one Common
signature skill. Archer's three are the books' own; Healer's are from the fan
wiki; the Warriors' and Caster's are originals in the same style. Write
original description and flavour text for every skill.

| Class | Weights (from the books' per-level lines) | Starting skills |
| --- | --- | --- |
| Warrior (Light) | Agi 2, End 1, Str 1, Vit 1 | Basic Light Weapons (Inferior): rapiers, daggers, hatchets, thrown weapons · Basic Footwork (Inferior): dodging and evasion · Swift Strike (Common): a fast strike that is hard to read |
| Warrior (Medium) | Agi 1, End 1, Vit 1, Str 1, Tough 1 | Basic Weapons (Inferior): most light and heavy weapons · Basic Guard (Inferior): parrying and blocking · Measured Blow (Common): a balanced strike that exploits an opening |
| Warrior (Heavy) | Str 2, Tough 1, Vit 1, End 1 | Basic Heavy Weapons (Inferior): two-handed weapons and weapon-and-shield · Basic Shield (Inferior) · Brace (Common): plant your feet to absorb a blow or hold a line |
| Archer | Per 2, Agi 1, End 1, Str 1 | Basic Archery (Inferior) · Basic One-Handed Weapon (Inferior) · Archer's Eye (Common) |
| Caster | Int 2, Wis 1, Will 1, Per 1 | Basic Catalyst Proficiency (Inferior): staves, idols, relics, wands · Mana Bolt (Inferior) · Mana Sense (Common): feel mana and spellwork nearby |
| Healer | Will 2, Wis 2, Int 1 | Basic Magic-Tool Proficiency (Inferior) · Heal (Inferior) · Regenerate (Common) |

Short GM-facing descriptions, paraphrased: Light: speed, evasion, finesse.
Medium: balanced, wide weapon range. Heavy: power and survivability, few
ranged options. Archer: ranged, fast and flexible. Caster: non-attuned magic,
wide but limited, fragile. Healer: mends, cleanses and supports; weak alone.

## 8. Tutorial (first content pack)

Five sessions (levels 0–30), 30 in-game days, on a colossal cosmic humpback
whale with its own star and moons. Players are cell-sized; terrain is anatomy.
They believe they are purging an evil curse; they are actually the infection
and the curse is the whale's immune response.

- Quest: "The world is dying. Find what is killing it. Delve to the heart of
  the world and purge the infection. Time remaining: 30 days."
- Regions: The Crown (snout knolls, spawn) → Rake Canyons (old scar canyons) →
  Twin Spouts (blowholes; descend on the inhale) → Stormlung (airway caves,
  Beast Lord 1) → Red Rivers (vessels, Beast Lord 2, the reveal) → Marrow Halls
  (Beast Lord 3) → The Drum (heart, finale).
- World Stability drops when they cleanse curse zones or kill immune
  "pale hunters"; rises when they kill System-placed beasts.
- Identify tiers on the curse energy: Common "[Malignant Miasma]", Uncommon
  "[Fever]", Rare "[The Host's Response]".
- Title hint: "[Rapid Spread] — You have propagated through the Host faster
  than any before you."
- NPC survivors form factions; survivors become the Earth-arc cast.
- The tutorial pack's hidden quest "The Host's Response" imports switched
  off, so players get no "a hidden quest exists" notice until the GM turns
  it on (Q72).

## 11. Co-DM: live listening and generation (Luke, 2026-10-25)

Goal: "no loading screens". Claude listens along, keeps the session log,
and offers the GM things to generate or throw in; the GM picks, generation
runs while the GM narrates, and nothing reaches players until the GM
approves it. Example: the party says they want an herbalist; the GM clicks
"Generate herbalist shop", walks them across town, and approves a shop with
a name, a keeper NPC, wares and a hook.

- **Setup:** Luke's own Anthropic API account and key (pay-as-you-go,
  separate from the Claude subscription). The key is entered in the GM app's
  settings, stored encrypted on the GM laptop, never in the repo, never sent
  to players. A spend counter shows the session's API cost. Without a key,
  the rest of the app works and the co-DM panel says what it needs.
- **Models:** a fast, cheap model for listening and suggestions (Claude
  Haiku) and a stronger one for generation (Claude Sonnet); both settable.
- **Listening:** a mic toggle on the GM console with a clear indicator, and a
  "the System is listening" mark on players' screens while it is on (the
  players have agreed). Speech is transcribed on the laptop (the Claude API
  does not take audio); audio is never saved, only text. The transcript is
  GM-only, kept per session in the campaign folder.
- **Who said what:** each player can enrol a short voice sample, and
  transcript lines get a speaker when the match is confident. Attribution in
  order of trust: things done in the app (a contest roll for a character),
  the GM naming the character, the voice match.
- **Practice drafts:** the co-DM drafts practice entries from the transcript
  (character, skill, what happened, quote, time, confidence) into the
  end-of-session review. Nothing counts until the GM confirms; marks stay
  one per skill per session. Things done in the app log practice directly.
- **Suggestions:** every minute or two the co-DM reads the recent transcript
  plus the campaign context (party, region, NPCs, shops, quests) and offers
  a few chips with the quote that prompted them: **Generate** (a shop, NPC,
  place, encounter, item or quest hook the table just mentioned),
  **Complication** (chaos to throw in), **Callback** (bring back an earlier
  NPC or thread). A text box lets the GM ask for anything directly.
- **Generation** writes content in the existing format
  (`docs/CONTENT-FORMAT.md`) and goes through the existing preview and
  approve import, so the rules' checks apply (flat item bonuses, the 20% cap,
  rarity ceilings, grades). Kinds: shops (name, keeper NPC, wares with
  prices, an optional quest or complication), NPCs, places, encounters
  (bestiary entries at sensible grades), items, quest hooks.
- **Quick responses (Luke, 2026-10-30):** ten buttons in two fixed rows on
  the co-DM panel, keys 1–0, so the GM learns them by feel.
  - **Slots 1–5 never change:** 1 **Yes, and…** (it works, plus something),
    2 **Yes, but…** (it works, at a cost), 3 **No, but…** (it doesn't; here is
    another way), 4 **In character** (a few lines in the voice of the NPC
    being spoken to, with a legend, rumour or hook where it fits), 5
    **Twist** (something unexpected happens). Names and the instruction
    behind each can be edited in settings; these are the defaults. The
    setup is kept **per campaign** (Luke, Q79): a new campaign starts from
    these defaults.
  - **Slots 6–10** are the co-DM's picks (the suggestion chips), in stable
    positions: a new pick fills an empty or dismissed slot and never
    reshuffles the others.
  - A button answers the most recent player question or attempt, shown as
    the quote it answers; clicking a transcript line points the buttons at
    that line instead, and with listening off the GM types the line.
  - Each answer is one line the GM can say as-is plus 2–3 short beats (a
    hook, a detail, a name) to riff on. Answers are made on click with the
    fast model and appear as they are written; **Richer** re-asks the strong
    model. Nothing is pre-drafted (Luke chose click-only).
  - **Keep** saves an answer (or any part of it) as a GM lore note tagged to
    the NPC, place and session; the co-DM includes kept lore for the NPC and
    place in later prompts and does not contradict it. Lore stays GM-only
    until the GM presses **Share with the party** on the note, which makes
    a party copy (Luke, Q81).
- **Skill-offer drafts (Luke, 2026-10-31):** from a stat, from one of the
  character's skills, or from a typed direction (§6 "Building an offer"),
  with the character's standing and practice summary in the prompt. Every
  draft is checked against the rules after it is written (rarity ceiling,
  capstone, duplicate names, a spell without a cost) and flagged until the
  GM fixes it.
- **Story ideas (Luke, 2026-10-31):** Luke jots plot hooks and story ideas
  on his phone anywhere, on a private page outside the app and the repo
  (the app only runs on the home network). The GM app has a GM-only
  **Ideas** board (Library & settings): add, edit, tag, pin, mark used,
  search. **Import** takes that page's export file or pasted text (one idea
  per paragraph), previews, and skips ideas already imported (same id).
  The co-DM includes a few relevant unused ideas (by kind, tags, and the
  current place and NPCs; bounded) in generation, suggestion and
  quick-response prompts as hooks it may weave in, and says which idea a
  result used; approving that result marks the idea used (the GM can undo).
  Export format, version 1:
  `{ "format": "the-system-ideas", "version": 1, "exported": "<ISO time>",
  "ideas": [ { "id", "text", "kind", "tags": [], "source", "created",
  "used" } ] }`, where `kind` is one of hook, npc, place, item, quest,
  twist, other; `source` is free text (what inspired it) and may be empty.
- **Shops** are GM-side: the GM narrates, and a purchase is a GM trade that
  the shop's price list fills in.
- **Loading screen:** a System-styled broadcast ("[The System is
  constructing the area…]") the GM sends while something generates; it
  stays until the GM removes it, or until the generated content is approved
  if the GM chose that.
- **Prepare ahead** (optional): when the table heads somewhere, the co-DM
  drafts likely content in the background, ready to approve.
- **Memory:** approved content is ordinary campaign data, so later sessions
  can call back to it; at session end the co-DM writes a summary (what
  happened, who did what, open threads, NPCs met) into the session log.
- **Limits:** the co-DM never changes the campaign on its own; every change
  is the GM's approval, and GM-only rules cover all of it. Build runs never
  call the paid API: AI and speech sit behind interfaces with recorded
  fixtures for tests, and Luke checks the live path with his key.


## 11a. Claude dock: a floating assistant on every GM page (Luke, 2026-11-28)

Goal: Claude is one click away while the GM builds, without leaving the
page. Example: the GM is adding a class, opens the dock and asks for a
description in the campaign's tone; the draft comes back with **Insert into
Description**, and Save stays the GM's.

- **Where:** every page of an open campaign in the GM app: the home
  dashboard, all four tabs, every library form and dialog. Not on the
  Campaigns home, and never on players' screens: nothing from the dock goes
  into a player-bound frame (canary).
- **Look and movement:** a slim **Claude** tab on the right edge. Click it
  or press **Ctrl+K** (editable in co-DM settings) to open the dock along
  the right edge, full height, about 380 px wide; docked, the page narrows
  beside it instead of being covered. Drag its header to float it anywhere
  as a window over the page; drag it back to the right edge to dock again.
  Resize from its edges; **Esc** or the tab collapses it. Docked or
  floating, position and size are remembered on the device, and a saved
  spot off a smaller screen is pulled back into view. Confirm dialogs open
  above it.
- **Separate from the co-DM panel** (Luke, 2026-11-28): the co-DM panel
  stays where the GM placed it, for live play (listening, quick responses,
  suggestions); the dock is for prep and editing. They share the API key,
  the model settings and the spend counter, where the dock has its own
  line.
- **What it knows** (Luke: "Within the campaign it should know everything.
  That way it can keep similar style and tone across creations."):
  - The page: which page and panel, the record being edited with every
    field including unsaved changes, and what is selected. A line at the
    top of the dock says what it is looking at.
  - The campaign: everything the GM can see: rules settings, classes,
    races, professions, skills and spells, items, titles, the bestiary and
    its categories, NPCs, places, regions and factions, quests and
    encounters, lore notes, story ideas, characters (sheets, levels,
    skills, inventories), session notes, recaps and the change history.
  - Never: players' journal entries not marked shareable (Q7: the GM can't
    read them, so neither can the dock), the API key, audio (never stored).
    Raw session transcripts are not sent whole; the dock searches them when
    a question needs them.
  - **Voice and style:** a campaign note in Library & settings that the
    dock reads first: tone, naming patterns, things to avoid. It starts
    empty; the dock can draft one from the campaign's existing content for
    the GM to edit and save.
  - **Size and cost:** the campaign context leads every request and is
    prompt-cached, so follow-up messages reuse it cheaply. When the
    campaign is too big to send whole, the dock sends a compact index of
    every record (kind, name, one line) plus the full open record and
    whatever it looks up by name or searches. Each message's cost shows on
    the spend counter.
- **What it can do:**
  - **Chat:** answers stream in; threads are kept per campaign (New chat,
    earlier threads listed); it uses the generation model (Sonnet by
    default), settable for the dock.
  - **Insert:** a draft that fits a field on the page shows **Insert into
    <field>** (replace, or append for long text); Undo puts the field back.
    Nothing is saved until the GM saves.
  - **Fill this form:** asked to fill in or revise the open form, it
    proposes several fields at once as a before/after list; the GM can
    untick fields, and **Apply** puts the rest into the form, still
    unsaved.
  - **Create records** (Luke, 2026-11-28): asked for new things ("three
    bandit NPCs for the river crossing", "a fire-themed caster class"), it
    drafts them in the content format (`docs/CONTENT-FORMAT.md`) and shows
    them through the existing preview and approve import, so the rules'
    checks apply (budgets, rarity ceilings, grades, the 20% cap); a flagged
    draft can't be created until fixed. **Create** adds them; nothing is
    created without that click. Kinds: classes, races, professions, skills
    and spells, items, titles, NPCs, places, bestiary entries, quests,
    encounters, lore notes, story ideas.
  - **Never:** edits or deletes a saved record except through the open
    form (Fill, then the GM's Save), changes a character's XP, levels,
    stats, pools or inventory, or sends anything to players (shares,
    handouts and broadcasts stay the GM's buttons).
- **Without a key** the dock still opens and says what it needs, with a
  link to co-DM settings. An API or network error shows in the dock and
  nothing is half-applied.
- **Tests:** as in §11, the dock sits behind the AI interface with recorded
  fixtures; runs never call the paid API, and Luke checks the live path
  with his key.
