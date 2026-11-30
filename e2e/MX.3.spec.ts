import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { openWindow } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// MX.3 (DESIGN §11a "Voice and style"): the GM drafts the note from the
// campaign, edits and saves it, and the dock's next request leads with it.
// The test-only fake model answers (D350); no paid API.

const GM_KEY = 'e2e-gm-key-mx3-0123456789abcdef0003';
const shots = path.resolve(import.meta.dirname, '../docs/screens/MX.3');
let server: RunningServer;

test.afterEach(async () => {
  await server.stop();
});

test('the Voice and style note: draft from the campaign, edit, save, kept on reload', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  mkdirSync(shots, { recursive: true });
  server = await startBuiltServer({ GM_KEY, THE_SYSTEM_E2E_FAKE_AI: '1' });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  gm.on('pageerror', (e) => errors.push(e.message));
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await gm.getByLabel('Campaign name').fill('Saltreach');
  await gm.getByRole('button', { name: 'Create campaign' }).click();
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
  const saved = await gm.request.put(`${server.url}/api/gm/ai/key`, {
    headers: { 'x-gm-key': GM_KEY },
    data: { key: 'sk-ant-e2e-mx3-fake-0123456789abcdef' },
  });
  expect(saved.ok()).toBe(true);

  await openWindow(gm, 'dock-voice');
  const win = gm.locator('section[aria-labelledby="dock-voice"]');
  const note = win.getByLabel('Voice and style note');
  await expect(note).toBeEnabled();
  await expect(note).toHaveValue('');
  await expect(win.getByRole('button', { name: 'Save' })).toBeDisabled();

  await win.getByRole('button', { name: 'Draft from the campaign' }).click();
  await expect(note).toHaveValue('Fake voice for Saltreach: terse, salt-worn, no modern slang.');
  await expect(win.getByText('Draft ready: edit it, then Save')).toBeVisible();
  await expect(win.getByText('Unsaved changes')).toBeVisible();
  await note.fill('Terse and salt-worn. Names are short and Norse-ish. No modern slang.');
  await win.getByRole('button', { name: 'Save' }).click();
  await expect(win.getByText('Voice and style saved')).toBeVisible();
  await win.scrollIntoViewIfNeeded();
  await gm.screenshot({ path: path.join(shots, 'voice-and-style-1366x768.png') });

  await gm.reload();
  await openWindow(gm, 'dock-voice');
  await expect(note).toHaveValue(
    'Terse and salt-worn. Names are short and Norse-ish. No modern slang.',
  );
  expect(errors).toEqual([]);
});
