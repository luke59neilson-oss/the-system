import { describe, expect, it } from 'vitest';
import {
  askChat,
  canAsk,
  chatFrom,
  cutOff,
  EMPTY_CHAT,
  foldChat,
  threadLabel,
} from '../src/gm/dockChatModel';

// MX.4 (DESIGN §11a "Chat"): the dock's chat view.
describe('the dock chat view (MX.4)', () => {
  it('streams an answer in, then keeps the exchange', () => {
    let v = askChat(EMPTY_CHAT, 'Three bandits');
    expect(canAsk(v, 'more')).toBe(false);
    v = foldChat(v, { type: 'start', thread: 't1' });
    v = foldChat(v, { type: 'text', delta: 'Rook, ' });
    expect(v.pending).toEqual({ question: 'Three bandits', text: 'Rook, ', error: null });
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
    );
    v = foldChat(v, { type: 'text', delta: 'half' });
    v = foldChat(v, { type: 'error', error: 'Network trouble' });
    expect(v.messages).toHaveLength(2);
    expect(v.pending).toEqual({ question: 'Q', text: 'half', error: 'Network trouble' });
    expect(canAsk(v, 'Q')).toBe(true);
  });

  it('a stream that just stops is cut off; events with nothing pending change nothing', () => {
    const v = cutOff(askChat(EMPTY_CHAT, 'Q'));
    expect(v.pending?.error).toBe('The answer was cut off: try again');
    expect(cutOff(v)).toBe(v);
    expect(foldChat(EMPTY_CHAT, { type: 'text', delta: 'x' })).toBe(EMPTY_CHAT);
    expect(cutOff(EMPTY_CHAT)).toBe(EMPTY_CHAT);
  });

  it('labels threads with their number of questions', () => {
    expect(threadLabel({ title: 'New chat', messages: 0 })).toBe('New chat');
    expect(threadLabel({ title: 'Loot', messages: 4 })).toBe('Loot (2)');
  });
});
