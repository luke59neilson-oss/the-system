import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, emptyCampaign, execute, type CampaignState } from '@the-system/engine';
import {
  buildCampaignContext,
  capToolText,
  findOpen,
  contextEntries,
  DOCK_CONTEXT_SETTINGS,
  lookupRecord,
  searchTranscript,
} from '../src/ai/campaignContext';
import { AnthropicClient } from '../src/ai/anthropic';
import { costOf, SpendCounter } from '../src/ai/client';
import type { TranscriptLine } from '../src/speech/transcript';

// MX.3 (DESIGN §11a "What it knows: the campaign"): fixtures only, no paid API.
const base = (): CampaignState => {
  const r = execute(
    emptyCampaign(),
    { type: 'campaign.create', name: 'Reef', rules: JSON.parse(JSON.stringify(DEFAULT_RULES)) },
    {
      actor: { role: 'gm' },
      sessionId: null,
      now: () => '2026-11-29T23:00:00.000Z',
      newId: () => 'e1',
    },
  );
  if (!r.ok || !r.campaign.state) throw new Error('no state');
  return r.campaign.state;
};

const PRIVATE = 'PRIVATE-JOURNAL-CANARY-7f3a';
const SHARED = 'SHARED-JOURNAL-ENTRY-91bc';
const note = (
  id: string,
  kind: string,
  body: string,
  shareable: boolean,
  author: string | null,
) => ({
  id,
  kind,
  author,
  title: `${id} title`,
  body,
  tags: [],
  shareable,
  createdAt: '2026-11-29T23:00:00Z',
  updatedAt: '2026-11-29T23:00:00Z',
});

const withNotes = (): CampaignState => {
  const s = base();
  const notes = {
    secret: note('secret', 'journal', PRIVATE, false, 'jake'),
    shared: note('shared', 'journal', SHARED, true, 'jake'),
    lore: note('lore', 'gm', 'The reef sings at dusk.', false, null),
  };
  return {
    ...s,
    notes: notes as unknown as CampaignState['notes'],
    noteOrder: ['secret', 'shared', 'lore'],
  };
};

