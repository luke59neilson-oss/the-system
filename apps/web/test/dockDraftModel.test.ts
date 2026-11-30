import { describe, expect, it } from 'vitest';
import {
  applied,
  displayAnswer,
  fillValues,
  inserted,
  insertTarget,
  matchField,
  parseFill,
  placeOf,
  stripMarkdown,
  proposalFor,
  undoPlan,
  undoValues,
  type DraftField,
} from '../src/gm/dockDraftModel';
import { ContextRegistry, describeContext } from '../src/gm/pageContext';

// MX.5 (DESIGN §11a "Insert" and "Fill this form", D364, D365).
const classForm: DraftField[] = [
  { key: 'name', label: 'Name', value: 'Archer' },
  { key: 'description', label: 'Description', value: 'Old text' },
];
const npcForm: DraftField[] = [
  { key: 'name', label: 'Name', value: '' },
  { key: 'label', label: 'Player label', value: '' },
  { key: 'level', label: 'Level', value: '3' },
  { key: 'text', label: 'Identify text', value: '' },
  { key: 'notes', label: 'GM notes', value: 'keep' },
];
const fence = (o: unknown) => `Here you go.\n\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\``;

describe('matching a draft to the form (MX.5)', () => {
  it('matches fields by key or label, ignoring case, punctuation and asides', () => {
    expect(matchField(npcForm, 'player label')?.key).toBe('label');
    expect(matchField(npcForm, 'GM Notes')?.key).toBe('notes');
    expect(matchField(npcForm, 'notes')?.key).toBe('notes');
    expect(matchField(classForm, 'Description (GM only for now)')?.key).toBe('description');
    expect(matchField(npcForm, 'Stats')).toBeNull();
    expect(matchField(npcForm, '  ')).toBeNull();
  });

  it('reads a fill block: unknown fields, non-text and unchanged values drop out', () => {
    const fill = parseFill(
      fence({
        fill: {
          Name: 'Marrow Fen',
          'Player label': 'Hooded bandit',
          Level: 3,
          Stats: 'STR 9',
          'GM notes': { nested: true },
          name: 'Second name ignored',
        },
      }),
      npcForm,
    );
    expect(fill).toEqual([
      { key: 'name', label: 'Name', before: '', after: 'Marrow Fen' },
      { key: 'label', label: 'Player label', before: '', after: 'Hooded bandit' },
    ]);
    expect(parseFill('no block here', npcForm)).toBeNull();
    expect(parseFill('```json\n{not json\n```', npcForm)).toBeNull();
    expect(parseFill(fence({ fill: ['a'] }), npcForm)).toBeNull();
  });

  it('a plain answer is for the field the question names, else the first long text field', () => {
    expect(insertTarget('Write a description', classForm)?.key).toBe('description');
    expect(insertTarget('A better name please', classForm)?.key).toBe('name');
    expect(insertTarget('Write the identify text', npcForm)?.key).toBe('text');
    expect(insertTarget('Something about the reef', npcForm)).toBeNull();
    expect(insertTarget('x', [{ key: 'name', label: 'Name', value: '' }])).toBeNull();
  });

  it('a fenced or torn content file is not field text (MX.A review, D380)', () => {
    const torn = 'Here they are.\n\n```json\n{"format": "the-system/content", "bestiary": [{"na';
    expect(proposalFor('Describe three bandits', torn, classForm)).toEqual({ kind: 'none' });
    const cut = 'Tide archers who\n\n(Claude ran out of room and this answer was cut off.)';
    expect(proposalFor('Describe it', cut, classForm)).toEqual({ kind: 'none' });
  });

  it('proposes Insert, Fill or nothing', () => {
    expect(proposalFor('Describe it', 'Tide archers.', classForm)).toEqual({
      kind: 'insert',
      field: classForm[1],
      text: 'Tide archers.',
    });
    const fill = proposalFor('fill it', fence({ fill: { Name: 'Rook' } }), npcForm);
    expect(fill.kind).toBe('fill');
    expect(proposalFor('fill it', fence({ fill: { Level: '3' } }), npcForm)).toEqual({
      kind: 'none',
    });
    expect(proposalFor('x', 'text', [])).toEqual({ kind: 'none' });
    expect(proposalFor('x', '   ', classForm)).toEqual({ kind: 'none' });
  });

  it('shows a fill answer without its block; other code blocks stay', () => {
    expect(displayAnswer(fence({ fill: { Name: 'R' } }))).toBe('Here you go.');
    expect(displayAnswer('```json\n{"fill":{}}\n```')).toBe('Proposed changes for this form:');
    expect(displayAnswer('```json\n{"a":1}\n```')).toBe('```json\n{"a":1}\n```');
  });

  it('shows a drafted-records answer without its content block (MX.6)', () => {
    const block = { format: 'the-system/content', version: 1, bestiary: [] };
    expect(displayAnswer(fence(block))).toBe('Here you go.');
    expect(displayAnswer('```json\n' + JSON.stringify(block) + '\n```')).toBe('Drafted records:');
  });
});

