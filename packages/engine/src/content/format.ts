import { z } from 'zod';
import { MAX_CASTING_NOTES, MAX_CASTING_SHORT, MAX_SKILL_COST } from '../skills/library';
import { IDEA_KINDS } from '../ideas/import';

/**
 * Content files (ROADMAP M9.2; DESIGN §6 "often from imported files Claude
 * drafts"; D9). A content file is JSON that Claude (or the GM) writes and
 * the GM imports: library entries (skills, items, titles, bestiary) and
 * per-character drafts (skill offers, evolution options). This module only
 * checks the shape. Whether a rarity, stat, slot, grade or character exists
 * depends on the campaign's rules and state; the import (M9.3) checks that
 * and shows the GM what would change before anything applies.
 *
 * Every object is strict: an unknown key is an error, so a typo such as
 * `"rarty"` is reported instead of silently ignored. Rarities, stats, slots
 * and grades are the rules config's ids (`"rare"`, `"vitality"`, `"ring"`,
 * `"E"`); characters are named by name (any case) or id.
 *
 * `docs/CONTENT-FORMAT.md` documents it with examples, and
 * `docs/content-format.schema.json` is the same format as JSON Schema
 * (generated from these definitions; a test keeps it current).
 */

export const CONTENT_FORMAT = 'the-system/content';
export const CONTENT_FORMAT_VERSION = 1;

/** Upper bounds that keep one file from swamping the GM's review. */
/** Text limits match the engine's event checks, so a file that passes imports. */
export const CONTENT_LIMITS = {
  name: 80,
  description: 2000,
  flavor: 1000,
  tierText: 1000,
  text: 4000,
  tag: 40,
  tags: 12,
  entries: 500,
  options: 10,
  tiers: 8,
  bonuses: 12,
} as const;

const name = z.string().trim().min(1).max(CONTENT_LIMITS.name);
const text = z.string().max(CONTENT_LIMITS.text);
const description = z.string().max(CONTENT_LIMITS.description);
const id = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe('An id from the rules config, e.g. "rare", "vitality", "ring", "E".');
const characterRef = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .describe('A character, by id or else by name (any case).');
const statMap = z
  .record(id, z.number().int().min(0).max(1_000_000))
  .describe('Stat id → whole points, 0 or more.');
/** Each stat at most once in a bonus list. */
const uniqueStats = (bonuses: readonly { stat: string }[]) =>
  new Set(bonuses.map((b) => b.stat)).size === bonuses.length;
const uniqueBy =
  <T>(key: (x: T) => string | undefined) =>
  (list: readonly T[]) => {
    const seen = new Set<string>();
    for (const x of list) {
      const k = key(x)?.toLowerCase();
      if (k === undefined) continue;
      if (seen.has(k)) return false;
      seen.add(k);
    }
    return true;
  };

const skillOption = z
  .strictObject({
    name,
    rarity: id,
    kind: z.enum(['class', 'profession']).optional().describe('Default "class".'),
    description: description.optional(),
  })
  .describe('One option in a skill selection menu.');

export const contentSkillSchema = z
  .strictObject({
    name,
    rarity: id,
    tags: z
      .array(z.string().trim().min(1).max(CONTENT_LIMITS.tag))
      .max(CONTENT_LIMITS.tags)
      .optional(),
    description: description.optional().describe('What the owner reads on their sheet.'),
    flavor: z.string().max(CONTENT_LIMITS.flavor).optional(),
    effects: text.optional().describe('Mechanical effects; shown to the owner only.'),
    cost: z
      .strictObject({
        pool: id.describe('A pool id from the rules, e.g. "mp", "stamina", "hp".'),
        amount: z.number().int().min(1).max(MAX_SKILL_COST),
      })
      .optional()
      .describe('What one use costs (spells, DESIGN §6). Omit for a skill with no cost.'),
    cooldown: z
      .string()
      .max(MAX_CASTING_SHORT)
      .optional()
      .describe('Cooldown as table text ("1 minute"); shown, not enforced.'),
    range: z.string().max(MAX_CASTING_SHORT).optional().describe('Range ("30 m", "Touch").'),
    castingNotes: z
      .string()
      .max(MAX_CASTING_NOTES)
      .optional()
      .describe('How it is cast (words, gestures, concentration).'),
  })
  .describe(
    'A skill library entry: one per name and rarity (DESIGN §6). A spell is a skill with a cost and the tag "spell".',
  );

