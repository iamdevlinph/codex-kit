import type { GlobalState } from "./state.js";

export const STATE_FILE = ".codex-kit-state.json";
export const MODES = ["native", "managed"] as const;
export type Mode = (typeof MODES)[number];
export const DEFAULT_MODE = MODES[0];
export const MODE_LABEL = { native: "Native", managed: "Managed" } as const;
export const MODEL_DEFAULTS = {
	native: {
		orchestrator: "gpt-6.3-astra",
		reasoningEffort: "medium",
		planReasoningEffort: "medium",
	},
	managed: {
		orchestrator: "gpt-6.2-sol",
		reasoningEffort: "medium",
		planReasoningEffort: "low",
	},
} as const;

export function isMode(value: unknown): value is Mode {
	return MODES.some((mode) => mode === value);
}

export function installedMode(state: GlobalState): Mode | undefined {
	if (state.mode) return state.mode;
	// v1 installs predate mode selection. A standalone configure also saves
	// a version but doesn't install any agents, hooks or guidance.
	if (state.globalAgents || state.hooks || Object.keys(state.files).length)
		return "managed";
}

export const needsMigration = (state: GlobalState) =>
	!state.mode && installedMode(state) === "managed";