describe('insert, apply and undo (MX.5)', () => {
  it('replaces or appends', () => {
    expect(inserted('Old', 'New', 'replace')).toBe('New');
    expect(inserted('Old  \n', 'New', 'append')).toBe('Old\n\nNew');
    expect(inserted('  ', 'New', 'append')).toBe('New');
  });

  it('applies only the ticked changes', () => {
    const changes = parseFill(
      fence({ fill: { Name: 'A', 'Player label': 'B', 'GM notes': 'C' } }),
      npcForm,
    )!;
    expect(applied(changes, new Set(['label']))).toEqual({ name: 'A', notes: 'C' });
  });

  it('undo puts back what was there, but leaves fields the GM changed since', () => {
    const wrote = { name: 'A', notes: 'C' };
    const before = { name: '', notes: 'keep' };
    const now: DraftField[] = [
      { key: 'name', label: 'Name', value: 'A' },
      { key: 'notes', label: 'GM notes', value: 'C, edited by the GM' },
    ];
    expect(undoValues(wrote, before, now)).toEqual({
      values: { name: '' },
      skipped: ['GM notes'],
    });
    expect(undoValues(wrote, before, [])).toEqual({ values: {}, skipped: ['name', 'notes'] });
  });
});

describe('the registry lets the dock write into the current form only (MX.5)', () => {
  it('writes only accepted keys into a mounted form, and lists the fillable fields', () => {
    const reg = new ContextRegistry();
    const got: Record<string, string>[] = [];
    reg.report('page', { page: 'Library & settings' });
    reg.report('form', {
      record: { kind: 'Class', id: 'c1', name: 'Archer' },
      fields: [
        { key: 'name', label: 'Name', value: 'Archer', unsaved: false },
        { key: 'weights', label: 'Stat weights', value: 'x', unsaved: false },
      ],
    });
    reg.setWriter('form', { keys: ['name'], write: (v) => got.push({ ...v }) });
    const ctx = reg.current();
    expect(ctx.formId).toBe('form');
    expect(ctx.writable).toEqual(['name']);
    expect(describeContext(ctx)).toContain('Fields Claude can fill: Name');
    expect(reg.write('form', { name: 'Rook', weights: 'y' })).toBe(true);
    expect(got).toEqual([{ name: 'Rook' }]);
    expect(reg.write('form', { weights: 'y' })).toBe(false);
    expect(reg.write('gone', { name: 'x' })).toBe(false);
    reg.remove('form');
    expect(reg.write('form', { name: 'x' })).toBe(false);
    expect(reg.current().formId).toBeUndefined();
  });

  it('a form with no writer offers nothing to fill', () => {
    const reg = new ContextRegistry();
    reg.report('form', {
      record: { kind: 'Item', id: 'i1', name: 'Rope' },
      fields: [{ key: 'name', label: 'Name', value: 'Rope', unsaved: false }],
    });
    expect(reg.current().writable).toBeUndefined();
    expect(describeContext(reg.current())).not.toContain('Claude can fill');
  });
});

describe('placeOf and undoPlan (D366)', () => {
  const archer = { formId: 'origin-class', record: { kind: 'Class', id: 'archer' } };
  const caster = { formId: 'origin-class', record: { kind: 'Class', id: 'caster' } };
  it('tells records on the same form apart, and a new draft from a saved one', () => {
    expect(placeOf(archer)).not.toBe(placeOf(caster));
    expect(placeOf({ formId: 'origin-class', record: { kind: 'Class', id: null } })).not.toBe(
      placeOf(archer),
    );
    expect(placeOf({ ...archer })).toBe(placeOf(archer));
    expect(placeOf({})).toBe('||');
  });
  it('undoes only on the record the values went into', () => {
    expect(undoPlan(placeOf(archer), placeOf(archer))).toEqual({ kind: 'undo' });
    expect(undoPlan(placeOf(archer), placeOf(caster))).toEqual({
      kind: 'elsewhere',
      note: 'Open that form again to undo',
    });
    expect(undoPlan(placeOf(archer), placeOf({}))).toMatchObject({ kind: 'elsewhere' });
  });
});

