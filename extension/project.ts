import { lstatSync, mkdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { inert, mask, object, privateField } from './capture.ts';
import { checkCredentials, validateMcp, validateSettings } from './validation.ts';
import { readConfig, validModelId } from './preferences.ts';

export type Document = Record<string, unknown>;

function parse(raw: string | undefined): Document {
  if (raw === undefined) return {};
  const result: unknown = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!object(result)) throw Error('Invalid document');
  return result;
}

function directory(path: string) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isDirectory() || realpathSync(path) !== resolve(path)) throw Error('Redirected folder');
  return `${stat.dev}:${stat.ino}`;
}

function read(file: string) {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && stat.nlink !== 1) throw Error('Linked document');
  return readConfig(file);
}

export function projectModel(cwd: string, trusted: boolean) {
  if (!trusted) return undefined;
  const dir = join(cwd, '.pi');
  directory(dir);
  const value = parse(read(join(dir, 'project-context.json')))['compactionModel'];
  if (value !== undefined && !validModelId(value)) throw Error('Invalid model');
  return value;
}

export function display(value: unknown) {
  if (value === undefined) return 'not set';
  return mask(JSON.stringify(value, (name, entry) => privateField(name) ? '[masked]' : entry));
}

function diff(before: Document, after: Document, path = ''): string[] {
  const changes: string[] = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const left = Object.hasOwn(before, key) ? before[key] : undefined;
    const right = Object.hasOwn(after, key) ? after[key] : undefined;
    if (JSON.stringify(left) === JSON.stringify(right)) continue;
    const name = `${path}/${mask(key.replaceAll('~', '~0').replaceAll('/', '~1'))}`;
    if (privateField(key)) changes.push(`${name}: [masked change]`);
    else if (object(left) || object(right)) {
      const nested = diff(object(left) ? left : {}, object(right) ? right : {}, name);
      changes.push(...(nested.length ? nested : [`${name}: ${display(left)} → ${display(right)}`]));
    } else changes.push(`${name}: ${display(left)} → ${display(right)}`);
  }
  return changes;
}

export function openProject(cwd: string, agent: string, trusted: () => boolean) {
  if (!trusted()) throw Error('Project trust required');
  const root = resolve(cwd);
  const folder = join(root, '.pi');
  const rootId = directory(root);
  let folderId = directory(folder);
  if (!rootId || folder === realpathSync(agent)) throw Error('Invalid project');
  function guard() {
    if (!trusted() || directory(root) !== rootId || directory(folder) !== folderId) throw Error('Project changed');
  }
  function load(name: string) {
    const file = join(folder, name);
    const before = read(file);
    const data = parse(before);
    const global = name === 'project-context.json' ? undefined : join(agent, name);
    const inherited = global ? readConfig(global) : undefined;
    return { file, before, data, global, inherited, defaults: parse(inherited) };
  }
  const settings = load('settings.json');
  const mcp = load('mcp.json');
  // All editors, including migration and recommendation review, require a valid base map.
  if ('mcpServers' in mcp.data && !object(mcp.data['mcpServers'])) throw new Error('Invalid server map');
  const context = load('project-context.json');
  const documents = [settings, mcp, context];
  function plan() {
    const model = context.data['compactionModel'];
    if (model !== undefined && !validModelId(model)) throw Error('Invalid summary destination');
    if (Object.keys(context.data).some(k => k !== 'compactionModel')) throw Error('Unknown extension field');
    validateSettings(settings.data, parse(settings.before));
    validateMcp(mcp.data, parse(mcp.before), mcp.defaults);
    return documents.flatMap(doc => {
      const lines = diff(parse(doc.before), doc.data);
      if (!lines.length) return [];
      const after = JSON.stringify(doc.data, null, 2) + '\n';
      if (Buffer.byteLength(after) > 1024 * 1024) throw Error('Document too large');
      return [{ ...doc, lines, after, temp: `${doc.file}.${randomUUID()}.tmp` }];
    });
  }
  let reviewed: string | undefined;
  function preview() {
    const updates = plan();
    reviewed = JSON.stringify(updates.map(d => [d.file, d.after]));
    if (!updates.length) return '';
    return [`Launch: ${inert(root)}`, ...updates.flatMap(d => [inert(d.file), ...d.lines]),
      'Shared project change. Restart Pi in this directory to verify activation.'].join('\n');
  }
  function save() {
    const updates = plan();
    if (!updates.length) return;
    if (reviewed !== JSON.stringify(updates.map(d => [d.file, d.after]))) throw Error('Draft changed');
    checkCredentials(mcp.data, parse(mcp.before));
    const staged = new Set<string>();
    const written: typeof updates = [];
    function verify() {
      guard();
      for (const doc of documents) {
        const prior = written.find(w => w.file === doc.file);
        if (read(doc.file) !== (prior ? prior.after : doc.before) ||
            (doc.global && readConfig(doc.global) !== doc.inherited)) throw Error('Stale document');
      }
    }
    try {
      verify();
      if (!folderId) {
        mkdirSync(folder, { mode: 0o700 });
        folderId = directory(folder);
      }
      for (const { temp, after } of updates) {
        guard();
        writeFileSync(temp, after, { flag: 'wx', mode: 0o600 });
        staged.add(temp);
      }
      for (const update of updates) {
        verify();
        if (read(update.temp) !== update.after) throw Error('Staged file changed');
        renameSync(update.temp, update.file);
        staged.delete(update.temp);
        written.push(update);
      }
      verify();
    } catch (error) {
      const failures = [];
      for (const { file, before, after, temp } of written.toReversed()) {
        try {
          guard();
          if (read(file) !== after) throw Error('Cannot safely restore', { cause: error });
          if (before === undefined) unlinkSync(file);
          else {
            writeFileSync(temp, before, { flag: 'wx', mode: 0o600 });
            staged.add(temp);
            guard();
            if (read(file) !== after || read(temp) !== before) throw Error('Cannot safely restore', { cause: error });
            renameSync(temp, file);
            staged.delete(temp);
          }
        } catch (failure) { failures.push(failure); }
      }
      if (failures.length) throw new AggregateError(failures, 'Incomplete rollback', { cause: error });
      throw error;
    } finally {
      for (const temp of staged) {
        try {
          if (directory(root) === rootId && directory(folder) === folderId) unlinkSync(temp);
        } catch { /* Never follow a redirected directory during cleanup. */ }
      }
    }
  }
  return { root, folder, settings: settings.data, mcp: mcp.data, context: context.data,
    defaults: settings.defaults, servers: mcp.defaults, save, preview };
}

export type Project = ReturnType<typeof openProject>;
