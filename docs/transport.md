# Transport evidence for #40

Run `bun test tests/integration/transport.test.ts`. On Windows at `2ef1444`, all six tests passed.
The tests used Pi 1.10.0, Node.js 26.15.1, Bun 1.5.0 and the `openai-responses` adapter over loopback HTTP.

The RPC driver opens `/context inspect` after the first turn and selects **Cancel**.
It sends a second turn after inspection. The table describes the first turn only.

| Control | Loopback observation | Inspector result |
| --- | --- | --- |
| One provider retry, agent retries off | Two requests. The server returned 429, then 200. | One selected view showed `HTTP 429`, then `HTTP 200`, without `failed`. |
| 500 ms provider timeout | One request. The server delayed its reply for 4 seconds. | `failed`, no HTTP status. |
| Rejection | One request. The server returned 400. | `HTTP 400` and `failed`. |
| A later handler changed the model | The server received the replacement model and returned 400. | The model row retained the original value. The view showed `HTTP 400` and `delivery unknown`. |
| A later handler added a value that JSON cannot encode | No requests on either turn. | `Prepared`, `failed`, `delivery unknown`, no HTTP status. |
| An earlier handler supplied a prior response reference | The server received `previous_response_id`. | The title identifies possible incremental input and WebSocket and compaction gaps. |

The retry, timeout and rejection views showed `Prepared`, `delivery unknown` and `attempts unknown`.
The synthetic error marker from the 429 and 400 response headers and bodies did not appear in these views.

A prepared value can differ from the serialized value. An HTTP status does not verify the request body.
The timeout and serialization failure produced no status, but only the timeout reached the server.
The incremental-input test checks the inspector labels and verifies that the loopback server received `previous_response_id`. It does not exercise WebSocket, compaction, auxiliary calls or server-side cache retrieval.
