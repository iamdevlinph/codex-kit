import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { backup, readText } from "../../files.js";
import { KIT_DIR } from "../../package.js";
import { archiveNvmInstall, nvmInstalls } from "./nvm.js";
import { entry, LAUNCHER, SHARED_BIN, shellQuote } from "./paths.js";

const exportPath = `export PATH=${shellQuote(SHARED_BIN)}:"$PATH"`;
const snippet = `# Shared Codex Kit and Claude Kit commands
case "$PATH" in
  ${shellQuote(SHARED_BIN)}:*) ;;
  *) ${exportPath} ;;
esac`;

function profiles(): string[] {
	const home = homedir();
	switch (basename(process.env.SHELL ?? "")) {
		case "zsh": {
			const dir = process.env.ZDOTDIR || home;
			return isAbsolute(dir) ? [join(dir, ".zshrc")] : [];
		}
		case "bash": {
			const login =
				[".bash_profile", ".bash_login", ".profile"].find((name) =>
					entry(join(home, name)),
				) ?? ".profile";
			return [join(home, ".bashrc"), join(home, login)];
		}
		default:
			return [];
	}
}

function needsPath(file: string) {
	const info = entry(file);
	if (!info) return true;
	if (!info.isFile()) {
		console.warn(`Preserved linked or nonstandard profile at ${file}.`);
		return false;
	}
	return !readText(file).includes(snippet);
}

function onPath() {
	for (const dir of (process.env.PATH ?? "").split(delimiter)) {
		if (dir === SHARED_BIN) return true;
		if (dir && entry(join(dir, KIT_DIR))) return false;
	}
	return false;
}

async function confirm(): Promise<boolean> {
	if (!process.stdin.isTTY || !process.stdout.isTTY) return false;
	const prompt = createInterface({
		input: process.stdin,
		output: process.stdout,
	});
	try {
		return /^(y|yes)$/i.test(
			(await prompt.question("Apply these changes? [y/N] ")).trim(),
		);
	} finally {
		prompt.close();
	}
}

export async function activateShell(approve = confirm): Promise<void> {
	try {
		const installs = nvmInstalls();
		const active = onPath();
		const files = active ? [] : profiles().filter(needsPath);
		if (files.length)
			console.log(
				`Proposed PATH changes in ${files.join(", ")}. Existing files will be backed up.`,
			);
		const canActivate =
			active ||
			files.length > 0 ||
			profiles().some(
				(file) => entry(file)?.isFile() && readText(file).includes(snippet),
			);
		if (installs.length)
			console.log(
				`Found ${KIT_DIR} npm installations in ${installs.join(", ")}.${canActivate ? " Move them to backups?" : ""}`,
			);
		if (canActivate && (files.length || installs.length) && (await approve())) {
			for (const file of files) {
				if (!needsPath(file)) continue;
				backup(file);
				appendFileSync(file, `\n${snippet}\n`);
			}
			for (const prefix of installs) archiveNvmInstall(prefix);
			console.log("Open a new terminal to use the shared commands.");
			return;
		}
		if (canActivate && !files.length && !installs.length) return;
	} catch (error) {
		console.warn(
			`Could not complete shell migration. ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	console.log(
		`To use ${LAUNCHER}, put the shared bin first after nvm setup:\n  ${exportPath}\nRun global install in a terminal to finish automatic migration.`,
	);
}
