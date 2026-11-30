import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  emptyCampaign,
  execute,
  parseContentFile,
  previewContent,
  type Campaign,
  type CommandContext,
} from '@the-system/engine';
import {
  createDraftFrom,
  draftSummary,
  REFUSED_SECTIONS,
  UNKNOWN_SECTION_REASON,
  CREATE_SECTIONS,
} from '../src/gm/dockCreateModel';

const fence = (o: unknown) => 'Here they are.\n\n```json\n' + JSON.stringify(o) + '\n```\n';

const bandits = {
  format: 'the-system/content',
  version: 1,
  title: 'River crossing bandits',
  bestiary: ['Marrow Fen', 'Sall Reed', 'Old Tusk'].map((name, i) => ({
    name,
    label: 'Bandit',
    grade: 'F',
    level: 5 + i,
    tiers: [{ minRarity: 'common', text: `[Bandit – lvl ${5 + i}]` }],
  })),
  gmNotes: [{ title: 'The crossing', body: 'They toll the ferry.' }],
};

const everyKind = {
  format: 'the-system/content',
  version: 1,
  skills: [{ name: 'Tidecall', rarity: 'common', description: 'Calls the tide.' }],
  items: [{ name: 'Reef Knife', rarity: 'common', description: 'Coral-edged.' }],
  titles: [
    { name: 'Reefborn', text: 'Born to the reef.', bonuses: [{ stat: 'agility', percent: 2 }] },
  ],
  bestiary: [{ name: 'Reef eel', tiers: [{ minRarity: 'common', text: '[Reef Eel]' }] }],
  quests: [{ title: 'The drowned bell', text: 'Find the bell.' }],
  regions: [{ name: 'Saltreach', notes: 'Tidal flats.' }],
  shops: [{ name: 'Brine & Barter', wares: [{ item: 'Reef Knife', price: 12 }] }],
  gmNotes: [{ title: 'Bell', body: 'It rings for the dead.' }],
  ideas: [{ text: 'The bell rings when a liar crosses the flats.', kind: 'twist' }],
  classes: [
    {
      name: 'Tidecaller',
      description: 'Calls the sea.',
      skills: [
        { name: 'Tidecall', rarity: 'common' },
        { name: 'Brine Ward', rarity: 'common' },
        { name: 'Undertow', rarity: 'common' },
      ],
      weights: { strength: 1, agility: 2, intelligence: 3 },
      points: { stats: { strength: 1, agility: 2, intelligence: 3 }, free: 2 },
    },
  ],
  races: [{ name: 'Reefkin', points: { stats: { perception: 2, intelligence: 2 }, free: 1 } }],
  professions: [
    { name: 'Diver', points: { stats: { intelligence: 1, wisdom: 1, vitality: 1 }, free: 2 } },
  ],
  encounters: [{ title: 'Eels at the bell', body: 'Three reef eels guard the bell.' }],
};

const ctx: CommandContext = {
  actor: { role: 'gm' },
  sessionId: null,
  now: () => '2026-11-30T03:00:00.000Z',
  newId: (() => {
    let n = 0;
    return () => `mx6-${++n}`;
  })(),
};
function campaign(): Campaign {
  const r = execute(
    emptyCampaign(),
    { type: 'campaign.create', name: 'Reef', rules: DEFAULT_RULES },
    ctx,
  );
  if (!r.ok) throw new Error(r.error);
  return r.campaign;
}

