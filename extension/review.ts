import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { object } from './capture.ts';
import { draft } from './editor.ts';
import type { Project } from './project.ts';

interface Proposal {
  project: Project;
  names: string[];
  until: number;
  session: string;
}

function exactProposal(text: string, names: string[]) {
  try {
    const value: unknown = JSON.parse(text);
    if (!object(value) || value['projectTrim'] !== 1 || Object.keys(value).length !== 2) return false;
    // Reject duplicate keys as well as extra fields and altered selections.
    return text.replace(/\s/g, '') === JSON.stringify({ projectTrim: 1, disableMcp: names }) &&
      JSON.stringify(value['disableMcp']) === JSON.stringify(names);
  } catch { return false; }
}

function resolve(ctx: ExtensionContext, names: string[]): Proposal | undefined {
  if (!ctx.hasUI || !ctx.isProjectTrusted() || names.length > 12 || new Set(names).size !== names.length) return;
  const project = draft(ctx);
  if (!project) return;
  const servers = project.servers['mcpServers'];
  const local = project.mcp['mcpServers'];
  if (!object(servers)) return;
  const changes = object(local) ? { ...local } : {};
  for (const name of names) {
    const server = servers[name];
    if (!Object.hasOwn(servers, name) || !object(server) || server['enabled'] === false || Object.hasOwn(changes, name) ||
        /^(?:__proto__|prototype|constructor|fastsh|context7|project[-_]trim|tool[-_]search|codemode)$/i.test(name)) return;
    changes[name] = { enabled: false };
  }
  project.mcp['mcpServers'] = changes;
  return { names, project, until: Date.now() + 300_000, session: ctx.sessionManager.getSessionId() };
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
    if (event.source === 'extension' || !/^\/skill:project-trim review(?: [\w-]+)+$/.test(event.text)) return;
    try { armed = resolve(ctx, event.text.split(' ').slice(2)); }
    catch { armed = undefined; }
    if (!armed && ctx.hasUI) ctx.ui.notify('No safe project proposal. Advice only.', 'warning');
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
    const risks = `Disable MCP: ${proposal.names.join(', ')}. Lose all tools and resources from these servers.\n` +
      'Prediction: fewer startup connections. Token savings unknown. History remains. Undo: reset each new override in MCP.';
    if (!preview || !await ctx.ui.confirm('Review project-trim recommendations', `${preview}\n${risks}`)) return;
    if (!current()) { ctx.ui.notify('Review expired. Nothing saved.', 'warning'); return; }
    proposal.project.save();
    approved(ctx, proposal.names, proposal.project);
    ctx.ui.notify('Saved once. Pending restart. Reset each added MCP override to undo.', 'info');
  }
  pi.on('agent_end', async (event, ctx) => {
    const candidate = armed;
    armed = undefined;
    if (!candidate) return;
    const reply = event.messages.at(-1);
    if (reply?.role !== 'assistant' || reply.stopReason !== 'stop' || reply.content.length !== 1) return;
    const part = reply.content[0];
    if (part?.type !== 'text' || !exactProposal(part.text, candidate.names)) return;
    const signature = JSON.stringify(candidate.names.toSorted());
    if (consumed.has(signature) || consumed.size >= 100) {
      if (ctx.hasUI) ctx.ui.notify('Already reviewed this selection. Use the MCP editor for further changes.', 'warning');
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
