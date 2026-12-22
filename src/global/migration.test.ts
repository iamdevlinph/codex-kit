import { assert, test } from "../test-support/cli.js";
import { terminalStreams } from "../test-support/terminal.js";
import { selectInstallMode } from "./migration.js";

test("the v1 migration picker defaults to Native, accepts Managed, and can be cancelled", async () => {
	const legacy = {
		version: "1.7.0",
		files: {},
		globalAgents: { target: "AGENTS.md" },
	};
	function choose(keys: string) {
		const tty = terminalStreams();
		setImmediate(() => tty.input.write(keys));
		const result = selectInstallMode(legacy, undefined, tty.input, tty.output);
		assert.match(tty.text(), /Native is now the default/);
		assert.match(tty.text(), /❯ Native \(recommended\)/);
		return result;
	}
	assert.equal(await choose("\r"), "native");
	assert.equal(await choose("\u001b[B\r"), "managed");
	await assert.rejects(choose("\u0003"), /cancelled/);
	const tty = terminalStreams();
	assert.equal(
		await selectInstallMode(legacy, "managed", tty.input, tty.output),
		"managed",
	);
	assert.doesNotMatch(tty.text(), /Select a mode/);
});
