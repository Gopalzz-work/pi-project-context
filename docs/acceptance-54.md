# v0.2.0 acceptance map (#54)

The numbers refer to the [44 stories in #26](https://github.com/Gopalzz-work/pi-project-context/issues/26). Each test name below is a file stem in [tests/integration](../tests/integration). For example, `capture` means `capture.test.ts`. The table identifies what the assertions check. It does not certify a full run.

## Integration checks · 2026-12-21

Code and tests: `bcba6e3` on `integration/26`. Base: `bf16c70`. Synthetic data only.
The local checks did not include a release, push or remote workflow run. See [migration](compatibility.md) before changing versions.

| Local check | Result |
| --- | --- |
| Windows · Node 26.15.1 · Pi 1.10.0 · Bun 1.5.0 | 150 passed, 0 failed, 0 skipped. 29 files, 4,000 assertions. |
| Ubuntu 26.04 WSL · Node 26.15.1 · Pi 1.10.0 · Bun 1.4.4 | 150 passed, 0 failed, 0 skipped. 29 files, 4,000 assertions. Used a disposable copy of the installed Pi host. |
| Windows · compiler and lint | Both strict TypeScript 7.0.2 checks, Oxlint 1.98.0 with warnings denied, actionlint 1.7.12 and Git whitespace checks passed. |
| Windows ConPTY | 57 checks passed in three runs. Two intentional loopback calls. No extra calls or settings changes. |
| Ubuntu WSL PTY | 51 checks passed in three runs. No loopback calls, extra prompts or settings changes. |

The terminal probes used the production UI at `18718cf`. The overview, picker, pressure and routing files did not change afterward.
Both probes exercised navigation, resize, Back, Esc and editor focus in dark, light and NO_COLOR runs.
They did not test a physical display. The automated real-host suites exercised trusted edits, approval and summary routing.
The suites also include the no-overhead replay, endpoint controls, schema parity, masked-list restoration,
nested credential cases and checks against a changed or restored project after capture.
Earlier runs during an edit mixed two module revisions. The table uses only fresh processes on the final code.

TypeScript, Oxlint and actionlint were unavailable in the local WSL environment.

**CI at `69cf36f`:** [Run 50860511281](https://github.com/Gopalzz-work/pi-project-context/actions/runs/50860511281) passed all 150 integration tests on each runner: Ubuntu 24.04 and Windows 2025.
TypeScript and Oxlint passed on both runners. The separate Linux actionlint job passed.

No live provider, live OAuth or untested Pi version is certified.

## Focused regression evidence

Base `7f74d7f` plus the #54 tests, Pi 1.10.0, Node 26.15.1, Bun 1.5.0. The tests use temporary projects, synthetic data and loopback only.

```sh
bun test tests/integration/review-privacy.test.ts tests/integration/optimization.test.ts
```

Initial result: **3 passed, 8 failed**. The three existing optimization cases passed. These failures block acceptance on that base:

- Capture retained four markers: `apiToken`, `id_token`, a command-line password and a custom header in JSON text.
- Save accepted two new MCP credentials in separate drafts: a `--token` argument and a `?token=` query parameter. The previews hid both markers.
- An external edit changed the approved server override but kept it disabled. The report did not mark the comparison as incompatible.
- A second observation before restart still contained the declaration. The pending report gave no credit. After restart the declaration disappeared, but the report did not show the reduction.

After the integration fix `f1ac7ec`, the same command at `214587f` gave **11 passed, 0 failed, 0 skipped**. Oxlint with warnings denied and `bun tests/typecheck.ts` passed. This closes the eight regressions for the inputs above, not all possible credential or comparison cases.

Use [verification](verification.md) for the full checks. Record the final revision, full suite, workflow and Windows and Linux terminal checks separately. Do not use this initial run as a release decision.

## Story evidence and limits

| # | Tests | Observable check and limit |
|---:|---|---|
| 1 | `overview`, `menu`, `dashboard` | The production overview opens in Pi. The menu and synthetic dashboard probes check that navigation sends no prompt. |
| 2 | `overview`, `analytics` | The probe checks the active model window and remaining space. Compaction invalidates the previous distance estimate. |
| 3 | `overview`, `distribution` | The bar and ranked shares use observed segments. The arithmetic check counts duplicate Unicode messages separately. |
| 4 | `usage`, `distribution`, `analytics` | Missing counters differ from zero. Estimates exclude incomplete segments. These checks do not audit every label. |
| 5 | `settings`, `resources`, `exposure`, `usage` | The tests distinguish saved and loaded settings, actual declarations and reported counters. Installation alone does not prove use. |
| 6 | `capture`, `transport` | The latest prepared view identifies time, model, adapter and response evidence. Preparation does not prove delivery. |
| 7 | `capture`, `overview` | Before chat, the inspector shows no capture. Opening it sends no request. |
| 8 | `explorer`, `distribution`, `exposure` | The tests open tool details and classify instructions, messages, results and summaries. They do not prove a split of combined project, system and skill text. |
| 9 | `explorer`, `capture`, `review-privacy` | Search shows byte counts and masked details without changing chat. The tests do not verify every entry estimate. See the initial masking failures. |
| 10 | `distribution` | The total includes an unclassified segment once. Incomplete segments do not inflate the denominator. |
| 11 | `exposure`, `optimization` | Loopback checks distinguish direct declarations, codemode results, deferred discovery and historical descriptions. |
| 12 | `diff` | The tests check additions, removals, edits, order and omissions. The UI test checks the latest pair and the From and To controls, not every pair. |
| 13 | `transport`, `provider-evidence` | Tests cover retries, timeout, rejection, serialization failure and a later mutation. [Transport limits](transport.md) apply to incremental input and unsupported paths. |
| 14 | `usage`, `overview` | The tests separate reply and session counters, cache reads and writes, and current window use. |
| 15 | `analytics`, `settings` | The tests check model overrides, independent retention and reserve, disabled automation, compaction boundaries and distance. |
| 16 | `overview`, `explorer`, `menu` | Simulated keys exercise sort, search, selection, detail, Back and dismissal. |
| 17 | `overview` | The [resize probe](overview-41-evidence.md) checks two themes and narrow and wide layouts. It cannot prove physical terminal or monochrome readability. |
| 18 | `indicator` | The probe checks updates after reply and compaction, disabling the indicator and unchanged requests. Check footer placement in a terminal. |
| 19 | `project`, `migration` | A trusted nested launch targets its own files. The settings test checks the displayed path and unchanged parent. |
| 20 | `settings`, `resources` | Reset shows inheritance separately from the loaded override. Global-only values stay out of the project. |
| 21 | `native-contract`, `settings` | Visual examples save the pinned writable paths. The suite does not start Pi with every execution setting. |
| 22 | `advanced`, `privacy` | Visual and JSON edits share a draft. Cancel, invalid input, unknown fields and a masked list entry have checks. |
| 23 | `resources`, `native-launch`, `menu` | Restart checks cover tool modifiers, replacement, project paths and package filtering. Legacy exclusions do not enforce session filters. |
| 24 | `resources`, `native-launch`, `native-contract` | The tests check read-only and inherited controls, CLI precedence and schema scope. They do not check every partial-control warning. |
| 25 | `native-contract`, `mcp`, `exposure` | The tests save connection variants and check HTTP, stdio and exposure changes. They do not exercise live OAuth. See the initial credential failures. |
| 26 | `mcp`, `review` | A narrow disable stops inherited discovery after restart without copying headers or changing the inherited file. |
| 27 | `native-launch`, `advanced` | The tests distinguish retained and replaced endpoints. They do not prove that every replacement displays a warning. |
| 28 | `project`, `advanced`, `review-privacy` | Invalid drafts, masked previews, cancel and no-op have checks. A masked preview alone did not stop both credential writes on the initial base. |
| 29 | `project`, `migration` | Trust loss, redirects and concurrent edits invalidate saves. Recovery checks include an incomplete rollback. No cross-file atomicity claim. |
| 30 | `settings`, `resources`, `mcp`, `optimization` | Restart checks compare saved settings with declarations and discovery. Absence from a request does not prove disconnection. |
| 31 | `menu` | Manual and automatic compaction use a saved summary model while chat stays on its original model. |
| 32 | `menu` | A session choice, Follow chat, Clear session and a fresh process exercise precedence. This does not cover every resume path. |
| 33 | `menu` | Saving another provider is not consent. Loopback request counts distinguish refusal from direct approval. |
| 34 | `menu` | Missing models, unreadable settings and provider failure stop summary routing without a fallback request. |
| 35 | `menu`, `review` | Explicit skill expansion and advice without writes have checks. No live model evaluates advice for each objective. |
| 36 | `menu`, `review` | The skill asks for ranking and the review rejects a different selection. The tests do not score ranking, risk or benefit estimates. |
| 37 | `review`, `handoff` | One native Yes saves the selected change. Tests reject fake consent, stale edits, replay and extra patches. The handoff proof is not the production review test. |
| 38 | `review`, `menu` | The proposal scope excludes arbitrary edits. The [skill](../.pi/skills/project-trim/SKILL.md) directs the model to protect dependencies. Tests cannot establish which servers a task needs. |
| 39 | `optimization`, `aggregate` | Prediction differs from observed declaration changes. Tests exclude discovery and conversation growth. See the two initial comparison failures. |
| 40 | `capture`, `explorer`, `aggregate`, `review-privacy` | Tests check eviction, byte limits, clearing, terminal controls and counts-only storage. The four masking cases now pass. This does not establish detection of arbitrary credentials. |
| 41 | `aggregate`, `optimization` | Persistence starts off. Checks cover project isolation, disable across restart and clear without a measurement prompt. |
| 42 | `migration`, `menu` | Startup ignores legacy choices. Explicit preview covers trust, unsupported and ambiguous choices, cancellation, conflicts and selected conversions. |
| 43 | `prefix`, `provider-evidence`, `overview` | Replay compares ordered tools and history through inspection, reconnect, resume and branch. A changed control detects drift. The optional skill changes native advertisement. Scope is the tested adapter. |
| 44 | `native-contract`, `native-launch` | The [Pi 1.10.0 matrix](advanced-50-evidence.md) checks schema drift and examples. The gate rejects an unverified version. Selected launches do not prove runtime behavior for every combination. |
