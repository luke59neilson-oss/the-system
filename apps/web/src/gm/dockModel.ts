// MX.1 (DESIGN §11a): the Claude dock's place on the screen, without the UI.
// The dock is collapsed (only the right-edge tab shows), docked (full height
// along the right edge; the page narrows beside it) or floating (a window
// over the page). Position and size are saved on the device; a saved spot
// that no longer fits a smaller window is pulled back into view.

export const DOCK_DEFAULT_WIDTH = 380;
export const DOCK_MIN_WIDTH = 300;
export const DOCK_MAX_WIDTH = 720;
export const DOCK_MIN_HEIGHT = 240;
export const DOCK_DEFAULT_HEIGHT = 520;
/** Dropping a floating dock this close to the right edge (px) docks it. */
export const DOCK_SNAP = 32;
/** The page keeps at least this much width beside a docked dock. */
export const PAGE_MIN_WIDTH = 480;
export const DEFAULT_SHORTCUT = 'Ctrl+K';

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export interface DockSpot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface DockState {
  readonly open: boolean;
  /** How it shows when open; kept while collapsed so opening restores it. */
  readonly mode: 'docked' | 'floating';
  readonly dockWidth: number;
  readonly float: DockSpot;
}

export const DEFAULT_DOCK: DockState = {
  open: false,
  mode: 'docked',
  dockWidth: DOCK_DEFAULT_WIDTH,
  float: { x: 80, y: 80, width: DOCK_DEFAULT_WIDTH, height: DOCK_DEFAULT_HEIGHT },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** The widest a dock may be in this window. */
export function maxWidth(vp: Viewport, mode: 'docked' | 'floating'): number {
  const room = mode === 'docked' ? vp.width - PAGE_MIN_WIDTH : vp.width;
  return Math.max(DOCK_MIN_WIDTH, Math.min(DOCK_MAX_WIDTH, room));
}

export function clampDockWidth(width: number, vp: Viewport): number {
  return Math.round(clamp(width, DOCK_MIN_WIDTH, maxWidth(vp, 'docked')));
}

/** A floating spot inside the window: size within limits, every edge on screen. */
export function clampSpot(spot: DockSpot, vp: Viewport): DockSpot {
  const width = Math.round(clamp(spot.width, DOCK_MIN_WIDTH, maxWidth(vp, 'floating')));
  const height = Math.round(
    clamp(spot.height, DOCK_MIN_HEIGHT, Math.max(DOCK_MIN_HEIGHT, vp.height)),
  );
  const x = Math.round(clamp(spot.x, 0, vp.width - width));
  const y = Math.round(clamp(spot.y, 0, vp.height - height));
  return { x, y, width, height };
}

/** The saved state made to fit this window (a restore, or the window shrank). */
export function fitDock(state: DockState, vp: Viewport): DockState {
  return {
    ...state,
    dockWidth: clampDockWidth(state.dockWidth, vp),
    float: clampSpot(state.float, vp),
  };
}

export function openDock(state: DockState): DockState {
  return { ...state, open: true };
}

export function collapseDock(state: DockState): DockState {
  return { ...state, open: false };
}

export function toggleDock(state: DockState): DockState {
  return { ...state, open: !state.open };
}

/**
 * Dragging the header of a docked dock lifts it out as a window at the top of
 * the right edge, with the docked width and the floating height it had last.
 */
export function liftFromDock(state: DockState, vp: Viewport): DockState {
  const width = clampDockWidth(state.dockWidth, vp);
  return {
    ...state,
    open: true,
    mode: 'floating',
    float: clampSpot({ x: vp.width - width, y: 0, width, height: state.float.height }, vp),
  };
}

/** True when a window at this spot reaches the right edge's snap zone. */
export function inSnapZone(spot: DockSpot, vp: Viewport): boolean {
  return spot.x + spot.width >= vp.width - DOCK_SNAP;
}

/** Where a drag of the floating window ends: docked at the right edge, else floating, on screen. */
export function dropDock(state: DockState, spot: DockSpot, vp: Viewport): DockState {
  if (inSnapZone(spot, vp)) {
    return { ...state, open: true, mode: 'docked', dockWidth: clampDockWidth(spot.width, vp) };
  }
  return { ...state, open: true, mode: 'floating', float: clampSpot(spot, vp) };
}

/** The floating window moved by the keyboard (arrow keys on its header). */
export function nudgeDock(state: DockState, dx: number, dy: number, vp: Viewport): DockState {
  const f = state.float;
  return { ...state, float: clampSpot({ ...f, x: f.x + dx, y: f.y + dy }, vp) };
}

export function resizeDocked(state: DockState, width: number, vp: Viewport): DockState {
  return { ...state, dockWidth: clampDockWidth(width, vp) };
}

export type Edge = 'left' | 'right' | 'bottom' | 'bottom-left' | 'bottom-right';

/** A floating window resized by dragging an edge by (dx, dy); the opposite edge stays put. */
export function resizeFloating(
  state: DockState,
  edge: Edge,
  dx: number,
  dy: number,
  vp: Viewport,
): DockState {
  const f = state.float;
  const maxW = maxWidth(vp, 'floating');
  let { x, width, height } = f;
  if (edge === 'left' || edge === 'bottom-left') {
    const right = f.x + f.width;
    width = clamp(f.width - dx, DOCK_MIN_WIDTH, Math.min(maxW, right));
    x = right - width;
  }
  if (edge === 'right' || edge === 'bottom-right') {
    width = clamp(f.width + dx, DOCK_MIN_WIDTH, Math.min(maxW, vp.width - f.x));
  }
  if (edge === 'bottom' || edge === 'bottom-left' || edge === 'bottom-right') {
    height = clamp(f.height + dy, DOCK_MIN_HEIGHT, vp.height - f.y);
  }
  return { ...state, float: clampSpot({ x, y: f.y, width, height }, vp) };
}

/** The page's right padding while the dock is docked and open, else 0. */
export function pageInset(state: DockState, vp: Viewport): number {
  return state.open && state.mode === 'docked' ? clampDockWidth(state.dockWidth, vp) : 0;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A saved dock as read from storage: anything malformed falls back to the default. */
export function parseDock(raw: string | null): DockState {
  if (raw === null) return DEFAULT_DOCK;
  try {
    const d = JSON.parse(raw) as Record<string, unknown>;
    const f = (typeof d.float === 'object' && d.float !== null ? d.float : {}) as Record<
      string,
      unknown
    >;
    const spot = DEFAULT_DOCK.float;
    return {
      open: typeof d.open === 'boolean' ? d.open : DEFAULT_DOCK.open,
      mode: d.mode === 'floating' || d.mode === 'docked' ? d.mode : DEFAULT_DOCK.mode,
      dockWidth: isNum(d.dockWidth) ? d.dockWidth : DEFAULT_DOCK.dockWidth,
      float: {
        x: isNum(f.x) ? f.x : spot.x,
        y: isNum(f.y) ? f.y : spot.y,
        width: isNum(f.width) ? f.width : spot.width,
        height: isNum(f.height) ? f.height : spot.height,
      },
    };
  } catch {
    return DEFAULT_DOCK;
  }
}

export function serializeDock(state: DockState): string {
  return JSON.stringify(state);
}

// The open/close shortcut (Ctrl+K by default; editable in co-DM settings).

export interface KeyLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;

/**
 * MX.1 review: editing and browser shortcuts the dock may never take, or
 * every copy, paste, undo or save on a GM page would open the dock instead.
 */
const RESERVED = new Set([
  ...[
    'A',
    'C',
    'V',
    'X',
    'Z',
    'Y',
    'S',
    'F',
    'P',
    'R',
    'W',
    'T',
    'N',
    'Q',
    'L',
    'Tab',
    'F4',
  ].flatMap((k) => [`Ctrl+${k}`, `Meta+${k}`]),
  ...['Z', 'T', 'N', 'W', 'Tab'].flatMap((k) => [`Ctrl+Shift+${k}`, `Shift+Meta+${k}`]),
]);
RESERVED.add('Alt+F4');
RESERVED.add('Alt+Tab');

/** True for a shortcut the dock refuses because the browser or the OS needs it. */
export function isReservedShortcut(shortcut: string): boolean {
  return RESERVED.has(shortcut);
}

/** "Ctrl+Shift+K" from a key press, or null for a bare key, a modifier alone or no Ctrl/Alt/Meta. */
export function shortcutFromKey(e: KeyLike): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
  if (!e.ctrlKey && !e.altKey && !e.metaKey) return null;
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (key === ' ' || key === '') return null;
  const parts = [
    e.ctrlKey && 'Ctrl',
    e.altKey && 'Alt',
    e.shiftKey && 'Shift',
    e.metaKey && 'Meta',
  ];
  return [...parts.filter((p): p is string => typeof p === 'string'), key].join('+');
}

/** A stored shortcut, normalized; anything unreadable is the default. */
export function parseShortcut(raw: string | null): string {
  if (!raw) return DEFAULT_SHORTCUT;
  const parts = raw.split('+').filter((p) => p !== '');
  const key = parts.pop();
  if (!key || parts.length === 0) return DEFAULT_SHORTCUT;
  if (!parts.every((p) => (MODIFIERS as readonly string[]).includes(p))) return DEFAULT_SHORTCUT;
  if (!parts.some((p) => p !== 'Shift')) return DEFAULT_SHORTCUT;
  const ordered = MODIFIERS.filter((m) => parts.includes(m));
  const normal = [...ordered, key.length === 1 ? key.toUpperCase() : key].join('+');
  return isReservedShortcut(normal) ? DEFAULT_SHORTCUT : normal;
}

export function matchesShortcut(e: KeyLike, shortcut: string): boolean {
  return shortcutFromKey(e) === parseShortcut(shortcut);
}
