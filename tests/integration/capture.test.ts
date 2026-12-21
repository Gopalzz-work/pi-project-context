import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { comparePrefix } from '../fixtures/replay.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

const inspect = '/context inspect';
const empty = 'No captured request';

test('inspection before chat shows no capture and sends no request', async () => {
  await withHost(async ({ cwd, env, agent, cli, wire }) => {
    installPlain(agent);
    const view = await drive(cwd, env, ['Cancel'], false, cli, inspect);
    expect(view.text.includes(empty)).toBe(true);
    expect(wire.requests.length).toBe(0);
    wire.check();
  });
}, 90_000);

const start = 'PROBE_36_START';
const end = 'PROBE_36_END';
const secret = 'synthetic-credential-36';

function ordered(text: string) {
  return text.includes(start) && text.indexOf(start) < text.indexOf(end);
}

test('inspection shows the latest prepared request without changing chat', async () => {
  await withHost(async ({ cwd, env, agent, cli, wire }) => {
    installPlain(agent);
    writeFileSync(join(cwd, 'sample.txt'), [start, 'Bearer ' + secret, end].join(' '));
    wire.replies.push([{ name: 'read', args: { path: 'sample.txt' } }]);
    const view = await drive(cwd, env, ['Clear captures', 'Cancel'], true, cli, inspect);
    wire.check();
    // One tool call, its result, then one user turn after inspection.
    expect(wire.requests.length).toBe(3);
    const result = wire.requestAt(1);
    const next = wire.requestAt(2);
    expect(JSON.stringify(wire.requestAt(0).input).includes(start)).toBe(false);
    const input = JSON.stringify(result.input);
    expect(ordered(input)).toBe(true);
    expect(input.includes(secret)).toBe(true);
    expect(comparePrefix(result, next)).toBeNull();
    expect(next.input.length - result.input.length).toBe(2);
    expect(JSON.stringify(next.input.at(-1)).includes('second')).toBe(true);

    for (const label of ['Prepared', 'offline/probe', 'openai-responses', 'HTTP 200']) {
      expect(view.text.includes(label)).toBe(true);
    }
    expect(/\d{2}:\d{2}/.test(view.text)).toBe(true);
    expect(ordered(view.text)).toBe(true);
    expect(view.text.includes(secret)).toBe(false);
    expect(view.text.includes('synthetic-only')).toBe(false);
    expect(view.text.indexOf(empty)).toBeGreaterThan(view.text.lastIndexOf(end));
    const cleared = view.text.slice(view.text.indexOf(empty));
    expect(cleared.includes(start)).toBe(false);
    expect(cleared.includes(end)).toBe(false);
  });
}, 90_000);

test('history masks credentials before retention and preserves ordinary text', async () => {
  const { captureHistory } = await import('../../extension/capture.ts');
  const history = captureHistory();
  history.record({
    headers: { Authorization: 'Bearer synthetic-header-36' },
    input: [{ text: start + ' Bearer ' + secret, nested: { apiKey: 'synthetic-key-36', password: 'synthetic-password-36' } }],
  }, 'offline/probe', 'openai-responses');
  const retained = JSON.stringify(history.all());
  expect(retained.includes(start)).toBe(true);
  for (const value of [secret, 'synthetic-header-36', 'synthetic-key-36', 'synthetic-password-36']) {
    expect(retained.includes(value)).toBe(false);
  }
});

test('history keeps the newest 20 observations in order and clears them', async () => {
  const { captureHistory } = await import('../../extension/capture.ts');
  const history = captureHistory();
  for (let i = 0; i < 21; i++) {
    history.record({ input: ['marker-' + i + '-end'] }, 'offline/probe', 'openai-responses');
  }
  const records = history.all();
  expect(records.length).toBe(20);
  for (const [index, record] of records.entries()) {
    expect(JSON.stringify(record).includes('marker-' + (index + 1) + '-end')).toBe(true);
  }
  history.clear();
  expect(history.all().length).toBe(0);
});

test('history bounds UTF-8 JSON to 128 KiB per record and 1 MiB in total', async () => {
  const { captureHistory } = await import('../../extension/capture.ts');
  const history = captureHistory();
  const record = (text: string) => history.record({ input: [text] }, 'offline/probe', 'openai-responses');
  record('é'.repeat(70 * 1024));
  expect(history.all()[0]?.omitted).toBe(true);
  expect(Buffer.byteLength(JSON.stringify(history.all()[0]))).toBeLessThanOrEqual(128 * 1024);
  history.clear();

  // Twelve 96 KiB entries exceed the byte limit before the count limit.
  for (let i = 0; i < 12; i++) record('entry-' + i + '-end' + 'é'.repeat(48 * 1024));
  const records = history.all();
  expect(Buffer.byteLength(JSON.stringify(records))).toBeLessThanOrEqual(1024 * 1024);
  expect(records.length).toBe(10);
  expect(JSON.stringify(records[0]).includes('entry-2-end')).toBe(true);
  expect(JSON.stringify(records.at(-1)).includes('entry-11-end')).toBe(true);
});
