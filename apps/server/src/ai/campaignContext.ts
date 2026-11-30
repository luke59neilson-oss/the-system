// MX.3 (DESIGN §11a "What it knows: the campaign"): the GM-visible campaign
// context that leads every Claude dock request. Built from `projectForGm`, so
// players' journal entries not marked shareable are left out by construction
// (Q7: the GM cannot read them, so neither can the dock). Never holds the API
// key (it is not in the campaign state) or audio. Raw transcripts are never
// sent whole: `searchTranscript` returns bounded hits when a question needs
// them. Pure: no clock, no I/O.
import { projectForGm, type CampaignState } from '@the-system/engine';
import type { TranscriptLine } from '../speech/transcript';

/** Sizes for the dock's context (D352). Not game rules, so not in the rules config. */
export interface DockContextSettings {
  /** Above this many characters the whole campaign is not sent; the index is (compact JSON runs ~3 characters a token, so about 100k tokens; D360). */
  readonly fullBudgetChars: number;
  /** Longest one-line summary per record in the index. */
  readonly indexLineChars: number;
  /** Most records one lookup returns. */
  readonly lookupMax: number;
  /** Most characters one tool result carries; longer ones are cut with a note (D360). */
  readonly lookupMaxChars: number;
  /** Most transcript lines one search returns. */
  readonly searchMaxHits: number;
  /** Most transcript characters one search returns. */
  readonly searchMaxChars: number;
  /** Most change-history rows sent (the newest; D357). */
  readonly changeHistoryMax: number;
}

export const DOCK_CONTEXT_SETTINGS: DockContextSettings = {
  fullBudgetChars: 300_000,
  indexLineChars: 160,
  lookupMax: 5,
  lookupMaxChars: 24_000,
  searchMaxHits: 20,
  searchMaxChars: 8_000,
  changeHistoryMax: 300,
};

/**
 * MX.3 (D357): one play session as the dock sees it: the session record plus
 * the co-DM's running notes and its end-of-session summary (the recap). Read
 * by the server from the GM-only notes files; pure data here.
 */
export interface SessionContext {
  readonly number: number;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly startDay: number;
  readonly endDay: number | null;
  readonly notes: readonly string[];
  readonly summary: unknown;
}

/** MX.3 (D357): one change-history row (the GM's change log, M4.8), in words. */
export interface ChangeContext {
  readonly at: string;
  readonly actor: string;
  readonly lines: readonly string[];
  readonly undone: boolean;
}

/** The extra GM-only material the server gathers beside the campaign state. */
export interface ContextExtras {
  readonly sessions?: readonly SessionContext[];
  readonly changes?: readonly ChangeContext[];
}

/** One record of the campaign as the dock sees it. */
export interface ContextEntry {
  /** As the GM would say it: "Class", "Item", "Lore note". */
  readonly kind: string;
  readonly id: string;
  readonly name: string;
  /** The whole record as compact JSON. */
  readonly full: string;
}

type Rec = Readonly<Record<string, unknown>>;

function ordered<T>(
  byId: Readonly<Record<string, T>> | undefined,
  order?: readonly string[],
): [string, T][] {
  if (!byId) return [];
  const ids = order ?? Object.keys(byId);
  const out: [string, T][] = [];
  for (const id of ids) {
    if (Object.prototype.hasOwnProperty.call(byId, id)) out.push([id, byId[id] as T]);
  }
  return out;
}

const nameOf = (r: unknown, id: string): string => {
  const o = r as Rec;
  for (const k of ['name', 'title', 'label', 'text']) {
    if (typeof o?.[k] === 'string' && (o[k] as string).trim() !== '') return o[k] as string;
  }
  return id;
};

const NOTE_KIND: Readonly<Record<string, string>> = {
  journal: 'Journal entry (shared by its player)',
  party: 'Party note',
  gm: 'Lore note',
};

/**
 * Every GM-visible record of the campaign, in a stable order. Starts from
 * `projectForGm`: a journal entry the player has not shared is not in it.
 */
