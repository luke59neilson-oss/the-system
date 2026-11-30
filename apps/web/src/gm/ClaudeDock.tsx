import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  collapseDock,
  dropDock,
  fitDock,
  inSnapZone,
  liftFromDock,
  matchesShortcut,
  nudgeDock,
  pageInset,
  parseDock,
  resizeDocked,
  resizeFloating,
  serializeDock,
  toggleDock,
  type DockSpot,
  type DockState,
  type Edge,
  type Viewport,
} from './dockModel';
import { readStore, useShortcut, writeStore } from './DockShortcut';
import { describeContext, lookingAt, type PageContext } from './pageContext';
import { usePageContext } from './PageContextReport';
import { dockCostLine, type Spend } from './spend';

// MX.1 (DESIGN §11a): the Claude dock's shell. A slim "Claude" tab on the
// right edge of every page of an open campaign; Ctrl+K (editable in co-DM
// settings) or the tab opens it docked (the page narrows beside it) or as a
// floating window. Position, size and state are saved on this device. GM
// only: the player screens never import this file.

const STORE = 'the-system.gm.dock';
const viewport = (): Viewport => ({ width: window.innerWidth, height: window.innerHeight });

function useViewport(): Viewport {
  const [vp, setVp] = useState(viewport);
  useEffect(() => {
    const onResize = () => setVp(viewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return vp;
}

/** Whether the co-DM has an API key (null: not known yet or unreachable). */
function useHasKey(gmKey: string, open: boolean): boolean | null {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch('/api/gm/ai', { headers: { 'x-gm-key': gmKey } })
      .then((r) => (r.ok ? (r.json() as Promise<{ hasKey: boolean }>) : null))
      .then((s) => {
        if (live && s) setHasKey(s.hasKey);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [gmKey, open]);
  return hasKey;
}

type Gesture =
  | { kind: 'move'; startX: number; startY: number; from: DockState; lifted: boolean }
  | { kind: 'resize'; edge: Edge | 'dock-left'; startX: number; startY: number; from: DockState };

const EDGES: readonly Edge[] = ['left', 'right', 'bottom', 'bottom-left', 'bottom-right'];
const NUDGE = 20;

export function ClaudeDock({
  gmKey,
  onOpenSettings,
}: {
  gmKey: string;
  onOpenSettings: () => void;
}) {
  const [saved, setSaved] = useState<DockState>(() => parseDock(readStore(STORE)));
  const vp = useViewport();
  const shortcut = useShortcut();
  // What shows: the saved state fitted to this window (the saved spot itself
  // is kept, so a window that grows again gets it back).
  const shown = fitDock(saved, vp);
  // While a drag or resize is under way: where it is now (saved on release).
  const [live, setLiveState] = useState<{ state: DockState; kind: Gesture['kind'] } | null>(null);
  const dock = live?.state ?? shown;
  const gesture = useRef<Gesture | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const tabButton = useRef<HTMLButtonElement | null>(null);
  const context = usePageContext();
  const hasKey = useHasKey(gmKey, dock.open);

  const commit = useCallback((next: DockState) => {
    setSaved(next);
    writeStore(STORE, serializeDock(next));
  }, []);

  const toggle = useCallback(() => {
    const next = toggleDock(shown);
    commit(next);
    if (next.open) requestAnimationFrame(() => panel.current?.focus());
  }, [shown, commit]);

  const collapse = useCallback(() => {
    commit(collapseDock(shown));
    requestAnimationFrame(() => tabButton.current?.focus());
  }, [shown, commit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // MX.1 review: a held key repeats, an IME composes, and a field that
      // handled the key itself keeps it.
      if (e.repeat || e.isComposing || e.defaultPrevented) return;
      if (matchesShortcut(e, shortcut)) {
        e.preventDefault();
        toggle();
        return;
      }
      // DESIGN §11a: Esc collapses the open dock from anywhere on the page,
      // unless something else (a menu, a dialog, a drag) took the Esc first.
      if (e.key === 'Escape' && dock.open && !gesture.current) {
        const at = document.activeElement;
        if (at instanceof Element && at.closest('dialog[open], [role="menu"], [aria-modal="true"]'))
          return;
        e.preventDefault();
        collapse();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcut, toggle, collapse, dock.open]);

  // Docked and open: the page narrows beside the dock instead of being covered.
  const inset = pageInset(dock, vp);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--claude-dock-inset', `${inset}px`);
    return () => {
      root.style.removeProperty('--claude-dock-inset');
    };
  }, [inset]);

  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (g.kind === 'move') {
      if (!g.lifted && Math.abs(dx) + Math.abs(dy) < 4) return;
      const base = g.from.mode === 'docked' ? liftFromDock(g.from, vp) : g.from;
      g.lifted = true;
      const f = base.float;
      setLiveState({
        kind: 'move',
        state: { ...base, mode: 'floating', float: { ...f, x: f.x + dx, y: f.y + dy } },
      });
    } else if (g.edge === 'dock-left') {
      setLiveState({ kind: 'resize', state: resizeDocked(g.from, g.from.dockWidth - dx, vp) });
    } else {
      setLiveState({ kind: 'resize', state: resizeFloating(g.from, g.edge, dx, dy, vp) });
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || !live) {
      setLiveState(null);
      return;
    }
    commit(g.kind === 'move' ? dropDock(live.state, live.state.float, vp) : live.state);
    setLiveState(null);
  };

  const startGesture = (e: ReactPointerEvent<HTMLElement>, g: Gesture) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = g;
  };

  const dragging = live?.kind === 'move';
  const snapping = dragging && inSnapZone(dock.float, vp);
  const spot: DockSpot =
    dock.mode === 'docked'
      ? { x: vp.width - inset, y: 0, width: inset, height: vp.height }
      : dock.float;

  return (
    <>
      <button
        ref={tabButton}
        type="button"
        className={`claude-dock-tab${dock.open ? ' open' : ''}`}
        style={{ right: dock.open && dock.mode === 'docked' ? inset : 0 }}
        aria-expanded={dock.open}
        aria-controls={dock.open ? 'claude-dock' : undefined}
        title={`Claude (${shortcut})`}
        data-testid="claude-dock-tab"
        onClick={toggle}
      >
        Claude
      </button>
      {snapping && (
        <div className="claude-dock-snap" style={{ width: dock.float.width }} aria-hidden="true" />
      )}
      {dock.open && (
        <section
          id="claude-dock"
          ref={panel}
          tabIndex={-1}
          className={`claude-dock ${dock.mode}${dragging ? ' dragging' : ''}`}
          style={{ left: spot.x, top: spot.y, width: spot.width, height: spot.height }}
          aria-label="Claude"
          data-testid="claude-dock"
          data-mode={dock.mode}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              collapse();
            }
          }}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            // MX.1 review: a cancelled pointer drops the gesture; nothing is saved.
            gesture.current = null;
            setLiveState(null);
          }}
        >
          <header
            className="claude-dock-header"
            tabIndex={0}
            aria-label={
              dock.mode === 'floating'
                ? 'Claude dock header: drag, or use the arrow keys, to move'
                : 'Claude dock header: drag to float'
            }
            data-testid="claude-dock-header"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              startGesture(e, {
                kind: 'move',
                startX: e.clientX,
                startY: e.clientY,
                from: shown,
                lifted: false,
              });
            }}
            onKeyDown={(e) => {
              if (dock.mode !== 'floating' || e.target !== e.currentTarget) return;
              const d: Record<string, [number, number]> = {
                ArrowLeft: [-NUDGE, 0],
                ArrowRight: [NUDGE, 0],
                ArrowUp: [0, -NUDGE],
                ArrowDown: [0, NUDGE],
              };
              const by = d[e.key];
              if (!by) return;
              e.preventDefault();
              commit(nudgeDock(shown, by[0], by[1], vp));
            }}
          >
            <h2>Claude</h2>
            <div className="claude-dock-actions">
              {dock.mode === 'docked' ? (
                <button type="button" onClick={() => commit({ ...shown, mode: 'floating' })}>
                  Float
                </button>
              ) : (
                <button type="button" onClick={() => commit({ ...shown, mode: 'docked' })}>
                  Dock
                </button>
              )}
              <button
                type="button"
                aria-label="Collapse Claude"
                title="Collapse (Esc)"
                onClick={collapse}
              >
                ×
              </button>
            </div>
          </header>
          <div className="claude-dock-body">
            {/* MX.2: what the dock is looking at, refreshed as the GM types. */}
            <p className="claude-dock-looking" data-testid="claude-dock-looking">
              {lookingAt(context)}
            </p>
            {hasKey === false ? (
              <div className="claude-dock-nokey" role="status" data-testid="claude-dock-nokey">
                <p>Claude needs your Anthropic API key before it can answer.</p>
                <button type="button" onClick={onOpenSettings}>
                  Open co-DM settings
                </button>
              </div>
            ) : (
              <DockAsk gmKey={gmKey} context={context} />
            )}
            <p className="muted claude-dock-hint">
              {shortcut} opens and closes this. Esc collapses it.
            </p>
          </div>
          {dock.mode === 'docked' ? (
            <div
              className="claude-dock-resize edge-dock-left"
              aria-hidden="true"
              onPointerDown={(e) =>
                startGesture(e, {
                  kind: 'resize',
                  edge: 'dock-left',
                  startX: e.clientX,
                  startY: e.clientY,
                  from: shown,
                })
              }
            />
          ) : (
            EDGES.map((edge) => (
              <div
                key={edge}
                className={`claude-dock-resize edge-${edge}`}
                aria-hidden="true"
                data-edge={edge}
                onPointerDown={(e) =>
                  startGesture(e, {
                    kind: 'resize',
                    edge,
                    startX: e.clientX,
                    startY: e.clientY,
                    from: shown,
                  })
                }
              />
            ))
          )}
        </section>
      )}
    </>
  );
}

