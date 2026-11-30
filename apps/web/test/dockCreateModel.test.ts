import { describe, expect, it } from 'vitest';
import { parseContentFile } from '@the-system/engine';
import { createDraftFrom, draftSummary, REFUSED_SECTIONS } from '../src/gm/dockCreateModel';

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
    const all = {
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
    };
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
    ]);
    expect(draftSummary(d.counts)).toBe(
      '1 skill, 1 item, 1 title, 1 bestiary entry, 1 quest, 1 place, 1 shop and 1 GM note',
    );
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
