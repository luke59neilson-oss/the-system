import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  ContextRegistry,
  EMPTY_CONTEXT,
  type ContextReport,
  type FormWriter,
  type PageContext,
} from './pageContext';

// MX.2: the React side of the page-context registry. The GM screen provides
// one registry; each page and form reports while mounted; the Claude dock
// reads it. GM-only: the player screens never import this file (D349).

const Registry = createContext<ContextRegistry | null>(null);

/**
 * Whether the window around a form is on the open tab. Context reaches
 * through the frozen (memo) hidden windows, so a form learns at once that it
 * was hidden or shown (MX.2 review round 2).
 */
export const WindowShown = createContext(true);

export function PageContextProvider({
  registry,
  children,
}: {
  registry: ContextRegistry;
  children: ReactNode;
}) {
  return <Registry.Provider value={registry}>{children}</Registry.Provider>;
}

/**
 * Reports `report` while the caller is mounted. Returns a focus handler for
 * the form's root (`onFocusCapture`), so focusing any of its fields makes it
 * the form the dock is looking at. Outside a provider it does nothing.
 */
export function useReportContext(report: ContextReport, writer?: FormWriter): () => void {
  const registry = useContext(Registry);
  const id = useId();
  const shown = useContext(WindowShown);
  const key = JSON.stringify(report);
  // MX.5 (D364): the form's writer; the latest closure, under a stable wrapper.
  const write = useRef(writer?.write);
  useEffect(() => {
    write.current = writer?.write;
  });
  const writerKeys = writer ? JSON.stringify(writer.keys) : null;
  useEffect(() => {
    registry?.report(id, JSON.parse(key) as ContextReport, shown);
  }, [registry, id, key, shown]);
  useEffect(() => {
    registry?.setWriter(
      id,
      writerKeys === null
        ? null
        : {
            keys: JSON.parse(writerKeys) as string[],
            write: (values) => write.current?.(values),
          },
    );
  }, [registry, id, writerKeys]);
  useEffect(() => () => registry?.remove(id), [registry, id]);
  return () => registry?.touch(id);
}

/** What the GM is looking at now (the dock's line and its requests). */
export function usePageContext(): PageContext {
  const registry = useContext(Registry);
  return useSyncExternalStore(
    (l) => registry?.subscribe(l) ?? (() => undefined),
    () => registry?.current() ?? EMPTY_CONTEXT,
  );
}

/** MX.5: writes values into a form's unsaved draft (false when it is gone). */
export function useContextWriter(): (
  formId: string,
  values: Readonly<Record<string, string>>,
) => boolean {
  const registry = useContext(Registry);
  return useCallback((formId, values) => registry?.write(formId, values) ?? false, [registry]);
}
