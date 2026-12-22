import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { read, sha256 } from "../files.js";
import {
	AGENTS_DIR,
	MANAGED_SKILLS,
	ROUTING_FILE,
	ROUTING_HOOK_FILE,
	SKILLS_DIR,
} from "../package.js";
import type { Mode } from "./mode.js";
import {
	assetTarget,
	type GlobalState,
	installFile,
	restoreFile,
} from "./state.js";

export const agentFiles = () =>
	readdirSync(AGENTS_DIR)
		.filter((name) => name.endsWith(".toml"))
		.sort();

export function installAssets(
	home: string,
	prior: GlobalState,
	mode: Mode,
	force: boolean,
): GlobalState["files"] {
	const files: GlobalState["files"] = {};
	function install(key: string, source: string) {
		const target = assetTarget(home, key);
		// A restored agent can be a relative or dangling link. Treat the link
		// as user-owned, even when its destination matches a built-in role.
		if (
			key.startsWith("agents/") &&
			lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()
		) {
			console.warn(`Preserved linked custom agent: ${target}`);
			return;
		}
		const record = installFile(source, target, key, prior, force);
		if (record) files[key] = record;
	}
	if (mode === "managed") {
		for (const name of agentFiles())
			install(`agents/${name}`, join(AGENTS_DIR, name));
		install("routing", ROUTING_FILE);
	}
	for (const skill of MANAGED_SKILLS) {
		for (const file of ["SKILL.md", "agents/openai.yaml"])
			install(`skills/${skill}/${file}`, join(SKILLS_DIR, skill, file));
	}
	install("routing-hook", ROUTING_HOOK_FILE);
	for (const [key, record] of Object.entries(prior.files)) {
		if (key in files || record.ownership === "preexisting") continue;
		if (
			key.startsWith("agents/") &&
			!lstatSync(record.target, { throwIfNoEntry: false })?.isFile()
		)
			continue;
		if (
			!existsSync(record.target) ||
			sha256(read(record.target)) !== record.hash ||
			(record.ownership === "replaced" &&
				(!record.backup || !existsSync(record.backup)))
		) {
			console.warn(`preserved modified or unrestorable file: ${record.target}`);
			files[key] = record;
		} else restoreFile(record);
	}
	return files;
}
