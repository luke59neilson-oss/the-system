// MX.2 (DESIGN §11a, D350): the Claude dock's request path. The GM's browser
// sends what it is looking at (the page-context block, unsaved fields
// included) with the GM's message; this route puts that block in the request
// to the model. One reply, no history: MX.4 adds streaming and threads and
// MX.3 the campaign context on top of this. GM-only (under /api/gm/, behind
// the GM key); nothing here reaches a player frame.
import { characterChangeRefusal } from './dockRefusal';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import {
  contentJsonSchema,
  updateChangeLog,
  type CampaignState,
  type ChangeLogCache,
} from '@the-system/engine';
import { GENERATE_MAX_TOKENS, GENERATE_TIMEOUT_MS } from './generate';
import { z } from 'zod';
import { AiError, SpendCounter, costOf, counted, type AiClient, type AiRequest } from './client';
import {
  buildCampaignContext,
  capToolText,
  DOCK_CONTEXT_SETTINGS,
  DOCK_TOOLS,
  lookupRecord,
  searchTranscript,
  type CampaignContext,
  type ContextExtras,
  type SessionContext,
} from './campaignContext';
import { draftsDir, readTranscript } from './practiceRoutes';
import { NotesStore, type SessionNotesFile } from './sessionNotes';
import type { TranscriptLine } from '../speech/transcript';
import { readJsonFile, writeJsonFile } from './jsonFile';
import type { CampaignStore } from '../store';
import { modelId } from './coDm';
import { DockThreads, findExchange, historyOf, type DockThread } from './dockThreads';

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

/**
 * MX.3 (D357): session notes and recaps (the co-DM's notes files) and the
 * change history (the GM's change log, whose note rows never carry a note's
 * title or text, so a private journal stays out). A damaged notes file is
 * left out rather than failing the request.
 */
export function gatherExtras(
  store: CampaignStore,
  state: CampaignState,
  changeLog?: () => ChangeLogCache | null,
): ContextExtras {
  const notes = new NotesStore(draftsDir(store));
  const sessions: SessionContext[] = (state.sessions ?? []).map((s) => {
    let file: SessionNotesFile = { readUpTo: 0, notes: [], summary: null };
    try {
      file = notes.read(s.number);
    } catch {
      // Damaged file: the session is still listed, without its notes.
    }
    return {
      number: s.number,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      startDay: s.startDay,
      endDay: s.endDay,
      notes: file.notes,
      summary: file.summary,
    };
  });
  const rows = changeLog?.()?.rows ?? [];
  return {
    sessions,
    changes: rows.map((r) => ({
      at: r.at,
      actor: r.actor,
      lines: r.lines,
      undone: r.undoneBy !== null,
    })),
  };
}

/** Every session's transcript lines, oldest session first (searched, never sent whole). */
export function allTranscripts(store: CampaignStore, state: CampaignState): TranscriptLine[] {
  return (state.sessions ?? []).flatMap((s) => {
    try {
      return readTranscript(store, s.number);
    } catch {
      return [];
    }
  });
}

/**
 * MX.3 (D356): in index mode the model gets the lookup and transcript-search
 * tools; their results are bounded (DOCK_CONTEXT_SETTINGS).
 */
export function dockTools(
  ctx: CampaignContext,
  transcript: () => readonly TranscriptLine[],
): Pick<AiRequest, 'tools' | 'runTool'> {
  if (ctx.mode !== 'index') return {};
  return {
    tools: DOCK_TOOLS,
    runTool: (name, input) => {
      const query =
        typeof (input as { query?: unknown } | null)?.query === 'string'
          ? (input as { query: string }).query
          : '';
      if (name === 'lookup_record') {
        const found = lookupRecord(ctx.entries, query);
        return found.length === 0
          ? `No record matches "${query}".`
          : capToolText(
              found.map((e) => `## ${e.kind}: ${e.name} [${e.id}]\n${e.full}`).join('\n'),
            );
      }
      if (name === 'search_transcript') {
        const hits = searchTranscript(transcript(), query);
        return hits.length === 0
          ? `Nothing said at the table matches "${query}".`
          : hits.map((h) => `${h.at} ${h.speaker ?? '(unnamed)'}: ${h.text}`).join('\n');
      }
      return `There is no tool called ${name}.`;
    },
  };
}

/** MX.4 (D358): the campaign's chat threads, a GM-only file beside the co-DM's. */
export const threadsFile = (store: CampaignStore): string =>
  path.join(draftsDir(store), 'dock-threads.json');

