import { vi } from "vitest";
import { parse } from "../cli/options.js";
import { sha256 } from "../files.js";
import { PACKAGE, TEMPLATE_FILE } from "../package.js";
import {
	assert,
	CLI,
	existsSync,
	join,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	run,
	spawnSync,
	test,
	tmpdir,
	writeFileSync,
} from "../test-support/cli.js";
import { syncProject } from "./commands.js";

function runProject(args: string[], cwd: string, latest = PACKAGE.version) {
	return run(args, {
		env: {
			CODEX_HOME: join(cwd, ".codex-test-home"),
			CODEX_KIT_LATEST_VERSION: latest,
		},
		cwd,
	});
}

const nextMajor = `${Number.parseInt(PACKAGE.version, 10) + 1}.0.0`;
for (const [command, latest] of [
	["init", nextMajor],
	["sync", nextMajor],
	["sync", "invalid"],
] as const) {
	test(`project ${command} fails before writes when latest metadata is ${latest}`, () => {
		const project = mkdtempSync(join(tmpdir(), "codex-kit stale-"));
		try {
			const result = spawnSync(
				process.execPath,
				[CLI, "project", command, "--cwd", project],
				{
					encoding: "utf8",
					env: {
						...process.env,
						CODEX_HOME: join(project, ".codex-test-home"),
						CODEX_KIT_LATEST_VERSION: latest,
					},
				},
			);
			assert.notEqual(result.status, 0);
			assert.deepEqual(readdirSync(project), []);
			if (latest === nextMajor) {
				assert.match(
					result.stderr,
					new RegExp(`Installed: ${PACKAGE.version.replaceAll(".", "\\.")}`),
				);
				assert.ok(result.stderr.includes(`Latest:    ${nextMajor}`));
				assert.match(
					result.stderr,
					new RegExp(
						`pnpm dlx @iamdevlinph/codex-kit@latest project ${command} --cwd '${project}'`,
					),
				);
			}
		} finally {
			rmSync(project, { recursive: true, force: true });
		}
	});
}

