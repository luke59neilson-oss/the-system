// MX.4 (DESIGN §11a "Chat"): the dock's chat view, folded from the server's
// stream events. Pure, so it is unit-tested without a browser.

export interface ChatMessage {
  readonly role: 'user' | 'assistant';
  readonly text: string;
  /** "This answer: … · Dock: …" under an answer made in this sitting. */
  readonly costLine?: string;
  /** The GM stopped this answer part-way; what came in was kept (D363). */
  readonly stopped?: boolean;
}

export interface PendingAnswer {
  /** The question being answered (Retry sends it again). */
  readonly question: string;
  /** The dock's id for this question; Retry sends the same one (D363). */
  readonly exchange: string;
  /** What has streamed in so far. */
  readonly text: string;
  /** Set when the answer failed: shown with Retry; nothing was kept. */
  readonly error: string | null;
}

export interface ChatView {
  readonly messages: readonly ChatMessage[];
  readonly pending: PendingAnswer | null;
}

export type ChatEvent =
  | { type: 'start'; thread: string | null }
  | { type: 'text'; delta: string }
  | { type: 'done'; text: string; costLine?: string; unsaved?: string }
  | { type: 'error'; error: string };

export const EMPTY_CHAT: ChatView = { messages: [], pending: null };

/** A thread's stored messages as the view shows them. */
export function chatFrom(
  messages: readonly { role: 'user' | 'assistant'; text: string; stopped?: boolean }[],
): ChatView {
  return {
    messages: messages.map((m) => ({
      role: m.role,
      text: m.text,
      ...(m.stopped === true ? { stopped: true } : {}),
    })),
    pending: null,
  };
}

/** The GM asked: the question shows at once, the answer streams under it. */
export function askChat(view: ChatView, question: string, exchange: string): ChatView {
  return { messages: view.messages, pending: { question, exchange, text: '', error: null } };
}

/** A fresh exchange id (letters, digits, dashes: what the server accepts). */
export function newExchangeId(
  random: () => number = Math.random,
  now: () => number = Date.now,
): string {
  return `x${now().toString(36)}${Math.floor(random() * 36 ** 8)
    .toString(36)
    .padStart(8, '0')}`;
}

/** One NDJSON line of the answer stream; a garbled line is an error event (D363). */
export function parseStreamLine(raw: string): ChatEvent | { type: 'other' } {
  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return { type: 'error', error: 'The answer came back garbled: try again' };
  }
  const type = (event as { type?: unknown } | null)?.type;
  if (type === 'start' || type === 'text' || type === 'done' || type === 'error')
    return event as ChatEvent;
  return { type: 'other' };
}

export function foldChat(view: ChatView, event: ChatEvent): ChatView {
  const p = view.pending;
  if (!p) return view;
  switch (event.type) {
    case 'start':
      return view;
    case 'text':
      return { ...view, pending: { ...p, text: p.text + event.delta } };
    case 'done':
      return {
        messages: [
          ...view.messages,
          { role: 'user', text: p.question },
          {
            role: 'assistant',
            text: event.text,
            ...(event.costLine !== undefined ? { costLine: event.costLine } : {}),
          },
        ],
        pending: null,
      };
    case 'error':
      return { ...view, pending: { ...p, error: event.error } };
  }
}

/**
 * The GM pressed Stop (D363): the question and what came in move into the
 * log, marked stopped, as the server keeps them.
 */
export function stopChat(view: ChatView): ChatView {
  const p = view.pending;
  if (!p || p.error !== null) return view;
  return {
    messages: [
      ...view.messages,
      { role: 'user', text: p.question },
      { role: 'assistant', text: p.text, stopped: true },
    ],
    pending: null,
  };
}

/** A stream that ended with no done or error event. */
export function cutOff(view: ChatView): ChatView {
  const p = view.pending;
  if (!p || p.error !== null) return view;
  return { ...view, pending: { ...p, error: 'The answer was cut off: try again' } };
}

/** Whether a question can be sent now (nothing streaming). */
export function canAsk(view: ChatView, message: string): boolean {
  return message.trim() !== '' && (view.pending === null || view.pending.error !== null);
}

/** The thread list's label for one thread. */
export function threadLabel(t: { title: string; messages: number }): string {
  return t.messages === 0 ? t.title : `${t.title} (${t.messages / 2})`;
}
