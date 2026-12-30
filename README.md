# pi-project-context

**Inspect a request before you decide what to remove.** This extension runs inside plain Pi 1.10.0.
It does not register a model-visible tool, run a proxy or send a measurement prompt.

## Install

Install the **whole package** to get both `/context` and `/skill:project-trim` in every project.
If you installed either resource manually, first move that copy outside Pi's discovery folders.
See [migration and recovery](docs/compatibility.md).

Install the tagged release from GitHub:

```sh
pi install git:github.com/Gopalzz-work/pi-project-context@v0.3.0
```

Or use the [v0.3.0 ZIP](https://github.com/Gopalzz-work/pi-project-context/releases/download/v0.3.0/pi-project-context-0.3.0.zip) instead:

1. Extract the `pi-project-context` folder to a permanent location. Keep `package.json`, `extension/` and `.pi/skills/project-trim/` together.
2. From its parent folder, run the command below. Replace the folder name if necessary. Pi uses the files in place.

   ```sh
   pi install ./pi-project-context
   ```

After either installation, start Pi in your project. Enter `/context`. If Pi assigns a suffix, use the command shown in **Project choices**.

For one session, use `pi -e ./pi-project-context` from the same parent folder.
To remove the local package, run `pi remove ./pi-project-context` there.

The [v0.2.0 ZIP](https://github.com/Gopalzz-work/pi-project-context/releases/download/v0.2.0/pi-project-context-0.2.0.zip) predates the package manifest.
For that version only, copy the TypeScript files into `~/.pi/agent/extensions/pi-project-context/`
and the `project-trim` skill folder into `~/.pi/agent/skills/`.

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

### Trim this project

Ask for recommendations with `/skill:project-trim advice only` or give a goal such as
`/skill:project-trim reduce startup time for documentation work`. Nothing changes yet.

Since v0.3.0, you can review several resource types together. Earlier versions only support server review.
Choose the suggestions you want. Replace the example names with exact names from `/context resources`:

```text
/skill:project-trim review plugin:parcel-status tool:ls mcp:sample skill:charts
```

**A plugin selector disables the whole extension file** that owns the named command or tool.
Check the other commands and tools in the preview. Choose **Yes** to save only the displayed changes.
Restart Pi in the same directory. Nothing is uninstalled. See [supported selections and undo](docs/configuration.md#project-trim).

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
