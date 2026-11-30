// TEST ONLY (MC.1 review round 2, M2): a stand-in cipher and AI client for
// the e2e suite, so the key-saved path of the co-DM settings (save, test,
// spend, remove) runs end to end without Electron and without the paid API
// (LOOP Hard rules). It is switched on only by THE_SYSTEM_E2E_FAKE_AI=1 on
// the terminal server; the desktop app never reads it. The cipher refuses
// any key that is not an obvious test key (`sk-ant-e2e-…`), so a real key
// can never be stored with it.
import { AiError, type AiClient, type AiModelSettings } from './client';
import { FixtureAiClient, streamPieces } from './fake';
import { DOCK_PROMPT_START, VOICE_DRAFT_START } from './dockRoutes';
import { GENERATE_FIXTURES } from './fixtures/generate';
import type { SecretCipher } from './keyStore';
import type { SpeakerEmbedder } from '../speech/speakers';
import type { SpeechToText } from '../speech/stt';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SpeechModel, WHISPER_TINY_EN } from '../speech/model';

const offersIdeas = (prompt: string): boolean => prompt.includes("The GM's story ideas");

export const E2E_FAKE_AI_ENV = 'THE_SYSTEM_E2E_FAKE_AI';
export const E2E_KEY_PREFIX = 'sk-ant-e2e-';
const MARK = 'e2e-fake:';

/** Recorded usage for the connection test: 1,000 in + 10 out on haiku = $0.001. */
export const E2E_TEST_USAGE = { inputTokens: 1000, outputTokens: 10 };

export const e2eFakeCipher: SecretCipher = {
  isAvailable: () => true,
  encrypt(plain) {
    if (!plain.startsWith(E2E_KEY_PREFIX)) {
      throw new Error('The e2e fake cipher only stores test keys');
    }
    // Not encryption: just enough that the file never holds the key verbatim.
    return Buffer.from(MARK + Buffer.from(plain, 'utf8').toString('base64'), 'utf8');
  },
  decrypt(data) {
    const text = data.toString('utf8');
    if (!text.startsWith(MARK)) throw new Error('Not an e2e fake key file');
    return Buffer.from(text.slice(MARK.length), 'base64').toString('utf8');
  },
};

