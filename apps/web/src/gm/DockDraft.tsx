import { useMemo, useState } from 'react';
import {
  applied,
  fillValues,
  inserted,
  isLong,
  placeOf,
  proposalFor,
  undoPlan,
  undoValues,
  type DraftField,
} from './dockDraftModel';
import { createDraftFrom, draftSummary } from './dockCreateModel';
import type { IncomingContent } from './ContentImport';
import type { PageContext } from './pageContext';
import { useContextWriter } from './PageContextReport';

// MX.5 (DESIGN §11a "Insert" and "Fill this form"): under the newest answer,
// Insert into <field> (Replace, or Append for long text) or a Fill list with
// before/after and a tick per field. Values go into the open form's unsaved
// draft; Undo puts them back. Nothing here saves (D364, D365). The dock
// mounts one per answer (keyed by it), so a new answer starts fresh.

interface Done {
  readonly formId: string;
  readonly place: string;
  readonly wrote: Readonly<Record<string, string>>;
  readonly before: Readonly<Record<string, string>>;
  readonly text: string;
}

/** The open form's fields the dock may write into. */
export function writableFields(context: PageContext): DraftField[] {
  const keys = context.writable ?? [];
  return context.fields
    .filter((f) => keys.includes(f.key))
    .map((f) => ({ key: f.key, label: f.label, value: f.value }));
}

/**
 * QF.77: an answer's proposed form values, read-only, for when the Fill list
 * cannot apply here (the dock reopened, an earlier answer, another record, or
 * a form the dock cannot write), so the answer never reads only "Proposed
 * changes for this form:".
 */
export const READ_ONLY_NOTES = {
  reopened: 'Shown only: ask again on the form to fill it.',
  moved: 'This answer was for another form or record: open it again to use it.',
  noWriter: 'The dock can’t fill this form: copy what you need.',
  same: 'The form already holds these values.',
} as const;

export function ReadOnlyFill({
  answer,
  fields,
  reason = 'reopened',
}: {
  answer: string;
  fields: readonly { key: string; label: string }[];
  /** Why the list cannot apply here (review round 1): picks the line under it. */
  reason?: keyof typeof READ_ONLY_NOTES;
}) {
  const values = useMemo(() => fillValues(answer, fields), [answer, fields]);
  if (values === null) return null;
  return (
    <div className="claude-dock-draft" data-testid="claude-dock-fill-readonly">
      <ul className="claude-dock-fill" aria-label="Proposed values">
        {values.map((v, i) => (
          <li key={i}>
            <p className="claude-dock-after" title={v.value}>
              <span className="muted">{v.name}:</span> {v.value === '' ? '(blank)' : v.value}
            </p>
          </li>
        ))}
      </ul>
      <p
        className="muted small"
        data-testid={reason === 'moved' ? 'claude-dock-draft-moved' : undefined}
      >
        {READ_ONLY_NOTES[reason]}
      </p>
    </div>
  );
}

