// MX.5 (DESIGN §11a "Insert" and "Fill this form", D364, D365): how a dock
// answer turns into Insert into <field> or a Fill list for the open form.
// Pure, so it is unit-tested without a browser. Nothing here saves: values
// go into the form's unsaved draft and Save stays the GM's.

/** A field of the open form the dock may write into. */
export interface DraftField {
  readonly key: string;
  readonly label: string;
  /** The value in the form now (unsaved edits included). */
  readonly value: string;
}

/** One proposed change in a Fill list. */
export interface FillChange {
  readonly key: string;
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

export type Proposal =
  | { readonly kind: 'none' }
  | { readonly kind: 'insert'; readonly field: DraftField; readonly text: string }
  | { readonly kind: 'fill'; readonly changes: readonly FillChange[] };

/** Fields that hold long text: Insert offers Append there as well as Replace. */
export const LONG_FIELD = /description|notes|text|summary|details|lore|ideas|hook/iu;

export const isLong = (f: { key: string; label: string }): boolean =>
  LONG_FIELD.test(f.key) || LONG_FIELD.test(f.label);

const FENCE = /```(?:json)?\s*\n([\s\S]*?)```/u;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/gu, '')
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();

/** Finds the field a name refers to: its key or its label, ignoring case and asides. */
export function matchField(fields: readonly DraftField[], name: string): DraftField | null {
  const n = norm(name);
  if (n === '') return null;
  return fields.find((f) => norm(f.key) === n) ?? fields.find((f) => norm(f.label) === n) ?? null;
}

/** The answer with its fill block taken out (the text Insert offers). */
export function answerText(answer: string): string {
  return answer.replace(FENCE, '').trim();
}

/** What the dock shows of an answer: a fill block is shown as the Fill list instead. */
export function displayAnswer(answer: string): string {
  const m = FENCE.exec(answer);
  if (!m) return answer;
  // MX.6: a content-format block (new records) shows as its Preview button.
  const records = /"format"\s*:\s*"the-system\/content"/u.test(m[1]!);
  if (!records && !/"fill"\s*:/u.test(m[1]!)) return answer;
  const rest = answerText(answer);
  if (rest !== '') return rest;
  return records ? 'Drafted records:' : 'Proposed changes for this form:';
}

/**
 * The fill block of an answer, `{"fill": {"<field>": "<value>"}}` in a fenced
 * JSON block, matched to the form's fields. Unknown fields, non-text values
 * and values equal to what the form holds are dropped. Null when the answer
 * has no fill block.
 */
export function parseFill(
  answer: string,
  fields: readonly DraftField[],
): readonly FillChange[] | null {
  const raw = rawFill(answer);
  if (raw === null) return null;
  const out: FillChange[] = [];
  for (const [name, value] of raw) {
    const after = stripMarkdown(value);
    const field = matchField(fields, name);
    if (!field || out.some((c) => c.key === field.key)) continue;
    if (after === field.value) continue;
    out.push({ key: field.key, label: field.label, before: field.value, after });
  }
  return out;
}

/** The fill block's text entries as [name, value], or null when there is none. */
function rawFill(answer: string): [string, string][] | null {
  const m = FENCE.exec(answer);
  if (!m) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(m[1]!);
  } catch {
    return null;
  }
  const fill = (parsed as { fill?: unknown } | null)?.fill;
  if (fill === null || typeof fill !== 'object' || Array.isArray(fill)) return null;
  const out: [string, string][] = [];
  for (const [name, raw] of Object.entries(fill as Record<string, unknown>)) {
    if (typeof raw !== 'string' && typeof raw !== 'number') continue;
    out.push([name, String(raw).trim()]);
  }
  return out;
}

/** One proposed value shown read-only (QF.77). */
export interface FillValue {
  readonly name: string;
  readonly value: string;
}

