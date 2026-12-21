# Provider usage checks (#42)

Windows, Pi 1.10.0, synthetic OpenAI Responses on loopback, offline/probe.
Run `bun test tests/integration/usage.test.ts`. All five cases passed.

| Scenario | Requests | Observed result |
| --- | ---: | --- |
| One turn | 1 | Reported session input 10, output 2, cache read 0, cache write unavailable. |
| No usage, then one complete response | 2 | Unavailable counters, then partial totals of 10 input and 2 output. |
| Two turns | 2 | First input 11 includes 4 cached tokens. Rows show 7 and 10 uncached. Session totals: input 17, output 5, cache read 4. |
| HTTP 429, then success | 2 | One response row. Session input 10 and output 2. |
| Chat, manual compaction, new session | 2 | Chat totals remain after compaction. The new session has no response rows or known totals. |

Each view closed with Cancel. Request counts include only chat, retry and summary calls.
The checks do not establish usage for other adapters, automatic compaction, resumed sessions or Linux.
