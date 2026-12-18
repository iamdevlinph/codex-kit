import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, statSync } from "node:fs";
import {
	basename,
	delimiter,
	dirname,
	isAbsolute,
	join,
	resolve,
} from "node:path";
import { isRecord } from "../files.js";

const QUERY_TIMEOUT_MS = 1500;
const PONYTAIL_ID = "ponytail@ponytail";
const PROJECT_MARKERS = [
	".git",
	".codegraph",
	"package.json",
	"Cargo.toml",
	"pyproject.toml",
	"go.mod",
];

export interface ToolScope {
	codexHome: string;
	cwd: string;
}

interface Diagnostic {
	label: string;
	status: "ready" | "missing" | "disabled" | "uninitialized" | "unknown";
	detail: string;
	action?: string;
}

function queryCodex(scope: ToolScope, args: string[]): unknown {
	// Only query local inventories; never launch installed tools or contact a marketplace.
	const windows = process.platform === "win32";
	const systemRoot = process.env.SystemRoot;
	if (windows && (!systemRoot || !isAbsolute(systemRoot))) return undefined;
	const command =
		windows && systemRoot ? join(systemRoot, "System32", "cmd.exe") : "codex";
	// Never resolve a command via a relative PATH entry in the current project.
	const path = (process.env.PATH ?? "")
		.split(delimiter)
		.filter(isAbsolute)
		.join(delimiter);
	if (!path) return undefined;
	const commandArgs =
		process.platform === "win32"
			? ["/d", "/s", "/c", `codex ${args.join(" ")}`]
			: args;
	try {
		const result = spawnSync(command, commandArgs, {
			cwd: scope.cwd,
			env: {
				...process.env,
				PATH: path,
				CODEX_HOME: scope.codexHome,
				NoDefaultCurrentDirectoryInExePath: "1",
			},
			encoding: "utf8",
			timeout: QUERY_TIMEOUT_MS,
			windowsHide: true,
			maxBuffer: 1024 * 1024,
		});
		if (result.status === 0) return JSON.parse(result.stdout);
	} catch {
		// An unavailable or incompatible Codex CLI is not evidence of a missing tool.
	}
	return undefined;
}

function executable(file: string): boolean {
	try {
		accessSync(
			file,
			process.platform === "win32" ? constants.F_OK : constants.X_OK,
		);
		return statSync(file).isFile();
	} catch {
		return false;
	}
}

function ancestors(cwd: string): string[] {
	let current = resolve(cwd);
	const paths = [current];
	while (dirname(current) !== current) {
		if (existsSync(join(current, ".git"))) break;
		current = dirname(current);
		paths.push(current);
	}
	return paths;
}

function codegraphAvailable(paths: string[], mcp: unknown): boolean {
	const transport = isRecord(mcp) ? mcp.transport : undefined;
	const command = isRecord(transport) ? transport.command : undefined;
	if (
		typeof command === "string" &&
		isAbsolute(command) &&
		/^codegraph(?:\.exe|\.cmd|\.bat)?$/i.test(basename(command)) &&
		executable(command)
	)
		return true;
	const directories = [
		...(process.env.PATH ?? "").split(delimiter).filter(isAbsolute),
		...paths.map((path) => join(path, "node_modules", ".bin")),
	];
	const names =
		process.platform === "win32"
			? ["codegraph.exe", "codegraph.cmd", "codegraph.bat", "codegraph"]
			: ["codegraph"];
	return directories.some((dir) =>
		names.some((name) => executable(join(dir, name))),
	);
}