/**
 * MX.2 (D350): one question and one answer, sent with what the dock is
 * looking at. MX.4 turns this into streamed chat with threads.
 */
function DockAsk({ gmKey, context }: { gmKey: string; context: PageContext }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{
    ok: boolean;
    text: string;
    cost?: string | undefined;
  } | null>(null);
  const ask = () => {
    if (busy || message.trim() === '') return;
    setBusy(true);
    setAnswer(null);
    fetch('/api/gm/ai/dock', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-gm-key': gmKey },
      body: JSON.stringify({ page: describeContext(context), message }),
    })
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as {
          text?: string;
          error?: string;
          cost?: number;
          dock?: Spend;
        };
        setAnswer(
          r.ok && typeof body.text === 'string'
            ? {
                ok: true,
                text: body.text,
                // MX.3: this message's cost and the dock's line on the counter.
                cost:
                  typeof body.cost === 'number' && body.dock
                    ? dockCostLine(body.cost, body.dock)
                    : undefined,
              }
            : { ok: false, text: body.error ?? 'Claude could not answer that' },
        );
      })
      .catch(() => setAnswer({ ok: false, text: 'Could not reach the server' }))
      .finally(() => setBusy(false));
  };
  return (
    <form
      className="claude-dock-ask"
      onSubmit={(e) => {
        e.preventDefault();
        ask();
      }}
    >
      <label>
        Ask Claude
        <textarea
          value={message}
          rows={3}
          maxLength={8000}
          data-testid="claude-dock-message"
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask();
            }
          }}
        />
      </label>
      <button type="submit" disabled={busy || message.trim() === ''}>
        {busy ? 'Asking…' : 'Ask'}
      </button>
      {answer && (
        <p
          className={answer.ok ? 'claude-dock-answer' : 'err'}
          role={answer.ok ? 'status' : 'alert'}
          data-testid="claude-dock-answer"
        >
          {answer.text}
        </p>
      )}
      {answer?.cost && (
        <p className="claude-dock-cost" data-testid="claude-dock-cost">
          {answer.cost}
        </p>
      )}
    </form>
  );
}
