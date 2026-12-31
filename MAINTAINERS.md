# Codex-Kit Maintainer Guide

Instructions for developing and publishing the public `@iamdevlinph/codex-kit`
npm package. User-facing commands belong in `README.md`; do not put repository
administration or publishing credentials there.

## Visibility boundary

The GitHub repository and npm package are public. Everything listed by
`pnpm run pack:check` is publicly downloadable.

npm always includes the root `LICENSE`, `README.md`, `package.json`, and
executable named by `bin`, regardless of the `files` allowlist.
`MAINTAINERS.md`, source, tests, and repository instructions must remain outside
that allowlist.

The repository URL is visible in npm metadata because Trusted Publishing
requires `package.json#repository.url` to match the GitHub repository exactly.
npm may generate provenance attestations when the publishing workflow requests
them and GitHub supports them.

## Development setup

The repository uses Node.js 24 for maintainer tooling and tests while preserving
Node.js 20 compatibility for the published CLI. It pins pnpm `11.5.2`,
TypeScript `7.0.1-rc`, esbuild `0.28.1`, and Node.js 20 type definitions. The
generated, untracked `bin/` contains only the self-contained, unminified
`codex-kit.js` and `routing-hook.js` bundles. The root `TEMPLATE_AGENTS.md` is
the canonical template source; every build copies it to the published
`assets/TEMPLATE_AGENTS.md` path.

