// MX.4 (DESIGN §11a "Chat"): the Claude dock's chat threads, kept per
// campaign in a GM-only file beside the co-DM's other stores
// (`codm/dock-threads.json`, D358). Prompt history for the dock, not a game
// record: no event, no save-format change, never in a player frame.
// The operations are pure functions over the file's value; `DockThreads`
// reads and writes the file with an injectable clock and id source.
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { readJsonFile, writeJsonFile } from './jsonFile';

/** Most threads kept per campaign; a new chat past it drops the oldest-updated. */
export const THREADS_MAX = 100;
/** Most messages kept per thread; older ones drop off the front. */
export const THREAD_MESSAGES_MAX = 200;
/** Longest thread title. */
export const THREAD_TITLE_MAX = 80;
/** Longest stored message (an answer is bounded by its token cap; this is a guard). */
export const THREAD_TEXT_MAX = 40_000;
/** Messages of history sent with each new question (newest last). */
export const HISTORY_SENT = 20;

export interface DockMessage {
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly at: string;
  /** US dollars this answer cost (assistant messages only). */
  readonly cost?: number;
  /**
   * The dock's id for one question and its answer (D363): a Retry with the
   * same id after the answer was kept replays it instead of asking again.
   */
  readonly exchange?: string;
  /** The GM stopped this answer part-way (assistant messages only, D363). */
  readonly stopped?: boolean;
}

export interface DockThread {
  readonly id: string;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly DockMessage[];
}

export interface ThreadsFile {
  readonly threads: readonly DockThread[];
}

export interface ThreadSummary {
  readonly id: string;
  readonly title: string;
  readonly updatedAt: string;
  readonly messages: number;
}

export const EMPTY_THREADS: ThreadsFile = { threads: [] };

const messageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  at: z.string(),
  cost: z.number().nonnegative().optional(),
  exchange: z.string().optional(),
  stopped: z.boolean().optional(),
});
const threadSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  messages: z.array(messageSchema),
});
const fileSchema = z.object({ threads: z.array(threadSchema) });

/** Reads a stored value; anything malformed is an error (the file is never overwritten). */
export function parseThreads(value: unknown): ThreadsFile | null {
  const parsed = fileSchema.safeParse(value);
  if (!parsed.success) return null;
  return {
    threads: parsed.data.threads.map((t) => ({
      ...t,
      messages: t.messages.map((m): DockMessage => ({
        role: m.role,
        text: m.text,
        at: m.at,
        ...(m.cost !== undefined ? { cost: m.cost } : {}),
        ...(m.exchange !== undefined ? { exchange: m.exchange } : {}),
        ...(m.stopped === true ? { stopped: true } : {}),
      })),
    })),
  };
}

/** A title from the first question: its first line, trimmed to the title length. */
export function titleFrom(text: string): string {
  const line = text.trim().split(/\r?\n/u)[0]?.trim() ?? '';
  if (line === '') return 'New chat';
  // Cut by code point, so an emoji is never split in half.
  const chars = Array.from(line);
  return chars.length <= THREAD_TITLE_MAX
    ? line
    : `${chars.slice(0, THREAD_TITLE_MAX - 1).join('')}…`;
}

/** Newest-updated first (ties: newest created, then id), as the dock lists them. */
export function listThreads(file: ThreadsFile): ThreadSummary[] {
  return [...file.threads]
    .sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.id.localeCompare(b.id),
    )
    .map((t) => ({
      id: t.id,
      title: t.title,
      updatedAt: t.updatedAt,
      messages: t.messages.length,
    }));
}

export function findThread(file: ThreadsFile, id: string): DockThread | null {
  return file.threads.find((t) => t.id === id) ?? null;
}

/** Adds an empty thread; past THREADS_MAX the oldest-updated ones are dropped. */
export function newThread(file: ThreadsFile, id: string, at: string): ThreadsFile {
  if (findThread(file, id)) throw new Error(`Thread ${id} already exists`);
  const thread: DockThread = { id, title: 'New chat', createdAt: at, updatedAt: at, messages: [] };
  const kept = listThreads(file)
    .slice(0, THREADS_MAX - 1)
    .map((s) => s.id);
  return { threads: [...file.threads.filter((t) => kept.includes(t.id)), thread] };
}

/** Renames a thread; a blank name is refused. Returns null when there is no such thread. */
export function renameThread(file: ThreadsFile, id: string, title: string): ThreadsFile | null {
  const name = title.trim().replace(/\s+/gu, ' ');
  if (name === '') throw new Error('A chat needs a name');
  if (!findThread(file, id)) return null;
  const clipped = Array.from(name).slice(0, THREAD_TITLE_MAX).join('');
  return { threads: file.threads.map((t) => (t.id === id ? { ...t, title: clipped } : t)) };
}

