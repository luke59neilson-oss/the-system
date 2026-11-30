import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { openWindow } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// QF.79 (sweep C, UX; DESIGN §11a "ready to paste"): a field draft that comes
// back with Markdown goes into the form as plain text. The test-only fake
// model answers "MARKDOWN" with a heading, bold, a list and inline code.

const GM_KEY = 'e2e-gm-key-qf79-0123456789abcdef0079';
const AI_KEY = 'sk-ant-e2e-qf79-fake-0123456789abcdef';
const shots = path.resolve(import.meta.dirname, '../docs/screens/QF.79');
let server: RunningServer | null = null;

test.afterEach(async () => {
  await server?.stop();
  server = null;
});

test('Insert puts a Markdown draft into a field as plain text', async ({ browser }) => {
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

  const lib = gm.locator('section[aria-labelledby="origin-library"]');
  await openWindow(gm, 'origin-library');
  await lib
    .getByRole('list', { name: 'Library classes' })
    .getByRole('button', { name: /\[Archer\]/ })
    .click();
  await expect(lib.getByRole('heading', { name: 'Edit [Archer]' })).toBeVisible();
  await gm.getByTestId('claude-dock-tab').click();
  const dock = gm.getByTestId('claude-dock');
  await expect(dock.getByTestId('claude-dock-looking')).toContainText('Class: Archer');
  await dock.getByTestId('claude-dock-message').fill('MARKDOWN: write a description');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await dock.getByRole('button', { name: 'Insert into Description' }).click();
  await expect(lib.getByLabel('Description (GM only for now)')).toHaveValue(
    'Tide archers\n\nReef archers loose arrows with the tide:\n\n• patient\n• wet',
  );
  await gm.screenshot({ path: path.join(shots, 'plain-text-insert-1366x768.png') });
  expect(errors).toEqual([]);
});
