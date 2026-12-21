import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];

function files(agent: string) {
  const dir = join(agent, 'pi-context-counts');
  return existsSync(dir) ? readdirSync(dir).map(name => join(dir, name)) : [];
}

async function visit(host: Host, project: string, action: 'Enable' | 'Disable' | 'Clear' | 'Cancel', turns: boolean, toolCalls = 0) {
  const { env, cli, wire } = host;
  const start = wire.requests.length;
  const answers = action === 'Cancel' ? [action] : ['Local history', action];
  const view = await drive(project, env, answers, turns, cli, '/context diff');
  wire.check();
  expect(wire.requests.length - start).toBe(turns ? 2 + toolCalls : 0);
  return view;
}

test('diff does not save counts by default or send a baseline prompt', async () => {
  await withHost(async host => {
    installPlain(host.agent);
    await visit(host, host.cwd, 'Cancel', true);
    expect(files(host.agent).length).toBe(0);
  });
}, 90_000);

const fields = new Set([
  'version', 'enabled', 'time', 'timestamp', 'count', 'total', 'tokens', 'bytes',
  'history', 'records', 'samples', 'categories', 'groups', 'totals',
  'Instructions', 'Messages', 'Tool declarations', 'MCP declarations',
  'Tool results', 'Discovery results', 'Summaries', 'Unclassified',
]);

function checkCounts(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) checkCounts(item);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      expect(fields.has(key)).toBe(true);
      checkCounts(child);
    }
  } else {
    expect(Number.isSafeInteger(value)).toBe(true);
  }
}

function counts(agent: string) {
  const documents = files(agent).map(path => {
    const raw = readFileSync(path, 'utf8');
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      throw Error('Invalid local history JSON');
    }
    checkCounts(value);
    return raw;
  });
  const snapshot = documents.join('\n');
  return {
    snapshot,
    observations: snapshot.match(/"Messages"\s*:/g)?.length ?? 0,
    hasResult: snapshot.includes('"Tool results"'),
  };
}

test('local history saves only counts from future observations and isolates projects after restart', async () => {
  await withHost(async host => {
    const { agent, cwd, wire } = host;
    installPlain(agent);
    const other = join(cwd, 'second project');
    mkdirSync(other);
    writeFileSync(join(cwd, 'probe45.txt'), 'PRIVATE_FILE_45');
    wire.replies.push([{ name: 'read', args: { path: 'probe45.txt' } }]);
    // The first turn reads a file. Only the second turn occurs after Enable.
    await visit(host, cwd, 'Enable', true, 1);
    const saved = counts(agent);
    expect(saved.observations).toBe(1);
    expect(saved.hasResult).toBe(true);

    await visit(host, other, 'Cancel', true);
    expect(counts(agent).snapshot === saved.snapshot).toBe(true);
    await visit(host, other, 'Enable', true);
    expect(counts(agent).observations).toBe(2);
    await visit(host, other, 'Clear', false);
    const remaining = counts(agent);
    expect(remaining.observations).toBe(1);
    expect(remaining.hasResult).toBe(true);

    await visit(host, cwd, 'Cancel', true);
    expect(counts(agent).observations).toBe(3);
    await visit(host, cwd, 'Clear', false);
    expect(counts(agent).observations).toBe(0);
  });
}, 180_000);

test('diff does not claim savings for a partial prepared request', async () => {
  await withHost(async host => {
    const { agent, cwd, wire } = host;
    installPlain(agent);
    await visit(host, cwd, 'Enable', true);
    writeFileSync(join(cwd, 'sample.txt'), 'secret=synthetic45');
    wire.replies.push([{ name: 'read', args: { path: 'sample.txt' } }]);
    const view = await visit(host, cwd, 'Disable', true, 1);
    expect(view.text.includes('synthetic45')).toBe(false);
    const history = view.menus[1];
    if (!history) throw Error('Missing local history menu');
    expect(/not comparable|partial|incomplete|unavailable/i.test([history.title, ...history.options].join(' '))).toBe(true);
    counts(agent);
  });
}, 180_000);

test('Disable stops local history across restarts without a baseline prompt', async () => {
  await withHost(async host => {
    const { agent, cwd } = host;
    installPlain(agent);
    await visit(host, cwd, 'Enable', true);
    expect(counts(agent).observations).toBe(1);
    await visit(host, cwd, 'Disable', false);
    const disabled = counts(agent);
    await visit(host, cwd, 'Cancel', true);
    expect(counts(agent).snapshot === disabled.snapshot).toBe(true);
  });
}, 180_000);