export function recommendedTools(scope: ToolScope): Diagnostic[] {
	const paths = ancestors(scope.cwd);
	const mcpList = queryCodex(scope, [
		"mcp",
		"list",
		"--json",
		"--disable",
		"remote_plugin",
	]);
	const pluginList = queryCodex(scope, [
		"plugin",
		"list",
		"--json",
		"--disable",
		"remote_plugin",
	]);
	const mcp = Array.isArray(mcpList)
		? mcpList.find(
				(item: unknown) => isRecord(item) && item.name === "codegraph",
			)
		: undefined;
	const cli = codegraphAvailable(paths, mcp);
	const diagnostics: Diagnostic[] = [
		cli
			? { label: "CodeGraph CLI", status: "ready", detail: "Installed" }
			: {
					label: "CodeGraph CLI",
					status: "missing",
					detail: "Not found on PATH or in the project",
					action: "npm install -g @colbymchenry/codegraph",
				},
	];
	diagnostics.push(
		!Array.isArray(mcpList)
			? {
					label: "CodeGraph MCP",
					status: "unknown",
					detail: "Could not verify Codex MCP configuration",
				}
			: !isRecord(mcp)
				? {
						label: "CodeGraph MCP",
						status: "missing",
						detail: "Not configured",
						action: "codegraph install",
					}
				: mcp.enabled === false
					? {
							label: "CodeGraph MCP",
							status: "disabled",
							detail: "Disabled",
							action: "Enable the codegraph MCP server in Codex configuration",
						}
					: { label: "CodeGraph MCP", status: "ready", detail: "Configured" },
	);
	// Prefer an existing ancestor index; otherwise choose the nearest repository
	// boundary, or a recognized standalone project when no Git root exists.
	const root =
		paths.find((path) => existsSync(join(path, ".codegraph"))) ??
		paths.find((path) => existsSync(join(path, ".git"))) ??
		paths.find((path) =>
			PROJECT_MARKERS.some((marker) => existsSync(join(path, marker))),
		);
	if (root && cli) {
		const index = join(root, ".codegraph", "codegraph.db");
		let indexed = false;
		try {
			indexed = statSync(index).isFile() && statSync(index).size > 0;
		} catch {}
		diagnostics.push(
			indexed
				? {
						label: "CodeGraph project index",
						status: "ready",
						detail: "Present",
					}
				: {
						label: "CodeGraph project index",
						status: "uninitialized",
						detail: "Current project is not indexed",
						action: "codegraph init (from the project root)",
					},
		);
	}
	const plugins =
		isRecord(pluginList) && Array.isArray(pluginList.installed)
			? pluginList.installed
			: undefined;
	const ponytail = plugins?.find(
		(item: unknown) =>
			isRecord(item) &&
			item.pluginId === PONYTAIL_ID &&
			item.installed !== false,
	);
	diagnostics.push(
		!plugins
			? {
					label: "Ponytail",
					status: "unknown",
					detail: "Could not verify Codex plugins",
				}
			: !isRecord(ponytail)
				? {
						label: "Ponytail",
						status: "missing",
						detail: "Not installed",
						action:
							"codex plugin marketplace add DietrichGebert/ponytail\ncodex plugin add ponytail@ponytail\nReview and trust Ponytail’s hooks in /hooks",
					}
				: ponytail.enabled === false
					? {
							label: "Ponytail",
							status: "disabled",
							detail: "Disabled",
							action: "Enable Ponytail in the Codex plugin browser",
						}
					: {
							label: "Ponytail",
							status: "ready",
							detail: "Installed and enabled (hook trust: check /hooks)",
						},
	);
	return diagnostics;
}

export function toolReminder(diagnostics: Diagnostic[]): string {
	const issues = diagnostics.filter(
		({ status }) => status !== "ready" && status !== "unknown",
	);
	if (!issues.length) return "";
	return [
		"Codex Kit — Recommended tools",
		...issues.map(
			({ label, detail, status, action }) =>
				`${label} — ${detail}${status === "uninitialized" && action ? `. Run ${action}.` : ""}`,
		),
		"Run codex-kit global doctor for setup instructions.",
	].join("\n");
}

export function formatToolDiagnostics(
	diagnostics: Diagnostic[],
	detailed = false,
): string {
	return [
		"Recommended tools:",
		...diagnostics.flatMap(({ label, detail, action }) => [
			`  ${label}: ${detail}`,
			...(detailed && action
				? action.split("\n").map((line) => `    ${line}`)
				: []),
		]),
	].join("\n");
}
