import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from './helpers/test';
import { openTab } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';

// MX.1 (DESIGN §11a): the Claude dock's shell. A right-edge tab on every page
// of an open campaign; Ctrl+K; docked (the page narrows) or floating (drag the
// header; drag back to the right edge to dock); Esc collapses; the spot
// survives a reload; the no-key message; never on the Campaigns home or a
// player's screen.

const GM_KEY = 'e2e-gm-key-mx1-0123456789abcdef0001';
const shots = path.resolve(import.meta.dirname, '../docs/screens/MX.1');
let server: RunningServer;

test.afterEach(async () => {
  await server.stop();
});

async function openConsole(gm: Page) {
  gm.on('dialog', (d) => void d.accept());
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await gm.getByLabel('Campaign name').fill('Dock');
  await gm.getByRole('button', { name: 'Create campaign' }).click();
  await gm.getByRole('button', { name: 'Load demo campaign' }).click();
  await expect(gm.getByTestId('demo-badge')).toBeVisible();
  await expect(
    gm.getByRole('navigation', { name: 'View as' }).getByRole('button', { name: 'Jake' }),
  ).toBeVisible();
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
}

const dock = (gm: Page) => gm.getByTestId('claude-dock');
const tab = (gm: Page) => gm.getByTestId('claude-dock-tab');

/** The right edge of the console's content, in px. */
const pageRight = (gm: Page) =>
  gm.locator('main.gm').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return (
      r.right - parseFloat(el.ownerDocument.defaultView?.getComputedStyle(el).paddingRight ?? '0')
    );
  });

async function dragHeader(gm: Page, toX: number, toY: number) {
  const h = await gm.getByTestId('claude-dock-header').boundingBox();
  if (!h) throw new Error('no dock header');
  await gm.mouse.move(h.x + 60, h.y + h.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(h.x + 80, h.y + h.height / 2, { steps: 3 });
  await gm.mouse.move(toX, toY, { steps: 8 });
  await gm.mouse.up();
}

test('the dock opens on every console page, floats, docks and keeps its spot', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  mkdirSync(shots, { recursive: true });
  server = await startBuiltServer({ GM_KEY });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  gm.on('pageerror', (e) => errors.push(e.message));
  await openConsole(gm);

  // Home: the tab is there, collapsed; clicking it docks the dock and the page narrows.
  await expect(tab(gm)).toBeVisible();
  await expect(dock(gm)).toHaveCount(0);
  const before = await pageRight(gm);
  await tab(gm).click();
  await expect(dock(gm)).toBeVisible();
  await expect(dock(gm)).toHaveAttribute('data-mode', 'docked');
  const box = await dock(gm).boundingBox();
  expect(box?.width).toBe(380);
  expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(1366);
  expect(await pageRight(gm)).toBeLessThanOrEqual(1366 - 380);
  expect(await pageRight(gm)).toBeLessThan(before);
  // No key yet: it says what it needs.
  await expect(gm.getByTestId('claude-dock-nokey')).toContainText('Anthropic API key');
  await gm.screenshot({ path: path.join(shots, 'docked-home-1366x768.png') });

  // Esc collapses and gives focus back to the tab.
  await dock(gm).focus();
  await gm.keyboard.press('Escape');
  await expect(dock(gm)).toHaveCount(0);
  await expect(tab(gm)).toBeFocused();

  // MX.1 review: Esc collapses it from anywhere on the page, not only from
  // inside the dock.
  await tab(gm).click();
  await expect(dock(gm)).toBeVisible();
  await gm.locator('body').click({ position: { x: 5, y: 300 } });
  await gm.keyboard.press('Escape');
  await expect(dock(gm)).toHaveCount(0);

  // Ctrl+K on each tab.
  for (const t of ['session', 'progression', 'evolutions', 'library'] as const) {
    await openTab(gm, t);
    await gm.keyboard.press('Control+k');
    await expect(dock(gm)).toBeVisible();
    await gm.keyboard.press('Control+k');
    await expect(dock(gm)).toHaveCount(0);
  }

  // A library form: half-typed text survives opening the dock beside it.
  await openTab(gm, 'library');
  const library = gm.locator('[data-window="origin-library"]');
  await library.getByRole('button', { name: 'New class' }).click();
  const name = library.getByLabel('Class name');
  await name.fill('Ember Warden');
  await name.press('Control+k');
  await expect(dock(gm)).toBeVisible();
  await expect(name).toHaveValue('Ember Warden');

  // The no-key link opens co-DM settings.
  await gm.getByRole('button', { name: 'Open co-DM settings' }).click();
  await expect(gm.locator('[data-window="codm-settings"]')).toBeVisible();

  // Drag the header: it floats where it was dropped.
  await dragHeader(gm, 420, 200);
  await expect(dock(gm)).toHaveAttribute('data-mode', 'floating');
  const floated = await dock(gm).boundingBox();
  expect(floated?.x).toBeLessThan(700);
  expect(floated?.y).toBeLessThan(400);
  // Floating, the page is not narrowed.
  expect(await pageRight(gm)).toBeGreaterThan(1366 - 380);
  await name.scrollIntoViewIfNeeded();
  await gm.screenshot({ path: path.join(shots, 'floating-library-1366x768.png') });

  // Arrow keys on the header move it too.
  await gm.getByTestId('claude-dock-header').focus();
  await gm.keyboard.press('ArrowRight');
  const nudged = await dock(gm).boundingBox();
  expect(Math.round((nudged?.x ?? 0) - (floated?.x ?? 0))).toBe(20);

  // A reload keeps it open, floating, in the same spot.
  await gm.reload();
  await expect(gm.getByTestId('connection')).toHaveText('Connected');
  await expect(dock(gm)).toHaveAttribute('data-mode', 'floating');
  const restored = await dock(gm).boundingBox();
  expect(restored).toEqual(nudged);

  // Drag it back to the right edge: docked again.
  await dragHeader(gm, 1360, 300);
  await expect(dock(gm)).toHaveAttribute('data-mode', 'docked');
  expect(await pageRight(gm)).toBeLessThanOrEqual(1366 - 300);

  // A smaller window pulls a floating spot back on screen.
  await gm.getByRole('button', { name: 'Float', exact: true }).click();
  await expect(dock(gm)).toHaveAttribute('data-mode', 'floating');
  await dragHeader(gm, 900, 500);
  await gm.setViewportSize({ width: 1024, height: 600 });
  const pulled = await dock(gm).boundingBox();
  expect((pulled?.x ?? 0) + (pulled?.width ?? 0)).toBeLessThanOrEqual(1024);
  expect((pulled?.y ?? 0) + (pulled?.height ?? 0)).toBeLessThanOrEqual(600);
  await gm.setViewportSize({ width: 1366, height: 768 });
  await gm.getByRole('button', { name: 'Dock', exact: true }).click();
  await expect(dock(gm)).toHaveAttribute('data-mode', 'docked');
  await openTab(gm, 'home');
  await gm.screenshot({ path: path.join(shots, 'docked-1366x768.png') });

  // Keyboard reachable: Tab lands on the dock's tab button.
  await gm.getByRole('button', { name: 'Collapse Claude' }).click();
  await expect(dock(gm)).toHaveCount(0);
  let reached = false;
  for (let i = 0; i < 400 && !reached; i++) {
    await gm.keyboard.press('Tab');
    reached = await tab(gm).evaluate((el) => el === el.ownerDocument.activeElement);
  }
  expect(reached).toBe(true);
  await gm.keyboard.press('Enter');
  await expect(dock(gm)).toBeVisible();
  expect(errors).toEqual([]);
});

