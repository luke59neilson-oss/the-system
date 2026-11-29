import { describe, expect, it } from 'vitest';
import { execute, type Command, type CommandContext } from '../src/events/commands';
import type { Campaign } from '../src/events/log';
import { CAMPAIGN_FIELD_VISIBILITY } from '../src/projection/player';
import { rawRules, run, testContext } from './helpers/events';
import { newIdeas, parseIdeas } from '../src/ideas/import';

const file = (over: object = {}) =>
  JSON.stringify({
    format: 'the-system-ideas',
    version: 1,
    exported: '2026-11-01T00:00:00Z',
    ideas: [
      {
        id: 'a',
        text: ' A bridge that eats names ',
        kind: 'place',
        tags: ['river'],
        source: 'a walk',
        created: '2026-10-01T00:00:00Z',
        used: false,
      },
      { id: 'b', text: 'Twin smiths', kind: 'strange', tags: 'no', used: true },
    ],
    ...over,
  });

describe('reading story ideas (MW.3)', () => {
  it('parses version 1, with safe defaults', () => {
    const r = parseIdeas(file());
    if (!r.ok) throw new Error(r.error);
    expect(r.ideas[0]).toEqual({
      id: 'a',
      text: 'A bridge that eats names',
      kind: 'place',
      tags: ['river'],
      source: 'a walk',
      created: '2026-10-01T00:00:00Z',
      used: false,
    });
    expect(r.ideas[1]).toMatchObject({ kind: 'other', tags: [], source: '', used: true });
  });
  it('refuses another format, a newer version and broken entries, with a message', () => {
    expect(parseIdeas('{"format":"campaign","version":1}')).toEqual({
      ok: false,
      error: 'This is not an ideas export file',
    });
    expect(parseIdeas(file({ version: 2 }))).toMatchObject({
      ok: false,
      error: expect.stringContaining('version 2') as string,
    });
    expect(parseIdeas(file({ ideas: [{ id: 'x' }] }))).toMatchObject({ ok: false });
    expect(parseIdeas('{not json')).toMatchObject({ ok: false });
  });
  it('splits pasted text on blank lines; the same paragraph keeps its id', () => {
    const r = parseIdeas('First idea\nsecond line\n\n  \nAnother\r\n\r\nFirst idea\nsecond line');
    if (!r.ok) throw new Error(r.error);
    expect(r.ideas.map((i) => i.text)).toEqual(['First idea\nsecond line', 'Another']);
    const again = parseIdeas('Another');
    if (!again.ok) throw new Error(again.error);
    expect(again.ideas[0]?.id).toBe(r.ideas[1]?.id);
    expect(parseIdeas('   \n ')).toMatchObject({ ok: false });
  });
  it('a repeat import adds nothing', () => {
    const r = parseIdeas(file());
    if (!r.ok) throw new Error(r.error);
    expect(newIdeas(r.ideas, new Set(['a', 'b']))).toEqual([]);
    expect(newIdeas(r.ideas, new Set(['a'])).map((i) => i.id)).toEqual(['b']);
  });
});

describe('the Ideas board (MW.3)', () => {
  const ctx = testContext();
  const gm = (c: Campaign, command: Command): Campaign => {
    const r = execute(c, command, ctx);
    if (!r.ok) throw new Error(r.error);
    return r.campaign;
  };
  const start = () =>
    gm(run([{ type: 'campaign.create', name: 'Ideas', rules: rawRules() }]), {
      type: 'idea.add',
      text: 'A bridge that eats names',
      kind: 'place',
      tags: ['river'],
    });

  it('adds, edits, pins and marks used; undoing used restores it', () => {
    let c = start();
    const id = c.state!.ideaOrder[0]!;
    c = gm(c, { type: 'idea.edit', ideaId: id, text: 'A hungry bridge', pinned: true, used: true });
    expect(c.state!.ideas[id]).toMatchObject({ text: 'A hungry bridge', pinned: true, used: true });
    c = gm(c, { type: 'idea.edit', ideaId: id, used: false });
    expect(c.state!.ideas[id]).toMatchObject({
      text: 'A hungry bridge',
      pinned: true,
      used: false,
    });
  });
  it('a repeat import skips what is held', () => {
    const parsed = parseIdeas(file());
    if (!parsed.ok) throw new Error(parsed.error);
    const c = gm(start(), { type: 'idea.import', ideas: parsed.ideas });
    expect(c.state!.ideaOrder).toHaveLength(3);
    expect(execute(c, { type: 'idea.import', ideas: parsed.ideas }, ctx).ok).toBe(false);
    expect(c.state!.ideaOrder).toHaveLength(3);
  });
  it('an idea imported with a prototype-name id survives later events (QF.75)', () => {
    const parsed = parseIdeas(
      JSON.stringify({
        format: 'the-system-ideas',
        version: 1,
        ideas: [{ id: '__proto__', text: 'Hook text' }],
      }),
    );
    if (!parsed.ok) throw new Error(parsed.error);
    let c = gm(start(), { type: 'idea.import', ideas: parsed.ideas });
    c = gm(c, { type: 'idea.add', text: 'second' });
    const s = c.state!;
    expect(Object.hasOwn(s.ideas, '__proto__')).toBe(true);
    expect(
      s.ideaOrder.map((id) => (Object.hasOwn(s.ideas, id) ? s.ideas[id]!.text : null)),
    ).toEqual(['A bridge that eats names', 'Hook text', 'second']);
    expect(Object.hasOwn(JSON.parse(JSON.stringify(s.ideas)) as object, '__proto__')).toBe(true);
  });
  it('a player can neither issue idea commands nor see ideas', () => {
    const c = start();
    const asPlayer: CommandContext = {
      ...ctx,
      actor: { role: 'player', characterId: 'jake' },
    };
    expect(execute(c, { type: 'idea.add', text: 'x' }, asPlayer).ok).toBe(false);
    expect(CAMPAIGN_FIELD_VISIBILITY.ideas).toBe('gm');
    expect(CAMPAIGN_FIELD_VISIBILITY.ideaOrder).toBe('gm');
  });
});