export const contentItemSchema = z
  .strictObject({
    name,
    rarity: id,
    description: description.optional(),
    slot: id.nullable().optional().describe('Equipment slot id; null or omitted = not wearable.'),
    bonuses: z
      .array(z.strictObject({ stat: id, flat: z.number().int().min(-10_000).max(10_000) }))
      .max(CONTENT_LIMITS.bonuses)
      .refine(uniqueStats, { message: 'Each stat at most once' })
      .optional()
      .describe('Flat stat bonuses only (DESIGN §4: items never give percentages).'),
  })
  .describe('An item library entry.');

export const contentTitleSchema = z
  .strictObject({
    name,
    text: description.optional().describe('System-style text shown to the player.'),
    bonuses: z
      .array(
        z
          .strictObject({
            stat: id,
            flat: z.number().int().min(-10_000).max(10_000).optional(),
            percent: z
              .number()
              .min(-99)
              .max(10_000)
              .optional()
              .describe('Whole percent: 5 means +5% (the import stores 0.05).'),
          })
          .refine((b) => b.flat !== undefined || b.percent !== undefined, {
            message: 'Give flat, percent or both',
          }),
      )
      .max(CONTENT_LIMITS.bonuses)
      .refine(uniqueStats, { message: 'Each stat at most once' })
      .optional(),
  })
  .describe('A title library entry (DESIGN §4: percentages, optionally flat).');

export const contentBestiarySchema = z
  .strictObject({
    name: name.describe("The GM's own name; never sent to players."),
    label: name.optional().describe('What players see in their Identify list; defaults to name.'),
    tiers: z
      .array(
        z.strictObject({
          minRarity: id,
          text: z.string().trim().min(1).max(CONTENT_LIMITS.tierText),
        }),
      )
      .min(1)
      .max(CONTENT_LIMITS.tiers)
      .describe('Identify text per minimum Identify rarity (DESIGN §7).'),
    grade: id.nullable().optional(),
    level: z.number().int().min(0).max(10_000).nullable().optional(),
    stats: statMap.nullable().optional().describe('GM-only stat block.'),
    notes: text.optional().describe('GM-only notes.'),
  })
  .refine((e) => (e.grade == null) === (e.level == null), {
    message: 'Give grade and level together, or neither',
    path: ['level'],
  })
  .describe('A bestiary entry: something players can Identify.');

export const contentSkillOfferSchema = z
  .strictObject({
    character: characterRef,
    level: z.number().int().min(1).max(10_000).describe('The class level of the selection.'),
    options: z
      .array(skillOption)
      .min(1)
      .max(CONTENT_LIMITS.options)
      .refine(
        uniqueBy((o: { name: string }) => o.name),
        { message: 'Each option name at most once' },
      ),
  })
  .describe("A drafted skill selection menu for one character's selection (DESIGN §6).");

export const contentEvolutionSchema = z
  .strictObject({
    character: characterRef,
    options: z
      .array(
        z.strictObject({
          id: id.optional().describe('Optional; "o1", "o2"... by position when omitted.'),
          className: name,
          description: description.optional(),
          transforms: z
            .array(
              z.strictObject({
                skill: name.describe('The skill it transforms (current name).'),
                name,
                rarity: id,
                merge: name.optional().describe('A second skill consumed into it.'),
              }),
            )
            .max(CONTENT_LIMITS.options)
            .refine(
              uniqueBy((t: { skill: string }) => t.skill),
              { message: 'Each skill transforms at most once' },
            )
            .optional(),
          classWeights: statMap.nullable().optional().describe('New class spread weights.'),
          statBonus: statMap.optional().describe('One-time stat bonus on evolving.'),
        }),
      )
      .min(1)
      .max(CONTENT_LIMITS.options)
      .refine(
        uniqueBy((o: { id?: string | undefined }) => o.id),
        { message: 'Each option id at most once' },
      ),
    professions: z
      .array(name)
      .max(CONTENT_LIMITS.options)
      .refine(
        uniqueBy((p: string) => p),
        { message: 'Each profession at most once' },
      )
      .optional()
      .describe('Professions offered (at the profession unlock grade).'),
    rerate: z
      .record(name, id)
      .optional()
      .describe(
        'Skill name → rarity after the evolution; others keep their rarity. The import preview lists the re-rating, and approving the import approves it (DESIGN §6).',
      ),
  })
  .describe('Drafted evolution options for one character (DESIGN §2).');