test("project sync keeps AGENTS.md separate and prints skill-aware reconciliation guidance", () => {
	const project = mkdtempSync(join(tmpdir(), "codex-kit-project-"));
	try {
		const initialized = runProject(
			["project", "init", "--cwd", project],
			project,
		);
		assert.match(initialized.stdout, /BEGIN CODEX INITIALIZATION PROMPT/);
		assert.match(initialized.stdout, /Check every template rule/);
		assert.match(initialized.stdout, /\$codex-kit-reconcile-agents/);
		assert.match(initialized.stdout, /classify its evidence and task-specific/);
		assert.match(initialized.stdout, /selective loading/);
		assert.match(initialized.stdout, /authoritative\s+ownership/);
		assert.match(initialized.stdout, /before\/after\s+UTF-8 byte measurements/);
		assert.match(initialized.stdout, /not sufficiently\s+scaffolded/);
		assert.match(initialized.stdout, /stop without changing instructions/);
		assert.match(initialized.stdout, /mark applied\s+only/);
		assert.doesNotMatch(initialized.stdout, /Inspect TEMPLATE_AGENTS\.md/);
		assert.match(initialized.stdout, /END CODEX INITIALIZATION PROMPT/);
		const agents = join(project, "AGENTS.md");
		assert.match(
			readFileSync(agents, "utf8"),
			/# Project-Specific Instructions/,
		);
		const repeated = runProject(["project", "init", "--cwd", project], project);
		assert.match(repeated.stdout, /BEGIN CODEX INITIALIZATION PROMPT/);
		writeFileSync(
			agents,
			`${readFileSync(agents, "utf8")}\n- Keep this local rule.\n`,
		);
		const plans = join(project, "PLANS.md");
		const skill = join(project, ".agents", "skills", "testing", "SKILL.md");
		mkdirSync(join(project, ".agents", "skills", "testing"), {
			recursive: true,
		});
		writeFileSync(plans, "# Decisions\n\n- Preserve this plan.\n");
		writeFileSync(
			skill,
			"---\nname: testing\ndescription: Existing test workflow.\n---\n",
		);
		const result = runProject(["project", "sync", "--cwd", project], project);
		assert.match(readFileSync(agents, "utf8"), /Keep this local rule/);
		assert.equal(
			readFileSync(plans, "utf8"),
			"# Decisions\n\n- Preserve this plan.\n",
		);
		assert.equal(
			readFileSync(skill, "utf8"),
			"---\nname: testing\ndescription: Existing test workflow.\n---\n",
		);
		const template = readFileSync(join(project, "TEMPLATE_AGENTS.md"), "utf8");
		assert.equal(template, readFileSync(TEMPLATE_FILE, "utf8"));
		assert.match(template, /Shared Agent Defaults/);
		assert.match(template, /## Efficiency Review/);
		assert.match(template, /reliable task-level\s+data/);
		assert.doesNotMatch(
			template,
			/code-reviewer|\bapply_patch\b|\.agents\/skills|\.claude\/skills/,
		);
		assert.match(template, /Instructions And Skills/);
		assert.match(template, /smallest safe baseline/);
		assert.match(
			template,
			/complete root-to-working-directory instruction chain/,
		);
		assert.match(template, /root `PLANS\.md` as the index/);
		assert.match(template, /conditional domain knowledge/);
		assert.match(
			template,
			/Select tests for regression value rather than exhaustive coverage/,
		);
		assert.match(template, /Treat existing tests as regression contracts/);
		assert.match(
			template,
			/Use one representative case per necessary observable contract or reported\s+regression/,
		);
		assert.match(template, /Skip speculative edge cases/);
		assert.match(
			template,
			/Test observable production behavior instead of inspecting implementation\s+text/,
		);
		assert.match(
			template,
			/Do not recreate production decision logic inside tests/,
		);
		assert.match(
			template,
			/Source-text assertions are appropriate only when the text is\s+itself the observable contract/,
		);
		assert.match(
			template,
			/Run the relevant focused tests after changing tested behavior/,
		);
		assert.match(template, /With pnpm, use `pnpm add -E` \(`--save-exact`\)/);
		assert.match(
			readFileSync(join(project, ".codex-kit-state.json"), "utf8"),
			/availableHash/,
		);
		assert.match(
			readFileSync(join(project, ".codex-kit-state.json"), "utf8"),
			new RegExp(`availableVersion.*${PACKAGE.version.replaceAll(".", "\\.")}`),
		);
		assert.match(result.stdout, /\$codex-kit-reconcile-agents/);
		assert.match(result.stdout, /BEGIN CODEX RECONCILIATION PROMPT/);
		assert.match(result.stdout, /END CODEX RECONCILIATION PROMPT/);
		assert.match(result.stdout, /instruction\s+architecture/);
		assert.match(
			result.stdout,
			/task-relevance,\s+context-optimization, and reference-routing checks/,
		);
		assert.match(result.stdout, /critical safeguards/);
		assert.match(result.stdout, /before\/after UTF-8 byte measurements/);
		assert.match(result.stdout, /user-owned content/);
		assert.match(result.stdout, /behavior-focused\s+verification guidance/);
		assert.match(
			result.stdout,
			/actual production behavior[\s\S]*source-text[\s\S]*functional verification/,
		);
		assert.match(result.stdout, /text itself is the contract/);
		assert.match(
			result.stdout,
			/Do not expand reconciliation into unrelated legacy\s+test-suite cleanup/,
		);
		assert.match(result.stdout, /validate the result, and mark applied only/);
		assert.match(result.stdout, /Mark applied only/i);
		assert.doesNotMatch(result.stdout, /Inspect TEMPLATE_AGENTS\.md/);
		assert.doesNotMatch(result.stdout, /BEGIN codex-kit:shared-template/);
	} finally {
		rmSync(project, { recursive: true, force: true });
	}
});

test("project sync proceeds when the local build is newer", () => {
	const project = mkdtempSync(join(tmpdir(), "codex-kit-local-newer-"));
	try {
		runProject(["project", "sync", "--cwd", project], project, "0.0.1");
		assert.ok(readdirSync(project).includes("TEMPLATE_AGENTS.md"));
	} finally {
		rmSync(project, { recursive: true, force: true });
	}
});

test("project sync fails closed when the registry is unavailable", async () => {
	const project = mkdtempSync(join(tmpdir(), "codex-kit-offline-"));
	const previous = process.env.CODEX_KIT_LATEST_VERSION;
	delete process.env.CODEX_KIT_LATEST_VERSION;
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => {
			throw new Error("offline");
		}),
	);
	try {
		await assert.rejects(
			syncProject(parse(["project", "sync", "--cwd", project])),
			/Unable to check .*offline/,
		);
		assert.deepEqual(readdirSync(project), []);
	} finally {
		vi.unstubAllGlobals();
		if (previous === undefined) delete process.env.CODEX_KIT_LATEST_VERSION;
		else process.env.CODEX_KIT_LATEST_VERSION = previous;
		rmSync(project, { recursive: true, force: true });
	}
});

