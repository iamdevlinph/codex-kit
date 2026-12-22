import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { backup, readText, sha256, write } from "../files.js";
import { NATIVE_GUIDANCE, ROUTING_FILE } from "../package.js";
import type { Mode } from "./mode.js";
import type { GlobalState } from "./state.js";

const BEGIN = "<!-- BEGIN codex-kit:subagent-routing -->";
const END = "<!-- END codex-kit:subagent-routing -->";

function boundaries(text: string) {
	const start = text.indexOf(BEGIN);
	const finish = text.indexOf(END);
	if (start < 0 && finish < 0) return;
	if (
		start < 0 ||
		finish < start ||
		start !== text.lastIndexOf(BEGIN) ||
		finish !== text.lastIndexOf(END)
	)
		throw new Error("Malformed or duplicate Codex Kit block in AGENTS.md.");
	return {
		start,
		end: finish + END.length,
		content: text.slice(start + BEGIN.length, finish).trim(),
	};
}

function matchesInstalled(content: string, state: GlobalState): boolean {
	if (state.globalAgents?.hash)
		return sha256(content) === state.globalAgents.hash;
	// v1 tracked the source file, including its trailing newline.
	const legacy = state.files.routing?.hash;
	return (
		legacy === sha256(`${content}\n`) ||
		legacy === sha256(`${content}\r\n`) ||
		(!legacy && content === readText(ROUTING_FILE).trim())
	);
}

export function guidanceStatus(home: string, state: GlobalState): string {
	const path = join(home, "AGENTS.md");
	try {
		const block = existsSync(path) && boundaries(readText(path));
		if (!block) return "missing";
		return matchesInstalled(block.content, state) ? "installed" : "modified";
	} catch {
		return "invalid";
	}
}

export function installGuidance(
	home: string,
	prior: GlobalState,
	mode: Mode,
	force: boolean,
) {
	const target = join(home, "AGENTS.md");
	const original = existsSync(target) ? readText(target) : "";
	const existing = boundaries(original);
	const content = readText(
		mode === "native" ? NATIVE_GUIDANCE : ROUTING_FILE,
	).trim();
	if (
		existing &&
		existing.content !== content &&
		!matchesInstalled(existing.content, prior) &&
		!force
	)
		throw new Error(
			`Preserved modified Codex Kit block in ${target}. Move local edits outside the block or use --force to back it up and replace it.`,
		);
	const block = `${BEGIN}\n${content}\n${END}`;
	const updated = existing
		? `${original.slice(0, existing.start)}${block}${original.slice(existing.end)}`
		: `${original.trimEnd()}${original.trim() ? "\n\n" : ""}${block}\n`;
	if (updated !== original) {
		backup(target);
		write(target, updated);
		console.log(`updated: ${target}`);
	}
	return { target, hash: sha256(content) };
}

export function uninstallGuidance(state: GlobalState): void {
	const target = state.globalAgents?.target;
	if (!target || !existsSync(target)) return;
	const original = readText(target);
	const existing = boundaries(original);
	if (!existing) return;
	if (!matchesInstalled(existing.content, state)) {
		console.warn(`preserved modified Codex Kit block in ${target}`);
		return;
	}
	const before = original.slice(0, existing.start).trimEnd();
	const after = original.slice(existing.end).trimStart();
	backup(target);
	if (before || after)
		write(target, `${before}${before && after ? "\n\n" : ""}${after}\n`);
	else rmSync(target);
	console.log(`removed managed guidance from: ${target}`);
}
