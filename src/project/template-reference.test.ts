import { sha256 } from "../files.js";
import { KIT_DIR, PACKAGE, TEMPLATE_FILE } from "../package.js";
import {
	assert,
	CLI,
	copyFileSync,
	join,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	run,
	spawnSync,
	test,
	tmpdir,
	writeFileSync,
} from "../test-support/cli.js";

test.skipIf(process.platform === "win32")(
	"separate Node installations share one project status across CLI upgrades",
	() => {
		const root = mkdtempSync(join(tmpdir(), "codex-kit-versions-"));
		const home = join(root, "home");
		const project = join(root, "sample");
		const older = join(root, "older");
		const bin = join(older, "bin", "codex-kit.js");
		const env = { CODEX_HOME: home, HOME: root };
		const fromOlder = (...args: string[]) => {
			const result = spawnSync(process.execPath, [bin, ...args], {
				cwd: project,
				env: { ...process.env, ...env, CODEX_KIT_LATEST_VERSION: "0.0.1" },
				encoding: "utf8",
			});
			assert.equal(result.status, 0, result.stderr);
			return result.stdout;
		};
		const projects = () => run(["global", "projects"], { env }).stdout;
		try {
			mkdirSync(project);
			mkdirSync(join(older, "bin"), { recursive: true });
			copyFileSync(CLI, bin);
			mkdirSync(join(older, "assets"));
			writeFileSync(
				join(older, "package.json"),
				JSON.stringify({ ...PACKAGE, version: "0.0.1" }),
			);
			writeFileSync(
				join(older, "assets", "TEMPLATE_AGENTS.md"),
				"Previous template\n",
			);

			fromOlder("project", "sync");
			fromOlder("project", "mark-applied");
			assert.match(fromOlder("global", "projects"), /sample\s+✅ Up to date/);
			run(["global", "install"], { env });
			const upgrade = projects();
			assert.match(upgrade, /sample\s+⚠️ Update available/);
			assert.equal(fromOlder("global", "projects"), upgrade);

			run(["project", "sync"], {
				cwd: project,
				env: { ...env, CODEX_KIT_LATEST_VERSION: PACKAGE.version },
			});
			assert.match(
				fromOlder("project", "status"),
				/Status: reconciliation required/,
			);
			assert.match(
				fromOlder("global", "projects"),
				/sample\s+⚠️ Reconciliation required/,
			);
			fromOlder("project", "mark-applied");
			const state = join(project, ".codex-kit-state.json");
			const applied = readFileSync(state, "utf8");
			const current = projects();
			assert.match(current, /sample\s+✅ Up to date/);
			assert.equal(fromOlder("global", "projects"), current);
			assert.match(fromOlder("project", "status"), /Status: up to date/);
			writeFileSync(join(project, "TEMPLATE_AGENTS.md"), "Local edits\n");
			assert.match(
				fromOlder("global", "projects"),
				/sample\s+⚠️ Local template changed/,
			);
			assert.equal(readFileSync(state, "utf8"), applied);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	},
);

test("path-only registrations retain their recorded status without a sync or reinstall", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-legacy-"));
	const home = join(root, "legacy");
	const records = join(home, KIT_DIR, "projects");
	const otherHome = join(root, "other");
	const template = readFileSync(TEMPLATE_FILE);
	const newer = `${Number.parseInt(PACKAGE.version, 10) + 1}.0.0`;
	try {
		mkdirSync(records, { recursive: true });
		for (const [name, content, version] of [
			["existing", template, "0.0.1"],
			["edited", "Older template\n", "0.0.1"],
			["shared", "Older template\n", "0.0.1"],
			["imported", "Template from a newer machine\n", newer],
		] as const) {
			const path = join(root, name);
			mkdirSync(path);
			writeFileSync(join(records, `${name}.json`), JSON.stringify({ path }));
			writeFileSync(join(path, "AGENTS.md"), "Keep these instructions.\n");
			writeFileSync(join(path, "TEMPLATE_AGENTS.md"), content);
			const hash = sha256(content);
			writeFileSync(
				join(path, ".codex-kit-state.json"),
				JSON.stringify({
					version: 1,
					template: {
						availableHash: hash,
						appliedHash: hash,
						availableVersion: version,
					},
				}),
			);
		}
		writeFileSync(join(root, "edited", "TEMPLATE_AGENTS.md"), "Local edits\n");
		writeFileSync(join(root, "shared", "TEMPLATE_AGENTS.md"), template);
		const list = () =>
			run(["global", "projects", "--codex-home", home], {
				env: { CODEX_HOME: otherHome, CODEX_KIT_LATEST_VERSION: "offline" },
			}).stdout;
		const statuses = list();
		assert.match(statuses, /existing\s+✅ Up to date/);
		assert.match(statuses, /edited\s+⚠️ Local template changed/);
		assert.match(statuses, /shared\s+⚠️ Update available/);
		assert.match(statuses, /imported\s+✅ Up to date/);
		assert.equal(list(), statuses);
		assert.deepEqual(readdirSync(records).sort(), [
			"edited.json",
			"existing.json",
			"imported.json",
			"shared.json",
		]);
		assert.deepEqual(readdirSync(root).sort(), [
			"edited",
			"existing",
			"imported",
			"legacy",
			"shared",
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("status ignores legacy template caches and preserves their contents", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-conflict-"));
	const home = join(root, "home");
	const env = { CODEX_HOME: home, CODEX_KIT_LATEST_VERSION: PACKAGE.version };
	const directory = join(home, KIT_DIR, "project-templates");
	const file = join(directory, `${PACKAGE.version}.sha256`);
	const conflict = sha256("Local development build");
	try {
		mkdirSync(directory, { recursive: true });
		writeFileSync(file, conflict);
		run(["project", "sync"], { cwd: root, env });
		const result = run(["global", "projects"], { env });
		assert.match(result.stdout, /⚠️ Reconciliation required/);
		assert.equal(result.stderr, "");
		assert.equal(readFileSync(file, "utf8"), conflict);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