describe('undoPlan after the GM saves a new record (D368)', () => {
  it('says there is nothing to undo once the new record has an id', () => {
    const fresh = placeOf({ formId: 'bestiary', record: { kind: 'NPC', id: null } });
    const savedOne = placeOf({ formId: 'bestiary', record: { kind: 'NPC', id: 'e1' } });
    expect(undoPlan(fresh, savedOne)).toEqual({
      kind: 'saved',
      note: 'Saved since, so there is nothing to undo',
    });
    // Another form, or a saved record to a different one, is still elsewhere.
    expect(
      undoPlan(fresh, placeOf({ formId: 'origin', record: { kind: 'NPC', id: 'e1' } })),
    ).toMatchObject({ kind: 'elsewhere' });
    expect(
      undoPlan(savedOne, placeOf({ formId: 'bestiary', record: { kind: 'NPC', id: 'e2' } })),
    ).toMatchObject({ kind: 'elsewhere' });
  });
});

describe('a Fill answer that cannot apply shows its values read-only (QF.77)', () => {
  const answer =
    'Here is a bandit.\n\n```json\n' +
    JSON.stringify({ fill: { Name: 'Marrow Fen', level: 7, Bogus: 'kept', skip: { a: 1 } } }) +
    '\n```';
  it('lists every proposed text value, named by the form label when one matches', () => {
    expect(fillValues(answer, [{ key: 'level', label: 'Level' }])).toEqual([
      { name: 'Name', value: 'Marrow Fen' },
      { name: 'Level', value: '7' },
      { name: 'Bogus', value: 'kept' },
    ]);
  });
  it('needs no open form, so a reopened dock or a form with no writer still reads it', () => {
    expect(fillValues(answer)).toHaveLength(3);
    // The live list is empty on a form with no writable fields, yet values show.
    expect(proposalFor('FILL', answer, [])).toEqual({ kind: 'none' });
    expect(fillValues(answer)?.[0]).toEqual({ name: 'Name', value: 'Marrow Fen' });
  });
  it('is null for answers with no fill block, an empty one, or a records block', () => {
    expect(fillValues('Plain answer.')).toBeNull();
    expect(fillValues('```json\n{"fill": {}}\n```')).toBeNull();
    expect(fillValues('```json\n{"format": "the-system/content", "npcs": []}\n```')).toBeNull();
    expect(fillValues('```json\n{"fill": "nope"}\n```')).toBeNull();
  });
});

describe('Insert only for a draft that fits a field (QF.78)', () => {
  it('a plain question gets no Insert, even when it names a field', () => {
    for (const q of [
      'what level is the party?',
      'What level is the party',
      'Who is the strongest NPC?',
      'is this name taken?',
      'How many skills does Jake have',
    ]) {
      expect(insertTarget(q, npcForm), q).toBeNull();
      expect(proposalFor(q, 'They are level 4.', npcForm), q).toEqual({ kind: 'none' });
    }
  });
  it('asking for text for a field, or a new value of one, offers Insert', () => {
    expect(insertTarget('Describe this bandit', npcForm)?.key).toBe('text');
    expect(insertTarget('Some notes on the reef', classForm)?.key).toBe('description');
    expect(insertTarget('Can you write a description?', classForm)?.key).toBe('description');
    expect(insertTarget("What's a better name?", classForm)?.key).toBe('name');
    expect(insertTarget('Flesh out the lore', classForm)?.key).toBe('description');
    expect(insertTarget('Name: something tidal', classForm)?.key).toBe('name');
  });
  it('a request for text on a form with no long field and no named field offers nothing', () => {
    expect(insertTarget('Write something', [{ key: 'name', label: 'Name', value: '' }])).toBeNull();
  });
});

