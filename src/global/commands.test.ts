import { sha256 } from "../files.js";
import {
	assert,
	existsSync,
	join,
	mkdirSync,
	mkdtempSync,
	ROOT,
	readdirSync,
	readFileSync,
	rmSync,
	run,
	test,
	tmpdir,
	writeFileSync,
} from "../test-support/cli.js";

test("Managed install and uninstall manage only package-owned files", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-global-"));
	const home = join(root, ".codex");
	try {
		mkdirSync(home);
		const config = join(home, "config.toml");
		const hooks = join(home, "hooks.json");
		const originalHooks = {
			hooks: {
				SessionStart: [
					{
						matcher: "startup",
						hooks: [{ type: "command", command: "existing-hook" }],
					},
				],
			},
		};
		writeFileSync(config, 'model = "gpt-5.6-sol"\n');
		writeFileSync(hooks, `${JSON.stringify(originalHooks, null, 2)}\n`);
		writeFileSync(join(home, "AGENTS.md"), "# Existing global guidance\n");
		run(["global", "install", "--mode", "managed", "--codex-home", home]);
		assert.deepEqual(readdirSync(join(home, "agents")).sort(), [
			"code-explorer.toml",
			"code-reviewer.toml",
			"implementer.toml",
			"planner.toml",
			"quick-implementer.toml",
		]);
		const globalAgents = readFileSync(join(home, "AGENTS.md"), "utf8");
		assert.match(globalAgents, /Existing global guidance/);
		assert.match(globalAgents, /BEGIN codex-kit:subagent-routing/);
		assert.match(
			globalAgents,
			/Route by role and task shape, never by a\s+model name/,
		);
		assert.match(
			globalAgents,
			/spawn that exact role\s+before performing\s+the role's work/,
		);
		assert.match(globalAgents, /changes spanning up to\s+roughly three files/);
		assert.match(
			globalAgents,
			/Multiple `implementer` instances may run concurrently only when a substantial\s+task divides into genuinely independent slices/,
		);
		assert.match(
			globalAgents,
			/exclusive\s+ownership of named files or modules and a separate validation scope/,
		);
		assert.match(
			globalAgents,
			/Do not\s+spawn duplicate agents merely because multiple files are involved/,
		);
		assert.match(
			globalAgents,
			/quick-implementer.*explicit manual delegation/s,
		);
		assert.match(globalAgents, /run only\s+lightweight integration checks/);
		assert.match(globalAgents, /UI\/style preflight/);
		assert.match(globalAgents, /closest same-purpose shipped features/);
		assert.match(globalAgents, /whether to keep, update, or override/);
		assert.match(globalAgents, /AGENTS\.md.*PLANS\.md/s);
		assert.match(globalAgents, /rendered comparison unavailable/);
		assert.match(
			globalAgents,
			/Every new or materially changed feature follows this mandatory workflow/,
		);
		assert.match(globalAgents, /map each responsibility to its final file/);
		assert.match(
			globalAgents,
			/Every\s+completed feature receives automatic structural review/,
		);
		assert.match(
			globalAgents,
			/Pages, routes, controllers, commands, and\s+entrypoints contain composition and orchestration only/,
		);
		assert.match(
			globalAgents,
			/Avoid generic `utils`, `helpers`, or `components` dumping grounds/,
		);
		assert.doesNotMatch(globalAgents, /\b300\b/);
		assert.match(globalAgents, /Wait once for at most 60 seconds/);
		assert.match(globalAgents, /five minutes\s+for `implementer`/);
		assert.match(globalAgents, /no result within two minutes is hung/);
		assert.match(
			globalAgents,
			/implementation agent performs its edits directly and must not\s+delegate them again/,
		);
		const installedHooks = readFileSync(hooks, "utf8");
		assert.match(installedHooks, /existing-hook/);
		assert.match(installedHooks, /UserPromptSubmit/);
		assert.match(installedHooks, /SubagentStart/);
		assert.match(installedHooks, /Checking recommended tools/);
		assert.doesNotMatch(installedHooks, /SubagentStop/);
		assert.doesNotMatch(installedHooks, /PreToolUse/);
		assert.equal(
			readFileSync(config, "utf8"),
			'model_reasoning_effort = "medium"\nplan_mode_reasoning_effort = "low"\n\nmodel = "gpt-5.6-sol"\n',
		);
		assert.ok(existsSync(join(home, "codex-kit", "routing-hook.js")));
		const reconciliationSkill = join(
			home,
			"skills",
			"codex-kit-reconcile-agents",
			"SKILL.md",
		);
		const reconciliationSkillMetadata = join(
			home,
			"skills",
			"codex-kit-reconcile-agents",
			"agents",
			"openai.yaml",
		);
		const auditSkill = join(
			home,
			"skills",
			"codex-kit-audit-agents",
			"SKILL.md",
		);
		const auditSkillMetadata = join(
			home,
			"skills",
			"codex-kit-audit-agents",
			"agents",
			"openai.yaml",
		);
		assert.equal(
			readFileSync(auditSkill, "utf8"),
			readFileSync(
				join(ROOT, "assets", "skills", "codex-kit-audit-agents", "SKILL.md"),
				"utf8",
			),
		);
		assert.equal(
			readFileSync(reconciliationSkill, "utf8"),
			readFileSync(
				join(
					ROOT,
					"assets",
					"skills",
					"codex-kit-reconcile-agents",
					"SKILL.md",
				),
				"utf8",
			),
		);
		assert.match(
			readFileSync(auditSkill, "utf8"),
			/smallest practical task context/,
		);
		assert.match(readFileSync(auditSkill, "utf8"), /UTF-8 byte counts/);
		assert.match(readFileSync(auditSkill, "utf8"), /AGENTS\.override\.md/);
		assert.match(readFileSync(auditSkill, "utf8"), /shallow, actionable route/);
		assert.match(
			readFileSync(auditSkill, "utf8"),
			/second optimization would not cause further churn/,
		);
		assert.match(
			readFileSync(auditSkill, "utf8"),
			/smallest existing check that proves changed\s+observable behavior/,
		);
		assert.match(readFileSync(auditSkill, "utf8"), /Never run `project sync`/);
		assert.match(readFileSync(auditSkill, "utf8"), /state was\s+untouched/);
		assert.match(
			readFileSync(auditSkill, "utf8"),
			/source-inspection tests\s+used as proxies for runtime behavior/,
		);
		assert.match(
			readFileSync(auditSkill, "utf8"),
			/production decision logic recreated in\s+test-local code/,
		);
		assert.match(
			readFileSync(auditSkill, "utf8"),
			/Do not delete tests merely because\s+they assert strings/,
		);
		assert.match(
			readFileSync(auditSkillMetadata, "utf8"),
			/allow_implicit_invocation: false/,
		);
		const coverage = readFileSync(reconciliationSkill, "utf8");
		assert.match(coverage, /inventory every rule in the full staged template/);
		assert.match(
			coverage,
			/Personal or global guidance, code patterns[\s\S]*cannot establish coverage/,
		);
		assert.match(
			coverage,
			/Report coverage totals and the location of both feature review obligations/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/classify individual existing and incoming rules/i,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/do not impose fixed paths, create\s+speculative skills/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/Preserve an existing `PLANS\.md`/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/never invent or\s+backfill history/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/State whether `PLANS\.md` was\s+preserved, created, or updated/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/available\s+skill validator/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/read only the applicable project skills and references/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/Each\s+`SKILL\.md` must state exactly when to read each owned reference/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/test-only work excludes styling guidance/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/release or deployment guidance\s+loads only when requested or required/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/Remove tests only when demonstrably duplicate, obsolete, or\s+speculative/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/Never run `codex-kit project sync` on the user's behalf/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/sync only after installing a\s+released codex-kit version/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/when the initial status was `reconciliation required`/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/Do not add, recreate, or depend on managed\s+markers/,
		);
		assert.doesNotMatch(
			readFileSync(reconciliationSkill, "utf8"),
			/template backup|\.codex-kit\.bak/i,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/Never promote source inspection, implementation-text\s+matching, or test-local copies of production decision logic/,
		);
		assert.match(
			readFileSync(reconciliationSkill, "utf8"),
			/audit candidates rather than broadening reconciliation into unrelated test\s+rewrites/,
		);
		assert.match(
			readFileSync(reconciliationSkillMetadata, "utf8"),
			/\$codex-kit-reconcile-agents.*reconcile and optimize/,
		);
		const implementerInstructions = readFileSync(
			join(home, "agents", "implementer.toml"),
			"utf8",
		);
		const reviewerInstructions = readFileSync(
			join(home, "agents", "code-reviewer.toml"),
			"utf8",
		);
		const quickImplementerInstructions = readFileSync(
			join(home, "agents", "quick-implementer.toml"),
			"utf8",
		);
		const explorerInstructions = readFileSync(
			join(home, "agents", "code-explorer.toml"),
			"utf8",
		);
		const plannerInstructions = readFileSync(
			join(home, "agents", "planner.toml"),
			"utf8",
		);
		assert.equal(
			implementerInstructions,
			readFileSync(join(ROOT, "assets", "agents", "implementer.toml"), "utf8"),
		);
		assert.equal(
			quickImplementerInstructions,
			readFileSync(
				join(ROOT, "assets", "agents", "quick-implementer.toml"),
				"utf8",
			),
		);
		assert.match(plannerInstructions, /gpt-6\.3-astra/);
		assert.match(plannerInstructions, /model_reasoning_effort = "medium"/);
		assert.match(plannerInstructions, /sandbox_mode = "read-only"/);
		assert.match(plannerInstructions, /Never edit files or implement the plan/);
		assert.match(plannerInstructions, /three minutes/);
		assert.match(
			explorerInstructions,
			/UI\/style preflight.*closest same-purpose shipped UI.*reusable components, design tokens, layout, responsive behavior, interaction\/state, and accessibility conventions/s,
		);
		assert.match(
			explorerInstructions,
			/Data, content, event, or backend-only changes do not trigger this step/,
		);
		assert.match(explorerInstructions, /conflicting or missing precedents/);
		assert.match(explorerInstructions, /no trustworthy analogue exists/);
		assert.match(
			implementerInstructions,
			/Semantic decomposition.*Map each responsibility to its final file/s,
		);
		assert.match(
			implementerInstructions,
			/UI\/style preflight.*closest same-purpose shipped features.*components, tokens, layout, responsive behavior, interactions, states, and accessibility conventions/s,
		);
		assert.match(
			implementerInstructions,
			/always-on guidance in `AGENTS\.md` and feature-specific decisions or exceptions in `PLANS\.md`/,
		);
		assert.match(
			implementerInstructions,
			/whether to keep, update, or override before divergence, changing a guideline, resolving conflicts, or proceeding without a trustworthy analogue/,
		);
		assert.match(
			implementerInstructions,
			/Send every completed feature to `code-reviewer`/s,
		);
		assert.ok(
			implementerInstructions.indexOf("UI/style preflight") <
				implementerInstructions.indexOf("3. Implement") &&
				implementerInstructions.indexOf("Semantic decomposition") <
					implementerInstructions.indexOf("6. Validate") &&
				implementerInstructions.indexOf("6. Validate") <
					implementerInstructions.indexOf("7. Hand off"),
		);
		assert.match(
			implementerInstructions,
			/rendered comparison or its unavailability/,
		);
		assert.match(
			implementerInstructions,
			/smallest existing check that proves the changed observable behavior/,
		);
		assert.match(
			implementerInstructions,
			/Exercise the narrowest real production boundary/,
		);
		assert.match(
			implementerInstructions,
			/never recreate a production decision algorithm in test-local code/,
		);
		assert.match(
			quickImplementerInstructions,
			/Semantic decomposition.*Map responsibilities to final files/s,
		);
		assert.match(
			quickImplementerInstructions,
			/UI\/style preflight.*closest same-purpose shipped UI.*components, tokens, layout, responsive behavior, interactions, states, and accessibility conventions/s,
		);
		assert.match(
			quickImplementerInstructions,
			/always-on guidance in `AGENTS\.md` and feature-specific decisions or exceptions in `PLANS\.md`/,
		);
		assert.match(
			quickImplementerInstructions,
			/whether to keep, update, or override before divergence, changing a guideline, resolving conflicts, or proceeding without a trustworthy analogue/,
		);
		assert.ok(
			quickImplementerInstructions.indexOf("UI/style preflight") <
				quickImplementerInstructions.indexOf("3. Make") &&
				quickImplementerInstructions.indexOf("Semantic decomposition") <
					quickImplementerInstructions.indexOf("6. Validate") &&
				quickImplementerInstructions.indexOf("6. Validate") <
					quickImplementerInstructions.indexOf("7. Hand off"),
		);
		assert.match(
			quickImplementerInstructions,
			/Escalate visual-direction work/,
		);
		assert.match(
			quickImplementerInstructions,
			/Exercise the narrowest real production boundary/,
		);
		assert.match(
			quickImplementerInstructions,
			/Never inspect implementation text as a proxy for functionality or recreate a production decision algorithm in test-local code/,
		);
		assert.match(
			reviewerInstructions,
			/Every completed feature receives this structural review/s,
		);
		assert.match(reviewerInstructions, /unexplained visual divergence/);
		assert.match(
			reviewerInstructions,
			/closest same-purpose\s+shipped UI.*components, tokens, layout, responsive behavior, interactions, states,\s+and accessibility conventions/s,
		);
		assert.match(
			reviewerInstructions,
			/On repository evidence.*`REQUEST_CHANGES` for unexplained visual divergence or needless duplication/s,
		);
		assert.match(
			reviewerInstructions,
			/user's keep\/update\/override decision/,
		);
		assert.match(
			reviewerInstructions,
			/return `REQUEST_CHANGES` when the\s+final feature diff implements child UI inside a page or route file, mixes\s+independently changeable responsibilities in one file, hides substantial logic\s+inside presentation or entrypoint files, creates a generic file whose purpose is\s+not clear from its name, puts feature-specific behavior in shared components, or\s+duplicates genuinely shared behavior/s,
		);
		assert.doesNotMatch(reviewerInstructions, /\b300\b/);

		const explorer = join(home, "agents", "code-explorer.toml");
		const planner = join(home, "agents", "planner.toml");
		writeFileSync(
			explorer,
			`${readFileSync(explorer, "utf8")}\n# local edit\n`,
		);
		writeFileSync(planner, `${readFileSync(planner, "utf8")}\n# local edit\n`);
		const reinstall = run(["global", "install", "--codex-home", home]);
		assert.match(reinstall.stderr, /preserved modified/);
		assert.equal(readFileSync(hooks, "utf8"), installedHooks);

		run(["global", "uninstall", "--codex-home", home]);
		assert.match(readFileSync(explorer, "utf8"), /local edit/);
		assert.match(readFileSync(planner, "utf8"), /local edit/);
		assert.equal(existsSync(join(home, "agents", "implementer.toml")), false);
		assert.equal(readFileSync(config, "utf8"), 'model = "gpt-5.6-sol"\n');
		assert.deepEqual(JSON.parse(readFileSync(hooks, "utf8")), originalHooks);
		assert.equal(existsSync(join(home, "codex-kit", "routing-hook.js")), false);
		assert.equal(existsSync(reconciliationSkill), false);
		assert.equal(existsSync(reconciliationSkillMetadata), false);
		assert.equal(existsSync(auditSkill), false);
		assert.equal(existsSync(auditSkillMetadata), false);
		assert.equal(
			existsSync(join(home, "skills", "codex-kit-reconcile-agents")),
			false,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
for (const [name, expected] of [
	["codex-kit-reconcile-agents", /codex-kit project mark-applied/],
	["codex-kit-audit-agents", /smallest practical task context/],
] as const) {
	test(`global install restores a replaced user ${name} skill on uninstall`, () => {
		const root = mkdtempSync(join(tmpdir(), "codex-kit-user-skill-"));
		const home = join(root, ".codex");
		const skillDir = join(home, "skills", name);
		const skill = join(skillDir, "SKILL.md");
		try {
			mkdirSync(skillDir, { recursive: true });
			writeFileSync(skill, "# User skill\n");
			const preserved = run(["global", "install", "--codex-home", home]);
			assert.match(preserved.stderr, /preserved modified or pre-existing file/);
			assert.equal(readFileSync(skill, "utf8"), "# User skill\n");

			run(["global", "install", "--codex-home", home, "--force"]);
			assert.match(readFileSync(skill, "utf8"), expected);
			run(["global", "uninstall", "--codex-home", home]);
			assert.equal(readFileSync(skill, "utf8"), "# User skill\n");
			assert.equal(existsSync(join(skillDir, "agents", "openai.yaml")), false);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
}

test("Managed upgrade refreshes the Kit planner and keeps the root Plan effort low", () => {
	const home = mkdtempSync(join(tmpdir(), "codex-kit-planner-upgrade-"));
	try {
		const planner = join(home, "agents", "planner.toml");
		const previous =
			'name = "planner"\nmodel = "gpt-6.3-astra"\nmodel_reasoning_effort = "low"\n';
		mkdirSync(join(home, "agents"));
		writeFileSync(planner, previous);
		writeFileSync(
			join(home, ".codex-kit-state.json"),
			JSON.stringify({
				version: "2.0.1",
				mode: "managed",
				files: {
					"agents/planner.toml": {
						target: planner,
						hash: sha256(previous),
						ownership: "created",
						backup: null,
					},
				},
			}),
		);
		run(["global", "install", "--codex-home", home]);
		const list = run(["global", "list", "--codex-home", home]).stdout;
		assert.match(list, /Plan mode reasoning effort: low/);
		assert.match(list, /planner — gpt-6\.3-astra, medium \(managed\)/);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test("global list summarizes model, routing, agents, and kit ownership", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-list-"));
	const home = join(root, ".codex");
	try {
		run(["global", "install", "--mode", "managed", "--codex-home", home]);
		run(["global", "configure", "--codex-home", home]);
		const result = run(["global", "list", "--codex-home", home]);
		assert.match(result.stdout, /Mode: Managed/);
		assert.match(result.stdout, /Orchestrator: gpt-6\.2-sol/);
		assert.match(result.stdout, /Reasoning effort: medium/);
		assert.match(result.stdout, /Plan mode reasoning effort: low/);
		assert.match(result.stdout, /Global routing: installed/);
		assert.match(result.stdout, /Routing hook: installed/);
		assert.match(result.stdout, /Reconciliation skill: installed/);
		assert.match(result.stdout, /Audit skill: installed/);
		assert.match(
			result.stdout,
			/code-explorer — gpt-6\.1-terra, medium \(managed\)/,
		);
		assert.match(
			result.stdout,
			/code-reviewer — gpt-6\.2-sol, high \(managed\)/,
		);
		assert.match(result.stdout, /implementer — gpt-6\.2-sol, high \(managed\)/);
		assert.match(result.stdout, /planner — gpt-6\.3-astra, medium \(managed\)/);
		assert.match(
			result.stdout,
			/quick-implementer — gpt-6-luna, medium \(managed\)/,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
