// MC.A review M1: the spend counter's line and when it rereads the tally.
import { describe, expect, it } from 'vitest';
import {
  dockCostLine,
  dockSpendLine,
  keepDock,
  announceSpend,
  startSpendListen,
  SPEND_POLL_MS,
  shouldPollSpend,
  shownSpend,
  spendLine,
  startSpendPoll,
  type Spend,
  type SpendPollDeps,
} from '../src/gm/spend';

describe('spend counter', () => {
  it('reads like the settings line', () => {
    expect(spendLine({ calls: 0, dollars: 0 })).toBe('This session: $0.000 · 0 calls');
    expect(spendLine({ calls: 1, dollars: 0.0012 })).toBe('This session: $0.001 · 1 call');
    expect(spendLine({ calls: 12, dollars: 1.234 })).toBe('This session: $1.23 · 12 calls');
  });
  it('rereads only while a key is saved', () => {
    expect(shouldPollSpend(null)).toBe(false);
    expect(shouldPollSpend({ hasKey: false })).toBe(false);
    expect(shouldPollSpend({ hasKey: true })).toBe(true);
  });
  it('rereads on a slow clock (a minute or two of suggestions shows within one tick)', () => {
    expect(SPEND_POLL_MS).toBeGreaterThanOrEqual(10_000);
    expect(SPEND_POLL_MS).toBeLessThanOrEqual(30_000);
  });
});

// QF.35 (c): the poll itself. A console without a key makes no requests; with
// a key it rereads on each tick and stops when unmounted; a newer seed wins
// over a stale reread.
describe('spend poll (QF.35)', () => {
  const fakeDeps = () => {
    const ticks: (() => void)[] = [];
    const urls: string[] = [];
    let cleared = 0;
    const deps: SpendPollDeps = {
      fetch: (url) => {
        urls.push(url);
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ spend: { calls: 3, dollars: 0.5 } }),
        });
      },
      setInterval: (tick, ms) => {
        expect(ms).toBe(SPEND_POLL_MS);
        ticks.push(tick);
        return ticks.length;
      },
      clearInterval: () => {
        cleared += 1;
      },
    };
    return { deps, ticks, urls, cleared: () => cleared };
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('makes no requests without a key', async () => {
    const f = fakeDeps();
    const seen: Spend[] = [];
    expect(startSpendPoll('k', false, (s) => seen.push(s), f.deps)).toBeUndefined();
    for (const t of f.ticks) t();
    await flush();
    expect(f.ticks).toHaveLength(0);
    expect(f.urls).toHaveLength(0);
    expect(seen).toEqual([]);
  });

  it('rereads on each tick with a key, then stops', async () => {
    const f = fakeDeps();
    const seen: Spend[] = [];
    const stop = startSpendPoll('k', true, (s) => seen.push(s), f.deps);
    expect(f.ticks).toHaveLength(1);
    f.ticks[0]!();
    f.ticks[0]!();
    await flush();
    expect(f.urls).toEqual(['/api/gm/ai', '/api/gm/ai']);
    expect(seen).toEqual([
      { calls: 3, dollars: 0.5 },
      { calls: 3, dollars: 0.5 },
    ]);
    stop?.();
    expect(f.cleared()).toBe(1);
    // A reread in flight when stopped is dropped.
    f.ticks[0]!();
    await flush();
    expect(seen).toHaveLength(2);
  });

  it('shows a newer seed over a stale reread', () => {
    const oldSeed = { calls: 1, dollars: 0.1 };
    const reread = { calls: 2, dollars: 0.2 };
    const newSeed = { calls: 4, dollars: 0.4 };
    expect(shownSpend(null, oldSeed)).toBe(oldSeed);
    expect(shownSpend({ over: oldSeed, spend: reread }, oldSeed)).toBe(reread);
    expect(shownSpend({ over: oldSeed, spend: reread }, newSeed)).toBe(newSeed);
    expect(shownSpend({ over: null, spend: reread }, null)).toBe(reread);
  });
});

describe('the dock cost line (MX.3)', () => {
  it('names this answer and the dock tally', () => {
    expect(dockCostLine(0.0042, { calls: 1, dollars: 0.0042 })).toBe(
      'This answer: $0.004 · Dock: $0.004 · 1 call',
    );
    expect(dockCostLine(0.01, { calls: 3, dollars: 1.234 })).toBe(
      'This answer: $0.010 · Dock: $1.23 · 3 calls',
    );
  });
});

describe("the dock's line on the counter (QF.80)", () => {
  it('reads "Dock:" with the dock tally', () => {
    expect(dockSpendLine({ calls: 0, dollars: 0 })).toBe('Dock: $0.000 · 0 calls');
    expect(dockSpendLine({ calls: 1, dollars: 0.0042 })).toBe('Dock: $0.004 · 1 call');
    expect(dockSpendLine({ calls: 3, dollars: 1.234 })).toBe('Dock: $1.23 · 3 calls');
  });
  it('a reread carries the dock tally from the laptop', async () => {
    const seen: Spend[] = [];
    const ticks: (() => void)[] = [];
    startSpendPoll('k', true, (s) => seen.push(s), {
      fetch: () =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              spend: { calls: 3, dollars: 0.5, inputTokens: 1 },
              dockSpend: { calls: 1, dollars: 0.2, inputTokens: 1 },
            }),
        }),
      setInterval: (tick) => ticks.push(tick),
      clearInterval: () => undefined,
    });
    ticks[0]!();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([{ calls: 3, dollars: 0.5, dock: { calls: 1, dollars: 0.2 } }]);
  });
  it('a seed without the dock tally keeps the last one', () => {
    const prev = { calls: 2, dollars: 0.2, dock: { calls: 1, dollars: 0.1 } };
    expect(keepDock({ calls: 3, dollars: 0.3 }, prev)).toEqual({
      calls: 3,
      dollars: 0.3,
      dock: { calls: 1, dollars: 0.1 },
    });
    const fresh = { calls: 3, dollars: 0.3, dock: { calls: 2, dollars: 0.2 } };
    expect(keepDock(fresh, prev)).toBe(fresh);
    expect(keepDock({ calls: 1, dollars: 0 }, null)).toEqual({ calls: 1, dollars: 0 });
  });
});

describe('a dock answer rereads the counter at once (QF.80)', () => {
  it('rereads once per announcement, and not after stop', async () => {
    const target = new EventTarget();
    const urls: string[] = [];
    const seen: Spend[] = [];
    const stop = startSpendListen('k', (s) => seen.push(s), {
      target,
      fetch: (url) => {
        urls.push(url);
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              spend: { calls: 2, dollars: 0.1 },
              dockSpend: { calls: 1, dollars: 0.05 },
            }),
        });
      },
    });
    expect(urls).toEqual([]);
    announceSpend(target);
    await new Promise((r) => setTimeout(r, 0));
    expect(urls).toEqual(['/api/gm/ai']);
    expect(seen).toEqual([{ calls: 2, dollars: 0.1, dock: { calls: 1, dollars: 0.05 } }]);
    stop();
    announceSpend(target);
    await new Promise((r) => setTimeout(r, 0));
    expect(urls).toHaveLength(1);
    expect(seen).toHaveLength(1);
  });
});
