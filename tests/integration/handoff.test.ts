import { spawn } from 'bun';
import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withHost } from '../fixtures/pi-host.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const invoke = '/skill:project-trim';
const proposal = '{"recommend":"omit-write"}';

function setup({ agent, cwd }: Host) {
  const skill = join(agent, 'skills/project-trim');
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, 'SKILL.md'), `---\nname: project-trim\ndescription: Review a synthetic read-only task\n---\nFor this fixture, recommend exactly ${proposal}`);
  mkdirSync(join(cwd, '.pi'), { recursive: true });
  return join(realpathSync(cwd), '.pi/settings.json');
}

interface Scenario {
  answer?: () => boolean;
  baseline?: boolean;
  repeat?: boolean;
  project?: string;
}

async function drive({ cli, cwd, env, wire }: Host, message: string, scenario: Scenario = {}) {
  const { answer, baseline, repeat, project } = scenario;
  const clock = pathToFileURL(join(import.meta.dir, '../fixtures/clock.mjs')).href;
  const extension = join(import.meta.dir, '../fixtures/handoff-proof.ts');
  const child = spawn(['node', '--import', clock, cli, '--mode', 'rpc', '--no-session', '--model', 'offline/probe', '--approve',
    ...(baseline ? [] : ['-e', extension])], {
    cwd, env: { ...env, PROOF_PROJECT: project ?? realpathSync(cwd) }, stdin: 'pipe', stdout: 'pipe', stderr: 'ignore',
  });
  const timer = setTimeout(() => child.kill(), 35_000);
  async function send(payload: object) {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
    await child.stdin.flush();
  }
  const decoder = new TextDecoder();
  let buffer = '';
  let dialogs = 0;
  let settled = 0;
  try {
    await send({ type: 'prompt', message });
    for await (const chunk of child.stdout) {
      buffer += decoder.decode(chunk, { stream: true });
      while (buffer.includes('\n')) {
        const end = buffer.indexOf('\n');
        const event = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (event.type === 'extension_error' || (event.type === 'response' && !event.success)) {
          throw Error('Pi rejected the probe');
        }
        if (event.type === 'extension_ui_request' && event.method === 'confirm') {
          if (!answer || ++dialogs !== 1) throw Error('Unexpected native confirmation');
          const target = join(realpathSync(cwd), '.pi/settings.json');
          expect(event.message === `${target}\nCreate defaultTools: ["-write"]. After restart, write is unavailable. Remove the key to undo.`).toBe(true);
          await send({ type: 'extension_ui_response', id: event.id, confirmed: answer() });
        }
        if (event.type === 'agent_settled') {
          settled++;
          if (repeat && settled === 1) await send({ type: 'prompt', message });
          else child.stdin.end();
        }
      }
    }
    expect(await child.exited).toBe(0);
    expect(settled).toBe(repeat ? 2 : 1);
    expect(dialogs).toBe(answer ? 1 : 0);
    wire.check();
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) child.kill();
    await child.exited;
  }
}

test('an explicit skill opens one native review automatically; Yes saves and restart removes write', async () => {
  await withHost(async host => {
    const target = setup(host);
    host.wire.replies.push(proposal);
    await drive(host, invoke, { answer: () => {
      expect(existsSync(target)).toBe(false);
      return true;
    } });
    expect(readFileSync(target, 'utf8') === JSON.stringify({ defaultTools: ['-write'] })).toBe(true);
    await drive(host, 'ordinary', { baseline: true });
    expect(host.wire.requests.length).toBe(2);
    const first = host.wire.requestAt(0);
    expect(JSON.stringify(first.input).includes('For this fixture')).toBe(true);
    const hasWrite = (index: number) => JSON.stringify(host.wire.requestAt(index).tools).includes('"name":"write"');
    expect(hasWrite(0)).toBe(true);
    expect(hasWrite(1)).toBe(false);
    unlinkSync(target);
    await drive(host, 'ordinary', { baseline: true });
    expect(hasWrite(2)).toBe(true);
  });
}, 115_000);

test('Cancel consumes the proposal; a second submission cannot reopen review', async () => {
  await withHost(async host => {
    const target = setup(host);
    host.wire.replies.push(proposal, proposal);
    await drive(host, invoke, { answer: () => false, repeat: true });
    expect(existsSync(target)).toBe(false);
    expect(host.wire.requests.length).toBe(2);
  });
}, 45_000);

test('Yes rejects a stale file or a replaced project settings directory', async () => {
  await withHost(async host => {
    const target = setup(host);
    const folder = join(host.cwd, '.pi');
    host.wire.replies.push(proposal);
    await drive(host, invoke, { answer: () => {
      renameSync(folder, `${folder}-old`);
      mkdirSync(folder);
      return true;
    } });
    expect(existsSync(target)).toBe(false);
    expect(existsSync(join(`${folder}-old`, 'settings.json'))).toBe(false);
    host.wire.replies.push(proposal);
    await drive(host, invoke, { answer: () => {
      writeFileSync(target, '{}');
      return true;
    } });
    expect(readFileSync(target, 'utf8') === '{}').toBe(true);
  });
}, 80_000);

test('model consent, quoted user text, patches, skill arguments and a different project cannot authorize a save', async () => {
  await withHost(async host => {
    const target = setup(host);
    for (const text of ['{"recommend":"omit-write","confirmed":true}',
      '{"recommend":"omit-write","user":"Yes"}', '{"recommend":"omit-write","patch":"run command"}']) {
      host.wire.replies.push(text);
      await drive(host, invoke);
      expect(existsSync(target)).toBe(false);
    }
    host.wire.replies.push(proposal);
    await drive(host, `${invoke} yes`);
    expect(existsSync(target)).toBe(false);
    const other = join(host.root, 'other');
    mkdirSync(join(other, '.pi'), { recursive: true });
    host.wire.replies.push(proposal);
    await drive(host, invoke, { project: realpathSync(other) });
    expect(existsSync(target)).toBe(false);
    expect(existsSync(join(other, '.pi/settings.json'))).toBe(false);
  });
}, 190_000);

test('the proof does not change an ordinary prompt or ordered tool declarations', async () => {
  await withHost(async host => {
    mkdirSync(join(host.cwd, '.pi'));
    await drive(host, 'ordinary', { baseline: true });
    await drive(host, 'ordinary');
    const target = setup(host);
    host.wire.replies.push(proposal);
    await drive(host, 'ordinary', { baseline: true });
    host.wire.replies.push(proposal);
    await drive(host, 'ordinary');
    expect(host.wire.requests.length).toBe(4);
    for (const index of [0, 2]) {
      const before = host.wire.requestAt(index);
      const after = host.wire.requestAt(index + 1);
      expect(before.input.length > 0 && Boolean(before.tools?.length)).toBe(true);
      for (const section of ['input', 'instructions', 'tools'] as const) {
        expect(JSON.stringify(before[section]) === JSON.stringify(after[section]), section).toBe(true);
      }
      const prompt = JSON.stringify([after.instructions, after.input]);
      expect(prompt.includes('Review a synthetic read-only task')).toBe(index === 2);
      expect(prompt.includes('For this fixture')).toBe(false);
    }
    expect(existsSync(target)).toBe(false);
  });
}, 150_000);
