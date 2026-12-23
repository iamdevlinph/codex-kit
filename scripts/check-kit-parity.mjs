import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const codex = fileURLToPath(new URL("../", import.meta.url));
const claude = resolve(process.argv[2] ?? join(codex, "..", "claude-kit"));
const file = (dir, name) => readFileSync(join(dir, name), "utf8");
const template = file(codex, "TEMPLATE_AGENTS.md");
const kits = [
	{ dir: codex, name: "codex-kit", latest: "CODEX_KIT_LATEST_VERSION" },
	{ dir: claude, name: "claude-kit", latest: "CLAUDE_KIT_LATEST_VERSION" },
];
for (const kit of kits) {
	for (const source of ["TEMPLATE_AGENTS.md", "assets/TEMPLATE_AGENTS.md"])
		assert.ok(
			file(kit.dir, source) === template,
			`Template drift in ${kit.name}/${source}. Sync the shared template and build both kits.`,
		);
}

function run(kit, cwd, ...args) {
	const pkg = JSON.parse(file(kit.dir, "package.json"));
	assert.equal(pkg.name, `@iamdevlinph/${kit.name}`);
	return execFileSync(
		process.execPath,
		[join(kit.dir, "bin", `${kit.name}.js`), ...args],
		{
			cwd,
			encoding: "utf8",
			env: {
				...process.env,
				[kit.latest]: pkg.version,
				CODEX_HOME: join(root, "codex-home"),
				CLAUDE_CONFIG_DIR: join(root, "claude-home"),
			},
		},
	);
}

const root = mkdtempSync(join(tmpdir(), "kit-parity-"));
try {
	for (const order of [kits, [...kits].reverse()]) {
		const project = join(root, order[0].name);
		const fixture = join(
			codex,
			"src/test-fixtures/context-optimization/monolithic/expected",
		);
		cpSync(fixture, project, { recursive: true });
		for (const kit of order) {
			run(kit, project, "project", "sync");
			assert.match(
				run(kit, project, "project", "status"),
				/Status: reconciliation required/,
			);
			assert.equal(file(project, "TEMPLATE_AGENTS.md"), template);
			for (const path of [
				"AGENTS.md",
				"PLANS.md",
				"docs/ui.md",
				"plans/payments.md",
			])
				assert.equal(file(project, path), file(fixture, path));
			// Synthetic fixture only. Exercise the separate bookkeeping of each CLI.
			run(kit, project, "project", "mark-applied");
		}
		for (const kit of order) {
			assert.match(
				run(kit, project, "project", "status"),
				/Status: up to date/,
			);
			run(kit, project, "project", "sync");
			assert.match(
				run(kit, project, "project", "status"),
				/Status: up to date/,
			);
		}
		console.log(
			`Shared project passed: ${order.map((kit) => kit.name).join(" then ")}`,
		);
	}
} finally {
	rmSync(root, { recursive: true, force: true });
}
