import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';

test('/context resizes and inspects prepared requests without changing settings or provider input', async () => {
  await withHost(async ({ cwd, root, agent, run, wire }) => {
    const probe = join(import.meta.dir, '../fixtures/overview-probe.mjs');
    const project = join(cwd, '.pi');
    mkdirSync(project);
    const settings = JSON.stringify({ compaction: { enabled: false } });
    writeFileSync(join(project, 'settings.json'), settings);
    const header = { type: 'session', version: 3, id: 'fixed-session', timestamp: '2026-01-01T00:00:00.000Z', cwd };
    async function replay(name: string, ...extensions: string[]) {
      const file = join(root, name + '.jsonl');
      writeFileSync(file, JSON.stringify(header) + '\n', { flag: 'wx' });
      wire.requests.length = 0;
      await run([probe, file, ...extensions]);
      expect(wire.requests.length).toBe(3);
      expect(readFileSync(join(project, 'settings.json'), 'utf8') === settings).toBe(true);
      expect(existsSync(join(agent, 'settings.json'))).toBe(false);
      for (const dir of [project, agent]) {
        for (const path of ['mcp.json', 'project-context.json']) expect(existsSync(join(dir, path))).toBe(false);
      }
      return wire.requests.map(request => JSON.stringify(request));
    }
    const native = await replay('native');
    const actual = await replay('overview', join(import.meta.dir, '../../extension/index.ts'));
    // The third prompt detects changes to history after the last visit.
    expect(native.every((request, i) => request === actual[i])).toBe(true);
    expect(JSON.parse(readFileSync(join(cwd, 'overview.trace'), 'utf8'))).toEqual([]);
  });
}, 90_000);
