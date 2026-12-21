import { getAgentDir, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { lstatSync, mkdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { key, readConfig } from './preferences.ts';
import { object, type Capture } from './capture.ts';
import { draft } from './editor.ts';
import { openProject, type Project } from './project.ts';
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
  const timestamp = Number.isSafeInteger(data['timestamp']) ? Number(data['timestamp']) : 0;
  function write(active: boolean, samples: ReturnType<typeof counts>[], version: number[], approved = timestamp) {
    check();
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temp = `${file}.lock`;
    writeFileSync(temp, JSON.stringify({ enabled: Number(active), version, timestamp: approved, history: samples.slice(-20) }), { flag: 'wx', mode: 0o600 });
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
  const version: number[] = Array.isArray(data['version']) && [16, 32].includes(data['version'].length) &&
    data['version'].every(n => Number.isInteger(n) && n >= 0 && n <= 255) ? data['version'] : [];
  return { enabled, rows, version, write, project, timestamp };
}

function contract(item: Capture, project: string) {
  return [...Buffer.from(key(project, item.model, item.adapter, 'ceil-utf8-json-v1'), 'hex').subarray(0, 16)];
}

// Match the reviewed project state without keeping server names or document contents.
function configuration(project: Project) {
  return [...Buffer.from(key(project.root, JSON.stringify(project.settings), JSON.stringify(project.mcp)), 'hex').subarray(0, 16)];
}

function fingerprint(ctx: ExtensionContext) {
  if (!ctx.isProjectTrusted()) return undefined;
  return configuration(openProject(ctx.cwd, getAgentDir(), () => ctx.isProjectTrusted())).join();
}

export function aggregates(pi: ExtensionAPI, latest: () => Capture | undefined) {
  let unavailable = false;
  let seen: number | undefined;
  let atLaunch: string | undefined;
  pi.on('session_start', (_event, ctx) => {
    unavailable = false;
    seen = undefined;
    atLaunch = undefined;
    try {
      const local = store(ctx);
      if (local.enabled && local.timestamp) atLaunch = fingerprint(ctx);
    } catch { unavailable = true; }
  });
  pi.on('message_end', (event, ctx) => {
    if (event.message.role !== 'assistant' || ['error', 'aborted'].includes(event.message.stopReason)) return;
    const item = latest();
    if (!item || item.id === seen || item.omitted) return;
    seen = item.id;
    try {
      const local = store(ctx);
      if (!local.enabled) return;
      const version = contract(item, local.project);
      // Only a process that started after the approval can observe startup changes.
      if (local.timestamp && performance.timeOrigin <= local.timestamp) return;
      const compatible = version.join() === local.version.slice(0, 16).join() &&
        (!local.timestamp || (atLaunch === local.version.slice(16).join() && fingerprint(ctx) === atLaunch));
      const rows = compatible ? local.rows : [];
      local.write(true, [...rows, counts(item)], compatible ? local.version : version, compatible ? local.timestamp : 0);
      unavailable = false;
    } catch { unavailable = true; }
  });
  let pending = new Set<string>();
  pi.on('session_shutdown', () => { pending.clear(); });
  function approved(ctx: ExtensionContext, names: string[], project: Project) {
    pending = new Set(names);
    try {
      const local = store(ctx);
      const item = latest();
      if (local.enabled && item && !item.omitted && !item.failed && item.time === local.rows.at(-1)?.time) {
        const version = [...contract(item, local.project), ...configuration(project)];
        local.write(true, local.rows, version, Date.now());
      } else if (local.enabled) local.write(true, local.rows, local.version.slice(0, 16), 0);
    } catch { unavailable = true; }
  }
  async function report(ctx: ExtensionContext) {
    const project = draft(ctx);
    if (!project) return;
    const item = latest();
    const local = store(ctx);
    const disabled = project.mcp['mcpServers'];
    const rows: string[] = [];
    const current = item && !item.omitted && !item.failed && item.adapter === 'openai-responses' ? item : undefined;
    if (object(disabled)) for (const [name, data] of Object.entries(disabled)) {
      if (!object(data) || data['enabled'] !== false || !/^[\w-]+$/.test(name)) continue;
      const prefix = 'mcp__' + name + '__';
      const present = current?.segments.some(s => {
        if (!s.path.startsWith('tools[')) return false;
        const v: unknown = JSON.parse(s.text);
        return object(v) && typeof v['name'] === 'string' && v['name'].startsWith(prefix);
      });
      const state = pending.has(name) ? 'approved · pending restart' : 'configured disabled';
      const exposure = present === undefined ? 'unverified' : present ? 'unchanged · still declared' : 'absent from captured declarations';
      rows.push(`${name} · ${state} · ${exposure}`);
    }
    const baseline = local.rows.findLast(r => r.time <= local.timestamp);
    const next = local.rows.find(r => r.time > local.timestamp);
    const comparable = current && baseline && next && local.enabled && local.timestamp && !pending.size && rows.length > 0 &&
      performance.timeOrigin > local.timestamp && !unavailable && atLaunch === local.version.slice(16).join() &&
      [...contract(current, local.project), ...configuration(project)].join() === local.version.join();
    const result = comparable && baseline && next ?
      `Observed MCP declarations: ${(next.categories['MCP declarations'] ?? 0) - (baseline.categories['MCP declarations'] ?? 0)} estimated tokens. Not proof of causation.` :
      'Observed: not comparable · missing, partial or incompatible baseline.';
    const prediction = rows.length ? 'Prediction: fewer MCP connections after restart. Token effect unknown.' :
      'No disabled project servers. No connection reduction predicted.';
    const title = [prediction, result,
      'No credit for messages, discovery results or history. Declaration absence does not prove disconnection.',
      'Check /mcp for active connections. No raw approval record survives restart.'];
    await ctx.ui.select(title.join('\n'), ['Cancel', ...rows]);
  }
  async function manage(ctx: ExtensionContext) {
    const local = store(ctx);
    const item = latest();
    const right = local.rows.at(-1);
    const left = local.rows.at(-2);
    const comparable = item && !item.omitted && !item.failed && local.enabled && contract(item, local.project).join() === local.version.slice(0, 16).join();
    const changes = comparable && left && right ? categories.map(name =>
      `${name}: ${(right.categories[name] ?? 0) - (left.categories[name] ?? 0)} estimated tokens`) : ['Not comparable · missing or incompatible baseline'];
    const title = [`Local history: ${local.enabled ? 'enabled' : 'disabled'} · ${local.rows.length}/20`,
      'Last two compatible observations · size changes, not verified savings', ...changes];
    if (unavailable) title.push('Some counts could not be recorded.');
    const choice = await ctx.ui.select(title.join('\n'), ['Enable', 'Disable', 'Clear', 'Cancel']);
    if (choice === 'Enable' || choice === 'Disable') local.write(choice === 'Enable', local.rows, local.version.slice(0, 16), 0);
    if (choice === 'Clear') local.write(local.enabled, [], [], 0);
  }
  return { manage, report, approved };
}
