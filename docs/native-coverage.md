# Native project coverage: Pi 1.10.0

This is a configuration inventory for #29, not a claim that the extension edits every field.
The [field matrix](../tests/native-1.10.0.json) has 189 settings nodes and 64 MCP nodes.
These counts include containers, array items, alternatives and shared definitions, not just controls.

## Read the matrix

Use the two files in the **installed** `@earendil-works/pi-coding-agent@1.10.0` package:
`schemas/settings.schema.json` and `schemas/mcp.schema.json`. Do not use the current web schemas
to verify this version. All source paths below refer to that same package.

- Start at `$` in `settings` or `mcp`. A dot introduces a property. `[]` is an array item.
  `|n` selects a zero-based `anyOf` branch. `patternProperties.` introduces the literal
  key regex. `.*` means a dynamic key with an `additionalProperties` schema. Follow
  `$ref` to `$.$defs.<name>`. Apply the restrictions of the referring field too.
- `contract` contains the local JSON Schema constraints. Read child rows with their parent.
  An empty contract can have alternatives. A field is optional unless its parent requires it.
  Use `contract.default`, then the documented `fallback` text if present. Otherwise an
  omitted field has no separate default: inherit it or use the rule below.
- `project` means native project input. `restricted` is native input with a safety or
  lifecycle constraint, not permission to execute a value. `global-only` is read-only here.
  `unsupported` means no normal project control, even if Pi can migrate the value.
  Preserve unknown data. A schema that permits extra properties does not give them a known effect.
- `rule` selects the behavior below. For **all** project inputs, remove only the project
  override to reset. Start a new process to verify activation unless specified otherwise.
  A saved value alone does not prove activation.

## Settings rules

Use `docs/configuration.md`, `docs/security.md`, `docs/settings.md` and
`dist/core/settings-manager.js` (merge, getters and migration). Pi uses the launch directory's
`.pi/settings.json`, not the Git root. Pi normally skips protected project inputs without trust.
Context files do not require trust. Never grant trust to inspect a draft.

| Rule | Inheritance, validation and expected result |
| --- | --- |
| settings | Merge objects recursively. Project scalars and ordinary arrays replace inherited values. Model, provider, thinking, transport and model patterns affect selection and requests. Steering and follow-up modes affect queued input. Retry, timeout and warming settings affect network behavior. Branch summary and compaction settings affect history. Theme, terminal, images, markdown, notices, warnings and display options affect rendering. Skill commands affect command availability. |
| model | Use exact case-sensitive `provider/modelId` keys, including slashes in the ID. A model thinking level overrides the startup default. For each compaction token count, use model, ordinary, then built-in value **after** merging scopes. Thus a user model value beats a project-wide fallback. Require non-negative safe integers. Invalid values are not omissions. See `docs/compaction.md`. |
| selection | `defaultTools`: a plain name starts a replacement selection with the other plain names. Apply signed entries in order. Only modifiers start from inherited tools. `[]` disables built-ins, not all extensions. Plain `--tools`, `--no-tools` and `--no-builtin-tools` override; signed CLI entries modify. Reload adds new tools but does not reliably remove old ones. Restart to check removal. |
| resource | Combine user and project paths. Resolve relative paths from the agent directory or project `.pi`, respectively. Absolute and home paths are valid. Use globs, `!pattern`, exact `+path` and `-path`. Project signs override user signs for `builtin:mcp`, `builtin:llama.cpp`, `builtin:codemode` and `builtin:tool-search` (normally on). Check loaded commands, themes or extensions, not just paths. |
| package | Resolve local sources from the declaring file's directory. Match by absolute local path, npm name without version or Git URL without ref. A string loads the package; an object requires `source`. A matching project entry normally replaces the user entry. With `autoload: false` it filters the inherited package. Per type, omission allows manifest resources, `[]` selects none. Apply the resource filter syntax relative to the package; filters cannot expand the manifest. See `docs/packages.md`. |
| sensitive | Shell, editor, npm and prefix settings affect command execution. Never run them for validation. Analytics concerns experimental first-run setup, not a verified project opt-in. Pi reads `sessionDir` **before trust**. Resolve relative paths from launch; the session directory environment variable and CLI can override it. |
| user | Trust fallback, HTTP proxy and self-update command are agent-only per `docs/settings.md`. Pi reads device ID from global state, not the merged object. Do not edit these here. |
| metadata | Schema pointers are editor hints. Changelog versions, intro state and tracking ID are host state, not ordinary project preferences. Preserve them. |
| legacy | Do not offer deprecated forms. Pi migrates queue mode to steering mode, websockets to transport, cache notices to notices, old skill options to skill paths and command enablement, and retry maximum delay to provider maximum retry delay. Use current keys. |

