// MX.6 (DESIGN §11a "Create records", D369): how a dock answer becomes new
// records. The dock asks for new things as one fenced json block in the
// content format (docs/CONTENT-FORMAT.md); this finds that block, keeps only
// the sections that create records, and hands the file to the existing
// Import content preview, where the rules' checks apply and nothing is
// created until the GM approves it. Pure, so it is unit-tested.
//
// The dock never touches a character's numbers and sends nothing to
// players, so sections that act on a character (skill offers go to a
// player's screen; evolutions release at once) are refused here with the
// reason, before the preview sees them.

export const CONTENT_FORMAT_ID = 'the-system/content';

/** Content-format sections that only create records. */
export const CREATE_SECTIONS = [
  'skills',
  'items',
  'titles',
  'bestiary',
  'quests',
  'regions',
  'shops',
  'gmNotes',
  'ideas',
  'classes',
  'races',
  'professions',
  'encounters',
] as const;

/** Header keys of a content file that create nothing (kept as is). */
export const HEADER_KEYS = ['format', 'version', 'title', 'notes'] as const;

/** Reason shown for any section the dock does not know creates only records. */
export const UNKNOWN_SECTION_REASON = (key: string): string =>
  `“${key}” is not a section the dock creates, so it was left out.`;

/** Sections the dock refuses, with the reason the GM sees. */
export const REFUSED_SECTIONS: Readonly<Record<string, string>> = {
  skillOffers:
    'Skill offers go to a player’s screen, and the dock sends nothing to players: build them in the skill-offer builder.',
  evolutions:
    'Evolutions are released to a player at once, and the dock never changes a character: use the Evolutions tab.',
};

export interface CreateDraft {
  /** The content file to preview, with refused sections taken out. */
  readonly text: string;
  /** How many entries each kept section holds, in file order. */
  readonly counts: readonly { readonly section: string; readonly count: number }[];
  /** Why parts of the answer were left out. */
  readonly refused: readonly string[];
}

const FENCE = /```(?:json)?\s*\n([\s\S]*?)```/gu;

/**
 * The content file in a dock answer, or null when it holds none. Only a
 * fenced json object whose `format` is the content format counts (a Fill
 * block is not one).
 */
export function createDraftFrom(answer: string): CreateDraft | null {
  for (const m of answer.matchAll(FENCE)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(m[1]!);
    } catch {
      continue;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const file = parsed as Record<string, unknown>;
    if (file.format !== CONTENT_FORMAT_ID) continue;
    const refused: string[] = [];
    const kept: Record<string, unknown> = {};
    const counts: { section: string; count: number }[] = [];
    for (const [key, value] of Object.entries(file)) {
      // An allowlist (MX.6 review, D372): only the header and the sections
      // known to create records pass, so a future section that acts on a
      // character is left out until it is added here on purpose.
      if ((HEADER_KEYS as readonly string[]).includes(key)) {
        kept[key] = value;
        continue;
      }
      if (!(CREATE_SECTIONS as readonly string[]).includes(key)) {
        const reason = REFUSED_SECTIONS[key] ?? UNKNOWN_SECTION_REASON(key);
        const empty = Array.isArray(value) && value.length === 0;
        if (!empty) refused.push(reason);
        continue;
      }
      kept[key] = value;
      if (Array.isArray(value) && value.length > 0) {
        counts.push({ section: key, count: value.length });
      }
    }
    return { text: JSON.stringify(kept, null, 2), counts, refused };
  }
  return null;
}

/** "3 bestiary entries and 1 GM note" for the Preview button. */
export function draftSummary(counts: CreateDraft['counts']): string {
  const names: Readonly<Record<string, readonly [string, string]>> = {
    skills: ['skill', 'skills'],
    items: ['item', 'items'],
    titles: ['title', 'titles'],
    bestiary: ['bestiary entry', 'bestiary entries'],
    quests: ['quest', 'quests'],
    regions: ['place', 'places'],
    shops: ['shop', 'shops'],
    gmNotes: ['GM note', 'GM notes'],
    ideas: ['story idea', 'story ideas'],
    classes: ['class', 'classes'],
    races: ['race', 'races'],
    professions: ['profession', 'professions'],
    encounters: ['encounter', 'encounters'],
  };
  const parts = counts.map(({ section, count }) => {
    const [one, many] = names[section] ?? [section, section];
    return `${count} ${count === 1 ? one : many}`;
  });
  if (parts.length === 0) return 'nothing to create';
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
