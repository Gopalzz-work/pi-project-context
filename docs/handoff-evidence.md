# Automatic review proof (#30 of #26)

**Result:** Plain Pi 1.10.0 can open a native confirmation after an explicit skill invocation. The proof adds no model-visible tool. It is a test fixture, not a shipped command or save engine.

## Reproduce

Use the [verification environment](verification.md). Run `bun test tests/integration/handoff.test.ts` from the repository root. The five tests use real Pi processes in RPC mode, a temporary home and project, and a synthetic OpenAI Responses server on loopback. The test host selects a trusted disposable project. It does not use personal settings or a live provider.

## Observations on Windows

- **Invocation:** The [fixture](../tests/fixtures/handoff-proof.ts) sees the exact `/skill:project-trim` RPC input before expansion. It checks the expanded user prompt at `before_agent_start`. At `agent_end`, only one exact assistant text value selects the fixed recommendation. Pi opens `ctx.ui.confirm` automatically. No second command is necessary.
- **Review:** The native dialog identifies the absolute project `.pi/settings.json` path. It shows the new `defaultTools` value, the loss of `write` after restart and how to undo the change. No file exists before the answer. One affirmative RPC response creates only the displayed setting. A fresh Pi process without the fixture omits `write` from tool declarations. Removing this new, single-key file restores `write` on the next start.
- **Refusal:** Cancel leaves the target absent. A second submission in that process opens no new dialog. A model-supplied confirmation, quoted user consent, a patch field, skill arguments and a different project do not open review or write settings. If a file appears or the `.pi` directory changes during review, Yes does not write to either destination.
- **Ordinary input:** Four fresh processes send the same normal prompt. Each pair differs only in whether Pi loads the proof extension. One pair has no skill. The other has the optional skill installed. For each pair, the loopback receiver sees equal serialized input, instructions and ordered tool declarations. The skill description appears only when installed. Its body does not appear on ordinary turns. The test compares sections in memory and reports no request content.

## Limits

The RPC driver supplies the direct answer. This proves the native dialog protocol, not human identity, keyboard behavior or terminal rendering. The server returns scripted replies. This does not measure recommendation quality. The proof assumes a single uninterrupted run, a fixed skill and one recommendation per process. `agent_end` can precede retries or queued work. It does not prove final idle state. No fallback command was necessary or tested.

The fixture only creates a previously absent file under an existing project `.pi` directory. It checks directory identities and uses exclusive creation. It does not protect against all concurrent path changes, edit existing settings, implement expiry or prevent replay across processes. Removing `write` is a synthetic example, not a sandbox or a recommendation for real projects. Other tools can still write files.

The comparison covers normal first requests over loopback HTTP, not cache keys, other adapters, retries, resumed sessions or the full #26 acceptance matrix. No Linux or interactive terminal result is claimed here.

Sources: the installed Pi 1.10.0 package, `docs/extensions.md` (input, before_agent_start, agent_end), `docs/settings.md` (defaultTools), and the [real-host tests](../tests/integration/handoff.test.ts).
