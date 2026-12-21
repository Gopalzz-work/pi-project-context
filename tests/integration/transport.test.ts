import { serve } from 'bun';
import { expect, test } from 'bun:test';
import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

function success() {
  const response = { id: 'resp_probe', model: 'probe', status: 'completed', output: [],
    usage: { input_tokens: 10, output_tokens: 0, total_tokens: 10 } };
  const event = { type: 'response.completed', sequence_number: 0, response };
  return new Response(`event: response.completed\ndata: ${JSON.stringify(event)}\n\n`, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

const canary = 'synthetic-error-40';

async function inspect(scenario: 'retry' | 'timeout' | 'reject') {
  await withHost(async ({ agent, cwd, env, cli }) => {
    installPlain(agent);
    let calls = 0;
    const server = serve({
      hostname: '127.0.0.1', port: 0,
      async fetch() {
        if (++calls !== 1) return success();
        if (scenario === 'timeout') {
          await new Promise(resolve => setTimeout(resolve, 4000));
          return success();
        }
        return new Response(canary, {
          status: scenario === 'retry' ? 429 : 400,
          headers: { 'retry-after-ms': '10', 'x-probe': canary },
        });
      },
    });
    try {
      writeFileSync(join(agent, 'models.json'), JSON.stringify({ providers: { offline: {
        baseUrl: `http://127.0.0.1:${server.port}/v1`, api: 'openai-responses',
        apiKey: 'synthetic-only', models: [{ id: 'probe' }],
      } } }));
      writeFileSync(join(agent, 'settings.json'), JSON.stringify({
        retry: { enabled: false, provider: {
          maxRetries: scenario === 'retry' ? 1 : 0, timeoutMs: scenario === 'timeout' ? 500 : 3000,
        } },
      }));
      const view = await drive(cwd, env, ['Cancel'], true, cli, '/context inspect');
      // The driver sends one more turn after Cancel.
      expect(calls).toBe(scenario === 'retry' ? 3 : 2);
      expect(view.text.includes(canary)).toBe(false);
      const title = view.text.split(' Cancel')[0] ?? '';
      for (const label of ['Prepared', 'delivery unknown', 'attempts unknown']) {
        expect(title.includes(label), label).toBe(true);
      }
      expect(title.includes('failed')).toBe(scenario !== 'retry');
      const statuses = title.match(/HTTP \d{3}/g) ?? [];
      if (scenario === 'retry') expect(statuses).toEqual(['HTTP 429', 'HTTP 200']);
      else if (scenario === 'reject') expect(statuses).toEqual(['HTTP 400']);
      else expect(statuses).toEqual([]);
    } finally {
      await server.stop(true);
    }
  });
}

test('inspection distinguishes provider retries from prepared requests', () => inspect('retry'), 90_000);
test('inspection shows failure without HTTP status after timeout', () => inspect('timeout'), 90_000);
test('inspection shows HTTP rejection without response secrets', () => inspect('reject'), 90_000);

function installOrdered(agent: string, control: string, first: boolean) {
  installPlain(agent);
  // Keep both handlers outside automatic discovery. Directory order is not portable.
  const extension = join(agent, 'extension');
  renameSync(join(agent, 'extensions/extension'), extension);
  const probe = join(import.meta.dir, '../fixtures', control);
  const manager = join(extension, 'index.ts');
  writeFileSync(join(agent, 'settings.json'), JSON.stringify({
    extensions: first ? [probe, manager] : [manager, probe], retry: { enabled: false },
  }));
}

test('a later handler changes the serialized model after preparation', async () => {
  await withHost(async ({ agent, cwd, env, cli, wire }) => {
    installOrdered(agent, 'provider-rewrite.ts', false);
    wire.rejectModel('summary');
    const view = await drive(cwd, env, ['Cancel'], true, cli, '/context inspect');
    wire.check();
    expect(wire.requests.length).toBe(2);
    expect(wire.requestAt(0).model === 'summary').toBe(true);
    expect(/model · \d+ B · "probe"/.test(view.text)).toBe(true);
    expect(view.text.includes('HTTP 400')).toBe(true);
    expect(view.text.includes('delivery unknown')).toBe(true);
  });
}, 90_000);

test('serialization failure shows no receipt or status and sends nothing', async () => {
  await withHost(async ({ agent, cwd, env, cli, wire }) => {
    installOrdered(agent, 'transport-control.ts', false);
    const view = await drive(cwd, { ...env, PROBE_SERIALIZATION_FAILURE: '1' }, ['Cancel'], true, cli, '/context inspect');
    wire.check();
    expect(wire.requests.length).toBe(0);
    const title = view.text.split(' Cancel')[0] ?? '';
    expect(title.includes('Prepared')).toBe(true);
    expect(title.includes('failed')).toBe(true);
    expect(title.includes('delivery unknown')).toBe(true);
    expect(/HTTP \d{3}/.test(title)).toBe(false);
  });
}, 90_000);

test('inspection identifies incremental input and transport coverage gaps', async () => {
  await withHost(async ({ agent, cwd, env, cli, wire }) => {
    installOrdered(agent, 'transport-control.ts', true);
    const view = await drive(cwd, env, ['Cancel'], true, cli, '/context inspect');
    wire.check();
    expect(wire.requests.length).toBe(2);
    const request = wire.requestAt(0);
    expect('previous_response_id' in request && request.previous_response_id === 'resp_prior').toBe(true);
    const title = view.text.split(' Cancel')[0] ?? '';
    const missing = ['incremental', 'WebSocket', 'compaction'].filter(label => !title.includes(label));
    expect(missing).toEqual([]);
  });
}, 90_000);
