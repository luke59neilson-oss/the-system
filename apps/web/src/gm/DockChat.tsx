import { useCallback, useEffect, useRef, useState } from 'react';
import {
  askChat,
  canAsk,
  chatFrom,
  cutOff,
  EMPTY_CHAT,
  foldChat,
  newExchangeId,
  parseStreamLine,
  stopChat,
  threadLabel,
  type ChatEvent,
  type ChatView,
} from './dockChatModel';
import { DockDraft, ReadOnlyFill } from './DockDraft';
import type { IncomingContent } from './ContentImport';
import { placeOf } from './dockDraftModel';
import { displayAnswer } from './dockDraftModel';
import { describeContext, type PageContext } from './pageContext';
import { splitLines } from './quickModel';
import { announceSpend, dockCostLine, type Spend } from './spend';

// MX.4 (DESIGN §11a "Chat"): streamed answers in per-campaign threads (New
// chat, the list of earlier ones, rename, delete), the dock's own model, and
// errors shown with Retry. Replaces MX.2's one-question box (D350).

interface ThreadSummary {
  id: string;
  title: string;
  updatedAt: string;
  messages: number;
}

type ServerEvent =
  | { type: 'start'; thread: string | null }
  | { type: 'text'; delta: string }
  | {
      type: 'done';
      text: string;
      cost?: number;
      replayed?: boolean;
      dock?: Spend;
      unsaved?: string;
      thread?: { id: string; title: string };
    }
  | { type: 'error'; error: string };

type StoredMessage = { role: 'user' | 'assistant'; text: string; stopped?: boolean };

