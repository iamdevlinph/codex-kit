# `@iamdevlinph/codex-kit`

Choose how Codex delegates work and keep project guidance consistent across
repositories. The CLI runs on Node.js without runtime dependencies.

> **Using nvm?** The [shared installation](#using-nvm) works across Node versions.
> Use the same quick start command for new installs and future upgrades.
>
> **Upgrading from before v2.1.1?** After installation, run `codex-kit project sync` in each existing project
> and follow the printed prompt, including projects previously marked
> `up to date`. The refreshed template triggers a one-time recheck.

## Quick start

1. On macOS or Linux, run this with Node.js 20 or newer, approve the suggested
   shell changes, then open a new terminal.

   ```sh
   pnpm dlx @iamdevlinph/codex-kit@latest global install
   ```

2. Initialize a project from its root.

   ```sh
   codex-kit project init
   ```

Restart Codex after global installation. Codex may ask you to trust the installed
hook at `${CODEX_HOME:-~/.codex}/codex-kit/routing-hook.js`.

With npm, use `npx @iamdevlinph/codex-kit@latest global install`.
On native Windows, keep using `npm install --global @iamdevlinph/codex-kit@latest`
followed by `codex-kit global install`.

## Upgrading from v1

Updating the npm package leaves your installed v1 routing in place until you
run `codex-kit global install`. Native became the default in v2.0.0.
The first v2 install in that Codex home explains the change. In an interactive
terminal, press **Enter** for Native or select **Managed** to keep the previous
behavior. In scripts, the first upgrade uses Native unless you specify
`--mode managed`.

Pass `--mode` to skip the prompt or switch modes later. Each Codex home
remembers its selection across updates.

| Goal | Command |
| --- | --- |
| Let Codex choose how to delegate | `codex-kit global install --mode native` |
| Use the v1 roles and routing rules | `codex-kit global install --mode managed` |
| Update the selected mode | `codex-kit global install` |
| Check which mode is installed | `codex-kit global list` |

Restart Codex after switching. The trusted SessionStart hook shows one
migration reminder on startup or resume. If a project still requires a named
agent such as `code-reviewer`, run `codex-kit project sync` there and follow the
[reconciliation steps](#project-workflow). Switching modes leaves project
instructions untouched.

## Delegation modes

| Setting | Native (default) | Managed |
| --- | --- | --- |
| Default root model | `gpt-6.3-astra` | `gpt-6.2-sol` |
| Root reasoning effort | Medium | Medium |
| Root effort in Plan mode | Medium | Low |
| Delegation | Codex chooses based on the task | Kit rules select named roles |
| Global custom agents | Backed up and disabled on install | Restored alongside the Kit roles |
| Subagent models and effort | Inherit from the parent by default | Defined per role |
| Independent review | Required for high-risk changes | Required for every feature and high-risk changes |
| Kit hooks | SessionStart | SessionStart, UserPromptSubmit and SubagentStart |

If you edited the Kit block in your global `AGENTS.md`, move your changes
outside the markers before switching. The installer stops if it would
overwrite those edits.

### Native and custom agents

Native adds brief delegation guidance to the global `AGENTS.md`. Each Native
install removes unchanged Kit roles and routing files, then moves the remaining
global `agents/*.toml` files into `codex-kit/disabled-agents/` under your Codex
home (usually `~/.codex`). This includes custom roles such as `planner.toml`
and locally edited roles. Project agents and files you disabled manually,
such as `planner.toml.disabled`, stay in place.

The installer names the agents it disables. To review them later, run
`codex-kit global list` or `codex-kit global doctor`. If you add another
global agent while using Native, run `codex-kit global install` again to
disable it. Startup hooks leave your agent files alone.

Switching to Managed or running `codex-kit global uninstall` restores the
disabled agents. If a file already occupies the original path, the Kit keeps
that file in place and prints the backup location so you can compare both
versions.

### Managed subagents

| Subagent | Routing | Model and effort | Purpose |
| --- | --- | --- | --- |
| `planner` | Automatic in formal Plan mode | `gpt-6.3-astra`, medium | Read-only repository analysis and implementation planning |
| `code-explorer` | Automatic | `gpt-6.1-terra`, medium | Broad read-only discovery and contract tracing |
| `implementer` | Automatic | `gpt-6.2-sol`, high | Large changes, debugging, migrations, and substantial tests |
| `code-reviewer` | Automatic | `gpt-6.2-sol`, high | Feature structure and high-risk review |
| `quick-implementer` | Manual | `gpt-6-luna`, medium | Small mechanical changes in one or two files |

In formal Plan mode, the `planner` analyzes the repository and drafts the plan.
The root agent presents the plan and implements it after you select
**Implement Plan**. It can still delegate discovery and review. Outside Plan
mode, `SUBAGENT_ROUTING.md` maps tasks to the roles above.

## Shared project guidance

Codex Kit owns the [canonical template](https://github.com/iamdevlinph/codex-kit/blob/main/TEMPLATE_AGENTS.md).
Both packages bundle the same snapshot. A project can use different modes
in the two tools and keep one `AGENTS.md`. Each kit tracks reconciliation
separately. Update both CLIs before syncing a shared project, then reconcile
each kit's prompt once. Later mode switches only change your global setup.

The shared guidance asks for a brief review after substantial work. Reuse
valid checks, keep required verification, and retain durable lessons in the
relevant instructions. Report useful findings or requested metrics only
when task-level evidence supports them. The kits collect no usage telemetry.

### What the template covers

The [bundled project guidance](TEMPLATE_AGENTS.md) provides reusable
defaults for coding agents across these themes:

- instruction scope, local adaptation, and specialized project skills;
- minimal changes that follow the repository's existing architecture and conventions;
- repository discovery plus consistent, accessible user-facing design;
- semantic structure, readable naming, purposeful comments, and named domain constants;
- focused testing, conservative dependency management, and meaningful validation;
- durable planning, repository safety, and concise completion reporting.

`project init` installs the template as a reference, not as a replacement for
existing active guidance. During reconciliation, Codex merges only applicable
rules into a concise `AGENTS.md` router, preserves local organization and
adaptations, and routes conditional knowledge through selectively read
references. Repeatable procedures may use narrowly triggered project skills.
When durable product context warrants it, `PLANS.md` becomes a concise index of
global decisions and feature status, with substantial feature detail kept in
selectively loaded feature plans.

Both `project init` and `project sync` contact the public npm registry before
writing project files. If the installed CLI is stale, or npm is unreachable or
returns invalid metadata, the command fails without changing the project. Rerun
with `pnpm dlx @iamdevlinph/codex-kit@latest` after the registry is available;
stale builds print the exact command.

## Commands

| Action | Command |
| --- | --- |
| Show help | `codex-kit -h` or `codex-kit --help` |
| Print version | `codex-kit -v` or `codex-kit --version` |
| Install or upgrade the CLI and global assets | `pnpm dlx @iamdevlinph/codex-kit@latest global install` |
| Select a delegation mode | `codex-kit global install --mode native` or `codex-kit global install --mode managed` |
| Configure model defaults | `codex-kit global configure` |
| Inspect global setup | `codex-kit global list` |
| Check the installed mode and recommended tools | `codex-kit global doctor` |
| Show registered project statuses | `codex-kit global projects` |
| Register an existing project | `codex-kit project register` |
| Remove registered projects | `codex-kit global projects remove` |
| Remove Kit files and restore disabled agents | `codex-kit global uninstall` |
| Initialize project guidance | `codex-kit project init` |
| Refresh the project template | `codex-kit project sync` |
| Print an explicit instruction-audit prompt | `codex-kit project audit` |
| Check reconciliation status | `codex-kit project status` |
| Record completed reconciliation | `codex-kit project mark-applied` |
| Check for package and global setup updates | `codex-kit version check` |

Use `codex-kit --help` for exhaustive command details.

## Device setup

Both modes install the `codex-kit-reconcile-agents` and explicit-only
`codex-kit-audit-agents` skills in `${CODEX_HOME:-~/.codex}` and preserve
unrelated settings and hooks. A fresh installation respects existing model
and reasoning settings in `config.toml`. When you upgrade or switch modes,
unchanged Kit defaults follow the active mode. Explicit overrides carry over
even when they match an earlier default. The `--plan-reasoning-effort` flag
sets the root's effort in Plan mode. The Managed planner has its own setting
in `agents/planner.toml` under your Codex home. The installer preserves local
edits to that file.

Version 1 recorded values without distinguishing a deliberate choice from an
identical default. During migration the Kit treats values matching the v1
defaults as defaults. To keep Sol while using Native, run
`codex-kit global configure --orchestrator gpt-6.2-sol` after migration.

Run `codex-kit global configure` to apply the active mode's defaults. To change
individual settings, pass the flags you need. Missing settings use the mode's
defaults.

```sh
codex-kit global configure \
  --orchestrator gpt-6.2-sol \
  --reasoning-effort low \
  --plan-reasoning-effort high
```

`--model` is an alias for `--orchestrator`. Before changing managed values,
codex-kit creates a timestamped `config.toml` backup and records the previous
values. `global uninstall` restores them without replacing unrelated later edits.
Modified managed files are preserved.

Use `codex-kit global list` to inspect the mode, model settings, hooks, skills,
and active or disabled agents.

### Recommended tools

The global install also registers a startup/resume check for
[CodeGraph](https://github.com/colbymchenry/codegraph) and
[Ponytail](https://github.com/DietrichGebert/ponytail). Missing or disabled
tools and missing CodeGraph project indexes produce a non-blocking warning.
Healthy setups stay silent after any migration reminder. Review and trust the
SessionStart hook in `/hooks` before it can run. The checker uses local Codex
inventories and filesystem checks, does not add model context, and never
installs, enables, indexes, updates, or removes the recommended tools.

```sh
codex-kit global doctor
codex-kit global doctor --cwd /path/to/project --codex-home /path/to/.codex
```

Doctor and global list check the current directory's effective Codex
configuration, including project configuration loaded by Codex. CodeGraph is
checked on PATH, in an ancestor project's local bin directory, or at its
configured absolute executable path; a nonempty index database is checked in
recognized projects. The checks do not test MCP connectivity or index integrity.
Doctor reports unavailable inventory queries as unknown rather than missing.
Ponytail's hook trust and mode are not exposed by the inventory; use `/hooks`
to verify trust and the plugin's own commands to verify its mode.

Use `codex-kit global projects` to see the existing offline reconciliation
status for every project registered in that Codex home. Successful `project
init` and `project sync` commands register the project's canonical path;
`project register` adds an existing directory without reading or changing its
files. Stale paths remain listed as unavailable. Use `global projects remove`
in an interactive terminal to select registry records to remove; this never
deletes project files. Global install or uninstall does not remove records.

### Using nvm

Run the quick start command once per kit. It installs the CLI under
`~/.local/share/iamdevlinph/kits` and uses one private copy of Node for both
kits and their hooks. Projects keep their own Node versions, including
older versions. Removing the original nvm version leaves the CLI usable.

On first setup, review the listed changes. With approval, the installer
backs up and updates Bash or zsh startup files and moves recognized npm
copies from your nvm versions into backup directories under the shared
folder. It leaves linked checkouts, custom commands and other package
managers alone. If you decline or run without a terminal, follow the printed
PATH instructions after your nvm setup. No shell or npm files change in
that case.

In a new terminal, `command -v codex-kit` should end in
`/.local/share/iamdevlinph/kits/bin/codex-kit`. If an alias, custom wrapper
or an older installation takes precedence, check `type -a codex-kit`.
The installer never changes npm's prefix or a project's `.nvmrc`.

For each upgrade, run `pnpm dlx @iamdevlinph/codex-kit@latest global install`
again from one supported Node version. The installer checks the new CLI
before switching, retains the previous files and refuses downgrades.
Running `codex-kit global install` directly reapplies the installed version.
Reinstalling with a newer Node also refreshes the private runtime.

`global projects` and `project status` work offline. Migration preserves
registrations, pending reconciliations and local edits. A project only
needs a template sync if the template changed. A different `CODEX_HOME`
or `--codex-home` selects a separate registry. `global uninstall` removes the
selected home's setup and leaves the shared CLI, runtime and registry
available for other homes and project commands.

## Project workflow

Run `codex-kit project init` after the project has enough code, dependencies,
configuration, and scripts for Codex to derive reliable guidance. It creates:

- `AGENTS.md` only when missing; existing guidance is preserved;
- `TEMPLATE_AGENTS.md` as the local template reference;
- `.codex-kit-state.json` for reconciliation bookkeeping.

The CLI continues to create only this scaffold, template reference, and state
file set. During semantic reconciliation, Codex may create or maintain
`PLANS.md` when repository evidence supports real durable decisions,
roadmap/status, or resume-worthy completed milestones. Existing `PLANS.md`
content is preserved and semantically merged; speculative history is never
invented or backfilled.

Initialization includes the first template sync. When the CLI prints an
initialization or reconciliation prompt, copy the complete marked block into a
Codex task opened at the project root.

When `global projects` reports a template update, review any local edits
before refreshing that project's reference.

```sh
codex-kit project sync
```

`project sync` never edits `AGENTS.md`, `PLANS.md`, or project skills. The
command stages the packaged template and prints a short prompt invoking the
reconciliation skill; Codex performs the semantic restructuring. The skill
classifies existing and incoming guidance by task relevance, keeps universal
rules and safeguards in `AGENTS.md`, and routes conditional detail through
focused references or repeatable-procedure skills. It maintains `PLANS.md` as a
durable product index and extracts substantial feature detail only when a
reliable owner and route exist. Its final report includes actual UTF-8 byte
measurements, moved ownership, reference and routing checks, preserved content,
idempotence, and unresolved ambiguity. If
`TEMPLATE_AGENTS.md` was modified locally, sync overwrites it with the packaged
template. Keep always-on local rules in `AGENTS.md` and durable product context
in `PLANS.md`; recover overwritten template
edits through Git history when needed.

Each time you run the prompt, Codex checks the full template against active
project instructions. It fills gaps, keeps equivalent or stronger local rules,
and reports where each rule applies or why it was skipped. The report identifies
where `AGENTS.md` requires review of every completed feature and independent
review for high-risk changes. Personal rules, passing tests, and existing code
patterns alone cannot establish coverage.

To check for missed rules later, run `$codex-kit-reconcile-agents` in
Codex at the project root. An `up to date` status means the template hashes
match. An explicit recheck still repairs gaps and leaves the application record
unchanged.

When the initial status was `reconciliation required`, Codex records completion
only after all rules are accounted for and validation passes.

```sh
codex-kit project mark-applied
```

`mark-applied` only updates `.codex-kit-state.json`; it does not validate or
modify `AGENTS.md`. Use `codex-kit project status` to check whether the current
template still needs reconciliation.

Run `codex-kit project audit` whenever you want a standalone review of project
instructions, skill/workflow validation scope, and clearly redundant or
speculative tests (monthly or biweekly is a reasonable optional cadence). The
audit applies the same conservative `AGENTS.md`/`PLANS.md` ownership and routing
optimization without synchronizing templates. It preserves justified regression
and costly-risk coverage and reports ambiguous reductions. The CLI itself only
validates the target directory and prints a marked prompt invoking the
explicit-only `$codex-kit-audit-agents` skill; it does not contact npm, require
project initialization, inspect or modify state, register the project, or write
files. Codex may edit project guidance when the user runs that prompt. The
existing audit workflow is the optimization entry point; there is no separate
`project optimize` command.

## Options

- `--mode native` or `--mode managed` selects and saves the delegation mode
  for `global install`.
- `--codex-home PATH` selects a Codex home for global commands instead of
  `CODEX_HOME` or `~/.codex`.
- `--cwd PATH` selects a project directory for project commands instead of the
  current directory.
- `--force` lets global commands replace modified files they manage. Use it only
  when you intend to discard those local changes.

Examples:

```sh
codex-kit global install --codex-home /path/to/.codex
codex-kit project register --cwd /path/to/project
codex-kit project sync --cwd /path/to/project
codex-kit project audit --cwd /path/to/project
```

## Requirements

- Node.js 20 or newer for installation and upgrades
- Codex CLI 0.159.0 or newer with custom subagent and lifecycle-hook support
  and access to the configured models (check `/model` in the CLI)

The published package contains no credentials or runtime dependencies. Version
checks and project initialization/synchronization contact the public npm
registry; project operations fail closed before writing when that check cannot
verify the latest release. The CLI never auto-installs or executes downloaded
code.

## Security and license

See [SECURITY.md](SECURITY.md) for supported versions and private vulnerability
reporting. This repository and package use the [MIT License](LICENSE).

## References

- [Codex custom subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
- [Codex `AGENTS.md` discovery](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Codex hooks](https://learn.chatgpt.com/docs/hooks)