/** Like the live client, the fake refuses to answer without a saved key. */
export function e2eFakeClient(key: () => string | null, models: () => AiModelSettings): AiClient {
  const failedOnce = new Set<string>();
  return {
    complete(request) {
      if (key() === null) {
        return Promise.reject(
          new AiError('No API key is set: add one in Co-DM settings', 'no-key'),
        );
      }
      const last = request.messages[request.messages.length - 1]?.content ?? '';
      if (request.role === 'fast' && last.startsWith('Practice drafts.')) {
        return Promise.resolve({
          text: e2ePracticeDrafts(last),
          model: models().fast,
          usage: { inputTokens: 500, outputTokens: 50 },
        });
      }
      if (request.role === 'fast' && last.startsWith('Suggestions.')) {
        return Promise.resolve({
          text: e2eSuggestions(last),
          model: models().fast,
          usage: { inputTokens: 400, outputTokens: 60 },
        });
      }
      // MX.3, TEST ONLY: a Voice and style draft that names the campaign it read.
      if (last.startsWith(VOICE_DRAFT_START)) {
        const name = /Campaign "([^"]*)"/u.exec(request.context ?? '')?.[1] ?? 'unknown';
        return Promise.resolve({
          text: `Fake voice for ${name}: terse, salt-worn, no modern slang.`,
          model: models().strong,
          usage: { inputTokens: 300, outputTokens: 40 },
        });
      }
      // MX.2, TEST ONLY: the dock's request read back, so the e2e sees what was sent.
      // MX.4, TEST ONLY: streamed in pieces; a question holding "FAIL ONCE"
      // fails the first time it is asked (for Retry); the model answering is
      // the dock's own setting when set.
      if (last.startsWith(DOCK_PROMPT_START)) {
        if (last.includes('FAIL ONCE') && !failedOnce.has(last)) {
          failedOnce.add(last);
          return Promise.reject(new AiError('Fake network trouble: try again', 'network'));
        }
        const text = e2eDockDraft(last) ?? `Fake Claude received:\n${last}`;
        const model = request.model ?? models().strong;
        const usage = { inputTokens: 300, outputTokens: 40 };
        if (!request.onText) return Promise.resolve({ text, model, usage });
        const onText = request.onText;
        return (async () => {
          // Eight pieces, whatever the length, so the e2e can watch it grow.
          const size = Math.ceil(text.length / 8);
          for (let i = 0; i < text.length; i += size) {
            const piece = text.slice(i, i + size);
            if (request.signal?.aborted) throw new AiError('The request was cancelled', 'network');
            onText(piece);
            await new Promise((r) => setTimeout(r, 120));
          }
          return { text, model, usage };
        })();
      }
      // MW.2, TEST ONLY: two clean drafts and a spell with no cost, which the builder flags.
      if (last.startsWith('Skill-offer drafts.')) {
        return Promise.resolve({
          text: JSON.stringify({
            drafts: [
              { name: 'Keen Sight', rarity: 'common', description: 'See what hides at range.' },
              { name: 'Far Mark', rarity: 'common', description: 'Mark a target you can see.' },
              { name: 'Mana Lens', rarity: 'common', description: 'Focus sight.', spell: true },
            ],
          }),
          model: models()[request.role],
          usage: { inputTokens: 700, outputTokens: 120 },
        });
      }
      if (last.startsWith('Quick response.')) {
        const text = `${e2eQuickResponse(last, request.role)}${offersIdeas(last) ? '\nIDEA: 1' : ''}`;
        return (async () => {
          for (const piece of streamPieces(text)) {
            if (request.signal?.aborted) throw new AiError('The request was cancelled', 'network');
            request.onText?.(piece);
            await new Promise((r) => setTimeout(r, 15));
          }
          return {
            text,
            model: models()[request.role],
            usage: { inputTokens: 600, outputTokens: 60 },
          };
        })();
      }
      if (request.role === 'fast' && last.startsWith('Prepare ahead.')) {
        return Promise.resolve({
          text: e2ePrepareAhead(last),
          model: models().fast,
          usage: { inputTokens: 300, outputTokens: 40 },
        });
      }
      const fixtures = new FixtureAiClient(
        [
          { role: 'fast', match: 'Connection test', text: 'ready', usage: E2E_TEST_USAGE },
          ...GENERATE_FIXTURES,
          // MC.9, TEST ONLY: running notes and the session summary.
          {
            role: 'fast',
            match: 'Session notes.',
            text: '{"notes": ["The party asked about a herbalist", "Jake readied an arrow"]}',
          },
          {
            role: 'fast',
            match: 'Session summary.',
            text: JSON.stringify({
              whatHappened: 'The party looked for a herbalist and Jake readied his bow.',
              whoDidWhat: [{ character: 'Jake', did: 'Nocked an arrow and waited' }],
              openThreads: ['Find the herbalist'],
              npcsMet: [],
            }),
          },
        ],
        models(),
      );
      // MW.3, TEST ONLY: when the GM's ideas are offered, say the first was used.
      return fixtures
        .complete(request)
        .then((reply) =>
          offersIdeas(last) ? { ...reply, text: `${reply.text}\nIDEA: 1` } : reply,
        );
    },
  };
}

/**
 * MC.8 + MD.2, TEST ONLY: the fast model's suggestion chips. A numbered line
 * that mentions an herbalist gives three chips (the shop first); one about an
 * arrow, three more (the Complication encounter first). Six fill the co-DM's
 * row of five and leave one waiting under "More".
 */
const E2E_CHIPS: readonly {
  readonly when: RegExp;
  readonly chips: readonly { type: string; kind: string; title: string; request: string }[];
}[] = [
  {
    when: /herbalist/iu,
    chips: [
      {
        type: 'generate',
        kind: 'shop',
        title: 'Herbalist shop',
        request: 'An herbalist the party can reach before the canyon',
      },
      {
        type: 'generate',
        kind: 'npc',
        title: 'A rival herbalist',
        request: 'A rival herbalist who undercuts the first',
      },
      {
        type: 'generate',
        kind: 'item',
        title: 'Bitterroot salve',
        request: 'A cheap salve that stings',
      },
    ],
  },
  {
    when: /arrow/iu,
    chips: [
      {
        type: 'complication',
        kind: 'encounter',
        title: 'Pale hunters close in',
        request: 'Pale hunters notice the drawn bow',
      },
      {
        type: 'callback',
        kind: 'place',
        title: 'The first scar',
        request: 'The canyon scar where they woke',
      },
      {
        type: 'generate',
        kind: 'questHook',
        title: 'A lost arrowhead',
        request: 'An old arrowhead that is not theirs',
      },
    ],
  },
];

