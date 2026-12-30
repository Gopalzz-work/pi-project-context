import { spawn } from 'bun';
import { expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { mcpServer } from '../fixtures/mcp-server.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive as menu, installPlain } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const invoke = '/skill:project-trim review sample';
const proposal = '{"projectTrim":1,"disableMcp":["sample"]}';
const marker = 'synthetic-private-52';
const read = (path: string) => existsSync(path) ? readFileSync(path, 'utf8') : undefined;

// A prompt acknowledgement can precede review. Wait for Pi to settle before the next turn.
async function drive({ cli, cwd, env, wire }: Host, messages: string[], answer?: (preview: string) => boolean, args: string[] = []) {
  const child = spawn(['node', cli, '--mode', 'rpc', '--no-session', '--model', 'offline/probe', '--approve', ...args], {
    cwd, env, stdin: 'pipe', stdout: 'pipe', stderr: 'ignore',
  });
  const timer = setTimeout(() => child.kill(), 40_000);
  async function send(payload: object) {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
    await child.stdin.flush();
  }
  const decoder = new TextDecoder();
  let buffer = '';
  let dialogs = 0;
  let settled = 0;
  try {
    await send({ type: 'prompt', message: messages[0] });
    for await (const chunk of child.stdout) {
      buffer += decoder.decode(chunk, { stream: true });
      while (buffer.includes('\n')) {
        const end = buffer.indexOf('\n');
        const event = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (event.type === 'extension_error' || (event.type === 'response' && !event.success)) {
          throw Error('Pi rejected the review probe');
        }
        if (event.type === 'extension_ui_request') {
          const text = [event.title, event.message].join(' ');
          expect(text.includes(marker)).toBe(false);
          if (event.method !== 'confirm') continue;
          if (!answer || ++dialogs !== 1 || settled !== 0) throw Error('Unexpected native confirmation');
          expect(/disable|enabled.*false/i.test(text) && /restart/i.test(text)).toBe(true);
          await send({ type: 'extension_ui_response', id: event.id, confirmed: answer(text) });
        }
        if (event.type === 'agent_settled') {
          settled++;
          if (settled < messages.length) await send({ type: 'prompt', message: messages[settled] });
          else child.stdin.end();
        }
      }
    }
    expect(await child.exited).toBe(0);
    wire.check();
    expect(wire.requests.length).toBe(messages.length);
    expect(settled).toBe(messages.length);
    expect(dialogs).toBe(answer ? 1 : 0);
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) {
      child.kill();
      await child.exited;
    }
  }
}

interface Scenario {
  target?: 'missing' | 'overridden' | 'malformed';
  message?: string;
  reply?: string;
  decision?: 'yes' | 'cancel' | 'stale';
  replay?: boolean;
}

async function review({ target, message = invoke, reply = proposal, decision, replay }: Scenario) {
  const http = mcpServer();
  try {
    await withHost(async host => {
      installTrim(host.agent);
      const inherited = join(host.agent, 'mcp.json');
      const original = JSON.stringify({ mcpServers: {
        [target === 'missing' ? 'other' : 'sample']: { url: http.url, exposure: 'direct', headers: { Authorization: marker } },
      } });
      writeFileSync(inherited, original);
      const project = join(host.cwd, '.pi');
      mkdirSync(project);
      const file = join(project, 'mcp.json');
      const existing = target === 'malformed' ? '{"mcpServers":[]}' : '{"mcpServers":{"sample":{"exposure":"codemode"}}}';
      const concurrent = '{"mcpServers":{"other":{"command":"node","enabled":false}}}\n';
      if (target === 'overridden' || target === 'malformed') writeFileSync(file, existing);
      const messages = replay ? [message, message] : [message];
      host.wire.replies.push(...messages.map(() => reply));
      await drive(host, messages, decision ? preview => {
        expect(preview.includes('sample') && preview.includes('mcp.json')).toBe(true);
        expect(existsSync(file)).toBe(false);
        if (decision === 'stale') writeFileSync(file, concurrent);
        return decision !== 'cancel';
      } : undefined);
      if (decision === 'yes') {
        const expected = { mcpServers: { sample: { enabled: false } } };
        expect(isDeepStrictEqual(JSON.parse(read(file) ?? 'null'), expected)).toBe(true);
        const before = http.counts.requests;
        expect(before).toBeGreaterThan(0);
        await host.run([host.cli, '--approve', '--no-session', '--model', 'offline/probe', '-p', 'test']);
        expect(http.counts.requests).toBe(before);
      } else if (decision === 'stale') expect(read(file) === concurrent).toBe(true);
      else if (target === 'overridden' || target === 'malformed') expect(read(file) === existing).toBe(true);
      else expect(existsSync(file)).toBe(false);
      expect(read(inherited) === original).toBe(true);
      for (const name of ['settings.json', 'project-context.json']) expect(existsSync(join(project, name))).toBe(false);
    });
  } finally {
    http.close();
  }
}

