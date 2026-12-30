import { drive, installPlain, type Answer } from '../fixtures/rpc.ts';
import { expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { provider } from '../fixtures/provider.ts';
import { comparePrefix } from '../fixtures/replay.ts';
import { mcpServer } from '../fixtures/mcp-server.ts';
import { key, preferences } from '../../extension/preferences.ts';

test('plain preferences isolate non-Git folders under home and reject stale saves', async () => {
  await withHost(async ({ cwd, root }) => {
    const agent = join(root, '.pi', 'agent');
    mkdirSync(agent, { recursive: true });
    const other = join(root, 'other');
    mkdirSync(other);
    const first = preferences(agent, cwd);
    const stale = preferences(agent, cwd);
    const id = key('sample');
    first.save(new Map([[id, false]]));
    expect(preferences(agent, other).saved.size).toBe(0);
    expect(() => stale.save(new Map())).toThrow();
    expect(preferences(agent, cwd).saved.get(id)).toBe(false);
    first.save(first.saved, 'offline/family/model with spaces');
    const loaded = preferences(agent, cwd);
    expect(loaded.compactionModel).toBe('offline/family/model with spaces');
    expect(loaded.saved.get(id)).toBe(false);
    expect(() => first.save(first.saved, 'offline/invalid\nmodel')).toThrow();
    mkdirSync(join(cwd, '.pi'));
    writeFileSync(join(cwd, '.pi/settings.json'), '{}');
    const nested = join(cwd, 'nested');
    mkdirSync(nested);
    expect(preferences(agent, nested).saved.get(id)).toBe(false);
  });
});

test('the root menu opens read-only resources and returns without a provider request', async () => {
  await withHost(async ({ agent, cwd, env, wire, cli }) => {
    installPlain(agent);
    const result = await drive(cwd, env, ['Resources', 'Back', 'Cancel'], false, cli);
    expect(result.text).toContain('Compaction model');
    expect(result.text).toContain('Search');
    expect(result.text).not.toMatch(/Apply|Save for project|Disable all|Enable all/);
    expect(wire.requests.length).toBe(0);
    expect(existsSync(join(cwd, '.pi'))).toBe(false);
    expect(existsSync(join(agent, 'pi-context'))).toBe(false);
  });
}, 60_000);

function installSamples(agent: string) {
  mkdirSync(join(agent, 'skills/alpha'), { recursive: true });
  mkdirSync(join(agent, 'prompts'), { recursive: true });
  const skill = join(agent, 'skills/alpha/SKILL.md');
  const prompt = join(agent, 'prompts/bravo.md');
  writeFileSync(skill, '---\nname: alpha\ndescription: inspect alpha\n---\nsynthetic skill marker');
  writeFileSync(prompt, 'synthetic template marker');
  return [key('Skills', 'user', skill, 'alpha'), key('Prompts', 'user', prompt, 'bravo')];
}

test('resource search shows loaded entries and cancel preserves the request prefix', async () => {
  const server = mcpServer();
  try {
    await withHost(async ({ cwd, agent, env, wire, cli }) => {
      installPlain(agent);
      installSamples(agent);
      writeFileSync(join(agent, 'mcp.json'), JSON.stringify({ mcpServers: {
        sample: { url: server.url, exposure: 'direct' },
      } }));
      const result = await drive(cwd, env, ['Resources', 'read · tool', 'Search', 'alpha', 'Cancel'], true, cli);
      // RPC exposes the loaded MCP tool. Only the TUI can enumerate themes.
      const pages = result.text.split('Search Back Cancel');
      const loaded = pages[1] ?? '';
      for (const label of ['read · tool', 'alpha', 'bravo', 'mcp__sample__pulse']) {
        expect(loaded.includes(label), label).toBe(true);
      }
      expect(result.text).toContain('read only');
      const filtered = pages.at(-1) ?? '';
      expect(filtered).toContain('alpha');
      expect(filtered).not.toContain('bravo');
      expect(wire.requests.length).toBe(2);
      expect(comparePrefix(wire.requestAt(0), wire.requestAt(1))).toBeNull();
      expect(server.counts.call).toBe(0);
    });
  } finally {
    await server.close();
  }
}, 60_000);

test('Pi honors native package and MCP overrides only in the configured project after restart', async () => {
  const server = mcpServer();
  try {
    await withHost(async ({ cwd, agent, env, cli }) => {
      installPlain(agent);
      const project = join(cwd, '.pi');
      mkdirSync(project);
      const settings = join(project, 'settings.json');
      const mcp = join(project, 'mcp.json');
      const original = { quietStartup: true, extensions: ['-builtin:llama.cpp'] };
      writeFileSync(settings, JSON.stringify(original));
      const global = JSON.stringify({ packages: ['./cad-kit'] });
      writeFileSync(join(agent, 'settings.json'), global);
      const globalMcp = JSON.stringify({ mcpServers: { sample: { url: server.url, exposure: 'direct', headers: { Test: 'private' } } } });
      writeFileSync(join(agent, 'mcp.json'), globalMcp);
      mkdirSync(join(agent, 'cad-kit/pi/skills/part'), { recursive: true });
      writeFileSync(join(agent, 'cad-kit/package.json'), JSON.stringify({ pi: { skills: ['./pi/skills'] } }));
      writeFileSync(join(agent, 'cad-kit/pi/skills/part/SKILL.md'), '---\nname: part\ndescription: make a part\n---\nbody');
      const restart = (directory = cwd) => drive(directory, env, ['Cancel'], true, cli, undefined, false, true);
      const before = await restart();
      expect(before.commands).toContain('skill:part');
      expect(existsSync(mcp)).toBe(false);
      expect(readFileSync(settings, 'utf8')).toBe(JSON.stringify(original));
      const connections = server.counts.connect;
      expect(connections).toBeGreaterThan(0);

      // Supply native settings directly. The project editor has separate save tests.
      const disabled = JSON.stringify({ ...original, packages: [
        { source: join(agent, 'cad-kit'), autoload: false, skills: ['!*'] },
      ] });
      const disabledMcp = JSON.stringify({ mcpServers: { sample: { enabled: false } } });
      writeFileSync(settings, disabled);
      writeFileSync(mcp, disabledMcp);
      const after = await restart();
      expect(after.commands).not.toContain('skill:part');
      expect(server.counts.connect).toBe(connections);
      expect(readFileSync(settings, 'utf8')).toBe(disabled);
      expect(readFileSync(mcp, 'utf8')).toBe(disabledMcp);

      const nested = join(cwd, 'nested');
      mkdirSync(nested);
      const inherited = await restart(nested);
      expect(inherited.commands).toContain('skill:part');
      expect(server.counts.connect).toBeGreaterThan(connections);
      const inheritedConnections = server.counts.connect;
      writeFileSync(settings, JSON.stringify(original));
      writeFileSync(mcp, '{}');
      const restored = await restart();
      expect(restored.commands).toContain('skill:part');
      expect(server.counts.connect).toBeGreaterThan(inheritedConnections);
      expect(readFileSync(settings, 'utf8')).toBe(JSON.stringify(original));
      expect(readFileSync(join(agent, 'settings.json'), 'utf8')).toBe(global);
      expect(readFileSync(join(agent, 'mcp.json'), 'utf8')).toBe(globalMcp);
    });
  } finally {
    await server.close();
  }
}, 120_000);

test('Pi expands skills and prompts in new sessions despite legacy exclusions', async () => {
  await withHost(async ({ cwd, agent, cli, run, wire }) => {
    installPlain(agent);
    const ids = installSamples(agent);
    preferences(agent, cwd).save(new Map(ids.map(id => [id, false])));
    const args = [cli, '--no-session', '--model', 'offline/probe', '--no-approve', '-p'];
    await run([...args, '/skill:alpha']);
    await run([...args, '/bravo']);
    expect(wire.requests.length).toBe(2);
    expect(JSON.stringify(wire.requestAt(0).input).includes('synthetic skill marker')).toBe(true);
    expect(JSON.stringify(wire.requestAt(1).input).includes('synthetic template marker')).toBe(true);
    expect(JSON.stringify(wire.requestAt(1).input).includes('inspect alpha')).toBe(true);
  });
}, 90_000);

test('startup and cancel preserve native settings and legacy choices including the theme', async () => {
  await withHost(async ({ cwd, agent, env, cli, wire }) => {
    installPlain(agent);
    const project = join(cwd, '.pi');
    mkdirSync(project);
    const global = join(agent, 'settings.json');
    const local = join(project, 'settings.json');
    writeFileSync(global, '{ "theme": "dark" }\n');
    writeFileSync(local, '{ "quietStartup": true }\n');
    const store = preferences(agent, cwd);
    store.save(new Map([[key('theme', 'light'), true]]), 'offline/summary');
    const legacy = join(agent, 'pi-context', `${key(store.root)}.json`);
    const before = [global, local, legacy].map(file => ({ file, bytes: readFileSync(file) }));
    await drive(cwd, env, ['Resources', 'Cancel'], false, cli, undefined, false, true);
    for (const { file, bytes } of before) expect(readFileSync(file).equals(bytes)).toBe(true);
    expect(existsSync(join(project, 'mcp.json'))).toBe(false);
    expect(wire.requests.length).toBe(0);
  });
}, 60_000);

test('legacy exclusions do not block extension tools or direct and nested MCP calls', async () => {
  const server = mcpServer();
  try {
    await withHost(async ({ cwd, agent, wire, cli, run }) => {
      installPlain(agent);
      const probe = join(agent, 'extensions/probe.ts');
      copyFileSync(join(import.meta.dir, '../fixtures/probe-extension.ts'), probe);
      preferences(agent, cwd).save(new Map([
        [key('extension', 'user', probe), false],
        [key('server', 'sample'), false],
      ]));
      for (const exposure of ['direct', 'codemode']) {
        writeFileSync(join(agent, 'mcp.json'), JSON.stringify({ mcpServers: {
          sample: { url: server.url, exposure },
        } }));
        const pulse = exposure === 'direct'
          ? { name: 'mcp__sample__pulse', args: {} }
          : { name: 'codemode', args: { code: 'return await tools.mcp__sample__pulse({})' } };
        wire.replies.push([{ name: 'allowed', args: {} }, pulse]);
        const calls = server.counts.call;
        await run([cli, '--no-session', '--no-approve', '--model', 'offline/probe', '-p', 'test']);
        expect(server.counts.call).toBe(calls + 1);
      }
      expect(readFileSync(join(cwd, 'counts'), 'utf8').split('\n').filter(name => name === 'allowed')).toHaveLength(2);
    });
  } finally {
    await server.close();
  }
}, 120_000);

test('the retired trim command gives guidance without a draft or a request change', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    installPlain(agent);
    const result = await drive(cwd, env, [], true, cli, '/context trim tool:write');
    expect(result.text.toLowerCase()).toContain('retired');
    expect(wire.requests.length).toBe(2);
    expect(comparePrefix(wire.requestAt(0), wire.requestAt(1))).toBeNull();
    expect(existsSync(join(cwd, '.pi'))).toBe(false);
    expect(existsSync(join(agent, 'pi-context'))).toBe(false);
  });
}, 60_000);