describe('the dock campaign context (MX.3)', () => {
  it('never carries a private journal entry, in full or index mode, or through lookup', () => {
    const state = withNotes();
    const full = buildCampaignContext(state);
    expect(full.mode).toBe('full');
    expect(full.text).not.toContain(PRIVATE);
    expect(full.text).not.toContain('secret title');
    const tiny = { ...DOCK_CONTEXT_SETTINGS, fullBudgetChars: 100 };
    const index = buildCampaignContext(state, { settings: tiny, open: { id: 'secret' } });
    expect(index.mode).toBe('index');
    expect(index.text).not.toContain(PRIVATE);
    expect(lookupRecord(index.entries, 'secret')).toEqual([]);
    expect(JSON.stringify(contextEntries(state))).not.toContain(PRIVATE);
  });

  it('carries a shareable journal entry and the GM’s lore notes', () => {
    const ctx = buildCampaignContext(withNotes());
    expect(ctx.text).toContain(SHARED);
    expect(ctx.text).toContain('The reef sings at dusk.');
    expect(ctx.text).toContain('Rules settings');
    expect(ctx.text).toContain('Campaign "Reef"');
  });

  it('puts the Voice and style note first when it is set', () => {
    const ctx = buildCampaignContext(withNotes(), { voice: 'Salt-worn, terse; no modern slang.' });
    expect(ctx.text.startsWith('Voice and style')).toBe(true);
    expect(ctx.text).toContain('no modern slang');
    expect(buildCampaignContext(withNotes(), { voice: '  ' }).text.startsWith('Campaign')).toBe(
      true,
    );
  });

  it('above the budget sends the index plus the open record, and lookup returns a record whole', () => {
    const state = withNotes();
    const settings = { ...DOCK_CONTEXT_SETTINGS, fullBudgetChars: 500, indexLineChars: 40 };
    const ctx = buildCampaignContext(state, { settings, open: { id: 'lore' } });
    expect(ctx.mode).toBe('index');
    expect(ctx.text).toContain('lookup_record');
    // One line per record.
    for (const e of ctx.entries) expect(ctx.text).toContain(`${e.kind}: ${e.name} [${e.id}]`);
    // The rules record is long; the index carries only its start.
    const rules = ctx.entries.find((e) => e.id === 'rules')!;
    expect(rules.full.length).toBeGreaterThan(40);
    expect(ctx.text).not.toContain(rules.full);
    // The open record is whole.
    expect(ctx.text).toContain(
      'The record the GM has open, in full:\n## Lore note: lore title [lore]',
    );
    const found = lookupRecord(ctx.entries, 'rules');
    expect(found).toHaveLength(1);
    expect(found[0]!.full).toBe(rules.full);
    expect(lookupRecord(ctx.entries, 'LORE TITLE')[0]!.id).toBe('lore');
    expect(lookupRecord(ctx.entries, '')).toEqual([]);
    expect(lookupRecord(ctx.entries, 'title', 1)).toHaveLength(1);
    // Under the budget, whole.
    expect(buildCampaignContext(state).text).toContain(rules.full);
  });

  it('transcript search is bounded in lines and characters, newest first', () => {
    const lines: TranscriptLine[] = Array.from({ length: 100 }, (_, i) => ({
      at: `2026-11-29T20:${String(i % 60).padStart(2, '0')}:00Z`,
      startMs: i,
      endMs: i + 1,
      text: `${i % 2 === 0 ? 'the kraken' : 'a gull'} line ${i} ${'x'.repeat(200)}`,
    }));
    const hits = searchTranscript(lines, 'KRAKEN line', {
      searchMaxHits: 5,
      searchMaxChars: 100_000,
    });
    expect(hits.map((h) => h.index)).toEqual([98, 96, 94, 92, 90]);
    const capped = searchTranscript(lines, 'kraken', { searchMaxHits: 50, searchMaxChars: 500 });
    expect(
      capped.reduce((n, h) => n + h.text.length - (h.text.endsWith('…') ? 1 : 0), 0),
    ).toBeLessThanOrEqual(500);
    expect(capped.length).toBeLessThan(5);
    expect(searchTranscript(lines, '   ')).toEqual([]);
    expect(searchTranscript(lines, 'kraken').length).toBeLessThanOrEqual(
      DOCK_CONTEXT_SETTINGS.searchMaxHits,
    );
  });
});

