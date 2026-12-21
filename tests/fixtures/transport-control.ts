import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function control(pi: ExtensionAPI) {
  pi.on('before_provider_request', ({ payload }) => {
    if (typeof payload !== 'object' || payload === null) throw Error('Missing prepared object');
    // JSON cannot encode a bigint. The adapter must fail before the first send.
    return process.env['PROBE_SERIALIZATION_FAILURE'] === '1'
      ? { ...payload, invalid: 1n }
      : { ...payload, previous_response_id: 'resp_prior' };
  });
}
