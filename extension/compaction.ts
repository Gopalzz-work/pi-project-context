import { compact, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';

import type { pressure } from './pressure.ts';
import { validModelId } from './preferences.ts';
import { projectModel } from './project.ts';
import { confirmDraft, draft } from './editor.ts';
import { inert } from './capture.ts';

// Undefined follows Pi. Null means that reading the saved selection failed.
export type Selection = string | undefined | null;
const followChat = 'Follow chat model';

export function describeModel(id: Selection) {
  return id === null ? 'Unavailable · choose a model' : inert(id ?? followChat);
}

export function compactionModels(ctx: ExtensionContext) {
  const available = ctx.scopedModels.length
    ? ctx.scopedModels.map(entry => entry.model)
    : ctx.modelRegistry.getAvailable();
  const options = new Map<string, typeof available[number]>();
  for (const model of available) {
    // A virtual router can choose a different provider at request time.
    if (model.api === 'pi-virtual') continue;
    const id = `${encodeURIComponent(model.provider)}/${model.id}`;
    if (validModelId(id)) options.set(id, model);
  }
  return options;
}

async function pickModel(ctx: ExtensionContext, current: Selection) {
  const options = compactionModels(ctx);
  const selected = await ctx.ui.select(
    `Compaction: ${describeModel(current)}\nThe selected provider receives conversation history for manual and automatic summaries.`,
    ['Back', followChat, ...Array.from(options.keys()).toSorted()]);
  if (selected === followChat) return { id: undefined };
  return selected && options.has(selected) ? { id: selected } : undefined;
}

export function registerCompaction(pi: ExtensionAPI, measure: (ctx: ExtensionContext) => ReturnType<typeof pressure>) {
  let session: { id: string | undefined } | undefined;
  let project: Selection;
  let consent: string | undefined;
  let generation = 0;
  function reset() {
    session = undefined;
    project = undefined;
    consent = undefined;
    generation++;
  }
  const selection = () => session ? session.id : project;
  pi.on('session_start', (_event, ctx) => {
    reset();
    try {
      project = projectModel(ctx.cwd, ctx.isProjectTrusted());
    } catch {
      project = null;
    }
  });
  pi.on('session_shutdown', reset);
  pi.on('model_select', () => { consent = undefined; generation++; });
  pi.on('session_before_compact', async (event, ctx) => {
    const id = selection();
    if (id === undefined) return;
    if (id === null) {
      ctx.ui.notify('Cannot read project-context.json. Choose a session model in /context compaction.', 'warning');
      return { cancel: true };
    }
    if (event.signal.aborted) return { cancel: true };
    try {
      const model = compactionModels(ctx).get(id);
      if (!model) {
        ctx.ui.notify(`Compaction model unavailable: ${id}. Choose another model in /context.`, 'warning');
        return { cancel: true };
      }
      const destination = JSON.stringify([id, model.baseUrl]);
      if ((model.provider !== ctx.model?.provider || model.baseUrl !== ctx.model?.baseUrl) && consent !== destination) {
        const revision = generation;
        if (!ctx.hasUI || !await ctx.ui.confirm('Allow summary provider?',
          `Send conversation history to ${inert(id)} at ${inert(new URL(model.baseUrl).origin)} for this session? Refuse to stop compaction.`) ||
          revision !== generation || event.signal.aborted) {
          if (ctx.hasUI) ctx.ui.notify('Compaction cancelled. Choose Follow chat model to continue.', 'warning');
          return { cancel: true };
        }
        consent = destination;
      }
      // Pi prepares the cut and validates the summary. The registry resolves this provider's credentials.
      const compaction = await compact(event.preparation, model, undefined, undefined,
        event.customInstructions, event.signal, undefined,
        (target, context, options) => ctx.modelRegistry.streamSimple(target, context, options));
      if (event.signal.aborted) return { cancel: true };
      return { compaction };
    } catch {
      if (!event.signal.aborted) {
        ctx.ui.notify(`Compaction failed with ${id}. Check provider access and context size or choose another model.`, 'error');
      }
      return { cancel: true };
    }
  });

  function status() {
    const origin = session ? 'session' : project === undefined ? 'default' : 'project';
    return `Effective: ${describeModel(selection())} · ${origin}\nProject: ${describeModel(project)} · Session: ${session ? describeModel(session.id) : 'not set'}`;
  }
  async function edit(ctx: ExtensionContext) {
    const chat = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : 'unavailable';
    const current = selection();
    const route = current && !consent && (!current.startsWith(encodeURIComponent(ctx.model?.provider ?? '') + '/') || compactionModels(ctx).get(current)?.baseUrl !== ctx.model?.baseUrl)
      ? ' · destination consent required' : '';
    const { tokens, threshold, automatic, keep, reserve } = measure(ctx);
    const distance = tokens !== undefined && threshold !== undefined && automatic ? Math.max(0, threshold - tokens) : 'unavailable';
    const entries = ctx.sessionManager.getBranch().filter(entry => entry.type === 'compaction');
    const title = [`Chat: ${inert(chat)}`, status() + route, `Automatic ${automatic ? 'enabled' : 'disabled'} · Reserve ${reserve} · Keep ${keep}`,
      `Threshold ${automatic ? threshold ?? 'unavailable' : 'disabled'} · Distance ${distance} tokens (estimated)`,
      `Compactions ${entries.length} · archived tokens are not active · summary usage unavailable`];
    if (entries.length > 3) title.push('Latest three boundaries:');
    for (const entry of entries.slice(-3)) {
      title.push(inert(`${entry.timestamp} · ${entry.tokensBefore} tokens before · retained boundary ${entry.firstKeptEntryId}`));
    }
    const action = await ctx.ui.select(title.join('\n'), ['Session', 'Project', 'Clear session override', 'Cancel']);
    if (action === 'Clear session override') session = undefined;
    else if (action === 'Session') {
      const next = await pickModel(ctx, current);
      if (!next) return;
      session = next;
    } else if (action === 'Project') {
      const pending = draft(ctx);
      if (!pending) return;
      const next = await pickModel(ctx, project);
      if (!next) return;
      if (next.id) pending.context['compactionModel'] = next.id;
      else delete pending.context['compactionModel'];
      if (!await confirmDraft(ctx, pending)) return;
      project = next.id;
    } else return;
    generation++;
    consent = undefined;
    ctx.ui.notify(status(), 'info');
  }
  return { edit, status };
}
