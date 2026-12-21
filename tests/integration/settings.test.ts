import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain, type Answer } from '../fixtures/rpc.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];

function editor({ cwd, agent, env, cli, wire }: Host, inherited: object, project?: object) {
  installPlain(agent);
  const globalFile = join(agent, 'settings.json');
  const file = join(cwd, '.pi/settings.json');
  writeFileSync(globalFile, JSON.stringify(inherited));
  if (project) {
    mkdirSync(join(cwd, '.pi'), { recursive: true });
    writeFileSync(file, JSON.stringify(project));
  }
  return {
    read: () => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined,
    async open(...answers: Answer[]) {
      const { text } = await drive(cwd, env, answers, false, cli, '/context settings', false, true);
      expect(wire.requests.length).toBe(0);
      expect(readFileSync(globalFile, 'utf8') === JSON.stringify(inherited)).toBe(true);
      expect(existsSync(join(cwd, '.pi/project-context.json'))).toBe(false);
      return text;
    },
  };
}

test('compaction reserve changes after restart and resets without deleting sibling fields', async () => {
  await withHost(async host => {
    const original = { compaction: { keepRecentTokens: 6000 }, future: { retain: 7 } };
    const ui = editor(host, { compaction: { reserveTokens: 8000, enabled: true } }, original);
    const saved = await ui.open('compaction', 'reserveTokens', 'Edit', '9000', 'Back', 'Preview', true);
    expect(/pending.*restart/i.test(saved)).toBe(true);
    expect(ui.read()).toEqual({ ...original, compaction: { keepRecentTokens: 6000, reserveTokens: 9000 } });

    const reset = await ui.open('compaction', 'reserveTokens', 'Reset', 'Back', 'Preview', true);
    expect(/inherited[^\d\n]*8000/i.test(reset)).toBe(true);
    expect(/loaded[^\d\n]*9000/i.test(reset)).toBe(true);
    expect(ui.read()).toEqual(original);
    const restarted = await ui.open('compaction', 'Back', 'Cancel');
    expect(/loaded[^\d\n]*8000/i.test(restarted)).toBe(true);
  });
}, 250_000);

test('a draft reset shows the inherited value separately from the loaded override', async () => {
  await withHost(async host => {
    const ui = editor(host, { quietStartup: false }, { quietStartup: true });
    const result = await ui.open('quietStartup', 'Reset', 'Cancel');
    expect(/inherited[^\n]*?false/i.test(result)).toBe(true);
    expect(/effective[^\n]*?false/i.test(result)).toBe(true);
    expect(/loaded[^\n]*?true/i.test(result)).toBe(true);
    expect(ui.read()).toEqual({ quietStartup: true });
  });
}, 90_000);

test('one approval saves text, number, enum and boolean overrides; reset restores inheritance', async () => {
  await withHost(async host => {
    const original = { future: true };
    const ui = editor(host, {
      defaultModel: 'probe', editorPaddingX: 1, steeringMode: 'one-at-a-time', hideThinkingBlock: true,
    }, original);
    const saved = await ui.open(
      'defaultModel', 'Edit', 'summary', 'editorPaddingX', 'Edit', '2',
      'steeringMode', 'all', 'hideThinkingBlock', 'false', 'Preview', true,
    );
    expect(/restart/i.test(saved)).toBe(true);
    expect(ui.read()).toEqual({
      ...original, defaultModel: 'summary', editorPaddingX: 2, steeringMode: 'all', hideThinkingBlock: false,
    });
    await ui.open('defaultModel', 'Reset', 'editorPaddingX', 'Reset',
      'steeringMode', 'Reset', 'hideThinkingBlock', 'Reset', 'Preview', true);
    expect(ui.read()).toEqual(original);
  });
}, 170_000);

test('declining the preview discards the edited scalar without creating project settings', async () => {
  await withHost(async host => {
    const ui = editor(host, { editorPaddingX: 1 });
    await ui.open('editorPaddingX', 'Edit', '3', 'Preview', false);
    expect(ui.read()).toBeUndefined();
  });
}, 90_000);

for (const [key, invalid] of [['editorPaddingX', '4'], ['fullscreenWheelScrollLines', '101']] as const) {
  test(`visual settings reject ${key} ${invalid} before preview and keep the original value`, async () => {
    await withHost(async host => {
      const original = { [key]: 2 };
      const ui = editor(host, {}, original);
      const text = await ui.open(key, 'Edit', invalid, 'Cancel');
      const row = key + ' · inherited ';
      const beforeMenu = text.slice(0, text.lastIndexOf(row));
      expect(/invalid|out of range|must be|maximum/i.test(beforeMenu)).toBe(true);
      expect(text.slice(text.lastIndexOf(row)).split(' · loaded')[0]).toContain(' · project 2 · effective 2');
      expect(ui.read()).toEqual(original);
    });
  }, 90_000);
}

test('Pi rejects a negative compaction reserve without writing project settings', async () => {
  await withHost(async host => {
    const ui = editor(host, {});
    const result = await ui.open('compaction', 'reserveTokens', 'Edit', '-1', 'Back', 'Cancel');
    expect(/invalid|non.?negative|at least 0|minimum|must be/i.test(result)).toBe(true);
    expect(ui.read()).toBeUndefined();
  });
}, 90_000);

test('global-only settings are not editable and are not copied into an approved project', async () => {
  await withHost(async ({ cwd, agent, env, cli, wire }) => {
    installPlain(agent);
    const file = join(agent, 'settings.json');
    const inherited = JSON.stringify({ deviceId: 'synthetic-device', quietStartup: false });
    writeFileSync(file, inherited);
    const { menus, text } = await drive(cwd, env, ['quietStartup', 'true', 'Preview', true],
      false, cli, '/context settings', false, true);
    const selections = menus.flatMap(menu => menu.options);
    for (const field of ['defaultProjectTrust', 'selfUpdateCommand', 'deviceId', 'httpProxy']) {
      expect(selections.some(option => option.startsWith(field) && !/read.only|global.only/i.test(option)), field)
        .toBe(false);
    }
    expect(/global.only|read.only/i.test(text)).toBe(true);
    expect(readFileSync(file, 'utf8') === inherited).toBe(true);
    expect(JSON.parse(readFileSync(join(cwd, '.pi/settings.json'), 'utf8'))).toEqual({ quietStartup: true });
    expect(wire.requests.length).toBe(0);
  });
}, 90_000);
