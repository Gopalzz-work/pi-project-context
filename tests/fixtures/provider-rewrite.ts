import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Negative control: load after the passive observer, on the same loopback provider.
export default function rewrite(pi: ExtensionAPI) {
  pi.on('before_provider_request', ({ payload }) => {
    if (typeof payload !== 'object' || payload === null) throw Error('Missing prepared object');
    return { ...payload, model: 'summary' };
  });
}
