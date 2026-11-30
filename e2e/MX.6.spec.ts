import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './helpers/test';
import { openWindow } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// MX.6 (DESIGN §11a "Create records", D369): the dock drafts three bandit
// NPCs in the content format; Preview opens them in Import content, where the
// rules' checks run and a fourth entry that breaks a rule is flagged and left
// unticked; Apply creates the three, and they appear in the bestiary. Asking
// the dock to change a character's XP is refused with the reason. The
// test-only fake model answers "BANDITS" with that file. Nothing reaches a
// player screen (canary).

const GM_KEY = 'e2e-gm-key-mx6-0123456789abcdef0006';
const AI_KEY = 'sk-ant-e2e-mx6-fake-0123456789abcdef';
const shots = path.resolve(import.meta.dirname, '../docs/screens/MX.6');
let server: RunningServer | null = null;

test.afterEach(async () => {
  await server?.stop();
  server = null;
});

async function gmCommand(gm: Page, command: Record<string, unknown>): Promise<void> {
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
    { key: GM_KEY, command },
  );
  expect(result).toBe('ok');
}

test('the dock drafts NPCs; Preview, rule checks, Apply creates them; XP changes refused', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  mkdirSync(shots, { recursive: true });
  server = await startBuiltServer({ GM_KEY, THE_SYSTEM_E2E_FAKE_AI: '1' });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  gm.on('pageerror', (e) => errors.push(e.message));
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await gm.getByLabel('Campaign name').fill('Ferryhold');
  await gm.getByRole('button', { name: 'Create campaign' }).click();
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
  await gmCommand(gm, {
    type: 'character.create',
    id: 'jake',
    name: 'Jake',
    className: 'Archer',
    classSkills: [
      { name: 'Basic Archery', rarity: 'inferior' },
      { name: 'Basic One-Handed Weapon', rarity: 'inferior' },
      { name: 'Archer’s Eye', rarity: 'common' },
    ],
  });
  const saved = await gm.request.put(`${server.url}/api/gm/ai/key`, {
    headers: { 'x-gm-key': GM_KEY },
    data: { key: AI_KEY },
  });
  expect(saved.ok()).toBe(true);

  // A player's phone listens for anything the dock creates.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const seen: string[] = [];
  phone.on('websocket', (ws) => ws.on('framereceived', (f) => seen.push(String(f.payload))));
  await phone.goto(`${server.url}/play`);

  await gm.getByTestId('claude-dock-tab').click();
  const dock = gm.getByTestId('claude-dock');

  // Changing a character's numbers is refused with the reason.
  await dock.getByTestId('claude-dock-message').fill('Give Jake 500 XP for the ambush');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByTestId('claude-dock-answer')).toContainText(
    'The dock can’t change Jake’s XP, levels, stats, pools or inventory',
  );

  // Three bandit NPCs: the block shows as a Preview button, not raw json.
  await dock.getByTestId('claude-dock-message').fill('BANDITS: three bandit NPCs for the crossing');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByTestId('claude-dock-answer')).toHaveText(
    'Three bandits for the river crossing, and a fourth for later.',
  );
  const preview = dock.getByRole('button', { name: 'Preview 4 bestiary entries' });
  await expect(preview).toBeVisible();
  await expect(dock.getByTestId('claude-dock-create')).toContainText(
    'Nothing is created until you Apply it in Import content.',
  );
  await gm.screenshot({ path: path.join(shots, 'dock-preview-offer-1366x768.png') });
  // Nothing exists yet.
  const bestiary = gm.locator('section[aria-labelledby="bestiary"]');
  await openWindow(gm, 'bestiary');
  await expect(bestiary.getByRole('list', { name: 'Bestiary entries' })).toHaveCount(0);

  await preview.click();
  const importWin = gm.locator('section[aria-labelledby="import-heading"]');
  await expect(importWin).toBeVisible();
  await expect(importWin.getByTestId('import-generated-note')).toContainText(
    'Drafted by Claude in the dock',
  );
  const entries = importWin.locator('.import-entries > li');
  await expect(entries).toHaveCount(4);
  // The rule-breaking entry is flagged and can't be ticked until fixed.
  const kell = entries.filter({ hasText: 'bestiary[3]' });
  await expect(kell.getByRole('checkbox')).toBeDisabled();
  await expect(kell.getByRole('checkbox')).not.toBeChecked();
  await expect(kell.locator('.err')).not.toHaveText('');
  for (const i of [0, 1, 2]) {
    await expect(entries.filter({ hasText: `bestiary[${i}]` }).getByRole('checkbox')).toBeChecked();
  }
  const apply = importWin.getByRole('button', { name: 'Apply 3' });
  await expect(apply).toBeEnabled();
  await gm.screenshot({ path: path.join(shots, 'import-preview-1366x768.png') });
  // Create on click: Apply.
  await apply.click();
  await expect(importWin.getByRole('status')).toContainText('Applied');

  await openWindow(gm, 'bestiary');
  const list = bestiary.getByRole('list', { name: 'Bestiary entries' });
  for (const name of ['Marrow Fen', 'Sall Reed', 'Old Tusk'])
    await expect(list).toContainText(name);
  await expect(list).not.toContainText('Grey Kell');
  await gm.screenshot({ path: path.join(shots, 'bestiary-created-1366x768.png') });

  // Canary: nothing the dock drafted reached a player.
  const all = seen.join('\n') + (await phone.content());
  expect(all).not.toContain('Marrow Fen');
  expect(all).not.toContain('works the ferry crossing');
  expect(errors).toEqual([]);
});
