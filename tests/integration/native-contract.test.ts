import { expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { mcpSchema, settingsSchema, type Schema } from '../../extension/schema.ts';
import { accepts, alternatives, dynamic, fields, validateMcp, validateSettings, writable } from '../../extension/validation.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';
import { requireVerifiedPi, withHost } from '../fixtures/pi-host.ts';

interface Row {
  scope: string;
  rule: string;
  contract: Record<string, unknown>;
}

const matrix: Record<string, Record<string, Row>> = JSON.parse(
  readFileSync(join(import.meta.dir, '../native-1.10.0.json'), 'utf8'),
);

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Keep constraints at their own node. A new keyword also changes the contract.
function contracts(schema: unknown) {
  const result = new Map<string, Record<string, unknown>>();
  function visit(path: string, node: unknown) {
    if (!object(node) || result.has(path)) throw Error(`Invalid native contract at ${path}`);
    const contract: Record<string, unknown> = {};
    result.set(path, contract);
    for (const [key, value] of Object.entries(node)) {
      if (key === 'description' || key === '$comment') continue;
      if (['properties', 'patternProperties', '$defs'].includes(key) && object(value)) {
        for (const [name, child] of Object.entries(value)) {
          const suffix = key === 'properties' ? name : key + '.' + name;
          visit(path + '.' + suffix, child);
        }
      } else if (key === 'anyOf' && Array.isArray(value)) {
        value.forEach((child, i) => visit(path + '|' + i, child));
      } else if (key === 'items' || (key === 'additionalProperties' && object(value))) {
        visit(path + (key === 'items' ? '[]' : '.*'), value);
      } else {
        contract[key] = value;
      }
    }
  }
  visit('$', schema);
  return result;
}

function checkEditor(schema: Schema, rows: Record<string, Row>) {
  expect(Object.keys(schema).toSorted()).toEqual(Object.keys(rows).toSorted());
  for (const [path, { scope, contract }] of Object.entries(rows)) {
    expect(schema[path], path).toStrictEqual({ ...contract, scope });
    expect(writable(schema, path), path).toBe(scope === 'project' || scope === 'restricted');
  }
}

// Independent examples. A new writable row must have a concrete value, not just a schema entry.
const settings = [
  {
    defaultProvider: 'offline', defaultModel: 'probe', defaultThinkingLevel: 'off',
    modelThinkingLevels: { 'offline/model.v1': 'minimal', 'offline/model/2': 'low' },
    transport: 'auto', sessionShareDestination: 'auto', steeringMode: 'all', followUpMode: 'all',
    theme: 'dark', compaction: { enabled: false, reserveTokens: 0, keepRecentTokens: 40,
      modelOverrides: { 'offline/model.v1': { reserveTokens: 1, keepRecentTokens: 2 } } },
    branchSummary: { reserveTokens: 10, skipPrompt: true },
    retry: { enabled: false, maxRetries: 1, baseDelayMs: 20, maxAgentDelayMs: 60,
      provider: { timeoutMs: 10, maxRetries: 2, maxRetryDelayMs: 0 } },
    hideThinkingBlock: true, externalEditor: 'synthetic', shellPath: 'synthetic', quietStartup: true,
    shellCommandPrefix: 'synthetic', npmCommand: ['synthetic'], collapseChangelog: false, enableAnalytics: false,
    packages: ['./local', { source: './second', autoload: false, extensions: ['a'], skills: ['b'], prompts: ['c'], themes: ['d'] }],
    extensions: ['-builtin:mcp'], skills: ['./skills'], prompts: ['./prompts'], themes: ['./themes'], enableSkillCommands: true,
    terminal: { showImages: false, imageWidthCells: 50, clearOnShrink: true, showTerminalProgress: false,
      hyperlinks: 'auto', images: 'auto', trueColor: 'auto' },
    images: { autoResize: true, blockImages: false }, enabledModels: ['offline/*'], defaultTools: ['read', '-bash'],
    doubleEscapeAction: 'fork', treeFilterMode: 'default', thinkingBudgets: { minimal: 1, low: 2, medium: 3, high: 4 },
    editorPaddingX: 3, outputPad: 0, autocompleteMaxVisible: 5, showHardwareCursor: false,
    markdown: { codeBlockIndent: '  ', mermaid: 'off' }, warnings: { anthropicExtraUsage: true },
    notices: { cacheMisses: true, cacheWarming: false, compactionCosts: true, reasoningDrops: false },
    codemode: { mode: 'on', inlineBudget: 0 }, sessionDir: './sessions', httpIdleTimeoutMs: 0, cacheWarming: 'off',
    websocketConnectTimeoutMs: 5, tuiMode: 'regular', fullscreenExitOutput: 'transcript',
    fullscreenScrollbar: 'auto', fullscreenCopyOnSelect: true, fullscreenWheelScrollLines: 100,
  },
  {
    defaultThinkingLevel: 'medium', modelThinkingLevels: { 'offline/probe': 'high' },
    transport: 'sse', sessionShareDestination: 'gist', steeringMode: 'one-at-a-time', followUpMode: 'one-at-a-time',
    quietStartup: 'header', terminal: { hyperlinks: true, images: false, trueColor: false },
    doubleEscapeAction: 'tree', treeFilterMode: 'no-tools', outputPad: 1, markdown: { mermaid: 'final' },
    codemode: { mode: 'only' }, httpIdleTimeoutMs: 'disabled', cacheWarming: 'streaming',
    websocketConnectTimeoutMs: 'disabled', tuiMode: 'fullscreen', fullscreenExitOutput: 'resume-hint',
    fullscreenScrollbar: 'always', fullscreenWheelScrollLines: 'auto',
  },
  {
    defaultThinkingLevel: 'xhigh', modelThinkingLevels: { 'offline/probe': 'max' },
    transport: 'websocket', sessionShareDestination: 'radius', terminal: { images: 'kitty' },
    doubleEscapeAction: 'none', treeFilterMode: 'user-only', markdown: { mermaid: 'streaming' },
    cacheWarming: 'idle', fullscreenScrollbar: 'hidden',
  },
  { transport: 'websocket-cached', terminal: { images: 'iterm2' }, treeFilterMode: 'labeled-only' },
  { treeFilterMode: 'all' },
];

const url = 'http://127.0.0.1:1/mcp';
const mcp = { autoEnableCodemode: false, mcpServers: {
  local: { type: 'stdio', command: 'node', args: ['--version'], env: { SAMPLE: '$SAMPLE' }, cwd: '.',
    description: 'local', enabled: false, timeout: 3, protocol: 'auto', exposure: 'direct', toolExposure: { 'read*': 'hidden' } },
  other: { command: 'node', protocol: '2026-07-28' },
  web: { type: 'http', url, headers: { 'X-Test': '$SAMPLE' }, description: 'remote', enabled: false, timeout: 1,
    protocol: 'auto', exposure: 'deferred', toolExposure: { '*': 'codemode' },
    oauth: { clientId: 'sample', clientSecret: '$SAMPLE', callbackPort: 8000, callbackUrl: 'http://localhost:8000/callback',
      scope: 'read', clientName: 'sample', clientRegistration: 'auto', authServerMetadataUrl: url } },
  stream: { type: 'streamable-http', url, protocol: '2026-07-28', oauth: { clientRegistration: 'dcr' } },
  metadata: { url, oauth: { clientRegistration: 'cimd' } },
  parent: { enabled: false, exposure: 'hidden', toolExposure: { 'a.b': 'direct' } },
} };

function exercise(schema: Schema, rows: Record<string, Row>, examples: object[]) {
  const seen = new Set<string>();
  function visit(path: string, value: unknown) {
    expect(writable(schema, path), path).toBe(true);
    expect(accepts(schema, path, value), path).toBe(true);
    seen.add(path);
    const ref = schema[path]?.$ref;
    if (ref) seen.add(ref.replace('#/$defs/', '$.$defs.'));
    // A narrow override permits no transport keys. Do not credit it for a complete server.
    const id = alternatives(schema, path).find(key => accepts(schema, key, value));
    if (!id) throw Error('Missing alternative: ' + path);
    seen.add(id);
    if (Array.isArray(value)) {
      for (const item of value) visit(id + '[]', item);
    } else if (object(value)) {
      for (const [key, item] of Object.entries(value)) {
        const child = fields(schema, id).includes(key) ? id + '.' + key : dynamic(schema, id);
        if (!child) throw Error('Unreachable field: ' + id + '.' + key);
        visit(child, item);
      }
    }
  }
  for (const example of examples) visit('$', example);
  const expected = Object.keys(rows).filter(path => ['project', 'restricted'].includes(rows[path]?.scope ?? ''));
  expect([...seen].toSorted()).toEqual(expected.toSorted());
}

test('each writable settings and MCP path is reachable and accepts a concrete example and reset', () => {
  if (!matrix['settings'] || !matrix['mcp']) throw Error('Missing native matrix');
  exercise(settingsSchema, matrix['settings'], settings);
  exercise(mcpSchema, matrix['mcp'], [mcp]);
  for (const example of settings) {
    validateSettings(example, {});
    validateSettings({}, example);
  }
  const inherited = { mcpServers: { parent: { url } } };
  validateMcp(mcp, {}, inherited);
  validateMcp({}, mcp, inherited);
});

// Drive real controls from the examples, never from the menu returned by Pi.
function controls(data: object, dynamicKeys = false): string[] {
  const actions: string[] = [];
  const maps = ['modelThinkingLevels', 'modelOverrides', 'env', 'headers', 'toolExposure'];
  const inputs = ['defaultProvider', 'defaultModel', 'theme', 'externalEditor', 'shellPath', 'shellCommandPrefix',
    'codeBlockIndent', 'sessionDir', 'source', 'command', 'cwd', 'description', 'url', 'clientId', 'clientSecret',
    'callbackUrl', 'scope', 'clientName', 'authServerMetadataUrl', 'SAMPLE', 'X-Test'];
  for (const [key, value] of Object.entries(data)) {
    if (dynamicKeys) actions.push('Add key');
    actions.push(key);
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        if (object(item)) {
          actions.push('Add', String(item['source']), 'Item ' + (index + 1), 'Package filters', ...controls(item), 'Back');
        } else actions.push('Add', String(item));
      }
      actions.push('Back');
    } else if (object(value)) {
      actions.push(...controls(value, maps.includes(key)), 'Back');
    } else {
      if (inputs.includes(key) || (typeof value === 'number' && key !== 'outputPad')) actions.push('Edit');
      actions.push(String(value));
    }
  }
  return actions;
}

