import { copyFileSync, existsSync, lstatSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { changeFile } from "../file-rollback.js";
import { backup, isRecord, read, readText, sha256, write } from "../files.js";
import { PACKAGE } from "../package.js";
import { type DisabledAgent, isDisabledAgent } from "./disabled-agents.js";
import { isMode, type Mode, STATE_FILE } from "./mode.js";

export type ConfigKey =
	| "model"
	| "model_reasoning_effort"
	| "plan_mode_reasoning_effort";
export interface StoredConfigValue {
	present: boolean;
	value?: string;
}
export interface ConfigState {
	target: string;
	desired: Partial<Record<ConfigKey, string>>;
	explicit?: ConfigKey[];
	previous: Partial<Record<ConfigKey, StoredConfigValue>>;
}
export interface HooksState {
	target: string;
	command: string;
	commandWindows: string;
	created: boolean;
}
export interface FileRecord {
	target: string;
	hash: string;
	ownership: "created" | "preexisting" | "replaced";
	backup: string | null;
}
export interface GlobalState {
	version: string;
	mode?: Mode;
	disabledAgents?: DisabledAgent[];
	files: Record<string, FileRecord>;
	globalAgents?: { target: string; hash?: string } | null;
	hooks?: HooksState | null;
	config?: ConfigState | null;
}

export { STATE_FILE };

export function assetTarget(home: string, key: string): string {
	if (key === "routing") return join(home, "SUBAGENT_ROUTING.md");
	if (key === "routing-hook") return join(home, "codex-kit", "routing-hook.js");
	if (
		/^agents\/[\w-]+\.toml$|^skills\/[\w-]+\/(SKILL\.md|agents\/openai\.yaml)$/.test(
			key,
		)
	)
		return join(home, key);
	throw new Error(`Unrecognized Codex Kit asset in installer state: ${key}`);
}

// A copied home can still point to the original installation's files.
function verifyHome(home: string, state: GlobalState): void {
	const mismatch = Object.entries(state.files).some(
		([key, record]) =>
			record?.target !== assetTarget(home, key) ||
			(record.backup != null &&
				(typeof record.backup !== "string" ||
					dirname(record.backup) !== dirname(record.target) ||
					!record.backup.startsWith(`${record.target}.codex-kit.bak-`))),
	);
	if (
		mismatch ||
		(state.globalAgents &&
			state.globalAgents.target !== join(home, "AGENTS.md")) ||
		(state.config && state.config.target !== join(home, "config.toml")) ||
		(state.hooks && state.hooks.target !== join(home, "hooks.json"))
	)
		throw new Error(
			`Installer paths do not match this Codex home. Check --codex-home or restore the matching ${join(home, STATE_FILE)}.`,
		);
}

export function loadState(home: string): GlobalState {
	const file = join(home, STATE_FILE);
	if (!existsSync(file)) return { version: PACKAGE.version, files: {} };
	let state: unknown;
	try {
		state = JSON.parse(readText(file));
	} catch {
		throw new Error(
			`${file} is not valid JSON; move it aside before reinstalling.`,
		);
	}
	if (
		!isRecord(state) ||
		!isRecord(state.files) ||
		Array.isArray(state.files) ||
		typeof state.version !== "string" ||
		(state.disabledAgents !== undefined &&
			(!Array.isArray(state.disabledAgents) ||
				!state.disabledAgents.every(isDisabledAgent))) ||
		(state.mode !== undefined && !isMode(state.mode))
	)
		throw new Error(
			`${file} contains invalid installer state. Check the file before reinstalling.`,
		);
	const saved = state as unknown as GlobalState;
	verifyHome(home, saved);
	return saved;
}

export function saveState(home: string, state: GlobalState): void {
	write(join(home, STATE_FILE), `${JSON.stringify(state, null, 2)}\n`);
}

export function installFile(
	source: string,
	target: string,
	key: string,
	prior: GlobalState,
	force: boolean,
): FileRecord | null {
	const sourceData = read(source);
	const sourceHash = sha256(sourceData);
	const previous = prior.files[key];
	if (!existsSync(target)) {
		write(target, sourceData);
		console.log(`installed: ${target}`);
		return { target, hash: sourceHash, ownership: "created", backup: null };
	}
	const targetHash = sha256(read(target));
	if (targetHash === sourceHash) {
		console.log(`unchanged: ${target}`);
		if (previous?.target === target) return { ...previous, hash: sourceHash };
		return { target, hash: sourceHash, ownership: "preexisting", backup: null };
	}
	const safelyOwned =
		previous &&
		previous.target === target &&
		previous.ownership !== "preexisting" &&
		previous.hash === targetHash;
	if (!safelyOwned && !force) {
		console.warn(
			`preserved modified or pre-existing file: ${target} (use --force to replace)`,
		);
		return previous ?? null;
	}
	const newBackup = backup(target);
	write(target, sourceData);
	console.log(`updated: ${target}`);
	return {
		target,
		hash: sourceHash,
		ownership: safelyOwned ? previous.ownership : "replaced",
		backup: safelyOwned ? previous.backup : newBackup,
	};
}

export function restoreFile(record: FileRecord): void {
	const { target } = record;
	if (
		!lstatSync(target, { throwIfNoEntry: false })?.isFile() ||
		sha256(read(target)) !== record.hash
	) {
		console.warn(`preserved modified or missing file: ${target}`);
	} else if (record.ownership === "created") {
		changeFile(target, () => rmSync(target));
		console.log(`removed: ${target}`);
	} else if (
		record.ownership === "replaced" &&
		record.backup &&
		existsSync(record.backup)
	) {
		const original = record.backup;
		changeFile(target, () => copyFileSync(original, target));
		console.log(`restored: ${target}`);
	} else console.log(`preserved pre-existing file: ${target}`);
}