export function e2eSuggestions(prompt: string): string {
  const chips: { line: number; type: string; kind: string; title: string; request: string }[] = [];
  for (const m of prompt.matchAll(/^(\d+)\. (?:\[[^\]]*\] )?(.*)$/gmu)) {
    const line = Number(m[1]);
    const text = m[2] ?? '';
    for (const group of E2E_CHIPS) {
      if (!group.when.test(text)) continue;
      for (const c of group.chips) {
        if (!chips.some((x) => x.title === c.title)) chips.push({ line, ...c });
      }
    }
  }
  return JSON.stringify({ chips });
}

/**
 * MC.10, TEST ONLY: where the table is heading. A numbered line about an
 * herbalist means the party is off to find one (a shop); otherwise nowhere.
 */
export function e2ePrepareAhead(prompt: string): string {
  for (const m of prompt.matchAll(/^(\d+)\. (?:\[[^\]]*\] )?(.*)$/gmu)) {
    if (/herbalist/iu.test(m[2] ?? '')) {
      return JSON.stringify({
        heading: {
          line: Number(m[1]),
          kind: 'shop',
          place: 'Herbalist',
          request: 'The herbalist the party is heading to, before the canyon',
        },
      });
    }
  }
  return JSON.stringify({ heading: null });
}

/**
 * MC.7, TEST ONLY: the fast model's practice drafts. A line that names a
 * party member and says "nocks an arrow" is a use of their first skill; the
 * herbalist line is talk, not a use.
 */
export function e2ePracticeDrafts(prompt: string): string {
  const party = [...prompt.matchAll(/^- (.+?): (.+)$/gmu)].map((m) => ({
    name: m[1]!,
    skill: m[2]!.split(', ')[0]!,
  }));
  const drafts = [...prompt.matchAll(/^(\d+)\. (?:\[[^\]]*\] )?(.*)$/gmu)].flatMap((m) => {
    const who = party.find((p) => m[2]!.includes(p.name));
    return who && m[2]!.includes('nocks an arrow')
      ? [
          {
            line: Number(m[1]),
            character: who.name,
            skill: who.skill,
            action: 'Nocks an arrow and waits for the shot',
            confidence: 'high',
          },
        ]
      : [];
  });
  return JSON.stringify({ drafts });
}

/** MC.5: what the fake recognizer "hears", one line per speech segment, in a loop. */
export const E2E_SPEECH_LINES = [
  'We should find an herbalist before the canyon.',
  'Jake nocks an arrow and waits.',
];

/** A stand-in recognizer: each segment is the next scripted line (no model, no audio kept). */
export function e2eFakeSpeech(): SpeechToText {
  let n = 0;
  return {
    transcribe: () => Promise.resolve(E2E_SPEECH_LINES[n++ % E2E_SPEECH_LINES.length] ?? ''),
  };
}

/**
 * MC.6, TEST ONLY: Chromium's fake mic is one beep for everyone, so the fake
 * embedder scripts the voices by call order: the first two calls (the e2e
 * enrols Jake, then Miranda) are their voice prints; after that transcript
 * lines alternate a voice near Jake's and one near Miranda's, matching
 * E2E_SPEECH_LINES (the herbalist line is Jake's).
 */
export function e2eFakeSpeakers(): SpeakerEmbedder {
  const voices = [
    [1, 0, 0],
    [0, 1, 0],
  ];
  const lines = [
    [0.95, 0.1, 0.05],
    [0.1, 0.95, 0.05],
  ];
  let n = 0;
  return {
    embed: () => {
      const i = n++;
      return Promise.resolve([...(voices[i] ?? lines[(i - voices.length) % lines.length]!)]);
    },
  };
}

/**
 * MC.5 (D236), TEST ONLY: a speech model "downloaded" from a local archive
 * (`THE_SYSTEM_E2E_SPEECH_ARCHIVE`) into `<dataDir>/models`, loading the
 * fake recognizer, so the e2e suite can press Download with no network.
 */
export const E2E_SPEECH_ARCHIVE_ENV = 'THE_SYSTEM_E2E_SPEECH_ARCHIVE';

