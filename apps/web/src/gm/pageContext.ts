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
  /** MX.5 (D364): the open form's source id, when it lets the dock write into it. */
  readonly formId?: string | null;
  /** MX.5 (D364): the keys of the fields the dock may write (unsaved) into. */
  readonly writable?: readonly string[];
}

/**
 * MX.5 (D364): how a form lets the dock put values into its unsaved draft.
 * `write` gets field key → text; it never saves.
 */
export interface FormWriter {
  readonly keys: readonly string[];
  write(values: Readonly<Record<string, string>>): void;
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

/**
 * Whether a form's new report is the GM opening a record in it: another saved
 * record, or a switch to a new draft. Field values changing do not count:
 * the GM types with the form focused (which counts through `touch`), and a
 * value that changes from live state (rules or categories loading, another
 * device's edit) must not take the dock from the form the GM is in.
 */
function opened(before: ContextReport | undefined, after: ContextReport): boolean {
  if (after.record === undefined || after.record === null) return false;
  if (!before) return after.record.id !== null;
  return before.record?.id !== after.record.id || (before.record ?? null) === null;
}

/**
 * The registry the GM screen holds; pages and forms report while mounted.
 * Reports without a record (the page, a panel) all apply, in the order they
 * were first made. Several forms can share a page (the Library tab holds
 * many), so only the one the GM last worked in counts: a form counts once it
 * is focused or a record is opened in it, and a new page clears that.
 */
export class ContextRegistry {
  private readonly reports = new Map<
    string,
    { report: ContextReport; touched: number; shown: boolean }
  >();
  private readonly listeners = new Set<() => void>();
  private readonly writers = new Map<string, FormWriter>();
  private snapshot: PageContext = EMPTY_CONTEXT;
  private clock = 0;

  /**
   * Adds or replaces a source's report; the first report of an id keeps its
   * place. `shown` is false for a form whose window is on another tab
   * (windows stay mounted there): it never counts and opens nothing, and
   * coming back into view is not opening it (MX.2 review round 2).
   */
  report(id: string, report: ContextReport, shown = true): void {
    const before = this.reports.get(id);
    const isForm = report.record !== undefined;
    // A form counts once the GM works in it: focus (`touch`), or a record
    // opened in it (a click in a list moves no focus into the form). A form
    // that mounts on a new draft does not count until focused; forms that
    // mount with their page are cleared by the page's own report, which React
    // runs after its children's.
    let touched = shown ? (before?.touched ?? 0) : 0;
    if (isForm && shown && opened(before?.report, report)) touched = ++this.clock;
    if (!isForm && report.page !== undefined && before?.report.page !== report.page) {
      for (const entry of this.reports.values()) entry.touched = 0;
    }
    this.reports.set(id, { report, touched, shown });
    this.changed();
  }

  /** The GM is working in this form now (it took focus). */
  touch(id: string): void {
    const entry = this.reports.get(id);
    if (!entry || entry.report.record === undefined || !entry.shown) return;
    entry.touched = ++this.clock;
    this.changed();
  }

  remove(id: string): void {
    const had = this.writers.delete(id);
    if (this.reports.delete(id) || had) this.changed();
  }

  /** MX.5: a form's writer (or none); the dock writes only into the current form. */
  setWriter(id: string, writer: FormWriter | null): void {
    const before = this.writers.get(id);
    if (writer) this.writers.set(id, writer);
    else this.writers.delete(id);
    if (JSON.stringify(before?.keys ?? null) !== JSON.stringify(writer?.keys ?? null))
      this.changed();
  }

  /**
   * MX.5: puts values into a form's unsaved draft, only the keys it accepts.
   * False when that form is gone (closed, or another record opened in it is
   * the caller's to check) or accepts none of them.
   */
  write(id: string, values: Readonly<Record<string, string>>): boolean {
    const writer = this.writers.get(id);
    const entry = this.reports.get(id);
    if (!writer || !entry) return false;
    const picked = Object.fromEntries(
      Object.entries(values).filter(([k]) => writer.keys.includes(k)),
    );
    if (Object.keys(picked).length === 0) return false;
    writer.write(picked);
    return true;
  }

  current(): PageContext {
    return this.snapshot;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    const entries = [...this.reports.values()];
    const base = entries.filter((e) => e.report.record === undefined).map((e) => e.report);
    let form: { report: ContextReport; touched: number; shown: boolean } | undefined;
    let formId: string | null = null;
    for (const [id, e] of this.reports) {
      if (
        e.report.record !== undefined &&
        e.shown &&
        e.touched > 0 &&
        (!form || e.touched > form.touched)
      ) {
        form = e;
        formId = id;
      }
    }
    const merged = mergeReports(form ? [...base, form.report] : base);
    const writer = formId === null ? undefined : this.writers.get(formId);
    this.snapshot = writer ? { ...merged, formId, writable: writer.keys } : merged;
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
  const fillable = ctx.fields.filter((f) => ctx.writable?.includes(f.key)).map((f) => f.label);
  if (fillable.length > 0) lines.push(`Fields Claude can fill: ${fillable.join(', ')}`);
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
