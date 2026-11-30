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
const CREATE_REQUEST =
  /\b(skill|item|weapon|armou?r|title|quest|npc|bestiary|monster|creature|shop|place|region|note|idea|backstory|story|description|class|race|profession|encounter|reward)s?\b/iu;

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
  const named = characterNames.find(
    (n) => n.trim() !== '' && new RegExp(`\\b${escapeRe(n.trim())}\\b`, 'iu').test(question),
  );
  if (named === undefined) return null;
  if (!NUMBERS.test(question) || !CHANGE.test(question)) return null;
  if (CREATE_REQUEST.test(question)) return null;
  return (
    `The dock can’t change ${named}’s XP, levels, stats, pools or inventory: ` +
    'those changes stay yours to make in the console, where each one is logged.'
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