test('the shortcut is editable in co-DM settings', async ({ browser }) => {
  server = await startBuiltServer({ GM_KEY });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await openConsole(gm);
  await openTab(gm, 'library');
  const box = gm.getByTestId('dock-shortcut');
  await expect(box).toHaveValue('Ctrl+K');
  await box.focus();
  // MX.1 review: copy, paste and the like are refused.
  await gm.keyboard.press('Control+c');
  await expect(box).toHaveValue('Ctrl+K');
  await expect(gm.locator('.dock-shortcut')).toContainText('pick another');
  await gm.keyboard.press('Control+Shift+L');
  await expect(box).toHaveValue('Ctrl+Shift+L');
  // Setting it did not open the dock.
  await expect(dock(gm)).toHaveCount(0);
  await gm.locator('body').click({ position: { x: 5, y: 5 } });
  await gm.keyboard.press('Control+k');
  await expect(dock(gm)).toHaveCount(0);
  await gm.keyboard.press('Control+Shift+L');
  await expect(dock(gm)).toBeVisible();
  await gm.reload();
  await openTab(gm, 'library');
  await expect(gm.getByTestId('dock-shortcut')).toHaveValue('Ctrl+Shift+L');
  await gm.getByRole('button', { name: 'Reset to Ctrl+K' }).click();
  await expect(gm.getByTestId('dock-shortcut')).toHaveValue('Ctrl+K');
});

test('no dock on the Campaigns home', async ({ browser }) => {
  server = await startBuiltServer({ GM_KEY }, { home: true });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await gm.goto(`${server.url}/gm#key=${GM_KEY}`);
  await expect(gm.getByRole('heading', { name: 'Campaigns', exact: true })).toBeVisible();
  await expect(gm.getByText('No campaigns yet. Start one below.')).toBeVisible();
  await expect(tab(gm)).toHaveCount(0);
  await gm.keyboard.press('Control+k');
  await expect(dock(gm)).toHaveCount(0);
});

test('nothing of the dock reaches a player screen (canary)', async ({ browser }) => {
  server = await startBuiltServer({ GM_KEY });
  const gm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await openConsole(gm);
  await gm.keyboard.press('Control+k');
  await expect(dock(gm)).toBeVisible();

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const seen: string[] = [];
  const scripts: string[] = [];
  phone.on('websocket', (ws) => ws.on('framereceived', (f) => seen.push(String(f.payload))));
  phone.on('request', (r) => scripts.push(r.url()));
  await phone.goto(`${server.url}/play/demo-jake`);
  await expect(phone.getByTestId('connection')).toHaveText('Connected');
  await expect(phone.getByTestId('status')).toBeVisible();
  await phone.keyboard.press('Control+k');
  await expect(phone.getByTestId('claude-dock-tab')).toHaveCount(0);
  await expect(phone.getByTestId('claude-dock')).toHaveCount(0);
  await gm.screenshot({ path: path.join(shots, 'docked-demo-1366x768.png') });
  expect(seen.length).toBeGreaterThan(0);
  // The dock's own code chunk is never fetched by a player's screen.
  expect(scripts.some((u) => /ClaudeDock/.test(u))).toBe(false);
  const all = seen.join('\n') + (await phone.content());
  for (const secret of [GM_KEY, 'claude-dock', 'the-system.gm.dock']) {
    expect(all).not.toContain(secret);
  }
});
