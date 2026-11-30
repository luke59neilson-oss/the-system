// MX.3 (DESIGN §11a, D356, D357): the dock's lookup and transcript-search
// tools run in a bounded loop on the live client (a fake fetch here: no paid
// API), and the context carries session notes, recaps and the change history
// while a private journal entry never appears anywhere in what is sent.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_RULES, execute, type Command, type CommandContext } from '@the-system/engine';
import { AnthropicClient, addUsage } from '../src/ai/anthropic';
import { MAX_TOOL_ROUNDS, SpendCounter, counted, type AiRequest } from '../src/ai/client';
import { DOCK_CONTEXT_SETTINGS } from '../src/ai/campaignContext';
import { registerDockRoutes } from '../src/ai/dockRoutes';
import { draftsDir } from '../src/ai/practiceRoutes';
import { NotesStore } from '../src/ai/sessionNotes';
import { transcriptsDir } from '../src/speech/routes';
import { transcriptFile } from '../src/speech/transcript';
import { CampaignStore } from '../src/store';

const PRIVATE = 'PRIVATE-JOURNAL-TOOLS-CANARY-55e1';
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

type Block = Record<string, unknown>;
const answer = (content: Block[], stop: string, usage = { input_tokens: 100, output_tokens: 10 }) =>
  new Response(JSON.stringify({ model: 'claude-sonnet-5-5', content, stop_reason: stop, usage }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
const toolUse = (id: string, name: string, query: string): Block => ({
  type: 'tool_use',
  id,
  name,
  input: { query },
});

/** A live client whose fetch plays `replies` in order and records each body. */
const scripted = (replies: (() => Response)[]) => {
  const bodies: Record<string, unknown>[] = [];
  const client = new AnthropicClient(
    () => 'sk-ant-test-0123456789',
    () => ({ fast: 'f', strong: 'claude-sonnet-5-5' }),
    (_url, init) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      const next = replies[Math.min(bodies.length - 1, replies.length - 1)]!;
      return Promise.resolve(next());
    },
  );
  return { client, bodies };
};

const ask = (extra: Partial<AiRequest> = {}): AiRequest => ({
  role: 'strong',
  system: 'S',
  context: 'C',
  messages: [{ role: 'user', content: 'Who is Jake?' }],
  maxTokens: 100,
  tools: [{ name: 'lookup_record', description: 'd', input_schema: { type: 'object' } }],
  runTool: (name, input) => `${name}:${(input as { query: string }).query}`,
  ...extra,
});

describe('the live client’s tool loop (MX.3)', () => {
  it('runs a tool round, sends the result back, and sums the usage', async () => {
    const { client, bodies } = scripted([
      () =>
        answer(
          [{ type: 'text', text: 'Looking. ' }, toolUse('t1', 'lookup_record', 'Jake')],
          'tool_use',
        ),
      () =>
        answer([{ type: 'text', text: 'Jake is an archer.' }], 'end_turn', {
          input_tokens: 300,
          output_tokens: 20,
        }),
    ]);
    const streamed: string[] = [];
    const r = await client.complete(ask({ onText: (t) => streamed.push(t) }));
    expect(r.text).toBe('Jake is an archer.');
    expect(r.usage).toEqual({ inputTokens: 400, outputTokens: 30 });
    expect(streamed).toEqual(['Jake is an archer.']);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.tools).toBeDefined();
    expect(bodies[0]!.stream).toBeUndefined();
    const msgs = bodies[1]!.messages as { role: string; content: unknown }[];
    expect(msgs).toHaveLength(3);
    expect(msgs[1]!.role).toBe('assistant');
    expect(msgs[2]).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 't1', content: 'lookup_record:Jake' }],
    });
    expect(bodies[1]!.tool_choice).toBeUndefined();
  });

  it('stops after the round cap and makes the model answer', async () => {
    const { client, bodies } = scripted([
      () => answer([toolUse('t', 'lookup_record', 'x')], 'tool_use'),
    ]);
    const r = await client.complete(ask());
    expect(bodies).toHaveLength(MAX_TOOL_ROUNDS + 1);
    expect(bodies.at(-1)!.tool_choice).toEqual({ type: 'none' });
    expect(bodies.slice(0, -1).every((b) => b.tool_choice === undefined)).toBe(true);
    expect(r.usage).toEqual({
      inputTokens: 100 * (MAX_TOOL_ROUNDS + 1),
      outputTokens: 10 * (MAX_TOOL_ROUNDS + 1),
    });
    const counter = new SpendCounter();
    await counted(
      scripted([() => answer([toolUse('t', 'lookup_record', 'x')], 'tool_use')]).client,
      counter,
    ).complete(ask({ maxToolRounds: 1 }));
    expect(counter.snapshot()).toMatchObject({ calls: 1, inputTokens: 200, outputTokens: 20 });
  });

  it('reports a failing tool to the model as an error result', async () => {
    const { client, bodies } = scripted([
      () => answer([toolUse('t1', 'lookup_record', 'x')], 'tool_use'),
      () => answer([{ type: 'text', text: 'Sorry.' }], 'end_turn'),
    ]);
    await client.complete(
      ask({
        runTool: () => {
          throw new Error('boom');
        },
      }),
    );
    const msgs = bodies[1]!.messages as { content: Block[] }[];
    expect(msgs[2]!.content[0]).toMatchObject({ is_error: true, content: 'The tool failed: boom' });
  });

  it('a failure after a billed round still reports what was used', async () => {
    const { client } = scripted([
      () => answer([toolUse('t1', 'lookup_record', 'x')], 'tool_use'),
      () => new Response('down', { status: 500 }),
    ]);
    const counter = new SpendCounter();
    await expect(counted(client, counter).complete(ask())).rejects.toThrow(/500/);
    expect(counter.snapshot()).toMatchObject({ calls: 1, inputTokens: 100 });
  });

  it('sends no tools field when the request has none', async () => {
    const { client, bodies } = scripted([() => answer([{ type: 'text', text: 'hi' }], 'end_turn')]);
    const plain: AiRequest = {
      role: 'strong',
      system: 'S',
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 10,
    };
    await client.complete(plain);
    expect(bodies[0]!.tools).toBeUndefined();
  });

  it('adds cache counts only when present', () => {
    expect(
      addUsage(
        { inputTokens: 1, outputTokens: 2 },
        { inputTokens: 3, outputTokens: 4, cacheReadTokens: 5 },
      ),
    ).toEqual({ inputTokens: 4, outputTokens: 6, cacheReadTokens: 5 });
  });
});

