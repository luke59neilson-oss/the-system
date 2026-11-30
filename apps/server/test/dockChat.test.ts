import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_RULES, execute } from '@the-system/engine';
import { AiError, type AiClient, type AiRequest } from '../src/ai/client';
import { DOCK_SETTINGS_FILE, registerDockRoutes, threadsFile } from '../src/ai/dockRoutes';
import { CampaignStore } from '../src/store';
import { readFileSync, existsSync } from 'node:fs';

// MX.4 (DESIGN §11a "Chat", D358, D359): threads, streaming, the dock's model, errors.
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function campaignStore() {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'dock-chat-'));
  dirs.push(dataDir);
  let n = 0;
  const now = () => new Date(Date.UTC(2026, 10, 30, 12) + 1000 * n).toISOString();
  const store = CampaignStore.open('main', { dataDir, now });
  const r = execute(
    store.campaign,
    {
      type: 'campaign.create',
      name: 'Reef',
      rules: JSON.parse(JSON.stringify(DEFAULT_RULES)) as unknown,
    },
    { actor: { role: 'gm' }, sessionId: null, now, newId: () => `e${++n}` },
  );
  if (!r.ok) throw new Error(r.error);
  store.appendAll(r.events);
  return { store, dataDir };
}

/** A client that streams its answer in two pieces; fails while `fail` is set. */
function client() {
  const seen: AiRequest[] = [];
  const state = { failing: false };
  const c: AiClient = {
    complete(request) {
      seen.push(request);
      if (state.failing) return Promise.reject(new AiError('Network trouble', 'network'));
      request.onText?.('Rook, ');
      request.onText?.('Fen and Ash');
      return Promise.resolve({
        text: 'Rook, Fen and Ash',
        model: request.model ?? 'claude-sonnet-5-5',
        usage: { inputTokens: 1000, outputTokens: 100 },
      });
    },
  };
  return { seen, state, client: c };
}

function setup() {
  const { store, dataDir } = campaignStore();
  const ai = client();
  const settingsDir = path.join(dataDir, 'appdata');
  let clock = Date.UTC(2026, 10, 30, 12);
  const app = Fastify();
  registerDockRoutes(app, {
    client: ai.client,
    status: () => ({ hasKey: true }),
    active: () => ({ store }),
    settingsDir,
    now: () => (clock += 1000),
  });
  return { app, ai, store, settingsDir };
}

const events = (body: string) =>
  body
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as Record<string, unknown>);

