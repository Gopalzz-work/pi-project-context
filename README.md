# pi-project-context

**One Pi setup. A different toolset for every project.**

[![CI](https://github.com/Gopalzz-work/pi-project-context/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Gopalzz-work/pi-project-context/actions/workflows/ci.yml)
[![Pi 1.10.0](https://img.shields.io/badge/Pi-1.10.0-6155D9)](docs/compatibility.md)
[![MIT license](https://img.shields.io/badge/license-MIT-16803c)](LICENSE)

Your API project needs database tools. Your documentation project needs neither a database connection nor a long list of deployment skills. Keep both installed. Open **`/context`** to choose what Pi can use here, without changing your other projects.

[Install](#install) · [Try a reversible change](#try-a-reversible-change) · [Choose a summary model](#choose-a-summary-model) · [Configuration](docs/configuration.md)

## What you can do

| When you want to… | Use `/context` to… |
| --- | --- |
| Review code without editing it | Filter `write` and `edit` for this session. Other tools, such as a shell, can still modify files. |
| Keep unrelated skills out of the prompt | Search by name, preview a batch of changes and apply it in one step. |
| Stop an unused MCP server from connecting | Disable it in a trusted project, review the project files, save and restart Pi. |
| Keep your chat model for coding | Pick another model for manual and automatic conversation summaries. |
| Understand what takes up space | Compare tool schema estimates before applying filters. These are estimates, not provider token counts. |

## Install

Requires **Pi 1.10.0**. Pi loads the TypeScript files directly. No launcher, build or package installation is needed.

1. [Download the repository ZIP](https://github.com/Gopalzz-work/pi-project-context/archive/refs/heads/main.zip) and extract it, or clone the repository.
2. Copy the five `.ts` files from [`extension/`](extension/) into `~/.pi/agent/extensions/pi-project-context/`.
3. Optional: copy [the `trim-context` folder](.pi/skills/trim-context/) into `~/.pi/agent/skills/` for guided recommendations.
4. Start Pi or run `/reload`. Enter `/context`.

On Windows, `~` means your user folder. To try the extension without installing it, run `pi -e ./extension/index.ts` in a trusted checkout. Load only one copy.

**Upgrading from `pi-context`?** Replace the files in your existing extension folder instead of installing a second copy. Remove the old `menu.ts`. Keep `~/.pi/agent/pi-context/` in place: it holds your private preferences. The former launcher's startup restrictions do not transfer to plain Pi. [Read the migration notes](docs/compatibility.md).

## Try a reversible change

For a code review, stage two tool filters:

```text
/context trim tool:write tool:edit
```

Review the draft. Choose **Continue → Apply** to try it for this session, or **Cancel** to leave everything unchanged. Run `/context status` to see the active tools and compare current and saved settings.

Prefer the menu? Open `/context` and search across **Packages, Extensions, Skills, MCP Servers, Tools, Prompts** and **Themes**. If another extension owns `/context`, use the command shown in Pi's **Project choices** notification.

With the optional skill installed, ask for a recommendation first:

```text
/skill:trim-context I’m working on a backend API. Keep the test runner and database tools. What can I trim, and what would I lose?
```

The skill recommends changes. You decide which ones to apply.

## Choose a summary model

Open **`/context` → Compaction model**, select a provider and model, then choose **Apply** or **Save for project**. Pi uses your selection for `/compact` and automatic compaction. Your chat model stays the same.

**The selected provider receives conversation history.** If the model fails, compaction stops rather than silently switching providers. Select **Follow chat model** to restore Pi's default.

## What gets saved?

- **Apply** changes the current session. It does not unload code or disconnect a live server.
- **Save for project** saves the complete draft. Personal preferences stay in your Pi agent directory. At a trusted project root, package and MCP startup changes can also update `.pi/settings.json` and `.pi/mcp.json`. Review the files before sharing them. Restart Pi to apply startup changes.
- **Settings → Reset to Pi defaults** stages removal of your overrides. Save at the trusted root to undo managed startup changes.

Filters help manage context. They are not a security sandbox. See [configuration and undo](docs/configuration.md) and [compatibility limits](docs/compatibility.md).

## Development

[Contributing](CONTRIBUTING.md) · [Test environment](docs/verification.md) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md) · [Report an issue](https://github.com/Gopalzz-work/pi-project-context/issues/new)

CI runs strict TypeScript checks, zero-warning Oxlint and offline integration tests on Windows and Linux. To run the same checks locally, follow the [setup instructions](docs/verification.md), then run:

```sh
bunx oxlint@1.98.0 -c .oxlintrc.json --deny-warnings --report-unused-disable-directives extension tests
bun tests/typecheck.ts
bun test tests/integration
```

[MIT licensed](LICENSE).
