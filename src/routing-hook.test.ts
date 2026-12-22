import {
	assert,
	join,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	run,
	runRoutingHook,
	spawnSync,
	test,
	tmpdir,
	writeFileSync,
} from "./test-support/cli.js";

test("routing hook injects semantic policy and briefs subagents", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-routing-hook-"));
	const home = join(root, ".codex");
	try {
		run(["global", "install", "--mode", "managed", "--codex-home", home]);
		run(["global", "configure", "--codex-home", home]);

		const promptOutput = runRoutingHook(home, {
			hook_event_name: "UserPromptSubmit",
			model: "gpt-6.2-sol",
			permission_mode: "default",
			prompt: "Implement the plan.",
		});
		assert.match(promptOutput, /classify the work using this file/i);
		assert.match(
			promptOutput,
			/formally in Plan mode[\s\S]*route substantive repository analysis and[\s\S]*implementation planning to `planner`/,
		);
		assert.match(promptOutput, /ordinary "make a plan" prompts retain/);
		assert.match(
			promptOutput,
			/When the user selects \*\*Implement Plan\*\*[\s\S]*root owns/,
		);
		assert.match(
			promptOutput,
			/implementation subagents require\s+an explicit user request/,
		);
		assert.match(
			promptOutput,
			/quick-implementer.*explicit manual delegation/s,
		);
		assert.match(promptOutput, /code-reviewer/);
		assert.match(promptOutput, /UI\/style preflight/);
		assert.match(promptOutput, /closest same-purpose shipped features/);
		assert.match(promptOutput, /whether to keep, update, or override/);
		assert.match(promptOutput, /rendered comparison unavailable/);
		assert.match(
			promptOutput,
			/Every new or materially changed feature follows this mandatory workflow/,
		);
		assert.match(promptOutput, /map each responsibility to its final file/);
		assert.match(
			promptOutput,
			/Every\s+completed feature receives automatic structural review/,
		);
		assert.match(
			promptOutput,
			/Pages, routes, controllers, commands, and\s+entrypoints contain composition and orchestration only/,
		);
		assert.match(
			promptOutput,
			/Avoid generic `utils`, `helpers`, or `components` dumping grounds/,
		);
		assert.doesNotMatch(promptOutput, /\b300\b/);
		assert.match(
			promptOutput,
			/Agent definitions, not this policy, determine each role's model/,
		);

		assert.equal(
			runRoutingHook(home, {
				hook_event_name: "PreToolUse",
				tool_name: "apply_patch",
				tool_input: { command: "*** Begin Patch" },
			}),
			"",
		);

		const started = JSON.parse(
			runRoutingHook(home, {
				hook_event_name: "SubagentStart",
				session_id: "worker-session",
				turn_id: "worker-turn",
				agent_id: "worker-1",
				agent_type: "quick-implementer",
			}),
		) as { hookSpecificOutput: { additionalContext: string } };
		assert.match(
			started.hookSpecificOutput.additionalContext,
			/without further delegation/,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("switching to Native preserves other hooks and ignores stale routing", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-native-hook-"));
	try {
		const hooksFile = join(home, "hooks.json");
		const custom = [{ hooks: [{ type: "command", command: "my-hook" }] }];
		writeFileSync(
			hooksFile,
			JSON.stringify({ hooks: { UserPromptSubmit: custom } }),
		);
		run(["global", "install", "--mode", "managed", "--codex-home", home]);
		run(["global", "install", "--mode", "native", "--codex-home", home]);
		const { hooks } = JSON.parse(readFileSync(hooksFile, "utf8"));
		assert.equal(hooks.SessionStart.length, 1);
		assert.deepEqual(hooks.UserPromptSubmit, custom);
		assert.equal(hooks.SubagentStart, undefined);

		writeFileSync(join(home, "SUBAGENT_ROUTING.md"), "stale routing policy");
		for (const event of ["UserPromptSubmit", "SubagentStart"]) {
			assert.equal(runRoutingHook(home, { hook_event_name: event }), "");
		}
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

function upgradeFromV1(home: string): void {
	const install = ["global", "install", "--codex-home", home];
	run([...install, "--mode", "managed"]);
	const file = join(home, ".codex-kit-state.json");
	const state = JSON.parse(readFileSync(file, "utf8"));
	delete state.mode;
	state.version = "1.7.0";
	writeFileSync(file, JSON.stringify(state));
	run(install);
}

function session(home: string, source: string): string {
	const result = spawnSync(
		process.execPath,
		[join(home, "codex-kit", "routing-hook.js")],
		{
			cwd: home,
			env: { ...process.env, PATH: "" },
			input: JSON.stringify({ hook_event_name: "SessionStart", source }),
			encoding: "utf8",
		},
	);
	assert.equal(result.status, 0, result.stderr);
	return result.stdout;
}

test("the first startup after a v1 upgrade reports the current mode once alongside tool reminders", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-upgrade-hook-"));
	try {
		mkdirSync(join(home, ".git"));
		upgradeFromV1(home);
		assert.equal(session(home, "compact"), "");
		const first = JSON.parse(session(home, "startup")).systemMessage;
		assert.match(first, /v2\.0\.0 — Native is now the default/);
		assert.match(first, /Active mode: Native/);
		assert.match(first, /codex-kit global install --mode managed/);
		assert.match(first, /CodeGraph CLI — Not found/);
		const second = JSON.parse(session(home, "resume")).systemMessage;
		assert.doesNotMatch(second, /Native is now the default/);
		assert.match(second, /CodeGraph CLI — Not found/);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("a pending upgrade reminder reflects a mode switch before resume", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-upgrade-switch-"));
	try {
		upgradeFromV1(home);
		run(["global", "install", "--mode", "managed", "--codex-home", home]);
		const message = JSON.parse(session(home, "resume")).systemMessage;
		assert.match(message, /Active mode: Managed/);
		assert.match(message, /codex-kit global install --mode native/);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
