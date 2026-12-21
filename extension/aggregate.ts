import { getAgentDir, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { lstatSync, mkdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { key, readConfig } from './preferences.ts';
import { object, type Capture } from './capture.ts';
import { distribution } from './accounting.ts';

const categories = ['Instructions', 'Tool declarations', 'MCP declarations', 'Discovery results', 'Tool results', 'Summaries', 'Messages', 'Unclassified'];

function counts(item: Capture) {
  const { groups } = distribution(item);
  return { time: item.time, categories: Object.fromEntries(groups.map(g => [g.name, g.tokens])) };
}

function valid(row: unknown): row is ReturnType<typeof counts> {
  return object(row) && Object.keys(row).length === 2 && Number.isSafeInteger(row['time']) &&
    object(row['categories']) && Object.entries(row['categories']).every(([name, n]) => categories.includes(name) && Number.isSafeInteger(n) && Number(n) >= 0);
}

function store(ctx: ExtensionContext) {
  const directory = join(getAgentDir(), 'pi-context-counts');
  const root = realpathSync(ctx.cwd);
  const project = key(root);
  const file = join(directory, project + '.json');
  const check = () => {
    const stat = lstatSync(directory, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw Error('Invalid count directory');
  };
  check();
  const previous = readConfig(file);
  const data: unknown = previous === undefined ? {} : JSON.parse(previous);
  if (!object(data)) throw Error('Invalid history');
  const enabled = data['enabled'] === 1;
  const rows = Array.isArray(data['history']) ? data['history'].filter(valid).slice(-20) : [];
  function write(active: boolean, samples: ReturnType<typeof counts>[], version: number[]) {
    check();
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temp = `${file}.lock`;
    writeFileSync(temp, JSON.stringify({ enabled: Number(active), version, history: samples.slice(-20) }), { flag: 'wx', mode: 0o600 });
    try {
      check();
      if (previous !== readConfig(file)) throw Error('History changed');
      renameSync(temp, file);
    } catch (error) {
      check();
      unlinkSync(temp);
      throw error;
    }
  }
  const version: number[] = Array.isArray(data['version']) && data['version'].length === 16 &&
    data['version'].every(n => Number.isInteger(n) && n >= 0 && n <= 255) ? data['version'] : [];
  return { enabled, rows, version, write, project };
}

function contract(item: Capture, project: string) {
  return [...Buffer.from(key(project, item.model, item.adapter, 'ceil-utf8-json-v1'), 'hex').subarray(0, 16)];
}

export function aggregates(pi: ExtensionAPI, latest: () => Capture | undefined) {
  let unavailable = false;
  let seen: number | undefined;
  pi.on('session_start', () => { unavailable = false; seen = undefined; });
  pi.on('message_end', (event, ctx) => {
    if (event.message.role !== 'assistant' || ['error', 'aborted'].includes(event.message.stopReason)) return;
    const item = latest();
    if (!item || item.id === seen || item.omitted) return;
    seen = item.id;
    try {
      const local = store(ctx);
      if (!local.enabled) return;
      const version = contract(item, local.project);
      const rows = version.join() === local.version.join() ? local.rows : [];
      local.write(true, [...rows, counts(item)], version);
      unavailable = false;
    } catch { unavailable = true; }
  });
  return async function manage(ctx: ExtensionContext) {
    const local = store(ctx);
    const item = latest();
    const right = local.rows.at(-1);
    const left = local.rows.at(-2);
    const comparable = item && !item.omitted && contract(item, local.project).join() === local.version.join();
    const changes = comparable && left && right ? categories.map(name =>
      `${name}: ${(right.categories[name] ?? 0) - (left.categories[name] ?? 0)} estimated tokens`) : ['Not comparable · missing or incompatible baseline'];
    const title = [`Local history: ${local.enabled ? 'enabled' : 'disabled'} · ${local.rows.length}/20`,
      'Last two compatible observations · size changes, not verified savings', ...changes];
    if (unavailable) title.push('Some counts could not be recorded.');
    const choice = await ctx.ui.select(title.join('\n'), ['Enable', 'Disable', 'Clear', 'Cancel']);
    if (choice === 'Enable' || choice === 'Disable') local.write(choice === 'Enable', local.rows, local.version);
    if (choice === 'Clear') local.write(local.enabled, [], []);
  };
}
