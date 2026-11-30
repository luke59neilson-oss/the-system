import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { openTab } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// QF.80 (sweep C, UX; DESIGN §11a, D355): the dock has its own line on the
// shared spend counter, and co-DM settings shows it, not only the newest
// answer. The test-only fake model answers "what level is the party?".

const GM_KEY = 'e2e-gm-key-qf80-0123456789abcdef0080';
const AI_KEY = 'sk-ant-e2e-qf80-fake-0123456789abcdef';
const shots = path.resolve(import.meta.dirname, '../docs/screens/QF.80');
let server: RunningServer | null = null;

test.afterEach(async () => {
  await server?.stop();
  server = null;
});

test("co-DM settings shows the dock's line on the spend counter", async ({ browser }) => {
  test.setTimeout(120_000);
  mkdirSync(shots, { recursive: true });
  server = await startBuiltServer({ GM_KEY, THE_SYSTEM_E2E_FAKE_AI: '1' });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  gm.on('pageerror', (e) => errors.push(e.message));
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await gm.getByLabel('Campaign name').fill('Reefhold');
  await gm.getByRole('button', { name: 'Create campaign' }).click();
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
  const saved = await gm.request.put(`${server.url}/api/gm/ai/key`, {
    headers: { 'x-gm-key': GM_KEY },
    data: { key: AI_KEY },
  });
  expect(saved.ok()).toBe(true);

  // Before any dock call, settings shows the dock's line at zero.
  await openTab(gm, 'home');
  await openTab(gm, 'library');
  const win = gm.locator('section[aria-labelledby="codm-settings"]');
  await expect(win.getByTestId('codm-dock-spend')).toHaveText('Dock: $0.000 · 0 calls');

  // Ask the dock once.
  await gm.getByTestId('claude-dock-tab').click();
  const dock = gm.getByTestId('claude-dock');
  await dock.getByTestId('claude-dock-message').fill('what level is the party?');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByTestId('claude-dock-answer')).toHaveText('They are level 4.');
  // Review round 1: settings stayed open beside the dock and rereads at once.
  await expect(win.getByTestId('codm-dock-spend')).toHaveText(/^Dock: \$\d+\.\d+ · 1 call$/);
  await gm.getByTestId('claude-dock-tab').click();
  await expect(dock).toBeHidden();

  // Settings, opened again, reads the dock's line from the shared counter.
  await openTab(gm, 'home');
  await openTab(gm, 'library');
  await win.scrollIntoViewIfNeeded();
  await expect(win.getByTestId('codm-spend')).toHaveText(/^This session: \$\d+\.\d+ · 1 call$/);
  await expect(win.getByTestId('codm-dock-spend')).toHaveText(/^Dock: \$\d+\.\d+ · 1 call$/);
  await win.screenshot({ path: path.join(shots, 'codm-settings-dock-line-1366x768.png') });
  expect(errors).toEqual([]);
});
