import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mcpServer } from '../fixtures/mcp-server.ts';
import { withHost } from '../fixtures/pi-host.ts';

function save(dir: string, document: string, value: unknown) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, document + '.json'), JSON.stringify(value));
}

test('nested Pi launch distinguishes tool modifiers, replacement, CLI and trust', async () => {
  await withHost(async ({ cwd, agent, cli, run, wire }) => {
    const nested = join(cwd, 'child');
    const project = join(nested, '.pi');
    mkdirSync(join(cwd, '.git'));
    save(agent, 'settings', { defaultTools: ['read', 'grep'] });
    save(join(cwd, '.pi'), 'settings', { defaultTools: ['bash'] });
    save(project, 'settings', { defaultTools: ['-grep', '+ls'] });

    async function launch(trust: string, names: string[], ...extra: string[]) {
      const index = wire.requests.length;
      await run([cli, '--no-session', '--no-context-files', '--model', 'offline/probe',
        trust, ...extra, '-p', 'test'], nested);
      expect(wire.requests.length).toBe(index + 1);
      const tools = wire.requestAt(index).tools ?? [];
      for (const name of ['read', 'grep', 'ls', 'bash', 'find']) {
        const declared = tools.some(tool => typeof tool === 'object' && tool !== null &&
          'name' in tool && tool.name === name);
        expect(declared, name).toBe(names.includes(name));
      }
    }

    await launch('--no-approve', ['read', 'grep']);
    await launch('--approve', ['read', 'ls']);
    save(project, 'settings', { defaultTools: ['find'] });
    await launch('--approve', ['find']);
    await launch('--approve', ['grep'], '--tools', 'grep');
  });
}, 180_000);

test('project package filters can suppress an inherited local extension and restore it', async () => {
  await withHost(async ({ cwd, agent, cli, run, wire }) => {
    const project = join(cwd, '.pi');
    const pkg = join(agent, 'sample');
    save(pkg, 'package', { name: 'sample', pi: { extensions: ['./probe.ts'] } });
    copyFileSync(join(import.meta.dir, '../fixtures/probe-extension.ts'), join(pkg, 'probe.ts'));
    save(agent, 'settings', { packages: ['./sample'] });
    async function launch(active: boolean) {
      const index = wire.requests.length;
      await run([cli, '--no-session', '--no-context-files', '--approve', '--model', 'offline/probe', '-p', 'test']);
      expect(wire.requests.length).toBe(index + 1);
      const tools = wire.requestAt(index).tools ?? [];
      expect(tools.some(tool => typeof tool === 'object' && tool !== null &&
        'name' in tool && tool.name === 'allowed')).toBe(active);
    }
    await launch(true);
    save(project, 'settings', { packages: [{ source: '../../agent/sample', autoload: false, extensions: ['!*'] }] });
    await launch(false);
    save(project, 'settings', {});
    await launch(true);
  });
}, 140_000);

test('Pi keeps the inherited MCP endpoint for a narrow override and replaces a definition', async () => {
  const inherited = mcpServer();
  const local = mcpServer();
  try {
    await withHost(async ({ cwd, agent, cli, run, wire }) => {
      const project = join(cwd, '.pi');
      save(agent, 'mcp', { mcpServers: { sample: { url: inherited.url, exposure: 'hidden' } } });
      const override = (sample: object) => save(project, 'mcp', { mcpServers: { sample } });
      async function launch(trust: string, declared: boolean) {
        const index = wire.requests.length;
        await run([cli, '--no-session', '--no-context-files', '--model', 'offline/probe', trust, '-p', 'test']);
        expect(wire.requests.length).toBe(index + 1);
        const tools = wire.requestAt(index).tools ?? [];
        expect(tools.some(tool => typeof tool === 'object' && tool !== null &&
          'name' in tool && tool.name === 'mcp__sample__pulse')).toBe(declared);
      }

      override({ exposure: 'direct' });
      await launch('--approve', true);
      expect(inherited.counts.list).toBeGreaterThan(0);
      const baseline = inherited.counts.requests;
      override({ enabled: false });
      await launch('--approve', false);
      expect(inherited.counts.requests).toBe(baseline);
      override({ url: local.url, exposure: 'direct' });
      await launch('--approve', true);
      expect(inherited.counts.requests).toBe(baseline);
      expect(local.counts.list).toBeGreaterThan(0);
      const previous = local.counts.requests;
      await launch('--no-approve', false);
      expect(local.counts.requests).toBe(previous);
    });
  } finally {
    inherited.close();
    local.close();
  }
}, 180_000);
