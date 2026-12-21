import { serve } from 'bun';
import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Step } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const usage = '/context usage';
const first: Step = { type: 'prompt', message: 'first' };
const second: Step = { type: 'prompt', message: 'second' };

async function inspect(host: Host, requests: number, ...steps: Step[]) {
  const { agent, cwd, env, cli, wire } = host;
  installPlain(agent);
  const count = steps.filter(step => step === usage).length;
  const view = await drive(cwd, env, Array<string>(count).fill('Cancel'), false, cli, steps);
  wire.check();
  expect(wire.requests.length).toBe(requests);
  expect(view.menus.length).toBe(count);
  return view.menus;
}

function checkLabels(title: string | undefined, labels: string[]) {
  for (const label of labels) expect(title?.includes(label), label).toBe(true);
}

const reported = ['Reported', 'Session', 'input 10', 'output 2', 'cache read 0', 'cache write unavailable'];

test('usage shows reported counters and distinguishes zero from unsupported cache writes', async () => {
  await withHost(async host => {
    const [menu] = await inspect(host, 1, first, usage);
    checkLabels(menu?.title, reported);
  });
}, 90_000);

test('usage does not report missing counters as zero', async () => {
  await withHost(async host => {
    host.wire.outcomes.push(null);
    const [menu, mixed] = await inspect(host, 2, first, usage, second, usage);
    checkLabels(menu?.title, ['input unavailable', 'output unavailable', 'cache read unavailable', 'cache write unavailable']);
    expect(/partial/i.test(mixed?.title ?? '')).toBe(true);
    checkLabels(mixed?.title, ['input 10', 'output 2']);
    expect(/(?:input|output|cache read|cache write) 0\b/i.test(menu?.title ?? '')).toBe(false);
  });
}, 90_000);

test('usage separates the latest response from session totals and counts cached input once', async () => {
  await withHost(async host => {
    // Responses includes the four cached tokens in its 11 input tokens.
    host.wire.outcomes.push(
      { input_tokens: 11, input_tokens_details: { cached_tokens: 4 }, output_tokens: 3, total_tokens: 14 },
    );
    const [menu] = await inspect(host, 2, first, second, usage);
    checkLabels(menu?.title, ['Reported', 'Session', 'input 17', 'output 5', 'cache read 4']);
    checkLabels(menu?.options.find(row => row.startsWith('#1')), ['input 7', 'output 3', 'cache read 4']);
    checkLabels(menu?.options.find(row => row.startsWith('#2')), ['input 10', 'output 2', 'cache read 0']);
  });
}, 90_000);

test('normalized counters retain zero without claiming provider support', async () => {
  await withHost(async host => {
    let calls = 0;
    const server = serve({
      hostname: '127.0.0.1', port: 0,
      fetch() {
        calls++;
        const chunk = { id: 'sample', object: 'chat.completion.chunk', model: 'probe', created: 1,
          choices: [{ index: 0, delta: { role: 'assistant', content: 'done' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 10, completion_tokens: 0, total_tokens: 10, prompt_tokens_details: { cached_tokens: 0 } } };
        return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
      },
    });
    try {
      writeFileSync(join(host.agent, 'models.json'), JSON.stringify({ providers: { offline: {
        baseUrl: `http://127.0.0.1:${server.port}/v1`, api: 'openai-completions', apiKey: 'synthetic-only', models: [{ id: 'probe' }],
      } } }));
      const [menu] = await inspect(host, 0, first, usage);
      expect(calls).toBe(1);
      checkLabels(menu?.title, ['input 10', 'output 0', 'cache read 0', 'normalized']);
      checkLabels(menu?.options.find(row => row.startsWith('#1')), ['output 0', 'normalized']);
    } finally { await server.stop(true); }
  });
}, 90_000);

test('usage counts the successful response once after HTTP 429', async () => {
  await withHost(async host => {
    host.wire.outcomes.push('retry');
    writeFileSync(join(host.agent, 'settings.json'), JSON.stringify({
      retry: { enabled: false, provider: { maxRetries: 1 } },
    }));
    const [menu] = await inspect(host, 2, first, usage);
    checkLabels(menu?.title, reported);
    expect(menu?.options.filter(row => row.startsWith('#')).length).toBe(1);
  });
}, 90_000);

test('usage keeps chat totals across compaction and resets them in a new session', async () => {
  await withHost(async host => {
    writeFileSync(join(host.agent, 'settings.json'), JSON.stringify({ compaction: { keepRecentTokens: 0 } }));
    const [compacted, fresh] = await inspect(host, 2, first, { type: 'compact' }, usage, { type: 'new_session' }, usage);
    checkLabels(compacted?.title, ['Session', 'input 10', 'output 2']);
    expect(/compaction|summar/i.test(compacted?.title ?? '')).toBe(true);
    checkLabels(fresh?.title, ['input unavailable', 'output unavailable']);
    expect(fresh?.options.some(row => row.startsWith('#'))).toBe(false);
  });
}, 90_000);