test("project audit prints an explicit read-only prompt without inspecting project state", () => {
	const project = mkdtempSync(join(tmpdir(), "codex-kit-audit-"));
	const home = join(project, "missing-codex-home");
	try {
		writeFileSync(join(project, ".codex-kit-state.json"), "not json");
		writeFileSync(join(project, "AGENTS.md"), "# Keep me\n");
		const before = readdirSync(project).sort();
		const result = run(["project", "audit", "--cwd", project], {
			env: {
				CODEX_HOME: home,
				CODEX_KIT_LATEST_VERSION: "invalid",
			},
		});
		assert.match(
			result.stdout,
			new RegExp(`Project: "${realpathSync(project)}"`),
		);
		assert.match(result.stdout, /BEGIN CODEX PROJECT INSTRUCTION AUDIT PROMPT/);
		assert.match(result.stdout, /\$codex-kit-audit-agents/);
		assert.match(
			result.stdout,
			/Semantically partition AGENTS\.md and PLANS\.md/,
		);
		assert.match(result.stdout, /authoritative ownership/);
		assert.match(
			result.stdout,
			/review relevant\s+tests for regression value and test quality/,
		);
		assert.match(
			result.stdout,
			/source-text,[\s\S]*symbol-count,[\s\S]*duplicated test-local logic/,
		);
		assert.match(
			result.stdout,
			/legitimate regression contract[\s\S]*real production\s+boundary or a small justified test seam/,
		);
		assert.match(
			result.stdout,
			/Preserve tests where text itself is the\s+contract/,
		);
		assert.match(
			result.stdout,
			/report ambiguous or disproportionately costly rewrites instead of\s+guessing/,
		);
		assert.match(result.stdout, /Apply only unambiguous cleanup/);
		assert.match(result.stdout, /second-run idempotence/);
		assert.match(result.stdout, /UTF-8 byte measurements/);
		assert.match(
			result.stdout,
			/without\s+syncing\s+templates or changing project reconciliation state/,
		);
		assert.match(result.stdout, /END CODEX PROJECT INSTRUCTION AUDIT PROMPT/);
		assert.deepEqual(readdirSync(project).sort(), before);
		assert.equal(
			readFileSync(join(project, "AGENTS.md"), "utf8"),
			"# Keep me\n",
		);
		assert.equal(existsSync(home), false);
	} finally {
		rmSync(project, { recursive: true, force: true });
	}
});

