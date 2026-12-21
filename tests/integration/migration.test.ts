import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mcpServer } from '../fixtures/mcp-server.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Answer, type Dialog } from '../fixtures/rpc.ts';

// v0.1.0 stores the hash of a JSON array, including for the worktree path.
function legacyKey(...parts: string[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

const read = (file: string) => readFileSync(file, 'utf8');
const model = { compactionModel: 'offline/summary' };
const sample = legacyKey('server', 'sample');
const defaults = { version: 1, ...model, choices: [[sample, false]] };
const normalize = (path: string) => path.replaceAll('\\', '/').toLowerCase();

type Host = Parameters<Parameters<typeof withHost>[0]>[0];

function setup({ cwd, agent, env, cli, wire }: Host, url: string, preferences: object, enabledModels?: string[]) {
  installPlain(agent);
  mkdirSync(join(cwd, '.git'));
  mkdirSync(join(agent, 'pi-context'));
  const nested = join(cwd, 'nested');
  mkdirSync(nested);
  const source = join(agent, 'pi-context', `${legacyKey(realpathSync(cwd))}.json`);
  const globalMcp = join(agent, 'mcp.json');
  const globalSettings = join(agent, 'settings.json');
  const inherited = { url, exposure: 'hidden' };
  const servers = JSON.stringify({ mcpServers: { sample: inherited, managed: inherited } });
  let expectedSource = JSON.stringify(preferences);
  writeFileSync(source, expectedSource);
  function changeSource() {
    expectedSource = JSON.stringify({ ...defaults, compactionModel: 'offline/probe' });
    writeFileSync(source, expectedSource);
  }
  writeFileSync(globalMcp, servers);
  const settings = JSON.stringify({ quietStartup: true, enabledModels });
  writeFileSync(globalSettings, settings);
  const folder = join(nested, '.pi');
  async function run(answers: Answer[], beforeAnswer?: (dialog: Dialog) => void, trusted = true, command = '/context migrate') {
    const { text } = await drive(nested, env, answers, false, cli, command, false, trusted, beforeAnswer);
    expect(read(source) === expectedSource).toBe(true);
    expect(read(globalMcp) === servers).toBe(true);
    expect(read(globalSettings) === settings).toBe(true);
    expect(existsSync(join(cwd, '.pi'))).toBe(false);
    expect(existsSync(join(folder, 'settings.json'))).toBe(false);
    expect(wire.requests.length).toBe(0);
    return text;
  }
  return { run, changeSource, folder, nested, mcp: join(folder, 'mcp.json'), context: join(folder, 'project-context.json') };
}

async function project(check: (fixture: ReturnType<typeof setup>) => Promise<void>, preferences: object = defaults, enabledModels?: string[]) {
  const server = mcpServer();
  try {
    await withHost(host => check(setup(host, server.url, preferences, enabledModels)));
  } finally {
    server.close();
  }
}

test('startup ignores the legacy model', async () => {
  await project(async ({ run, folder }) => {
    const status = await run([], undefined, true, '/context status');
    expect(/follow chat/i.test(status)).toBe(true);
    expect(status.includes(model.compactionModel)).toBe(false);
    expect(existsSync(folder)).toBe(false);
  });
}, 90_000);

test('migration requires trust before it shows any choices', async () => {
  await project(async ({ run, folder }) => {
    const denied = await run([], undefined, false);
    expect(/trust/i.test(denied)).toBe(true);
    expect(denied.includes(model.compactionModel)).toBe(false);
    expect(existsSync(folder)).toBe(false);
  });
}, 90_000);

test('migration saves only the selected model in the trusted nested launch directory', async () => {
  await project(async ({ run, nested, context, mcp }) => {
    const result = await run(['Compaction model', 'Preview', true], ({ method, text, options }) => {
      if (method === 'select') expect(options.some(option => option.startsWith('MCP sample'))).toBe(true);
      if (method === 'confirm') {
        expect(text.includes(model.compactionModel)).toBe(true);
        expect(existsSync(context)).toBe(false);
      }
    });
    expect(normalize(result).includes(normalize(nested))).toBe(true);
    expect(JSON.parse(read(context))).toEqual(model);
    expect(existsSync(mcp)).toBe(false);
  });
}, 90_000);

test('Cancel and a rejected preview leave both destinations absent', async () => {
  await project(async ({ run, folder }) => {
    await run(['MCP sample', 'Cancel']);
    expect(existsSync(folder)).toBe(false);
    await run(['MCP sample', 'Compaction model', 'Preview', false]);
    expect(existsSync(folder)).toBe(false);
  });
}, 180_000);

test('migration disables one inherited server and treats the new override as authoritative on restart', async () => {
  await project(async ({ run, context, mcp }) => {
    await run(['MCP sample', 'Preview', true]);
    const saved = read(mcp);
    expect(JSON.parse(saved)).toEqual({ mcpServers: { sample: { enabled: false } } });
    const repeat = await run(['Cancel'], ({ options }) => {
      expect(options.some(option => option.startsWith('MCP sample'))).toBe(false);
    });
    expect(/conflict/i.test(repeat)).toBe(true);
    expect(read(mcp) === saved).toBe(true);
    expect(existsSync(context)).toBe(false);
  });
}, 180_000);

test('migration reports managed and native conflicts, unsupported choices and ambiguous keys', async () => {
  const managed = legacyKey('server', 'managed');
  await project(async ({ run, folder, mcp, context }) => {
    mkdirSync(folder);
    const existing = JSON.stringify({ mcpServers: { sample: { enabled: true } } });
    writeFileSync(mcp, existing);
    const report = await run(['Compaction model', 'Preview', true], ({ options }) => {
      expect(options.some(option => option.startsWith('MCP '))).toBe(false);
    });
    for (const label of ['conflict', 'unsupported', 'ambiguous']) expect(report.toLowerCase().includes(label), label).toBe(true);
    for (const name of ['sample', 'managed']) {
      expect(report.split('\n').some(line => /conflict/i.test(line) && line.includes(`MCP ${name}`)), name).toBe(true);
    }
    expect(read(mcp) === existing).toBe(true);
    expect(JSON.parse(read(context))).toEqual(model);
  }, {
    ...defaults,
    choices: [[sample, false], [managed, false], [legacyKey('server', 'unknown'), false], [legacyKey('theme', 'dark'), true]],
    managed: [{ id: managed, target: managed, signature: legacyKey('{"enabled":false}'), prior: 'inherited' }],
  });
}, 90_000);

test('an unavailable model cannot migrate with a verified server', async () => {
  await project(async ({ run, context, mcp }) => {
    const report = await run(['MCP sample', 'Preview', true], ({ options }) => {
      expect(options.some(option => option.startsWith('Compaction model'))).toBe(false);
    });
    expect(/unsupported[^\n]*model/i.test(report)).toBe(true);
    expect(existsSync(context)).toBe(false);
    expect(JSON.parse(read(mcp))).toEqual({ mcpServers: { sample: { enabled: false } } });
  }, { ...defaults, compactionModel: 'offline/unavailable' });
}, 90_000);

test('migration excludes an available model outside the active model scope', async () => {
  await project(async ({ run, folder }) => {
    // Check that Pi applied the scope to the session model picker.
    await run(['Session', 'Back'], ({ options }) => {
      if (options.includes('Back')) {
        expect(options).toContain('offline/probe');
        expect(options).not.toContain(model.compactionModel);
      }
    }, true, '/context compaction');
    const report = await run(['Cancel'], ({ options }) => {
      expect(options.some(option => option.startsWith('MCP sample'))).toBe(true);
      expect(options.some(option => option.startsWith('Compaction model'))).toBe(false);
    });
    expect(/unsupported[^\n]*model/i.test(report)).toBe(true);
    expect(existsSync(folder)).toBe(false);
  }, defaults, ['offline/probe']);
}, 90_000);

test('a concurrent legacy edit invalidates the selected model and server', async () => {
  await project(async ({ run, changeSource, folder }) => {
    let changed = false;
    await run(['MCP sample', 'Compaction model', 'Preview', true], ({ method }) => {
      if (method === 'confirm') {
        changeSource();
        changed = true;
      }
    });
    expect(changed).toBe(true);
    expect(existsSync(folder)).toBe(false);
  });
}, 90_000);

test('a concurrent MCP edit invalidates the entire migration preview', async () => {
  await project(async ({ run, folder, context, mcp }) => {
    mkdirSync(folder);
    const external = '{ "mcpServers": { "sample": { "enabled": true } } }';
    await run(['MCP sample', 'Compaction model', 'Preview', true], ({ method }) => {
      if (method === 'confirm') writeFileSync(mcp, external);
    });
    expect(read(mcp) === external).toBe(true);
    expect(existsSync(context)).toBe(false);
  });
}, 90_000);
