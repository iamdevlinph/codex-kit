import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { KIT_DIR } from "../../package.js";

export const SHARED_ROOT = join(
	homedir(),
	".local",
	"share",
	"iamdevlinph",
	"kits",
);
export const SHARED_BIN = join(SHARED_ROOT, "bin");
export const LAUNCHER = join(SHARED_BIN, KIT_DIR);
export const CURRENT = join(SHARED_ROOT, KIT_DIR);
export const RUNTIME = join(SHARED_ROOT, "runtime");
export const NODE = join(RUNTIME, "node");
export const CLI_FILE = join("bin", `${KIT_DIR}.js`);
export const shellQuote = (value: string) =>
	`'${value.replaceAll("'", `'"'"'`)}'`;
export const entry = (file: string) =>
	lstatSync(file, { throwIfNoEntry: false });