async function saveVisual(menu: string, expected: object, actions: string[]) {
  await withHost(async ({ cli, agent, cwd, env, wire }) => {
    installPlain(agent);
    const name = menu === 'mcp' ? 'mcp.json' : 'settings.json';
    if (menu === 'mcp') writeFileSync(join(agent, name), JSON.stringify({ mcpServers: { parent: { url, enabled: false } } }));
    const result = await drive(cwd, env, [...actions, 'Preview', true], false, cli, '/context ' + menu, false, true);
    expect(result.confirmations.length).toBe(1);
    expect(wire.requests.length).toBe(0);
    const actual: unknown = JSON.parse(readFileSync(join(cwd, '.pi', name), 'utf8'));
    expect(isDeepStrictEqual(actual, expected), menu).toBe(true);
  });
}

test('visual controls save the settings and resource examples without a provider turn', async () => {
  const resources = ['packages', 'defaultTools', 'skills', 'themes', 'prompts', 'extensions'];
  for (const example of settings) {
    for (const menu of ['settings', 'resources']) {
      const entries = Object.entries(example).filter(([key]) => resources.includes(key) === (menu === 'resources'));
      if (!entries.length) continue;
      const expected = Object.fromEntries(entries);
      const actions = controls(expected);
      if (menu === 'resources') actions.unshift('Edit resources');
      await saveVisual(menu, expected, actions);
    }
  }
}, 480_000);

