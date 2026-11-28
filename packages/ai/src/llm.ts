import { z } from 'zod';

/**
 * Minimal OpenAI-compatible chat client (`POST {baseUrl}/chat/completions`).
 * JSON mode plus Zod validation works across compatible providers; the model's
 * output is untrusted and must pass the schema before anything uses it.
 */
export type LlmConfig = { apiKey: string; baseUrl: string; model: string; timeoutMs?: number };

export class LlmError extends Error {
  constructor(public readonly code: 'LLM_UNAVAILABLE' | 'LLM_BAD_OUTPUT', message: string) {
    super(message);
    this.name = 'LlmError';
  }
}

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
});

export async function completeJson<T extends z.ZodType>(input: {
  config: LlmConfig;
  system: string;
  user: string;
  schema: T;
  fetchImpl?: typeof fetch;
  maxTokens?: number;
}): Promise<z.infer<T>> {
  const messages = [{ role: 'system', content: input.system }, { role: 'user', content: input.user }];
  // One repair attempt: the model sees the validation error, never any secret or extra authority.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const content = await chat(input, messages);
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      parsed = undefined;
    }
    const result = input.schema.safeParse(parsed);
    if (result.success) return result.data;
    messages.push({ role: 'assistant', content: content.slice(0, 8000) });
    messages.push({
      role: 'user',
      content: `Your JSON did not match the required schema: ${z.prettifyError(result.error).slice(0, 1500)}. Reply with corrected JSON only.`,
    });
  }
  throw new LlmError('LLM_BAD_OUTPUT', 'Model output failed schema validation twice');
}

async function chat(
  input: { config: LlmConfig; fetchImpl?: typeof fetch; maxTokens?: number },
  messages: Array<{ role: string; content: string }>,
): Promise<string> {
  const url = `${input.config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  let response: Response;
  try {
    response = await (input.fetchImpl ?? fetch)(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(input.config.timeoutMs ?? 60_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${input.config.apiKey}` },
      body: JSON.stringify({
        model: input.config.model,
        messages,
        response_format: { type: 'json_object' },
        temperature: 0.2,
        max_tokens: input.maxTokens ?? 2500,
      }),
    });
  } catch (error) {
    throw new LlmError('LLM_UNAVAILABLE', error instanceof Error ? error.message : 'request failed');
  }
  // Never echo the provider body: it may contain request details.
  if (!response.ok) throw new LlmError('LLM_UNAVAILABLE', `LLM HTTP ${response.status}`);
  const body = completionSchema.safeParse(await response.json().catch(() => null));
  const content = body.success ? body.data.choices[0]!.message.content : null;
  if (!content) throw new LlmError('LLM_BAD_OUTPUT', 'Empty completion');
  return content;
}
