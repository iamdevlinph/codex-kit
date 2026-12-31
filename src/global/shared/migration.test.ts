import { vi } from "vitest";
import { KIT_DIR, PACKAGE } from "../../package.js";
import {
	assert,
	existsSync,
	join,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	spawnSync,
	symlinkSync,
	test,
	user,
	writeFileSync,
} from "../../test-support/cli.js";

test.skipIf(process.platform === "win32")(
	"one approval backs up only scoped npm copies across nvm and activates the launcher once",
	async () => {
		vi.doMock("node:os", () => ({ homedir: () => user }));
		const dir = join(user, ".nvm", "versions", "node");
		const shared = join(user, ".local", "share", "iamdevlinph", "kits");
		const bin = join(shared, "bin");
		mkdirSync(bin, { recursive: true });
		const profile = join(user, ".zshrc");
		writeFileSync(profile, "# original profile\n");
		vi.stubEnv("SHELL", "/bin/zsh");
		vi.stubEnv("PATH", "/usr/bin:/bin");
		const npmCopy = (version: string, linked = false) => {
			const prefix = join(dir, version);
			const modules = join(prefix, "lib", "node_modules");
			const path = join(modules, PACKAGE.name);
			const pkg = linked ? join(user, "checkout") : path;
			mkdirSync(join(modules, "@iamdevlinph"), { recursive: true });
			mkdirSync(join(pkg, "bin"), { recursive: true });
			if (linked) symlinkSync(pkg, path);
			writeFileSync(
				join(pkg, "package.json"),
				JSON.stringify({ ...PACKAGE, version: "0.0.1" }),
			);
			const file = join("bin", `${KIT_DIR}.js`);
			writeFileSync(join(pkg, file), version);
			const command = join(prefix, "bin", KIT_DIR);
			mkdirSync(join(prefix, "bin"), { recursive: true });
			symlinkSync(
				join("..", "lib", "node_modules", PACKAGE.name, file),
				command,
			);
			return command;
		};
		const first = npmCopy("v20.1.0");
		const second = npmCopy("v22.1.0");
		const linked = npmCopy("v24.1.0", true);
		const original = realpathSync(linked);
		const { activateShell } = await import("./migration.js");
		await activateShell(async () => false);
		assert.equal(readFileSync(profile, "utf8"), "# original profile\n");
		assert.ok(existsSync(first) && existsSync(second));
		const approve = vi.fn(async () => true);
		await activateShell(approve);
		await activateShell(approve);
		assert.equal(approve.mock.calls.length, 1);
		assert.ok(!existsSync(first) && !existsSync(second));
		assert.equal(realpathSync(linked), original);
		const archived = readdirSync(shared).filter((name) =>
			name.startsWith("backup-"),
		);
		assert.deepEqual(
			archived
				.map((name) => readFileSync(join(shared, name, "bin", KIT_DIR), "utf8"))
				.sort(),
			["v20.1.0", "v22.1.0"],
		);
		const saved = readdirSync(user).filter((name) =>
			name.startsWith(".zshrc."),
		);
		assert.equal(saved.length, 1);
		assert.equal(
			readFileSync(join(user, saved[0] ?? ""), "utf8"),
			"# original profile\n",
		);
		const shell = spawnSync(
			"/bin/sh",
			["-c", '. "$HOME/.zshrc" && . "$HOME/.zshrc" && printf "%s" "$PATH"'],
			{ encoding: "utf8" },
		);
		assert.equal(shell.stdout, `${bin}:/usr/bin:/bin`);
	},
);
