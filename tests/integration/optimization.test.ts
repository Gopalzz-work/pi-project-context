import { expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { exposureServer, markers } from '../fixtures/exposure.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Step } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const serverName = 'sample53';
const prompt: Step = { type: 'prompt', message: 'first' };

async function scenario(exposure: 'direct' | 'codemode',
  run: (host: Host, counts: ReturnType<typeof exposureServer>['counts']) => Promise<void>) {
  const server = exposureServer();
  try {
    await withHost(async host => {
      installPlain(host.agent);
      mkdirSync(join(host.cwd, '.pi'));
      writeFileSync(join(host.agent, 'mcp.json'), JSON.stringify({
        mcpServers: { [serverName]: { url: server.url, exposure } },
      }));
      await run(host, server.counts);
    });
  } finally {
    server.close();
  }
}

async function approve({ agent, cwd, env, cli, wire }: Host, steps: Step[] = [], afterReview: Step[] = []) {
  const skill = join(agent, 'skills/project-trim');
  mkdirSync(skill, { recursive: true });
  copyFileSync(join(import.meta.dir, '../../.pi/skills/project-trim/SKILL.md'), join(skill, 'SKILL.md'));
  wire.replies.push(JSON.stringify({ projectTrim: 1, disableMcp: [serverName] }));
  const review: Step = { type: 'prompt', message: `/skill:project-trim review ${serverName}` };
  const view = await drive(cwd, env, ['Local history', 'Enable', true, 'Optimization report', 'Cancel'],
    false, cli, ['/context diff', ...steps, review, ...afterReview, '/context diff'], false, true);
  wire.check();
  expect(view.confirmations.length).toBe(1);
  const report = reportText(view);
  expect(/pending restart/i.test(report)).toBe(true);
  expect(/not comparable/i.test(report)).toBe(true);
  return report;
}

async function disable({ cwd, env, cli, wire }: Host) {
  const view = await drive(cwd, env, [`Server ${serverName}`, 'Disable', 'Preview', true],
    false, cli, [prompt, '/context mcp'], false, true);
  wire.check();
  expect(view.confirmations.length).toBe(1);
  const saved: unknown = JSON.parse(readFileSync(join(cwd, '.pi/mcp.json'), 'utf8'));
  expect(isDeepStrictEqual(saved, { mcpServers: { [serverName]: { enabled: false } } })).toBe(true);
}

function reportText(view: Awaited<ReturnType<typeof drive>>) {
  const menu = view.menus.at(-1);
  if (!menu) throw Error('Missing report');
  const report = [menu.title, ...menu.options].join('\n');
  expect(report.includes(serverName)).toBe(true);
  expect(report.includes('Prediction')).toBe(true);
  expect(/history/i.test(report)).toBe(true);
  return report;
}

test('the report does not predict fewer connections without a disabled server', async () => {
  await scenario('direct', async ({ cwd, env, cli, wire }) => {
    const view = await drive(cwd, env, ['Optimization report', 'Cancel'], false, cli, '/context diff', false, true);
    expect(view.text.includes('No disabled project servers')).toBe(true);
    expect(/fewer.*connections/i.test(view.text)).toBe(false);
    expect(wire.requests.length).toBe(0);
  });
}, 90_000);

test('Optimization report checks a direct declaration after restart without local history', async () => {
  await scenario('direct', async (host, counts) => {
    const { cwd, env, cli, wire, agent } = host;
    await disable(host);
    expect(wire.requests.length).toBe(1);
    expect(counts.lists).toBeGreaterThan(0);
    const declared = (index: number) =>
      JSON.stringify(wire.requestAt(index).tools ?? []).includes(markers.direct.description);
    expect(declared(0)).toBe(true);
    const before = counts.requests;
    const view = await drive(cwd, env, ['Optimization report', 'Cancel'], false, cli,
      [prompt, '/context diff'], false, true);
    wire.check();
    expect(wire.requests.length).toBe(2);
    expect(declared(1)).toBe(false);
    expect(counts.requests).toBe(before);
    expect(existsSync(join(agent, 'pi-context-counts'))).toBe(false);
    const report = reportText(view);
    expect(/not comparable/i.test(report)).toBe(true);
    expect(/absent/i.test(report)).toBe(true);
    expect(/does not prove disconnection/i.test(report)).toBe(true);
    expect(/\d\s*%/.test(report)).toBe(false);
  });
}, 180_000);

test('Discovery and a longer conversation do not count as declaration savings', async () => {
  await scenario('codemode', async (host, counts) => {
    const { cwd, env, cli, wire } = host;
    const tool = markers.codemode;
    wire.replies.push([{ name: 'codemode', args: { code: `return await api("mcp__${serverName}__${tool.name}")` } }], []);
    const pending = await approve(host, [prompt]);
    expect(/unverified/i.test(pending)).toBe(true);
    expect(wire.requests.length).toBe(3);
    expect(counts.calls).toBe(0);
    const before = counts.requests;
    const longer: Step = { type: 'prompt', message: 'unrelated '.repeat(200) };
    const view = await drive(cwd, env, ['Optimization report', 'Cancel'], false, cli,
      [prompt, longer, '/context diff'], false, true);
    wire.check();
    expect(counts.requests).toBe(before);
    expect(wire.requests.length).toBe(5);
    const discovery = wire.requests.map(request => JSON.stringify(request.input).includes(tool.description));
    expect(discovery).toEqual([false, true, true, false, false]);
    expect(wire.requests.some(request => JSON.stringify(request.tools ?? []).includes(tool.description))).toBe(false);
    expect(isDeepStrictEqual(wire.requestAt(3).tools, wire.requestAt(4).tools)).toBe(true);
    expect(wire.requestAt(4).input.length).toBeGreaterThan(wire.requestAt(3).input.length);
    const report = reportText(view);
    expect(/absent/i.test(report)).toBe(true);
    expect(/not comparable/i.test(report)).toBe(true);
    expect(/\d\s*%/.test(report)).toBe(false);
  });
}, 240_000);

test('A changed project override invalidates the approved comparison even if the server stays disabled', async () => {
  await scenario('direct', async host => {
    const { cwd, env, cli, wire } = host;
    await approve(host);
    const file = join(cwd, '.pi/mcp.json');
    const saved: unknown = JSON.parse(readFileSync(file, 'utf8'));
    expect(isDeepStrictEqual(saved, { mcpServers: { [serverName]: { enabled: false } } })).toBe(true);
    writeFileSync(file, JSON.stringify({
      mcpServers: { [serverName]: { enabled: false, exposure: 'codemode' } },
    }));
    const view = await drive(cwd, env, ['Optimization report', 'Cancel'], false, cli,
      [prompt, '/context diff'], false, true);
    wire.check();
    expect(wire.requests.length).toBe(2);
    const declared = wire.requests.map(request => JSON.stringify(request.tools ?? []).includes(markers.direct.description));
    expect(declared).toEqual([true, false]);
    const report = reportText(view);
    expect(/not comparable/i.test(report)).toBe(true);
    expect(/Observed MCP declarations: -?\d/i.test(report)).toBe(false);
  });
}, 180_000);

test('restoring a project after observation cannot make an unrelated baseline comparable', async () => {
  await scenario('direct', async host => {
    const { cwd, env, cli } = host;
    await approve(host);
    const file = join(cwd, '.pi/mcp.json');
    const reviewed = readFileSync(file, 'utf8');
    writeFileSync(file, '{}');
    let restored = false;
    const view = await drive(cwd, env, ['Optimization report', 'Cancel'], false, cli,
      [prompt, '/context diff'], false, true, () => {
        if (!restored) writeFileSync(file, reviewed);
        restored = true;
      });
    expect(restored).toBe(true);
    expect(/not comparable/i.test(reportText(view))).toBe(true);
  });
}, 180_000);

test('An observation before restart earns no credit and cannot replace the first observation after restart', async () => {
  await scenario('direct', async host => {
    const { cwd, env, cli, wire } = host;
    const pending = await approve(host, [], [prompt]);
    expect(/still declared/i.test(pending)).toBe(true);
    expect(/Observed MCP declarations: -?\d/i.test(pending)).toBe(false);
    const view = await drive(cwd, env, ['Optimization report', 'Cancel'], false, cli,
      [prompt, '/context diff'], false, true);
    wire.check();
    const declared = wire.requests.map(request => JSON.stringify(request.tools ?? []).includes(markers.direct.description));
    expect(declared).toEqual([true, true, false]);
    expect(/MCP declarations: -[1-9]\d* estimated tokens/i.test(reportText(view))).toBe(true);
  });
}, 180_000);

test('Approval keeps a direct declaration pending until restart and reports its estimated reduction', async () => {
  await scenario('direct', async (host, counts) => {
    const { cwd, env, cli, wire } = host;
    const pending = await approve(host);
    expect(wire.requests.length).toBe(1);
    expect(JSON.stringify(wire.requestAt(0).tools ?? []).includes(markers.direct.description)).toBe(true);
    expect(/still declared/i.test(pending)).toBe(true);
    const before = counts.requests;
    const view = await drive(cwd, env, ['Optimization report', 'Cancel'], false, cli,
      [prompt, '/context diff'], false, true);
    wire.check();
    expect(wire.requests.length).toBe(2);
    expect(counts.requests).toBe(before);
    expect(JSON.stringify(wire.requestAt(1).tools ?? []).includes(markers.direct.description)).toBe(false);
    const report = reportText(view);
    expect(/absent/i.test(report)).toBe(true);
    expect(/MCP declarations: -[1-9]\d* estimated tokens/i.test(report)).toBe(true);
    const dir = join(host.agent, 'pi-context-counts');
    const records = readdirSync(dir).map(file => readFileSync(join(dir, file), 'utf8')).join('\n');
    expect(records.includes('"Messages"')).toBe(true);
    expect(records.includes(serverName)).toBe(false);
    const cleared = await drive(cwd, env, ['Local history', 'Clear', 'Optimization report', 'Cancel'],
      false, cli, [prompt, '/context diff', '/context diff'], false, true);
    wire.check();
    expect(wire.requests.length).toBe(3);
    expect(/not comparable/i.test(reportText(cleared))).toBe(true);
  });
}, 180_000);