/** Deletes a thread. Returns null when there is no such thread. */
export function deleteThread(file: ThreadsFile, id: string): ThreadsFile | null {
  if (!findThread(file, id)) return null;
  return { threads: file.threads.filter((t) => t.id !== id) };
}

/** The kept answer to one exchange id, if any (D363). */
export function findExchange(
  thread: DockThread | null,
  exchange: string | undefined,
): { question: DockMessage; answer: DockMessage } | null {
  if (!thread || exchange === undefined) return null;
  const i = thread.messages.findIndex((m) => m.role === 'user' && m.exchange === exchange);
  const answer = thread.messages[i + 1];
  return i >= 0 && answer?.role === 'assistant' ? { question: thread.messages[i]!, answer } : null;
}

/** A thread's messages without one exchange (its question and answer). */
function withoutExchange(
  messages: readonly DockMessage[],
  exchange: string | undefined,
): DockMessage[] {
  if (exchange === undefined) return [...messages];
  return messages.filter((m) => m.exchange !== exchange);
}

/**
 * Appends one question and its answer together (nothing half-saved: a failed
 * answer adds neither; an answer the GM stopped is kept with what came in,
 * marked stopped, D363). Asking again under the same exchange id replaces
 * that exchange. A thread still called "New chat" takes its title from the
 * question. Returns null when there is no such thread.
 */
export function appendExchange(
  file: ThreadsFile,
  id: string,
  question: string,
  answer: { text: string; cost?: number; exchange?: string; stopped?: boolean },
  at: string,
): ThreadsFile | null {
  const thread = findThread(file, id);
  if (!thread) return null;
  const clip = (s: string) => s.slice(0, THREAD_TEXT_MAX);
  const tag = answer.exchange !== undefined ? { exchange: answer.exchange } : {};
  const added: DockMessage[] = [
    { role: 'user', text: clip(question), at, ...tag },
    {
      role: 'assistant',
      text: clip(answer.text),
      at,
      ...(answer.cost !== undefined ? { cost: answer.cost } : {}),
      ...tag,
      ...(answer.stopped === true ? { stopped: true } : {}),
    },
  ];
  const messages = [...withoutExchange(thread.messages, answer.exchange), ...added].slice(
    -THREAD_MESSAGES_MAX,
  );
  const title =
    thread.title === 'New chat' && thread.messages.length === 0
      ? titleFrom(question)
      : thread.title;
  const next: DockThread = { ...thread, title, updatedAt: at, messages };
  return { threads: file.threads.map((t) => (t.id === id ? next : t)) };
}

/** The earlier turns sent with a new question: the newest HISTORY_SENT, starting on a question. */
export function historyOf(
  thread: DockThread | null,
  /** An exchange being asked again is left out of its own history (D363). */
  exchange?: string,
): { role: 'user' | 'assistant'; content: string }[] {
  if (!thread) return [];
  let recent = withoutExchange(thread.messages, exchange).slice(-HISTORY_SENT);
  while (recent.length > 0 && recent[0]!.role !== 'user') recent = recent.slice(1);
  // A stopped answer with nothing in it still needs words for the model.
  return recent.map((m) => ({
    role: m.role,
    content: m.text === '' && m.stopped === true ? '(stopped before answering)' : m.text,
  }));
}

/** The threads file of one campaign, read and written whole on each change. */
export class DockThreads {
  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
    private readonly makeId: () => string = () =>
      `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
  ) {}

  read(): ThreadsFile {
    if (!existsSync(this.file)) return EMPTY_THREADS;
    const parsed = parseThreads(readJsonFile(this.file, 'Claude chats'));
    if (!parsed)
      throw new Error(
        `The Claude chats file is damaged; move it aside to start over: ${this.file}`,
      );
    return parsed;
  }

  private at(): string {
    return new Date(this.now()).toISOString();
  }

  private write(value: ThreadsFile): void {
    writeJsonFile(this.file, value);
  }

  list(): ThreadSummary[] {
    return listThreads(this.read());
  }

  get(id: string): DockThread | null {
    return findThread(this.read(), id);
  }

  create(): DockThread {
    const id = this.makeId();
    const next = newThread(this.read(), id, this.at());
    this.write(next);
    return findThread(next, id)!;
  }

  rename(id: string, title: string): DockThread | null {
    const next = renameThread(this.read(), id, title);
    if (!next) return null;
    this.write(next);
    return findThread(next, id);
  }

  delete(id: string): boolean {
    const next = deleteThread(this.read(), id);
    if (!next) return false;
    this.write(next);
    return true;
  }

  append(
    id: string,
    question: string,
    answer: { text: string; cost?: number; exchange?: string; stopped?: boolean },
  ): DockThread | null {
    const next = appendExchange(this.read(), id, question, answer, this.at());
    if (!next) return null;
    this.write(next);
    return findThread(next, id);
  }
}
