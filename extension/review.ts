import { getAgentDir, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { isAbsolute, relative, sep } from 'node:path';
import { mask, object } from './capture.ts';
import { draft, packageId } from './editor.ts';
import type { Document, Project } from './project.ts';

type Source = ReturnType<ExtensionAPI['getCommands']>[number]['sourceInfo'];

interface Proposal {
  project: Project;
  expected: string;
  targets: string[];
  signature: string;
  servers: string[];
  risks: string[];
  until: number;
  session: string;
}

function exactProposal(text: string, expected: string) {
  try {
    // Compare both forms to reject duplicate keys and whitespace inside names.
    return text.replace(/\s/g, '') === expected && JSON.stringify(JSON.parse(text)) === expected;
  } catch { return false; }
}

function disableServer(project: Project, name: string) {
  const servers = project.servers['mcpServers'];
  const local = project.mcp['mcpServers'];
  if (!object(servers) || !Object.hasOwn(servers, name)) return false;
  const server = servers[name];
  if (!object(server) || server['enabled'] === false || (object(local) && Object.hasOwn(local, name)) ||
      /^(?:__proto__|prototype|constructor|fastsh|context7|project[-_]trim|tool[-_]search|codemode)$/i.test(name)) return false;
  project.mcp['mcpServers'] = { ...(object(local) ? local : {}), [name]: { enabled: false } };
  return true;
}

function exclude(data: Document, key: string, target: string) {
  const list = data[key] === undefined ? [] : data[key];
  if (!Array.isArray(list) || !list.every(item => typeof item === 'string') || list.includes('-' + target)) return false;
  data[key] = [...list, '-' + target];
  return true;
}

const pathFrom = (base: string, path: string) => relative(base, path).split(sep).join('/');

// A package filter is relative to its manifest. Do not replace an inherited package or copy its settings.
function packageFilter(project: Project, info: Source): Document | undefined {
  const entries = project.settings['packages'] === undefined ? [] : project.settings['packages'];
  if (!Array.isArray(entries) || !info.baseDir) return;
  const id = packageId(info.source, info.scope === 'user' ? getAgentDir() : project.folder);
  if (!id || mask(info.source) !== info.source || /[?#]|:\/\/[^/]*@/.test(info.source)) return;
  // Pi does not apply package filters to a bare extension file.
  if (id.startsWith('local:') && packageId(info.baseDir, project.folder) !== id) return;
  const matches = entries.filter(entry => packageId(entry, project.folder) === id);
  if (matches.length > 1) return;
  const existing: unknown = matches[0];
  // Converting a project string to an object can activate convention directories absent from its manifest.
  if (existing !== undefined) return object(existing) ? existing : undefined;
  if (info.scope !== 'user') return;
  const inherited = project.defaults['packages'];
  if (!Array.isArray(inherited) || inherited.filter(entry => packageId(entry, getAgentDir()) === id).length !== 1) return;
  const source = id.startsWith('local:') ? pathFrom(project.folder, info.baseDir) : info.source;
  if (!source || mask(source) !== source || packageId(source, project.folder) !== id) return;
  const filter = { source, autoload: false };
  project.settings['packages'] = [...entries, filter];
  return filter;
}

function disableFile(project: Project, key: 'skills' | 'extensions', info: Source) {
  if (info.scope === 'temporary' || !isAbsolute(info.path) || mask(info.path) !== info.path) return false;
  if (info.origin === 'package') {
    if (!info.baseDir) return false;
    const path = pathFrom(info.baseDir, info.path);
    if (!path || path.startsWith('../') || isAbsolute(path)) return false;
    const filter = packageFilter(project, info);
    return !!filter && exclude(filter, key, path);
  }
  // Pi evaluates top-level user paths against user filters, not project filters.
  if (info.scope !== 'project' || !['auto', 'local'].includes(info.source)) return false;
  // Pi applies relative skill filters once per .pi and .agents root. Match only this file.
  return exclude(project.settings, key, key === 'skills' ? info.path : pathFrom(project.folder, info.path));
}

function disableTool(pi: ExtensionAPI, project: Project, name: string) {
  // Extension tools can activate independently of defaultTools. Never disable their owner instead.
  if (!['ls', 'find', 'grep'].includes(name) || !pi.getActiveTools().includes(name) ||
      !pi.getAllTools().some(t => t.name === name && t.sourceInfo.path === 'builtin:' + name)) return false;
  // A CLI-only tool is not a startup default. Appending a modifier to [] can enable unrelated tools.
  const local = project.settings['defaultTools'] ?? [];
  const inherited = project.defaults['defaultTools'] ?? [];
  if (!Array.isArray(local) || !Array.isArray(inherited)) return false;
  const entries = local.some(item => !/^[+-]/.test(item)) ? local : [...inherited, ...local];
  const plain = entries.filter(item => item === name);
  const last = entries.findLast(item => item === '+' + name || item === '-' + name);
  if (plain.length > 1 || !(last ? last === '+' + name : plain.length)) return false;
  return exclude(project.settings, 'defaultTools', name);
}

function disablePlugin(pi: ExtensionAPI, project: Project, name: string) {
  const resources = [...pi.getCommands().filter(c => c.source === 'extension'), ...pi.getAllTools()];
  const matches = resources.filter(item => item.name === name);
  const info = matches[0]?.sourceInfo;
  if (!info || matches.some(item => item.sourceInfo.path !== info.path)) return false;
  const siblings = resources.filter(item => item.sourceInfo.path === info.path);
  if (siblings.some(item => /^(?:context(?::\d+)?|read|bash|powershell|edit|write|codemode|tool[-_]search|mcp)$/i.test(item.name))) return false;
  if (!disableFile(project, 'extensions', info)) return false;
  return { path: info.path, names: siblings.map(item => mask(item.name)).join(', ') };
}

function resolve(pi: ExtensionAPI, ctx: ExtensionContext, names: string[]): Proposal | undefined {
  if (!ctx.hasUI || !ctx.isProjectTrusted() || names.length > 12 || new Set(names).size !== names.length) return;
  const legacy = names.every(name => /^[\w-]+$/.test(name));
  const targets = legacy ? names.map(name => 'mcp:' + name) : names;
  if (!targets.every(target => /^(?:plugin|skill|tool|mcp):[\w-]+$/.test(target))) return;
  const project = draft(ctx);
  if (!project) return;
  const servers: string[] = [];
  const identities: string[] = [];
  const risks = new Set<string>();
  for (const target of targets) {
    const [kind, name] = target.split(':');
    if (!name) return;
    if (kind !== 'plugin') identities.push(target);
    switch (kind) {
      case 'mcp':
        if (!disableServer(project, name)) return;
        servers.push(name);
        risks.add('Lose all tools and resources from these servers. Expect fewer startup connections.');
        break;
      case 'tool':
        if (!disableTool(pi, project, name)) return;
        risks.add('Remove these built-in tools from startup defaults. CLI options can override this selection.');
        break;
      case 'skill': {
        const matches = pi.getCommands().filter(c => c.source === 'skill' && c.name === target);
        const skill = matches[0];
        if (name === 'project-trim' || !skill || matches.length !== 1 || !disableFile(project, 'skills', skill.sourceInfo)) return;
        risks.add('Exclude only the listed skill files. Another skill with the same name can load after restart.');
        break;
      }
      case 'plugin': {
        const plugin = disablePlugin(pi, project, name);
        if (!plugin) return;
        identities.push('plugin:' + plugin.path);
        risks.add(`Lose all hooks, commands and tools from this plugin, including: ${plugin.names}.`);
        break;
      }
      default: return;
    }
  }
  const expected = JSON.stringify(legacy ? { projectTrim: 1, disableMcp: names } : { projectTrim: 2, disable: targets });
  const signature = JSON.stringify(identities.toSorted());
  return { expected, targets, signature, servers, risks: [...risks], project, until: Date.now() + 300_000, session: ctx.sessionManager.getSessionId() };
}

export function recommendations(pi: ExtensionAPI, approved: (ctx: ExtensionContext, names: string[], project: Project) => void) {
  let armed: Proposal | undefined;
  let pending: Proposal | undefined;
  let generation = 0;
  const consumed = new Set<string>();
  function reset() { armed = undefined; pending = undefined; generation++; }
  function leave() { reset(); consumed.clear(); }
  pi.on('session_start', leave);
  pi.on('session_shutdown', leave);
  pi.on('input', (event, ctx) => {
    reset();
    if (event.source === 'extension' || !event.text.startsWith('/skill:project-trim review ')) return;
    try { armed = resolve(pi, ctx, event.text.split(' ').slice(2)); }
    catch { armed = undefined; }
    if (!armed && ctx.hasUI) ctx.ui.notify('No safe project proposal. Advice only. Check exact names and scope in /context resources.', 'warning');
  });
  pi.on('before_agent_start', event => {
    if (event.messageType !== 'user' || !event.prompt.includes('# Project trim')) armed = undefined;
  });
  async function review(ctx: ExtensionContext) {
    const proposal = pending;
    pending = undefined;
    if (!ctx.hasUI) return;
    if (!proposal) { ctx.ui.notify('No pending recommendation. Advice is not approval.', 'info'); return; }
    const revision = generation;
    const current = () => generation === revision && Date.now() < proposal.until && ctx.isProjectTrusted() &&
      ctx.sessionManager.getSessionId() === proposal.session && ctx.cwd === proposal.project.root;
    if (!current()) { ctx.ui.notify('Expired or wrong project. Request a new review.', 'warning'); return; }
    const preview = proposal.project.preview();
    const undo = 'Undo: restore the previous resource lists in Resources and reset new server overrides in MCP.';
    const risks = [`Disable: ${proposal.targets.join(', ')}.`, ...proposal.risks, 'Token savings unknown. History remains.', undo].join('\n');
    if (!preview || !await ctx.ui.confirm('Review project-trim recommendations', `${preview}\n${risks}`)) return;
    if (!current()) { ctx.ui.notify('Review expired. Nothing saved.', 'warning'); return; }
    proposal.project.save();
    approved(ctx, proposal.servers, proposal.project);
    ctx.ui.notify(`Saved once. Pending restart. ${undo}`, 'info');
  }
  pi.on('agent_end', async (event, ctx) => {
    const candidate = armed;
    armed = undefined;
    if (!candidate) return;
    const reply = event.messages.at(-1);
    if (reply?.role !== 'assistant' || reply.stopReason !== 'stop' || reply.content.length !== 1) return;
    const part = reply.content[0];
    if (part?.type !== 'text' || !exactProposal(part.text, candidate.expected)) return;
    const signature = candidate.signature;
    if (consumed.has(signature) || consumed.size >= 100) {
      if (ctx.hasUI) ctx.ui.notify('Already reviewed this selection. Use the project editors for further changes.', 'warning');
      return;
    }
    consumed.add(signature);
    pending = candidate;
    if (ctx.hasUI) {
      try { await review(ctx); }
      catch (error) {
        ctx.ui.notify(error instanceof AggregateError ? 'Incomplete recovery. Check project files.' :
          'Cannot save reviewed changes. Check project revisions and request a new review.', 'error');
      }
    }
  });
  return review;
}