function installTrim(agent: string) {
  installPlain(agent);
  const skill = join(agent, 'skills/project-trim');
  mkdirSync(skill, { recursive: true });
  copyFileSync(join(import.meta.dir, '../../.pi/skills/project-trim/SKILL.md'), join(skill, 'SKILL.md'));
}

const request = (selection: string) => `/skill:project-trim review ${selection}`;
const response = (selection: string) => JSON.stringify({ projectTrim: 2, disable: selection.split(' ') });

test('one Yes filters a plugin, tool, MCP server and skill for the next launch only in this project', async () => {
  const http = mcpServer();
  try {
    await withHost(async host => {
      const { agent, cwd, env, wire, cli } = host;
      installTrim(agent);
      const pkg = join(agent, 'bundle');
      mkdirSync(join(pkg, 'skills/keep'), { recursive: true });
      writeFileSync(join(pkg, 'package.json'), JSON.stringify({ pi: { extensions: ['./command.ts'], skills: ['./skills'] } }));
      copyFileSync(join(import.meta.dir, '../fixtures/resource-command.ts'), join(pkg, 'command.ts'));
      writeFileSync(join(pkg, 'skills/keep/SKILL.md'), '---\nname: keep\ndescription: Keep this sibling\n---\nKeep');
      const settings = JSON.stringify({ defaultTools: ['read', 'ls'], packages: ['./bundle'] });
      writeFileSync(join(agent, 'settings.json'), settings);
      writeFileSync(join(agent, 'mcp.json'), JSON.stringify({ mcpServers: { sample: { url: http.url, exposure: 'direct' } } }));
      const project = join(cwd, '.pi');
      mkdirSync(join(project, 'skills/charts'), { recursive: true });
      writeFileSync(join(project, 'skills/charts/SKILL.md'), '---\nname: charts\ndescription: Plot data\n---\nPlot');
      const other = join(cwd, '.agents/skills/charts');
      mkdirSync(other, { recursive: true });
      writeFileSync(join(other, 'SKILL.md'), '---\nname: maps\ndescription: Show maps\n---\nMap');
      const file = join(project, 'settings.json');
      const original = { defaultTools: ['+grep'], future: 42 };
      writeFileSync(file, JSON.stringify(original));
      const selection = 'plugin:parcel-status tool:ls mcp:sample skill:charts';
      wire.replies.push(response(selection));
      await drive(host, [request(selection)], preview => {
        for (const key of ['settings.json', 'mcp.json', 'command.ts', 'defaultTools', 'sample', 'charts']) {
          expect(preview.includes(key), key).toBe(true);
        }
        expect(read(file)).toBe(JSON.stringify(original));
        expect(existsSync(join(project, 'mcp.json'))).toBe(false);
        return true;
      });
      expect(JSON.parse(read(file) ?? 'null')).toEqual({ ...original, defaultTools: ['+grep', '-ls'],
        skills: ['-' + join(project, 'skills/charts/SKILL.md')], packages: [{ source: '../../agent/bundle', autoload: false, extensions: ['-command.ts'] }] });
      expect(JSON.parse(read(join(project, 'mcp.json')) ?? 'null')).toEqual({ mcpServers: { sample: { enabled: false } } });
      expect(read(join(agent, 'settings.json'))).toBe(settings);
      const before = http.counts.requests;
      expect(before).toBeGreaterThan(0);
      const { commands } = await menu(cwd, env, ['Cancel'], true, cli, '/context resources', false, true);
      expect(http.counts.requests).toBe(before);
      for (const name of ['parcel-status', 'skill:charts']) expect(commands.includes(name), name).toBe(false);
      for (const name of ['skill:maps', 'skill:keep', 'skill:project-trim']) expect(commands.includes(name), name).toBe(true);
      for (const index of [0, 1]) {
        const declared = (name: string) => wire.requestAt(index).tools?.some(tool =>
          typeof tool === 'object' && tool !== null && 'name' in tool && tool.name === name);
        expect(declared('ls')).toBe(index === 0);
        expect(declared('read') && declared('grep')).toBe(true);
      }
    });
  } finally { http.close(); }
}, 100_000);

