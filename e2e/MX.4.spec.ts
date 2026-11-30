import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { startBuiltServer, type RunningServer } from './helpers/server';
import { CANARY_ARCHER, gmCommand } from './helpers/gmCommand';

// MX.4 (DESIGN §11a "Chat"): ask and watch the answer stream in, an error
// with Retry, a new chat, rename, delete; restart the app and the threads are
// still there. The test-only fake model streams its read-back (D350); no paid
// API. Nothing from the chats reaches a player screen (canary).

const GM_KEY = 'e2e-gm-key-mx4-0123456789abcdef0004';
const AI_KEY = 'sk-ant-e2e-mx4-fake-0123456789abcdef';
const SECRET = 'SECRET-MX4-CHAT-CANARY';
const shots = path.resolve(import.meta.dirname, '../docs/screens/MX.4');
let server: RunningServer | null = null;
let dataDir = '';

test.afterEach(async () => {
  await server?.stop();
  server = null;
  rmSync(dataDir, { recursive: true, force: true });
});

test('dock chat: streamed answers, threads, Retry, kept across a restart', async ({ browser }) => {
  test.setTimeout(120_000);
  mkdirSync(shots, { recursive: true });
  dataDir = mkdtempSync(path.join(tmpdir(), 'the-system-e2e-mx4-'));
  const env = { GM_KEY, THE_SYSTEM_E2E_FAKE_AI: '1' };
  server = await startBuiltServer(env, { dataDir });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  gm.on('pageerror', (e) => errors.push(e.message));
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await gm.getByLabel('Campaign name').fill('Saltreach');
  await gm.getByRole('button', { name: 'Create campaign' }).click();
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
  const saved = await gm.request.put(`${server.url}/api/gm/ai/key`, {
    headers: { 'x-gm-key': GM_KEY },
    data: { key: AI_KEY },
  });
  expect(saved.ok()).toBe(true);

  // A player's phone listens for anything from the chats.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const seen: string[] = [];
  phone.on('websocket', (ws) => ws.on('framereceived', (f) => seen.push(String(f.payload))));
  await gmCommand(gm, GM_KEY, CANARY_ARCHER);
  await phone.goto(`${server.url}/play/jake`);
  await expect(phone.getByTestId('connection')).toHaveText('Connected');

  await gm.getByTestId('claude-dock-tab').click();
  const dock = gm.getByTestId('claude-dock');
  const thread = dock.getByTestId('claude-dock-thread');
  await expect(thread).toHaveValue('');

  // Ask: the answer streams in, piece by piece, then stays.
  await dock.getByTestId('claude-dock-message').fill(`Name three bandits ${SECRET}`);
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  const streaming = dock.getByTestId('claude-dock-streaming');
  await expect(streaming).toBeVisible();
  await expect(dock.getByText('Claude is writing…')).toBeVisible();
  const partial = (await streaming.textContent()) ?? '';
  const answer = dock.getByTestId('claude-dock-answer');
  await expect(answer).toContainText(`Name three bandits ${SECRET}`);
  expect(partial.length).toBeLessThan(((await answer.textContent()) ?? '').length);
  await expect(dock.getByTestId('claude-dock-cost')).toHaveText(
    /^This answer: \$\d+\.\d+ · Dock: \$\d+\.\d+ · 1 call$/,
  );
  await expect(thread.locator('option:checked')).toHaveText(`Name three bandits ${SECRET} (1)`);
  await gm.screenshot({ path: path.join(shots, 'chat-answer-1366x768.png') });

  // D363: Stop an answer part-way: the question and what came in are kept,
  // marked stopped (in the dock at once, and on the server).
  await dock.getByTestId('claude-dock-message').fill('Stop me part-way');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(streaming).toBeVisible();
  await dock.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(dock.getByText('Stopped before the end.')).toBeVisible();
  await expect
    .poll(async () => {
      const r = await gm.request.get(`${server!.url}/api/gm/ai/dock/threads`, {
        headers: { 'x-gm-key': GM_KEY },
      });
      return ((await r.json()) as { threads: { messages: number }[] }).threads[0]?.messages;
    })
    .toBe(4);
  // Closing and opening the dock shows it from the server.
  await gm.keyboard.press('Escape');
  await expect(dock).toBeHidden();
  await gm.getByTestId('claude-dock-tab').click();
  await expect(thread.locator('option:checked')).toHaveText(`Name three bandits ${SECRET} (2)`);
  await expect(dock.getByText('Stop me part-way')).toBeVisible();
  await expect(dock.getByText('Stopped before the end.')).toBeVisible();
  await gm.screenshot({ path: path.join(shots, 'chat-stopped-1366x768.png') });

  // New chat: an empty log; an answer that fails shows Retry and keeps nothing.
  await dock.getByRole('button', { name: 'New chat' }).click();
  await expect(dock.getByText('Ask about this page or the campaign.')).toBeVisible();
  await dock.getByTestId('claude-dock-message').fill('FAIL ONCE loot for the reef');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  const error = dock.getByTestId('claude-dock-error');
  await expect(error).toContainText('Fake network trouble: try again');
  await gm.screenshot({ path: path.join(shots, 'chat-error-retry-1366x768.png') });
  await error.getByRole('button', { name: 'Retry' }).click();
  await expect(answer).toContainText('FAIL ONCE loot for the reef');
  await expect(error).toBeHidden();

  // Rename it.
  await dock.getByRole('button', { name: 'Rename' }).click();
  await dock.getByLabel('Chat name').fill('Reef loot');
  await dock.getByRole('button', { name: 'Save name' }).click();
  await expect(thread.locator('option:checked')).toHaveText('Reef loot (1)');

  // A third chat, deleted again.
  await dock.getByRole('button', { name: 'New chat' }).click();
  await expect(thread.locator('option')).toHaveCount(3);
  await dock.getByRole('button', { name: 'Delete' }).click();
  await dock.getByRole('button', { name: 'Delete chat' }).click();
  await expect(thread.locator('option')).toHaveCount(2);

  // Restart the app on the same data: the threads are still there.
  await server.stop();
  server = await startBuiltServer(env, { dataDir });
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
  const status = (await (
    await gm.request.get(`${server.url}/api/gm/ai`, { headers: { 'x-gm-key': GM_KEY } })
  ).json()) as { hasKey: boolean };
  if (!status.hasKey) {
    await gm.request.put(`${server.url}/api/gm/ai/key`, {
      headers: { 'x-gm-key': GM_KEY },
      data: { key: AI_KEY },
    });
  }
  if (!(await gm.getByTestId('claude-dock').isVisible())) {
    await gm.getByTestId('claude-dock-tab').click();
  }
  await expect(thread.locator('option')).toHaveText([
    'Reef loot (1)',
    `Name three bandits ${SECRET} (2)`,
  ]);
  await expect(answer).toContainText('FAIL ONCE loot for the reef');
  await thread.selectOption({ label: `Name three bandits ${SECRET} (2)` });
  const log = dock.getByTestId('claude-dock-log');
  await expect(log).toContainText(`Name three bandits ${SECRET}`);
  await expect(log).toContainText('Stopped before the end.');
  await gm.screenshot({ path: path.join(shots, 'chat-after-restart-1366x768.png') });

  // Canary: nothing from the chats in any player frame or page.
  expect(seen.length).toBeGreaterThan(0);
  const all = seen.join('\n') + (await phone.content());
  expect(all).not.toContain(SECRET);
  expect(all).not.toContain('bandits');
  expect(errors).toEqual([]);
});
