import {
	constants,
	copyFileSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readlinkSync,
	renameSync,
	rmdirSync,
	symlinkSync,
	unlinkSync,
} from "node:fs";
import { basename, join } from "node:path";
import { recordMove } from "../file-rollback.js";
import { isRecord } from "../files.js";

export interface DisabledAgent {
	batch: string;
	name: string;
}

const agentDirectory = (home: string) => join(home, "agents");
const backupDirectory = (home: string) =>
	join(home, "codex-kit", "disabled-agents");
const backupPath = (home: string, agent: DisabledAgent) =>
	join(backupDirectory(home), agent.batch, agent.name);
const entry = (path: string) => lstatSync(path, { throwIfNoEntry: false });
const isAgent = (name: string) => name.endsWith(".toml");

export function isDisabledAgent(value: unknown): value is DisabledAgent {
	return (
		isRecord(value) &&
		typeof value.batch === "string" &&
		/^native-[A-Za-z0-9]{6}$/.test(value.batch) &&
		typeof value.name === "string" &&
		basename(value.name) === value.name &&
		!value.name.includes("\0") &&
		isAgent(value.name)
	);
}

// Never move files through a directory link into a different installation.
export function checkAgentDirectories(
	home: string,
	saved: DisabledAgent[] = [],
): void {
	const root = backupDirectory(home);
	for (const path of new Set([
		agentDirectory(home),
		join(home, "codex-kit"),
		root,
		...saved.map(({ batch }) => join(root, batch)),
	])) {
		const info = entry(path);
		if (info && !info.isDirectory())
			throw new Error(
				`Expected a directory at ${path}. Check for a symbolic link or file before changing agents.`,
			);
	}
}

export function activeAgentNames(home: string): string[] {
	const directory = agentDirectory(home);
	if (!entry(directory)?.isDirectory()) return [];
	return readdirSync(directory, { withFileTypes: true })
		.filter(
			(file) => isAgent(file.name) && (file.isFile() || file.isSymbolicLink()),
		)
		.map(({ name }) => name)
		.sort();
}

export function planAgentBackups(home: string): DisabledAgent[] {
	const names = activeAgentNames(home);
	if (!names.length) return [];
	const root = backupDirectory(home);
	mkdirSync(root, { recursive: true, mode: 0o700 });
	const batch = basename(mkdtempSync(join(root, "native-")));
	return names.map((name) => ({ batch, name }));
}

export function disableAgents(home: string, pending: DisabledAgent[]): void {
	for (const agent of pending) {
		const destination = backupPath(home, agent);
		// Each install gets an empty private directory, even for a repeated name.
		const source = join(agentDirectory(home), agent.name);
		renameSync(source, destination);
		recordMove(source, destination);
		console.log(`Disabled ${agent.name} in Native. Backup: ${destination}`);
	}
}

export function restoreDisabledAgents(
	home: string,
	saved: DisabledAgent[] = [],
): void {
	if (!saved.length) return;
	const directory = agentDirectory(home);
	mkdirSync(directory, { recursive: true });
	// Newest first. An exclusive create protects a newer version, including
	// one added while Native was active or during another restore.
	for (const agent of saved) {
		const source = backupPath(home, agent);
		const target = join(directory, agent.name);
		const info = entry(source);
		if (!info) {
			console.warn(`Missing agent backup: ${source}`);
			continue;
		}
		try {
			if (info.isSymbolicLink())
				symlinkSync(readlinkSync(source), target, "file");
			else if (info.isFile())
				copyFileSync(source, target, constants.COPYFILE_EXCL);
			else throw new Error(`Unexpected agent backup type: ${source}`);
		} catch (error) {
			if (!isRecord(error) || error.code !== "EEXIST") throw error;
			console.warn(`Kept existing ${target}. Backup retained at ${source}`);
			continue;
		}
		unlinkSync(source);
		recordMove(source, target);
		console.log(`Restored custom agent: ${target}`);
	}
	const root = backupDirectory(home);
	for (const batch of new Set(saved.map(({ batch }) => batch))) {
		const path = join(root, batch);
		if (entry(path) && !readdirSync(path).length) rmdirSync(path);
	}
	if (entry(root) && !readdirSync(root).length) rmdirSync(root);
}

export function disabledAgentStatus(
	home: string,
	saved: DisabledAgent[] = [],
): string[] {
	if (!saved.length) return [];
	return [
		"Disabled custom agents:",
		...saved.map((agent) => {
			const file = backupPath(home, agent);
			return `  ${agent.name} — ${entry(file) ? file : `missing backup at ${file}`}`;
		}),
	];
}
