// MX.2 (DESIGN §11a, D350): the Claude dock's request path. The GM's browser
// sends what it is looking at (the page-context block, unsaved fields
// included) with the GM's message; this route puts that block in the request
// to the model. One reply, no history: MX.4 adds streaming and threads and
// MX.3 the campaign context on top of this. GM-only (under /api/gm/, behind
// the GM key); nothing here reaches a player frame.
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { CampaignState } from '@the-system/engine';
import { z } from 'zod';
import { AiError, SpendCounter, costOf, counted, type AiClient, type AiRequest } from './client';
import { buildCampaignContext, DOCK_CONTEXT_SETTINGS } from './campaignContext';
import { draftsDir } from './practiceRoutes';
import { readJsonFile, writeJsonFile } from './jsonFile';
import type { CampaignStore } from '../store';

/** The opening words of every dock request, so fixtures can tell it apart. */
export const DOCK_PROMPT_START = 'Claude dock.';
/** Longest page block and message accepted (DESIGN §11a: bounded requests). */
export const DOCK_PAGE_MAX = 60_000;
export const DOCK_MESSAGE_MAX = 8_000;

/** Longest Voice and style note (D353). */
export const VOICE_MAX = 8_000;

/** MX.3 (D353): the campaign's Voice and style note, a GM-only file beside the co-DM's. */
export const voiceFile = (store: CampaignStore): string =>
  path.join(draftsDir(store), 'dock-voice.json');

export function readVoice(store: CampaignStore): string {
  const file = voiceFile(store);
  if (!existsSync(file)) return '';
  const v = (readJsonFile(file, 'Voice and style') as { text?: unknown } | null)?.text;
  return typeof v === 'string' ? v : '';
}

export function buildDockRequest(page: string, message: string, context?: string): AiRequest {
  return {
    ...(context !== undefined ? { context } : {}),
    role: 'strong',
    system:
      'You are Claude, helping a game master prepare a LitRPG tabletop campaign in the GM app. ' +
      'Answer the GM directly. Fields marked [unsaved] hold what the GM has typed but not saved yet; ' +
      'treat them as the current values.',
    messages: [
      {
        role: 'user',
        content: `${DOCK_PROMPT_START}\n\nWhat the GM is looking at:\n${page}\n\nThe GM asks:\n${message}`,
      },
    ],
    maxTokens: 1024,
  };
}

const body = z.strictObject({
  page: z.string().max(DOCK_PAGE_MAX),
  message: z.string().trim().min(1).max(DOCK_MESSAGE_MAX),
});

const voiceBody = z.strictObject({ text: z.string().max(VOICE_MAX) });

/** The prompt that drafts a Voice and style note from the campaign (DESIGN §11a). */
export const VOICE_DRAFT_START = 'Draft the Voice and style note.';

export function registerDockRoutes(
  app: FastifyInstance,
  options: {
    client: AiClient;
    status: () => unknown;
    /** The open campaign; null on the Campaigns home. */
    active?: () => { store: CampaignStore } | null;
    /** The running play session's id; the dock's line starts again with each one. */
    sessionId?: () => string | null;
  },
): void {
  // MX.3: the dock's own line on the spend counter (the session total counts it
  // too); like the session total, it starts again when a new session (or none)
  // is running.
  const dockSpend = new SpendCounter();
  const sessionNow = options.sessionId ?? (() => null);
  let countedFor = sessionNow();
  const followSession = () => {
    const now = sessionNow();
    if (now !== countedFor) {
      countedFor = now;
      dockSpend.reset();
    }
  };
  const inner = counted(options.client, dockSpend);
  const client: AiClient = {
    ...inner,
    complete: (request) => {
      followSession();
      return inner.complete(request);
    },
  };
  const campaign = (): { store: CampaignStore; state: CampaignState } | null => {
    const a = options.active?.();
    const state = a?.store.campaign.state;
    return a && state ? { store: a.store, state } : null;
  };
  const contextOf = (c: { store: CampaignStore; state: CampaignState } | null, page: string) => {
    if (!c) return undefined;
    // The open record, for index mode: the page block's "Record: <kind> id <id>" line.
    const id = /^Record: .+ id (\S+)$/mu.exec(page)?.[1];
    return buildCampaignContext(c.state, {
      voice: readVoice(c.store),
      open: id ? { id } : null,
      settings: DOCK_CONTEXT_SETTINGS,
    }).text;
  };

  app.get('/api/gm/ai/dock/voice', (_request, reply) => {
    const c = campaign();
    if (!c) return reply.code(404).send({ error: 'No campaign open' });
    try {
      return { text: readVoice(c.store) };
    } catch (e) {
      return reply.code(500).send({ error: e instanceof Error ? e.message : 'Could not read it' });
    }
  });
  app.put('/api/gm/ai/dock/voice', (request, reply) => {
    const c = campaign();
    if (!c) return reply.code(404).send({ error: 'No campaign open' });
    const parsed = voiceBody.safeParse(request.body);
    if (!parsed.success)
      return reply.code(400).send({ error: `Send { text } (at most ${VOICE_MAX} characters)` });
    writeJsonFile(voiceFile(c.store), { text: parsed.data.text });
    return { text: parsed.data.text };
  });
  app.post('/api/gm/ai/dock/voice/draft', async (_request, reply) => {
    const c = campaign();
    if (!c) return reply.code(404).send({ error: 'No campaign open' });
    try {
      const answer = await client.complete({
        role: 'strong',
        system:
          'You are Claude, helping a game master keep one voice across a LitRPG tabletop campaign.',
        context: buildCampaignContext(c.state, { settings: DOCK_CONTEXT_SETTINGS }).text,
        messages: [
          {
            role: 'user',
            content:
              `${VOICE_DRAFT_START} From the campaign above, write a short note (under 200 words) on its ` +
              'tone, naming patterns and things to avoid, for the GM to edit. Only the note.',
          },
        ],
        maxTokens: 600,
      });
      return {
        text: answer.text.slice(0, VOICE_MAX),
        cost: costOf(answer.model, answer.usage),
        dock: dockSpend.snapshot(),
        status: options.status(),
      };
    } catch (e) {
      return reply.code(502).send({
        error: e instanceof AiError ? e.message : 'Claude could not draft it',
        status: options.status(),
      });
    }
  });

  app.post('/api/gm/ai/dock', { bodyLimit: 128 * 1024 }, async (request, reply) => {
    const parsed = body.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Send { page, message }' });
    try {
      const answer = await client.complete(
        buildDockRequest(
          parsed.data.page,
          parsed.data.message,
          contextOf(campaign(), parsed.data.page),
        ),
      );
      return {
        text: answer.text,
        // MX.3: this message's cost, and the dock's line on the spend counter.
        cost: costOf(answer.model, answer.usage),
        dock: dockSpend.snapshot(),
        status: options.status(),
      };
    } catch (e) {
      return reply.code(502).send({
        error: e instanceof AiError ? e.message : 'Claude could not answer that',
        status: options.status(),
      });
    }
  });
}
