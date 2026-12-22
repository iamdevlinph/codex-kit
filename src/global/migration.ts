import { emitKeypressEvents } from "node:readline";
import type { ReadStream, WriteStream } from "node:tty";
import { MIGRATION_TITLE } from "./migration-reminder.js";
import {
	DEFAULT_MODE,
	MODE_LABEL,
	MODEL_DEFAULTS,
	MODES,
	type Mode,
	needsMigration,
} from "./mode.js";
import type { GlobalState } from "./state.js";

export async function selectInstallMode(
	prior: GlobalState,
	requested: Mode | undefined,
	input: ReadStream = process.stdin,
	output: WriteStream = process.stdout,
): Promise<Mode> {
	if (!needsMigration(prior)) return requested ?? prior.mode ?? DEFAULT_MODE;
	output.write(`\n${MIGRATION_TITLE}
Your previous setup used Managed routing.

Native    Codex chooses how to delegate. Default model: ${MODEL_DEFAULTS.native.orchestrator}
          Backs up and disables global custom agents.
Managed   Keep the five v1 roles and rules. Default model: ${MODEL_DEFAULTS.managed.orchestrator}

Custom settings carry over. Values matching v1 defaults follow the new mode.
To keep v1 routing, run codex-kit global install --mode managed.
\n`);
	if (requested || !input.isTTY || !output.isTTY) {
		const selected = requested ?? DEFAULT_MODE;
		output.write(`Installing ${MODE_LABEL[selected]} mode.\n`);
		return selected;
	}

	let selected: Mode = DEFAULT_MODE;
	const render = () => {
		for (const mode of MODES) {
			const hint =
				mode === DEFAULT_MODE ? "recommended" : "keep previous behavior";
			output.write(
				`${selected === mode ? "❯" : " "} ${MODE_LABEL[mode]} (${hint})\n`,
			);
		}
	};
	const wasRaw = input.isRaw;
	emitKeypressEvents(input);
	input.setRawMode(true);
	input.resume();
	output.write("Select a mode   ↑/↓ move   Enter choose   Ctrl+C cancel\n");
	render();
	try {
		return await new Promise<Mode>((resolve, reject) => {
			const cancel = () => {
				cleanup();
				reject(new Error("Installation cancelled. No changes made."));
			};
			const onKey = (_text: string, key: { name?: string; ctrl?: boolean }) => {
				if (key.ctrl && (key.name === "c" || key.name === "d")) return cancel();
				if (key.name === "return" || key.name === "enter") {
					cleanup();
					resolve(selected);
				} else if (key.name === "up" || key.name === "down") {
					selected = selected === "native" ? "managed" : "native";
					output.write(`\u001b[${MODES.length}F\u001b[J`);
					render();
				}
			};
			function cleanup() {
				input.off("keypress", onKey);
				input.off("end", cancel);
			}
			input.once("end", cancel);
			input.on("keypress", onKey);
		});
	} finally {
		input.setRawMode(wasRaw);
		input.pause();
	}
}
