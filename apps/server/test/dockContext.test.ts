import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, emptyCampaign, execute, type CampaignState } from '@the-system/engine';
import type { AiClient, AiRequest } from '../src/ai/client';
import { registerDockRoutes, VOICE_DRAFT_START, VOICE_MAX } from '../src/ai/dockRoutes';
import type { CampaignStore } from '../src/store';

// MX.3 (DESIGN §11a): with a campaign open, every dock request leads with the
// campaign context (no private journal entry) and the Voice and style note.
const SECRET = 'PRIVATE-JOURNAL-ROUTE-CANARY';

const recording = () => {
  const seen: AiRequest[] = [];
  const client: AiClient = {
    complete(request) {
      seen.push(request);
      return Promise.resolve({
        text: 'Sure.',
        model: 'claude-sonnet-5-5',
        usage: { inputTokens: 1000, outputTokens: 10 },
      });
    },
  };
  return { seen, client };
};

const withCampaign = (client: AiClient, dir: string) => {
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
  const journal = {
    id: 'j1',
    kind: 'journal',
    author: 'jake',
    title: 'mine',
    body: SECRET,
    tags: [],
    shareable: false,
    createdAt: '2026-11-29T23:00:00Z',
    updatedAt: '2026-11-29T23:00:00Z',
  };
  const state = {
    ...r.campaign.state,
    notes: { j1: journal },
    noteOrder: ['j1'],
  } as unknown as CampaignState;
  const store = { dir, campaign: { state } } as unknown as CampaignStore;
  const a = Fastify();
  registerDockRoutes(a, { client, status: () => ({ hasKey: true }), active: () => ({ store }) });
  return a;
};

describe('the dock with a campaign open (MX.3)', () => {
  it('leads with the campaign context and the saved Voice and style note; drafts one', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dock-'));
    try {
      const { seen, client } = recording();
      const a = withCampaign(client, dir);
      const get = async () =>
        (await a.inject({ method: 'GET', url: '/api/gm/ai/dock/voice' })).json() as unknown;
      expect(await get()).toEqual({ text: '' });
      const put = (text: string) =>
        a.inject({ method: 'PUT', url: '/api/gm/ai/dock/voice', payload: { text } });
      expect((await put('Terse and salty.')).statusCode).toBe(200);
      expect(await get()).toEqual({ text: 'Terse and salty.' });
      expect((await put('x'.repeat(VOICE_MAX + 1))).statusCode).toBe(400);

      const asked = await a.inject({
        method: 'POST',
        url: '/api/gm/ai/dock',
        payload: { page: 'Page: Home', message: 'Hi' },
      });
      expect(asked.statusCode).toBe(200);
      // 1,000 in + 10 out on Sonnet 5.5 = $0.0021.
      expect(asked.json()).toMatchObject({ cost: 0.0021, dock: { calls: 1, dollars: 0.002 } });
      const ctx = seen[0]!.context!;
      expect(ctx.startsWith('Voice and style')).toBe(true);
      expect(ctx).toContain('Terse and salty.');
      expect(ctx).toContain('Campaign "Reef"');
      expect(JSON.stringify(seen[0])).not.toContain(SECRET);

      const draft = await a.inject({ method: 'POST', url: '/api/gm/ai/dock/voice/draft' });
      expect(draft.statusCode).toBe(200);
      expect(draft.json()).toMatchObject({ text: 'Sure.', dock: { calls: 2 } });
      expect(seen[1]!.messages[0]!.content.startsWith(VOICE_DRAFT_START)).toBe(true);
      expect(seen[1]!.context).toContain('Campaign "Reef"');
      expect(JSON.stringify(seen[1])).not.toContain(SECRET);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('answers 404 for the voice note with no campaign open', async () => {
    const a = Fastify();
    registerDockRoutes(a, {
      client: recording().client,
      status: () => ({}),
      active: () => null,
    });
    expect((await a.inject({ method: 'GET', url: '/api/gm/ai/dock/voice' })).statusCode).toBe(404);
  });
});