export function e2eFakeSpeechModel(archive: string, dataDir: string): SpeechModel {
  const bytes = readFileSync(archive);
  return new SpeechModel({
    dir: path.join(dataDir, 'models'),
    spec: {
      ...WHISPER_TINY_EN,
      url: 'https://e2e.invalid/speech-model.tar.bz2',
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.length,
    },
    fetch: (() => Promise.resolve(new Response(new Uint8Array(bytes)))) as typeof fetch,
    load: () => Promise.resolve(e2eFakeSpeech()),
  });
}

/** The fake pair when the env switch is exactly "1"; null otherwise. */
export function e2eFakeFromEnv(env: NodeJS.ProcessEnv): {
  cipher: SecretCipher;
  makeClient: (key: () => string | null, models: () => AiModelSettings) => AiClient;
  speech: SpeechToText;
  speakers: SpeakerEmbedder;
} | null {
  return env[E2E_FAKE_AI_ENV] === '1'
    ? {
        cipher: e2eFakeCipher,
        makeClient: e2eFakeClient,
        speech: e2eFakeSpeech(),
        speakers: e2eFakeSpeakers(),
      }
    : null;
}

/**
 * MD.1, TEST ONLY: a quick response that names the button, the line it
 * answers and the NPC, so the e2e can tell retargeting and edited
 * instructions reached the prompt. The strong model (Richer) says so.
 */
export function e2eQuickResponse(prompt: string, role: 'fast' | 'strong'): string {
  const field = (name: string) =>
    new RegExp(`^${name}: (.*)$`, 'mu').exec(prompt)?.[1]?.trim() ?? '';
  const button = field('Button');
  const line = field('Answer this line').replace(/^"|"$/gu, '');
  const npc = field('NPC in the scene');
  const instruction = field('Instruction');
  return [
    `SAY: ${role === 'strong' ? '(richer) ' : ''}${button} to "${line}"`,
    `- NPC: ${npc}`,
    `- Instruction: ${instruction}`,
    '- A pale glow pulses under the skin of the canyon',
  ].join('\n');
}

/**
 * MX.5, TEST ONLY: a dock question holding "DESCRIBE" gets a one-field draft
 * (Insert); one holding "FILL NPC" gets a fill block for the NPC form.
 * MX.6: one holding "BANDITS" gets three bestiary NPCs in the content format
 * plus a fourth that breaks a rule (grade "Z"), to be flagged in the preview.
 * QF.78: "what level is the party?" gets a plain answer that fits no field.
 */
export function e2eDockDraft(prompt: string): string | null {
  const asks = prompt.slice(prompt.lastIndexOf('The GM asks:'));
  if (asks.includes('what level is the party?')) return 'They are level 4.';
  // QF.79: a field draft that still carries Markdown, for Insert to strip.
  if (asks.includes('MARKDOWN'))
    return '## Tide archers\n\n**Reef archers** loose arrows with the tide:\n\n- patient\n- `wet`';
  if (asks.includes('DESCRIBE'))
    return 'Reef archers who loose arrows with the tide at their backs.';
  if (asks.includes('BANDITS')) {
    const npc = (name: string, level: number, grade = 'F') => ({
      name,
      label: 'River bandit',
      grade,
      level,
      tiers: [{ minRarity: 'common', text: `[River Bandit – lvl ${level}]` }],
      notes: `${name} works the ferry crossing.`,
    });
    return (
      'Three bandits for the river crossing, and a fourth for later.\n\n```json\n' +
      JSON.stringify(
        {
          format: 'the-system/content',
          version: 1,
          title: 'River crossing bandits',
          bestiary: [
            npc('Marrow Fen', 6),
            npc('Sall Reed', 5),
            npc('Old Tusk', 8),
            npc('Grey Kell', 9, 'Z'),
          ],
        },
        null,
        2,
      ) +
      '\n```'
    );
  }
  if (asks.includes('FILL NPC')) {
    return (
      'Here is a river bandit for this form.\n\n```json\n' +
      JSON.stringify(
        {
          fill: {
            Name: 'Marrow Fen',
            'Player label': 'Hooded bandit',
            'Identify text': 'A bandit of the river crossing, quick with a hooked knife.',
            'GM notes': 'Owes the ferryman; will sell out his crew for safe passage.',
            Level: '7',
          },
        },
        null,
        2,
      ) +
      '\n```'
    );
  }
  return null;
}
