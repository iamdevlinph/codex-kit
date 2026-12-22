import {
	assert,
	join,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	run,
	test,
	tmpdir,
	writeFileSync,
} from "../test-support/cli.js";

test("a direct v1.6.1 upgrade replaces old defaults and retains an explicit Sol 6.2 selection", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-161-"));
	try {
		const args = ["global", "install", "--codex-home", home];
		run([...args, "--mode", "managed", "--reasoning-effort", "low"]);
		const stateFile = join(home, ".codex-kit-state.json");
		const state = JSON.parse(readFileSync(stateFile, "utf8"));
		state.version = "1.6.1";
		delete state.mode;
		delete state.config.explicit;
		writeFileSync(stateFile, JSON.stringify(state));
		run(args);
		const config = readFileSync(join(home, "config.toml"), "utf8");
		assert.match(config, /^model = "gpt-6\.2-sol"$/m);
		assert.match(config, /^model_reasoning_effort = "medium"$/m);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("global configure uses Native defaults without installing a mode or replacing unrelated config", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-configure-"));
	const home = join(root, ".codex");
	try {
		mkdirSync(home);
		const config = join(home, "config.toml");
		const original =
			'model = "gpt-5.6-luna"\nplan_mode_reasoning_effort = "low"\nservice_tier = "default"\n\n[projects."/tmp/example"]\ntrust_level = "trusted"\n';
		writeFileSync(config, original);
		run(["global", "configure", "--codex-home", home]);
		const configured = readFileSync(config, "utf8");
		assert.match(configured, /model = "gpt-6\.3-astra"/);
		assert.match(configured, /model_reasoning_effort = "medium"/);
		assert.match(configured, /plan_mode_reasoning_effort = "low"/);
		assert.match(configured, /service_tier = "default"/);
		assert.match(configured, /trust_level = "trusted"/);
		const state = JSON.parse(
			readFileSync(join(home, ".codex-kit-state.json"), "utf8"),
		);
		assert.equal(state.mode, undefined);

		run([
			"global",
			"configure",
			"--codex-home",
			home,
			"--force",
			"--reasoning-effort",
			"low",
			"--plan-reasoning-effort",
			"medium",
		]);
		const customized = readFileSync(config, "utf8");
		assert.match(customized, /model_reasoning_effort = "low"/);
		assert.match(customized, /plan_mode_reasoning_effort = "medium"/);

		run(["global", "uninstall", "--codex-home", home]);
		assert.equal(readFileSync(config, "utf8"), original);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("switching modes preserves preconfigured settings and explicit overrides, even when equal to defaults", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-config-switch-"));
	try {
		const config = join(home, "config.toml");
		const original =
			'model = "team-model"\nplan_mode_reasoning_effort = "high" # local\n';
		writeFileSync(config, original);
		const install = ["global", "install", "--codex-home", home];
		run([...install, "--mode", "managed", "--reasoning-effort", "high"]);
		assert.ok(readFileSync(config, "utf8").endsWith(original));
		run([
			"global",
			"configure",
			"--codex-home",
			home,
			"--model",
			"gpt-6.2-sol",
		]);
		run([...install, "--mode", "native"]);
		const updated = readFileSync(config, "utf8");
		assert.match(updated, /^model = "gpt-6\.2-sol"$/m);
		assert.match(updated, /^model_reasoning_effort = "high"$/m);
		assert.match(updated, /plan_mode_reasoning_effort = "high" # local/);
		run(["global", "uninstall", "--codex-home", home]);
		assert.equal(readFileSync(config, "utf8"), original);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("a hand-edited effort survives mode changes and uninstall while untouched kit defaults follow the mode", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-config-edit-"));
	try {
		const config = join(home, "config.toml");
		const install = ["global", "install", "--codex-home", home];
		run(install);
		const edited = 'model_reasoning_effort = "high" # local';
		writeFileSync(
			config,
			readFileSync(config, "utf8").replace(
				'model_reasoning_effort = "medium"',
				edited,
			),
		);
		const switched = run([...install, "--mode", "managed"]);
		assert.match(switched.stderr, /preserved modified config/);
		assert.match(readFileSync(config, "utf8"), /^model = "gpt-6\.2-sol"$/m);
		assert.ok(readFileSync(config, "utf8").includes(edited));
		run(["global", "uninstall", "--codex-home", home]);
		assert.equal(readFileSync(config, "utf8").trim(), edited);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("global configure leaves v1 assets at their installed version and migration keeps earlier model customizations", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-config-legacy-"));
	try {
		const install = ["global", "install", "--codex-home", home];
		run([...install, "--mode", "managed", "--reasoning-effort", "high"]);
		const stateFile = join(home, ".codex-kit-state.json");
		const legacy = JSON.parse(readFileSync(stateFile, "utf8"));
		legacy.version = "1.7.0";
		delete legacy.mode;
		delete legacy.config.explicit;
		writeFileSync(stateFile, JSON.stringify(legacy));
		run([
			"global",
			"configure",
			"--codex-home",
			home,
			"--plan-reasoning-effort",
			"medium",
		]);
		const state = JSON.parse(readFileSync(stateFile, "utf8"));
		assert.equal(state.version, "1.7.0");
		assert.equal(state.mode, undefined);
		run([...install, "--mode", "native"]);
		const config = readFileSync(join(home, "config.toml"), "utf8");
		assert.match(config, /^model = "gpt-6\.3-astra"$/m);
		assert.match(config, /^model_reasoning_effort = "high"$/m);
		assert.match(config, /^plan_mode_reasoning_effort = "medium"$/m);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
