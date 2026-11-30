import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { openTab, openWindow } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// MX.2 (DESIGN §11a "What it knows: the page"): the dock says what it is
// looking at, and its request carries the open form's unsaved fields. The
// test-only fake model reads the request back (D350); no paid API.

const GM_KEY = 'e2e-gm-key-mx2-0123456789abcdef0002';
const shots = path.resolve(import.meta.dirname, '../docs/screens/MX.2');
let server: RunningServer;

test.afterEach(async () => {
  await server.stop();
});

test('an unsaved class field reaches the dock’s request', async ({ browser }) => {
  test.setTimeout(90_000);
  mkdirSync(shots, { recursive: true });
  server = await startBuiltServer({ GM_KEY, THE_SYSTEM_E2E_FAKE_AI: '1' });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  gm.on('pageerror', (e) => errors.push(e.message));
  gm.on('dialog', (d) => void d.accept());
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await gm.getByLabel('Campaign name').fill('Context');
  await gm.getByRole('button', { name: 'Create campaign' }).click();
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
  const saved = await gm.request.put(`${server.url}/api/gm/ai/key`, {
    headers: { 'x-gm-key': GM_KEY },
    data: { key: 'sk-ant-e2e-mx2-fake-0123456789abcdef' },
  });
  expect(saved.ok()).toBe(true);

  // Home: the line names the page only.
  await gm.getByTestId('claude-dock-tab').click();
  const looking = gm.getByTestId('claude-dock-looking');
  await expect(looking).toHaveText('Looking at: Home');

  // The class form: open Archer, type a description, do not save.
  const lib = gm.locator('section[aria-labelledby="origin-library"]');
  await openWindow(gm, 'origin-library');
  await expect(looking).toHaveText('Looking at: Library & settings');
  await lib
    .getByRole('list', { name: 'Library classes' })
    .getByRole('button', { name: /\[Archer\]/ })
    .click();
  await expect(lib.getByRole('heading', { name: 'Edit [Archer]' })).toBeVisible();
  await lib.getByLabel('Description (GM only for now)').fill('Tide-touched marksmen of the reef');
  await expect(looking).toHaveText(
    'Looking at: Library & settings · Classes · Class: Archer (unsaved changes)',
  );

  // Ask: the fake model reads back what the request carried.
  await gm.getByTestId('claude-dock-message').fill('Make the description shorter');
  await gm.getByRole('button', { name: 'Ask', exact: true }).click();
  const answer = gm.getByTestId('claude-dock-answer');
  await expect(answer).toContainText('Fake Claude received:');
  // MX.3: the answer's cost and the dock's line on the spend counter.
  await expect(gm.getByTestId('claude-dock-cost')).toHaveText(
    /^This answer: \$\d+\.\d+ · Dock: \$\d+\.\d+ · 1 call$/,
  );
  await expect(answer).toContainText('Record: Class id');
  await expect(answer).toContainText('- Description [unsaved]: Tide-touched marksmen of the reef');
  await expect(answer).toContainText('- Name: Archer');
  await expect(answer).toContainText('Make the description shorter');
  await gm.screenshot({ path: path.join(shots, 'looking-at-class-1366x768.png') });

  // Another tab: the form there is not what the GM is looking at.
  await openTab(gm, 'session');
  await expect(looking).toHaveText('Looking at: Session');
  // The class form was never saved.
  await openTab(gm, 'library');
  await expect(lib.getByLabel('Description (GM only for now)')).toHaveValue(
    'Tide-touched marksmen of the reef',
  );
  expect(errors).toEqual([]);
});

test('nothing the dock looks at or sends reaches a player screen (canary)', async ({ browser }) => {
  test.setTimeout(90_000);
  const SECRET = 'SECRET-MX2-UNSAVED-CANARY';
  server = await startBuiltServer({ GM_KEY, THE_SYSTEM_E2E_FAKE_AI: '1' });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  gm.on('dialog', (d) => void d.accept());
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await gm.getByLabel('Campaign name').fill('Canary');
  await gm.getByRole('button', { name: 'Create campaign' }).click();
  await gm.getByRole('button', { name: 'Load demo campaign' }).click();
  await expect(gm.getByTestId('demo-badge')).toBeVisible();
  // The badge comes with the HTTP reply; the demo's state arrives after it on
  // the socket and replaces the console (a campaign switch keeps nothing), so
  // wait for it before typing into a form.
  await expect(
    gm.getByRole('navigation', { name: 'View as' }).getByRole('button', { name: 'Jake' }),
  ).toBeVisible();
  const saved = await gm.request.put(`${server.url}/api/gm/ai/key`, {
    headers: { 'x-gm-key': GM_KEY },
    data: { key: 'sk-ant-e2e-mx2-fake-0123456789abcdef' },
  });
  expect(saved.ok()).toBe(true);

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const seen: string[] = [];
  phone.on('websocket', (ws) => ws.on('framereceived', (f) => seen.push(String(f.payload))));
  await phone.goto(`${server.url}/play/demo-jake`);
  await expect(phone.getByTestId('connection')).toHaveText('Connected');
  await expect(phone.getByTestId('status')).toBeVisible();

  // Review round 2: the demo's forms on hidden tabs (the Evolutions builder
  // with a ready character) are not what the GM is looking at on Home.
  await gm.getByTestId('claude-dock-tab').click();
  await expect(gm.getByTestId('claude-dock-looking')).toHaveText('Looking at: Home');
  const lib = gm.locator('section[aria-labelledby="origin-library"]');
  await openWindow(gm, 'origin-library');
  await expect(gm.getByTestId('claude-dock-looking')).toHaveText('Looking at: Library & settings');
  await lib.getByLabel('Class name').fill(`${SECRET} class`);
  await lib.getByLabel('Description (GM only for now)').fill(`${SECRET} description`);
  await expect(gm.getByTestId('claude-dock-looking')).toContainText(`Class: ${SECRET} class`);
  await gm.getByTestId('claude-dock-message').fill(`${SECRET} question`);
  await gm.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(gm.getByTestId('claude-dock-answer')).toContainText(`${SECRET} description`);

  expect(seen.length).toBeGreaterThan(0);
  const all = seen.join('\n') + (await phone.content());
  expect(all).not.toContain(SECRET);
  expect(all).not.toContain('Looking at');
});
