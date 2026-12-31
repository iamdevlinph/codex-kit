import {
	configureGlobal,
	doctorGlobal,
	installGlobal,
	listGlobal,
	listProjectsGlobal,
	removeProjectsGlobal,
	uninstallGlobal,
} from "../global/commands.js";
import { MODEL_DEFAULTS } from "../global/mode.js";
import { PACKAGE } from "../package.js";
import {
	auditProject,
	markApplied,
	projectStatus,
	registerProjectCommand,
	syncProject,
} from "../project/commands.js";
import { checkVersion } from "../version.js";
import { parse } from "./options.js";

function help(): void {
	console.log(`codex-kit ${PACKAGE.version}

Usage:
  codex-kit <command> [options]

Commands:
  global install       Install or upgrade the shared CLI and configure delegation.
  global configure     Set the orchestrator and normal/Plan reasoning defaults.
  global list          Show active mode, model settings, routing and custom agents.
  global doctor        Check delegation mode, hooks and recommended tools.
  global projects      Check all registered projects against the shared kit template.
  global projects remove
                       Interactively remove registered project records.
  global uninstall     Restore managed config values and disabled agents, then remove Kit files.
  project init         Initialize project files after checking the latest npm release.
  project sync         Refresh the template after checking the latest npm release.
  project audit        Print an explicit project-instruction audit prompt.
  project status       Show template sync and application status.
  project mark-applied Record a completed reconciliation without checking rule coverage.
  project register     Register a project without changing its files.
  version check        Check for CLI updates and outdated global assets.
  -h, --help           Show this help.
  -v, --version        Print the installed version.

Options by command:
  global install
    --codex-home PATH  Use a Codex home other than CODEX_HOME or ~/.codex.
    --force            Replace modified files managed by codex-kit.
    --mode native|managed
                       Native (default) lets Codex choose how to delegate.
                       Native backs up and disables global custom agents.
                       Managed restores those agents and installs v1 routing.
                       Later installs remember the selected mode per Codex home.
    Model and effort flags from global configure are also available here.

  global configure
    --codex-home PATH         Use a Codex home other than CODEX_HOME or ~/.codex.
    --force                   Replace modified config managed by codex-kit.
    --orchestrator MODEL      Set the root/orchestrator model (Native: ${MODEL_DEFAULTS.native.orchestrator}, Managed: ${MODEL_DEFAULTS.managed.orchestrator}).
    --model MODEL             Alias for --orchestrator.
    --reasoning-effort LEVEL       Set normal reasoning effort (default: ${MODEL_DEFAULTS.native.reasoningEffort}).
    --plan-reasoning-effort LEVEL  Set root Plan mode effort (Native: ${MODEL_DEFAULTS.native.planReasoningEffort}, Managed: ${MODEL_DEFAULTS.managed.planReasoningEffort}).
                                   The Managed planner uses its own effort setting.
    With no model or effort flags, apply the active mode's defaults.

  global list, global projects, global projects remove, global uninstall
    --codex-home PATH  Use a Codex home other than CODEX_HOME or ~/.codex.

  global doctor
    --codex-home PATH  Use a Codex home other than CODEX_HOME or ~/.codex.
    --cwd PATH         Check a project directory other than the current directory.

  version check
    --codex-home PATH  Check the global assets installed in this Codex home.

  project init, project sync
    --cwd PATH  Use a project directory other than the current directory.
                npm access is required; stale or unverifiable builds fail before writes.

  project audit, project status, project mark-applied
    --cwd PATH  Use a project directory other than the current directory.

  project register
    --cwd PATH         Use a project directory other than the current directory.
    --codex-home PATH  Use a Codex home other than CODEX_HOME or ~/.codex.

Examples:
  ${process.platform === "win32" ? `pnpm add --global ${PACKAGE.name}@latest && codex-kit global install` : `pnpm dlx ${PACKAGE.name}@latest global install`}
  codex-kit global install
  codex-kit global install --mode managed
  codex-kit global install --mode native
  codex-kit global install --force
  codex-kit global configure --reasoning-effort medium --plan-reasoning-effort low
  codex-kit project sync --cwd /path/to/project
  codex-kit project audit --cwd /path/to/project
  codex-kit project status --cwd /path/to/project`);
}

export async function main(
	argv: string[] = process.argv.slice(2),
): Promise<void> {
	const options = parse(argv);
	if (
		options.positionals.includes("--version") ||
		options.positionals.includes("-v")
	) {
		console.log(PACKAGE.version);
		return;
	}
	if (
		!options.positionals.length ||
		options.positionals.includes("--help") ||
		options.positionals.includes("-h")
	) {
		help();
		return;
	}
	const [scope, action] = options.positionals;
	if (options.mode && (scope !== "global" || action !== "install"))
		throw new Error("--mode is only available with global install.");
	if (scope === "global" && action === "install") {
		if (options.positionals.length > 2)
			throw new Error(`Unexpected argument: ${options.positionals[2]}`);
		await installGlobal(options);
	} else if (scope === "global" && action === "configure")
		configureGlobal(options);
	else if (scope === "global" && action === "list") listGlobal(options);
	else if (scope === "global" && action === "doctor") doctorGlobal(options);
	else if (
		scope === "global" &&
		action === "projects" &&
		options.positionals[2] === "remove"
	)
		await removeProjectsGlobal(options.codexHome);
	else if (scope === "global" && action === "projects")
		listProjectsGlobal(options);
	else if (scope === "global" && action === "uninstall")
		uninstallGlobal(options);
	else if (scope === "project" && (action === "init" || action === "sync"))
		await syncProject(options, action);
	else if (scope === "project" && action === "status") projectStatus(options);
	else if (scope === "project" && action === "audit") auditProject(options);
	else if (scope === "project" && action === "register")
		registerProjectCommand(options);
	else if (scope === "project" && action === "mark-applied")
		markApplied(options);
	else if (scope === "version" && action === "check")
		await checkVersion(options.codexHome);
	else throw new Error(`Unknown command: ${options.positionals.join(" ")}`);
}
