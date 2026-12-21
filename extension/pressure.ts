import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';

export function pressure(pi: ExtensionAPI, ctx: ExtensionContext, stale: boolean) {
  const capacity = ctx.model?.contextWindow;
  const tokens = stale ? undefined : ctx.getContextUsage()?.tokens ?? undefined;
  const config = pi.getSettings().compaction;
  const id = ctx.model && `${ctx.model.provider}/${ctx.model.id}`;
  const specific = id ? config?.modelOverrides?.[id] : undefined;
  const reserve = specific?.reserveTokens ?? config?.reserveTokens ?? 16384;
  const keep = specific?.keepRecentTokens ?? config?.keepRecentTokens ?? 20000;
  const threshold = capacity ? Math.max(0, capacity - reserve) : undefined;
  const automatic = config?.enabled !== false;
  return { tokens, capacity, reserve, keep, threshold, automatic };
}

export function indicator(pi: ExtensionAPI) {
  const key = 'project-context';
  let enabled = false;
  let stale = false;
  function update(ctx: ExtensionContext) {
    if (!enabled || !ctx.hasUI) return;
    const { capacity, tokens, threshold, automatic } = pressure(pi, ctx, stale);
    const level = automatic ? threshold ?? '?' : 'off';
    const compact = (process.stdout.columns ?? 80) < 48;
    const short = (count: number | undefined) => count === undefined ? '?' :
      compact && count >= 1000 ? Math.round(count / 1000) + 'k' : count;
    ctx.ui.setStatus(key, `ctx ~${short(tokens)}/${short(capacity)} ↑${typeof level === 'number' ? short(level) : level}`);
  }
  pi.on('session_start', (_event, ctx) => { stale = false; update(ctx); });
  pi.on('session_shutdown', (_event, ctx) => { if (enabled && ctx.hasUI) ctx.ui.setStatus(key, undefined); });
  pi.on('model_select', (_event, ctx) => { stale = true; update(ctx); });
  pi.on('session_compact', (_event, ctx) => { stale = true; update(ctx); });
  pi.on('agent_end', (event, ctx) => {
    const last = event.messages.at(-1);
    if (last?.role === 'assistant' && !['aborted', 'error'].includes(last.stopReason)) stale = false;
    update(ctx);
  });
  return {
    measure: (ctx: ExtensionContext) => pressure(pi, ctx, stale),
    toggle(ctx: ExtensionContext) {
      enabled = !enabled;
      if (enabled) update(ctx);
      else ctx.ui.setStatus(key, undefined);
    },
  };
}
