import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readlinkSync,
	realpathSync,
	renameSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { isRecord, readJsonObject } from "../../files.js";
import { KIT_DIR, PACKAGE } from "../../package.js";
import { compareVersions, isVersion } from "../../version.js";
import { CLI_FILE, entry, SHARED_ROOT } from "./paths.js";

const MODULE = join("lib", "node_modules", PACKAGE.name);
const BIN = join("bin", KIT_DIR);

// An npm link to a checkout, a wrapper, or even a symlinked parent directory
// could point outside the prefix. Only move a stock, scoped npm installation.
function owned(prefix: string): boolean {
	const bin = join(prefix, BIN);
	const dir = join(prefix, MODULE);
	const cli = join(dir, CLI_FILE);
	const manifest = join(dir, "package.json");
	if (
		!entry(bin)?.isSymbolicLink() ||
		readlinkSync(bin) !== join("..", MODULE, CLI_FILE) ||
		realpathSync(dirname(bin)) !== dirname(bin) ||
		realpathSync(cli) !== cli ||
		!entry(cli)?.isFile() ||
		!entry(manifest)?.isFile()
	)
		return false;
	const pkg = readJsonObject(manifest);
	return (
		pkg.name === PACKAGE.name &&
		isVersion(pkg.version) &&
		compareVersions(pkg.version, PACKAGE.version) <= 0 &&
		isRecord(pkg.bin) &&
		pkg.bin[KIT_DIR] === CLI_FILE
	);
}

export function nvmInstalls(): string[] {
	const nvm = process.env.NVM_DIR || join(homedir(), ".nvm");
	if (!isAbsolute(nvm)) return [];
	const versions = join(nvm, "versions", "node");
	if (!entry(versions)?.isDirectory()) return [];
	const root = realpathSync(versions);
	const installs: string[] = [];
	for (const dir of readdirSync(root, { withFileTypes: true })) {
		if (!dir.isDirectory() || !isVersion(dir.name)) continue;
		const prefix = join(root, dir.name);
		const bin = join(prefix, BIN);
		if (!entry(bin)) continue;
		try {
			if (owned(prefix)) {
				installs.push(prefix);
				continue;
			}
		} catch {
			// Missing, unreadable or nonstandard npm package. Keep it in place.
		}
		console.warn(
			`Preserved unverified command at ${bin}. It may take priority after nvm use.`,
		);
	}
	return installs;
}

export function archiveNvmInstall(prefix: string): void {
	if (!owned(prefix))
		throw new Error(`Installation changed at ${prefix}. Skipping migration.`);
	const backup = mkdtempSync(join(SHARED_ROOT, `backup-${KIT_DIR}-`));
	for (const file of [BIN, MODULE])
		mkdirSync(dirname(join(backup, file)), { recursive: true });
	renameSync(join(prefix, MODULE), join(backup, MODULE));
	try {
		renameSync(join(prefix, BIN), join(backup, BIN));
	} catch (error) {
		renameSync(join(backup, MODULE), join(prefix, MODULE));
		throw error;
	}
	console.log(`Moved ${KIT_DIR} from ${prefix} to ${backup}`);
}