describe('dock chat threads (MX.4)', () => {
  it('New chat, ask (streamed), and the answer is kept in the thread', async () => {
    const { app, ai, store } = setup();
    expect((await app.inject({ url: '/api/gm/ai/dock/threads' })).json()).toEqual({ threads: [] });
    const created = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json()
      .thread as { id: string; title: string };
    expect(created.title).toBe('New chat');

    const res = await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: {
        page: 'Page: Home',
        message: 'Three bandit names',
        thread: created.id,
        stream: true,
      },
    });
    expect(res.headers['content-type']).toContain('application/x-ndjson');
    const ev = events(res.body);
    expect(ev.map((e) => e.type)).toEqual(['start', 'text', 'text', 'done']);
    expect(ev.slice(1, 3).map((e) => e.delta)).toEqual(['Rook, ', 'Fen and Ash']);
    const done = ev[3]!;
    expect(done.text).toBe('Rook, Fen and Ash');
    expect(done.cost).toBeGreaterThan(0);
    expect(done.dock).toMatchObject({ calls: 1 });
    expect((done.thread as { title: string }).title).toBe('Three bandit names');

    // The thread is on disk, in the campaign's GM-only co-DM folder.
    expect(existsSync(threadsFile(store))).toBe(true);
    const thread = (await app.inject({ url: `/api/gm/ai/dock/threads/${created.id}` })).json()
      .thread as { messages: { role: string; text: string }[] };
    expect(thread.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'Three bandit names'],
      ['assistant', 'Rook, Fen and Ash'],
    ]);

    // A follow-up sends the earlier turns first, the page block only with the new question.
    await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'Page: Library', message: 'Shorter', thread: created.id, stream: true },
    });
    const msgs = ai.seen[1]!.messages;
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(msgs[0]!.content).toBe('Three bandit names');
    expect(msgs[2]!.content).toContain('Page: Library');
    expect(msgs[2]!.content).toContain('Shorter');
  });

  it('an error adds nothing to the thread and says what went wrong', async () => {
    const { app, ai } = setup();
    const id = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    ai.state.failing = true;
    const ev = events(
      (
        await app.inject({
          method: 'POST',
          url: '/api/gm/ai/dock',
          payload: { page: '', message: 'Hello', thread: id, stream: true },
        })
      ).body,
    );
    expect(ev.at(-1)).toMatchObject({ type: 'error', error: 'Network trouble' });
    const t = (await app.inject({ url: `/api/gm/ai/dock/threads/${id}` })).json().thread as {
      messages: unknown[];
      title: string;
    };
    expect(t.messages).toEqual([]);
    expect(t.title).toBe('New chat');
    // Retry: the same question again, now answered.
    ai.state.failing = false;
    const again = events(
      (
        await app.inject({
          method: 'POST',
          url: '/api/gm/ai/dock',
          payload: { page: '', message: 'Hello', thread: id, stream: true },
        })
      ).body,
    );
    expect(again.at(-1)).toMatchObject({ type: 'done' });
  });

  it('rename, list newest first, delete; unknown threads are 404', async () => {
    const { app } = setup();
    const a = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    const b = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    const renamed = await app.inject({
      method: 'PATCH',
      url: `/api/gm/ai/dock/threads/${a}`,
      payload: { title: 'Loot' },
    });
    expect(renamed.json().thread.title).toBe('Loot');
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/gm/ai/dock/threads/${a}`,
          payload: { title: ' ' },
        })
      ).statusCode,
    ).toBe(400);
    const list = (await app.inject({ url: '/api/gm/ai/dock/threads' })).json().threads as {
      id: string;
    }[];
    expect(list.map((t) => t.id)).toEqual([b, a]);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/gm/ai/dock/threads/${a}` })).json(),
    ).toEqual({
      deleted: true,
    });
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/gm/ai/dock/threads/${a}` })).statusCode,
    ).toBe(404);
    expect((await app.inject({ url: `/api/gm/ai/dock/threads/${a}` })).statusCode).toBe(404);
    const ask = await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: '', message: 'Hi', thread: a, stream: true },
    });
    expect(ask.statusCode).toBe(404);
  });

  it('no campaign open: thread routes are 404', async () => {
    const app = Fastify();
    registerDockRoutes(app, { client: client().client, status: () => ({}), active: () => null });
    expect((await app.inject({ url: '/api/gm/ai/dock/threads' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).statusCode).toBe(
      404,
    );
  });

  it("the dock's model setting is saved and used; null goes back to the generation model", async () => {
    const { app, ai, settingsDir } = setup();
    expect((await app.inject({ url: '/api/gm/ai/dock/model' })).json()).toEqual({ model: null });
    const put = await app.inject({
      method: 'PUT',
      url: '/api/gm/ai/dock/model',
      payload: { model: 'claude-opus-5-5' },
    });
    expect(put.json()).toEqual({ model: 'claude-opus-5-5' });
    expect(JSON.parse(readFileSync(path.join(settingsDir, DOCK_SETTINGS_FILE), 'utf8'))).toEqual({
      model: 'claude-opus-5-5',
    });
    await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: '', message: 'Hi' },
    });
    expect(ai.seen[0]!.model).toBe('claude-opus-5-5');
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/gm/ai/dock/model',
          payload: { model: 'bad id!' },
        })
      ).statusCode,
    ).toBe(400);
    await app.inject({ method: 'PUT', url: '/api/gm/ai/dock/model', payload: { model: null } });
    await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: '', message: 'Hi' },
    });
    expect(ai.seen[1]!.model).toBeUndefined();
  });

  it('a restart reads the model setting back', async () => {
    const { app, settingsDir, store } = setup();
    await app.inject({
      method: 'PUT',
      url: '/api/gm/ai/dock/model',
      payload: { model: 'claude-haiku-5-5' },
    });
    const again = Fastify();
    registerDockRoutes(again, {
      client: client().client,
      status: () => ({}),
      active: () => ({ store }),
      settingsDir,
    });
    expect((await again.inject({ url: '/api/gm/ai/dock/model' })).json()).toEqual({
      model: 'claude-haiku-5-5',
    });
  });
});

describe('dock chat: one answer at a time, Retry, stopped answers (D363)', () => {
  /** Streams "Rook" and then waits until it is stopped, while `hang` is set. */
  function slowSetup() {
    const base = setup();
    const state = { hang: true, started: 0, silent: false };
    const seen: AiRequest[] = [];
    const c: AiClient = {
      complete(request) {
        seen.push(request);
        state.started += 1;
        if (!state.silent) request.onText?.('Rook');
        if (!state.hang)
          return Promise.resolve({
            text: 'Rook and Fen',
            model: 'claude-sonnet-5-5',
            usage: { inputTokens: 10, outputTokens: 10 },
          });
        return new Promise((_res, rej) => {
          const stop = () => rej(new AiError('Stopped', 'network'));
          if (request.signal?.aborted) stop();
          else request.signal?.addEventListener('abort', stop, { once: true });
        });
      },
    };
    const app = Fastify();
    registerDockRoutes(app, {
      client: c,
      status: () => ({}),
      active: () => ({ store: base.store }),
      now: (() => {
        let t = Date.UTC(2026, 10, 30, 12);
        return () => (t += 1000);
      })(),
    });
    return { app, state, seen };
  }
  const ask = (
    app: ReturnType<typeof Fastify>,
    thread: string,
    message: string,
    exchange: string,
  ) =>
    app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'Page: Home', message, thread, stream: true, exchange },
    });
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 200 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 5));
    expect(ok()).toBe(true);
  };
  const messagesOf = async (app: ReturnType<typeof Fastify>, id: string) =>
    (
      (await app.inject({ url: `/api/gm/ai/dock/threads/${id}` })).json().thread as {
        messages: { role: string; text: string; stopped?: boolean; exchange?: string }[];
      }
    ).messages;

  it('a Retry of an answer already kept replays it and pays nothing more', async () => {
    const { app, ai } = setup();
    const id = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    const first = events((await ask(app, id, 'Bandits', 'x-1')).body);
    expect(first.at(-1)).toMatchObject({ type: 'done', text: 'Rook, Fen and Ash' });
    // The connection dropped after the server kept it; the dock retries.
    const again = events((await ask(app, id, 'Bandits', 'x-1')).body);
    expect(again.map((e) => e.type)).toEqual(['start', 'done']);
    expect(again[1]).toMatchObject({ text: 'Rook, Fen and Ash', cost: 0, replayed: true });
    expect(ai.seen).toHaveLength(1);
    expect(await messagesOf(app, id)).toHaveLength(2);
    // Not streamed: the same.
    const plain = await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'Page: Home', message: 'Bandits', thread: id, exchange: 'x-1' },
    });
    expect(plain.json()).toMatchObject({ replayed: true, cost: 0 });
    expect(ai.seen).toHaveLength(1);
  });

  it('a missing chat is refused before it stops the running answer', async () => {
    const { app, state } = slowSetup();
    const id = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    const first = ask(app, id, 'Keep going', 'x-k');
    await until(() => state.started === 1);
    expect((await ask(app, 'nope', 'Other', 'x-n')).statusCode).toBe(404);
    expect(state.started).toBe(1);
    state.hang = false;
    // Still running: only a real question stops it.
    await ask(app, id, 'Next', 'x-m');
    expect(events((await first).body).at(-1)).toMatchObject({ type: 'error' });
  });

  it('refuses an exchange id outside letters, digits and dashes', async () => {
    const { app } = setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'p', message: 'm', exchange: 'a b' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('a new question stops the running answer, which is kept marked stopped', async () => {
    const { app, state, seen } = slowSetup();
    const id = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    const first = ask(app, id, 'First question', 'x-a');
    await until(() => state.started === 1);
    state.hang = false;
    const second = await ask(app, id, 'Second question', 'x-b');
    const firstEvents = events((await first).body);
    expect(firstEvents.at(-1)).toMatchObject({ type: 'error' });
    expect(events(second.body).at(-1)).toMatchObject({ type: 'done', text: 'Rook and Fen' });
    // Only one ran at a time: the second started after the first was kept.
    expect(state.started).toBe(2);
    const kept = await messagesOf(app, id);
    expect(kept.map((m) => [m.role, m.text, m.stopped ?? false])).toEqual([
      ['user', 'First question', false],
      ['assistant', 'Rook', true],
      ['user', 'Second question', false],
      ['assistant', 'Rook and Fen', false],
    ]);
    // The second question's history carried the stopped exchange.
    expect(seen[1]!.messages.map((m) => m.content)).toContain('Rook');
  });

  it('a Retry of a stopped exchange asks again and replaces it', async () => {
    const { app, state, seen } = slowSetup();
    const id = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    const first = ask(app, id, 'Loot', 'x-r');
    await until(() => state.started === 1);
    state.hang = false;
    // The same exchange again (Retry after the connection dropped).
    const retry = await ask(app, id, 'Loot', 'x-r');
    await first;
    expect(events(retry.body).at(-1)).toMatchObject({ type: 'done', text: 'Rook and Fen' });
    // The stopped answer is not sent as history for its own retry.
    expect(seen[1]!.messages).toHaveLength(1);
    const kept = await messagesOf(app, id);
    expect(kept.map((m) => [m.role, m.text, m.stopped ?? false])).toEqual([
      ['user', 'Loot', false],
      ['assistant', 'Rook and Fen', false],
    ]);
  });

  it('a stop before any text keeps the question, marked stopped (index mode answers whole)', async () => {
    const { app, state } = slowSetup();
    const id = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json().thread
      .id as string;
    state.silent = true;
    const first = ask(app, id, 'Quiet', 'x-e');
    await until(() => state.started === 1);
    state.hang = false;
    state.silent = false;
    await ask(app, id, 'Loud', 'x-f');
    expect(events((await first).body).at(-1)).toMatchObject({ type: 'error' });
    expect((await messagesOf(app, id)).map((m) => [m.text, m.stopped ?? false])).toEqual([
      ['Quiet', false],
      ['', true],
      ['Loud', false],
      ['Rook and Fen', false],
    ]);
  });
});

describe('dock refuses changing a character’s numbers (MX.6, D369)', () => {
  it('answers with the reason, keeps it in the chat, and never asks the model', async () => {
    const { app, ai, store } = setup();
    let n = 100;
    const now = () => new Date(Date.UTC(2026, 10, 30, 13)).toISOString();
    const r = execute(
      store.campaign,
      {
        type: 'character.create',
        id: 'jake',
        name: 'Jake',
        className: 'Archer',
        classSkills: [
          { name: 'Basic Archery', rarity: 'inferior' },
          { name: 'Basic Stealth', rarity: 'inferior' },
          { name: 'Archer’s Eye', rarity: 'common' },
        ],
      },
      { actor: { role: 'gm' }, sessionId: null, now, newId: () => `c${++n}` },
    );
    if (!r.ok) throw new Error(r.error);
    store.appendAll(r.events);
    const created = (await app.inject({ method: 'POST', url: '/api/gm/ai/dock/threads' })).json()
      .thread as { id: string };
    const res = await app.inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: {
        page: 'Page: Home',
        message: 'Give Jake 500 XP',
        thread: created.id,
        stream: true,
      },
    });
    const ev = events(res.body);
    expect(ev.map((e) => e.type)).toEqual(['start', 'done']);
    expect(ev[1]!.text).toContain('can’t change Jake’s XP');
    expect(ev[1]!.cost).toBe(0);
    expect(ev[1]!.refused).toBe(true);
    expect(ai.seen).toHaveLength(0);
    const thread = (await app.inject({ url: `/api/gm/ai/dock/threads/${created.id}` })).json()
      .thread as { messages: { text: string }[] };
    expect(thread.messages.map((m) => m.text)).toEqual([
      'Give Jake 500 XP',
      expect.stringContaining('can’t change Jake’s XP'),
    ]);
    // Jake's XP is untouched (nothing was executed).
    expect(store.campaign.state!.characters.jake!.xp).toEqual({ class: 0, profession: 0 });
  });
});
