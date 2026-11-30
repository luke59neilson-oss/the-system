// The live AI client: Anthropic's Messages API with the GM's own key (MC.1).
// Only used at the table; build runs and tests inject a fake `fetch` or use
// FixtureAiClient, and never call the paid API (LOOP Hard rules).
import {
  AiError,
  MAX_TOOL_ROUNDS,
  redactKey,
  type AiClient,
  type AiUsage,
  type AiModelSettings,
  type AiReply,
  type AiRequest,
} from './client';

export const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
export const ANTHROPIC_VERSION = '2023-06-01';

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

interface MessagesReply {
  model?: unknown;
  content?: unknown;
  stop_reason?: unknown;
  usage?: {
    input_tokens?: unknown;
    output_tokens?: unknown;
    cache_creation_input_tokens?: unknown;
    cache_read_input_tokens?: unknown;
  };
}

/** MX.3: the cache counts of a reply's usage, when the API reports them. */
export function cacheUsage(
  u:
    | {
        cache_creation_input_tokens?: unknown;
        cache_read_input_tokens?: unknown;
      }
    | undefined,
): { cacheWriteTokens?: number; cacheReadTokens?: number } {
  const out: { cacheWriteTokens?: number; cacheReadTokens?: number } = {};
  if (typeof u?.cache_creation_input_tokens === 'number' && u.cache_creation_input_tokens > 0) {
    out.cacheWriteTokens = u.cache_creation_input_tokens;
  }
  if (typeof u?.cache_read_input_tokens === 'number' && u.cache_read_input_tokens > 0) {
    out.cacheReadTokens = u.cache_read_input_tokens;
  }
  return out;
}

export class AnthropicClient implements AiClient {
  constructor(
    private readonly key: () => string | null,
    private readonly models: () => AiModelSettings,
    private readonly fetchImpl: Fetch = (url, init) => fetch(url, init),
    /** A stalled network must not hang the GM's panel (MC.1 review round 2, M1). */
    private readonly timeoutMs = 60_000,
  ) {}

  async complete(request: AiRequest): Promise<AiReply> {
    const key = this.key();
    if (key === null) {
      throw new AiError('No API key is set: add one in Co-DM settings', 'no-key');
    }
    const model = request.model ?? this.models()[request.role];
    const base = {
      model,
      max_tokens: request.maxTokens,
      // MX.3: the context block carries the prompt-cache marker.
      system:
        request.context === undefined
          ? request.system
          : [
              { type: 'text', text: request.system },
              { type: 'text', text: request.context, cache_control: { type: 'ephemeral' } },
            ],
    };
    const tools = request.tools && request.tools.length > 0 ? request.tools : null;
    if (tools === null || !request.runTool) {
      const res = await this.send(key, request, {
        ...base,
        messages: request.messages,
        ...(request.onText ? { stream: true } : {}),
      });
      if (request.onText) return readStream(res, model, request.onText, key);
      return (await parseReply(res, model)).reply;
    }
    return this.withTools(key, request, base, tools, request.runTool);
  }

