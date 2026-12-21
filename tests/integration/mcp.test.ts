import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { mcpServer } from '../fixtures/mcp-server.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Answer } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const read = (path: string) => readFileSync(path, 'utf8');
const marker = 'synthetic-private-48';

async function edit({ cwd, env, cli, wire }: Host, ...answers: Answer[]) {
  const before = wire.requests.length;
  const { text } = await drive(cwd, env, answers, false, cli, '/context mcp', false, true);
  expect(wire.requests.length).toBe(before);
  expect(text.includes(marker)).toBe(false);
  return text;
}

async function launch({ cli, run }: Host) {
  await run([cli, '--approve', '--no-session', '--model', 'offline/probe', '-p', 'test']);
}

for (const field of ['env', 'headers']) {
  for (const reference of ['${TOKEN}', '$1']) {
    test(`visual MCP rejects ${reference} in ${field} before preview`, async () => {
      await withHost(async host => {
        installPlain(host.agent);
        mkdirSync(join(host.cwd, '.pi'));
        const file = join(host.cwd, '.pi/mcp.json');
        const connection = field === 'env' ? { command: 'node' } : { url: 'http://127.0.0.1:1/mcp' };
        const original = JSON.stringify({ mcpServers: { sample: { ...connection, enabled: false } } });
        writeFileSync(file, original);
        const text = await edit(host, 'Server sample', 'Edit', field, 'Add key', 'SAMPLE',
          'Edit', reference, 'Back', 'Back', 'Cancel');
        expect(/use an environment reference|invalid|must be|use \$/i.test(text)).toBe(true);
        // The key appears in the editor title, but must not appear in the next menu.
        expect(text.match(/SAMPLE · masked/g)).toHaveLength(1);
        expect(read(file)).toBe(original);
      });
    }, 90_000);
  }
}

test('Disable and Reset change HTTP startup without copying inherited headers', async () => {
  const http = mcpServer();
  try {
    await withHost(async host => {
      installPlain(host.agent);
      const inherited = join(host.agent, 'mcp.json');
      const original = JSON.stringify({ mcpServers: {
        sample: { url: http.url, headers: { Authorization: marker }, exposure: 'direct' },
      } });
      writeFileSync(inherited, original);
      mkdirSync(join(host.cwd, '.pi'));
      const file = join(host.cwd, '.pi/mcp.json');
      const other = { command: 'node', enabled: false, args: ['--version'] };
      writeFileSync(file, JSON.stringify({ mcpServers: { other } }));

      const preview = await edit(host, 'Server sample', 'Disable', 'Preview', true);
      expect(/restart/i.test(preview)).toBe(true);
      expect(http.counts.list).toBeGreaterThan(0);
      expect(read(file).includes(marker)).toBe(false);
      expect(isDeepStrictEqual(JSON.parse(read(file)), {
        mcpServers: { other, sample: { enabled: false } },
      })).toBe(true);
      expect(read(inherited) === original).toBe(true);
      const before = http.counts.requests;
      await launch(host);
      expect(http.counts.requests).toBe(before);

      await edit(host, 'Server sample', 'Reset', 'Preview', true);
      expect(isDeepStrictEqual(JSON.parse(read(file)), { mcpServers: { other } })).toBe(true);
      expect(read(inherited) === original).toBe(true);
      const lists = http.counts.list;
      await launch(host);
      expect(http.counts.list).toBeGreaterThan(lists);
    });
  } finally {
    http.close();
  }
}, 260_000);

test('Disable and Reset stop and restore inherited stdio discovery', async () => {
  await withHost(async host => {
    installPlain(host.agent);
    const counter = join(host.root, 'lists');
    writeFileSync(counter, '');
    const inherited = join(host.agent, 'mcp.json');
    const original = JSON.stringify({ mcpServers: { sample: {
      command: 'node', args: [join(import.meta.dir, '../fixtures/mcp-stdio.mjs'), counter],
      env: { SAMPLE_TOKEN: marker }, cwd: host.cwd, exposure: 'direct',
    } } });
    writeFileSync(inherited, original);
    await launch(host);
    expect(read(counter).includes('1')).toBe(true);
    await edit(host, 'Server sample', 'Disable', 'Preview', true);
    const file = join(host.cwd, '.pi/mcp.json');
    expect(isDeepStrictEqual(JSON.parse(read(file)), {
      mcpServers: { sample: { enabled: false } },
    })).toBe(true);
    const count = read(counter).length;
    await launch(host);
    expect(read(counter).length).toBe(count);
    await edit(host, 'Server sample', 'Reset', 'Preview', true);
    expect(read(file).includes(marker)).toBe(false);
    expect(read(inherited) === original).toBe(true);
    expect(read(counter).length).toBe(count);
    await launch(host);
    expect(read(counter).slice(count).includes('1')).toBe(true);
  });
}, 300_000);

test('Add HTTP connects only after restart and Add stdio preserves the HTTP server', async () => {
  const http = mcpServer();
  try {
    await withHost(async host => {
      installPlain(host.agent);
      const outcome = await edit(host, 'Add HTTP', 'sample', http.url, 'Preview', true);
      expect(outcome.includes('Saved')).toBe(true);
      expect(JSON.parse(read(join(host.cwd, '.pi/mcp.json'))).mcpServers.sample.url === http.url).toBe(true);
      expect(http.counts.requests).toBe(0);
      // The first turn waits for direct tools only. Exercise the default codemode route.
      host.wire.replies.push([{ name: 'codemode', args: { code: 'return await tools.mcp__sample__pulse({})' } }]);
      await launch(host);
      host.wire.check();
      expect(http.counts.call).toBe(1);
      expect(http.counts.list).toBeGreaterThan(0);
      await edit(host, 'Add stdio', 'local', 'node', 'Preview', true);
      const { mcpServers } = JSON.parse(read(join(host.cwd, '.pi/mcp.json')));
      expect(mcpServers.sample.url === http.url).toBe(true);
      expect(mcpServers.local.command === 'node').toBe(true);
    });
  } finally {
    http.close();
  }
}, 210_000);
