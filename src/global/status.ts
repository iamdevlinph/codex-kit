import { existsSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { read, sha256 } from "../files.js";
import { agentFiles } from "./assets.js";
import { activeAgentNames, disabledAgentStatus } from "./disabled-agents.js";
import { guidanceStatus } from "./guidance.js";
import { hasHook } from "./hooks.js";
import { installedMode, MODE_LABEL, needsMigration } from "./mode.js";
import type { GlobalState } from "./state.js";

export function modeStatus(home: string, state: GlobalState): string {
	const mode = installedMode(state);
	if (!mode) return "Mode: not installed (Native is the default)";
	const lines = [`Mode: ${MODE_LABEL[mode]}`];
	if (needsMigration(state))
		lines.push(
			"v1 routing is still active. Native is now the default. Run codex-kit global install to choose a mode.",
		);
	const managed = mode === "managed";
	const prompt = hasHook(state.hooks, "UserPromptSubmit");
	const worker = hasHook(state.hooks, "SubagentStart");
	const startup =
		hasHook(state.hooks, "SessionStart") &&
		existsSync(join(home, "codex-kit", "routing-hook.js"));
	const routing = join(home, "SUBAGENT_ROUTING.md");
	lines.push(
		`${managed ? "Global routing" : "Global guidance"}: ${guidanceStatus(home, state)}`,
		`Startup hook: ${startup ? "installed" : "missing"}`,
		`Routing hook: ${managed ? (prompt && worker ? "installed" : "missing or incomplete") : prompt || worker ? "unexpected" : "disabled in Native"}`,
		`Routing file: ${managed ? (existsSync(routing) ? routing : "missing") : "unused in Native"}`,
	);
	lines.push(...disabledAgentStatus(home, state.disabledAgents));
	if (!managed && activeAgentNames(home).length)
		lines.push(
			"Global custom agents are active. Run codex-kit global install to back them up and disable them in Native.",
		);
	if (managed) {
		for (const name of agentFiles()) {
			const file = join(home, "agents", name);
			if (
				!lstatSync(file, { throwIfNoEntry: false })?.isFile() ||
				sha256(read(file)) !== state.files[`agents/${name}`]?.hash
			)
				lines.push(`Warning: missing or customized Managed agent ${name}.`);
		}
	}
	return lines.join("\n");
}