export function contextEntries(
  input: CampaignState,
  extras: ContextExtras = {},
  settings: Pick<DockContextSettings, 'changeHistoryMax'> = DOCK_CONTEXT_SETTINGS,
): ContextEntry[] {
  const state = projectForGm(input);
  const out: ContextEntry[] = [];
  const add = (kind: string, id: string, record: unknown, extra?: Rec) =>
    out.push({
      kind,
      id,
      name: nameOf(record, id),
      full: JSON.stringify(extra ? { ...(record as Rec), ...extra } : record),
    });
  add('Rules settings', 'rules', { name: 'Rules settings', ...state.rules });
  const libraries: [
    string,
    Readonly<Record<string, unknown>> | undefined,
    readonly string[] | undefined,
  ][] = [
    ['Class', state.classLibrary, state.classLibraryOrder],
    ['Race', state.raceLibrary, state.raceLibraryOrder],
    ['Profession', state.professionLibrary, state.professionLibraryOrder],
    ['Skill', state.skillLibrary, state.skillLibraryOrder],
    ['Item', state.items, state.itemOrder],
    ['Title', state.titleLibrary, state.titleLibraryOrder],
    ['Loot table', state.lootTables, state.lootTableOrder],
    ['Bestiary category', state.bestiaryCategories, state.bestiaryCategoryOrder],
    ['Bestiary entry', state.entities, state.entityOrder],
    ['Region', state.regions, state.regionOrder],
    ['Faction', state.factions, state.factionOrder],
    ['Quest', state.quests, state.questOrder],
    ['Clock', state.clocks, state.clockOrder],
    ['Story idea', state.ideas, state.ideaOrder],
    ['Shop', state.shops, undefined],
  ];
  for (const [kind, byId, order] of libraries) {
    for (const [id, r] of ordered(byId, order)) add(kind, id, r);
  }
  for (const [id, n] of ordered(state.notes, state.noteOrder)) {
    add(NOTE_KIND[n.kind] ?? 'Note', id, n);
  }
  for (const [id, c] of ordered(state.characters, state.characterOrder)) {
    add('Character', id, c, { holdings: state.holdings[id] ?? null });
  }
  for (const s of extras.sessions ?? []) {
    add('Session', `session-${s.number}`, { name: `Session ${s.number}`, ...s });
  }
  const changes = extras.changes ?? [];
  if (changes.length > 0) {
    const max = Math.max(0, settings.changeHistoryMax);
    const shown = changes.slice(-max);
    add('Change history', 'changes', {
      name: 'Change history',
      ...(shown.length < changes.length
        ? { note: `The newest ${shown.length} of ${changes.length} changes` }
        : {}),
      rows: shown.map(
        (r) => `${r.at} ${r.actor}: ${r.lines.join(' / ')}${r.undone ? ' (undone)' : ''}`,
      ),
    });
  }
  return out;
}

/** One index line: kind, name, id and the start of the record. */
export function indexLine(e: ContextEntry, max = DOCK_CONTEXT_SETTINGS.indexLineChars): string {
  const head = `${e.kind}: ${e.name} [${e.id}]`;
  const rest = e.full.length > max ? `${e.full.slice(0, max)}…` : e.full;
  return `- ${head} ${rest}`;
}

export interface CampaignContext {
  /** "full": every record whole; "index": one line each plus the open record. */
  readonly mode: 'full' | 'index';
  /** The block that leads the request (cached). */
  readonly text: string;
  readonly entries: readonly ContextEntry[];
}

/** The Voice and style note (DESIGN §11a) leads the block when it is set. */
function voiceBlock(voice: string): string {
  return voice.trim() === ''
    ? ''
    : `Voice and style (the GM's note; follow it in everything you write):\n${voice.trim()}\n\n`;
}

/**
 * The campaign context block. Whole when it fits the budget; otherwise the
 * compact index of every record plus the open record whole, and the model
 * looks the rest up with the dock's tools.
 */
