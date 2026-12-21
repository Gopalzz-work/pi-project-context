# pi-project-context

**Inspect a request before you decide what to remove.** This extension runs inside plain Pi 1.10.0.
It does not register a model-visible tool, run a proxy or send a measurement prompt.

## Install

Download and extract [pi-project-context-0.2.0.zip](https://github.com/Gopalzz-work/pi-project-context/releases/download/v0.2.0/pi-project-context-0.2.0.zip).

1. Copy all TypeScript files from [extension/](extension/) to `~/.pi/agent/extensions/pi-project-context/`. Load only one copy.
2. Optionally copy [.pi/skills/project-trim/](.pi/skills/project-trim/) into `~/.pi/agent/skills/`.
3. Start Pi in the intended project folder. Enter **/context**. If Pi assigns a suffix, use the command shown in **Project choices**.

For a one-time trial, run `pi -e ./extension/index.ts` in a trusted checkout instead.
**Upgrading?** Read [migration and recovery](docs/compatibility.md) first. Session resource filters no longer apply.

## Read the evidence

| Command | What it shows |
| --- | --- |
| `/context` | Estimated current occupancy and ranked contributors to the latest observed request. Use arrows, Enter, Esc and Search. |
| `/context inspect` | Masked, ordered entries. Use Distribution to filter by category. Clear captures discards session observations. |
| `/context diff` | Select two retained requests. Local history is optional. Optimization report separates predictions and observations. |
| `/context usage` | Provider-reported counters for assistant replies observed since load, not current occupancy. |
| `/context indicator` | Toggle an estimated window and threshold indicator without replacing the footer. |

**Prepared does not mean delivered.** Later handlers and transports can change a request.
See [provider evidence](docs/provider-evidence.md) and [transport limits](docs/transport.md).
Masking is not a guarantee of anonymity. Do not share screen contents or request bodies.

## Try a reversible change

Open **/context mcp**, choose an inherited server, then **Disable → Preview**.
Check the launch directory and keys. Confirm once. Restart in that directory and check `/mcp`.
To undo a new override, select **Reset** on that server and confirm the preview.
Use **/context resources** for native resource lists and **/context settings** for other settings.
[Configuration and undo](docs/configuration.md) explains replacement, trust and restart limits.

With the optional skill, try `/skill:project-trim advice only`. To request a native preview for
an exact, nonessential inherited server, use `/skill:project-trim review sample`.
Only a native confirmation can save. The skill cannot approve the change.

## Choose a summary model

Use **/context compaction → Session** or **Project**. Follow chat model explicitly bypasses
the project choice for this session. Clear session override restores project inheritance.
**The summary destination receives history.** A different provider requires separate consent.
A failed selection stops compaction. It does not silently fall back.

## Development

[Contributing](CONTRIBUTING.md) · [Test environment](docs/verification.md) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md) · [Report an issue](https://github.com/Gopalzz-work/pi-project-context/issues/new)

CI runs strict TypeScript checks, zero-warning Oxlint and offline integration tests on Windows and Linux. To run the same checks locally, follow the [setup instructions](docs/verification.md), then run:

```sh
bunx oxlint@1.98.0 -c .oxlintrc.json --deny-warnings --report-unused-disable-directives extension tests
bun tests/typecheck.ts
bun test tests/integration
```

[MIT licensed](LICENSE).