const compaction = '/context compaction';

function configureCompaction(cwd: string, automatic = false) {
  const dir = join(cwd, '.pi');
  mkdirSync(dir);
  const settings = { compaction: { keepRecentTokens: 0, ...(automatic ? { enabled: true, reserveTokens: 999999 } : {}) } };
  writeFileSync(join(dir, 'settings.json'), JSON.stringify(settings));
  return join(dir, 'project-context.json');
}

test('manual compaction keeps chat and separates session choices from trusted project saves', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    installPlain(agent);
    const file = configureCompaction(cwd);
    const settings = join(cwd, '.pi/settings.json');
    const before = readFileSync(settings, 'utf8');
    const check = async (answers: Answer[], model: string, input: string | string[] = compaction) => {
      wire.requests.length = 0;
      const result = await drive(cwd, env, answers, true, cli, input, true, true);
      expect(result.text.includes('Compacted')).toBe(true);
      expect(result.text.includes('Kept boundary')).toBe(true);
      const effective = result.text.split('\n').filter(line => line.trimStart().startsWith('Effective:')).at(-1);
      expect(effective?.includes(model === 'probe' ? 'Follow chat model' : 'offline/summary')).toBe(true);
      expect(wire.requests.map(r => r.model)).toEqual(['probe', model, 'probe']);
      wire.check();
      return effective;
    };
    const session = await check(['Compaction model', 'Session', 'offline/summary'], 'summary', '/context');
    expect(session?.includes('session')).toBe(true);
    expect((await check(['Cancel'], 'probe'))?.includes('default')).toBe(true);
    await check(['Project', 'offline/summary', false], 'probe');
    expect(existsSync(file)).toBe(false);
    await check(['Project', 'offline/summary', true], 'summary');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ compactionModel: 'offline/summary' });
    await check(['Session', 'Follow chat model'], 'probe');
    await check(['Session', 'Follow chat model', 'Clear session'], 'summary', [compaction, compaction]);
    expect((await check(['Cancel'], 'summary'))?.includes('project')).toBe(true);
    await check(['Project', 'Follow chat model', true], 'probe');
    expect(!existsSync(file) || !('compactionModel' in JSON.parse(readFileSync(file, 'utf8')))).toBe(true);
    expect(readFileSync(settings, 'utf8')).toBe(before);
  });
}, 120_000);