/**
 * QF.77: a fill block's proposed values to show read-only when the Fill list
 * cannot apply (an earlier thread's answer, the dock reopened, another record
 * open, or a form the dock cannot write). Named by the open form's label when
 * a field matches, else as the answer named it. Null when there is no fill
 * block or it proposes nothing.
 */
export function fillValues(
  answer: string,
  fields: readonly { key: string; label: string }[] = [],
): readonly FillValue[] | null {
  const raw = rawFill(answer);
  if (raw === null || raw.length === 0) return null;
  const asFields = fields.map((f) => ({ ...f, value: '' }));
  return raw.map(([name, value]) => ({
    name: matchField(asFields, name)?.label ?? name,
    value: stripMarkdown(value),
  }));
}

/** Verbs that ask the dock to write text (QF.78, DESIGN §11a "a draft that fits a field"). */
const ASKS_TO_WRITE =
  /\b(write|draft|describe|rewrite|reword|polish|improve|expand|flesh|suggest|come up with|make up|make|summari[sz]e|give|add|shorten|trim|tweak|tone|rename|propose|invent|generate|create)\b/iu;
/** Nouns for field text: they ask for text only outside a plain question (review round 1). */
const TEXT_NOUNS =
  /\b(description|notes?|lore|hook|flavou?r|blurb|text|summary|details|tagline|motto|backstory|one-liner)\b/iu;
/** Words that ask for a new value of a named field ("a better name", "ideas for the name"). */
const ASKS_FOR_VALUE =
  /\b(good|better|new|another|alternative|different|fitting|catchier|ideas?)\b/iu;
