import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { run } from "./workflows-test-helpers.mjs";

test("add-project discovery installs and updates without replacing project data", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-add-project-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const initialized = run(root, "init");
	assert.equal(initialized.status, 0, initialized.stderr);
	for (const relative of [
		".agents/skills/add-project/SKILL.md",
		".agents/skills/add-project/references/save-protocol.md",
		".codex/prompts/add-project.md",
		".claude/skills/add-project/SKILL.md",
		"commands/add-project.md",
	]) {
		assert.equal(fs.existsSync(path.join(root, relative)), true, relative);
	}
	const profilePath = path.join(root, "project/repositories.json");
	const profile = { repositories: [], custom: "keep developer configuration" };
	fs.writeFileSync(profilePath, JSON.stringify(profile));
	const refreshed = run(root, "update");
	assert.equal(refreshed.status, 0, refreshed.stderr);
	assert.deepEqual(JSON.parse(fs.readFileSync(profilePath, "utf8")), profile);
	const skillShim = fs.readFileSync(
		path.join(root, ".agents/skills/add-project/SKILL.md"),
		"utf8",
	);
	assert.match(skillShim, /packaged/i);
	assert.match(skillShim, /add-project/);
	assert.equal(
		fs.existsSync(path.join(root, "scripts/add-project.mjs")),
		false,
	);
});

test("packaged add-project helper targets a consumer rather than the source template", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-add-consumer-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const sourceProfile = fileURLToPath(
		new URL("../project/repositories.json", import.meta.url),
	);
	const sourceBefore = fs.readFileSync(sourceProfile, "utf8");
	assert.equal(run(root, "init").status, 0);
	const initializedGit = spawnSync("git", ["init", root], { encoding: "utf8" });
	assert.equal(initializedGit.status, 0, initializedGit.stderr);
	const profilePath = path.join(root, "project/repositories.json");
	const profileBefore = fs.readFileSync(profilePath, "utf8");
	const request = path.join(root, "empty-request.json");
	fs.writeFileSync(request, JSON.stringify({ entries: [] }));
	const helper = fileURLToPath(
		new URL("../scripts/add-project.mjs", import.meta.url),
	);
	const result = spawnSync(
		process.execPath,
		[helper, "save", "--root", root, "--request", request],
		{
			cwd: root,
			encoding: "utf8",
		},
	);
	assert.equal(result.status, 0, result.stdout + result.stderr);
	assert.equal(JSON.parse(result.stdout).status, "empty");
	assert.equal(fs.readFileSync(profilePath, "utf8"), profileBefore);
	assert.equal(fs.readFileSync(sourceProfile, "utf8"), sourceBefore);
	assert.equal(fs.existsSync(path.join(root, ".gitmodules")), false);
});

test("security discovery, legacy migration, and model resolution stay integrated", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-security-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const initialized = run(root, "init");
	assert.equal(initialized.status, 0, initialized.stdout + initialized.stderr);
	const configPath = path.join(root, "workspace.config.json");
	const readConfig = () => JSON.parse(fs.readFileSync(configPath, "utf8"));
	const inherited = {
		codex: "inherit",
		antigravity: "inherit",
		claude: "inherit",
	};
	assert.deepEqual(readConfig().agentModels.security, inherited);
	const discovery = [
		"roles/security.md",
		".agents/agents/security/agent.md",
		".claude/agents/security.md",
		".agents/skills/security-review/SKILL.md",
		".agents/skills/security-review/agents/openai.yaml",
		".codex/prompts/security-review.md",
		".claude/skills/security-review/SKILL.md",
		"commands/security-review.md",
	];
	for (const relative of discovery) {
		assert.ok(fs.existsSync(path.join(root, relative)), relative);
	}
	// Simulate a consuming workspace from before Security was introduced.
	const legacy = readConfig();
	delete legacy.agentModels.security;
	legacy.agentModels["tech-lead"] = { antigravity: "pro", claude: "sonnet" };
	legacy.workflowModels.planning = { "tech-lead": { antigravity: "flash" } };
	legacy.projectNote = "preserve";
	fs.writeFileSync(configPath, JSON.stringify(legacy));
	for (const relative of discovery) fs.rmSync(path.join(root, relative));
	const updated = run(root, "update");
	assert.equal(updated.status, 0, updated.stdout + updated.stderr);
	const migrated = readConfig();
	assert.deepEqual(migrated.agentModels.security, inherited);
	assert.deepEqual(
		migrated.agentModels["tech-lead"],
		legacy.agentModels["tech-lead"],
	);
	assert.deepEqual(
		migrated.workflowModels.planning,
		legacy.workflowModels.planning,
	);
	assert.equal(migrated.projectNote, "preserve");
	for (const relative of discovery)
		assert.ok(fs.existsSync(path.join(root, relative)), relative);

	migrated.agentModels.security = { antigravity: "pro", claude: "sonnet" };
	migrated.workflowModels.research = { default: { antigravity: "flash" } };
	migrated.workflowModels.planning.security = { antigravity: "inherit" };
	fs.writeFileSync(configPath, JSON.stringify(migrated));
	const resolve = (step) => {
		const result = run(
			root,
			"agents",
			"resolve",
			step,
			"security",
			"--format",
			"antigravity",
			"--json",
		);
		assert.equal(result.status, 0, result.stderr);
		return JSON.parse(result.stdout);
	};
	assert.equal(resolve("meeting").model, "pro");
	assert.equal(resolve("prd").model, "pro");
	assert.equal(resolve("validation").model, "pro");
	assert.equal(resolve("research").model, "flash");
	assert.equal(resolve("planning").model, "inherit");
	const synced = run(root, "agents", "sync", "--format", "antigravity");
	assert.equal(synced.status, 0, synced.stderr);
	assert.match(
		fs.readFileSync(
			path.join(root, ".agents/agents/security/agent.md"),
			"utf8",
		),
		/^model: pro$/m,
	);
	assert.match(
		fs.readFileSync(path.join(root, ".claude/agents/security.md"), "utf8"),
		/^model: sonnet$/m,
	);
	const refreshed = run(root, "update");
	assert.equal(refreshed.status, 0, refreshed.stderr);
	assert.deepEqual(
		readConfig().agentModels.security,
		migrated.agentModels.security,
	);
	assert.deepEqual(readConfig().workflowModels, migrated.workflowModels);
	const codex = run(
		root,
		"agents",
		"resolve",
		"meeting",
		"security",
		"--format",
		"codex",
		"--json",
	);
	assert.equal(codex.status, 0, codex.stderr);
	assert.equal(JSON.parse(codex.stdout).model, "inherit");
	assert.match(
		fs.readFileSync(
			path.join(root, ".agents/agents/security/agent.md"),
			"utf8",
		),
		/^model: inherit$/m,
	);
});
