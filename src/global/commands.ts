import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Options } from "../cli/options.js";
import { read, readJsonObject, readText, sha256 } from "../files.js";
import { AUDIT_SKILL, MANAGED_SKILLS, PACKAGE } from "../package.js";
import { installAssets } from "./assets.js";
import {
	configureInstall,
	configValue,
	restoreConfig,
	topLevelConfigEntries,
} from "./config.js";
import {
	activeAgentNames,
	checkAgentDirectories,
	disableAgents,
	planAgentBackups,
	restoreDisabledAgents,
} from "./disabled-agents.js";
import { installGuidance, uninstallGuidance } from "./guidance.js";
import { installRoutingHooks, uninstallRoutingHooks } from "./hooks.js";
import { selectInstallMode } from "./migration.js";
import {
	clearMigrationReminder,
	scheduleMigrationReminder,
} from "./migration-reminder.js";
import { MODE_LABEL, needsMigration } from "./mode.js";
import {
	formatProjectsTable,
	projectRows,
	removeProjectsInteractively,
} from "./projects.js";
import {
	formatToolDiagnostics,
	recommendedTools,
} from "./recommended-tools.js";
import { installShared } from "./shared/install.js";
import {
	type GlobalState,
	loadState,
	restoreFile,
	STATE_FILE,
	saveState,
} from "./state.js";
import { modeStatus } from "./status.js";

export { configureGlobal } from "./config.js";

export async function installGlobal(options: Options): Promise<void> {
	const home = options.codexHome;
	const prior = loadState(home);
	const mode = await selectInstallMode(prior, options.mode);
	// Check hooks before replacing the previous mode's files.
	readJsonObject(join(home, "hooks.json"));
	checkAgentDirectories(home, prior.disabledAgents);
	await installShared((node) => {
		const globalAgents = installGuidance(home, prior, mode, options.force);
		if (mode === "managed") restoreDisabledAgents(home, prior.disabledAgents);
		const next: GlobalState = {
			version: prior.version,
			mode,
			globalAgents,
			files: installAssets(home, prior, mode, options.force),
			hooks: installRoutingHooks(home, prior.hooks, mode, node),
			config: prior.config ?? null,
		};
		configureInstall(options, next);
		next.version = PACKAGE.version;
		// Kit cleanup can restore pre-existing roles. Scan afterwards, on every
		// Native install, and record recovery paths before moving the originals.
		const pending = mode === "native" ? planAgentBackups(home) : [];
		if (mode === "native") {
			next.disabledAgents = [...pending, ...(prior.disabledAgents ?? [])];
			for (const { name } of pending) delete next.files[`agents/${name}`];
		}
		saveState(home, next);
		disableAgents(home, pending);
		if (needsMigration(prior)) scheduleMigrationReminder(home);
	});
	const commitPusher = join(home, "agents", "commit-pusher.toml");
	if (existsSync(commitPusher))
		console.warn(
			`warning: existing unmanaged commit-pusher remains at ${commitPusher}`,
		);
	console.log(`Codex Kit ${PACKAGE.version} installed under ${home}`);
	console.log(`Mode: ${MODE_LABEL[mode]}. Restart Codex to apply the setup.`);
	if (needsMigration(prior) && mode === "native")
		console.log(
			"To restore v1 routing, run codex-kit global install --mode managed.",
		);
}

