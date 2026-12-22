import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Options } from "../cli/options.js";
import { backup, readText, write } from "../files.js";
import { compareVersions } from "../version.js";
import {
	DEFAULT_MODE,
	installedMode,
	MODEL_DEFAULTS,
	type Mode,
} from "./mode.js";
import {
	type ConfigKey,
	type ConfigState,
	type GlobalState,
	loadState,
	saveState,
} from "./state.js";

const MODEL_OPTIONS = {
	model: "orchestrator",
	model_reasoning_effort: "reasoningEffort",
	plan_mode_reasoning_effort: "planReasoningEffort",
} as const satisfies Record<ConfigKey, keyof Options>;
const CONFIG_KEYS = Object.keys(MODEL_OPTIONS) as ConfigKey[];

interface ConfigEntry {
	value: string;
	line: string;
}

export function topLevelConfigEntries(
	contents: string,
): Map<ConfigKey, ConfigEntry> {
	const entries = new Map<ConfigKey, ConfigEntry>();
	let inTable = false;
	for (const line of contents.split("\n")) {
		if (/^\s*\[/.test(line)) {
			inTable = true;
			continue;
		}
		if (inTable) continue;
		const match =
			/^(\s*)(model|model_reasoning_effort|plan_mode_reasoning_effort)\s*=\s*(.*?)\s*$/.exec(
				line,
			);
		const key = match?.[2] as ConfigKey | undefined;
		const value = match?.[3];
		if (key && value !== undefined && !entries.has(key))
			entries.set(key, { value, line });
	}
	return entries;
}

export function configValue(
	entries: Map<ConfigKey, ConfigEntry>,
	key: ConfigKey,
): string {
	const raw = entries.get(key)?.value;
	if (!raw) return "not set";
	try {
		return String(JSON.parse(raw));
	} catch {
		return raw;
	}
}

const tomlString = (value: string) => JSON.stringify(value);

function setTopLevelConfig(
	contents: string,
	desired: ConfigState["desired"],
): string {
	const lines = contents.split("\n");
	const seen = new Set<ConfigKey>();
	let firstTable = lines.findIndex((line) => /^\s*\[/.test(line));
	if (firstTable < 0) firstTable = lines.length;
	for (let index = 0; index < firstTable; index++) {
		const match =
			/^(\s*)(model|model_reasoning_effort|plan_mode_reasoning_effort)\s*=\s*(.*?)\s*$/.exec(
				lines[index] ?? "",
			);
		const key = match?.[2] as ConfigKey | undefined;
		if (!match || !key || seen.has(key) || desired[key] === undefined) continue;
		lines[index] = `${match[1]}${key} = ${tomlString(desired[key])}`;
		seen.add(key);
	}
	const missing = Object.entries(desired)
		.filter(([key]) => !seen.has(key as ConfigKey))
		.map(([key, value]) => `${key} = ${tomlString(value)}`);
	if (missing.length) lines.splice(0, 0, ...missing, "");
	return lines.join("\n");
}

export function restoreTopLevelConfig(
	contents: string,
	config: ConfigState,
): string {
	const lines = contents.split("\n");
	let firstTable = lines.findIndex((line) => /^\s*\[/.test(line));
	if (firstTable < 0) firstTable = lines.length;
	const restored = new Set<ConfigKey>();
	for (let index = 0; index < firstTable; index++) {
		const match =
			/^(\s*)(model|model_reasoning_effort|plan_mode_reasoning_effort)\s*=\s*(.*?)\s*$/.exec(
				lines[index] ?? "",
			);
		const key = match?.[2] as ConfigKey | undefined;
		if (
			!match ||
			!key ||
			config.desired[key] === undefined ||
			restored.has(key) ||
			match[3] !== tomlString(config.desired[key])
		)
			continue;
		const prior = config.previous[key];
		if (prior?.present) lines[index] = `${match[1]}${key} = ${prior.value}`;
		else {
			lines.splice(index, 1);
			index--;
			firstTable--;
		}
		restored.add(key);
	}
	if (
		[...restored].some((key) => !config.previous[key]?.present) &&
		lines[0] === ""
	)
		lines.shift();
	return lines.join("\n");
}

// v1 saved the desired values without recording which ones were explicit.
// Compare against the defaults shipped with the installed release.
function legacyOverrides(
	version: string,
	desired: ConfigState["desired"],
): ConfigKey[] {
	if (!version.startsWith("1.")) return Object.keys(desired) as ConfigKey[];
	const defaults: ConfigState["desired"] = {
		model: "gpt-5.6-sol",
		model_reasoning_effort: "low",
		plan_mode_reasoning_effort: "low",
	};
	if (compareVersions(version, "1.6.2") >= 0) {
		defaults.model = "gpt-6.2-sol";
		defaults.model_reasoning_effort = "medium";
	} else if (compareVersions(version, "1.0.8") < 0) {
		defaults.model_reasoning_effort = "high";
		delete defaults.plan_mode_reasoning_effort;
	} else if (compareVersions(version, "1.2.0") < 0) {
		defaults.plan_mode_reasoning_effort = "high";
		if (["1.0.8", "1.0.17", "1.0.18"].includes(version))
			defaults.model_reasoning_effort = "medium";
	}
	return CONFIG_KEYS.filter(
		(key) => desired[key] !== undefined && desired[key] !== defaults[key],
	);
}

function applyModelSettings(
	options: Options,
	state: GlobalState,
	mode: Mode,
	resetDefaults: boolean,
): void {
	const configFile = join(options.codexHome, "config.toml");
	const original = existsSync(configFile) ? readText(configFile) : "";
	const current = topLevelConfigEntries(original);
	const prior = state.config?.target === configFile ? state.config : undefined;
	const previous = { ...prior?.previous };
	const desired = { ...prior?.desired };
	const changes: ConfigState["desired"] = {};
	const explicit = new Set(
		prior?.explicit ?? legacyOverrides(state.version, desired),
	);
	for (const key of CONFIG_KEYS) {
		const option = MODEL_OPTIONS[key];
		const override = options[option];
		const entry = current.get(key);
		const owned = desired[key];
		if (
			owned !== undefined &&
			entry?.value !== tomlString(owned) &&
			!options.force
		) {
			console.warn(
				`preserved modified config: ${configFile} (${key}, use --force to replace)`,
			);
			continue;
		}
		if (
			owned === undefined &&
			entry &&
			!resetDefaults &&
			override === undefined
		)
			continue;
		if (override !== undefined) explicit.add(key);
		else if (resetDefaults) explicit.delete(key);
		const value =
			override ??
			(explicit.has(key) ? owned : undefined) ??
			MODEL_DEFAULTS[mode][option];
		previous[key] ??= entry
			? { present: true, value: entry.value }
			: { present: false };
		desired[key] = value;
		if (entry?.value !== tomlString(value)) changes[key] = value;
	}
	const updated = setTopLevelConfig(original, changes);
	if (updated !== original) {
		backup(configFile);
		write(configFile, updated);
		console.log(`configured orchestrator: ${configFile}`);
	} else console.log(`unchanged: ${configFile}`);
	state.config = {
		target: configFile,
		desired,
		previous,
		explicit: [...explicit],
	};
	const effective = topLevelConfigEntries(updated);
	console.log(`Orchestrator: ${configValue(effective, "model")}`);
	console.log(
		`Reasoning effort: ${configValue(effective, "model_reasoning_effort")}`,
	);
	console.log(
		`Plan mode reasoning effort: ${configValue(effective, "plan_mode_reasoning_effort")}`,
	);
}

export function configureInstall(options: Options, next: GlobalState): void {
	applyModelSettings(options, next, next.mode ?? DEFAULT_MODE, false);
}

export function configureGlobal(options: Options): void {
	const state = loadState(options.codexHome);
	const resetDefaults = CONFIG_KEYS.every(
		(key) => options[MODEL_OPTIONS[key]] === undefined,
	);
	applyModelSettings(
		options,
		state,
		installedMode(state) ?? DEFAULT_MODE,
		resetDefaults,
	);
	saveState(options.codexHome, state);
}

export function restoreConfig(config: ConfigState): void {
	if (!existsSync(config.target)) {
		console.warn(`preserved missing config: ${config.target}`);
		return;
	}
	const original = readText(config.target);
	const current = topLevelConfigEntries(original);
	const changed = (
		Object.entries(config.desired) as [ConfigKey, string][]
	).some(([key, value]) => current.get(key)?.value !== tomlString(value));
	if (changed) {
		console.warn(`preserved modified config: ${config.target}`);
	}
	const restored = restoreTopLevelConfig(original, config);
	if (restored === original) return;
	backup(config.target);
	if (restored.trim()) write(config.target, restored);
	else rmSync(config.target);
	console.log(`restored config: ${config.target}`);
}