async function campaign() {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'dock-tools-'));
  dirs.push(dataDir);
  let n = 0;
  const now = () => new Date(Date.UTC(2026, 10, 30, 12) + 1000 * n).toISOString();
  const store = CampaignStore.open('main', { dataDir, now });
  const ctx = (actor: CommandContext['actor']): CommandContext => ({
    actor,
    sessionId: null,
    now,
    newId: () => `e${++n}`,
  });
  const apply = (command: Command, c: CommandContext = ctx({ role: 'gm' })) => {
    const r = execute(store.campaign, command, c);
    if (!r.ok) throw new Error(`${command.type}: ${r.error}`);
    store.appendAll(r.events);
  };
  apply({
    type: 'campaign.create',
    name: 'Reef',
    rules: JSON.parse(JSON.stringify(DEFAULT_RULES)) as unknown,
  });
  apply({
    type: 'character.create',
    id: 'jake',
    name: 'Jake',
    className: 'Archer',
    classSkills: [
      { name: 'Basic Archery', rarity: 'inferior' },
      { name: 'Basic Stealth', rarity: 'inferior' },
      { name: 'Archer’s Eye', rarity: 'common' },
    ],
  });
  apply({ type: 'session.start' });
  apply(
    { type: 'note.create', characterId: 'jake', kind: 'journal', title: PRIVATE, body: PRIVATE },
    ctx({ role: 'player', characterId: 'jake' }),
  );
  apply({ type: 'session.end' });
  new NotesStore(draftsDir(store)).write(1, {
    readUpTo: 2,
    notes: ['RUNNING-NOTE-the party crossed the reef'],
    summary: {
      whatHappened: 'RECAP-they found the drowned bell',
      whoDidWhat: [{ character: 'Jake', did: 'shot the eel' }],
      openThreads: [],
      npcsMet: [],
    },
  });
  mkdirSync(transcriptsDir(store), { recursive: true });
  writeFileSync(
    transcriptFile(transcriptsDir(store), 1),
    [
      {
        at: '2026-11-30T12:00:00Z',
        startMs: 0,
        endMs: 1,
        text: 'The bell rings under the water',
        speaker: 'Jake',
      },
      { at: '2026-11-30T12:01:00Z', startMs: 2, endMs: 3, text: 'We go left' },
    ]
      .map((l) => JSON.stringify(l))
      .join('\n'),
  );
  return store;
}

