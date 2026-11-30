import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/test';
import { openWindow } from './helpers/gmTabs';
import { startBuiltServer, type RunningServer } from './helpers/server';
import { CANARY_ARCHER, gmCommand } from './helpers/gmCommand';

// MX.5 (DESIGN §11a "Insert" and "Fill this form", D364, D365): Insert a
// drafted description into the class form, Undo, Insert again, Save; fill a
// whole NPC form, untick one field, Apply, Save. The dock never saves. The
// test-only fake model answers "DESCRIBE" with a one-field draft and
// "FILL NPC" with a fill block. Nothing reaches a player screen (canary).

const GM_KEY = 'e2e-gm-key-mx5-0123456789abcdef0005';
const AI_KEY = 'sk-ant-e2e-mx5-fake-0123456789abcdef';
const DRAFT = 'Reef archers who loose arrows with the tide at their backs.';
const shots = path.resolve(import.meta.dirname, '../docs/screens/MX.5');
let server: RunningServer | null = null;

test.afterEach(async () => {
  await server?.stop();
  server = null;
});

test('Insert into a field and Fill a form, with Undo; Save stays the GM’s', async ({ browser }) => {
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

  // A player's phone listens for anything the dock writes.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const seen: string[] = [];
  phone.on('websocket', (ws) => ws.on('framereceived', (f) => seen.push(String(f.payload))));
  await gmCommand(gm, GM_KEY, CANARY_ARCHER);
  await phone.goto(`${server.url}/play/jake`);
  await expect(phone.getByTestId('connection')).toHaveText('Connected');

  // The class form: open Archer.
  const lib = gm.locator('section[aria-labelledby="origin-library"]');
  await openWindow(gm, 'origin-library');
  await lib
    .getByRole('list', { name: 'Library classes' })
    .getByRole('button', { name: /\[Archer\]/ })
    .click();
  await expect(lib.getByRole('heading', { name: 'Edit [Archer]' })).toBeVisible();
  const description = lib.getByLabel('Description (GM only for now)');
  const original = await description.inputValue();
  await gm.getByTestId('claude-dock-tab').click();
  const dock = gm.getByTestId('claude-dock');
  await expect(dock.getByTestId('claude-dock-looking')).toContainText('Class: Archer');

  // Ask for a description: Insert into Description is offered.
  await dock.getByTestId('claude-dock-message').fill('DESCRIBE this class for the reef');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByTestId('claude-dock-answer')).toHaveText(DRAFT);
  const insert = dock.getByRole('button', { name: 'Insert into Description' });
  await expect(insert).toBeVisible();
  await gm.screenshot({ path: path.join(shots, 'insert-offer-1366x768.png') });
  await insert.click();
  await expect(description).toHaveValue(DRAFT);
  await expect(dock.getByTestId('claude-dock-draft')).toContainText('Not saved yet');
  // Nothing was saved: the form still has unsaved changes.
  await expect(lib.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  // Undo puts the field back; Insert again; the GM saves.
  await dock.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(description).toHaveValue(original);
  await insert.click();
  await expect(description).toHaveValue(DRAFT);
  await lib.getByRole('button', { name: 'Save changes' }).click();
  await expect(lib.getByRole('status')).toContainText('[Archer] saved');
  await lib
    .getByRole('list', { name: 'Library classes' })
    .getByRole('button', { name: /\[Archer\]/ })
    .click();
  await expect(description).toHaveValue(DRAFT);

  // The NPC form: a new entry, its grade picked by the GM; Fill the rest.
  const win = gm.locator('section[aria-labelledby="bestiary"]');
  await openWindow(gm, 'bestiary');
  const form = win.locator('form[aria-labelledby="bestiary-form"]');
  await form.getByLabel('Grade').selectOption('F');
  await form.getByLabel('Notes (GM only)').fill('Keep this note');
  await expect(dock.getByTestId('claude-dock-looking')).toContainText('Bestiary');
  await dock.getByTestId('claude-dock-message').fill('FILL NPC: a river bandit');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  const changes = dock.getByRole('list', { name: 'Proposed changes' });
  await expect(changes.getByRole('listitem')).toHaveCount(5);
  await expect(changes).toContainText('Before: Keep this note');
  await expect(changes).toContainText('After: Owes the ferryman');
  await expect(dock.getByTestId('claude-dock-answer')).toHaveText(
    'Here is a river bandit for this form.',
  );
  // Untick the GM notes: Apply leaves that field alone.
  await changes.getByLabel('GM notes').uncheck();
  // Review round 1 (M3): with the list scrolled to its top, Apply is still
  // on screen (pinned under the list), so nothing here scrolls it into view.
  await dock.getByText('Fill this form').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const apply = dock.getByRole('button', { name: 'Apply 4 fields' });
  await expect(apply).toBeInViewport({ ratio: 1 });
  await expect(dock.getByText('Fill this form')).toBeInViewport();
  await gm.screenshot({ path: path.join(shots, 'fill-before-after-1366x768.png') });
  await apply.click();
  await expect(form.getByLabel('Name (GM only)')).toHaveValue('Marrow Fen');
  await expect(form.getByLabel('Label players see (blank: the name)')).toHaveValue('Hooded bandit');
  await expect(form.getByLabel('Level')).toHaveValue('7');
  await expect(form.getByLabel(/^Identify text/)).toHaveValue(
    'A bandit of the river crossing, quick with a hooked knife.',
  );
  await expect(form.getByLabel('Notes (GM only)')).toHaveValue('Keep this note');
  // Undo all, then Apply again, then the GM saves.
  await dock.getByRole('button', { name: 'Undo all' }).click();
  await expect(form.getByLabel('Name (GM only)')).toHaveValue('');
  await expect(form.getByLabel('Level')).toHaveValue('');
  await changes.getByLabel('GM notes').uncheck();
  await dock.getByRole('button', { name: 'Apply 4 fields' }).click();
  await expect(form.getByLabel('Name (GM only)')).toHaveValue('Marrow Fen');
  await expect(win.getByRole('list', { name: 'Bestiary entries' })).toHaveCount(0);
  await form.getByRole('button', { name: 'Add entry' }).click();
  await expect(win.getByRole('status')).toHaveText('Marrow Fen added to the bestiary');
  const list = win.getByRole('list', { name: 'Bestiary entries' });
  await expect(list).toContainText('Marrow Fen');
  await list.getByRole('button', { name: /Marrow Fen/ }).click();
  await expect(form.getByLabel('Notes (GM only)')).toHaveValue('Keep this note');
  await expect(form.getByLabel('Level')).toHaveValue('7');

  // MX.A review (D382): the item form takes a draft too (never saved by the dock).
  const items = gm.locator('section[aria-labelledby="item-library"]');
  await openWindow(gm, 'item-library');
  await items.getByLabel(/^Description/).click();
  await expect(dock.getByTestId('claude-dock-looking')).toContainText('Item');
  await dock.getByTestId('claude-dock-message').fill('DESCRIBE this item for the reef');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await dock.getByRole('button', { name: 'Insert into Description' }).click();
  await expect(items.getByLabel(/^Description/)).toHaveValue(DRAFT);

  // Canary: nothing the dock wrote reached a player before it was shared.
  expect(seen.length).toBeGreaterThan(0);
  const all = seen.join('\n') + (await phone.content());
  expect(all).not.toContain('Owes the ferryman');
  expect(all).not.toContain('Reef archers who loose');
  expect(errors).toEqual([]);
});

