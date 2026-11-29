import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIBRARY,
  DEFAULT_RULES as INPUT_RULES,
  parseRulesConfig,
  type CampaignState,
  type ClassDef,
  type Entity,
  type ItemDef,
  type Quest,
} from '@the-system/engine';
import { draftOf, emptyDraft } from '../src/gm/originLibraryModel';
import { entityDraftOf } from '../src/gm/bestiaryModel';
import { itemDraftOf } from '../src/gm/itemLibraryModel';
import { questDraftOf } from '../src/gm/questManagerModel';
import {
  ContextRegistry,
  EMPTY_CONTEXT,
  describeContext,
  FIELD_CHARS,
  formFields,
  lookingAt,
  mergeReports,
  type ContextField,
} from '../src/gm/pageContext';
import {
  bestiaryContext,
  evolutionContext,
  evolutionStepsContext,
  itemContext,
  originContext,
  questContext,
} from '../src/gm/pageContextForms';

// MX.2 (DESIGN §11a): the page-context registry and what each form reports.
const parsed = parseRulesConfig(INPUT_RULES);
if (!parsed.ok) throw new Error('default rules must parse');
const rules = parsed.config;
const field = (ctx: { readonly fields?: readonly ContextField[] }, key: string) =>
  ctx.fields?.find((f) => f.key === key);

