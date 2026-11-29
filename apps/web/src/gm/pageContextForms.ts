// MX.2: what each library form reports to the page-context registry. Each
// builder is pure: the form's draft and the saved record in, the record and
// every field (unsaved values marked) out. GM-only (D349).
import type { CampaignState, Entity, ItemDef, Quest, RulesConfig } from '@the-system/engine';
import { emptyEntityDraft, entityDraftOf, type EntityDraft } from './bestiaryModel';
import { emptyItemDraft, itemDraftOf, type ItemDraft } from './itemLibraryModel';
import {
  draftOf,
  emptyDraft,
  KIND_LABEL,
  type OriginDef,
  type OriginDraft,
  type OriginKind,
} from './originLibraryModel';
import { emptyQuestDraft, questDraftOf, type QuestDraft } from './questManagerModel';
import { formFields, showValue, type ContextField, type ContextReport } from './pageContext';

type Rules = Pick<RulesConfig, 'stats' | 'skills' | 'grades'>;

/** Stat ids → the rules' stat names, so "strength" reads "Strength". */
function named(
  rules: Pick<RulesConfig, 'stats'>,
  record: Readonly<Record<string, unknown>> | null,
): Record<string, unknown> | null {
  if (record === null) return null;
  const out: Record<string, unknown> = {};
  for (const [id, v] of Object.entries(record)) {
    out[rules.stats.list.find((s) => s.id === id)?.name ?? id] = v;
  }
  return out;
}

const withStatNames = <D extends object>(
  rules: Pick<RulesConfig, 'stats'>,
  draft: D,
  keys: readonly (keyof D)[],
): D => {
  const out = { ...draft };
  for (const k of keys) {
    out[k] = named(rules, draft[k] as Record<string, unknown> | null) as D[keyof D];
  }
  return out;
};

/** The class, race or profession form (Library & settings). */
export function originContext(
  kind: OriginKind,
  draft: OriginDraft,
  base: OriginDef | null,
  rules: Rules,
): ContextReport {
  const saved = base ? draftOf(kind, base, rules) : emptyDraft(kind, rules);
  const stats = ['weights', 'points'] as const;
  const labels: Partial<Record<keyof OriginDraft, string>> = {
    name: 'Name',
    description: 'Description',
    ...(kind === 'profession'
      ? { skills: 'Skill ideas' }
      : kind === 'class'
        ? { skills: 'Starting skills' }
        : {}),
    ...(kind === 'class' ? { weights: 'Stat weights' } : {}),
    points: 'Points per level',
    free: 'Free points per level',
  };
  const skillText = (d: OriginDraft) => ({
    ...d,
    skills: d.skills
      .filter((s) => s.name.trim() !== '')
      .map(
        (s) =>
          `${s.name} (${rules.skills.rarities.find((r) => r.id === s.rarity)?.name ?? s.rarity})`,
      ),
  });
  return {
    panel: KIND_LABEL[kind].many,
    record: { kind: KIND_LABEL[kind].title, id: base?.id ?? null, name: draft.name },
    fields: formFields(
      withStatNames(rules, skillText(draft), stats),
      withStatNames(rules, skillText(saved), stats),
      labels,
    ),
  };
}

/** The item library form. */
export function itemContext(
  draft: ItemDraft,
  loaded: ItemDef | null,
  rules: Pick<RulesConfig, 'stats' | 'skills'>,
): ContextReport {
  const saved = loaded
    ? itemDraftOf(loaded)
    : emptyItemDraft(rules.skills.rarities.filter((r) => !r.reserved));
  return {
    panel: 'Items',
    record: { kind: 'Item', id: loaded?.id ?? null, name: draft.name },
    fields: formFields(
      withStatNames(rules, draft, ['bonuses']),
      withStatNames(rules, saved, ['bonuses']),
      {
        name: 'Name',
        rarity: 'Rarity',
        description: 'Description',
        slot: 'Slot',
        bonuses: 'Stat bonuses',
      },
    ),
  };
}

/** The quest manager's form. */
export function questContext(
  draft: QuestDraft,
  loaded: Quest | null,
  nameOf: (characterId: string) => string,
): ContextReport {
  const saved = loaded ? questDraftOf(loaded) : emptyQuestDraft(draft.stabilityVisible);
  const who = (d: QuestDraft) => ({
    ...d,
    noticeTo: d.noticeTo === null ? 'every character' : d.noticeTo.map(nameOf),
  });
  return {
    panel: 'Quests',
    record: { kind: 'Quest', id: loaded?.id ?? null, name: draft.title },
    fields: formFields(who(draft), who(saved), {
      title: 'Title',
      text: 'Text',
      visible: 'Visible to players',
      days: 'Timer (days)',
      rules: 'World Stability rules',
      stabilityVisible: 'Players see World Stability',
      noticeTo: 'Notice goes to',
    }),
  };
}

/** Bestiary categories that hold people: an entry there is an NPC (D349). */
const NPC_CATEGORY = /^(npcs?|people|persons?|characters?|townsfolk|villagers?)$/iu;

