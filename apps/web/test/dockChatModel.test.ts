import { describe, expect, it } from 'vitest';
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
} from '../src/gm/dockChatModel';

// MX.4 (DESIGN §11a "Chat"): the dock's chat view.
describe('the dock chat view (MX.4)', () => {
  it('streams an answer in, then keeps the exchange', () => {
    let v = askChat(EMPTY_CHAT, 'Three bandits', 'x1');
    expect(canAsk(v, 'more')).toBe(false);
    v = foldChat(v, { type: 'start', thread: 't1' });
    v = foldChat(v, { type: 'text', delta: 'Rook, ' });
    expect(v.pending).toEqual({
      question: 'Three bandits',
      exchange: 'x1',
      text: 'Rook, ',
      error: null,
    });
    v = foldChat(v, { type: 'text', delta: 'Fen' });
    v = foldChat(v, { type: 'done', text: 'Rook, Fen', costLine: 'This answer: $0.001' });
    expect(v).toEqual({
      messages: [
        { role: 'user', text: 'Three bandits' },
        { role: 'assistant', text: 'Rook, Fen', costLine: 'This answer: $0.001' },
      ],
      pending: null,
    });
    expect(canAsk(v, 'more')).toBe(true);
    expect(canAsk(v, '  ')).toBe(false);
  });

  it('an error keeps the question for Retry and adds nothing', () => {
    let v = askChat(
      chatFrom([
        { role: 'user', text: 'a' },
        { role: 'assistant', text: 'b' },
      ]),
      'Q',
      'x2',
    );
    v = foldChat(v, { type: 'text', delta: 'half' });
    v = foldChat(v, { type: 'error', error: 'Network trouble' });
    expect(v.messages).toHaveLength(2);
    expect(v.pending).toEqual({
      question: 'Q',
      exchange: 'x2',
      text: 'half',
      error: 'Network trouble',
    });
    expect(canAsk(v, 'Q')).toBe(true);
  });

  it('a stream that just stops is cut off; events with nothing pending change nothing', () => {
    const v = cutOff(askChat(EMPTY_CHAT, 'Q', 'x3'));
    expect(v.pending?.error).toBe('The answer was cut off: try again');
    expect(cutOff(v)).toBe(v);
    expect(foldChat(EMPTY_CHAT, { type: 'text', delta: 'x' })).toBe(EMPTY_CHAT);
    expect(cutOff(EMPTY_CHAT)).toBe(EMPTY_CHAT);
  });

  it('labels threads with their number of questions', () => {
    expect(threadLabel({ title: 'New chat', messages: 0 })).toBe('New chat');
    expect(threadLabel({ title: 'Loot', messages: 4 })).toBe('Loot (2)');
  });

  it('D363: exchange ids fit the server pattern; garbled lines become errors', () => {
    const id = newExchangeId(
      () => 0.5,
      () => 1_700_000_000_000,
    );
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/u);
    expect(
      newExchangeId(
        () => 0,
        () => 0,
      ),
    ).toMatch(/^x0[0]{8}$/u);
    expect(parseStreamLine('{"type":"text","delta":"a"}')).toEqual({ type: 'text', delta: 'a' });
    expect(parseStreamLine('{"type":"text"')).toEqual({
      type: 'error',
      error: 'The answer came back garbled: try again',
    });
    expect(parseStreamLine('{"type":"ping"}')).toEqual({ type: 'other' });
    expect(parseStreamLine('null')).toEqual({ type: 'other' });
  });

  it('D363: a stored stopped answer shows as stopped', () => {
    expect(
      chatFrom([
        { role: 'user', text: 'Q' },
        { role: 'assistant', text: 'ha', stopped: true },
      ]).messages[1],
    ).toEqual({ role: 'assistant', text: 'ha', stopped: true });
  });

  it('D363: Stop moves the question and what came in into the log, marked stopped', () => {
    let v = askChat(EMPTY_CHAT, 'Q', 'x9');
    v = foldChat(v, { type: 'text', delta: 'par' });
    const stopped = stopChat(v);
    expect(stopped).toEqual({
      messages: [
        { role: 'user', text: 'Q' },
        { role: 'assistant', text: 'par', stopped: true },
      ],
      pending: null,
    });
    expect(stopChat(stopped)).toBe(stopped);
    const failed = foldChat(v, { type: 'error', error: 'x' });
    expect(stopChat(failed)).toBe(failed);
  });
});
