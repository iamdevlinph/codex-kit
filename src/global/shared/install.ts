import { spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { withFileRollback } from "../../file-rollback.js";
import { readText } from "../../files.js";
import { KIT_DIR, PACKAGE } from "../../package.js";
import { activateShell } from "./migration.js";
import {
	CLI_FILE,
	CURRENT,
	entry,
	LAUNCHER,
	NODE,
	RUNTIME,
	SHARED_BIN,
	SHARED_ROOT,
	shellQuote,
} from "./paths.js";
import { activate, stageKit, stageRuntime } from "./releases.js";

const launcherText = `#!/bin/sh
exec ${shellQuote(NODE)} ${shellQuote(join(CURRENT, CLI_FILE))} "$@"
`;

function checkLauncher(): boolean {
	const existing = entry(LAUNCHER);
	if (!existing) return false;
	if (!existing.isFile() || readText(LAUNCHER) !== launcherText)
		throw new Error(
			`Preserved modified launcher at ${LAUNCHER}. Move it aside and retry.`,
		);
	return true;
}

function verify(command: string, args: string[]) {
	const probe = spawnSync(command, [...args, "--version"], {
		encoding: "utf8",
	});
	if (probe.status !== 0 || probe.stdout.trim() !== PACKAGE.version)
		throw new Error(
			`Could not start shared ${KIT_DIR} with ${command}. ${probe.error?.message ?? probe.stderr}`,
		);
}

function install(apply: (node: string) => void) {
	const existing = checkLauncher();
	const rollback: Array<() => void> = [];
	const staged: string[] = [];
	try {
		const kit = stageKit();
		if (kit) staged.push(kit.path);
		const runtime = stageRuntime();
		if (runtime) staged.push(runtime.path);
		if (kit || runtime)
			verify(runtime ? join(runtime.path, "node") : NODE, [
				join(kit?.path ?? CURRENT, CLI_FILE),
			]);
		if (runtime) rollback.push(activate(RUNTIME, runtime));
		if (kit) rollback.push(activate(CURRENT, kit));
		if (!existing) {
			const dir = mkdtempSync(join(SHARED_ROOT, ".launcher-"));
			try {
				const file = join(dir, KIT_DIR);
				writeFileSync(file, launcherText, { mode: 0o755 });
				renameSync(file, LAUNCHER);
				rollback.push(() => rmSync(LAUNCHER));
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		} else chmodSync(LAUNCHER, 0o755);
		verify(LAUNCHER, []);
		withFileRollback(() => apply(NODE));
	} catch (error) {
		for (const undo of rollback.reverse()) undo();
		for (const path of staged) rmSync(path, { recursive: true, force: true });
		throw error;
	}
}

export async function installShared(
	apply: (node: string | undefined) => void,
): Promise<void> {
	// nvm-sh is POSIX-only. Keep the package manager's native Windows shim.
	if (process.platform === "win32") return apply(undefined);
	mkdirSync(SHARED_ROOT, { recursive: true, mode: 0o700 });
	if (!entry(SHARED_ROOT)?.isDirectory())
		throw new Error(`Preserved linked installation root at ${SHARED_ROOT}.`);
	mkdirSync(SHARED_BIN, { recursive: true });
	if (!entry(SHARED_BIN)?.isDirectory())
		throw new Error(`Preserved linked launcher directory at ${SHARED_BIN}.`);
	const lock = join(SHARED_ROOT, ".installing");
	if (entry(lock))
		throw new Error(
			`Another kit install may be running. If it was interrupted, remove the empty lock directory ${lock} and retry.`,
		);
	mkdirSync(lock);
	try {
		install(apply);
	} finally {
		rmdirSync(lock);
	}
	console.log(`Shared ${KIT_DIR} ${PACKAGE.version} installed at ${LAUNCHER}`);
	await activateShell();
}
