import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';

// Only the synthetic host loads this extension. Never retain payloads or response headers.
export default function observe(pi: ExtensionAPI) {
  pi.on('before_provider_request', event => {
    const digest = createHash('sha256').update(JSON.stringify(event.payload)).digest('hex');
    appendFileSync('observer.trace', `prepared ${digest}\n`);
  });
  pi.on('after_provider_response', event => {
    appendFileSync('observer.trace', `http ${event.status}\n`);
  });
}