export function listGlobal(options: Options): void {
	const home = options.codexHome;
	const configFile = join(home, "config.toml");
	const state = loadState(home);
	const config = existsSync(configFile)
		? topLevelConfigEntries(readText(configFile))
		: new Map();

	console.log(`Codex home: ${home}`);
	console.log(
		`Config: ${configFile}${existsSync(configFile) ? "" : " (missing)"}`,
	);
	console.log(`Orchestrator: ${configValue(config, "model")}`);
	console.log(
		`Reasoning effort: ${configValue(config, "model_reasoning_effort")}`,
	);
	console.log(
		`Plan mode reasoning effort: ${configValue(config, "plan_mode_reasoning_effort")}`,
	);
	console.log(
		`Kit state: ${existsSync(join(home, STATE_FILE)) ? state.version : "not installed"}`,
	);
	console.log(modeStatus(home, state));
	console.log(formatToolDiagnostics(recommendedTools(options)));
	for (const skill of MANAGED_SKILLS) {
		const targets = ["SKILL.md", "agents/openai.yaml"].map((file) => {
			const target = join(home, "skills", skill, file);
			return [target, state.files[`skills/${skill}/${file}`]] as const;
		});
		const status = targets.every(
			([target, record]) =>
				existsSync(target) && record && sha256(read(target)) === record.hash,
		)
			? "installed"
			: targets.some(([target]) => existsSync(target))
				? "modified or incomplete"
				: "missing";
		console.log(
			`${skill === AUDIT_SKILL ? "Audit" : "Reconciliation"} skill: ${status}`,
		);
	}
	console.log("Custom agents:");
	const agentsDir = join(home, "agents");
	const agents = activeAgentNames(home);
	if (!agents.length) {
		console.log("  (none)");
		return;
	}
	for (const filename of agents) {
		const file = join(agentsDir, filename);
		if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
			console.log(`  ${filename} — unavailable agent file`);
			continue;
		}
		const contents = readText(file);
		const record = state.files[`agents/${filename}`];
		const managed =
			record &&
			record.ownership !== "preexisting" &&
			record.hash === sha256(contents);
		const field = (key: "name" | "model" | "model_reasoning_effort") =>
			new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m").exec(contents)?.[1] ??
			"not set";
		console.log(
			`  ${field("name")} — ${field("model")}, ${field("model_reasoning_effort")} (${managed ? "managed" : "unmanaged"})`,
		);
	}
}

export function doctorGlobal(options: Options): void {
	console.log(modeStatus(options.codexHome, loadState(options.codexHome)));
	console.log(formatToolDiagnostics(recommendedTools(options), true));
}

export function listProjectsGlobal(options: Options): void {
	console.log(formatProjectsTable(projectRows(options.codexHome)));
}

export const removeProjectsGlobal = removeProjectsInteractively;

export function uninstallGlobal(options: Options): void {
	const home = options.codexHome;
	const statePath = join(home, STATE_FILE);
	if (!existsSync(statePath)) {
		console.log(`No installer state at ${statePath}; nothing removed.`);
		return;
	}
	const state = loadState(home);
	checkAgentDirectories(home, state.disabledAgents);
	for (const record of Object.values(state.files)) restoreFile(record);
	restoreDisabledAgents(home, state.disabledAgents);
	uninstallGuidance(state);
	clearMigrationReminder(home);
	if (state.config) restoreConfig(state.config);
	if (state.hooks) uninstallRoutingHooks(state.hooks);
	for (const skill of MANAGED_SKILLS) {
		const skillDir = join(home, "skills", skill);
		const metadataDir = join(skillDir, "agents");
		if (
			existsSync(metadataDir) &&
			statSync(metadataDir).isDirectory() &&
			!readdirSync(metadataDir).length
		)
			rmSync(metadataDir, { recursive: true });
		if (
			existsSync(skillDir) &&
			statSync(skillDir).isDirectory() &&
			!readdirSync(skillDir).length
		)
			rmSync(skillDir, { recursive: true });
	}
	const allowancesDir = join(home, "codex-kit", "allowances");
	if (existsSync(allowancesDir))
		rmSync(allowancesDir, { recursive: true, force: true });
	const kitDir = join(home, "codex-kit");
	if (existsSync(kitDir) && !readdirSync(kitDir).length)
		rmSync(kitDir, { recursive: true });
	rmSync(statePath);
	console.log(`Codex kit uninstalled from ${home}`);
}
