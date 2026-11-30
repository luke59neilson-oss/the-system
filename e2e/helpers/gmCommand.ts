import type { Page } from '@playwright/test';
import { expect } from './test';

/** Sends one GM command over a GM WebSocket and expects it to apply (MX.6; shared since MX.A). */
export async function gmCommand(
  gm: Page,
  key: string,
  command: Record<string, unknown>,
): Promise<void> {
  const result = await gm.evaluate(
    ({ key, command }) =>
      new Promise<string>((resolve) => {
        const ws = new WebSocket(
          `ws://${(globalThis as unknown as { location: { host: string } }).location.host}/ws`,
        );
        ws.onmessage = (e) => {
          const m = JSON.parse(String(e.data)) as { type: string; ok?: boolean; error?: string };
          if (m.type === 'hello') ws.send(JSON.stringify({ type: 'join', role: 'gm', gmKey: key }));
          if (m.type === 'joined')
            ws.send(JSON.stringify({ type: 'command', requestId: 'x', command }));
          if (m.type === 'result') {
            ws.close();
            resolve(m.ok ? 'ok' : (m.error ?? 'refused'));
          }
        };
      }),
    { key, command },
  );
  expect(result).toBe('ok');
}

/** A level-0 Archer for canary phones to join (MX.A review: a joined phone gets frames). */
export const CANARY_ARCHER = {
  type: 'character.create',
  id: 'jake',
  name: 'Jake',
  className: 'Archer',
  classSkills: [
    { name: 'Basic Archery', rarity: 'inferior' },
    { name: 'Basic One-Handed Weapon', rarity: 'inferior' },
    { name: 'Archer’s Eye', rarity: 'common' },
  ],
} as const;
