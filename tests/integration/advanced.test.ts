import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Answer } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const marker = 'synthetic-inherited-50';
const read = (file: string) => readFileSync(file, 'utf8');

function editor({ cwd, agent, env, cli, wire }: Host, name: 'settings' | 'mcp', inherited: object, original?: object) {
  installPlain(agent);
  const global = join(agent, name + '.json');
  const file = join(cwd, '.pi', name + '.json');
  writeFileSync(global, JSON.stringify(inherited));
  if (original) {
    mkdirSync(join(cwd, '.pi'), { recursive: true });
    writeFileSync(file, JSON.stringify(original));
  }
  return {
    async open(prefills: object[], ...answers: Answer[]) {
      const before = existsSync(file) ? read(file) : undefined;
      const result = await drive(cwd, env, answers, false, cli, '/context ' + name, false, true, dialog => {
        expect((existsSync(file) ? read(file) : undefined) === before).toBe(true);
        if (dialog.method !== 'editor') return;
        expect(dialog.prefill?.includes(marker)).toBe(false);
        const expected = prefills.shift();
        expect(expected !== undefined && isDeepStrictEqual(JSON.parse(dialog.prefill ?? 'null'), expected)).toBe(true);
      });
      expect(prefills.length).toBe(0);
      expect(result.text.includes(marker)).toBe(false);
      expect(wire.requests.length).toBe(0);
      expect(read(global) === JSON.stringify(inherited)).toBe(true);
      expect(!existsSync(file) || !read(file).includes(marker)).toBe(true);
      return result;
    },
    check(expected?: object) {
      expect(existsSync(file)).toBe(expected !== undefined);
      if (expected) expect(isDeepStrictEqual(JSON.parse(read(file)), expected)).toBe(true);
    },
  };
}

test('settings JSON shares visual edits and resets in one project draft', async () => {
  await withHost(async host => {
    const original = { future: { keep: true }, compaction: { keepRecentTokens: 123 } };
    const ui = editor(host, 'settings', { deviceId: marker, quietStartup: false }, original);
    const visual = { ...original, quietStartup: true };
    // Omit the unknown field. Pi must retain it and warn before approval.
    const edited = { quietStartup: 'header', modelThinkingLevels: { 'offline/probe': 'low' },
      compaction: { keepRecentTokens: 123, reserveTokens: 512 } };
    const saved = { ...original, ...edited, compaction: original.compaction };
    const result = await ui.open([visual, saved], 'quietStartup', 'true', 'Advanced JSON', JSON.stringify(edited),
      'compaction', 'reserveTokens', 'Reset', 'Back', 'Advanced JSON', JSON.stringify(saved), 'Preview', true);
    expect(result.confirmations.length).toBe(1);
    expect(/restart/i.test(result.text)).toBe(true);
    expect(/unknown.*ignore/i.test(result.text)).toBe(true);
    ui.check(saved);
    await ui.open([saved], 'Advanced JSON', JSON.stringify(original), 'Preview', true);
    ui.check(original);
  });
}, 170_000);

const url = 'http://127.0.0.1:1/mcp';

test('MCP JSON and visual controls share replacements and narrow overrides without inherited headers', async () => {
  await withHost(async host => {
    const inherited = { mcpServers: { parent: { url, enabled: false, headers: { 'X-Test': marker } } } };
    const ui = editor(host, 'mcp', inherited);
    const visual = { mcpServers: { parent: { enabled: false } } };
    const local = { command: 'node', args: ['--version'], enabled: false };
    const web = { url, type: 'streamable-http', enabled: false, toolExposure: { 'a.*': 'hidden' } };
    const edited = { mcpServers: { parent: { exposure: 'direct' }, local, web } };
    const saved = { mcpServers: { local, web: { ...web, timeout: 12 } } };
    const masked = { mcpServers: { ...saved.mcpServers, local: { ...local, args: '[masked 0]' } } };
    const result = await ui.open([visual, masked], 'Server parent', 'Disable', 'Advanced JSON', JSON.stringify(edited),
      'Server web', 'Edit', 'timeout', 'Edit', '12', 'Back', 'Server parent', 'Reset',
      'Advanced JSON', JSON.stringify(masked), 'Preview', true);
    expect(result.confirmations.length).toBe(1);
    ui.check(saved);
    await ui.open([masked], 'Advanced JSON', JSON.stringify(visual), 'Preview', true);
    ui.check(visual);
  });
}, 170_000);

for (const name of ['settings', 'mcp'] as const) {
  test(name + ' JSON cancellation does not create a document', async () => {
    await withHost(async host => {
      const ui = editor(host, name, {});
      const edit = name === 'settings' ? { quietStartup: true } : { autoEnableCodemode: false };
      const result = await ui.open([{}], 'Advanced JSON', JSON.stringify(edit), 'Cancel');
      expect(result.confirmations.length).toBe(0);
      ui.check();
    });
  }, 90_000);

  test(name + ' rejects invalid JSON and returns to the parent with the previous draft', async () => {
    await withHost(async host => {
      const ui = editor(host, name, {});
      const valid = name === 'settings' ? { quietStartup: true } : { autoEnableCodemode: false };
      const invalid = name === 'settings' ? [
        { compaction: { reserveTokens: -1 } }, { defaultProjectTrust: 'always' },
      ] : [
        { mcpServers: { bad: { command: 'node', url } } }, { mcpServers: { bad: { url, auth: { provider: 'offline' } } } },
        { mcpServers: { bad: { url, oauth: { authServerMetadataUrl: 'https://example.invalid/?token=synthetic' } } } },
        { mcpServers: { bad: { url, timeoutt: 1 } } }, { autoEnableCodemod: false },
      ];
      const result = await ui.open([{}, valid, ...invalid.map(() => valid), valid],
        'Advanced JSON', JSON.stringify(valid), 'Advanced JSON', '{',
        ...invalid.flatMap(value => ['Advanced JSON', JSON.stringify(value)]),
        'Advanced JSON', JSON.stringify(valid), 'Cancel');
      expect(result.text.match(/Invalid/g)?.length).toBeGreaterThanOrEqual(1 + invalid.length);
      expect(result.confirmations.length).toBe(0);
      ui.check();
    });
  }, 90_000);
}