test('an untrusted project cannot set or activate a compaction model', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    installPlain(agent);
    const file = configureCompaction(cwd);
    const before = JSON.stringify({ compactionModel: 'offline/summary' });
    writeFileSync(file, before);
    const result = await drive(cwd, env, ['Project'], false, cli, compaction);
    expect(/trust/i.test(result.text)).toBe(true);
    expect(result.menus[0]?.title.includes('Effective: Follow chat model · default')).toBe(true);
    expect(wire.requests.length).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe(before);
    wire.check();
  });
}, 60_000);

test('automatic compaction follows the saved choice without changing chat', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    installPlain(agent);
    configureCompaction(cwd, true);
    await drive(cwd, env, ['Project', 'offline/summary', true], false, cli, compaction, false, true);
    await drive(cwd, env, ['Cancel'], true, cli, compaction, false, true);
    // A split turn can require separate history and turn-prefix summaries.
    expect(wire.requests.filter(r => r.tools).map(r => r.model)).toEqual(['probe', 'probe']);
    const summaries = wire.requests.filter(r => !r.tools);
    expect(summaries.length).toBeGreaterThan(0);
    expect(summaries.every(r => r.model === 'summary')).toBe(true);
    wire.check();
  });
}, 60_000);

test('missing or failing compaction models stop without fallback', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    installPlain(agent);
    const file = configureCompaction(cwd);
    writeFileSync(file, JSON.stringify({ compactionModel: 'offline/missing' }));
    const missing = await drive(cwd, env, ['Cancel'], true, cli, compaction, true, true);
    expect(missing.text.includes('Compaction failed')).toBe(true);
    expect(wire.requests.map(r => r.model)).toEqual(['probe', 'probe']);
    wire.requests.length = 0;
    wire.rejectModel('summary');
    const failed = await drive(cwd, env, ['Session', 'offline/summary'], true, cli, compaction, true, true);
    expect(failed.text.includes('Compaction failed')).toBe(true);
    expect(wire.requests.map(r => r.model)).toEqual(['probe', 'summary', 'probe']);
    wire.check();
  });
}, 60_000);

