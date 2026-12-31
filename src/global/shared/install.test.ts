import { onTestFinished, vi } from "vitest";
import { KIT_DIR, PACKAGE } from "../../package.js";
import {
	assert,
	chmodSync,
	cpSync,
	existsSync,
	join,
	mkdtempSync,
	ROOT,
	readFileSync,
	realpathSync,
	rmSync,
	run,
	spawnSync,
	test,
	user as testUser,
	tmpdir,
	writeFileSync,
} from "../../test-support/cli.js";

function fixture() {
	const user = mkdtempSync(join(tmpdir(), "kit user's home-"));
	const home = join(user, ".codex");
	const env = { ...process.env, HOME: user, CODEX_HOME: home, PATH: "" };
	const shared = join(user, ".local", "share", "iamdevlinph", "kits");
	const launcher = join(shared, "bin", KIT_DIR);
	const config = join(home, ".codex-kit-state.json");
	const args = ["global", "install"];
	const version = () => {
		const result = spawnSync(launcher, ["-v"], { env, encoding: "utf8" });
		assert.equal(result.status, 0, result.stderr);
		return result.stdout.trim();
	};

	onTestFinished(() => rmSync(user, { recursive: true, force: true }));
	return { user, env, shared, launcher, config, args, version };
}

test.skipIf(process.platform === "win32")(
	"the shared CLI survives installer removal, upgrades and rejected downgrades",
	() => {
		const { user, env, shared, launcher, config, args, version } = fixture();
		const installer = join(user, "pnpm");
		for (const dir of ["bin", "assets"])
			cpSync(join(ROOT, dir), join(installer, dir), { recursive: true });
		const cli = join(installer, "bin", `${KIT_DIR}.js`);
		const manifest = join(installer, "package.json");
		const installVersion = (value: string) => {
			writeFileSync(manifest, JSON.stringify({ ...PACKAGE, version: value }));
			return spawnSync(process.execPath, [cli, ...args], {
				env,
				encoding: "utf8",
			});
		};
		const initial = installVersion("0.0.1");
		assert.equal(initial.status, 0, initial.stderr);
		assert.equal(version(), "0.0.1");
		const node = realpathSync(join(shared, "runtime", "node"));
		assert.notEqual(node, realpathSync(process.execPath));
		run(args, { env });
		assert.equal(version(), PACKAGE.version);
		const release = realpathSync(join(shared, KIT_DIR));
		const state = readFileSync(config, "utf8");
		assert.equal(realpathSync(join(shared, "runtime", "node")), node);
		assert.match(installVersion("0.0.1").stderr, /is newer/);
		rmSync(join(installer, "assets", "TEMPLATE_AGENTS.md"));
		assert.notEqual(installVersion("99.0.0").status, 0);
		rmSync(installer, { recursive: true });
		const reinstall = spawnSync(launcher, args, { env, encoding: "utf8" });
		assert.equal(reinstall.status, 0, reinstall.stderr);
		assert.equal(realpathSync(join(shared, KIT_DIR)), release);
		assert.equal(readFileSync(config, "utf8"), state);
		assert.equal(version(), PACKAGE.version);
	},
);

test.skipIf(process.platform === "win32")(
	"reinstall repairs a missing CLI and damaged runtime but keeps a user command",
	() => {
		const { env, shared, launcher, args, version } = fixture();
		run(args, { env });
		const node = realpathSync(join(shared, "runtime", "node"));
		const release = realpathSync(join(shared, KIT_DIR));
		rmSync(launcher);
		chmodSync(node, 0o600);
		rmSync(join(release, "bin", "routing-hook.js"));
		run(args, { env });
		assert.equal(version(), PACKAGE.version);
		assert.ok(existsSync(join(shared, KIT_DIR, "bin", "routing-hook.js")));
		writeFileSync(launcher, "user command");
		const result = spawnSync(
			process.execPath,
			[join(ROOT, "bin", `${KIT_DIR}.js`), ...args],
			{ env, encoding: "utf8" },
		);
		assert.notEqual(result.status, 0);
		assert.equal(readFileSync(launcher, "utf8"), "user command");
	},
);

test.skipIf(process.platform === "win32")(
	"a failed state write restores the prior hooks and active release",
	async () => {
		vi.doMock("node:os", async (original) => ({
			...(await original<typeof import("node:os")>()),
			homedir: () => testUser,
		}));
		const home = join(testUser, ".codex");
		const settings = join(home, "hooks.json");
		const script = join(home, KIT_DIR, "routing-hook.js");
		const current = join(
			testUser,
			".local",
			"share",
			"iamdevlinph",
			"kits",
			KIT_DIR,
		);
		run(["global", "install", "--mode", "native"]);
		const previous = realpathSync(current);
		const hooks = readFileSync(settings, "utf8");
		const stateFile = join(home, ".codex-kit-state.json");
		const saved = readFileSync(stateFile, "utf8");
		rmSync(join(current, "bin", "routing-hook.js"));
		const state = await import("../state.js");
		const { installGlobal } = await import("../commands.js");
		const failure = vi.spyOn(state, "saveState").mockImplementation(() => {
			assert.notEqual(readFileSync(settings, "utf8"), hooks);
			throw new Error("Cannot write installer state");
		});
		try {
			await assert.rejects(
				installGlobal({
					codexHome: home,
					mode: "managed",
					cwd: testUser,
					positionals: ["global", "install"],
					force: false,
				}),
				/Cannot write installer state/,
			);
			assert.equal(realpathSync(current), previous);
			assert.equal(readFileSync(settings, "utf8"), hooks);
			assert.equal(readFileSync(stateFile, "utf8"), saved);
			assert.ok(existsSync(script));
		} finally {
			failure.mockRestore();
		}
	},
);
