import { spawnSync } from "node:child_process";
import {
	chmodSync,
	constants,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readlinkSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { read, readJsonObject, sha256 } from "../../files.js";
import {
	ASSETS,
	KIT_DIR,
	MANAGED_SKILLS,
	NATIVE_GUIDANCE,
	PACKAGE,
	ROOT,
	ROUTING_FILE,
	TEMPLATE_FILE,
} from "../../package.js";
import { compareVersions, isVersion } from "../../version.js";
import { CLI_FILE, CURRENT, entry, RUNTIME, SHARED_ROOT } from "./paths.js";

const MINIMUM_NODE_MAJOR = 20;
const RELEASE_INFO = ".kit-release.json";

interface Release {
	path: string;
	version: string;
}

// Only switch links that point at this installer's own release directories.
// Never follow a user link outside the per-user installation.
export function currentRelease(link: string): Release | undefined {
	const file = entry(link);
	if (!file) return;
	if (file.isSymbolicLink()) {
		const name = readlinkSync(link);
		if (name === basename(name) && name.startsWith(`${basename(link)}-`)) {
			const path = join(SHARED_ROOT, name);
			if (
				entry(path)?.isDirectory() &&
				entry(join(path, RELEASE_INFO))?.isFile()
			) {
				const { version, owner } = readJsonObject(join(path, RELEASE_INFO));
				if (owner === basename(link) && isVersion(version))
					return { path, version };
			}
		}
	}
	throw new Error(
		`Preserved unrecognized shared installation at ${link}. Move it aside and retry.`,
	);
}

function stageRelease(
	link: string,
	version: string,
	populate: (path: string) => void,
): Release {
	const path = mkdtempSync(`${link}-${version}-`);
	try {
		populate(path);
		writeFileSync(
			join(path, RELEASE_INFO),
			JSON.stringify({ owner: basename(link), version }),
		);
		return { path, version };
	} catch (error) {
		rmSync(path, { recursive: true, force: true });
		throw error;
	}
}

export function stageRuntime(): Release | undefined {
	const version = process.versions.node;
	if (Number.parseInt(version, 10) < MINIMUM_NODE_MAJOR || !isVersion(version))
		throw new Error(
			`Run global install with Node.js ${MINIMUM_NODE_MAJOR} or newer.`,
		);
	const installed = currentRelease(RUNTIME);
	if (
		installed &&
		entry(join(installed.path, "node"))?.isFile() &&
		compareVersions(installed.version, version) >= 0 &&
		spawnSync(join(installed.path, "node"), ["--version"], {
			encoding: "utf8",
		}).stdout?.trim() === `v${installed.version}`
	)
		return;
	return stageRelease(RUNTIME, version, (path) => {
		const node = join(path, "node");
		copyFileSync(process.execPath, node, constants.COPYFILE_FICLONE);
		chmodSync(node, 0o755);
	});
}

function assetFiles(dir: string): string[] {
	if (!entry(join(ROOT, dir))?.isDirectory())
		throw new Error(`Expected package directory ${dir}.`);
	return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(
		(file) => {
			const name = join(dir, file.name);
			if (file.isDirectory()) return assetFiles(name);
			if (file.isFile()) return [name];
			throw new Error(`Unexpected link or special file in kit assets: ${name}`);
		},
	);
}

export function stageKit(): Release | undefined {
	const installed = currentRelease(CURRENT);
	if (!isVersion(PACKAGE.version))
		throw new Error("Invalid installer version.");
	if (installed && compareVersions(installed.version, PACKAGE.version) > 0)
		throw new Error(
			`Shared ${KIT_DIR} ${installed.version} is newer. Run pnpm dlx ${PACKAGE.name}@latest global install.`,
		);
	const files = ["package.json", CLI_FILE, join("bin", "routing-hook.js")];
	files.push(...assetFiles("assets"));
	for (const name of [
		TEMPLATE_FILE,
		NATIVE_GUIDANCE,
		ROUTING_FILE,
		...MANAGED_SKILLS.map((skill) => join(ASSETS, "skills", skill, "SKILL.md")),
	]) {
		if (!entry(name)?.isFile())
			throw new Error(`Incomplete installer. Missing ${name}.`);
	}
	if (
		installed?.version === PACKAGE.version &&
		files.every((name) => {
			const target = join(installed.path, name);
			return (
				entry(target)?.isFile() &&
				sha256(read(target)) === sha256(read(join(ROOT, name)))
			);
		})
	)
		return;
	if (installed)
		console.log(`Keeping previous ${KIT_DIR} files at ${installed.path}`);
	return stageRelease(CURRENT, PACKAGE.version, (path) => {
		for (const name of files) {
			const source = join(ROOT, name);
			if (!entry(source)?.isFile())
				throw new Error(`Missing installer file: ${source}`);
			const target = join(path, name);
			mkdirSync(dirname(target), { recursive: true });
			copyFileSync(source, target);
		}
	});
}

// Point at a complete, tested release in a single rename. Retain the prior
// target as a backup, including any changes the user made there.
export function activate(link: string, release: Release): () => void {
	const previous = entry(link) ? readlinkSync(link) : undefined;
	function pointTo(name: string) {
		const temporary = join(release.path, ".activate");
		symlinkSync(name, temporary);
		renameSync(temporary, link);
	}
	pointTo(basename(release.path));
	return () => (previous ? pointTo(previous) : rmSync(link));
}