test('visual controls save each MCP server variant and automatic codemode', async () => {
  const actions = ['autoEnableCodemode', 'false'];
  for (const [name, server] of Object.entries(mcp.mcpServers)) {
    if ('command' in server) actions.push('Add stdio', name, server.command);
    if ('url' in server) actions.push('Add HTTP', name, server.url);
    actions.push('Server ' + name, 'Edit', ...controls(server), 'Back');
  }
  await saveVisual('mcp', mcp, actions);
}, 90_000);

function check(schema: unknown, rows: Record<string, Row>) {
  const found = contracts(schema);
  for (const [path, contract] of found) {
    const row = rows[path];
    if (!row || !['project', 'restricted', 'global-only', 'unsupported'].includes(row.scope) || !row.rule) {
      throw Error(`Unclassified native field: ${path}`);
    }
    expect(contract, path).toEqual(row.contract);
  }
  expect(found.size).toBe(Object.keys(rows).length);
}

test('the evidence host refuses an unverified Pi version even if its schemas match', () => {
  const name = '@earendil-works/pi-coding-agent';
  requireVerifiedPi({ name, version: '1.10.0' });
  expect(() => requireVerifiedPi({ name, version: '1.10.1' })).toThrow('1.10.0');
});

test('invalid nested values, transport conflicts and global-only fields cannot pass validation', () => {
  for (const invalid of [
    { defaultProjectTrust: 'always' }, { selfUpdateCommand: ['synthetic'] }, { deviceId: 'sample' }, { httpProxy: url },
    { packages: [{ autoload: true }] }, { packages: [{ source: 'local', extensions: [false] }] },
    { compaction: { modelOverrides: { 'a/b': { reserveTokens: 0.5 } } } }, { modelThinkingLevels: { 'a/b': 'future' } },
    { terminal: { images: true } }, { editorPaddingX: 4 }, { fullscreenWheelScrollLines: 101 }, { skills: {} },
  ]) expect(() => validateSettings(invalid, {})).toThrow();
  for (const invalid of [
    { url, timeoutt: 42 }, { command: 'node', argz: [] }, { url, oauth: { clientIdent: 'example' } },
    { url, command: 'node' }, { url, auth: { provider: 'offline' } }, { command: ' ' }, { enabled: false },
    { url, oauth: { callbackPort: 1, callbackUrl: 'http://localhost:2/callback' } },
    { url, oauth: { clientRegistration: 'cimd', clientName: 'sample' } }, { url, timeout: 0 },
    { command: 'node', toolExposure: { '*': 'future' } }, { url, protocol: 'future' },
  ]) expect(() => validateMcp({ mcpServers: { sample: invalid } }, {}, {})).toThrow();
});

