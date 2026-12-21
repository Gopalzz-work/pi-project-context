import { spawn } from 'bun';
import { expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { mcpServer } from '../fixtures/mcp-server.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { installPlain } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const invoke = '/skill:project-trim review sample';
const proposal = '{"projectTrim":1,"disableMcp":["sample"]}';
const marker = 'synthetic-private-52';
const read = (path: string) => existsSync(path) ? readFileSync(path, 'utf8') : undefined;

// A prompt acknowledgement can precede review. Wait for Pi to settle before the next turn.
async function drive({ cli, cwd, env, wire }: Host, messages: string[], answer?: () => boolean) {
  const child = spawn(['node', cli, '--mode', 'rpc', '--no-session', '--model', 'offline/probe', '--approve'], {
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
          expect(text.includes('sample') && text.includes('mcp.json')).toBe(true);
          expect(/disable|enabled.*false/i.test(text) && /restart/i.test(text)).toBe(true);
          await send({ type: 'extension_ui_response', id: event.id, confirmed: answer() });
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
      installPlain(host.agent);
      const skill = join(host.agent, 'skills/project-trim');
      mkdirSync(skill, { recursive: true });
      copyFileSync(join(import.meta.dir, '../../.pi/skills/project-trim/SKILL.md'), join(skill, 'SKILL.md'));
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
      await drive(host, messages, decision ? () => {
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