describe('the page-context registry (MX.2)', () => {
  it('merges the page, then the form the GM is working in, and forgets a closed form', () => {
    const reg = new ContextRegistry();
    let calls = 0;
    const stop = reg.subscribe(() => calls++);
    const ranger = {
      panel: 'Classes',
      record: { kind: 'Class', id: 'ranger', name: 'Ranger' },
      fields: [{ key: 'name', label: 'Name', value: 'Ranger', unsaved: false }],
      selection: 'Basic Archery',
    };
    reg.report('class', ranger);
    reg.report('item', { panel: 'Items', record: { kind: 'Item', id: null, name: '' } });
    // The page reports after the forms that mount with it (child effects run
    // first) and clears them: mounted is not working in it.
    reg.report('page', { page: 'Library & settings' });
    expect(reg.current()).toEqual({ ...EMPTY_CONTEXT, page: 'Library & settings' });
    reg.touch('class');
    expect(reg.current()).toEqual({ page: 'Library & settings', ...ranger });
    // Values changing in a form the GM is not in (live state loading into a
    // new draft) do not take the dock (MX.2 review: the bestiary's new-entry
    // form showed on Home).
    const typed = {
      panel: 'Items',
      record: { kind: 'Item', id: null, name: 'S' },
      fields: [{ key: 'name', label: 'Name', value: 'S', unsaved: true }],
    };
    reg.report('item', typed);
    expect(reg.current().record?.name).toBe('Ranger');
    // Typing there means focusing it first, which makes it the one.
    reg.touch('item');
    expect(reg.current().record).toEqual({ kind: 'Item', id: null, name: 'S' });
    reg.touch('class');
    expect(reg.current().record?.name).toBe('Ranger');
    // The same report again is not activity.
    reg.report('item', typed);
    expect(reg.current().record?.name).toBe('Ranger');
    // A live update that only re-labels the item form (QF review: a renamed
    // character or new rules) does not take the dock from the class form.
    reg.report('item', { ...typed, panel: 'Items (2)', selection: 'pushed' });
    expect(reg.current().record?.name).toBe('Ranger');
    // Opening another record in it is the GM's doing.
    reg.report('item', { ...typed, record: { kind: 'Item', id: 'sword', name: 'Sword' } });
    expect(reg.current().record?.name).toBe('Sword');
    reg.touch('class');
    // A new page clears the forms the GM worked in on the old one.
    reg.report('page', { page: 'Session' });
    expect(reg.current()).toEqual({ ...EMPTY_CONTEXT, page: 'Session' });
    reg.touch('class');
    expect(reg.current().record?.name).toBe('Ranger');
    reg.remove('class');
    expect(reg.current()).toEqual({ ...EMPTY_CONTEXT, page: 'Session' });
    // A form that mounts on a new draft does not count until focused, even as
    // live state changes its values; New in it (a saved record to a draft) does.
    reg.report('beast', {
      panel: 'Bestiary',
      record: { kind: 'Bestiary entry', id: null, name: '' },
    });
    reg.report('beast', {
      panel: 'Bestiary',
      record: { kind: 'NPC', id: null, name: '' },
      fields: [{ key: 'stats', label: 'Stats', value: 'Strength 5', unsaved: true }],
    });
    expect(reg.current()).toEqual({ ...EMPTY_CONTEXT, page: 'Session' });
    reg.report('beast', { panel: 'Bestiary', record: { kind: 'NPC', id: 'wolf', name: 'Wolf' } });
    expect(reg.current().record?.name).toBe('Wolf');
    reg.touch('item');
    expect(reg.current().record?.kind).toBe('Item');
    reg.report('beast', { panel: 'Bestiary', record: { kind: 'NPC', id: null, name: '' } });
    expect(reg.current().record).toEqual({ kind: 'NPC', id: null, name: '' });
    reg.remove('beast');
    reg.remove('item');
    // A form the GM opens on the page counts at once; one with no record does not.
    reg.report('quest', { panel: 'Quests', record: { kind: 'Quest', id: 'q1', name: 'Q' } });
    expect(reg.current().record?.name).toBe('Q');
    reg.report('none', { panel: 'Items', record: null });
    expect(reg.current().record?.name).toBe('Q');
    reg.remove('quest');
    reg.remove('none');
    const seen = calls;
    reg.remove('class');
    reg.touch('page');
    reg.touch('nobody');
    expect(calls).toBe(seen);
    stop();
    reg.report('page', { page: 'Home' });
    expect(calls).toBe(seen);
  });

  it('a form on a hidden tab never counts, and coming into view is not opening it', () => {
    const reg = new ContextRegistry();
    reg.report('page', { page: 'Home' });
    const evo = {
      panel: 'Evolution builder',
      record: { kind: 'Evolution', id: 'jake', name: 'Jake' },
    };
    // Mounts hidden with a ready character, then the roster changes it: not current.
    reg.report('evo', evo, false);
    reg.report(
      'evo',
      { ...evo, record: { kind: 'Evolution', id: 'miranda', name: 'Miranda' } },
      false,
    );
    reg.touch('evo');
    expect(reg.current()).toEqual({ ...EMPTY_CONTEXT, page: 'Home' });
    // Its tab opens: the page report and the shown form, same record: not opened.
    reg.report('page', { page: 'Evolutions' });
    reg.report('evo', { ...evo, record: { kind: 'Evolution', id: 'miranda', name: 'Miranda' } });
    expect(reg.current()).toEqual({ ...EMPTY_CONTEXT, page: 'Evolutions' });
    // Picking another character there is the GM's doing.
    reg.report('evo', evo);
    expect(reg.current().record?.name).toBe('Jake');
    // Hidden again (another tab), it drops out.
    reg.report('page', { page: 'Session' });
    reg.report('evo', evo, false);
    reg.touch('evo');
    expect(reg.current()).toEqual({ ...EMPTY_CONTEXT, page: 'Session' });
  });

  it('a later form naming a record replaces the earlier fields; a panel alone keeps them', () => {
    const a = { key: 'a', label: 'A', value: '1', unsaved: true };
    expect(
      mergeReports([
        { page: 'P', record: { kind: 'Item', id: 'i', name: 'I' }, fields: [a] },
        { panel: 'Shops' },
      ]).fields,
    ).toEqual([a]);
    expect(
      mergeReports([
        { page: 'P', record: { kind: 'Item', id: 'i', name: 'I' }, fields: [a] },
        { record: { kind: 'Quest', id: null, name: '' } },
      ]).fields,
    ).toEqual([]);
  });

  it('the Looking at line names the page, panel and record, and flags unsaved edits', () => {
    expect(lookingAt(mergeReports([{ page: 'Home' }]))).toBe('Looking at: Home');
    expect(lookingAt(mergeReports([]))).toBe('Looking at: this campaign');
    const ctx = mergeReports([
      { page: 'Library & settings' },
      {
        panel: 'Classes',
        record: { kind: 'Class', id: 'ranger', name: 'Ranger' },
        fields: [{ key: 'd', label: 'D', value: 'x', unsaved: true }],
      },
    ]);
    expect(lookingAt(ctx)).toBe(
      'Looking at: Library & settings · Classes · Class: Ranger (unsaved changes)',
    );
    expect(
      lookingAt(
        mergeReports([{ page: 'Session', record: { kind: 'Quest', id: null, name: ' ' } }]),
      ),
    ).toBe('Looking at: Session · Quest: new');
  });

  it('the request block lists every field, marks unsaved ones and bounds long text', () => {
    const text = describeContext(
      mergeReports([
        { page: 'Library & settings' },
        {
          panel: 'Items',
          record: { kind: 'Item', id: null, name: 'Sword' },
          fields: [
            { key: 'name', label: 'Name', value: 'Sword', unsaved: true },
            { key: 'slot', label: 'Slot', value: '', unsaved: false },
            { key: 'description', label: 'Description', value: 'y'.repeat(9000), unsaved: true },
          ],
          selection: 'two words',
        },
      ]),
    );
    expect(text).toContain('Page: Library & settings');
    expect(text).toContain('Record: Item (new, not saved yet)');
    expect(text).toContain('- Name [unsaved]: Sword');
    expect(text).toContain('- Slot: (blank)');
    expect(text).toContain('Selected: two words');
    expect(text).not.toContain('y'.repeat(FIELD_CHARS + 1));
    expect(text).toContain(`${'y'.repeat(FIELD_CHARS)}…`);
  });

  it('formFields shows only labelled keys and compares with the saved draft', () => {
    const fields = formFields(
      { a: 'x', b: true, c: ['p', '', 'q'], d: { s: '2', t: '' }, hidden: 'no' },
      { a: 'x', b: false, c: ['p', 'q'], d: { s: '2' }, hidden: 'yes' },
      { a: 'A', b: 'B', c: 'C', d: 'D' },
    );
    expect(fields).toEqual([
      { key: 'a', label: 'A', value: 'x', unsaved: false },
      { key: 'b', label: 'B', value: 'yes', unsaved: true },
      { key: 'c', label: 'C', value: 'p; q', unsaved: false },
      { key: 'd', label: 'D', value: 's 2', unsaved: false },
    ]);
  });
});