test('OAuth metadata cannot embed credentials in the authority or query', () => {
  for (const authServerMetadataUrl of [
    'https://user:synthetic@example.invalid/meta',
    'https://example.invalid/meta?token=synthetic',
    'https://example.invalid/meta?%61pi_key=synthetic',
    'https://example.invalid/meta?passphrase=synthetic',
  ]) {
    const server = { url, oauth: { authServerMetadataUrl } };
    expect(() => validateMcp({ mcpServers: { sample: server } }, {}, {})).toThrow();
  }
  validateMcp({ mcpServers: { sample: { url, oauth: { authServerMetadataUrl: 'https://example.invalid/meta?tenant=one' } } } }, {}, {});
});

test('Pi 1.10.0 settings and MCP contracts have no unclassified fields', async () => {
  await withHost(async ({ cli }) => {
    const schemas = join(dirname(cli), '../..', 'schemas');
    for (const name of ['settings', 'mcp']) {
      const schema = JSON.parse(readFileSync(join(schemas, name + '.schema.json'), 'utf8'));
      const rows = matrix[name];
      if (!rows) throw Error(`Missing matrix for ${name}`);
      check(schema, rows);
      const editor = name === 'settings' ? settingsSchema : mcpSchema;
      checkEditor(editor, rows);
      expect(() => checkEditor({ ...editor, '$.future': { scope: 'project' } }, rows)).toThrow();
      expect(() => checkEditor({ ...editor, '$': { ...editor['$'], scope: 'project', required: ['future'] } }, rows)).toThrow();
      const locked = name === 'settings' ? '$.defaultProjectTrust' : '$.mcpServers.patternProperties.^[A-Za-z0-9_-]+$|1.auth';
      expect(() => checkEditor({ ...editor, [locked]: { ...editor[locked], scope: 'project' } }, rows)).toThrow();
      schema.properties.future = { type: 'string' };
      expect(() => check(schema, rows)).toThrow('Unclassified native field: $.future');
      delete schema.properties.future;
      // Change a real validation constraint without changing the set of paths.
      schema.required = ['futureRequiredKey'];
      expect(() => check(schema, rows)).toThrow();
    }
  });
});
