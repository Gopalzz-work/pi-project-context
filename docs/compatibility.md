# Compatibility and migration

Target: plain Pi 1.10.0. Other versions are unverified. See [native field coverage](advanced-50-evidence.md)
and [transport coverage](transport.md). Do not install a launcher or a second copy of this extension.

## Upgrade from v0.1.0

1. Stop Pi. Keep a private backup of the old extension, its skill, the agent's `pi-context/` directory
   and each project's `.pi/settings.json` and `.pi/mcp.json`. Keep credentials out of Git.
2. Replace the old extension directory with the current TypeScript files. Remove the old
   `trim-context` skill from active discovery. Install `project-trim` only if you want its normal advertisement.
3. Start Pi in the desired launch directory. **No session resource filters apply.**
   Native entries, including existing package filters and disabled servers, remain authoritative.
   The old private model selection is inactive. Check the summary destination before compaction.
4. In a trusted project, run `/context migrate`. Check the legacy scope and the actual destination.
   A nested launch can use a different destination from the old worktree root.
5. Select only verified matches. Preview and confirm, or cancel. This does not approve provider access.
   Restart in the same directory and check the settings, `/mcp` and compaction origin.

Migration can convert a known summary model or a disabled, exactly matched inherited MCP server.
An existing override wins. Unsupported or ambiguous hashes do not justify broader changes.
Manually review packages, prompts, themes, skills, tools and extension choices.
Migration never deletes or updates private preferences.

## Recovery

Back up the current documents before undoing a change.
To inherit a setting or MCP entry again, select **Reset** on the new override.
To remove the project summary model, select `/context compaction` → **Project** → **Follow chat model**.
For a replaced value, compare the current file with your backup and edit only the affected keys.
If a save reports incomplete recovery, stop editing and check each file before restarting Pi.
Never restore a stale whole file over another person's changes.

To return to [v0.1.0](https://github.com/Gopalzz-work/pi-project-context/releases/tag/v0.1.0),
replace the extension and skill with their old versions. Review native changes separately.
The old version can resume using the private preferences that this version leaves untouched.
