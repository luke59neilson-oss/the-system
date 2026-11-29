import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DOCK,
  DEFAULT_SHORTCUT,
  DOCK_MAX_WIDTH,
  DOCK_MIN_HEIGHT,
  DOCK_MIN_WIDTH,
  PAGE_MIN_WIDTH,
  clampDockWidth,
  clampSpot,
  collapseDock,
  dropDock,
  fitDock,
  liftFromDock,
  matchesShortcut,
  nudgeDock,
  openDock,
  pageInset,
  parseDock,
  parseShortcut,
  resizeDocked,
  resizeFloating,
  serializeDock,
  shortcutFromKey,
  isReservedShortcut,
  toggleDock,
  type DockState,
} from './dockModel';

const VP = { width: 1366, height: 768 };
const floating = (spot: Partial<DockState['float']> = {}): DockState => ({
  ...DEFAULT_DOCK,
  open: true,
  mode: 'floating',
  float: { x: 200, y: 100, width: 400, height: 500, ...spot },
});
const key = (
  k: string,
  mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {},
) => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('dock defaults and open/close', () => {
  it('starts collapsed, docked, about 380 px wide', () => {
    expect(DEFAULT_DOCK.open).toBe(false);
    expect(DEFAULT_DOCK.mode).toBe('docked');
    expect(DEFAULT_DOCK.dockWidth).toBe(380);
  });
  it('opens, collapses and toggles, keeping its mode and spot', () => {
    const f = floating();
    expect(collapseDock(f)).toEqual({ ...f, open: false });
    expect(openDock(collapseDock(f))).toEqual(f);
    expect(toggleDock(toggleDock(f))).toEqual(f);
  });
  it('narrows the page only while open and docked', () => {
    expect(pageInset(DEFAULT_DOCK, VP)).toBe(0);
    expect(pageInset(openDock(DEFAULT_DOCK), VP)).toBe(380);
    expect(pageInset(floating(), VP)).toBe(0);
  });
});

describe('dragging: float and snap to the edge', () => {
  it('lifting a docked dock floats it where it was', () => {
    const s = liftFromDock(openDock(DEFAULT_DOCK), VP);
    expect(s.mode).toBe('floating');
    expect(s.float).toEqual({
      x: VP.width - 380,
      y: 0,
      width: 380,
      height: DEFAULT_DOCK.float.height,
    });
  });
  it('dropping away from the right edge floats it, on screen', () => {
    const s = dropDock(floating(), { x: 300, y: 50, width: 400, height: 500 }, VP);
    expect(s.mode).toBe('floating');
    expect(s.float).toEqual({ x: 300, y: 50, width: 400, height: 500 });
  });
  it('dropping at the right edge docks it, keeping its width', () => {
    const s = dropDock(floating(), { x: VP.width - 420, y: 50, width: 400, height: 500 }, VP);
    expect(s.mode).toBe('docked');
    expect(s.dockWidth).toBe(400);
    expect(s.open).toBe(true);
  });
  it('dropping just outside the snap zone stays floating', () => {
    const s = dropDock(floating(), { x: VP.width - 440, y: 50, width: 400, height: 500 }, VP);
    expect(s.mode).toBe('floating');
  });
  it('a drop past an edge is pulled back so the whole window shows', () => {
    const s = dropDock(floating(), { x: -150, y: 700, width: 400, height: 500 }, VP);
    expect(s.float).toEqual({ x: 0, y: VP.height - 500, width: 400, height: 500 });
  });
  it('arrow-key nudges move the window and stop at the edges', () => {
    expect(nudgeDock(floating(), 20, -20, VP).float).toMatchObject({ x: 220, y: 80 });
    expect(nudgeDock(floating(), -1000, -1000, VP).float).toMatchObject({ x: 0, y: 0 });
  });
});

describe('size limits', () => {
  it('a docked dock stays between the minimum and leaves the page its room', () => {
    expect(clampDockWidth(100, VP)).toBe(DOCK_MIN_WIDTH);
    expect(clampDockWidth(5000, VP)).toBe(DOCK_MAX_WIDTH);
    const small = { width: 1000, height: 700 };
    expect(clampDockWidth(700, small)).toBe(1000 - PAGE_MIN_WIDTH);
    expect(resizeDocked(openDock(DEFAULT_DOCK), 450, VP).dockWidth).toBe(450);
  });
  it('a floating window keeps a minimum width and height', () => {
    const s = clampSpot({ x: 10, y: 10, width: 50, height: 50 }, VP);
    expect(s.width).toBe(DOCK_MIN_WIDTH);
    expect(s.height).toBe(DOCK_MIN_HEIGHT);
  });
  it('resizing from the left edge keeps the right edge put', () => {
    const s = resizeFloating(floating(), 'left', -100, 0, VP).float;
    expect(s).toMatchObject({ x: 100, width: 500 });
    expect(s.x + s.width).toBe(600);
  });
  it('resizing from the right and bottom edges, clamped to the window', () => {
    expect(resizeFloating(floating(), 'right', 80, 0, VP).float.width).toBe(480);
    expect(resizeFloating(floating(), 'bottom', 0, 50, VP).float.height).toBe(550);
    expect(resizeFloating(floating(), 'bottom', 0, 5000, VP).float.height).toBe(VP.height - 100);
    expect(resizeFloating(floating(), 'right', -5000, 0, VP).float.width).toBe(DOCK_MIN_WIDTH);
    expect(resizeFloating(floating(), 'bottom-right', 5000, 0, VP).float.width).toBe(
      DOCK_MAX_WIDTH,
    );
  });
});

