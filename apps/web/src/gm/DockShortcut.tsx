import { useEffect, useState } from 'react';
import { DEFAULT_SHORTCUT, isReservedShortcut, parseShortcut, shortcutFromKey } from './dockModel';

// MX.1 (DESIGN §11a): the Claude dock's open/close shortcut (Ctrl+K by
// default), saved on this device and editable in co-DM settings, plus the
// device storage the dock uses. Kept apart from ClaudeDock.tsx so co-DM
// settings can show it while the dock itself loads only in the GM console.

export const SHORTCUT_STORE = 'the-system.gm.dock.shortcut';
/** Fired on window when the GM changes the dock's shortcut in co-DM settings. */
export const SHORTCUT_CHANGED = 'the-system:dock-shortcut';

export function readStore(name: string): string | null {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
}

export function writeStore(name: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(name);
    else window.localStorage.setItem(name, value);
  } catch {
    // No storage (private window): nothing is remembered.
  }
}

export function readShortcut(): string {
  return parseShortcut(readStore(SHORTCUT_STORE));
}

export function saveShortcut(shortcut: string | null): void {
  writeStore(SHORTCUT_STORE, shortcut);
  window.dispatchEvent(new Event(SHORTCUT_CHANGED));
}

export function useShortcut(): string {
  const [shortcut, setShortcut] = useState(readShortcut);
  useEffect(() => {
    const onChange = () => setShortcut(readShortcut());
    window.addEventListener(SHORTCUT_CHANGED, onChange);
    return () => window.removeEventListener(SHORTCUT_CHANGED, onChange);
  }, []);
  return shortcut;
}

/**
 * MX.1: the dock's open/close shortcut in co-DM settings, saved on this
 * device. Focus the box and press the new keys (Ctrl, Alt or Meta plus a key).
 */
export function DockShortcutSetting() {
  const shortcut = useShortcut();
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="dock-shortcut">
      <label>
        Claude dock shortcut (press the new keys)
        <input
          readOnly
          value={shortcut}
          data-testid="dock-shortcut"
          onKeyDown={(e) => {
            const next = shortcutFromKey(e);
            if (next === null) {
              if (e.key.length === 1) setNote('Hold Ctrl, Alt or Meta with the key');
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            if (isReservedShortcut(next)) {
              setNote(`${next} is kept for copying, pasting and the browser; pick another`);
              return;
            }
            saveShortcut(next);
            setNote(`Saved: ${next}`);
          }}
        />
      </label>
      {shortcut !== DEFAULT_SHORTCUT && (
        <button
          type="button"
          onClick={() => {
            saveShortcut(null);
            setNote(`Saved: ${DEFAULT_SHORTCUT}`);
          }}
        >
          Reset to {DEFAULT_SHORTCUT}
        </button>
      )}
      {note && (
        <p className="muted" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
