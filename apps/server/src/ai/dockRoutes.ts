// MX.2 (DESIGN §11a, D350): the Claude dock's request path. The GM's browser
// sends what it is looking at (the page-context block, unsaved fields
// included) with the GM's message; this route puts that block in the request
// to the model. One reply, no history: MX.4 adds streaming and threads and
// MX.3 the campaign context on top of this. GM-only (under /api/gm/, behind
// the GM key); nothing here reaches a player frame.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AiError, type AiClient, type AiRequest } from './client';

/** The opening words of every dock request, so fixtures can tell it apart. */
export const DOCK_PROMPT_START = 'Claude dock.';
/** Longest page block and message accepted (DESIGN §11a: bounded requests). */
export const DOCK_PAGE_MAX = 60_000;
export const DOCK_MESSAGE_MAX = 8_000;

export function buildDockRequest(page: string, message: string): AiRequest {
  return {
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

export function registerDockRoutes(
  app: FastifyInstance,
  options: { client: AiClient; status: () => unknown },
): void {
  app.post('/api/gm/ai/dock', { bodyLimit: 128 * 1024 }, async (request, reply) => {
    const parsed = body.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Send { page, message }' });
    try {
      const answer = await options.client.complete(
        buildDockRequest(parsed.data.page, parsed.data.message),
      );
      return { text: answer.text, status: options.status() };
    } catch (e) {
      return reply.code(502).send({
        error: e instanceof AiError ? e.message : 'Claude could not answer that',
        status: options.status(),
      });
    }
  });
}
