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