Additional limits in `docs/settings.md`: editor padding is 0–3 cells and numeric wheel
scroll is 1–100 lines. Zero or `disabled` disables either network timeout. Provider retry
delay zero removes the delay limit. Codemode `on` keeps direct declarations; `only`
routes active tools through codemode while active. Its inline budget limits declaration text,
not execution. CLI options can change the loaded state for one launch.

## MCP rules

See `docs/mcp.md`, `dist/core/mcp-servers.js` and the MCP schema. Use the trusted launch
directory's `.pi/mcp.json`. A replacement extension that owns `/mcp` bypasses native
session configuration. Disabling the built-in or using `--no-mcp` also prevents activation.

| Rule | Inheritance, validation and expected result |
| --- | --- |
| server | Merge by server name. Use the matrix regex; hyphen and underscore can collide. Project `autoEnableCodemode` overrides user input. By default a connecting codemode server activates codemode. |
| stdio (branch 0) | A complete entry replaces the same-name user server. Require one executable, not a shell line. Pass arguments separately. Expand a leading `~/`; resolve relative working directories from session cwd. Environment entries add process variables. |
| http (branch 1) | A URL entry also replaces the entire server. Use streamable HTTP, not legacy SSE. Optional type accepts both listed spellings. Send configured headers per request. Header and environment values and OAuth client secrets can reference variables or execute commands. Never expand them in a preview. |
| narrow (branch 2) | Project only. Omit type, command and URL. Supply only enabled state, exposure or tool exposure for an existing user server. Keep its connection, including private fields, without copying them. Disabled servers stay listed but do not connect. Do not assume recursive merging of individual tool patterns. |
| user | HTTP `auth.provider` routes provider credentials. Only the user file may specify it. Require HTTPS except on loopback. Do not transfer this block into a project replacement. |
| oauth | Without a fixed client ID Pi registers or uses a metadata document. Registration defaults to auto; DCR forces registration. CIMD forbids client ID and client name and requires the standard localhost or IPv4 loopback callback path `/callback`. Use HTTP loopback callbacks without query or fragment. Ports must agree. Without a port use the configured or a free port. Default client name is pi; omitted scope uses advertised scopes. A metadata URL overrides discovery and requires HTTPS except on loopback. |
| exposure | Direct declares tools; deferred waits for tool search; codemode exposes script calls; hidden prevents access. Exact tool names beat wildcard patterns; first matching pattern wins, then server exposure. A direct tool with unsupported parameter names can fall back to codemode. The legacy alias `codemode-deferred` means codemode. |

Both transports use enabled by default, 60 seconds per request (progress resets the timer),
automatic protocol negotiation and codemode exposure. The explicit revision selects stateless
operation. A description affects prompt and discovery text. Server options are not tool results.

## Evidence and gaps

Run from the repository root with the prerequisites in [verification](verification.md):

```sh
bun test tests/integration/native-contract.test.ts tests/integration/native-launch.test.ts
```

The contract check compares the installed package with every matrix path, scope classification
and pinned constraint. It also adds a field and changes a required-key rule in memory. Both mutations
must fail. It ignores descriptions and comments. Review prose, fallback values, rules and
runtime changes manually. Do not regenerate the matrix to accept a version change.

Windows, Pi 1.10.0, synthetic loopback, fresh CLI processes without the product extension:

| Check | Observed result |
| --- | --- |
| Nested launch, four processes | Untrusted launch kept the agent selection. Trusted modifiers kept one inherited tool and changed two. A plain list replaced the selection. CLI selection took precedence. The parent selection did not apply. |
| Local package, three processes | An inherited extension declared a tool. A project filter on the same resolved source removed the declaration. Removing the override restored it. |
| HTTP MCP, four processes | A narrow exposure override used the inherited endpoint. Disabling stopped requests. A complete definition contacted the replacement only. An untrusted launch did not contact the project endpoint or declare its tool. |

The tests compare counts and declaration presence, not execution permissions. They use an
isolated agent directory, no personal settings, and one-process trust flags. They do not verify
all field effects, editor controls, save safety, reload behavior, per-tool map merging, stdio,
OAuth, remote packages, other providers, Linux, interactive rendering or other Pi versions.