test('An answer stays with its record: no offer on another, Undo there says so (D366)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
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
  const classes = lib.getByRole('list', { name: 'Library classes' });
  const description = lib.getByLabel('Description (GM only for now)');
  await classes.getByRole('button', { name: /\[Archer\]/ }).click();
  await expect(lib.getByRole('heading', { name: 'Edit [Archer]' })).toBeVisible();
  const archerBefore = await description.inputValue();
  await gm.getByTestId('claude-dock-tab').click();
  const dock = gm.getByTestId('claude-dock');
  // Ask about Archer, and open Caster while the answer is still coming in
  // (review round 2, D368): the answer stays with Archer.
  await dock.getByTestId('claude-dock-message').fill('DESCRIBE this class for the reef');
  await dock.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dock.getByText('Claude is writing…')).toBeVisible();
  await classes.getByRole('button', { name: /\[Caster\]/ }).click();
  await expect(lib.getByRole('heading', { name: 'Edit [Caster]' })).toBeVisible();
  const casterBefore = await description.inputValue();
  await expect(dock.getByTestId('claude-dock-answer')).toHaveText(DRAFT);
  await expect(dock.getByTestId('claude-dock-draft-moved')).toBeVisible();
  const insert = dock.getByRole('button', { name: 'Insert into Description' });
  await expect(insert).toHaveCount(0);

  // Back on Archer: Insert is offered again and goes into Archer.
  await classes.getByRole('button', { name: /\[Archer\]/ }).click();
  await expect(lib.getByRole('heading', { name: 'Edit [Archer]' })).toBeVisible();
  await insert.click();
  await expect(description).toHaveValue(DRAFT);

  // Undo while on Caster: nothing changes there, the undo is kept and says so.
  // (Leaving Archer with unsaved changes takes a second click to discard.)
  await classes.getByRole('button', { name: /\[Caster\]/ }).click();
  await expect(lib.getByRole('alert')).toContainText('unsaved changes');
  await classes.getByRole('button', { name: /\[Caster\]/ }).click();
  await expect(lib.getByRole('heading', { name: 'Edit [Caster]' })).toBeVisible();
  await dock.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(dock.getByRole('alert')).toHaveText('Open that form again to undo');
  await expect(description).toHaveValue(casterBefore);
  expect(casterBefore).not.toBe(DRAFT);
  expect(archerBefore).not.toBe(DRAFT);

  // The same thread opened again from the list: where it was asked is not
  // known, so its answer offers nothing on whatever form is open.
  await dock.getByRole('button', { name: 'New chat' }).click();
  await expect(dock.getByTestId('claude-dock-answer')).toHaveCount(0);
  await dock.getByLabel('Chat').selectOption({ label: 'DESCRIBE this class for the reef (1)' });
  await expect(dock.getByTestId('claude-dock-answer')).toHaveText(DRAFT);
  await expect(dock.getByTestId('claude-dock-draft')).toHaveCount(0);
  await expect(insert).toHaveCount(0);
  expect(errors).toEqual([]);
});