test('resource review rejects altered, protected or unresolved selections and never saves a partial draft', async () => {
  await withHost(async host => {
    installTrim(host.agent);
    writeFileSync(join(host.agent, 'settings.json'), JSON.stringify({ defaultTools: ['read', 'ls', 'grep'] }));
    const project = join(host.cwd, '.pi');
    mkdirSync(join(project, 'extensions'), { recursive: true });
    copyFileSync(join(import.meta.dir, '../fixtures/probe-extension.ts'), join(project, 'extensions/probe.ts'));
    const selections = ['tool:ls', 'tool:ls skill:project-trim', 'tool:ls tool:read', 'plugin:context',
      'tool:ls skill:unknown', 'tool:allowed', 'tool:ls tool:ls', 'plugin:blocked plugin:allowed', 'tool:ls yes'];
    host.wire.replies.push(response('tool:grep'), ...selections.slice(1).map(response));
    await drive(host, selections.map(request));
    expect(existsSync(join(project, 'settings.json'))).toBe(false);
    expect(existsSync(join(project, 'mcp.json'))).toBe(false);
  });
}, 60_000);

test('canceling a plugin review leaves its file and all sibling tools alone', async () => {
  await withHost(async host => {
    installTrim(host.agent);
    const project = join(host.cwd, '.pi');
    mkdirSync(join(project, 'extensions'), { recursive: true });
    const plugin = join(project, 'extensions/probe.ts');
    copyFileSync(join(import.meta.dir, '../fixtures/probe-extension.ts'), plugin);
    const before = read(plugin);
    host.wire.replies.push(response('plugin:allowed'), response('plugin:blocked'));
    await drive(host, [request('plugin:allowed'), request('plugin:blocked')], preview => {
      expect(preview.includes('-extensions/probe.ts') && preview.includes('blocked')).toBe(true);
      return false;
    });
    expect(read(plugin)).toBe(before);
    expect(existsSync(join(project, 'settings.json'))).toBe(false);
  });
}, 60_000);

test('review never converts a project package string or enables defaults for a CLI-only tool', async () => {
  await withHost(async host => {
    installTrim(host.agent);
    const project = join(host.cwd, '.pi');
    const pkg = join(project, 'bundle');
    mkdirSync(join(pkg, 'skills/parcel'), { recursive: true });
    mkdirSync(join(pkg, 'extensions'));
    copyFileSync(join(import.meta.dir, '../fixtures/probe-extension.ts'), join(pkg, 'extensions/probe.ts'));
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ pi: { skills: ['./skills'] } }));
    writeFileSync(join(pkg, 'skills/parcel/SKILL.md'), '---\nname: parcel\ndescription: Inspect parcels\n---\nInspect');
    writeFileSync(join(host.agent, 'settings.json'), JSON.stringify({ defaultTools: [] }));
    const settings = JSON.stringify({ packages: ['./bundle'] });
    writeFileSync(join(project, 'settings.json'), settings);
    const selections = ['skill:parcel', 'tool:ls'];
    host.wire.replies.push(...selections.map(response));
    await drive(host, selections.map(request), undefined, ['--tools', 'ls']);
    expect(read(join(project, 'settings.json'))).toBe(settings);
    expect(existsSync(join(host.cwd, 'counts'))).toBe(false);
  });
}, 60_000);

test('one native Yes disables only sample and stops its discovery after restart',
  () => review({ decision: 'yes' }), 95_000);

test('Cancel leaves the project unchanged',
  () => review({ decision: 'cancel' }), 50_000);

test('Yes preserves a concurrent project edit',
  () => review({ decision: 'stale' }), 50_000);

test('the same proposal cannot reopen review after Cancel',
  () => review({ decision: 'cancel', replay: true }), 50_000);

test('the same proposal cannot reopen review after a stale edit',
  () => review({ decision: 'stale', replay: true }), 50_000);

test('a model confirmation cannot authorize a change',
  () => review({ reply: '{"projectTrim":1,"disableMcp":["sample"],"confirmed":true}' }), 50_000);

test('Yes in skill arguments does not authorize a change',
  () => review({ message: `${invoke} yes` }), 50_000);

test('an arbitrary patch cannot accompany the proposal',
  () => review({ reply: '{"projectTrim":1,"disableMcp":["sample"],"patch":{}}' }), 50_000);

test('review refuses a different selection from the model',
  () => review({ message: '/skill:project-trim review other' }), 50_000);

test('review refuses a server with an existing project override',
  () => review({ target: 'overridden' }), 50_000);

test('review refuses a proposal when project mcpServers is an array',
  () => review({ target: 'malformed' }), 50_000);

test('review refuses a missing inherited server',
  () => review({ target: 'missing' }), 50_000);
