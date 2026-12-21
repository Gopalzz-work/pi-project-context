import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { object } from './capture.ts';
import { pick } from './picker.ts';

const fields = ['input', 'output', 'cache read', 'cache write'];
function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
type Counters = (number | undefined)[];
function describe(values: Counters) {
  return fields.map((key, index) => `${key} ${values[index] ?? 'unavailable'}`).join(' · ');
}

export function usage(pi: ExtensionAPI) {
  let pending: Counters | undefined;
  const totals = fields.map(() => 0);
  const recorded = fields.map(() => 0);
  let replies = 0;
  let includesNormalized = false;
  const rows: string[] = [];
  function reset() {
    pending = undefined;
    totals.fill(0);
    recorded.fill(0);
    replies = 0;
    includesNormalized = false;
    rows.length = 0;
  }
  pi.on('session_start', reset);
  pi.on('session_shutdown', reset);
  pi.on('before_provider_request', () => { pending = undefined; });
  pi.on('provider_stream_event', event => {
    const data = event.data;
    if (!object(data) || data['type'] !== 'response.completed' || !object(data['response'])) return;
    const stats = data['response']['usage'];
    pending = [];
    if (!object(stats)) return;
    const details = stats['input_tokens_details'];
    const cached = object(details) ? count(details['cached_tokens']) : undefined;
    const input = count(stats['input_tokens']);
    pending = [input === undefined ? undefined : input - (cached ?? 0), count(stats['output_tokens']), cached, undefined];
  });
  pi.on('message_end', event => {
    const message = event.message;
    if (message.role !== 'assistant') return;
    const normalized = message.usage;
    const incomplete = message.stopReason === 'error' || message.stopReason === 'aborted';
    const values = pending ?? [normalized.input, normalized.output, normalized.cacheRead, normalized.cacheWrite]
      .map(n => incomplete && n === 0 ? undefined : count(n));
    const fallback = pending === undefined && values.some(n => n !== undefined);
    includesNormalized ||= fallback;
    pending = undefined;
    replies++;
    fields.forEach((_, i) => {
      const n = values[i];
      if (n === undefined) return;
      totals[i] = (totals[i] ?? 0) + n;
      recorded[i] = (recorded[i] ?? 0) + 1;
    });
    rows.unshift(`#${replies} · ${describe(values)}${fallback ? ' · Pi-normalized' : ''}`);
    if (rows.length > 100) rows.pop();
  });
  return async (ctx: ExtensionContext) => {
    const total = totals.map((n, i) => recorded[i] ? n : undefined);
    const partial = recorded.some(n => n !== replies) ? ' · partial' : '';
    const source = includesNormalized ? 'Includes Pi-normalized usage. Zero can mean unreported.' : 'Reported usage';
    const title = [source + ' · not current occupancy', `Session since load · ${replies} replies${partial}`,
      describe(total), 'Input excludes known cache reads. Do not add overlapping counts.',
      'Last 100 assistant replies only. Compaction and auxiliary usage unavailable.'].join('\n');
    return pick(ctx, title, ['Cancel', 'Back', ...rows]);
  };
}
