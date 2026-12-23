import {
	assert,
	CLI,
	join,
	mkdtempSync,
	readdirSync,
	rmSync,
	run,
	spawnSync,
	test,
	tmpdir,
} from "../test-support/cli.js";

test("invalid or misplaced --mode fails before touching the Codex home", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-invalid-"));
	try {
		for (const args of [
			["install", "--mode"],
			["install", "--mode", "auto"],
			["configure", "--mode", "native"],
		]) {
			const result = spawnSync(process.execPath, [CLI, "global", ...args], {
				env: { ...process.env, CODEX_HOME: home },
				encoding: "utf8",
			});
			assert.notEqual(result.status, 0);
			assert.match(result.stderr, /--mode/);
		}
		assert.deepEqual(readdirSync(home), []);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("help describes every command", () => {
	const help = run(["--help"]).stdout;
	for (const command of [
		"global install",
		"global configure",
		"global list",
		"global doctor",
		"global projects",
		"global projects remove",
		"global uninstall",
		"project init",
		"project sync",
		"project audit",
		"project status",
		"project mark-applied",
		"project register",
		"version check",
		"-h, --help",
		"-v, --version",
	]) {
		assert.match(help, new RegExp(command.replaceAll("-", "\\-")));
	}
	assert.match(
		help,
		/Refresh the template after checking the latest npm release/,
	);
	assert.match(
		help,
		/npm access is required; stale or unverifiable builds fail before writes/,
	);
	assert.match(help, /Restore managed config values/);
	assert.match(help, /Options by command:/);
	assert.match(help, /global install\n\s+--codex-home PATH[^\n]+\n\s+--force/);
	assert.match(
		help,
		/global list, global projects, global projects remove, global uninstall\n\s+--codex-home PATH/,
	);
	assert.match(help, /project init, project sync\n\s+--cwd PATH/);
	assert.match(
		help,
		/project audit, project status, project mark-applied\n\s+--cwd PATH/,
	);
	assert.match(
		help,
		/project register\n\s+--cwd PATH[^\n]+\n\s+--codex-home PATH/,
	);
	assert.doesNotMatch(
		help,
		/project init, project sync\n\s+--cwd PATH[^\n]+\n\s+--force/,
	);
	assert.match(
		help,
		/--orchestrator MODEL\s+Set the root\/orchestrator model \(Native: gpt-6\.3-astra, Managed: gpt-6\.2-sol\)/,
	);
	assert.match(help, /--mode native\|managed\s+Native \(default\)/);
	assert.match(
		help,
		/--reasoning-effort LEVEL\s+Set normal reasoning effort \(default: medium\)/,
	);
	assert.match(
		help,
		/--plan-reasoning-effort LEVEL\s+Set root Plan mode effort \(Native: medium, Managed: low\)/,
	);
	assert.match(
		help,
		/codex-kit global configure --reasoning-effort medium --plan-reasoning-effort low/,
	);
	assert.match(help, /codex-kit project sync --cwd \/path\/to\/project/);
});

test("short help and version flags match their long forms", () => {
	assert.equal(run(["-h"]).stdout, run(["--help"]).stdout);
	assert.equal(run(["-v"]).stdout, run(["--version"]).stdout);
	assert.equal(run(["-h", "-v"]).stdout, run(["--version"]).stdout);
});
