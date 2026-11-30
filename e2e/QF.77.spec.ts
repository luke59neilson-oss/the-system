import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { openWindow } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// QF.77 (sweep C, UX): a Fill answer whose list can no longer apply (the dock
// collapsed and reopened) still shows its proposed values, read-only, rather
// than only "Proposed changes for this form:". The test-only fake model
// answers "FILL NPC" with a fill block.

const GM_KEY = 'e2e-gm-key-qf77-0123456789abcdef0077';
const AI_KEY = 'sk-ant-e2e-qf77-fake-0123456789abcdef';
const shots = path.resolve(import.meta.dirname, '../docs/screens/QF.77');
let server: RunningServer | null = null;

test.afterEach(async () => {
  await server?.stop();
  server = null;
});

test('a reopened Fill answer still shows its proposed values', async ({ browser }) => {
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

  await gm.getByTestId('claude-dock-tab').click();
  const dock = gm.getByTestId('claude-dock');
  await openWindow(gm, 'bestiary');
  const form = gm
    .locator('section[aria-labelledby="bestiary"]')
    .locator('form[aria-labelledby="bestiary-form"]');
  await form.getByLabel('Grade').selectOption('F');
  await form.getByLabel('Notes (GM only)').fill('Keep this note');
  await expect(dock.getByTestId('claude-dock-looking')).toContainText('Bestiary');
  await dock.getByTestId('claude-dock-message').fill('FILL NPC: a river bandit');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByRole('list', { name: 'Proposed changes' })).toBeVisible();
  // Live list: no read-only copy alongside it.
  await expect(dock.getByTestId('claude-dock-fill-readonly')).toHaveCount(0);

  // Collapse the dock and open it again: the list cannot apply any more, but
  // the values are still readable.
  await gm.getByTestId('claude-dock-tab').click();
  await expect(dock).toBeHidden();
  await gm.getByTestId('claude-dock-tab').click();
  const values = dock.getByRole('list', { name: 'Proposed values' });
  await expect(values).toBeVisible();
  await expect(values).toContainText('Marrow Fen');
  await expect(values).toContainText('Hooded bandit');
  await expect(values).toContainText('A bandit of the river crossing, quick with a hooked knife.');
  await expect(values).toContainText('7');
  await expect(dock.getByTestId('claude-dock-fill-readonly')).toContainText(
    'Shown only: ask again on the form to fill it.',
  );
  await expect(dock.getByTestId('claude-dock-fill-readonly')).toHaveCount(1);
  await expect(dock.getByRole('list', { name: 'Proposed changes' })).toHaveCount(0);
  await expect(dock.getByRole('button', { name: /^Apply/ })).toHaveCount(0);
  await values.scrollIntoViewIfNeeded();
  await gm.screenshot({ path: path.join(shots, 'reopened-fill-readonly-1366x768.png') });
  expect(errors).toEqual([]);
});