describe('what each form reports (MX.2)', () => {
  it('the class form with unsaved edits', () => {
    const def = { ...DEFAULT_LIBRARY.classes[0]!, id: 'ranger' } as ClassDef;
    const saved = draftOf('class', def, rules);
    const strength = rules.stats.list[0]!;
    const draft = {
      ...saved,
      description: 'A hunter of the deep woods, edited',
      weights: { ...saved.weights, [strength.id]: '9' },
    };
    const report = originContext('class', draft, def, rules);
    expect(report.panel).toBe('Classes');
    expect(report.record).toEqual({ kind: 'Class', id: def.id, name: def.name });
    expect(field(report, 'description')).toMatchObject({
      label: 'Description',
      value: 'A hunter of the deep woods, edited',
      unsaved: true,
    });
    expect(field(report, 'name')).toMatchObject({ value: def.name, unsaved: false });
    expect(field(report, 'weights')?.value).toContain(`${strength.name} 9`);
    expect(field(report, 'weights')?.unsaved).toBe(true);
    expect(field(report, 'skills')?.value).toContain(def.skills[0]!.name);
    expect(field(report, 'skills')?.unsaved).toBe(false);
    // A new class: typed fields are unsaved, blank ones are not.
    const fresh = originContext(
      'class',
      { ...emptyDraft('class', rules), name: 'Tidecaller' },
      null,
      rules,
    );
    expect(fresh.record).toEqual({ kind: 'Class', id: null, name: 'Tidecaller' });
    expect(field(fresh, 'name')?.unsaved).toBe(true);
    expect(field(fresh, 'description')?.unsaved).toBe(false);
    // A race has no class-only fields.
    expect(field(originContext('race', emptyDraft('race', rules), null, rules), 'weights')).toBe(
      undefined,
    );
  });

  const entity = (over: Partial<Entity> = {}): Entity =>
    ({
      id: 'e1',
      name: 'Old Tam',
      label: 'the ferryman',
      tiers: [{ text: 'A ferryman.' }],
      grade: null,
      level: null,
      stats: null,
      notes: 'Owes the guild',
      knownBy: [],
      createdAt: '2026-11-29T00:00:00.000Z',
      categoryId: 'people',
      ...over,
    }) as unknown as Entity;
  const bestiaryState = {
    rules,
    bestiaryCategories: {
      people: { id: 'people', name: 'NPCs' },
      beasts: { id: 'beasts', name: 'Beasts' },
    },
  } as unknown as Pick<CampaignState, 'rules' | 'bestiaryCategories'>;

  it('an NPC (a bestiary entry in a people category)', () => {
    const e = entity();
    const report = bestiaryContext(
      { ...entityDraftOf(e), notes: 'Owes the guild and the river' },
      e,
      bestiaryState,
    );
    expect(report.record).toEqual({ kind: 'NPC', id: 'e1', name: 'Old Tam' });
    expect(field(report, 'categoryId')?.value).toBe('NPCs');
    expect(field(report, 'notes')).toMatchObject({
      label: 'GM notes',
      value: 'Owes the guild and the river',
      unsaved: true,
    });
    expect(field(report, 'label')).toMatchObject({ value: 'the ferryman', unsaved: false });
  });

  it('a bestiary entry', () => {
    const grade = rules.grades[0]!;
    const stat = rules.stats.list[1]!;
    const e = entity({
      id: 'b1',
      name: 'Marsh Wyrm',
      categoryId: 'beasts',
      grade: grade.id,
      level: 12,
      stats: { [stat.id]: 40 },
    } as Partial<Entity>);
    const draft = { ...entityDraftOf(e), level: '14' };
    const report = bestiaryContext(draft, e, bestiaryState);
    expect(report.record).toEqual({ kind: 'Bestiary entry', id: 'b1', name: 'Marsh Wyrm' });
    expect(field(report, 'level')).toMatchObject({ value: '14', unsaved: true });
    expect(field(report, 'grade')).toMatchObject({ value: grade.id, unsaved: false });
    expect(field(report, 'stats')?.value).toBe(`${stat.name} 40`);
  });

  it('an item', () => {
    const stat = rules.stats.list[0]!;
    const def = {
      id: 'sword',
      name: 'Iron Sword',
      rarity: rules.skills.rarities[0]!.id,
      description: 'Plain.',
      slot: null,
      bonuses: [{ stat: stat.id, flat: 2 }],
    } as unknown as ItemDef;
    const report = itemContext({ ...itemDraftOf(def), bonuses: { [stat.id]: '3' } }, def, rules);
    expect(report.record).toEqual({ kind: 'Item', id: 'sword', name: 'Iron Sword' });
    expect(field(report, 'bonuses')).toMatchObject({ value: `${stat.name} 3`, unsaved: true });
    expect(field(report, 'description')).toMatchObject({ value: 'Plain.', unsaved: false });
  });

  it('a quest', () => {
    const quest = {
      id: 'q1',
      title: 'The Drowned Bell',
      text: 'Find it.',
      visible: false,
      days: 3,
      stability: null,
      noticeTo: ['jake'],
    } as unknown as Quest;
    const report = questContext(
      { ...questDraftOf(quest), text: 'Find it before the flood.' },
      quest,
      (id) => (id === 'jake' ? 'Jake' : id),
    );
    expect(report.record).toEqual({ kind: 'Quest', id: 'q1', name: 'The Drowned Bell' });
    expect(field(report, 'text')).toMatchObject({
      value: 'Find it before the flood.',
      unsaved: true,
    });
    expect(field(report, 'visible')).toMatchObject({ value: 'no', unsaved: false });
    expect(field(report, 'noticeTo')).toMatchObject({ value: 'Jake', unsaved: false });
  });

  it('the Evolutions builder', () => {
    const stat = rules.stats.list[2]!;
    const report = evolutionContext({
      characterId: 'jake',
      characterName: 'Jake',
      currentClass: 'Archer',
      shape: 'steps',
      rules,
      options: [
        {
          className: 'Ambitious Hunter',
          description: 'Sharper.',
          allBonus: 2,
          bonus: { [stat.id]: 5 },
          weights: null,
          transforms: [{ skill: 'Basic Archery', name: 'Archery', rarity: 'common' }],
        },
        {
          className: 'Archer',
          description: '',
          allBonus: 0,
          bonus: {},
          weights: null,
          transforms: [],
        },
      ],
    });
    expect(report.panel).toBe('Evolution builder');
    expect(report.record).toEqual({ kind: 'Evolution', id: 'jake', name: 'Jake' });
    expect(field(report, 'shape')?.value).toBe('Three steps');
    expect(field(report, 'option1.className')).toMatchObject({
      value: 'Ambitious Hunter',
      unsaved: true,
    });
    expect(field(report, 'option1.bonus')?.value).toBe(`${stat.name} 5`);
    expect(field(report, 'option1.transforms')?.value).toBe('Basic Archery → Archery (common)');
    expect(field(report, 'option2.className')).toMatchObject({ value: 'Archer', unsaved: false });
    expect(field(report, 'option2.description')?.unsaved).toBe(false);
  });
  it('the three-step Evolutions builder reports every card (review: the default shape)', () => {
    const stat = rules.stats.list[0]!;
    const card = {
      rarity: 'common',
      description: '',
      stats: { [stat.id]: 2 },
      free: 0,
      bonus: {},
      transforms: [],
    };
    const report = evolutionStepsContext({
      characterId: 'jake',
      characterName: 'Jake',
      rules,
      steps: [
        {
          label: 'Class',
          current: 'Archer',
          cards: [
            { ...card, name: 'Archer' },
            {
              ...card,
              name: 'Ambitious Hunter',
              description: 'Sharper.',
              bonus: { [stat.id]: 3 },
              transforms: [{ skill: 'Basic Archery', name: 'Archery', rarity: 'rare' }],
            },
          ],
        },
        { label: 'Profession', current: '', cards: [] },
        { label: 'Race', current: 'Human', cards: [{ ...card, name: 'Human', free: 5 }] },
      ],
    });
    expect(report.record).toEqual({ kind: 'Evolution', id: 'jake', name: 'Jake' });
    expect(field(report, 'shape')?.value).toBe('Three steps');
    expect(field(report, 'class1.name')).toMatchObject({ value: 'Archer', unsaved: false });
    expect(field(report, 'class2.name')).toMatchObject({
      value: 'Ambitious Hunter',
      unsaved: true,
    });
    expect(field(report, 'class2.description')).toMatchObject({ value: 'Sharper.', unsaved: true });
    expect(field(report, 'class2.bonus')?.value).toBe(`${stat.name} 3`);
    expect(field(report, 'class2.transforms')?.value).toBe('Basic Archery → Archery (rare)');
    expect(field(report, 'class1.stats')?.value).toBe(`${stat.name} 2`);
    expect(field(report, 'race1.free')?.value).toBe('5');
    expect(report.fields?.some((f) => f.key.startsWith('profession'))).toBe(false);
  });
});
