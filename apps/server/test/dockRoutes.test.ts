import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { AiError, type AiClient, type AiRequest } from '../src/ai/client';
import {
  buildDockRequest,
  DOCK_CUT_NOTE,
  DOCK_MAX_TOKENS,
  DOCK_MESSAGE_MAX,
  DOCK_PAGE_MAX,
  DOCK_PROMPT_START,
  registerDockRoutes,
} from '../src/ai/dockRoutes';

// MX.2 (D350): the dock's request carries the page block it was sent.
const recording = (fail = false) => {
  const seen: AiRequest[] = [];
  const client: AiClient = {
    complete(request) {
      seen.push(request);
      if (fail) return Promise.reject(new AiError('No API key is set', 'no-key'));
      return Promise.resolve({
        text: 'Sure.',
        model: 'm',
        usage: { inputTokens: 1, outputTokens: 1 },
      });
    },
  } as AiClient;
  return { seen, client };
};

const app = (client: AiClient) => {
  const a = Fastify();
  registerDockRoutes(a, { client, status: () => ({ hasKey: true }) });
  return a;
};

describe('the dock request (MX.2)', () => {
  it('puts the page block and the message in the request', () => {
    const r = buildDockRequest('Page: Library\n- Description [unsaved]: Tidal', 'Shorter?');
    const content = r.messages[0]!.content;
    expect(content.startsWith(DOCK_PROMPT_START)).toBe(true);
    expect(content).toContain('- Description [unsaved]: Tidal');
    expect(content).toContain('Shorter?');
    expect(r.system).toContain('[unsaved]');
    // MX.6 (D369): new records as a content file; never skill offers or evolutions.
    expect(r.system).toContain('"format": "the-system/content"');
    expect(r.system).toContain('never write skillOffers or evolutions');
    // QF.79: field drafts and fill values come back as plain text.
    expect(r.system).toContain('plain text with no Markdown');
  });

  it('gives the model the content format and room for several records (MX.A review, D380)', () => {
    const r = buildDockRequest('Page: Library', 'three bandit NPCs');
    expect(r.maxTokens).toBe(DOCK_MAX_TOKENS);
    expect(DOCK_MAX_TOKENS).toBeGreaterThanOrEqual(4000);
    // Round 2 (D383): the generation's longer timeout for an answer that long.
    expect(r.timeoutMs).toBeGreaterThanOrEqual(150_000);
    // The schema itself, not just the section names: strict keys the model must use.
    expect(r.system).toContain('Content-format JSON Schema:');
    expect(r.system).toContain('"additionalProperties":false');
    expect(r.system).toContain('"bestiary"');
  });

  it('an answer cut at its output cap says so (MX.A review, D380)', async () => {
    const client = {
      complete: () =>
        Promise.resolve({
          text: '```json\n{"format": "the-system/con',
          model: 'm',
          usage: { inputTokens: 1, outputTokens: 1 },
          stopReason: 'max_tokens',
        }),
    } as unknown as AiClient;
    const res = await app(client).inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'Page: Library', message: 'forty NPCs' },
    });
    expect(res.json().text).toBe('```json\n{"format": "the-system/con' + DOCK_CUT_NOTE);
  });

  it('the route sends what the browser reported and answers with the text', async () => {
    const { seen, client } = recording();
    const res = await app(client).inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'Page: Library\n- Name [unsaved]: Tidecaller', message: 'Ideas?' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ text: 'Sure.', status: { hasKey: true } });
    // MX.3: this message's cost and the dock's own line on the spend counter.
    expect(res.json().cost).toBeGreaterThan(0);
    expect(res.json().dock).toMatchObject({ calls: 1 });
    // No campaign open: no context block.
    expect(seen[0]!.context).toBeUndefined();
    expect(seen[0]!.messages[0]!.content).toContain('- Name [unsaved]: Tidecaller');
  });

  it('the dock line starts again when a new play session runs (MX.3)', async () => {
    const { client } = recording();
    let session: string | null = null;
    const a = Fastify();
    registerDockRoutes(a, { client, status: () => ({}), sessionId: () => session });
    const ask = async () =>
      (
        await a.inject({
          method: 'POST',
          url: '/api/gm/ai/dock',
          payload: { page: 'Page: Home', message: 'Hi' },
        })
      ).json().dock as { calls: number };
    expect((await ask()).calls).toBe(1);
    expect((await ask()).calls).toBe(2);
    session = 's2';
    expect((await ask()).calls).toBe(1);
    session = null;
    expect((await ask()).calls).toBe(1);
  });

  it('refuses a missing, blank or oversized body and shows the model error', async () => {
    const { seen, client } = recording();
    const a = app(client);
    const post = (payload: object) => a.inject({ method: 'POST', url: '/api/gm/ai/dock', payload });
    expect((await post({ page: 'x' })).statusCode).toBe(400);
    expect((await post({ page: 'x', message: '   ' })).statusCode).toBe(400);
    expect((await post({ page: 'x', message: 'y'.repeat(DOCK_MESSAGE_MAX + 1) })).statusCode).toBe(
      400,
    );
    expect((await post({ page: 'x'.repeat(DOCK_PAGE_MAX + 1), message: 'y' })).statusCode).toBe(
      400,
    );
    expect((await post({ page: 'x', message: 'y', extra: 1 })).statusCode).toBe(400);
    expect(seen).toHaveLength(0);
    const failing = await app(recording(true).client).inject({
      method: 'POST',
      url: '/api/gm/ai/dock',
      payload: { page: 'x', message: 'y' },
    });
    expect(failing.statusCode).toBe(502);
    expect(failing.json()).toMatchObject({ error: 'No API key is set' });
  });
});
