# Project configuration

## Project startup

Pi selects the launch directory. The extension does not infer a Git root, grant trust or edit agent settings.
Without trust, native project editing is unavailable. Read the exact path in the preview.
Only a native confirmation saves the reviewed changes. A no-op creates no document.

| Document | Controls |
| --- | --- |
| `.pi/settings.json` | Settings, Resources → Edit resources, or Advanced JSON |
| `.pi/mcp.json` | MCP, server and tool exposure, or Advanced JSON |
| `.pi/project-context.json` | Only the optional `compactionModel` provider/model selection |

The editor shows inherited values, the draft and available loaded settings. A configured value is not proof of activation.
Global-only and unsupported fields are read only. Never run a project command to validate an edit.
Use environment references such as `$SAMPLE` for new header, environment and OAuth secret values.
Do not put secrets into other fields. Treat package URLs, arguments and shell commands as sensitive.
Preserve masked placeholders in Advanced JSON. Review unknown fields: Pi may ignore them.

### Resource filters

Read the [native rules](native-coverage.md). Plain tool names replace, signed names modify and an empty list disables built-ins.
A CLI flag can override settings. Reload need not remove a tool. Restart Pi and check loaded tools and a later request.
Project resource paths combine with agent paths. Relative entries resolve at their own settings file.
Package filters work within a manifest. Review the source and autoload flag before replacing a package.
Removing a path cannot always disable inherited resources. The extension does not block execution.

For inherited MCP servers, Disable adds only an enable flag. A complete definition replaces the inherited one.
Do not copy private connection details. Direct, codemode, deferred and hidden exposure have different discovery behavior.
Check live connections in `/mcp`. Another extension can replace native MCP. Old results may remain in conversation history.

### Save and undo

Reset removes the selected override. Review a new draft if another editor changes the file.
Pi replaces staged files one at a time. This is not a cross-file transaction. Recovery restores only unchanged writes.
See [backup and recovery](compatibility.md#recovery).

## Compaction

A session choice wins over the project, then Pi follows chat. The session choice is temporary.
Only the summary model has this exception. Thresholds remain native settings for the active chat model.
A separate summary destination needs separate approval. Refusal or failure stops compaction.
Choose Follow chat model or correct the selected destination.

## Inspection and local history

Capture is passive. The session retains up to 20 masked observations, limited to 128 KiB per record
and 1 MiB total in encoded form. Clear captures or leave the session to discard them.
A preparation event cannot prove delivery. Summary and auxiliary traffic may be invisible.
Distribution sums each complete displayed JSON value once, rounded up at four UTF-8 bytes per estimated token.
It excludes partial items and outer envelopes. It does not reconcile estimates to a provider bill.

Local history in Diff is off by default. Enable it to keep the last 20 compatible count records
under the agent directory's `pi-context-counts/`. The project key and model/estimator compatibility key
are hashed. Only fixed category totals, numerical metadata and timestamps are stored. Disable stops new records.
Clear removes the selected project's counts. A changed model, missing baseline or partial capture does not establish savings.
