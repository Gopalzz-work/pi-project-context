import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent';
import { registerCompaction } from './compaction.ts';
import { observe } from './capture.ts';
import { differences, inspect } from './explorer.ts';
import { indicator } from './pressure.ts';
import { mcp, settings } from './editor.ts';
import { recommendations } from './review.ts';
import { usage } from './usage.ts';
import { aggregates } from './aggregate.ts';
import { overview } from './overview.ts';
import { migrate } from './migration.ts';

async function resources(pi: ExtensionAPI, ctx: ExtensionCommandContext) {
  const rows = [
    ...pi.getAllTools().map(t => `${t.name} · tool · ${t.exposure}`),
    ...pi.getCommands().map(c => `${c.name} · ${c.source}`),
    ...pi.getMcpServers().map(s => `${s.name} · MCP`),
    ...ctx.mode === 'tui' ? ctx.ui.getAllThemes().map(t => `${t.name} · theme`) : [],
  ];
  let search = '';
  for (;;) {
    const action = await ctx.ui.select('Loaded resources · read only · not a request', [
      'Search', 'Back', 'Cancel', ...(ctx.isProjectTrusted() ? ['Edit resources'] : []), ...rows.filter(row => row.toLowerCase().includes(search)),
    ]);
    if (!action || action === 'Cancel' || action === 'Back') return action;
    if (action === 'Edit resources') { await settings(pi, ctx, true); return; }
    if (action === 'Search') search = (await ctx.ui.input('Search loaded resources') ?? '').toLowerCase();
  }
}

export function plainContext(pi: ExtensionAPI, command: () => string) {
  const history = observe(pi);
  const local = aggregates(pi, history.latest);
  const meter = indicator(pi);
  const summary = registerCompaction(pi, meter.measure);
  const report = usage(pi);
  const review = recommendations(pi, local.approved);

  return async (ctx: ExtensionCommandContext, args: string) => {
    if (/^trim(?:\s|$)/.test(args)) {
      ctx.ui.notify('Session trim is retired. Use native project settings and restart Pi.', 'info');
      return;
    }
    if (args === 'status') {
      ctx.ui.notify(`Active tools (${pi.getActiveTools().length}) · Compaction: ${summary.status()}`, 'info');
      return;
    }
    let page = args;

    for (;;) {
      let filter = '';
      if (!page) {
        const selection = await overview(ctx, command(), history.latest(), meter.measure(ctx));
        page = selection.page;
        filter = selection.filter;
      }
      if (page === 'review') return review(ctx);
      if (page === 'usage') {
        if (await report(ctx) !== 'Back') return;
        page = '';
        continue;
      }
      if (page === 'diff') return differences(ctx, history, local);
      if (page === 'migrate') return migrate(ctx);
      if (page === 'indicator') return meter.toggle(ctx);
      if (page === 'mcp') { await mcp(pi, ctx); return; }
      if (page === 'settings') { await settings(pi, ctx); return; }
      if (page === 'inspect') {
        if (await inspect(ctx, history, filter) !== 'Back') return;
      } else if (page === 'resources') {
        if (await resources(pi, ctx) !== 'Back') return;
      } else if (page === 'compaction model' || page === 'compaction') {
        return summary.edit(ctx);
      } else return;
      page = '';
    }
  };
}