test('unreadable project settings stop compaction without fallback', async () => {
  await withHost(async ({ cwd, agent, env, wire, cli }) => {
    installPlain(agent);
    writeFileSync(configureCompaction(cwd), '{');
    const result = await drive(cwd, env, ['Cancel'], true, cli, compaction, true, true);
    expect(result.text.includes('Compaction failed')).toBe(true);
    expect(wire.requests.map(r => r.model)).toEqual(['probe', 'probe']);
    wire.check();
  });
}, 60_000);

test('saving a different provider does not authorize compaction or fallback', async () => {
  const other = provider();
  try {
    await withHost(async ({ cwd, agent, env, wire, cli }) => {
      installPlain(agent);
      const file = configureCompaction(cwd);
      const models = join(agent, 'models.json');
      const config = JSON.parse(readFileSync(models, 'utf8'));
      config.providers.alternate = { ...config.providers.offline, baseUrl: other.url };
      writeFileSync(models, JSON.stringify(config));
      const route = async (answers: Answer[], success: boolean, expected: string[]) => {
        wire.requests.length = 0;
        other.requests.length = 0;
        const result = await drive(cwd, env, answers, true, cli, compaction, true, true);
        expect(result.text.includes(success ? 'Compacted' : 'Compaction failed')).toBe(true);
        expect(wire.requests.map(r => r.model)).toEqual(['probe', 'probe']);
        expect(other.requests.map(r => r.model)).toEqual(expected);
        wire.check();
        other.check();
        return result.confirmations;
      };
      const refused = await route(['Project', 'alternate/summary', true, false], false, []);
      expect(refused).toEqual(['menu', 'compact']);
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ compactionModel: 'alternate/summary' });
      expect(await route(['Cancel', true], true, ['summary'])).toEqual(['compact']);
      other.rejectModel('summary');
      expect(await route(['Cancel', true], false, ['summary'])).toEqual(['compact']);
    });
  } finally {
    await other.close();
  }
}, 90_000);

