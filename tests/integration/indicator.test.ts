import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';

test('the indicator updates after a reply and compaction, then stays off without changing native requests', async () => {
  await withHost(async ({ cwd, root, agent, run, wire }) => {
    const probe = join(import.meta.dir, '../fixtures/indicator-probe.mjs');
    const extension = join(import.meta.dir, '../../extension/index.ts');
    const project = join(cwd, '.pi');
    mkdirSync(project);
    const settings = JSON.stringify({ compaction: { keepRecentTokens: 0, reserveTokens: 20_000 } });
    writeFileSync(join(project, 'settings.json'), settings);
    const header = { type: 'session', version: 3, id: 'fixed-session', timestamp: '2026-01-01T00:00:00.000Z', cwd };
    async function replay(name: string, ...extensions: string[]) {
      const file = join(root, name + '.jsonl');
      writeFileSync(file, JSON.stringify(header) + '\n', { flag: 'wx' });
      wire.requests.length = 0;
      await run([probe, file, ...extensions]);
      // One chat request, one manual summary and one chat request after disable.
      expect(wire.requests.length).toBe(3);
      expect(readFileSync(join(project, 'settings.json'), 'utf8') === settings).toBe(true);
      expect(existsSync(join(agent, 'settings.json'))).toBe(false);
      for (const dir of [project, agent]) expect(existsSync(join(dir, 'mcp.json'))).toBe(false);
      return wire.requests.slice();
    }
    const native = await replay('native');
    const actual = await replay('indicator', extension);
    native.forEach((request, i) => {
      expect(JSON.stringify(request) === JSON.stringify(actual[i])).toBe(true);
    });
    expect(JSON.parse(readFileSync(join(cwd, 'indicator.trace'), 'utf8'))).toEqual({
      initiallyOff: true, visible: true, dialogs: 0, footerChanges: 0, foreignUpdates: 0,
      reply: true, capacity: true, threshold: true, unknown: true, cleared: true, staysOff: true,
    });
  });
}, 90_000);
