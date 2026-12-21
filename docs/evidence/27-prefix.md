# Issue 27: Context cost of the extension

Run `bun test tests/integration/prefix.test.ts` from the repository root. Use the [verification environment](../verification.md).

Pi 1.10.0, Node.js 26.15.1 and Bun 1.5.0 on Windows: both tests passed. The synthetic Responses endpoint received five requests in each run.

| Run | Result |
| --- | --- |
| Native Pi | Two requests for the tool turn. One each for the next turn, resume and branch. |
| Native Pi again | All five requests matched the baseline sections. |
| Extension | All five matched. The menu and status checks added no request. |
| Native Pi with `trim-context` | Only the system message changed. Pi advertised the skill without expanding it. |
| Extension with `trim-context` | All five matched native Pi with the same skill. The menu and status checks added no request. |

The comparison checks serialized instructions, ordered tool declarations, input and the prompt cache key. A control added one declaration to an in-memory copy. The comparison identified the tools section and the first different byte. The loopback server closes each HTTP connection. Pi opens the saved session in new processes for resume and branch.

The current UI supports resource inspection, not `/context inspect`. The SDK probe opens `/context`, searches Tools for `read`, cancels and checks `/context status`. Replace `inspection()` in `tests/fixtures/session.mjs` when the dashboard replaces this menu. The request checks do not use filter state. This test does not verify terminal rendering, other transports or provider internals.