export const contentQuestSchema = z
  .strictObject({
    title: name,
    text: text.optional().describe('The quest text players read.'),
    visible: z
      .boolean()
      .optional()
      .describe('Default true. A hidden quest gives players only a notice that it exists.'),
    notice: z
      .boolean()
      .optional()
      .describe(
        'Hidden quests only. Default true: every player gets the notice that it exists. false imports it switched off: nobody is told until the GM chooses who gets the notice.',
      ),
    days: z
      .number()
      .int()
      .min(1)
      .max(10_000)
      .nullable()
      .optional()
      .describe('Timer in in-game days from the day it is imported; omit for none.'),
    stability: z
      .strictObject({
        initial: z
          .number()
          .nullable()
          .optional()
          .describe("Starting World Stability; default the rules' start (100)."),
        visible: z.boolean().optional().describe("Shown to players; default the rules' setting."),
        rules: z
          .record(
            z.string().trim().min(1).max(CONTENT_LIMITS.tag),
            z.number().refine((n) => n !== 0, { message: 'A delta is never 0' }),
          )
          .refine((r) => Object.keys(r).every((t) => t === t.toLowerCase()), {
            message: 'Action tags are lower case',
          })
          .optional()
          .describe('Action tag → stability change, e.g. { "kill-pale-hunter": -2 }.'),
      })
      .nullable()
      .optional()
      .describe('An optional World Stability meter (DESIGN §7).'),
  })
  .refine((q) => q.notice === undefined || q.visible === false, {
    message: 'notice applies only to hidden quests (visible: false)',
    path: ['notice'],
  })
  .describe('A quest (DESIGN §7).');

export const contentRegionSchema = z
  .strictObject({
    name,
    notes: text.optional().describe('GM-only notes.'),
  })
  .describe('A region of the map (GM-only until the party gets there).');

export const contentShopSchema = z
  .strictObject({
    name,
    place: name.optional().describe('The region it stands in, by name or id.'),
    keeper: text.optional().describe('The keeper NPC: name, look, manner.'),
    wares: z
      .array(
        z.strictObject({
          item: name.describe('A library item, or one defined in this file, by name or id.'),
          price: z.number().int().min(0).max(1_000_000_000).describe('In the campaign currency.'),
        }),
      )
      .max(100)
      .optional(),
    hook: text.optional().describe('An optional quest hook or complication.'),
  })
  .describe('A shop (GM-side; a sale is a GM trade the price list fills in).');

export const contentGmNoteSchema = z
  .strictObject({
    title: name,
    body: text.optional(),
    tags: z
      .array(z.string().trim().min(1).max(CONTENT_LIMITS.tag))
      .max(CONTENT_LIMITS.tags)
      .optional(),
  })
  .describe('A GM private note; players never see it.');

/** MX.6 (D373): points per level of a class, race or profession (ML.2). */
const levelPoints = z
  .strictObject({
    stats: statMap,
    free: z.number().int().min(0).max(1_000_000),
  })
  .describe('Whole points per stat plus free points, per level.');
const librarySkill = z
  .strictObject({ name, rarity: id })
  .describe('A skill the track starts with, by library name and rarity.');

/** MX.6 (DESIGN §11a, D373): a class library entry. */
export const contentClassSchema = z
  .strictObject({
    name,
    description: description.optional(),
    skills: z.array(librarySkill).max(20),
    weights: statMap.describe('Stat id → weight for the class’s per-level stats.'),
    points: levelPoints.optional(),
  })
  .describe('A class for the library; the library’s budget checks apply.');

/** MX.6 (D373): a race library entry. */
export const contentRaceSchema = z
  .strictObject({ name, description: description.optional(), points: levelPoints.optional() })
  .describe('A race for the library; the library’s budget checks apply.');

/** MX.6 (D373): a profession library entry. */
export const contentProfessionSchema = z
  .strictObject({
    name,
    description: description.optional(),
    skills: z.array(librarySkill).max(10).optional(),
    points: levelPoints.optional(),
  })
  .describe('A profession for the library; the library’s budget checks apply.');

/** MX.6 (D373): an encounter, kept as a GM note tagged "encounter". */
export const contentEncounterSchema = z
  .strictObject({
    title: name,
    body: text.optional().describe('Foes, terrain, stakes, how it can end.'),
    tags: z
      .array(z.string().trim().min(1).max(CONTENT_LIMITS.tag))
      .max(CONTENT_LIMITS.tags - 1)
      .optional(),
  })
  .describe('An encounter, saved as a GM note tagged "encounter"; players never see it.');

/** MX.6 (Q104, D371): a story idea for the GM's Ideas board (MW.3). */
export const contentIdeaSchema = z
  .strictObject({
    text: z.string().trim().min(1).max(CONTENT_LIMITS.text),
    kind: z.enum(IDEA_KINDS).optional(),
    tags: z
      .array(z.string().trim().min(1).max(CONTENT_LIMITS.tag))
      .max(CONTENT_LIMITS.tags)
      .optional(),
  })
  .describe('A story idea for the GM’s Ideas board; players never see it.');

