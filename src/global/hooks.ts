import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { backup, isRecord, readJsonObject, readText, write } from "../files.js";
import type { Mode } from "./mode.js";
import { shellQuote } from "./shared/paths.js";
import type { HooksState } from "./state.js";

const hookCommands = (
	file: string,
	node?: string,
): Pick<HooksState, "command" | "commandWindows"> => ({
	command: `${node ? shellQuote(node) : "/usr/bin/env node"} ${shellQuote(file)}`,
	commandWindows: `node ${JSON.stringify(file)}`,
});

function matchesHook(handler: unknown, state: HooksState): boolean {
	return (
		isRecord(handler) &&
		((typeof handler.command === "string" &&
			handler.command === state.command) ||
			(typeof handler.commandWindows === "string" &&
				handler.commandWindows === state.commandWindows))
	);
}

export function hasHook(
	state: HooksState | null | undefined,
	event: "SessionStart" | "UserPromptSubmit" | "SubagentStart",
): boolean {
	if (!state) return false;
	try {
		const { hooks } = readJsonObject(state.target);
		const groups = isRecord(hooks) ? hooks[event] : undefined;
		return (
			Array.isArray(groups) &&
			groups.some(
				(group) =>
					isRecord(group) &&
					Array.isArray(group.hooks) &&
					group.hooks.some((handler) => matchesHook(handler, state)),
			)
		);
	} catch {
		return false;
	}
}

function removeHookHandlers(
	root: Record<string, unknown>,
	state: HooksState,
): void {
	const hooks = root.hooks;
	if (!isRecord(hooks)) return;
	for (const [event, groupsValue] of Object.entries(hooks)) {
		if (!Array.isArray(groupsValue)) continue;
		const groups = groupsValue.flatMap((groupValue) => {
			if (!isRecord(groupValue) || !Array.isArray(groupValue.hooks))
				return [groupValue];
			const handlers = groupValue.hooks.filter(
				(handler) => !matchesHook(handler, state),
			);
			if (handlers.length === groupValue.hooks.length) return [groupValue];
			return handlers.length ? [{ ...groupValue, hooks: handlers }] : [];
		});
		if (groups.length || !groupsValue.length) hooks[event] = groups;
		else delete hooks[event];
	}
}

export function installRoutingHooks(
	home: string,
	previous: HooksState | null | undefined,
	mode: Mode,
	node?: string,
): HooksState {
	const target = join(home, "hooks.json");
	const commands = hookCommands(
		join(home, "codex-kit", "routing-hook.js"),
		node,
	);
	const created = previous?.created ?? !existsSync(target);
	const root = readJsonObject(target);
	if (previous) removeHookHandlers(root, previous);
	const hooks = isRecord(root.hooks) ? root.hooks : {};
	root.hooks = hooks;
	const handler = { type: "command", ...commands, timeout: 5 };
	hooks.SessionStart = [
		...(Array.isArray(hooks.SessionStart) ? hooks.SessionStart : []),
		{
			matcher: "^(startup|resume)$",
			hooks: [{ ...handler, statusMessage: "Checking recommended tools" }],
		},
	];
	if (mode === "managed") {
		hooks.UserPromptSubmit = [
			...(Array.isArray(hooks.UserPromptSubmit) ? hooks.UserPromptSubmit : []),
			{ hooks: [{ ...handler, statusMessage: "Loading subagent routing" }] },
		];
		hooks.SubagentStart = [
			...(Array.isArray(hooks.SubagentStart) ? hooks.SubagentStart : []),
			{ hooks: [{ ...handler, statusMessage: "Briefing delegated worker" }] },
		];
	}
	const updated = `${JSON.stringify(root, null, 2)}\n`;
	const original = existsSync(target) ? readText(target) : "";
	if (updated !== original) {
		backup(target);
		write(target, updated);
		console.log(`updated: ${target}`);
	}
	return { target, ...commands, created };
}

export function uninstallRoutingHooks(state: HooksState): void {
	if (!existsSync(state.target)) {
		console.warn(`preserved missing hooks file: ${state.target}`);
		return;
	}
	const root = readJsonObject(state.target);
	removeHookHandlers(root, state);
	if (isRecord(root.hooks) && !Object.keys(root.hooks).length)
		delete root.hooks;
	backup(state.target);
	if (state.created && !Object.keys(root).length) rmSync(state.target);
	else write(state.target, `${JSON.stringify(root, null, 2)}\n`);
	console.log(`removed Codex Kit hooks from: ${state.target}`);
}