  /**
   * MX.3 (D356): the tool loop. While the model stops to call a tool, run it
   * and send the results back; after `maxToolRounds` rounds the model is told
   * to answer (`tool_choice: none`). Not streamed: the whole answer is passed
   * to `onText` once at the end. Usage is summed over the rounds, and a
   * failure after a billed round reports what was used.
   */
  private async withTools(
    key: string,
    request: AiRequest,
    base: Record<string, unknown>,
    tools: NonNullable<AiRequest['tools']>,
    runTool: NonNullable<AiRequest['runTool']>,
  ): Promise<AiReply> {
    const max = Math.max(0, request.maxToolRounds ?? MAX_TOOL_ROUNDS);
    const messages: unknown[] = [...request.messages];
    let used: AiUsage | null = null;
    let lastModel = String(base.model);
    for (let round = 0; ; round++) {
      const last = round >= max;
      let parsed: { reply: AiReply; blocks: unknown[] };
      try {
        const res = await this.send(key, request, {
          ...base,
          messages,
          tools,
          ...(last ? { tool_choice: { type: 'none' } } : {}),
        });
        parsed = await parseReply(res, String(base.model));
      } catch (e) {
        if (e instanceof AiError && used !== null && !e.partial) {
          throw new AiError(e.message, e.kind, { text: '', model: lastModel, usage: used });
        }
        throw e;
      }
      const { reply, blocks } = parsed;
      lastModel = reply.model;
      used = used === null ? reply.usage : addUsage(used, reply.usage);
      const calls = blocks.filter(isToolUse);
      if (last || reply.stopReason !== 'tool_use' || calls.length === 0) {
        if (request.onText && reply.text !== '') request.onText(reply.text);
        return { ...reply, usage: used };
      }
      messages.push({ role: 'assistant', content: blocks });
      messages.push({
        role: 'user',
        content: calls.map((c) => {
          try {
            return { type: 'tool_result', tool_use_id: c.id, content: runTool(c.name, c.input) };
          } catch (e) {
            const why = e instanceof Error ? e.message : String(e);
            return {
              type: 'tool_result',
              tool_use_id: c.id,
              content: `The tool failed: ${why}`,
              is_error: true,
            };
          }
        }),
      });
    }
  }

  private async send(key: string, request: AiRequest, body: unknown): Promise<Response> {
    const timeoutMs = request.timeoutMs ?? this.timeoutMs;
    let res: Response;
    try {
      res = await this.fetchImpl(ANTHROPIC_URL, {
        method: 'POST',
        signal: request.signal
          ? AbortSignal.any([AbortSignal.timeout(timeoutMs), request.signal])
          : AbortSignal.timeout(timeoutMs),
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(body),
      });
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      throw new AiError(`Could not reach the API: ${redactKey(why, key)}`, 'network');
    }
    if (!res.ok) {
      const text = redactKey(await res.text().catch(() => ''), key).slice(0, 300);
      const kind =
        res.status === 401 || res.status === 403
          ? 'auth'
          : res.status === 429 || res.status === 529
            ? 'rate-limit'
            : 'bad-reply';
      const lead =
        kind === 'auth'
          ? 'The API refused the key'
          : kind === 'rate-limit'
            ? 'The API is busy or rate-limited; try again shortly'
            : `The API answered ${res.status}`;
      throw new AiError(text ? `${lead} (${text})` : lead, kind);
    }
    return res;
  }
}

interface ToolUse {
  readonly type: 'tool_use';
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
}

const isToolUse = (b: unknown): b is ToolUse =>
  typeof b === 'object' &&
  b !== null &&
  (b as { type?: unknown }).type === 'tool_use' &&
  typeof (b as { id?: unknown }).id === 'string' &&
  typeof (b as { name?: unknown }).name === 'string';

/** MX.3: two rounds' usage added together (cache counts kept only when non-zero). */
export function addUsage(a: AiUsage, b: AiUsage): AiUsage {
  const write = (a.cacheWriteTokens ?? 0) + (b.cacheWriteTokens ?? 0);
  const read = (a.cacheReadTokens ?? 0) + (b.cacheReadTokens ?? 0);
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    ...(write > 0 ? { cacheWriteTokens: write } : {}),
    ...(read > 0 ? { cacheReadTokens: read } : {}),
  };
}

/** A whole (not streamed) Messages reply: the reply and its raw content blocks. */
async function parseReply(
  res: Response,
  model: string,
): Promise<{ reply: AiReply; blocks: unknown[] }> {
  const data = (await res.json().catch(() => null)) as MessagesReply | null;
  const blocks = Array.isArray(data?.content) ? (data.content as unknown[]) : null;
  const input = data?.usage?.input_tokens;
  const output = data?.usage?.output_tokens;
  if (blocks === null || typeof input !== 'number' || typeof output !== 'number') {
    throw new AiError('The API reply was not in the expected shape', 'bad-reply');
  }
  const text = blocks
    .map((b) =>
      typeof b === 'object' && b !== null && (b as { type?: unknown }).type === 'text'
        ? String((b as { text?: unknown }).text ?? '')
        : '',
    )
    .join('');
  return {
    blocks,
    reply: {
      text,
      model: typeof data?.model === 'string' ? data.model : model,
      usage: { inputTokens: input, outputTokens: output, ...cacheUsage(data?.usage) },
      ...(typeof data?.stop_reason === 'string' ? { stopReason: data.stop_reason } : {}),
    },
  };
}

