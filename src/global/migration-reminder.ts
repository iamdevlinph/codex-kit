import { lstatSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readText } from "../files.js";
import { MODE_LABEL, type Mode } from "./mode.js";

export const MIGRATION_TITLE = "Codex Kit v2.0.0 — Native is now the default.";

const reminderPath = (home: string) =>
	join(home, "codex-kit", "v2-migration.pending");
const marker = "Codex Kit v2 delegation mode reminder\n";

export function scheduleMigrationReminder(home: string): void {
	const file = reminderPath(home);
	try {
		writeFileSync(file, marker, { flag: "wx" });
	} catch {
		console.warn(
			`Could not schedule a new migration reminder at ${file}. Existing files were preserved.`,
		);
	}
}

export function clearMigrationReminder(home: string): boolean {
	const file = reminderPath(home);
	try {
		if (
			!lstatSync(file, { throwIfNoEntry: false })?.isFile() ||
			readText(file) !== marker
		)
			return false;
		// Only the session that successfully removes the marker may show it.
		unlinkSync(file);
		return true;
	} catch {
		return false;
	}
}

export function migrationReminder(
	home: string,
	mode: Mode | undefined,
): string {
	if (!mode || !clearMigrationReminder(home)) return "";
	const native = mode === "native";
	const summary = native
		? "Codex chooses when and how to delegate."
		: "Codex Kit assigns work to its five configured roles.";
	return [
		MIGRATION_TITLE,
		`Active mode: ${MODE_LABEL[mode]}. ${summary}`,
		native
			? "To use the previous routing, run codex-kit global install --mode managed."
			: "To let Codex manage delegation, run codex-kit global install --mode native.",
	].join("\n");
}
