import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendExchange,
  deleteThread,
  DockThreads,
  EMPTY_THREADS,
  findExchange,
  HISTORY_SENT,
  historyOf,
  listThreads,
  newThread,
  parseThreads,
  renameThread,
  THREAD_MESSAGES_MAX,
  THREAD_TITLE_MAX,
  THREADS_MAX,
  titleFrom,
} from '../src/ai/dockThreads';

// MX.4 (DESIGN §11a, D358): the dock's per-campaign chat threads.
const T0 = '2026-11-30T00:00:00.000Z';
const at = (n: number) => new Date(Date.parse(T0) + n * 1000).toISOString();

describe('the thread store (MX.4)', () => {
  it('a new thread is empty and called New chat', () => {
    const f = newThread(EMPTY_THREADS, 'a', T0);
    expect(f.threads).toEqual([
      { id: 'a', title: 'New chat', createdAt: T0, updatedAt: T0, messages: [] },
    ]);
    expect(() => newThread(f, 'a', T0)).toThrow(/already exists/);
  });

  it('the first question names the thread; later ones do not', () => {
    let f = newThread(EMPTY_THREADS, 'a', T0);
    f = appendExchange(
      f,
      'a',
      'A tide-mage class?\nwith water skills',
      { text: 'Sure', cost: 0.01 },
      at(1),
    )!;
    expect(f.threads[0]!.title).toBe('A tide-mage class?');
    expect(f.threads[0]!.messages).toEqual([
      { role: 'user', text: 'A tide-mage class?\nwith water skills', at: at(1) },
      { role: 'assistant', text: 'Sure', at: at(1), cost: 0.01 },
    ]);
    f = appendExchange(f, 'a', 'Something else', { text: 'Ok' }, at(2))!;
    expect(f.threads[0]!.title).toBe('A tide-mage class?');
    expect(f.threads[0]!.updatedAt).toBe(at(2));
    expect(appendExchange(f, 'nope', 'q', { text: 'a' }, at(3))).toBeNull();
  });

  it('a renamed thread keeps its name after more messages', () => {
    let f = newThread(EMPTY_THREADS, 'a', T0);
    f = renameThread(f, 'a', '  Saltreach   classes ')!;
    expect(f.threads[0]!.title).toBe('Saltreach classes');
    f = appendExchange(f, 'a', 'First', { text: 'x' }, at(1))!;
    expect(f.threads[0]!.title).toBe('Saltreach classes');
    expect(() => renameThread(f, 'a', '   ')).toThrow(/needs a name/);
    expect(renameThread(f, 'nope', 'x')).toBeNull();
    expect(renameThread(f, 'a', 'x'.repeat(200))!.threads[0]!.title).toHaveLength(THREAD_TITLE_MAX);
  });

  it('titles are clipped and blank questions give New chat', () => {
    expect(titleFrom('   ')).toBe('New chat');
    const long = titleFrom('y'.repeat(300));
    expect(long).toHaveLength(THREAD_TITLE_MAX);
    expect(long.endsWith('…')).toBe(true);
  });

  it('lists newest-updated first and deletes', () => {
    let f = newThread(EMPTY_THREADS, 'a', at(0));
    f = newThread(f, 'b', at(1));
    f = appendExchange(f, 'a', 'Q', { text: 'A' }, at(5))!;
    expect(listThreads(f).map((t) => [t.id, t.messages])).toEqual([
      ['a', 2],
      ['b', 0],
    ]);
    f = deleteThread(f, 'a')!;
    expect(listThreads(f).map((t) => t.id)).toEqual(['b']);
    expect(deleteThread(f, 'a')).toBeNull();
  });

  it('keeps at most THREADS_MAX threads, dropping the oldest-updated', () => {
    let f = EMPTY_THREADS;
    for (let i = 0; i < THREADS_MAX + 3; i++) f = newThread(f, `t${i}`, at(i));
    expect(f.threads).toHaveLength(THREADS_MAX);
    expect(f.threads.map((t) => t.id)).not.toContain('t0');
    expect(f.threads.map((t) => t.id)).toContain(`t${THREADS_MAX + 2}`);
  });

  it('keeps at most THREAD_MESSAGES_MAX messages per thread', () => {
    let f = newThread(EMPTY_THREADS, 'a', T0);
    for (let i = 0; i < THREAD_MESSAGES_MAX; i++)
      f = appendExchange(f, 'a', `q${i}`, { text: `a${i}` }, at(i))!;
    const msgs = f.threads[0]!.messages;
    expect(msgs).toHaveLength(THREAD_MESSAGES_MAX);
    expect(msgs.at(-1)!.text).toBe(`a${THREAD_MESSAGES_MAX - 1}`);
  });

  it('history sends the newest turns, starting on a question', () => {
    let f = newThread(EMPTY_THREADS, 'a', T0);
    for (let i = 0; i < HISTORY_SENT; i++)
      f = appendExchange(f, 'a', `q${i}`, { text: `a${i}` }, at(i))!;
    const h = historyOf(f.threads[0]!);
    expect(h).toHaveLength(HISTORY_SENT);
    expect(h[0]).toEqual({ role: 'user', content: `q${HISTORY_SENT / 2}` });
    expect(h.at(-1)).toEqual({ role: 'assistant', content: `a${HISTORY_SENT - 1}` });
    expect(historyOf(null)).toEqual([]);
  });

  it('a malformed value does not parse', () => {
    expect(parseThreads({ threads: [{ id: 'a' }] })).toBeNull();
    expect(parseThreads([])).toBeNull();
    expect(parseThreads({ threads: [] })).toEqual(EMPTY_THREADS);
  });
});

