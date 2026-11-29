import { useEffect, useState } from 'react';

// MX.3 (DESIGN §11a "Voice and style"): the campaign note the Claude dock
// reads first. It starts empty; "Draft from the campaign" asks Claude for one
// to edit, and nothing is kept until the GM saves. GM-only (D353): the note
// lives beside the co-DM's files and never reaches a player.

const MAX = 8000;

export function DockVoice({ gmKey, campaignName }: { gmKey: string; campaignName: string }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'save' | 'draft' | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    // The GM screen remounts this per campaign (key), so a switch starts blank.
    let live = true;
    fetch('/api/gm/ai/dock/voice', { headers: { 'x-gm-key': gmKey } })
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as { text?: string; error?: string };
        if (!live) return;
        if (r.ok && typeof body.text === 'string') {
          setSaved(body.text);
          setText(body.text);
        } else setNote({ ok: false, text: body.error ?? 'Could not read the note' });
      })
      .catch(() => live && setNote({ ok: false, text: 'Could not reach the server' }));
    return () => {
      live = false;
    };
  }, [gmKey, campaignName]);

  const save = async () => {
    setBusy('save');
    setNote(null);
    try {
      const r = await fetch('/api/gm/ai/dock/voice', {
        method: 'PUT',
        headers: { 'x-gm-key': gmKey, 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const body = (await r.json().catch(() => ({}))) as { text?: string; error?: string };
      if (r.ok && typeof body.text === 'string') {
        setSaved(body.text);
        setNote({ ok: true, text: 'Voice and style saved' });
      } else setNote({ ok: false, text: body.error ?? 'Could not save the note' });
    } catch {
      setNote({ ok: false, text: 'Could not reach the server' });
    } finally {
      setBusy(null);
    }
  };

  const draft = async () => {
    setBusy('draft');
    setNote(null);
    try {
      const r = await fetch('/api/gm/ai/dock/voice/draft', {
        method: 'POST',
        headers: { 'x-gm-key': gmKey },
      });
      const body = (await r.json().catch(() => ({}))) as { text?: string; error?: string };
      if (r.ok && typeof body.text === 'string') {
        setText(body.text.slice(0, MAX));
        setNote({ ok: true, text: 'Draft ready: edit it, then Save' });
      } else setNote({ ok: false, text: body.error ?? 'Claude could not draft it' });
    } catch {
      setNote({ ok: false, text: 'Could not reach the server' });
    } finally {
      setBusy(null);
    }
  };

  const unsaved = saved !== null && text !== saved;
  return (
    <section className="window dock-voice" aria-labelledby="dock-voice">
      <h2 id="dock-voice">Voice and style</h2>
      <p className="hint">
        Claude reads this first in the dock: the campaign’s tone, naming patterns and things to
        avoid. Only you see it.
      </p>
      <label>
        Voice and style note
        <textarea
          value={text}
          rows={6}
          maxLength={MAX}
          disabled={saved === null}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="row">
        <button
          type="button"
          disabled={busy !== null || saved === null}
          onClick={() => void draft()}
        >
          {busy === 'draft' ? 'Drafting…' : 'Draft from the campaign'}
        </button>
        <button type="button" disabled={busy !== null || !unsaved} onClick={() => void save()}>
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
        {unsaved && <span className="hint">Unsaved changes</span>}
      </div>
      {note && (
        <p className={note.ok ? 'ok' : 'err'} role={note.ok ? 'status' : 'alert'}>
          {note.text}
        </p>
      )}
    </section>
  );
}