/** A plain question phrased as a request to the dock ("Can you write…", "Could you give…"). */
const REQUEST = /^\s*(can|could|would|will)\s+you\b/iu;
/** A plain question: starts with a question word or ends in "?". */
const PLAIN_QUESTION =
  /^\s*(what|what's|whats|how|who|whom|whose|which|when|where|why|is|are|was|were|does|do|did|has|have|had|can|could|should|will|would|any)\b|\?\s*$/iu;

/**
 * The field a plain answer is for (QF.78): only when the question asks for
 * text for one. It is the field the question names (longest label first, so
 * "Identify text" wins over "text"), else the form's first long text field.
 * A field or text noun named only inside a plain question ("what level is
 * the party?", "is the description too long?") does not count, unless the question asks for a new value of it ("what's a
 * better name?"). Null otherwise, so a plain answer offers no Insert.
 */
export function insertTarget(question: string, fields: readonly DraftField[]): DraftField | null {
  const q = ` ${norm(question)} `;
  const named = [...fields]
    .sort((a, b) => norm(b.label).length - norm(a.label).length)
    .find((f) => norm(f.label) !== '' && q.includes(` ${norm(f.label)} `));
  const plain = PLAIN_QUESTION.test(question);
  // Review round 2: in a plain question the verbs count only as a request
  // ("Can you write…"), not a how-to ("How do I add a condition?").
  const request = !plain || REQUEST.test(question);
  const asksText = request && (ASKS_TO_WRITE.test(question) || TEXT_NOUNS.test(question));
  if (named) return asksText || !plain || ASKS_FOR_VALUE.test(question) ? named : null;
  return asksText ? (fields.find(isLong) ?? null) : null;
}

/** What the dock offers under an answer, for the open form's writable fields. */
export function proposalFor(
  question: string,
  answer: string,
  fields: readonly DraftField[],
): Proposal {
  if (fields.length === 0) return { kind: 'none' };
  const fill = parseFill(answer, fields);
  if (fill !== null) return fill.length === 0 ? { kind: 'none' } : { kind: 'fill', changes: fill };
  // MX.A review (D380): an answer holding a code fence (a content file, or one
  // cut off part-way) is not field text, so it offers no Insert.
  // Round 2 (D383): nor does an answer cut off part-way (the server's note).
  if (answer.includes('```') || answer.includes('Claude ran out of room')) return { kind: 'none' };
  const text = stripMarkdown(answerText(answer));
  const field = insertTarget(question, fields);
  if (text === '' || !field) return { kind: 'none' };
  return { kind: 'insert', field, text };
}

/**
 * QF.79 (DESIGN §11a "ready to paste"): form fields are plain text, so basic
 * Markdown in a draft is taken out before it goes in: headings, bold and
 * italics, inline code, links (their text stays), block quotes and rules.
 * Bullets become "• " so a list still reads as one.
 */
export function stripMarkdown(text: string): string {
  return text
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gmu, '')
    .replace(/^[ \t]{0,3}>[ \t]?/gmu, '')
    .replace(/^[ \t]{0,3}([-*_])([ \t]*\1){2,}[ \t]*$/gmu, '')
    .replace(/^([ \t]*)[-*+][ \t]+/gmu, '$1• ')
    .replace(/\*\*(.+?)\*\*/gu, '$1')
    .replace(/__(.+?)__/gu, '$1')
    .replace(/(^|[^\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/gu, '$1$2')
    .replace(/(^|[^\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])/gu, '$1$2')
    .replace(/`([^`\n]+)`/gu, '$1')
    .replace(/!?\[([^\]\n]+)\]\([^)\s]+\)/gu, '$1')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

/** The value after Insert: replace, or append under what is there. */
export function inserted(before: string, text: string, mode: 'replace' | 'append'): string {
  if (mode === 'replace' || before.trim() === '') return text;
  return `${before.replace(/\s+$/u, '')}\n\n${text}`;
}

/** The values Apply writes: the ticked changes only. */
export function applied(
  changes: readonly FillChange[],
  unticked: ReadonlySet<string>,
): Record<string, string> {
  return Object.fromEntries(
    changes.filter((c) => !unticked.has(c.key)).map((c) => [c.key, c.after]),
  );
}

/**
 * What Undo writes back: each field's value from before the dock wrote it.
 * Keys the GM has changed since (the form no longer holds what the dock put
 * there) are left alone, so Undo never throws away the GM's own typing.
 */
export function undoValues(
  wrote: Readonly<Record<string, string>>,
  before: Readonly<Record<string, string>>,
  now: readonly DraftField[],
): { values: Record<string, string>; skipped: string[] } {
  const values: Record<string, string> = {};
  const skipped: string[] = [];
  for (const [key, value] of Object.entries(wrote)) {
    const field = now.find((f) => f.key === key);
    if (field && field.value === value) values[key] = before[key] ?? '';
    else skipped.push(field?.label ?? key);
  }
  return { values, skipped };
}

/**
 * Where an answer was asked (D366): the form plus the record kind and id.
 * An answer offers Insert or Fill only while this stays the same.
 */
export function placeOf(c: {
  readonly formId?: string | null;
  readonly record?: { readonly kind: string; readonly id: string | null } | null;
}): string {
  return `${c.formId ?? ''}|${c.record?.kind ?? ''}|${c.record?.id ?? ''}`;
}

/**
 * What Undo does now (D366): put the values back while the GM is on the
 * form and record they went into; otherwise keep the undo for later and say
 * how to use it.
 */
export function undoPlan(
  donePlace: string,
  here: string,
):
  | { readonly kind: 'undo' }
  | { readonly kind: 'saved'; readonly note: string }
  | { readonly kind: 'elsewhere'; readonly note: string } {
  if (donePlace === here) return { kind: 'undo' };
  // A new record the GM has since saved (same form and kind, now with an id):
  // the save kept the values, so there is nothing left to undo (D368).
  if (donePlace.endsWith('|') && here.startsWith(donePlace) && here.length > donePlace.length) {
    return { kind: 'saved', note: 'Saved since, so there is nothing to undo' };
  }
  return { kind: 'elsewhere', note: 'Open that form again to undo' };
}