/**
 * MD.1: reads a streamed Messages reply (server-sent events), passing each
 * text delta on as it arrives; resolves with the whole text and the usage.
 */
export async function readStream(
  res: Response,
  fallbackModel: string,
  onText: (delta: string) => void,
  key?: string,
): Promise<AiReply> {
  if (!res.body) throw new AiError('The API reply was not in the expected shape', 'bad-reply');
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let model = fallbackModel;
  let input: number | null = null;
  let output: number | null = null;
  let stopped = false;
  let stopReason: string | null = null;
  let cache: { cacheWriteTokens?: number; cacheReadTokens?: number } = {};
  const handle = (data: string) => {
    let event: {
      type?: unknown;
      message?: {
        model?: unknown;
        usage?: {
          input_tokens?: unknown;
          output_tokens?: unknown;
          cache_creation_input_tokens?: unknown;
          cache_read_input_tokens?: unknown;
        };
      };
      delta?: { type?: unknown; text?: unknown; stop_reason?: unknown };
      usage?: { output_tokens?: unknown; input_tokens?: unknown };
      error?: { message?: unknown };
    };
    try {
      event = JSON.parse(data) as typeof event;
    } catch {
      return;
    }
    if (event.type === 'message_start') {
      if (typeof event.message?.model === 'string') model = event.message.model;
      const u = event.message?.usage;
      cache = cacheUsage(u);
      if (typeof u?.input_tokens === 'number') input = u.input_tokens;
      if (typeof u?.output_tokens === 'number') output = u.output_tokens;
    } else if (event.type === 'content_block_delta') {
      if (event.delta?.type === 'text_delta' && typeof event.delta.text === 'string') {
        text += event.delta.text;
        onText(event.delta.text);
      }
    } else if (event.type === 'message_delta') {
      if (typeof event.delta?.stop_reason === 'string') stopReason = event.delta.stop_reason;
      if (typeof event.usage?.output_tokens === 'number') output = event.usage.output_tokens;
      if (typeof event.usage?.input_tokens === 'number') input = event.usage.input_tokens;
    } else if (event.type === 'message_stop') {
      stopped = true;
    } else if (event.type === 'error') {
      const why = typeof event.error?.message === 'string' ? event.error.message : 'stream error';
      throw new AiError(`The API stopped mid-answer (${redactKey(why, key)})`, 'bad-reply');
    }
  };
  const drain = (final: boolean) => {
    const parts = buffer.split(/\r?\n\r?\n/u);
    buffer = final ? '' : (parts.pop() ?? '');
    for (const part of parts) {
      const data = part
        .split(/\r?\n/u)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n');
      if (data !== '') handle(data);
    }
  };
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      drain(false);
    }
  } catch (e) {
    // Billed once the message started: report what was used (MD.1 review M2).
    const partial: AiReply | undefined =
      input === null
        ? undefined
        : {
            text,
            model,
            usage: {
              ...cache,
              inputTokens: input,
              outputTokens: Math.max(output ?? 0, Math.ceil(text.length / 4)),
            },
          };
    if (e instanceof AiError) throw new AiError(e.message, e.kind, partial);
    const why = e instanceof Error ? e.message : String(e);
    throw new AiError(`The answer was cut off: ${redactKey(why, key)}`, 'network', partial);
  }
  buffer += decoder.decode();
  drain(true);
  if (!stopped || input === null || output === null) {
    throw new AiError('The API answer ended early', 'bad-reply');
  }
  return {
    text,
    model,
    usage: { inputTokens: input, outputTokens: output, ...cache },
    ...(stopReason !== null ? { stopReason } : {}),
  };
}
