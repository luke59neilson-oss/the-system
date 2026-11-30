// MX.6 (DESIGN §11a "Never", D369): the dock never changes a character's
// XP, levels, stats, pools or inventory. A question asking it to, naming one
// of the campaign's characters, is answered with the reason and never
// reaches the model (so it costs nothing and no draft can do it).

const NUMBERS =
  /\b(xp|experience|levels?|level up|stats?|strength|agility|endurance|vitality|toughness|wisdom|intelligence|perception|willpower|health|mana|stamina|pools?|hp|inventory|credits?|gold|free points?)\b/iu;
const CHANGE =
  /\b(give|grant|award|add|remove|take|set|raise|lower|increase|decrease|reduce|change|bump|level up|subtract|deduct)\b/iu;
// Asking for a new record (MX.6 review, D372): "add a skill for Jake that
// boosts his health" or "write a backstory where Jake's strength…" is a
// create request, not a change to Jake, so it goes to the model; any draft
// still passes the import preview and never touches a character.
// Round 2 (D374): only "a/an/new/<number> <record>" counts, so "Give Jake
// 500 XP as a reward" or "Set Jake's level for the story" is still refused.
const CREATE_REQUEST =
  /\b(?:an?|new|some|\d+|two|three|four|five)\s+(?:[\w-]+\s+){0,2}?(skill|item|weapon|armou?r|title|quest|npc|bestiary entry|monster|creature|shop|place|region|lore note|idea|backstory|description|class|race|profession|encounter)s?\b/iu;

/**
 * The dock never changes a character's XP, levels, stats, pools or
 * inventory (DESIGN §11a "Never"). A question that asks it to, naming one of
 * the campaign's characters, is answered here with the reason and never
 * reaches the model. Returns that reason, or null.
 */
export function characterChangeRefusal(
  question: string,
  characterNames: readonly string[],
): string | null {
  if (!NUMBERS.test(question) || !CHANGE.test(question)) return null;
  // Round 2 (D383): every named character is tried as the object, not only the first.
  const named = characterNames.find((n) => n.trim() !== '' && asksToChange(question, n.trim()));
  if (named === undefined) return null;
  if (CREATE_REQUEST.test(question)) return null;
  return (
    `The dock can’t change ${named}’s XP, levels, stats, pools or inventory: ` +
    'those changes stay yours to make in the console, where each one is logged.'
  );
}

/**
 * MX.A review (D381): only a request aimed at the character counts: a change
 * verb opening a clause ("Give Jake…", "Can you set Jake’s…", "…and raise
 * Jake’s…") with the character as its object, directly or through to, from,
 * for, off or out of ("Add 5 levels to Jake’s class"). "What should I give
 * Jake at level 10?", "Take a look at Jake’s inventory and suggest loot" or a
 * question that merely mentions a character named Will goes to the model,
 * which has no way to change a character anyway.
 */
function asksToChange(question: string, name: string): boolean {
  const verb = CHANGE.source.replace(/^\\b/u, '').replace(/\\b$/u, '');
  const clause = String.raw`(?:^|[.!?:;,-]\s*|\b(?:please|can you|could you|would you|will you|you to|let's|let us|just|claude|and|then|now|also|go ahead and)\s+)`;
  // Round 2 (D383): "Bump up Jake's…", "the level of Jake", "points on Jake", "Mira and Jake".
  const object = String.raw`(?:\s+up)?(?:\s+|\s+(?:[\w'’-]+\s+){0,5}?(?:to|from|for|off|of|on|and|out of)\s+)`;
  return new RegExp(`${clause}${verb}${object}${escapeRe(name)}\\b`, 'imu').test(question);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