describe('saving and restoring', () => {
  it('round-trips through storage', () => {
    const s = floating({ x: 333, y: 44 });
    expect(parseDock(serializeDock(s))).toEqual(s);
  });
  it('bad or missing data falls back to the default', () => {
    expect(parseDock(null)).toEqual(DEFAULT_DOCK);
    expect(parseDock('not json')).toEqual(DEFAULT_DOCK);
    expect(
      parseDock('{"open":"yes","mode":"sideways","dockWidth":"wide","float":{"x":null}}'),
    ).toEqual(DEFAULT_DOCK);
  });
  it('a saved spot is restored as it was when it fits', () => {
    const s = floating({ x: 500, y: 200 });
    expect(fitDock(parseDock(serializeDock(s)), VP)).toEqual(s);
  });
  it('a spot saved on a bigger screen is pulled back into a smaller window', () => {
    const saved = floating({ x: 1800, y: 1000, width: 600, height: 900 });
    const small = { width: 1024, height: 600 };
    const f = fitDock(saved, small).float;
    expect(f.x + f.width).toBeLessThanOrEqual(small.width);
    expect(f.y + f.height).toBeLessThanOrEqual(small.height);
    expect(f.x).toBeGreaterThanOrEqual(0);
    expect(f.y).toBeGreaterThanOrEqual(0);
    expect(f.height).toBe(small.height);
  });
  it('a docked width saved on a bigger screen leaves the page its room', () => {
    const saved = { ...openDock(DEFAULT_DOCK), dockWidth: 700 };
    expect(fitDock(saved, { width: 900, height: 600 }).dockWidth).toBe(900 - PAGE_MIN_WIDTH);
  });
});

describe('the shortcut', () => {
  it('refuses editing and browser shortcuts (MX.1 review)', () => {
    for (const k of [
      'Ctrl+C',
      'Ctrl+V',
      'Ctrl+X',
      'Ctrl+A',
      'Ctrl+Z',
      'Ctrl+Shift+Z',
      'Meta+V',
      'Ctrl+S',
    ])
      expect(isReservedShortcut(k)).toBe(true);
    expect(isReservedShortcut('Ctrl+K')).toBe(false);
    expect(isReservedShortcut('Ctrl+Shift+L')).toBe(false);
    expect(parseShortcut('Ctrl+C')).toBe(DEFAULT_SHORTCUT);
    expect(parseShortcut('Meta+Z')).toBe(DEFAULT_SHORTCUT);
  });

  it('Ctrl+K by default, and matches that press only', () => {
    expect(parseShortcut(null)).toBe(DEFAULT_SHORTCUT);
    expect(matchesShortcut(key('k', { ctrlKey: true }), DEFAULT_SHORTCUT)).toBe(true);
    expect(matchesShortcut(key('k'), DEFAULT_SHORTCUT)).toBe(false);
    expect(matchesShortcut(key('k', { ctrlKey: true, shiftKey: true }), DEFAULT_SHORTCUT)).toBe(
      false,
    );
  });
  it('records a new shortcut from a key press', () => {
    expect(shortcutFromKey(key('j', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+J');
    expect(shortcutFromKey(key('Control', { ctrlKey: true }))).toBeNull();
    expect(shortcutFromKey(key('j'))).toBeNull();
    expect(shortcutFromKey(key('J', { shiftKey: true }))).toBeNull();
  });
  it('normalizes a stored shortcut and rejects nonsense', () => {
    expect(parseShortcut('Shift+Ctrl+j')).toBe('Ctrl+Shift+J');
    expect(parseShortcut('K')).toBe(DEFAULT_SHORTCUT);
    expect(parseShortcut('Shift+K')).toBe(DEFAULT_SHORTCUT);
    expect(parseShortcut('Hyper+K')).toBe(DEFAULT_SHORTCUT);
  });
});
