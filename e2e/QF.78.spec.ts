import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { openWindow } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// QF.78 (sweep C, UX; DESIGN §11a "a draft that fits a field"): a plain
// answer to a plain question ("what level is the party?") offers no Insert;
// a request for a description on the same form does. The test-only fake
// model answers the level question with "They are level 4." and "DESCRIBE"
// with a one-field draft.

const GM_KEY = 'e2e-gm-key-qf78-0123456789abcdef0078';
const AI_KEY = 'sk-ant-e2e-qf78-fake-0123456789abcdef';
const shots = path.resolve(import.meta.dirname, '../docs/screens/QF.78');
let server: RunningServer | null = null;

test.afterEach(async () => {
  await server?.stop();
  server = null;
});

test('Insert is offered only for a draft that fits a field', async ({ browser }) => {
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

  // A plain question: the answer shows, with no Insert under it.
  await dock.getByTestId('claude-dock-message').fill('what level is the party?');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByTestId('claude-dock-answer')).toHaveText('They are level 4.');
  await expect(dock.getByRole('button', { name: /^Insert into/ })).toHaveCount(0);
  await expect(dock.getByTestId('claude-dock-draft')).toHaveCount(0);
  await gm.screenshot({ path: path.join(shots, 'plain-answer-no-insert-1366x768.png') });

  // Asking for text for a field: Insert is offered.
  await dock.getByTestId('claude-dock-message').fill('DESCRIBE this class for the reef');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByRole('button', { name: 'Insert into Description' })).toBeVisible();
  expect(errors).toEqual([]);
});
