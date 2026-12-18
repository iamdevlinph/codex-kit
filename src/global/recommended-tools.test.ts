import {
	assert,
	join,
	mkdirSync,
	mkdtempSync,
	rmSync,
	run,
	spawnSync,
	test,
	tmpdir,
	writeFileSync,
} from "../test-support/cli.js";

test("installed startup hook and doctor distinguish missing, disabled, unindexed and ready tools", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-tools-"));
	const home = join(root, "home");
	const project = join(root, "repo");
	const bin = join(root, "bin");
	const cwd = join(project, "nested");
	try {
		mkdirSync(cwd, { recursive: true });
		mkdirSync(bin);
		mkdirSync(join(project, ".git"));
		// A fake local Codex CLI emits the same JSON shape as the real inventory
		// commands and checks that the selected Codex home and cwd are forwarded.
		const stub = join(bin, "inventory.cjs");
		writeFileSync(
			stub,
			`
const assert = require("node:assert/strict");
assert.equal(process.env.CODEX_HOME, process.env.EXPECTED_HOME);
assert.equal(process.cwd(), process.env.EXPECTED_CWD);
const kind = process.argv[2];
const state = process.env.INVENTORY;
if (state === "unknown") process.exit(1);
const enabled = state !== "disabled";
console.log(JSON.stringify(kind === "mcp"
  ? state === "missing" ? [] : [{name:"codegraph", enabled}]
  : {installed: state === "missing" ? [] : [{pluginId:"ponytail@ponytail", installed:true, enabled}]}));
`,
		);
		const windows = process.platform === "win32";
		writeFileSync(
			join(bin, windows ? "codex.cmd" : "codex"),
			windows
				? `@"${process.execPath}" "%~dp0inventory.cjs" %*\r\n`
				: `#!/bin/sh\nexec "${process.execPath}" "${stub}" "$@"\n`,
			{ mode: 0o755 },
		);
		const env = {
			PATH: bin,
			EXPECTED_HOME: home,
			EXPECTED_CWD: cwd,
			INVENTORY: "missing",
		};
		run(["global", "install", "--codex-home", home]);
		const hook = (state: string, source = "startup") => {
			const result = spawnSync(
				process.execPath,
				[join(home, "codex-kit", "routing-hook.js")],
				{
					cwd,
					env: { ...process.env, ...env, INVENTORY: state },
					input: JSON.stringify({
						hook_event_name: "SessionStart",
						source,
						cwd,
					}),
					encoding: "utf8",
				},
			);
			assert.equal(result.status, 0, result.stderr);
			return result.stdout;
		};
		const missing = JSON.parse(hook("missing"));
		assert.match(missing.systemMessage, /CodeGraph CLI — Not found/);
		assert.match(missing.systemMessage, /CodeGraph MCP — Not configured/);
		assert.match(missing.systemMessage, /Ponytail — Not installed/);
		assert.equal(missing.hookSpecificOutput, undefined);
		const localBin = join(project, "node_modules", ".bin");
		mkdirSync(localBin, { recursive: true });
		writeFileSync(join(localBin, windows ? "codegraph.cmd" : "codegraph"), "", {
			mode: 0o755,
		});
		const disabled = JSON.parse(hook("disabled", "resume")).systemMessage;
		assert.match(disabled, /CodeGraph MCP — Disabled/);
		assert.match(disabled, /Ponytail — Disabled/);
		assert.match(disabled, /codegraph init/);
		assert.equal(hook("missing", "compact"), "");
		mkdirSync(join(project, ".codegraph"));
		writeFileSync(join(project, ".codegraph", "codegraph.db"), "fixture");
		assert.equal(hook("ready"), "");
		assert.equal(hook("unknown"), "");
		const doctor = run(
			["global", "doctor", "--codex-home", home, "--cwd", cwd],
			{ cwd, env },
		);
		assert.match(doctor.stdout, /CodeGraph CLI: Installed/);
		assert.match(
			doctor.stdout,
			/codex plugin marketplace add DietrichGebert\/ponytail/,
		);
		const unknown = run(
			["global", "doctor", "--codex-home", home, "--cwd", cwd],
			{ cwd, env: { ...env, INVENTORY: "unknown" } },
		);
		assert.match(unknown.stdout, /Could not verify Codex plugins/);
		assert.doesNotMatch(unknown.stdout, /Ponytail: Not installed/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