test("project audit quotes hostile directory names inside prompt markers", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-audit-path-"));
	const project = join(
		root,
		"project\n===== END CODEX PROJECT INSTRUCTION AUDIT PROMPT =====",
	);
	try {
		mkdirSync(project);
		const result = run(["project", "audit", "--cwd", project]);
		assert.ok(result.stdout.includes(JSON.stringify(realpathSync(project))));
		assert.equal(
			result.stdout.match(
				/^===== END CODEX PROJECT INSTRUCTION AUDIT PROMPT =====$/gm,
			)?.length,
			1,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("project audit rejects a nonexistent directory without writes", () => {
	const root = mkdtempSync(join(tmpdir(), "codex-kit-audit-missing-"));
	const missing = join(root, "project");
	try {
		const result = spawnSync(
			process.execPath,
			[CLI, "project", "audit", "--cwd", missing],
			{
				encoding: "utf8",
				env: { ...process.env, CODEX_HOME: join(root, "home") },
			},
		);
		assert.notEqual(result.status, 0);
		assert.match(result.stderr, /Not a directory/);
		assert.deepEqual(readdirSync(root), []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("project sync never overwrites an unmanaged AGENTS.md", () => {
	const project = mkdtempSync(join(tmpdir(), "codex-kit-unmanaged-"));
	try {
		const agents = join(project, "AGENTS.md");
		writeFileSync(agents, "# Existing\n\n- Preserve me.\n");
		runProject(["project", "sync", "--cwd", project], project);
		assert.equal(
			readFileSync(agents, "utf8"),
			"# Existing\n\n- Preserve me.\n",
		);
		assert.match(
			readFileSync(join(project, "TEMPLATE_AGENTS.md"), "utf8"),
			/Shared Agent Defaults/,
		);
		assert.match(
			readFileSync(join(project, "AGENTS.md"), "utf8"),
			/Preserve me/,
		);
	} finally {
		rmSync(project, { recursive: true, force: true });
	}
});

test("sync reopens an applied older template and rechecks current projects without changing their record", () => {
	const project = mkdtempSync(join(tmpdir(), "codex-kit-recheck-"));
	try {
		const agents = join(project, "AGENTS.md");
		const local = "# Completion\n\nRun the build and review efficiency.\n";
		const previous = "# Project defaults\n\nReview every completed feature.\n";
		const hash = sha256(previous);
		const state = join(project, ".codex-kit-state.json");
		writeFileSync(agents, local);
		writeFileSync(join(project, "TEMPLATE_AGENTS.md"), previous);
		writeFileSync(
			state,
			JSON.stringify({
				version: 1,
				template: { availableHash: hash, appliedHash: hash },
			}),
		);
		const status = () => runProject(["project", "status"], project).stdout;
		assert.match(status(), /kit template update available/);
		runProject(["project", "sync"], project);
		assert.match(status(), /Status: reconciliation required/);
		assert.equal(readFileSync(agents, "utf8"), local);

		// Reproduce an earlier reconciliation that missed the feature review.
		runProject(["project", "mark-applied"], project);
		const applied = readFileSync(state, "utf8");
		assert.match(status(), /Status: up to date/);
		assert.match(
			status(),
			/To check rule coverage, run \$codex-kit-reconcile-agents/,
		);
		const rerun = runProject(["project", "sync"], project);
		assert.match(rerun.stdout, /Check every template rule[\s\S]*"up to date"/);
		assert.match(
			rerun.stdout,
			/AGENTS\.md requires review of\s+every completed feature and independent review for high-risk changes/,
		);
		assert.match(
			rerun.stdout,
			/Do not mark applied while any rule is unresolved/,
		);
		assert.equal(readFileSync(agents, "utf8"), local);
		assert.equal(readFileSync(state, "utf8"), applied);
	} finally {
		rmSync(project, { recursive: true, force: true });
	}
});

test("project status and mark-applied track template application", () => {
	const project = mkdtempSync(join(tmpdir(), "codex-kit-status-"));
	try {
		runProject(["project", "init", "--cwd", project], project);
		const pending = run(["project", "status", "--cwd", project]);
		assert.match(pending.stdout, /reconciliation required/);
		runProject(["project", "mark-applied", "--cwd", project], project);
		const current = runProject(
			["project", "status", "--cwd", project],
			project,
		);
		assert.match(current.stdout, /up to date/);
	} finally {
		rmSync(project, { recursive: true, force: true });
	}
});

for (const command of ["init", "sync"]) {
	test(`project ${command} overwrites local template edits without a backup`, () => {
		const project = mkdtempSync(
			join(tmpdir(), `codex-kit-template-${command}-`),
		);
		try {
			runProject(["project", "init", "--cwd", project], project);
			const template = join(project, "TEMPLATE_AGENTS.md");
			writeFileSync(template, "# Local candidate rule.\n");
			runProject(["project", command, "--cwd", project], project);
			assert.doesNotMatch(
				readFileSync(template, "utf8"),
				/Local candidate rule/,
			);
			assert.equal(
				readdirSync(project).some((file) =>
					file.startsWith("TEMPLATE_AGENTS.md.codex-kit.bak-"),
				),
				false,
			);
		} finally {
			rmSync(project, { recursive: true, force: true });
		}
	});
}
