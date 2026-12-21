import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openProject } from '../../extension/project.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

test('preview hides command arguments and save rejects new credential literals', async () => {
  await withHost(async ({ cwd, agent }) => {
    const marker = 'private-synthetic-value';
    const project = openProject(cwd, agent, () => true);
    project.mcp['mcpServers'] = {
      local: { command: 'node', args: ['--token', marker] },
      web: { url: 'https://example.invalid/', headers: { Authorization: marker } },
    };
    expect(project.preview().includes(marker)).toBe(false);
    expect(() => project.save()).toThrow();
    expect(existsSync(join(cwd, '.pi'))).toBe(false);
  });
});

test('a masked string in a list survives an unrelated advanced edit', async () => {
  await withHost(async ({ cwd, env, cli, agent }) => {
    installPlain(agent);
    mkdirSync(join(cwd, '.pi'));
    const file = join(cwd, '.pi/settings.json');
    const entry = 'https://user:synthetic@example.invalid/repo';
    writeFileSync(file, JSON.stringify({ enabledModels: [entry] }));
    const next = JSON.stringify({ enabledModels: ['[masked 0]'], quietStartup: true });
    const result = await drive(cwd, env, ['Advanced JSON', next, 'Preview', true], false, cli, '/context settings', false, true);
    expect(result.text.includes(entry)).toBe(false);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved.quietStartup === true && saved.enabledModels[0] === entry).toBe(true);
  });
}, 90_000);