const dockWith = (store: CampaignStore, fetchReplies: (() => Response)[], tiny: boolean) => {
  const { client, bodies } = scripted(fetchReplies);
  const app = Fastify();
  registerDockRoutes(app, {
    client,
    status: () => ({}),
    active: () => ({ store }),
    ...(tiny ? { settings: { ...DOCK_CONTEXT_SETTINGS, fullBudgetChars: 200 } } : {}),
  });
  return { app, bodies };
};

describe('the dock’s campaign context with sessions, recaps and changes (MX.3)', () => {
  it('sends session notes, the recap and the change history, never the private journal', async () => {
    const store = await campaign();
    const { app, bodies } = dockWith(
      store,
      [() => answer([{ type: 'text', text: 'ok' }], 'end_turn')],
      false,
    );
    const r = await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'Page: Home', message: 'Recap?' },
    });
    expect(r.statusCode).toBe(200);
    const sent = JSON.stringify(bodies[0]);
    expect(sent).toContain('RUNNING-NOTE-the party crossed the reef');
    expect(sent).toContain('RECAP-they found the drowned bell');
    expect(sent).toContain('Change history');
    expect(sent).toContain('Jake');
    expect(sent).not.toContain(PRIVATE);
    // Full mode: no tools, and the transcript is never sent whole.
    expect(bodies[0]!.tools).toBeUndefined();
    expect(sent).not.toContain('The bell rings under the water');
  });

  it('in index mode the model looks records up and searches the transcript', async () => {
    const store = await campaign();
    const { app, bodies } = dockWith(
      store,
      [
        () =>
          answer(
            [
              toolUse('a', 'lookup_record', 'Jake'),
              toolUse('b', 'search_transcript', 'bell'),
              toolUse('c', 'lookup_record', PRIVATE),
            ],
            'tool_use',
          ),
        () => answer([{ type: 'text', text: 'Jake heard the bell.' }], 'end_turn'),
      ],
      true,
    );
    const r = await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'Page: Home', message: 'What did Jake hear?' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ text: 'Jake heard the bell.', dock: { calls: 1 } });
    expect((bodies[0]!.tools as { name: string }[]).map((t) => t.name)).toEqual([
      'lookup_record',
      'search_transcript',
    ]);
    const results = (bodies[1]!.messages as { content: unknown }[])[2]!.content as {
      content: string;
    }[];
    expect(results[0]!.content).toContain('## Character: Jake [jake]');
    expect(results[1]!.content).toContain('Jake: The bell rings under the water');
    expect(results[1]!.content).not.toContain('We go left');
    expect(results[2]!.content).toMatch(/^No record matches/);
    // The canary appears only where the model itself typed it (its query, echoed
    // in the "no record" reply); the journal entry never does.
    expect(JSON.stringify(bodies).split(PRIVATE).length).toBe(3);
  });
});