describe('prompt caching (MX.3)', () => {
  const reply = (usage: Record<string, number>) =>
    new Response(
      JSON.stringify({
        model: 'claude-sonnet-5-5',
        content: [{ type: 'text', text: 'ok' }],
        usage,
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

  it('puts the cache marker on the context block, and only there', async () => {
    const bodies: unknown[] = [];
    const client = new AnthropicClient(
      () => 'sk-ant-test-0123456789',
      () => ({ fast: 'f', strong: 's' }),
      (_url, init) => {
        bodies.push(JSON.parse(String(init.body)));
        return Promise.resolve(reply({ input_tokens: 10, output_tokens: 2 }));
      },
    );
    await client.complete({
      role: 'strong',
      system: 'You are Claude.',
      context: 'CAMPAIGN BLOCK',
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 10,
    });
    await client.complete({
      role: 'strong',
      system: 'Plain.',
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 10,
    });
    const [cached, plain] = bodies as { system: unknown }[];
    expect(cached!.system).toEqual([
      { type: 'text', text: 'You are Claude.' },
      { type: 'text', text: 'CAMPAIGN BLOCK', cache_control: { type: 'ephemeral' } },
    ]);
    expect(plain!.system).toBe('Plain.');
  });

  it('reads cache usage and prices it on the spend counter', async () => {
    const client = new AnthropicClient(
      () => 'sk-ant-test-0123456789',
      () => ({ fast: 'f', strong: 'claude-sonnet-5-5' }),
      () =>
        Promise.resolve(
          reply({
            input_tokens: 1_000_000,
            output_tokens: 0,
            cache_creation_input_tokens: 1_000_000,
            cache_read_input_tokens: 1_000_000,
          }),
        ),
    );
    const r = await client.complete({
      role: 'strong',
      system: 's',
      context: 'c',
      messages: [],
      maxTokens: 1,
    });
    expect(r.usage).toEqual({
      inputTokens: 1_000_000,
      outputTokens: 0,
      cacheWriteTokens: 1_000_000,
      cacheReadTokens: 1_000_000,
    });
    // Sonnet 5.5 at $2 per million: 2 + 2 × 1.25 + 2 × 0.1.
    expect(costOf(r.model, r.usage)).toBeCloseTo(4.7, 6);
    const counter = new SpendCounter();
    counter.record(r);
    expect(counter.snapshot()).toMatchObject({ calls: 1, inputTokens: 3_000_000, dollars: 4.7 });
  });
});

describe('sessions and the change history in the context (MX.3, D357)', () => {
  it('lists each session with its notes and recap, and caps the change history at the newest rows', () => {
    const changes = Array.from({ length: 5 }, (_, i) => ({
      at: `2026-11-30T00:0${i}:00Z`,
      actor: 'gm',
      lines: [`change ${i}`],
      undone: i === 4,
    }));
    const entries = contextEntries(
      base(),
      {
        sessions: [
          {
            number: 1,
            startedAt: 'a',
            endedAt: null,
            startDay: 1,
            endDay: null,
            notes: ['NOTE-1'],
            summary: { whatHappened: 'RECAP-1' },
          },
        ],
        changes,
      },
      { changeHistoryMax: 2 },
    );
    const session = entries.find((e) => e.kind === 'Session')!;
    expect(session).toMatchObject({ id: 'session-1', name: 'Session 1' });
    expect(session.full).toContain('NOTE-1');
    expect(session.full).toContain('RECAP-1');
    const history = entries.find((e) => e.kind === 'Change history')!;
    expect(history.full).not.toContain('change 2');
    expect(history.full).toContain('change 3');
    expect(history.full).toContain('change 4 (undone)');
    expect(history.full).toContain('The newest 2 of 5 changes');
    expect(contextEntries(base()).some((e) => e.kind === 'Change history')).toBe(false);
  });
});

describe('the open record and tool-result caps (MX.3 review, D360)', () => {
  const entries = [
    { kind: 'Class', id: 'ranger', name: 'Ranger', full: '{"class":true}' },
    { kind: 'Skill', id: 'ranger', name: 'Ranger', full: '{"skill":true}' },
    { kind: 'Bestiary entry', id: 'bob', name: 'Bob', full: '{}' },
    { kind: 'Item', id: 'sword', name: 'Sword', full: '{}' },
  ];
  it('matches the open record by kind and id when ids repeat across libraries', () => {
    expect(findOpen(entries, { kind: 'Skill', id: 'ranger' })?.full).toBe('{"skill":true}');
    expect(findOpen(entries, { kind: 'Class', id: 'ranger' })?.full).toBe('{"class":true}');
  });
  it('sends no record when only a repeated id matches', () => {
    expect(findOpen(entries, { kind: 'Title', id: 'ranger' })).toBeUndefined();
  });
  it('maps the page kind NPC to a bestiary entry and accepts a unique id', () => {
    expect(findOpen(entries, { kind: 'NPC', id: 'bob' })?.id).toBe('bob');
    expect(findOpen(entries, { kind: 'Weapon', id: 'sword' })?.id).toBe('sword');
  });
  it('cuts a long tool result with a note, and leaves a short one alone', () => {
    expect(capToolText('abc', 10)).toBe('abc');
    const cut = capToolText('x'.repeat(50), 10);
    expect(cut.startsWith('x'.repeat(10))).toBe(true);
    expect(cut).toContain('Cut at 10 characters');
    expect(cut.length).toBeLessThan(120);
  });
  it('keeps the full-context budget near 100k tokens at ~3 characters a token', () => {
    expect(DOCK_CONTEXT_SETTINGS.fullBudgetChars).toBeLessThanOrEqual(300_000);
  });
});