describe('createDraftFrom (MX.6, D369)', () => {
  it('finds a content-format block and counts what it creates', () => {
    const d = createDraftFrom(fence(bandits));
    expect(d).not.toBeNull();
    expect(d!.counts).toEqual([
      { section: 'bestiary', count: 3 },
      { section: 'gmNotes', count: 1 },
    ]);
    expect(d!.refused).toEqual([]);
    expect(draftSummary(d!.counts)).toBe('3 bestiary entries and 1 GM note');
    // What goes to the preview is still a valid content file.
    expect(parseContentFile(d!.text).ok).toBe(true);
  });

  it('each kind it keeps passes the content-format check', () => {
    const all = everyKind;
    const d = createDraftFrom(fence(all))!;
    const parsed = parseContentFile(d.text);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(d.counts.map((c) => c.section)).toEqual([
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
    ]);
    expect(d.counts.map((c) => c.section)).toEqual([...CREATE_SECTIONS]);
    expect(draftSummary(d.counts)).toBe(
      '1 skill, 1 item, 1 title, 1 bestiary entry, 1 quest, 1 place, 1 shop, 1 GM note, 1 story idea, 1 class, 1 race, 1 profession and 1 encounter',
    );
  });

  it('each kind it keeps previews on a campaign with no errors (the importer takes it)', () => {
    const d = createDraftFrom(fence(everyKind))!;
    const p = previewContent(campaign(), d.text, ctx);
    if (!p.ok) throw new Error(JSON.stringify(p.errors));
    expect(p.errors).toEqual([]);
    // Every kept section reaches the importer, and each entry would apply.
    expect(p.entries.map((e) => e.error)).toEqual(Array(CREATE_SECTIONS.length).fill(null));
    expect(p.entries.map((e) => e.path).sort()).toEqual(
      [...CREATE_SECTIONS].sort().map((s) => `${s}[0]`),
    );
  });

  it('a rule-breaking draft is flagged in the preview, so it cannot be ticked until fixed', () => {
    const broken = {
      ...bandits,
      bestiary: [...bandits.bestiary, { ...bandits.bestiary[0]!, name: 'Grey Kell', grade: 'Z' }],
    };
    const p = previewContent(campaign(), createDraftFrom(fence(broken))!.text, ctx);
    if (!p.ok) throw new Error(JSON.stringify(p.errors));
    const errors = p.entries.map((e) => e.error);
    expect(errors.slice(0, 3)).toEqual([null, null, null]);
    expect(errors[3]).toMatch(/grade/i);
  });

  it('takes out skill offers and evolutions with the reason: they act on a character', () => {
    const d = createDraftFrom(
      fence({
        ...bandits,
        skillOffers: [{ character: 'Jake', options: [] }],
        evolutions: [{ character: 'Jake', options: [] }],
      }),
    )!;
    expect(d.refused).toEqual([REFUSED_SECTIONS.skillOffers, REFUSED_SECTIONS.evolutions]);
    const kept = JSON.parse(d.text) as Record<string, unknown>;
    expect(kept.skillOffers).toBeUndefined();
    expect(kept.evolutions).toBeUndefined();
    expect(d.counts).toHaveLength(2);
  });

  it('an over-budget class is flagged by the library check (D373)', () => {
    const greedy = {
      format: 'the-system/content',
      version: 1,
      classes: [
        {
          name: 'Greedy',
          skills: [],
          weights: { strength: 1 },
          points: { stats: { strength: 500 }, free: 0 },
        },
      ],
    };
    const p = previewContent(campaign(), createDraftFrom(fence(greedy))!.text, ctx);
    if (!p.ok) throw new Error(JSON.stringify(p.errors));
    expect(p.entries[0]?.error).not.toBeNull();
  });

  it('keeps only known create sections: anything else is left out with a reason (D372)', () => {
    const d = createDraftFrom(
      fence({ ...bandits, characters: [{ name: 'Jake', xp: 900 }], hunger: { enabled: true } }),
    )!;
    const kept = JSON.parse(d.text) as Record<string, unknown>;
    expect(kept.characters).toBeUndefined();
    expect(kept.hunger).toBeUndefined();
    expect(kept.format).toBeDefined();
    expect(d.refused).toEqual([
      UNKNOWN_SECTION_REASON('characters'),
      UNKNOWN_SECTION_REASON('hunger'),
    ]);
  });

  it('ignores a Fill block, other json and broken json', () => {
    expect(createDraftFrom(fence({ fill: { Name: 'x' } }))).toBeNull();
    expect(createDraftFrom('```json\n{ not json\n```')).toBeNull();
    expect(createDraftFrom('No block here.')).toBeNull();
    expect(createDraftFrom(fence([1, 2]))).toBeNull();
    // A broken block before a good one: the good one is used.
    const d = createDraftFrom('```json\n{ oops\n```\n' + fence(bandits));
    expect(d?.counts).toHaveLength(2);
  });

  it('says so when the block creates nothing', () => {
    const d = createDraftFrom(fence({ format: 'the-system/content', version: 1 }))!;
    expect(d.counts).toEqual([]);
    expect(draftSummary(d.counts)).toBe('nothing to create');
  });
});