export const contentHungerSchema = z
  .strictObject({
    enabled: z.boolean().optional(),
    steps: z
      .array(z.string().trim().min(1).max(CONTENT_LIMITS.name))
      .min(2)
      .max(CONTENT_LIMITS.options)
      .optional(),
  })
  .describe(
    'Retired (MT.3): the app no longer tracks hunger (DESIGN §7). Still read so older files import; the import preview lists it as ignored.',
  );

const list = <T extends z.ZodType>(schema: T) =>
  z.array(schema).max(CONTENT_LIMITS.entries).optional();

export const contentFileSchema = z
  .strictObject({
    format: z.literal(CONTENT_FORMAT),
    version: z.literal(CONTENT_FORMAT_VERSION),
    title: name.optional().describe('Shown to the GM in the import queue.'),
    notes: text.optional().describe('For the GM: what this file is for.'),
    skills: list(contentSkillSchema),
    items: list(contentItemSchema),
    titles: list(contentTitleSchema),
    bestiary: list(contentBestiarySchema),
    skillOffers: list(contentSkillOfferSchema),
    evolutions: list(contentEvolutionSchema),
    quests: list(contentQuestSchema),
    regions: list(contentRegionSchema),
    shops: list(contentShopSchema),
    gmNotes: list(contentGmNoteSchema),
    ideas: list(contentIdeaSchema),
    classes: list(contentClassSchema),
    races: list(contentRaceSchema),
    professions: list(contentProfessionSchema),
    encounters: list(contentEncounterSchema),
    hunger: contentHungerSchema.optional(),
  })
  .describe('A content file for The System (docs/CONTENT-FORMAT.md).');

export type ContentFile = z.infer<typeof contentFileSchema>;
export type ContentSkill = z.infer<typeof contentSkillSchema>;
export type ContentItem = z.infer<typeof contentItemSchema>;
export type ContentTitle = z.infer<typeof contentTitleSchema>;
export type ContentBestiaryEntry = z.infer<typeof contentBestiarySchema>;
export type ContentSkillOffer = z.infer<typeof contentSkillOfferSchema>;
export type ContentEvolution = z.infer<typeof contentEvolutionSchema>;
export type ContentQuest = z.infer<typeof contentQuestSchema>;

/** One problem in a content file: where (`skills[2].rarity`) and what. */
export interface ContentError {
  readonly path: string;
  readonly message: string;
}

export type ContentParse =
  | { readonly ok: true; readonly content: ContentFile }
  | { readonly ok: false; readonly errors: readonly ContentError[] };

/** At most this many errors are reported; the rest are counted. */
export const MAX_CONTENT_ERRORS = 50;

function pathText(path: readonly PropertyKey[]): string {
  let out = '';
  for (const key of path) {
    if (typeof key === 'number') out += `[${key}]`;
    else out += out === '' ? String(key) : `.${String(key)}`;
  }
  return out === '' ? '(file)' : out;
}

/**
 * Checks a content file's text (or already-parsed JSON). Never throws: bad
 * JSON, a wrong format tag or version, and shape errors all come back as
 * errors with a path, in file order, at most `MAX_CONTENT_ERRORS`.
 */
export function parseContentFile(input: string | unknown): ContentParse {
  let data: unknown = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input) as unknown;
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unreadable';
      return { ok: false, errors: [{ path: '(file)', message: `Not valid JSON: ${detail}` }] };
    }
  }
  // A file for another tool or a newer app version: say so before listing shape errors.
  if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
    const head = data as { format?: unknown; version?: unknown };
    if (head.format !== CONTENT_FORMAT) {
      return {
        ok: false,
        errors: [
          { path: 'format', message: `Not a content file: format must be "${CONTENT_FORMAT}"` },
        ],
      };
    }
    if (typeof head.version === 'number' && head.version > CONTENT_FORMAT_VERSION) {
      return {
        ok: false,
        errors: [
          {
            path: 'version',
            message: `Made for a newer version of the app (content version ${head.version}; this app reads ${CONTENT_FORMAT_VERSION})`,
          },
        ],
      };
    }
  }
  const result = contentFileSchema.safeParse(data);
  if (result.success) return { ok: true, content: result.data };
  const errors = result.error.issues.map((issue) => ({
    path: pathText(issue.path),
    message: issue.message,
  }));
  if (errors.length <= MAX_CONTENT_ERRORS) return { ok: false, errors };
  return {
    ok: false,
    errors: [
      ...errors.slice(0, MAX_CONTENT_ERRORS),
      { path: '(file)', message: `…and ${errors.length - MAX_CONTENT_ERRORS} more` },
    ],
  };
}

/** The content format as JSON Schema (draft 2020-12), for Claude and editors. */
export function contentJsonSchema(): unknown {
  return z.toJSONSchema(contentFileSchema, { target: 'draft-2020-12', io: 'input' });
}
