# Provider evidence: Pi 1.10.0 (#28)

**The strongest request evidence in this test is a prepared chat payload.**
The extension can also report an HTTP status. Neither event proves which bytes the endpoint received.
Only the loopback receiver established that fact in these tests.

## Coverage

Windows, Node.js 26.15.1, Bun 1.5.0. The synthetic `offline` provider used the `openai-responses` adapter.
Counts in each row exclude setup calls unless specified.

| Call | Transport | Public extension events | Receiver and outcome |
| --- | --- | --- | --- |
| Chat, passive observer | HTTP with SSE | 1 prepared, then HTTP 200 | 1 request. The ordered content matched preparation and the run without the observer. Pi completed the stream. |
| Chat, later payload replacement | HTTP, error before SSE | 1 prepared, then HTTP 400 | 1 request. The serialized model differed from preparation. Pi reported an error. |
| Manual compaction, same model | HTTP with SSE | No preparation or response event for the summary | 1 summary request. Compaction completed. The preceding chat had its own preparation and HTTP 200 events. |
| Automatic compaction, other summary routes and auxiliary calls | HTTP | Untested | No coverage claim. |
| Chat with retries, no response or stream failure | HTTP | Untested | No attempt count or delivery inference. |
| Chat or compaction, including incremental input | WebSocket | Untested. Pi documents no HTTP response event for WebSocket. | No coverage claim. |

Other adapters, cached state, prior response references and other Pi versions were not tested.

## How to repeat the test

Use the [local prerequisites](verification.md). Run `bun test tests/integration/provider-evidence.test.ts`.
The [host](../tests/fixtures/pi-host.ts) starts real Pi sessions with disposable settings and a loopback receiver.
The [observer](../tests/fixtures/provider-observer.ts) uses ordinary extension events. It returns no replacement and registers no tools.

- The receiver checks that JSON encoding reproduces the received text. The test compares SHA-256 digests of the complete ordered JSON, not sorted fields. It checks for instructions, a tool declaration and a subsequent user message. A separate comparison checks the registered tool names and order against native Pi.
- The [negative control](../tests/fixtures/provider-rewrite.ts) runs after the observer. It replaces only the model. The receiver rejects that model. Restoring the original model for comparison produces the digest from preparation. The received digest differs. This tests a later handler, not a retry or a change by the adapter itself.
- The manual test sets `keepRecentTokens` to zero and calls `session.compact()` after chat. The receiver sees the earlier turn in a second request. The observer trace contains only the chat events.

Temporary traces contain digests, stage labels and status codes only. Assertions use counts and booleans. The host removes the temporary project after each test.

## API limits

In the installed Pi 1.10.0 packages, see `pi-ai/dist/types.d.ts` (`onPayload`, `onResponse`) and `pi-coding-agent/docs/extensions.md` (`before_provider_request`, `after_provider_response`).
The library callbacks receive a model argument. The public preparation event supplies the payload, not that separate argument or a final serialized body. Later handlers can replace the payload.
The public response event supplies status and headers. The observer ignores headers. A successful status precedes stream completion. Pi documents that retries can produce multiple response events.
Do not infer one network attempt per preparation, successful completion from a status, or summary coverage from chat coverage.