describe('plain text in field drafts (QF.79)', () => {
  it('takes basic Markdown out of a draft', () => {
    expect(stripMarkdown('## The Reef\n\n**Bold** and *soft* and __strong__ words.')).toBe(
      'The Reef\n\nBold and soft and strong words.',
    );
    expect(stripMarkdown('- one\n* two\n+ three')).toBe('• one\n• two\n• three');
    expect(stripMarkdown('Use `Identify` on [the stalker](https://x.example/a).')).toBe(
      'Use Identify on the stalker.',
    );
    expect(stripMarkdown('> quoted line\n\n---\n\nafter')).toBe('quoted line\n\nafter');
    expect(stripMarkdown('_lean_ text')).toBe('lean text');
  });
  it('leaves plain text alone, including snake_case, 2*3 and a lone dash', () => {
    for (const t of [
      'Reef archers who loose arrows with the tide at their backs.',
      'snake_case_name stays',
      'Deals 2*3 damage, then 4 * 5.',
      'A dash - in a sentence.',
      '1. First\n2. Second',
    ]) {
      expect(stripMarkdown(t)).toBe(t);
    }
  });
  it('Insert and Fill offer the stripped text', () => {
    expect(proposalFor('Describe it', '**Tide** archers.', classForm)).toEqual({
      kind: 'insert',
      field: classForm[1],
      text: 'Tide archers.',
    });
    const fill = proposalFor('fill it', fence({ fill: { Name: '**Rook**' } }), npcForm);
    expect(fill.kind === 'fill' && fill.changes[0]!.after).toBe('Rook');
  });
});

describe('QF.78 review round 1: nouns in plain questions, everyday asks', () => {
  const form: DraftField[] = [
    { key: 'name', label: 'Name', value: '' },
    { key: 'level', label: 'Level', value: '' },
    { key: 'text', label: 'Identify text', value: '' },
    { key: 'description', label: 'Description', value: '' },
  ];
  it('a plain question with a text noun in it gets no Insert', () => {
    for (const q of [
      'What does the Identify text do?',
      'What are the notes on Jake?',
      'Is the description too long?',
      'What does the lore say about the reef?',
      "What's the summary of last session?",
    ]) {
      expect(insertTarget(q, form), q).toBeNull();
    }
  });
  it('everyday asks for text or a value get Insert', () => {
    expect(insertTarget('Can you give me a name?', form)?.key).toBe('name');
    expect(insertTarget('Any ideas for the name?', form)?.key).toBe('name');
    expect(insertTarget('Give me a one-liner for this', form)?.key).toBe('text');
    expect(insertTarget('Give them a backstory', form)?.key).toBe('text');
    expect(insertTarget('Trim this down', form)?.key).toBe('text');
    expect(insertTarget('Shorten the description', form)?.key).toBe('description');
  });
});

describe('QF.79 review round 1: blank lines and long whitespace', () => {
  it('keeps paragraph breaks before headings and quotes', () => {
    expect(stripMarkdown('a\n\n# H\nb')).toBe('a\n\nH\nb');
    expect(stripMarkdown('a\n\n> q')).toBe('a\n\nq');
    expect(stripMarkdown('one\n\n- x\n- y\n\ntwo')).toBe('one\n\n• x\n• y\n\ntwo');
  });
  it('keeps System labels and bracketed names', () => {
    for (const t of ['[Archer – lvl 5]', '[Iron Sword] (rare)', '-5 gold and A - B']) {
      expect(stripMarkdown(t)).toBe(t);
    }
  });
  it('runs in linear time on long whitespace runs', () => {
    const big = `x${' \n'.repeat(20000)}y`;
    const t0 = performance.now();
    stripMarkdown(big);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe('QF.78 review round 2: verbs in a how-to question', () => {
  const form: DraftField[] = [
    { key: 'name', label: 'Name', value: '' },
    { key: 'level', label: 'Level', value: '' },
    { key: 'text', label: 'Identify text', value: '' },
  ];
  it('a how-to question with a writing verb gets no Insert; a request does', () => {
    for (const q of [
      'How do I add a condition?',
      'How do I create a character?',
      'What tone does the Rook have?',
      'Should I give them a shield?',
      'What do I add to Level?',
      'What options does the Level field have?',
    ]) {
      expect(insertTarget(q, form), q).toBeNull();
    }
    expect(insertTarget('Could you write the identify text?', form)?.key).toBe('text');
    expect(insertTarget('Can you add some flavor?', form)?.key).toBe('text');
  });
});
