import { join } from "node:path";
import { read, sha256 } from "../files.js";
import { CURRENT } from "../global/shared/paths.js";
import { currentRelease } from "../global/shared/releases.js";
import { PACKAGE, TEMPLATE_FILE } from "../package.js";
import { compareVersions, isVersion } from "../version.js";

export interface TemplateReference {
	version: string;
	hash: string;
}

export const isTemplateHash = (value: unknown): value is string =>
	typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

// An older package-manager copy can still be invoked explicitly. Read the
// installed template without letting a status lookup change anyone's state.
export function sharedTemplate(): TemplateReference {
	const installed =
		process.platform === "win32" ? undefined : currentRelease(CURRENT);
	if (installed && compareVersions(installed.version, PACKAGE.version) > 0)
		return {
			version: installed.version,
			hash: sha256(read(join(installed.path, "assets", "TEMPLATE_AGENTS.md"))),
		};
	return { version: PACKAGE.version, hash: sha256(read(TEMPLATE_FILE)) };
}

export function templateUpdateAvailable(
	reference: TemplateReference,
	version: string | undefined,
	hash: string | null,
): boolean {
	// A checkout may have been synced on a different machine with a newer kit.
	if (
		isTemplateHash(hash) &&
		isVersion(version) &&
		compareVersions(version, reference.version) > 0
	)
		return false;
	return reference.hash !== hash;
}