/** MX.4 (D359): the dock's own model setting, app-wide beside the co-DM's models. */
export const DOCK_SETTINGS_FILE = 'dock-settings.json';

export function readDockModel(dir: string | undefined): string | null {
  if (dir === undefined) return null;
  const file = path.join(dir, DOCK_SETTINGS_FILE);
  if (!existsSync(file)) return null;
  const m = (readJsonFile(file, 'Claude dock settings') as { model?: unknown } | null)?.model;
  return typeof m === 'string' && modelId.safeParse(m).success ? m : null;
}

/**
 * MX.A review (D380): room for a content file of several records (the co-DM's
 * generation cap); an answer cut at it says so instead of offering torn JSON.
 */
export const DOCK_MAX_TOKENS = GENERATE_MAX_TOKENS;
export const DOCK_CUT_NOTE =
  '\n\n(Claude ran out of room and this answer was cut off. Ask for fewer records at a time.)';
const whole = (answer: { text: string; stopReason?: string }): string =>
  answer.stopReason === 'max_tokens' ? answer.text + DOCK_CUT_NOTE : answer.text;

export function buildDockRequest(
  page: string,
  message: string,
  context?: string,
  history: readonly { role: 'user' | 'assistant'; content: string }[] = [],
  model?: string | null,
): AiRequest {
  return {
    ...(context !== undefined ? { context } : {}),
    ...(model ? { model } : {}),
    role: 'strong',
    system:
      'You are Claude, helping a game master prepare a LitRPG tabletop campaign in the GM app. ' +
      'Answer the GM directly. Fields marked [unsaved] hold what the GM has typed but not saved yet; ' +
      'treat them as the current values. ' +
      // MX.5 (D365): how a fill or a field draft comes back, so the dock can
      // offer Fill this form or Insert into <field>.
      'When the GM asks you to fill in or revise the open form, write one short sentence and then ' +
      'one fenced json block {"fill": {"<field label>": "<new text>"}} using only the fields listed ' +
      'under "Fields Claude can fill", leaving out fields you would not change. When the GM asks ' +
      'for text for one field, answer with just that text, ready to paste. ' +
      // QF.79: form fields are plain text, so drafts carry no Markdown.
      'Write field text and fill values as plain text with no Markdown: no **bold**, no # ' +
      'headings, no - bullet lists, no backticks; use plain sentences and line breaks. ' +
      'Nothing you write is ' +
      'saved until the GM saves the form. ' +
      // MX.6 (D369): new records come back as one content-format file, which
      // the dock opens in the Import content preview for the GM to approve.
      'When the GM asks for new things (classes, races, professions, NPCs, items, skills, titles, ' +
      'quests, places, shops, bestiary entries, encounters, lore notes, story ideas), write one short sentence and then one fenced json block holding ' +
      'a content file {"format": "the-system/content", "version": 1, ...} using only the sections ' +
      'skills, items, titles, bestiary, quests, regions, shops, gmNotes (lore notes too) and ' +
      'ideas (story ideas: text, kind, tags), classes, races, professions (see the content format) and ' +
      'encounters (title, body, tags). Use only the keys in the content-format JSON Schema below ' +
      '(unknown keys are errors; ids such as rarities, stats, slots and grades are lower-case rules ' +
      'ids, grades G–A). Never change a ' +
      "character's XP, levels, stats, pools or inventory, and never write skillOffers or evolutions: " +
      'those stay the GM’s.\n\nContent-format JSON Schema:\n' +
      JSON.stringify(contentJsonSchema()),
    // MX.4: earlier turns of the thread first; the page block goes only with
    // the new question (it is what the GM is looking at now).
    messages: [
      ...history,
      {
        role: 'user',
        content: `${DOCK_PROMPT_START}\n\nWhat the GM is looking at:\n${page}\n\nThe GM asks:\n${message}`,
      },
    ],
    maxTokens: DOCK_MAX_TOKENS,
    // Round 2 (D383): a 4,000-token answer needs the generation's longer timeout.
    timeoutMs: GENERATE_TIMEOUT_MS,
  };
}

const body = z.strictObject({
  page: z.string().max(DOCK_PAGE_MAX),
  message: z.string().trim().min(1).max(DOCK_MESSAGE_MAX),
  /** MX.4: the thread this question belongs to (its answer is kept there). */
  thread: z.string().min(1).max(64).optional(),
  /** MX.4: answer as a stream of NDJSON events instead of one JSON reply. */
  stream: z.literal(true).optional(),
  /** MX.4 (D363): the dock's id for this question; Retry sends the same one. */
  exchange: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/u)
    .optional(),
});

