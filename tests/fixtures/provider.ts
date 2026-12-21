import { serve } from 'bun';
import type { RequestSections } from './replay.ts';

export interface Invocation {
  name: string;
  args: Record<string, unknown>;
}

function isRequest(value: unknown): value is RequestSections {
  return typeof value === 'object' && value !== null &&
    'model' in value && typeof value.model === 'string' &&
    (!('tools' in value) || Array.isArray(value.tools)) && 'input' in value && Array.isArray(value.input) &&
    (!('instructions' in value) || typeof value.instructions === 'string') &&
    (!('prompt_cache_key' in value) || typeof value.prompt_cache_key === 'string');
}

type Usage = { input_tokens: number; input_tokens_details: { cached_tokens: number }; output_tokens: number; total_tokens: number };
const standard: Usage = { input_tokens: 10, input_tokens_details: { cached_tokens: 0 }, output_tokens: 2, total_tokens: 12 };

function events(turn: number, reply: Invocation[] | string, usage: Usage | null = standard) {
  const calls = typeof reply === 'string' ? [] : reply;
  const output = calls.length ? calls.map(({ name, args }, index) => ({
    type: 'function_call', id: `fc_${turn}_${index}`, call_id: `call_${turn}_${index}`,
    status: 'completed', name, arguments: JSON.stringify(args),
  })) : [{
    type: 'message', id: `msg_${turn}`, role: 'assistant', status: 'completed',
    content: [{ type: 'output_text', text: typeof reply === 'string' ? reply : 'done', annotations: [] }],
  }];
  const response = { id: `resp_${turn}`, model: 'probe', object: 'response' };
  return [
    { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
    ...output.map((item, output_index) => ({ type: 'response.output_item.done', output_index, item })),
    { type: 'response.completed', response: { ...response, status: 'completed', output,
      usage: usage ?? undefined } },
  ].map((event, sequence_number) => `event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number })}\n\n`).join('');
}

export function provider() {
  const requests: RequestSections[] = [];
  const replies: (Invocation[] | string)[] = [];
  const outcomes: (Usage | null | 'retry')[] = [];
  let invalid = false;
  let rejected: string | undefined;
  const server = serve({
    hostname: '127.0.0.1', port: 0,
    async fetch(request) {
      const raw = await request.text();
      const value: unknown = JSON.parse(raw);
      // Refuse to compare re-encoded sections if encoding would change even one byte.
      if (!isRequest(value) || JSON.stringify(value) !== raw) {
        invalid = true;
        return new Response(null, { status: 400 });
      }
      const turn = requests.push(value);
      if (value.model === rejected) return new Response(null, { status: 400 });
      const outcome = outcomes.shift();
      if (outcome === 'retry') return new Response(null, { status: 429, headers: { 'retry-after-ms': '10' } });
      return new Response(events(turn, replies.shift() ?? [], outcome), {
        headers: { 'Content-Type': 'text/event-stream', Connection: 'close' },
      });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}/v1`, requests, replies, outcomes,
    requestAt(index: number) {
      const request = requests[index];
      if (!request) throw Error(`Missing request at index ${index}`);
      return request;
    },
    rejectModel(id: string) { rejected = id; },
    check() { if (invalid || replies.length || outcomes.length) throw Error('Invalid wire encoding or missing requests'); },
    close: () => server.stop(true),
  };
}