test('one Pi package install provides the context menu and project-trim outside the checkout', async () => {
  await withHost(async ({ agent, cwd, env, cli, run, wire }) => {
    await run([cli, 'install', join(import.meta.dir, '../..')]);
    const result = await drive(cwd, env, ['Cancel'], false, cli);
    expect(result.command).toMatch(/^context(?::[0-9]+)?$/);
    expect(result.commands.filter(name => name === 'skill:project-trim')).toHaveLength(1);
    expect(existsSync(join(agent, 'skills/project-trim'))).toBe(false);
    expect(existsSync(join(cwd, '.pi'))).toBe(false);
    expect(wire.requests).toHaveLength(0);
  });
}, 60_000);

test('Pi expands project-trim only on request and advice leaves project settings absent', async () => {
  await withHost(async ({ agent, cwd, cli, run, wire }) => {
    installPlain(agent);
    const dir = join(agent, 'skills/project-trim');
    mkdirSync(dir, { recursive: true });
    copyFileSync(join(import.meta.dir, '../../.pi/skills/project-trim/SKILL.md'), join(dir, 'SKILL.md'));
    const args = [cli, '--no-session', '--model', 'offline/probe', '--no-approve', '-p'];
    await run([...args, 'hello']);
    await run([...args, '/skill:project-trim advice only']);
    expect(wire.requests.length).toBe(2);
    const baseline = JSON.stringify(wire.requestAt(0).input);
    const expanded = JSON.stringify(wire.requestAt(1).input.slice(1));
    expect(baseline.includes('project-trim')).toBe(true);
    expect(baseline.includes('# Project trim')).toBe(false);
    expect(baseline.includes('disableMcp')).toBe(false);
    expect(expanded.includes('# Project trim')).toBe(true);
    expect(expanded.includes('advice only')).toBe(true);
    const selection = 'plugin:parcel-status tool:ls mcp:sample skill:charts';
    const review = JSON.stringify({ projectTrim: 2, disable: selection.split(' ') });
    expect(expanded.includes('/skill:project-trim review ' + selection)).toBe(true);
    expect(expanded.includes(JSON.stringify(review).slice(1, -1))).toBe(true);
    // The server name is an example, not part of the proposal schema.
    const proposal = /\{\\"projectTrim\\":1,\\"disableMcp\\":\[\\"[\w.-]+\\"\]\}/;
    expect(proposal.test(expanded.replaceAll(/\s/g, ''))).toBe(true);
    for (const file of ['settings.json', 'mcp.json', 'project-context.json']) {
      expect(existsSync(join(cwd, '.pi', file))).toBe(false);
    }
  });
}, 60_000);
