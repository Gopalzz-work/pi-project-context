import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

const limit = 128 * 1024;
const sensitive = /authorization|headers?|cookie|passw(?:or)?d|passphrase|secret|credentials?|(?:api|private)[-_ ]?key|(?:access|refresh|api|id|auth|session|bearer)[-_ ]?token|env$|^(?:token|pwd|auth)$/i;

// A project preview also hides whole credential containers and command arguments.
export function privateField(key: string) {
  return sensitive.test(key) || /auth|env|token$|^args$/i.test(key);
}

export const credentialFlag = /(?:^|[\s"',[])(?:--?[\w-]*(?:passw(?:or)?d|passphrase|pwd|token|secret|credentials?|auth(?:orization)?|cookie|api[-_]?key|private[-_]?key|header)|-[puH])(?:$|[\s="'\],])/i;

export function inert(text: string) {
  return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
}

export function mask(text: string) {
  const clean = inert(text).replace(/\b(?:bearer|basic)\s+[^\s"',}]+/gi, '[redacted]');
  const decoded = clean.replaceAll('\\', '');
  if (credentialFlag.test(decoded) || /["'](?:headers?|[\w-]*env|auth)["']\s*:/i.test(decoded)) return '[redacted]';
  // A nested JSON string, a shell assignment or a multi-line key can span fields.
  // Discard the whole string rather than guessing where the credential ends.
  if (/-----BEGIN .*PRIVATE KEY|(?:password|passwd|passphrase|pwd|secret|authorization|credential|token|(?:api|private)[-_ ]?key|cookie)[\w-]*["']?\s*[:=]|\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{6,}|:\/\/[^/\s]+@|[?&](?:key|sig)=/i.test(decoded)) return '[redacted]';
  return clean;
}

export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface Segment {
  path: string;
  discovery?: boolean;
  text: string;
  bytes: number;
  partial: boolean;
}

export interface Capture {
  id: number;
  time: number;
  model: string;
  adapter: string;
  segments: Segment[];
  omitted: boolean;
  responses: number[];
  failed: boolean;
}

function decode(payload: unknown, record: Capture) {
  if (!object(payload)) {
    record.omitted = true;
    return;
  }
  let remaining = limit - 4096;
  let nodes = 4096;
  let characters = limit;
  let partial = false;
  type Masked = string | number | boolean | null | Masked[] | { [name: string]: Masked };
  function sanitize(value: unknown, depth: number): Masked {
    if (--nodes < 0 || depth > 12) {
      partial = true;
      return '[omitted]';
    }
    if (typeof value === 'string') {
      characters -= value.length;
      if (characters < 0 || /^(?:data:.*;base64,|[a-z0-9+/]{512})/i.test(value)) {
        partial = true;
        return '[large or binary value omitted]';
      }
      const result = mask(value);
      if (result.includes('[redacted]')) partial = true;
      return result;
    }
    if (Array.isArray(value)) {
      if (value.slice(0, 256).some(entry => typeof entry === 'string' && credentialFlag.test(entry))) {
        partial = true;
        return '[redacted]';
      }
      if (value.length > 256) partial = true;
      return value.slice(0, 256).map(v => sanitize(v, depth + 1));
    }
    if (object(value)) {
      const result: Record<string, Masked> = Object.create(null);
      for (const key in value) {
        if (!Object.hasOwn(value, key)) continue;
        if (nodes <= 0) { partial = true; break; }
        if (sensitive.test(key) || key.length > 256 || mask(key) !== key) {
          nodes--;
          partial = true;
          result['[redacted]'] = true;
        } else result[key] = sanitize(value[key], depth + 1);
      }
      return result;
    }
    return typeof value === 'number' || typeof value === 'boolean' ? value : null;
  }
  const discoveries = new Set<string>();
  function append(path: string, value: unknown) {
    partial = false;
    const text = JSON.stringify(sanitize(value, 0));
    const entry: Segment = { path, text, bytes: Buffer.byteLength(text), partial };
    const safe: unknown = JSON.parse(text);
    if (object(safe) && typeof safe['call_id'] === 'string') {
      const id = safe['call_id'];
      if (safe['type'] === 'function_call' && (safe['name'] === 'tool_search' ||
          (safe['name'] === 'codemode' && typeof safe['arguments'] === 'string' && /\bapi\s*\(/.test(safe['arguments'])))) {
        discoveries.add(id);
      }
      if (safe['type'] === 'function_call_output' && discoveries.has(id)) entry.discovery = true;
    }
    remaining -= Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (remaining < 0) { record.omitted = true; return; }
    record.segments.push(entry);
    record.omitted ||= partial;
  }
  for (const key in payload) {
    if (!Object.hasOwn(payload, key)) continue;
    if (remaining <= 0 || nodes <= 0) { record.omitted = true; break; }
    if (sensitive.test(key) || key.length > 256 || mask(key) !== key) {
      record.omitted = true;
      nodes--;
      continue;
    }
    const value = payload[key];
    if (Array.isArray(value) && value.length && !['args', 'argv', 'arguments'].includes(key)) {
      for (let i = 0; i < value.length; i++) {
        if (remaining <= 0 || nodes <= 0) { record.omitted = true; break; }
        append(`${key}[${i}]`, value[i]);
      }
    } else append(key, value);
  }
}

export function captureHistory() {
  const records: Capture[] = [];
  let sequence = 0;
  let unavailable = false;
  function clear() { records.length = 0; unavailable = false; }
  function record(payload: unknown, model: string, adapter: string) {
    try {
      const item: Capture = { id: ++sequence, time: Date.now(), model: mask(model).slice(0, 200),
        adapter: mask(adapter).slice(0, 100), segments: [], omitted: false, responses: [], failed: false };
      decode(payload, item);
      records.push(item);
      // Reserve room for 16 HTTP status codes on each retained record.
      while (records.length > 20 || Buffer.byteLength(JSON.stringify(records)) > 1024 * 1024 - 4096) records.shift();
      unavailable = false;
    } catch {
      unavailable = true;
    }
  }
  return { record, clear, all: () => records.slice(), latest: () => unavailable ? undefined : records.at(-1) };
}

export function observe(pi: ExtensionAPI) {
  const history = captureHistory();
  let current: Capture | undefined;
  const reset = () => { current = undefined; history.clear(); };
  pi.on('session_start', reset);
  pi.on('session_shutdown', reset);
  pi.on('before_provider_request', (event, ctx) => {
    const model = ctx.model;
    history.record(event.payload, model ? `${model.provider}/${model.id}` : 'unknown', model?.api ?? 'unknown');
    current = history.latest();
  });
  pi.on('after_provider_response', event => {
    if (current && current.responses.length < 16) current.responses.push(event.status);
  });
  pi.on('message_end', event => {
    if (event.message.role !== 'assistant') return;
    if (current) current.failed = ['error', 'aborted'].includes(event.message.stopReason);
    current = undefined;
  });
  return { ...history, clear: reset };
}

export function evidence(item: Capture) {
  const status = item.responses.map(code => `HTTP ${code}`).join(', ') || 'transport unknown';
  return `Prepared · ${new Date(item.time).toISOString()} · ${item.model} · ${item.adapter}\n${status} · ${item.failed ? 'failed · ' : ''}delivery unknown · attempts unknown` +
    '\nHTTP status does not verify serialization or stream completion. WebSocket, compaction and auxiliary calls may be invisible.' +
    (item.segments.some(s => /previous_response_id|cachedContent|conversation_id/.test(s.path))
      ? '\nPrior state referenced · possibly incremental · missing content unavailable' : '') +
    (item.omitted ? '\nPartial · redacted or omitted content' : '');
}