export function buildCampaignContext(
  state: CampaignState,
  options: {
    readonly voice?: string;
    /** The record the GM has open (from the page context), sent whole in index mode. */
    readonly open?: { readonly kind?: string; readonly id: string } | null;
    readonly settings?: DockContextSettings;
    /** Session notes, recaps and the change history (D357). */
    readonly extras?: ContextExtras;
  } = {},
): CampaignContext {
  const settings = options.settings ?? DOCK_CONTEXT_SETTINGS;
  const entries = contextEntries(state, options.extras, settings);
  const lead = `${voiceBlock(options.voice ?? '')}Campaign "${state.name}": everything the GM can see.\n`;
  const full = `${lead}${entries.map((e) => `## ${e.kind}: ${e.name} [${e.id}]\n${e.full}`).join('\n')}`;
  if (full.length <= settings.fullBudgetChars) return { mode: 'full', text: full, entries };
  const open = options.open ? findOpen(entries, options.open) : undefined;
  const text =
    `${lead}The campaign is too big to send whole. Below is one line per record; ` +
    'use the lookup_record tool for any record in full, and search_transcript for what was said at the table.\n' +
    entries.map((e) => indexLine(e, settings.indexLineChars)).join('\n') +
    (open
      ? `\n\nThe record the GM has open, in full:\n## ${open.kind}: ${open.name} [${open.id}]\n${open.full}`
      : '');
  return { mode: 'index', text, entries };
}

/** The page's kind names that differ from the context's (MX.2 calls people-like bestiary entries NPCs). */
const PAGE_KIND_ALIASES: Readonly<Record<string, string>> = { npc: 'bestiary entry' };

/**
 * The record the GM has open (D360): the same kind and id. Ids repeat across
 * libraries (a class and a skill both called `ranger`), so an id alone is used
 * only when no record of that kind matches and the id is unique.
 */
export function findOpen(
  entries: readonly ContextEntry[],
  open: { readonly kind?: string; readonly id: string },
): ContextEntry | undefined {
  const byId = entries.filter((e) => e.id === open.id);
  if (open.kind !== undefined) {
    const k = open.kind.trim().toLowerCase();
    const want = PAGE_KIND_ALIASES[k] ?? k;
    const hit = byId.find((e) => e.kind.toLowerCase() === want);
    if (hit) return hit;
  }
  return byId.length === 1 ? byId[0] : undefined;
}

/** Cuts a tool result to `max` characters with a note saying so (D360). */
export function capToolText(text: string, max = DOCK_CONTEXT_SETTINGS.lookupMaxChars): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n[Cut at ${max} characters: ask for one record by its id to see the rest.]`;
}

/** The lookup tool: records whose id or name matches, whole (exact matches first). */
export function lookupRecord(
  entries: readonly ContextEntry[],
  query: string,
  max = DOCK_CONTEXT_SETTINGS.lookupMax,
): ContextEntry[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [];
  const exact = entries.filter((e) => e.id.toLowerCase() === q || e.name.toLowerCase() === q);
  const partial = entries.filter(
    (e) =>
      !exact.includes(e) && (e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q)),
  );
  return [...exact, ...partial].slice(0, Math.max(0, max));
}

export interface TranscriptHit {
  readonly index: number;
  readonly at: string;
  readonly speaker: string | null;
  readonly text: string;
}

/**
 * The transcript-search tool: lines holding every word of the query, newest
 * first, at most `maxHits` lines and `maxChars` characters in all.
 */
export function searchTranscript(
  lines: readonly TranscriptLine[],
  query: string,
  settings: Pick<DockContextSettings, 'searchMaxHits' | 'searchMaxChars'> = DOCK_CONTEXT_SETTINGS,
): TranscriptHit[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== '');
  if (words.length === 0) return [];
  const out: TranscriptHit[] = [];
  let chars = 0;
  for (let i = lines.length - 1; i >= 0 && out.length < settings.searchMaxHits; i--) {
    const line = lines[i]!;
    const lower = line.text.toLowerCase();
    if (!words.every((w) => lower.includes(w))) continue;
    const room = settings.searchMaxChars - chars;
    if (room <= 0) break;
    const text = line.text.length > room ? `${line.text.slice(0, room)}…` : line.text;
    chars += text.length;
    out.push({ index: i, at: line.at, speaker: line.speaker ?? null, text });
  }
  return out;
}

/** The dock's tools, in the Messages API's tool format (index mode). */
export const DOCK_TOOLS = [
  {
    name: 'lookup_record',
    description: 'Returns campaign records in full by id or name (as listed in the index).',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'A record id or name' } },
      required: ['query'],
    },
  },
  {
    name: 'search_transcript',
    description:
      'Searches what was said at the table (session transcripts); returns matching lines, newest first.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words that must all appear in a line' },
      },
      required: ['query'],
    },
  },
] as const;