/** The bestiary form: a creature, a place, an energy, or an NPC. */
export function bestiaryContext(
  draft: EntityDraft,
  entity: Entity | null,
  state: Pick<CampaignState, 'rules' | 'bestiaryCategories'>,
): ContextReport {
  const saved = entity ? entityDraftOf(entity) : emptyEntityDraft();
  const category = (id: string) =>
    id === '' ? 'Uncategorized' : (state.bestiaryCategories[id]?.name ?? id);
  const shown = (d: EntityDraft) =>
    withStatNames(state.rules, { ...d, categoryId: category(d.categoryId) }, ['stats']);
  const kind = NPC_CATEGORY.test(category(draft.categoryId).trim()) ? 'NPC' : 'Bestiary entry';
  return {
    panel: 'Bestiary',
    record: { kind, id: entity?.id ?? null, name: draft.name },
    fields: formFields(shown(draft), shown(saved), {
      name: 'Name',
      label: 'Player label',
      categoryId: 'Category',
      grade: 'Grade',
      level: 'Level',
      stats: 'Stats',
      text: 'Identify text',
      notes: 'GM notes',
    }),
  };
}

/** One evolution option as the builder holds it (EvolutionBuilder.tsx). */
export interface EvolutionOptionInput {
  readonly className: string;
  readonly description: string;
  readonly allBonus: number;
  readonly bonus: Readonly<Record<string, number>>;
  readonly weights: Readonly<Record<string, number>> | null;
  readonly transforms: readonly {
    readonly skill: string;
    readonly merge?: string;
    readonly name: string;
    readonly rarity: string;
  }[];
}

/** The Evolutions builder: whose evolution, the shape, and every option drafted. */
export function evolutionContext(input: {
  readonly characterId: string;
  readonly characterName: string;
  readonly currentClass: string;
  readonly shape: 'single' | 'steps';
  readonly options: readonly EvolutionOptionInput[];
  readonly rules: Pick<RulesConfig, 'stats'>;
}): ContextReport {
  const fields: ContextField[] = [
    {
      key: 'shape',
      label: 'Shape',
      value: input.shape === 'steps' ? 'Three steps' : 'Single choice',
      unsaved: false,
    },
  ];
  input.options.forEach((o, i) => {
    const n = i + 1;
    // Nothing in the builder is saved until it is offered, so every typed
    // value is unsaved.
    const add = (key: string, label: string, value: unknown, unsaved?: boolean) => {
      const text = showValue(value);
      fields.push({
        key: `option${n}.${key}`,
        label: `Option ${n} ${label}`,
        value: text,
        unsaved: unsaved ?? text !== '',
      });
    };
    add('className', 'class name', o.className, o.className !== input.currentClass);
    add('description', 'description', o.description);
    add('allBonus', '"+N to all" bonus', o.allBonus === 0 ? '' : o.allBonus);
    add('bonus', 'stat bonuses', named(input.rules, o.bonus));
    add('weights', 'new class weights', named(input.rules, o.weights));
    add(
      'transforms',
      'skill transforms',
      o.transforms.map((t) =>
        t.skill === ''
          ? ''
          : `${t.skill}${t.merge ? ` + ${t.merge}` : ''} → ${t.name || '?'} (${t.rarity})`,
      ),
    );
  });
  return {
    panel: 'Evolution builder',
    record: { kind: 'Evolution', id: input.characterId, name: input.characterName },
    fields,
  };
}

/** One option card of the three-step builder, as the dock sees it. */
export interface EvolutionStepCardInput {
  readonly name: string;
  readonly rarity: string;
  readonly description: string;
  readonly stats: Readonly<Record<string, number>>;
  readonly free: number;
  readonly bonus: Readonly<Record<string, number>>;
  readonly transforms: readonly {
    readonly skill: string;
    readonly merge?: string;
    readonly name: string;
    readonly rarity: string;
  }[];
}

/**
 * The three-step Evolutions builder (the default shape, D305): every card of
 * every step. Nothing is saved until it is released, so every value the GM
 * typed is unsaved; a card's starting name is the current class, profession
 * or race and is not.
 */
export function evolutionStepsContext(input: {
  readonly characterId: string;
  readonly characterName: string;
  readonly steps: readonly {
    readonly label: string;
    readonly current: string;
    readonly cards: readonly EvolutionStepCardInput[];
  }[];
  readonly rules: Pick<RulesConfig, 'stats'>;
}): ContextReport {
  const fields: ContextField[] = [
    { key: 'shape', label: 'Shape', value: 'Three steps', unsaved: false },
  ];
  for (const step of input.steps) {
    step.cards.forEach((c, i) => {
      const at = `${step.label} option ${i + 1}`;
      const add = (key: string, label: string, value: unknown, unsaved?: boolean) => {
        const text = showValue(value);
        fields.push({
          key: `${step.label.toLowerCase()}${i + 1}.${key}`,
          label: `${at} ${label}`,
          value: text,
          unsaved: unsaved ?? text !== '',
        });
      };
      add('name', 'name', c.name, c.name !== step.current);
      add('rarity', 'rarity', c.rarity, false);
      add('description', 'description', c.description);
      add('stats', 'points per level', named(input.rules, c.stats), false);
      add('free', 'free points per level', c.free === 0 ? '' : c.free, false);
      add('bonus', 'one-time bonus', named(input.rules, c.bonus));
      add(
        'transforms',
        'skill transforms',
        c.transforms.map((t) =>
          t.skill === ''
            ? ''
            : `${t.skill}${t.merge ? ` + ${t.merge}` : ''} → ${t.name || '?'} (${t.rarity})`,
        ),
      );
    });
  }
  return {
    panel: 'Evolution builder',
    record: { kind: 'Evolution', id: input.characterId, name: input.characterName },
    fields,
  };
}