export function DockDraft({
  question,
  answer,
  context,
  askedAt,
  onCreate,
}: {
  question: string;
  answer: string;
  context: PageContext;
  /** placeOf(context) when the question was sent; null for an earlier thread's answer. */
  askedAt: string | null;
  /** MX.6: hands drafted records to Import content (its preview and Apply). */
  onCreate?: ((content: Omit<IncomingContent, 'seq'>) => void) | undefined;
}) {
  const write = useContextWriter();
  const fields = useMemo(() => writableFields(context), [context]);
  const proposal = useMemo(() => proposalFor(question, answer, fields), [question, answer, fields]);
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<Done | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const create = useMemo(() => createDraftFrom(answer), [answer]);
  const [previewed, setPreviewed] = useState(false);
  // MX.5 review round 1 (D366): the answer belongs to the form and record it
  // was asked about; if the GM has moved to another, it offers nothing there.
  // Review round 2 (D368): the place is taken when the question is sent, not
  // when the answer ends, so opening another record while it streams counts.
  const here = placeOf(context);
  const moved = askedAt !== null && here !== askedAt;

  const formId = context.formId ?? null;
  const put = (values: Record<string, string>, text: string) => {
    if (formId === null || !write(formId, values)) {
      setNote('That form is closed, so nothing was put in');
      return;
    }
    const before = Object.fromEntries(
      Object.keys(values).map((k) => [k, fields.find((f) => f.key === k)?.value ?? '']),
    );
    setNote(null);
    setDone({ formId, place: here, wrote: values, before, text });
  };
  const undo = () => {
    if (!done) return;
    const plan = undoPlan(done.place, here);
    if (plan.kind === 'saved') {
      setDone(null);
      setNote(plan.note);
      return;
    }
    if (plan.kind === 'elsewhere') {
      setNote(plan.note);
      return;
    }
    const { values, skipped } = undoValues(done.wrote, done.before, fields);
    const ok = Object.keys(values).length === 0 || write(done.formId, values);
    setDone(null);
    setNote(
      !ok
        ? 'That form is closed, so nothing was put back'
        : skipped.length > 0
          ? `Left as you changed them: ${skipped.join(', ')}`
          : null,
    );
  };

  if (done) {
    return (
      <div className="claude-dock-draft" data-testid="claude-dock-draft">
        <p className="ok" role="status">
          {done.text} Not saved yet: Save in the form keeps it.
        </p>
        <button type="button" onClick={undo}>
          {Object.keys(done.wrote).length > 1 ? 'Undo all' : 'Undo'}
        </button>
        {note && (
          <p className="err" role="alert">
            {note}
          </p>
        )}
      </div>
    );
  }
  // MX.6 (D369): an answer holding new records in the content format offers
  // Preview, which opens them in Import content; its rule checks and Apply
  // are the only way they are created. This needs no open form, so it is
  // offered wherever the GM is now.
  if (create !== null && onCreate) {
    const { counts, refused, text } = create;
    return (
      <div className="claude-dock-draft" data-testid="claude-dock-create">
        {counts.length > 0 ? (
          <>
            <button
              type="button"
              onClick={() => {
                onCreate({ text, name: 'Claude dock draft', generated: true, by: 'Claude' });
                setPreviewed(true);
              }}
            >
              Preview {draftSummary(counts)}
            </button>
            <p className="muted small">
              {previewed
                ? 'Opened in Import content: tick what to create, then Apply.'
                : 'Nothing is created until you Apply it in Import content.'}
            </p>
          </>
        ) : (
          <p className="muted">This draft has nothing the dock can create.</p>
        )}
        {refused.map((r) => (
          <p key={r} className="err" role="alert">
            Left out: {r}
          </p>
        ))}
      </div>
    );
  }
  // An answer from an earlier thread (or one opened again) offers nothing:
  // where it was asked is not known here. QF.77: its proposed values still
  // show, read-only.
  const movedNote = moved ? (
    <p className="muted" data-testid="claude-dock-draft-moved">
      This answer was for another form or record: open it again to use it.
    </p>
  ) : null;
  if (askedAt === null || moved || proposal.kind === 'none') {
    if (fillValues(answer) !== null) {
      const reason =
        askedAt === null ? 'reopened' : moved ? 'moved' : fields.length === 0 ? 'noWriter' : 'same';
      return (
        <>
          <ReadOnlyFill answer={answer} fields={context.fields} reason={reason} />
          {note && (
            <p className="err" role="alert">
              {note}
            </p>
          )}
        </>
      );
    }
  }
  if (askedAt === null) return null;
  if (movedNote) return movedNote;
  if (proposal.kind === 'none') {
    return note ? (
      <p className="err" role="alert">
        {note}
      </p>
    ) : null;
  }
  if (proposal.kind === 'insert') {
    const { field, text } = proposal;
    return (
      <div className="claude-dock-draft" data-testid="claude-dock-draft">
        <button
          type="button"
          onClick={() =>
            put({ [field.key]: inserted(field.value, text, 'replace') }, `Put into ${field.label}.`)
          }
        >
          Insert into {field.label}
        </button>
        {isLong(field) && field.value.trim() !== '' && (
          <button
            type="button"
            className="secondary"
            onClick={() =>
              put(
                { [field.key]: inserted(field.value, text, 'append') },
                `Added to the end of ${field.label}.`,
              )
            }
          >
            Append to {field.label}
          </button>
        )}
        {note && (
          <p className="err" role="alert">
            {note}
          </p>
        )}
      </div>
    );
  }
  const values = applied(proposal.changes, unticked);
  const count = Object.keys(values).length;
  return (
    <div className="claude-dock-draft" data-testid="claude-dock-draft">
      <p className="claude-dock-fill-title">Fill this form</p>
      <ul className="claude-dock-fill" aria-label="Proposed changes">
        {proposal.changes.map((c) => (
          <li key={c.key}>
            <label className="check">
              <input
                type="checkbox"
                checked={!unticked.has(c.key)}
                onChange={(e) => {
                  const next = new Set(unticked);
                  if (e.target.checked) next.delete(c.key);
                  else next.add(c.key);
                  setUnticked(next);
                }}
              />
              {c.label}
            </label>
            <p className="claude-dock-before" title={c.before}>
              <span className="muted">Before:</span> {c.before === '' ? '(blank)' : c.before}
            </p>
            <p className="claude-dock-after" title={c.after}>
              <span className="muted">After:</span> {c.after === '' ? '(blank)' : c.after}
            </p>
          </li>
        ))}
      </ul>
      {/* MX.5 review round 1 (M3): Apply stays pinned at the bottom of the
          dock's log while any of the list is on screen. */}
      <div className="claude-dock-fill-actions">
        <button
          type="button"
          disabled={count === 0}
          onClick={() => put(values, `Applied ${count} ${count === 1 ? 'field' : 'fields'}.`)}
        >
          Apply {count} {count === 1 ? 'field' : 'fields'}
        </button>
        {note && (
          <p className="err" role="alert">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}