/** How long a new question waits for the answer it replaces to stop (D363). */
export const DOCK_SUPERSEDE_WAIT_MS = 10_000;

const renameBody = z.strictObject({ title: z.string().max(200) });
const modelBody = z.strictObject({ model: modelId.nullable() });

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
    /** Context sizes (tests make the budget small to reach index mode). */
    settings?: typeof DOCK_CONTEXT_SETTINGS;
    /** MX.4: where the dock's model setting is kept (the co-DM's app-data folder). */
    settingsDir?: string;
    /** MX.4: the thread store's clock (tests). */
    now?: () => number;
    /**
     * QF.80: the dock's line on the shared spend counter (the co-DM's, so its
     * settings reply carries it); a counter of its own when not given.
     */
    dockSpend?: SpendCounter;
  },
): void {
  // MX.3: the dock's own line on the spend counter (the session total counts it
  // too); like the session total, it starts again when a new session (or none)
  // is running.
  const dockSpend = options.dockSpend ?? new SpendCounter();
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
  // The change log, extended event by event like the GM's own (QF.13).
  const changeLogs = new WeakMap<CampaignStore, ChangeLogCache>();
  const changeLogOf = (store: CampaignStore) => () => {
    if (!Array.isArray(store.campaign?.events)) return null;
    const cache = updateChangeLog(changeLogs.get(store) ?? null, store.campaign);
    changeLogs.set(store, cache);
    return cache;
  };
  const contextOf = (
    c: { store: CampaignStore; state: CampaignState },
    page?: string,
  ): CampaignContext => {
    // The open record, for index mode: the page block's "Record: <kind> id <id>" line.
    const m = page === undefined ? null : /^Record: (.+) id (\S+)$/mu.exec(page);
    return buildCampaignContext(c.state, {
      voice: page === undefined ? '' : readVoice(c.store),
      open: m ? { kind: m[1]!, id: m[2]! } : null,
      settings: options.settings ?? DOCK_CONTEXT_SETTINGS,
      extras: gatherExtras(c.store, c.state, changeLogOf(c.store)),
    });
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
      const draftCtx = contextOf(c);
      const answer = await client.complete({
        role: 'strong',
        system:
          'You are Claude, helping a game master keep one voice across a LitRPG tabletop campaign.',
        context: draftCtx.text,
        ...dockTools(draftCtx, () => allTranscripts(c.store, c.state)),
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

  // MX.4 (D359): the dock's model; null uses the generation model.
  let dockModel: string | null = (() => {
    try {
      return readDockModel(options.settingsDir);
    } catch {
      return null;
    }
  })();
  app.get('/api/gm/ai/dock/model', () => ({ model: dockModel }));
  app.put('/api/gm/ai/dock/model', { bodyLimit: 4096 }, (request, reply) => {
    const parsed = modelBody.safeParse(request.body);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: parsed.error.issues[0]?.message ?? 'Send { model } (a model id or null)' });
    if (options.settingsDir === undefined)
      return reply.code(503).send({ error: 'Settings cannot be saved here' });
    writeJsonFile(path.join(options.settingsDir, DOCK_SETTINGS_FILE), {
      model: parsed.data.model,
    });
    dockModel = parsed.data.model;
    return { model: dockModel };
  });

  // MX.4 (D358): per-campaign threads.
  const threadsOf = (store: CampaignStore) => new DockThreads(threadsFile(store), options.now);
  const withThreads = <T>(
    reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    run: (t: DockThreads) => T,
  ) => {
    const c = campaign();
    if (!c) return reply.code(404).send({ error: 'No campaign open' });
    try {
      return run(threadsOf(c.store));
    } catch (e) {
      return reply
        .code(500)
        .send({ error: e instanceof Error ? e.message : 'Could not read the chats' });
    }
  };
  app.get('/api/gm/ai/dock/threads', (_request, reply) =>
    withThreads(reply, (t) => ({ threads: t.list() })),
  );
  app.post('/api/gm/ai/dock/threads', (_request, reply) =>
    withThreads(reply, (t) => ({ thread: t.create() })),
  );
  app.get<{ Params: { id: string } }>('/api/gm/ai/dock/threads/:id', (request, reply) =>
    withThreads(reply, (t) => {
      const thread = t.get(request.params.id);
      return thread ? { thread } : reply.code(404).send({ error: 'No such chat' });
    }),
  );
  app.patch<{ Params: { id: string } }>('/api/gm/ai/dock/threads/:id', (request, reply) => {
    const parsed = renameBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Send { title }' });
    if (parsed.data.title.trim() === '')
      return reply.code(400).send({ error: 'A chat needs a name' });
    return withThreads(reply, (t) => {
      const thread = t.rename(request.params.id, parsed.data.title);
      return thread ? { thread } : reply.code(404).send({ error: 'No such chat' });
    });
  });
  app.delete<{ Params: { id: string } }>('/api/gm/ai/dock/threads/:id', (request, reply) =>
    withThreads(reply, (t) =>
      t.delete(request.params.id)
        ? { deleted: true }
        : reply.code(404).send({ error: 'No such chat' }),
    ),
  );

  // MX.4 (D363): at most one dock answer runs per campaign. A new question
  // stops the one still running (the GM moved on: New chat, another chat, a
  // resend) and waits for it to finish keeping what it has before it starts.
  const NO_CAMPAIGN = {};
  const running = new Map<object, { stop: AbortController; done: Promise<void> }>();
  const claim = async (
    key: object,
  ): Promise<{ stop: AbortController; release: () => void } | null> => {
    for (;;) {
      const prev = running.get(key);
      if (!prev) break;
      prev.stop.abort();
      const settled = await Promise.race([
        prev.done.then(() => true),
        new Promise<boolean>((res) => setTimeout(() => res(false), DOCK_SUPERSEDE_WAIT_MS).unref()),
      ]);
      if (!settled) return null;
    }
    const stop = new AbortController();
    let release!: () => void;
    const done = new Promise<void>((res) => {
      release = res;
    });
    const slot = { stop, done };
    running.set(key, slot);
    return {
      stop,
      release: () => {
        if (running.get(key) === slot) running.delete(key);
        release();
      },
    };
  };

  app.post('/api/gm/ai/dock', { bodyLimit: 128 * 1024 }, async (request, reply) => {
    const parsed = body.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Send { page, message }' });
    const { page, message, thread: threadId, stream, exchange } = parsed.data;
    const c = campaign();
    if (threadId !== undefined && !c) return reply.code(404).send({ error: 'No campaign open' });
    // A bad or deleted chat is refused before it stops the running answer.
    if (threadId !== undefined && c) {
      try {
        if (!threadsOf(c.store).get(threadId))
          return reply.code(404).send({ error: 'No such chat' });
      } catch (e) {
        return reply
          .code(500)
          .send({ error: e instanceof Error ? e.message : 'Could not read the chats' });
      }
    }
    // The GM closed the dock or the connection dropped (also while this one
    // waits for the answer it replaces): stop paying for it (D363).
    let gone = false;
    let stopMine: (() => void) | null = null;
    reply.raw.once('close', () => {
      gone = true;
      stopMine?.();
    });
    const slot = await claim(c?.store ?? NO_CAMPAIGN);
    if (!slot)
      return reply
        .code(409)
        .send({ error: 'Claude is still finishing the last answer: try again in a moment' });
    if (gone) {
      slot.release();
      return reply;
    }
    let finishedAll = false;
    stopMine = () => {
      if (!finishedAll) slot.stop.abort();
    };
    let handedOff = false;
    try {
      // MX.4: the thread is read before anything is paid for (and after the
      // answer this one replaced was kept, so its history is current).
      let threads: DockThreads | null = null;
      let thread: DockThread | null = null;
      if (threadId !== undefined && c) {
        threads = threadsOf(c.store);
        try {
          thread = threads.get(threadId);
        } catch (e) {
          return reply
            .code(500)
            .send({ error: e instanceof Error ? e.message : 'Could not read the chats' });
        }
        if (!thread) return reply.code(404).send({ error: 'No such chat' });
      }
      // D363: a Retry of an exchange already answered (the connection dropped
      // after the server kept it) gets the kept answer back, paid once.
      const kept = findExchange(thread, exchange);
      if (kept && kept.answer.stopped !== true) {
        const replay = {
          text: kept.answer.text,
          cost: 0,
          dock: dockSpend.snapshot(),
          status: options.status(),
          replayed: true,
          ...(thread ? { thread } : {}),
        };
        if (stream !== true) return replay;
        void reply
          .code(200)
          .header('content-type', 'application/x-ndjson; charset=utf-8')
          .header('cache-control', 'no-store')
          .send(
            JSON.stringify({ type: 'start', thread: threadId ?? null }) +
              '\n' +
              JSON.stringify({ type: 'done', ...replay }) +
              '\n',
          );
        return reply;
      }
      const ask = (extra: Partial<AiRequest>) => {
        const ctx = c ? contextOf(c, page) : null;
        return client.complete({
          ...buildDockRequest(page, message, ctx?.text, historyOf(thread, exchange), dockModel),
          ...(c && ctx ? dockTools(ctx, () => allTranscripts(c.store, c.state)) : {}),
          signal: slot.stop.signal,
          ...extra,
        });
      };
      // MX.4: the question and its answer are kept together, only once
      // answered, or (D363) with what came in when the GM stopped it.
      const keep = (
        text: string,
        cost: number | undefined,
        stopped = false,
      ): { thread?: DockThread; unsaved?: string } => {
        if (!threads || threadId === undefined) return {};
        try {
          const saved = threads.append(threadId, message, {
            text,
            ...(cost !== undefined ? { cost } : {}),
            ...(exchange !== undefined ? { exchange } : {}),
            ...(stopped ? { stopped: true } : {}),
          });
          return saved
            ? { thread: saved }
            : { unsaved: 'The chat was deleted, so this answer was not kept' };
        } catch (e) {
          return { unsaved: e instanceof Error ? e.message : 'The answer could not be kept' };
        }
      };
      const failure = (e: unknown) =>
        e instanceof AiError ? e.message : 'Claude could not answer that';

      // MX.6 (D369): asked to change a character's numbers, the dock answers
      // with the reason itself; the model is never asked, so nothing is paid.
      const refusal = c
        ? characterChangeRefusal(
            message,
            Object.values(c.state.characters).map((ch) => ch.name),
          )
        : null;
      if (refusal !== null) {
        const done = {
          text: refusal,
          cost: 0,
          dock: dockSpend.snapshot(),
          status: options.status(),
          refused: true,
          ...keep(refusal, 0),
        };
        if (stream !== true) return done;
        void reply
          .code(200)
          .header('content-type', 'application/x-ndjson; charset=utf-8')
          .header('cache-control', 'no-store')
          .send(
            JSON.stringify({ type: 'start', thread: threadId ?? null }) +
              '\n' +
              JSON.stringify({ type: 'done', ...done }) +
              '\n',
          );
        return reply;
      }

      if (stream !== true) {
        try {
          const answer = await ask({});
          const cost = costOf(answer.model, answer.usage);
          const text = whole(answer);
          return {
            text,
            // MX.3: this message's cost, and the dock's line on the spend counter.
            cost,
            dock: dockSpend.snapshot(),
            status: options.status(),
            ...keep(text, cost),
          };
        } catch (e) {
          return reply.code(502).send({ error: failure(e), status: options.status() });
        }
      }

      // MX.4: streamed answer, as NDJSON events (start, text…, done | error).
      const out = new PassThrough();
      const send = (event: Record<string, unknown>) => {
        if (!out.writableEnded) out.write(JSON.stringify(event) + '\n');
      };
      let streamed = '';
      void reply
        .code(200)
        .header('content-type', 'application/x-ndjson; charset=utf-8')
        .header('cache-control', 'no-store')
        .send(out);
      send({ type: 'start', thread: threadId ?? null });
      handedOff = true;
      void (async () => {
        try {
          const answer = await ask({
            onText: (delta) => {
              streamed += delta;
              send({ type: 'text', delta });
            },
          });
          const cost = costOf(answer.model, answer.usage);
          const text = whole(answer);
          send({
            type: 'done',
            text,
            cost,
            dock: dockSpend.snapshot(),
            status: options.status(),
            ...keep(text, cost),
          });
        } catch (e) {
          // D363: stopped part-way (the GM pressed Stop or moved on, or the
          // connection dropped): keep the question and what came in, marked
          // stopped, even when nothing had come in yet (an index-mode answer
          // arrives whole at the end, but its rounds were paid for). A
          // Retry under the same exchange id asks again and replaces it.
          if (slot.stop.signal.aborted) keep(streamed, undefined, true);
          send({
            type: 'error',
            error: failure(e),
            dock: dockSpend.snapshot(),
            status: options.status(),
          });
        } finally {
          finishedAll = true;
          out.end();
          slot.release();
        }
      })();
      return reply;
    } finally {
      if (!handedOff) {
        finishedAll = true;
        slot.release();
      }
    }
  });
}