export function DockChat({
  gmKey,
  context,
  onCreate,
}: {
  gmKey: string;
  context: PageContext;
  /** MX.6: drafted records go to Import content. */
  onCreate?: ((content: Omit<IncomingContent, 'seq'>) => void) | undefined;
}) {
  const headers = useRef({ 'x-gm-key': gmKey });
  headers.current = { 'x-gm-key': gmKey };
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [view, setView] = useState<ChatView>(EMPTY_CHAT);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Review round 2 (D368): where the GM was when the last question was sent.
  // The answer's Insert or Fill belongs to that form and record; an answer
  // from an opened (earlier) thread has none here, so it offers nothing.
  const [askedAt, setAskedAt] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement | null>(null);

  const api = useCallback(async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
    const r = await fetch(url, {
      ...init,
      headers: {
        ...headers.current,
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
    });
    const body = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new Error(body.error ?? 'The server could not do that');
    return body;
  }, []);

  const loadList = useCallback(async () => {
    const { threads: list } = await api<{ threads: ThreadSummary[] }>('/api/gm/ai/dock/threads');
    setThreads(list);
    return list;
  }, [api]);

  const openThread = useCallback(
    async (id: string | null) => {
      abort.current?.abort();
      abort.current = null;
      setCurrent(id);
      setAskedAt(null);
      setRenaming(null);
      setConfirmDelete(false);
      if (id === null) {
        setView(EMPTY_CHAT);
        return;
      }
      try {
        const { thread } = await api<{
          thread: { messages: StoredMessage[] };
        }>(`/api/gm/ai/dock/threads/${encodeURIComponent(id)}`);
        setView(chatFrom(thread.messages));
      } catch (e) {
        setNote(e instanceof Error ? e.message : 'Could not open that chat');
      }
    },
    [api],
  );

  // On opening: the list, and the newest chat.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { threads: list } = await api<{ threads: ThreadSummary[] }>(
          '/api/gm/ai/dock/threads',
        );
        if (!live) return;
        setThreads(list);
        const first = list[0]?.id ?? null;
        setCurrent(first);
        if (first === null) return;
        const { thread } = await api<{
          thread: { messages: StoredMessage[] };
        }>(`/api/gm/ai/dock/threads/${encodeURIComponent(first)}`);
        if (live) setView(chatFrom(thread.messages));
      } catch (e) {
        if (live) setNote(e instanceof Error ? e.message : 'Could not load the chats');
      }
    })();
    return () => {
      live = false;
      abort.current?.abort();
    };
  }, [api]);

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [view]);

  const newChat = async () => {
    setNote(null);
    try {
      const { thread } = await api<{ thread: ThreadSummary }>('/api/gm/ai/dock/threads', {
        method: 'POST',
      });
      await loadList();
      await openThread(thread.id);
      return thread.id;
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not start a chat');
      return null;
    }
  };

  const send = async (question: string, exchange: string = newExchangeId()) => {
    if (!canAsk(view, question)) return;
    setNote(null);
    const id = current ?? (await newChat());
    if (id === null) return;
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    setAskedAt(placeOf(context));
    setView((v) => askChat(v, question, exchange));
    setMessage('');
    const fold = (e: ChatEvent) => setView((v) => foldChat(v, e));
    let ended = false;
    try {
      const res = await fetch('/api/gm/ai/dock', {
        method: 'POST',
        headers: { ...headers.current, 'content-type': 'application/json' },
        body: JSON.stringify({
          page: describeContext(context),
          message: question,
          thread: id,
          stream: true,
          exchange,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        fold({ type: 'error', error: data.error ?? 'Claude could not answer that' });
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { lines, rest } = splitLines(buffer);
        buffer = rest;
        for (const raw of lines) {
          const parsed = parseStreamLine(raw);
          if (abort.current !== controller) return;
          if (parsed.type === 'other') continue;
          const event = parsed as ServerEvent;
          if (event.type === 'done') {
            ended = true;
            fold({
              type: 'done',
              text: event.text,
              ...(typeof event.cost === 'number' && event.dock && event.replayed !== true
                ? { costLine: dockCostLine(event.cost, event.dock) }
                : {}),
            });
            if (event.unsaved) setNote(event.unsaved);
            // QF.80: the spend lines in co-DM settings and the panel reread now.
            if (event.replayed !== true) announceSpend();
            void loadList().catch(() => undefined);
          } else if (event.type === 'error') {
            ended = true;
            fold(event);
            controller.abort();
            break;
          } else {
            fold(event);
          }
        }
      }
      if (!ended && abort.current === controller) setView(cutOff);
    } catch {
      if (!controller.signal.aborted) fold({ type: 'error', error: 'Could not reach the server' });
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  };

  // D363: stop the answer; the server keeps what came in, marked stopped.
  const stop = () => {
    abort.current?.abort();
    abort.current = null;
    setView(stopChat);
    window.setTimeout(() => void loadList().catch(() => undefined), 300);
  };

  const rename = async (title: string) => {
    if (current === null) return;
    try {
      await api(`/api/gm/ai/dock/threads/${encodeURIComponent(current)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title }),
      });
      setRenaming(null);
      await loadList();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not rename it');
    }
  };

  const remove = async () => {
    if (current === null) return;
    try {
      await api(`/api/gm/ai/dock/threads/${encodeURIComponent(current)}`, { method: 'DELETE' });
      const list = await loadList();
      await openThread(list[0]?.id ?? null);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not delete it');
    }
  };

  const streaming = view.pending !== null && view.pending.error === null;
  const currentTitle = threads?.find((t) => t.id === current)?.title ?? 'New chat';
  const lastAnswer = view.messages.findLastIndex((m) => m.role === 'assistant');
  /** The newest finished answer to a question gets the live offer (DockDraft). */
  const hasLiveDraft = (i: number) =>
    i === lastAnswer &&
    view.pending === null &&
    !view.messages[i]!.stopped &&
    view.messages[i - 1]?.role === 'user';

  return (
    <div className="claude-dock-chat">
      <div className="claude-dock-threads">
        <label>
          Chat
          <select
            value={current ?? ''}
            data-testid="claude-dock-thread"
            disabled={streaming}
            onChange={(e) => void openThread(e.target.value === '' ? null : e.target.value)}
          >
            {current === null && <option value="">New chat</option>}
            {(threads ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {threadLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={streaming} onClick={() => void newChat()}>
          New chat
        </button>
        {current !== null && (
          <>
            <button
              type="button"
              disabled={streaming}
              onClick={() => {
                setConfirmDelete(false);
                setRenaming(currentTitle);
              }}
            >
              Rename
            </button>
            <button
              type="button"
              disabled={streaming}
              onClick={() => {
                setRenaming(null);
                setConfirmDelete(true);
              }}
            >
              Delete
            </button>
          </>
        )}
      </div>
      {renaming !== null && (
        <form
          className="claude-dock-inline"
          onSubmit={(e) => {
            e.preventDefault();
            void rename(renaming);
          }}
        >
          <label>
            Chat name
            <input
              value={renaming}
              maxLength={80}
              autoFocus
              onChange={(e) => setRenaming(e.target.value)}
            />
          </label>
          <button type="submit" disabled={renaming.trim() === ''}>
            Save name
          </button>
          <button type="button" onClick={() => setRenaming(null)}>
            Cancel
          </button>
        </form>
      )}
      {confirmDelete && (
        <div className="claude-dock-inline" role="alertdialog" aria-label="Delete this chat?">
          <p>Delete “{currentTitle}”? This can’t be undone.</p>
          <button type="button" className="danger" onClick={() => void remove()}>
            Delete chat
          </button>
          <button type="button" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
        </div>
      )}
      <div className="claude-dock-log" ref={log} data-testid="claude-dock-log" aria-live="polite">
        {view.messages.length === 0 && view.pending === null && (
          <p className="muted">Ask about this page or the campaign.</p>
        )}
        {view.messages.map((m, i) => (
          <div key={i} className={`claude-dock-msg ${m.role}`}>
            <p
              className={m.role === 'assistant' ? 'claude-dock-answer' : 'claude-dock-question'}
              data-testid={
                i === lastAnswer && view.pending === null ? 'claude-dock-answer' : undefined
              }
            >
              {m.role === 'assistant' ? displayAnswer(m.text) : m.text}
            </p>
            {m.stopped && (
              <p className="muted claude-dock-stopped">
                {m.text === '' ? 'Stopped before any answer came.' : 'Stopped before the end.'}
              </p>
            )}
            {/* QF.77 (review round 1): one test picks the live offer or the
                read-only values, so an answer never shows both or neither. */}
            {m.role === 'assistant' && !hasLiveDraft(i) && (
              <ReadOnlyFill answer={m.text} fields={context.fields} />
            )}
            {m.role === 'assistant' && hasLiveDraft(i) && (
              <DockDraft
                key={`${i}:${m.text}`}
                question={view.messages[i - 1]!.text}
                answer={m.text}
                context={context}
                askedAt={askedAt}
                onCreate={onCreate}
              />
            )}
            {m.costLine && i === lastAnswer && (
              <p className="claude-dock-cost" data-testid="claude-dock-cost">
                {m.costLine}
              </p>
            )}
          </div>
        ))}
        {view.pending && (
          <div className="claude-dock-msg pending">
            <p className="claude-dock-question">{view.pending.question}</p>
            {view.pending.text !== '' && (
              <p className="claude-dock-answer" data-testid="claude-dock-streaming">
                {view.pending.text}
              </p>
            )}
            {view.pending.error === null ? (
              <div className="claude-dock-writing">
                <p className="muted" role="status">
                  Claude is writing…
                </p>
                <button type="button" onClick={stop}>
                  Stop
                </button>
              </div>
            ) : (
              <div className="err" role="alert" data-testid="claude-dock-error">
                <p>{view.pending.error}</p>
                <button
                  type="button"
                  onClick={() => void send(view.pending!.question, view.pending!.exchange)}
                >
                  Retry
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {note && (
        <p className="err" role="alert">
          {note}
        </p>
      )}
      <form
        className="claude-dock-ask"
        onSubmit={(e) => {
          e.preventDefault();
          void send(message);
        }}
      >
        <label>
          Ask Claude
          <textarea
            value={message}
            rows={3}
            maxLength={8000}
            data-testid="claude-dock-message"
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(message);
              }
            }}
          />
        </label>
        <button type="submit" disabled={!canAsk(view, message)}>
          {streaming ? 'Asking…' : 'Ask'}
        </button>
      </form>
      <DockModel gmKey={gmKey} />
    </div>
  );
}

/** MX.4 (D359): the dock's own model; blank uses the generation model. */
function DockModel({ gmKey }: { gmKey: string }) {
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [value, setValue] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/gm/ai/dock/model', { headers: { 'x-gm-key': gmKey } })
      .then((r) => (r.ok ? (r.json() as Promise<{ model: string | null }>) : null))
      .then((b) => {
        if (live && b) {
          setSaved(b.model);
          setValue(b.model ?? '');
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [gmKey]);
  const save = () => {
    const model = value.trim() === '' ? null : value.trim();
    fetch('/api/gm/ai/dock/model', {
      method: 'PUT',
      headers: { 'x-gm-key': gmKey, 'content-type': 'application/json' },
      body: JSON.stringify({ model }),
    })
      .then(async (r) => {
        const b = (await r.json().catch(() => ({}))) as { model?: string | null; error?: string };
        if (!r.ok) throw new Error(b.error ?? 'Could not save it');
        setSaved(b.model ?? null);
        setNote({ ok: true, text: model === null ? 'Using the generation model' : 'Model saved' });
      })
      .catch((e: unknown) =>
        setNote({ ok: false, text: e instanceof Error ? e.message : 'Could not save it' }),
      );
  };
  return (
    <details className="claude-dock-settings">
      <summary>Dock model</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label>
          Model for the dock
          <input
            value={value}
            placeholder="The generation model"
            maxLength={100}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <button type="submit" disabled={saved === undefined || value.trim() === (saved ?? '')}>
          Save model
        </button>
        <p className="muted">Blank uses the generation model from co-DM settings.</p>
        {note && (
          <p className={note.ok ? 'ok' : 'err'} role={note.ok ? 'status' : 'alert'}>
            {note.text}
          </p>
        )}
      </form>
    </details>
  );
}
