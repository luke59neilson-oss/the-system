// MX.2 (DESIGN §11a "What it knows: the page"): one registry that each GM
// page, panel and form reports to, so the Claude dock knows what the GM is
// looking at: the page, the panel, the record being edited with every field
// (unsaved values included) and the selection. Pure and GM-only: the player
// screens never import this file (D349).

/** One field of the open form, as the GM sees it now. */
export interface ContextField {
  readonly key: string;
  readonly label: string;
  /** The value as typed, shown as text. */
  readonly value: string;
  /** True when it differs from the saved record (or from blank on a new one). */
  readonly unsaved: boolean;
}

export interface ContextRecord {
  /** What kind of record, as the GM would say it ("Class", "NPC", "Item"). */
  readonly kind: string;
  /** The saved record's id; null for a new, unsaved one. */
  readonly id: string | null;
  /** Its name as typed (blank when the GM has not named it yet). */
  readonly name: string;
}

/** What a page, panel or form reports. Later reports refine earlier ones. */
export interface ContextReport {
  readonly page?: string;
  readonly panel?: string | null;
  readonly record?: ContextRecord | null;
  readonly fields?: readonly ContextField[];
  readonly selection?: string | null;
}

export interface PageContext {
  readonly page: string;
  readonly panel: string | null;
  readonly record: ContextRecord | null;
  readonly fields: readonly ContextField[];
  readonly selection: string | null;
}

export const EMPTY_CONTEXT: PageContext = {
  page: '',
  panel: null,
  record: null,
  fields: [],
  selection: null,
};

/** Merges reports in the order they were made: the page first, then its forms. */
export function mergeReports(reports: readonly ContextReport[]): PageContext {
  let out: PageContext = EMPTY_CONTEXT;
  for (const r of reports) {
    out = {
      page: r.page ?? out.page,
      panel: r.panel !== undefined ? r.panel : out.panel,
      // A form that names a record brings its own fields; one that only
      // names a panel keeps the record of the report before it.
      record: r.record !== undefined ? r.record : out.record,
      fields: r.fields ?? (r.record !== undefined ? [] : out.fields),
      selection: r.selection !== undefined ? r.selection : out.selection,
    };
  }
  return out;
}

/** The registry the GM screen holds; pages and forms report while mounted. */
export class ContextRegistry {
  private readonly reports = new Map<string, ContextReport>();
  private readonly listeners = new Set<() => void>();
  private snapshot: PageContext = EMPTY_CONTEXT;

  /** Adds or replaces a source's report; the first report of an id keeps its place. */
  report(id: string, report: ContextReport): void {
    this.reports.set(id, report);
    this.changed();
  }

  remove(id: string): void {
    if (this.reports.delete(id)) this.changed();
  }

  current(): PageContext {
    return this.snapshot;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    this.snapshot = mergeReports([...this.reports.values()]);
    for (const l of this.listeners) l();
  }
}

/** The dock's top line: "Looking at: <page> · <record>". */
export function lookingAt(ctx: PageContext): string {
  const parts = [ctx.page || 'this campaign'];
  if (ctx.panel) parts.push(ctx.panel);
  if (ctx.record) {
    const name = ctx.record.name.trim() || (ctx.record.id === null ? 'new' : 'unnamed');
    const unsaved = ctx.fields.some((f) => f.unsaved) ? ' (unsaved changes)' : '';
    parts.push(`${ctx.record.kind}: ${name}${unsaved}`);
  }
  if (ctx.selection) parts.push(`selected: ${ctx.selection}`);
  return `Looking at: ${parts.join(' · ')}`;
}

/** Longest a field value goes into a request, so one pasted wall stays bounded. */
export const FIELD_CHARS = 4000;

/** The page context as the text block a dock request carries. */
export function describeContext(ctx: PageContext): string {
  const lines = [`Page: ${ctx.page || 'none'}`];
  if (ctx.panel) lines.push(`Panel: ${ctx.panel}`);
  if (ctx.record) {
    lines.push(
      `Record: ${ctx.record.kind} ${ctx.record.id === null ? '(new, not saved yet)' : `id ${ctx.record.id}`}`,
    );
  }
  if (ctx.fields.length > 0) {
    lines.push('Fields (as typed; "unsaved" means the GM has not saved it):');
    for (const f of ctx.fields) {
      const v = f.value.length > FIELD_CHARS ? `${f.value.slice(0, FIELD_CHARS)}…` : f.value;
      lines.push(`- ${f.label}${f.unsaved ? ' [unsaved]' : ''}: ${v === '' ? '(blank)' : v}`);
    }
  }
  if (ctx.selection) lines.push(`Selected: ${ctx.selection}`);
  return lines.join('\n');
}

/** A draft value as one line of text. */
export function showValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) {
    return v
      .map(showValue)
      .filter((s) => s !== '')
      .join('; ');
  }
  if (typeof v === 'object') {
    return Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => [k, showValue(x)] as const)
      .filter(([, s]) => s !== '' && s !== '0')
      .map(([k, s]) => `${k} ${s}`)
      .join(', ');
  }
  return '';
}

/**
 * Every labelled field of a draft, compared with the saved draft (the empty
 * draft for a new record). Keys with no label are not shown to the dock.
 */
export function formFields<D extends object>(
  draft: D,
  saved: D,
  labels: Partial<Record<keyof D & string, string>>,
): ContextField[] {
  return (Object.keys(labels) as (keyof D & string)[]).map((key) => {
    const value = showValue(draft[key]);
    return {
      key,
      label: labels[key] ?? key,
      value,
      unsaved: value !== showValue(saved[key]),
    };
  });
}