describe('DockThreads on disk (MX.4)', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('survives a restart: a fresh store reads the same threads', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'dock-threads-'));
    const file = path.join(dir, 'codm', 'dock-threads.json');
    let n = 0;
    const ids = () => `id${++n}`;
    let clock = Date.parse(T0);
    const store = new DockThreads(file, () => clock, ids);
    expect(store.list()).toEqual([]);
    const a = store.create();
    clock += 1000;
    store.append(a.id, 'Name three bandits', { text: 'Rook, Fen, Ash', cost: 0.002 });
    const b = store.create();
    store.rename(b.id, 'Loot ideas');

    const again = new DockThreads(file);
    expect(again.list().map((t) => t.title)).toEqual(['Loot ideas', 'Name three bandits']);
    expect(again.get(a.id)!.messages.map((m) => m.text)).toEqual([
      'Name three bandits',
      'Rook, Fen, Ash',
    ]);
    expect(again.delete(b.id)).toBe(true);
    expect(new DockThreads(file).list()).toHaveLength(1);
    expect(again.delete('missing')).toBe(false);
    expect(again.rename('missing', 'x')).toBeNull();
    expect(again.append('missing', 'q', { text: 'a' })).toBeNull();
  });

  it('a damaged file is an error and is not overwritten', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'dock-threads-'));
    const file = path.join(dir, 'dock-threads.json');
    writeFileSync(file, '{"threads": [{"id": 1}]}');
    const store = new DockThreads(file);
    expect(() => store.list()).toThrow(/damaged/);
    expect(() => store.create()).toThrow(/damaged/);
  });
});

describe('exchange ids and stopped answers (D363)', () => {
  it('replaces an exchange asked again, keeps stopped marks, and leaves it out of its own history', () => {
    let f = newThread({ threads: [] }, 't', '2026-11-30T00:00:00.000Z');
    f = appendExchange(f, 't', 'Q1', { text: 'half', exchange: 'a', stopped: true }, 'x')!;
    const t1 = f.threads[0]!;
    expect(findExchange(t1, 'a')?.answer).toMatchObject({ text: 'half', stopped: true });
    expect(historyOf(t1, 'a')).toEqual([]);
    expect(historyOf(t1)).toHaveLength(2);
    f = appendExchange(f, 't', 'Q1', { text: 'whole', exchange: 'a', cost: 0.01 }, 'y')!;
    const t2 = f.threads[0]!;
    expect(t2.messages.map((m) => m.text)).toEqual(['Q1', 'whole']);
    expect(t2.messages[1]!.stopped).toBeUndefined();
    expect(findExchange(t2, 'b')).toBeNull();
    expect(findExchange(t2, undefined)).toBeNull();
    // Round-trips through the file format.
    expect(parseThreads(JSON.parse(JSON.stringify(f)))).toEqual(f);
    // Titles are cut by code point, never through an emoji.
    const long = '😀'.repeat(100);
    expect(Array.from(titleFrom(long))).toHaveLength(80);
    expect(titleFrom(long).endsWith('😀…')).toBe(true);
  });

  it('an empty stopped answer goes to the model as words, and rename cuts by code point', () => {
    let f = newThread({ threads: [] }, 't', 'a');
    f = appendExchange(f, 't', 'Q', { text: '', stopped: true }, 'b')!;
    expect(historyOf(f.threads[0]!)).toEqual([
      { role: 'user', content: 'Q' },
      { role: 'assistant', content: '(stopped before answering)' },
    ]);
    const renamed = renameThread(f, 't', '😀'.repeat(90))!;
    expect(Array.from(renamed.threads[0]!.title)).toHaveLength(THREAD_TITLE_MAX);
    expect(renamed.threads[0]!.title.endsWith('😀')).toBe(true);
  });
});
