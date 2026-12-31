import { withFileRollback } from "../file-rollback.js";
import {
	assert,
	existsSync,
	join,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmSync,
	run,
	symlinkSync,
	test,
	tmpdir,
	writeFileSync,
} from "../test-support/cli.js";
import {
	disableAgents,
	planAgentBackups,
	restoreDisabledAgents,
} from "./disabled-agents.js";

const planner =
	'name = "planner"\nmodel = "gpt-5.6-sol"\nmodel_reasoning_effort = "high"\n';

test("a rollback conflict during disable or restore keeps both agent files", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-move-"));
	try {
		const active = join(home, "agents", "planner.toml");
		mkdirSync(join(home, "agents"));
		writeFileSync(active, planner);
		const planned = planAgentBackups(home);
		const batch = planned[0]?.batch;
		assert.ok(batch);
		const dir = join(home, "codex-kit", "disabled-agents", batch);
		const saved = join(dir, "planner.toml");
		assert.throws(
			() =>
				withFileRollback(() => {
					disableAgents(home, planned);
					writeFileSync(active, "newer agent");
					throw new Error("interrupted install");
				}),
			/interrupted install/,
		);
		assert.equal(readFileSync(active, "utf8"), "newer agent");
		assert.equal(readFileSync(saved, "utf8"), planner);
		rmSync(active);
		assert.throws(
			() =>
				withFileRollback(() => {
					restoreDisabledAgents(home, planned);
					mkdirSync(dir, { recursive: true });
					writeFileSync(saved, "newer backup");
					throw new Error("interrupted restore");
				}),
			/interrupted restore/,
		);
		assert.equal(readFileSync(saved, "utf8"), "newer backup");
		assert.equal(readFileSync(active, "utf8"), planner);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("Native preserves a linked Kit role even if the target matches the installed bytes", () => {
	if (process.platform === "win32") return;
	const home = mkdtempSync(join(tmpdir(), "codex-kit-replaced-link-"));
	const env = { CODEX_HOME: home };
	try {
		const file = join(home, "agents", "planner.toml");
		const linked = join(home, "linked.toml");
		mkdirSync(join(home, "agents"));
		writeFileSync(file, planner);
		run(["global", "install", "--mode", "managed", "--force"], { env });
		renameSync(file, linked);
		const original = readFileSync(linked);
		symlinkSync(linked, file);
		run(["global", "install", "--mode", "native"], { env });
		assert.deepEqual(readFileSync(linked), original);
		run(["global", "uninstall"], { env });
		assert.equal(readlinkSync(file), linked);
		assert.deepEqual(readFileSync(file), original);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("Managed restores a dangling planner link without writing into its target", () => {
	if (process.platform === "win32") return;
	const home = mkdtempSync(join(tmpdir(), "codex-kit-linked-"));
	const env = { CODEX_HOME: home };
	try {
		mkdirSync(join(home, "agents"));
		const file = join(home, "agents", "planner.toml");
		const link = "../local-planner.toml";
		symlinkSync(link, file);
		run(["global", "install"], { env });
		assert.deepEqual(readdirSync(join(home, "agents")), []);
		run(["global", "install", "--mode", "managed"], { env });
		assert.equal(readlinkSync(file), link);
		assert.equal(existsSync(join(home, "local-planner.toml")), false);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("a newly disabled revision restores first and leaves the older one recoverable", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-revisions-"));
	const env = { CODEX_HOME: home };
	const file = join(home, "agents", "custom.toml");
	try {
		mkdirSync(join(home, "agents"));
		writeFileSync(file, "# first");
		run(["global", "install"], { env });
		writeFileSync(file, "# second");
		run(["global", "install"], { env });
		const restore = run(["global", "install", "--mode", "managed"], { env });
		assert.match(restore.stderr, /custom\.toml/);
		assert.equal(readFileSync(file, "utf8"), "# second");
		assert.deepEqual(
			backupContents(join(home, "codex-kit", "disabled-agents")),
			["# first"],
		);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

function backupContents(directory: string) {
	return readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"));
}

test("plain install on v2.0.0 Native disables the leftover global planner and Managed restores it", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-existing-native-"));
	const home = join(root, "home");
	const project = join(root, "project");
	const projectAgents = join(project, ".codex", "agents");
	const globalAgents = join(home, "agents");
	const backups = join(home, "codex-kit", "disabled-agents");
	const cli = (...args: string[]) =>
		run(["global", ...args], {
			cwd: project,
			env: { CODEX_HOME: home, PATH: "" },
		});
	try {
		mkdirSync(projectAgents, { recursive: true });
		cli("install");
		const stateFile = join(home, ".codex-kit-state.json");
		const state = JSON.parse(readFileSync(stateFile, "utf8"));
		state.version = "2.0.0";
		writeFileSync(stateFile, JSON.stringify(state));
		mkdirSync(globalAgents, { recursive: true });
		const active = join(globalAgents, "planner.toml");
		const local = join(projectAgents, "planner.toml");
		const unrelated = join(globalAgents, "personal.toml.disabled");
		writeFileSync(active, planner);
		writeFileSync(local, "# project planner\n");
		writeFileSync(unrelated, "# manually disabled\n");

		const upgrade = cli("install");
		const notice = upgrade.stdout + upgrade.stderr;
		assert.match(notice, /planner\.toml/);
		assert.ok(notice.includes(backups));
		assert.equal(existsSync(active), false);
		assert.equal(readFileSync(local, "utf8"), "# project planner\n");
		assert.equal(readFileSync(unrelated, "utf8"), "# manually disabled\n");
		cli("install");
		assert.deepEqual(
			backupContents(backups).filter((contents) => contents === planner),
			[planner],
		);
		const list = cli("list").stdout;
		assert.match(list, /Custom agents:\s+\(none\)/);
		for (const output of [list, cli("doctor").stdout]) {
			assert.match(output, /Mode: Native/);
			assert.match(output, /planner\.toml/);
		}
		cli("install", "--mode", "managed");
		assert.equal(readFileSync(active, "utf8"), planner);
		cli("uninstall");
		assert.equal(readFileSync(active, "utf8"), planner);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("uninstall keeps a new file at the original path and identifies the retained backup", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-restore-conflict-"));
	const env = { CODEX_HOME: home };
	const active = join(home, "agents", "planner.toml");
	const backups = join(home, "codex-kit", "disabled-agents");
	try {
		mkdirSync(join(home, "agents"));
		writeFileSync(active, planner);
		run(["global", "install"], { env });
		assert.equal(existsSync(active), false);
		mkdirSync(join(home, "agents"), { recursive: true });
		writeFileSync(active, "# newer planner\n");
		const restore = run(["global", "uninstall"], { env });
		assert.equal(readFileSync(active, "utf8"), "# newer planner\n");
		assert.ok(backupContents(backups).includes(planner));
		assert.match(restore.stderr, /planner\.toml/);
		assert.ok(restore.stderr.includes(backups));
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
