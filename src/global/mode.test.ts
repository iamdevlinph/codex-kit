import { PACKAGE } from "../package.js";
import {
	assert,
	CLI,
	cpSync,
	existsSync,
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

test("upgrading a copied home cannot change files in the original installation", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-copy-"));
	const home = join(root, "original");
	const copy = join(root, "copy");
	try {
		run(["global", "install", "--mode", "managed", "--codex-home", home]);
		cpSync(home, copy, { recursive: true });
		const attempt = spawnSync(
			process.execPath,
			[CLI, "global", "install", "--mode", "native", "--codex-home", copy],
			{ encoding: "utf8" },
		);
		assert.notEqual(attempt.status, 0);
		assert.match(attempt.stderr, /paths do not match this Codex home/);
		for (const path of [home, copy]) {
			assert.ok(existsSync(join(path, "agents", "planner.toml")));
			assert.match(
				readFileSync(join(path, "AGENTS.md"), "utf8"),
				/code-reviewer/,
			);
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("invalid hook arrays fail before the installer changes the home", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-hook-array-"));
	try {
		writeFileSync(join(home, "hooks.json"), "[]");
		const result = spawnSync(
			process.execPath,
			[CLI, "global", "install", "--codex-home", home],
			{ encoding: "utf8" },
		);
		assert.notEqual(result.status, 0);
		assert.match(result.stderr, /must contain a JSON object/);
		assert.deepEqual(readdirSync(home), ["hooks.json"]);
		assert.equal(readFileSync(join(home, "hooks.json"), "utf8"), "[]");
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("fresh installs use Native guidance without managed routing or roles", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-native-"));
	const env = { CODEX_HOME: home, PATH: "" };
	try {
		run(["global", "install"], { env });
		const guidance = readFileSync(join(home, "AGENTS.md"), "utf8");
		assert.match(guidance, /delegate independent tasks/i);
		assert.match(guidance, /independent review for high-risk changes/i);
		assert.match(guidance, /never delegate Git publishing/i);
		assert.doesNotMatch(guidance, /code-reviewer|implementer/);
		assert.equal(existsSync(join(home, "SUBAGENT_ROUTING.md")), false);
		const agents = join(home, "agents");
		if (existsSync(agents)) assert.deepEqual(readdirSync(agents), []);
		const { hooks } = JSON.parse(
			readFileSync(join(home, "hooks.json"), "utf8"),
		);
		assert.deepEqual(Object.keys(hooks), ["SessionStart"]);
		const list = run(["global", "list"], { env }).stdout;
		assert.match(list, /Mode: Native/);
		assert.match(list, /Orchestrator: gpt-6\.3-astra/);
		assert.match(list, /Plan mode reasoning effort: medium/);
		assert.match(list, /Reconciliation skill: installed/);
		assert.match(list, /Audit skill: installed/);
		assert.match(run(["global", "doctor"], { env }).stdout, /Mode: Native/);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("a mode change preserves edits inside the Kit block and leaves the active setup intact", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-guidance-"));
	try {
		const args = ["global", "install", "--codex-home", home];
		run(args);
		const guidance = join(home, "AGENTS.md");
		const edited = readFileSync(guidance, "utf8").replace(
			"# Subagent delegation",
			"# My custom instructions",
		);
		writeFileSync(guidance, edited);
		const attempt = spawnSync(
			process.execPath,
			[CLI, ...args, "--mode", "managed"],
			{ encoding: "utf8" },
		);
		assert.notEqual(attempt.status, 0);
		assert.match(attempt.stderr, /Preserved modified Codex Kit block/);
		assert.equal(readFileSync(guidance, "utf8"), edited);
		assert.equal(existsSync(join(home, "agents", "planner.toml")), false);
		assert.match(
			run(["global", "list", "--codex-home", home]).stdout,
			/Mode: Native/,
		);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("Native suspends custom, edited and formerly replaced agents until uninstall", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-switch-"));
	const env = { CODEX_HOME: home };
	const install = (...args: string[]) =>
		run(["global", "install", ...args], { env });
	const hooks = join(home, "hooks.json");
	const readHooks = () => JSON.parse(readFileSync(hooks, "utf8")).hooks;
	const local = [{ hooks: [{ type: "command", command: "local-hook" }] }];
	const guidance = join(home, "AGENTS.md");
	const planner = join(home, "agents", "planner.toml");
	const reviewer = join(home, "agents", "code-reviewer.toml");
	const custom = join(home, "agents", "personal.toml");
	const replaced = join(home, "agents", "implementer.toml");
	try {
		mkdirSync(join(home, "agents"));
		writeFileSync(custom, "# Personal agent\n");
		writeFileSync(replaced, "# Original implementer\n");
		writeFileSync(guidance, "# Personal guidance\n");
		writeFileSync(
			hooks,
			JSON.stringify({ hooks: { UserPromptSubmit: local } }),
		);
		install();
		assert.equal(existsSync(custom), false);
		assert.equal(existsSync(replaced), false);
		install("--mode", "managed", "--force");
		assert.equal(readFileSync(custom, "utf8"), "# Personal agent\n");
		assert.notEqual(readFileSync(replaced, "utf8"), "# Original implementer\n");
		install();
		assert.equal(readHooks().UserPromptSubmit.length, 2);
		assert.equal(readHooks().SubagentStart.length, 1);
		assert.equal(existsSync(reviewer), true);
		assert.match(readFileSync(guidance, "utf8"), /code-reviewer/);
		writeFileSync(planner, "# Customized planner\n");
		install("--mode", "native");
		assert.deepEqual(readHooks().UserPromptSubmit, local);
		assert.equal(readHooks().SessionStart.length, 1);
		assert.equal(readHooks().SubagentStart, undefined);
		assert.equal(existsSync(reviewer), false);
		for (const agent of [custom, planner, replaced])
			assert.equal(existsSync(agent), false);
		assert.equal(existsSync(join(home, "SUBAGENT_ROUTING.md")), false);
		assert.doesNotMatch(readFileSync(guidance, "utf8"), /code-reviewer/);
		run(["global", "uninstall"], { env });
		assert.deepEqual(readHooks(), { UserPromptSubmit: local });
		assert.equal(readFileSync(guidance, "utf8"), "# Personal guidance\n");
		assert.equal(readFileSync(custom, "utf8"), "# Personal agent\n");
		assert.equal(readFileSync(planner, "utf8"), "# Customized planner\n");
		assert.equal(readFileSync(replaced, "utf8"), "# Original implementer\n");
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

for (const mode of ["native", "managed"]) {
	test(`v1 upgrade announces the default once and persists ${mode}`, () => {
		const home = mkdtempSync(join(tmpdir(), "codex-kit-v1-"));
		const args = ["global", "install", "--codex-home", home];
		try {
			run([...args, "--mode", "managed"]);
			const file = join(home, ".codex-kit-state.json");
			const state = JSON.parse(readFileSync(file, "utf8"));
			delete state.mode;
			delete state.globalAgents.hash;
			delete state.config.explicit;
			state.version = "1.7.0";
			writeFileSync(file, JSON.stringify(state));
			const check = run(["version", "check", "--codex-home", home], {
				env: { CODEX_KIT_LATEST_VERSION: PACKAGE.version },
			});
			assert.match(check.stdout, /codex-kit global install/);
			const upgraded = run(
				mode === "native" ? args : [...args, "--mode", "managed"],
			);
			assert.match(
				upgraded.stdout + upgraded.stderr,
				/Native is now the default/,
			);
			const repeated = run(args);
			assert.doesNotMatch(
				repeated.stdout + repeated.stderr,
				/Native is now the default/,
			);
			assert.equal(JSON.parse(readFileSync(file, "utf8")).mode, mode);
			assert.equal(
				existsSync(join(home, "agents", "planner.toml")),
				mode === "managed",
			);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
}