The recommended-tool inventory and formatting live in
`src/global/recommended-tools.ts` and are shared by the routing-hook bundle,
`global list`, and `global doctor`. Keep tool checks bounded, non-blocking,
local, and read-only. Test inventory failures separately from confirmed
missing or disabled integrations. The one-time v1 migration reminder tracks
delivery separately from tool checks. Never invoke installers from hooks.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm exec tsc --version
pnpm run typecheck
```

The compiler must report `7.0.1-rc`. Open the repository root in the editor so
it discovers `tsconfig.json`.

## Repository setup

Use the public GitHub repository named `iamdevlinph/codex-kit`. Keep the npm
package name and GitHub namespace lowercase.

The repository and npm package use the MIT License. Keep the root `LICENSE`
and package metadata synchronized.

## Initial npm publication

The package must exist before npm can attach a Trusted Publisher. For a new
package, publish the initial version once from an authenticated device:

```sh
npm login --auth-type=web
pnpm run typecheck
pnpm test
pnpm run pack:check
pnpm publish --access public --no-git-checks
```

The initial publication of this package is already complete. Do not repeat this
step for normal releases.

## Configure Trusted Publishing

Open the package on npmjs.com and configure **Settings → Trusted Publisher**:

| Field | Value |
| --- | --- |
| Provider | GitHub Actions |
| Organization or user | `iamdevlinph` |
| Repository | `codex-kit` |
| Workflow filename | `publish.yml` |
| Environment | Leave blank |
| Allowed action | `npm publish` |

Enter only `publish.yml`, not `.github/workflows/publish.yml`.

No publishing token or repository secret is required. Trusted Publishing uses
short-lived OIDC credentials. Do not add `NPM_TOKEN`, `NODE_AUTH_TOKEN`, or a
package PAT.

The workflow requires a GitHub-hosted runner, `id-token: write`, Node 22.14 or
newer, and npm 11.5.1 or newer. The current workflow uses Node 24 and npm 11.5.1.

## Publish a release

Prepare the version and latest-only release notes with the repository-local
`codex-kit-release` skill. A breaking change to the default delegation mode
requires a major version. Lead the release notes and README with the new
default and the command to retain the previous behavior.

```sh
node .agents/skills/codex-kit-release/release.mjs bump patch # or minor/major
pnpm run format:check
pnpm run typecheck
pnpm test
pnpm run pack:check
git diff --check
```

Inspect the dry-run contents. They should contain only:

- `assets/agents/*.toml`
- `assets/skills/codex-kit-audit-agents/**`
- `assets/skills/codex-kit-reconcile-agents/**`
- `assets/NATIVE_DELEGATION.md`
- `assets/SUBAGENT_ROUTING.md`
- `assets/TEMPLATE_AGENTS.md`
- `bin/codex-kit.js`
- `bin/routing-hook.js`
- `LICENSE`
- `package.json`
- `README.md`

`MAINTAINERS.md`, `AGENTS.md`, `RELEASE_NOTES.md`, the repository-local
`codex-kit-release` skill, `src/`, tests, lockfiles, generated test output,
credentials, and local backups must not appear.

After reviewing the prepared version and notes, explicitly authorize and push
the release commit to `main`:

```sh
git add package.json RELEASE_NOTES.md
git commit -m "v<version>"
git push origin main
```

The workflow checks that the version is one SemVer increment from the previous
tag and latest-only `RELEASE_NOTES.md` is non-empty and changed. After all checks
pass, it creates the immutable matching tag, publishes npm, then creates or
updates the public GitHub Release from the complete notes file. A push whose
version tag belongs to an ancestor skips cleanly.

If a workflow fails because of external configuration and no source change is
needed, rerun the failed job. If the tag already targets the tested commit, the
workflow reuses it; if npm already contains the version, it continues with the
GitHub Release. A manual push of the matching `v*` tag remains the recovery path.
The workflow never moves an existing tag.

## Working across both kits

Treat a shared request as work in both repositories. Keep independent release
versions. Use sibling checkouts and read each repository's `AGENTS.md`.
Edit only Codex Kit's root `TEMPLATE_AGENTS.md`. From Claude Kit run

```sh
pnpm sync:shared ../codex-kit
pnpm check:shared ../codex-kit
```

The sync command updates Claude Kit's root and packaged copies together.
It stops on conflicting local edits. Without a path it reads Codex Kit's
public `main`. Both commands accept `--ref <commit-or-tag>` for a specific
revision. Only maintainer commands fetch the template. Package builds use
their checked-in snapshot and project commands use the packaged asset.

Build both kits and run `pnpm check:parity` in Codex Kit. Pass the path to the
Claude Kit checkout when it lives elsewhere. The check runs the built CLIs in
both orders on an isolated project fixture, verifies existing guidance and
separate reconciliation state, and exercises repeat sync. Semantic review
of project instructions still belongs to the reconciliation workflow.

For paired releases that change the template, publish Codex Kit first.
Check the public source with `pnpm check:shared` from Claude Kit before
pushing its release. The new Claude Kit release job compares both copies
with Codex Kit's main branch before building. Tagged retries use the
original snapshots.

## Promote a reusable guideline

Choose the narrowest scope:

| Change | Source of truth | Propagation |
| --- | --- | --- |
| Native delegation | `assets/NATIVE_DELEGATION.md` | Run `global install` in Native homes |
| Managed delegation | `assets/SUBAGENT_ROUTING.md` and `assets/agents/` | Run `global install` in Managed homes |
| Reusable project convention | root `TEMPLATE_AGENTS.md` | Build copies to `assets/TEMPLATE_AGENTS.md`. Publish a version, then sync and reconcile projects |
| Project-specific command, integration, or exception | Project `AGENTS.md` | Keep it only in that project |

Do not put the complete project template in global `~/.codex/AGENTS.md`. Keep
the global file as a small personal baseline.

When a project reveals a reusable guideline:

1. Add any immediately needed project-specific wording to that project's
   `AGENTS.md`.
2. Generalize the rule in the canonical root `TEMPLATE_AGENTS.md` here.
3. Sync Claude Kit and validate both packages as described above.
4. Release both packages when authorized.
5. Refresh the template in downstream projects after upgrading.
6. Run the printed prompt in Codex. Check the reported project locations
   and exclusions, including both feature review requirements. Record a pending
   update only after all applicable guidance is covered and validated.

Keep the full comparison in the reconciliation skill and surface it in both CLI
prompts. A change to the shared template makes previously applied projects
eligible for reconciliation after sync. Test an upgrade and an explicit rerun
with matching hashes. The latter must still check for missing instructions
without rewriting the application record. Keep `mark-applied` as bookkeeping.

A reusable guideline must work across project stacks, layouts and delegation
modes. Describe the review required in the shared template. Keep named roles
such as `code-reviewer` in the Managed policy.

## Update devices and downstream projects

`global install`
resolves the mode from an explicit `--mode`, then the saved choice in the
selected Codex home, then Native. On the first v1 migration, show the change
before writing files. Offer a choice in an interactive terminal when the user
omits `--mode`. Scripts that need v1 routing should pass `--mode managed`.
Save the choice after a successful installation and schedule one reminder for
the next trusted SessionStart.

Keep root defaults in `src/global/mode.ts` and the Managed planner in
`assets/agents/planner.toml` synchronized with `README.md` and CLI help.
Native Plan mode and the Managed planner default to medium effort. The
Managed root defaults to low in Plan mode. On upgrades and mode switches,
`global install` updates unchanged Kit defaults and preserves explicit
settings, including values equal to an old default, and locally edited agents.
`global configure` applies the active mode's
defaults when called without model flags. With flags it changes the selected
values and fills missing settings. Preserve original values for `model`,
`model_reasoning_effort` and `plan_mode_reasoning_effort` across switches so
`global uninstall` can restore them without reverting unrelated edits.

Successful `project init` and `project sync` calls atomically register the
canonical project path under `$CODEX_HOME/codex-kit/projects/`. `global
projects` reads those records and applies the same offline status evaluation as
`project status`; it does not query npm, scan for historical projects, or stop
when one registered path is unavailable. `project register` performs the same
canonical, idempotent registration for an existing directory without reading
or modifying project state or checking npm. `global projects remove` requires a
TTY and deletes only explicitly selected registry records, including records
whose paths are unavailable. Installer state does not own the registry, so
global install and uninstall preserve it.

On POSIX, `src/global/shared/` stages the CLI, bundled assets and a private
Node executable outside nvm. Each kit has a separate active release. Both use
the same runtime. Keep the launcher and hooks independent of the active
project's Node. Use the package running `global install` as the source and
verify it before activation. Never run npm lifecycle scripts for migration.
Preserve unrecognized commands and back up verified nvm packages only after
approval. A configuration uninstall leaves the shared CLI available.

Resolve the template once per listing. Read project files live. A newer
installed release takes precedence over an older CLI's bundled template.
Status checks must never write to the registry or update another project.

When testing installation, isolate `HOME`, `CODEX_HOME`, `NVM_DIR` and
`ZDOTDIR`. Exercise a fresh install, a migration with mismatched npm globals,
a repeated install and an upgrade. Switch nvm versions and compare full
`global projects` output. Check hooks with an empty PATH and verify that a
failed upgrade preserves the working command.

Native writes brief delegation guidance to the global `AGENTS.md`. Codex
chooses how to parallelize work. Keep the Kit's named roles, fixed deadlines,
and routing hooks exclusive to Managed. On every Native install, including
upgrades from v2.0.0 Native, use ownership records and hashes to remove
unchanged Kit assets and restore files they replaced. Then move remaining
global `agents/*.toml` definitions into `codex-kit/disabled-agents/` under
the selected Codex home. Report each disabled file during install and in
`global list` and `global doctor`. Keep diagnostics and startup hooks from
moving agents. Leave project agents and manually disabled files untouched.

Restore disabled agents on a switch to Managed or on uninstall. Preserve any
new file at the original path, retain the conflicting backup, and print its
location. Repeated installs must keep earlier backups recoverable.

Managed installs the five role definitions. Its `UserPromptSubmit` hook
injects the routing policy, and `SubagentStart` briefs workers. Keep each
role's model and reasoning effort in its TOML file. The root agent owns
approved-plan execution, integration and validation. The Managed reviewer
checks every feature.

Both modes register SessionStart and install the reconciliation and
explicit-only audit skills. Preserve unrelated hooks and user-owned files.
Review new or changed hooks in `/hooks` and start a new task or restart the
client before testing them.

Refresh global assets once per device when agent or routing files change:

```sh
pnpm dlx @iamdevlinph/codex-kit@latest global install
```

Refresh each project's template reference:

```sh
pnpm dlx @iamdevlinph/codex-kit@latest project sync --cwd /path/to/project
```

`project sync` updates only `TEMPLATE_AGENTS.md` and project state. It never
edits `AGENTS.md`, `PLANS.md`, or `.agents/skills`; its printed reconciliation
prompt briefly asks Codex to invoke `codex-kit-reconcile-agents`; the skill owns
the semantic instruction-architecture audit. It classifies existing and incoming
guidance by task relevance, preserves local adaptations and critical always-on
rules, keeps `AGENTS.md` as the smallest safe always-loaded router, routes
conditional knowledge through selectively read references, and reserves skills
for repeatable procedures. It preserves or conditionally creates `PLANS.md` as a
durable index, routes substantial feature detail to evidence-backed feature
plans, validates semantic ownership and reference integrity, reports UTF-8 byte
measurements and unresolved ambiguity, and checks expected idempotence before
marking applied. The CLI itself continues to create only its current scaffold
and state files.
Before either `project init` or `project sync` writes, it must verify the
installed package against the latest npm metadata. Stale builds, registry
failures, and malformed metadata fail closed. Stale builds print installed and
latest versions plus the exact `pnpm dlx @iamdevlinph/codex-kit@latest project
<init|sync> --cwd <path>` rerun command. The CLI never auto-installs or executes
downloaded code.
When `AGENTS.md` is missing, synchronization creates a minimal project scaffold;
it does not merge the reusable template automatically. Missing or untouched
scaffold instructions produce a delimited initialization prompt that first
requires enough repository evidence for reliable project-specific guidance.
Existing guidance produces a separately delimited reconciliation prompt for
`AGENTS.md` and `TEMPLATE_AGENTS.md`. Both prompts invoke the packaged
reconciliation skill without duplicating its procedure. Downstream users must upgrade codex-kit and
refresh the global installation before syncing to receive both the enhanced
skill and template.

`project audit` is separate from synchronization: the CLI validates only the
target directory, then prints a marked prompt invoking
`$codex-kit-audit-agents`. The skill audits instruction, skill, workflow, and
test scope, applies the same conservative instruction and planning optimization,
and preserves justified regression and costly-risk coverage. It must leave
template reconciliation state untouched. The CLI must not contact npm, inspect
project state, register the project, or write any file; Codex may edit guidance
only after the user runs the emitted prompt. Users may run it deliberately after
substantial instruction changes or on an optional biweekly/monthly cadence; it
is never an always-on workflow or a separate `project optimize` command.

## Verification

Test fresh homes, first upgrades from v1, repeat installs and switches in both
directions. Check that the migration prompt and reminder appear only when
applicable. Verify the active mode with `global list` and `global doctor`, and
check that `version check` distinguishes the CLI from outdated global assets.
Include a v2.0.0 Native home with a leftover custom agent. Verify that a
plain `global install` disables it, then exercise restoration through both
Managed and uninstall. Cover a conflicting file and confirm that both
versions survive alongside unrelated hooks.

The semantic fixtures under `src/test-fixtures/context-optimization/` encode
acceptable ownership, preservation, reference, routing, and no-op outcomes.
Their Vitest coverage proves fixture integrity, not model semantic equivalence.
For behavioral forward-evaluation, copy each fixture's `before` directory to a
temporary repository and run the applicable installed skill in a fresh Codex
session. Repeat the run to check for churn, then exercise README-only, UI,
database, payment-with-authentication-dependency, authentication/security,
release, unrelated-tooling, and combined UI/API requests. Inspect actual
file-read traces when available and record root-chain and selected-context byte
counts; label static routing checks when trace evidence is unavailable rather
than relying on self-reported reads.

```sh
pnpm install --frozen-lockfile
pnpm run format:check
pnpm run typecheck
pnpm test
pnpm run pack:check
git diff --check
```

## References

- [Publishing scoped public npm packages](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/)
- [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
- [npm package file inclusion](https://docs.npmjs.com/files/package.json/)
