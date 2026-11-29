import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { run } from "./workflows-test-helpers.mjs";

test("invalid workflow override fails before agent files change", (context) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-steps-"));
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	const agentPath = path.join(root, ".agents/agents/tech-lead/agent.md");
	const before = fs.readFileSync(agentPath, "utf8");
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	config.workflowModels = { planning: { "tech-lead": { agents: "partial" } } };
	fs.writeFileSync(configPath, JSON.stringify(config));
	assert.match(
		run(root, "agents", "sync").stderr,
		/workflowModels\.planning\.tech-lead must use codex, antigravity, and\/or claude model keys/,
	);
	assert.equal(run(root, "update").status, 1);
	assert.equal(fs.readFileSync(agentPath, "utf8"), before);
	config.workflowModels = { unknown: { default: "inherit" } };
	fs.writeFileSync(configPath, JSON.stringify(config));
	assert.match(run(root, "agents", "sync").stderr, /unknown step/);
	assert.equal(fs.readFileSync(agentPath, "utf8"), before);
});

test("Antigravity model tiers are listed and invalid tiers fall back to inherit", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-antigravity-models-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	config.workflowModels = {
		coding: { "tech-lead": { antigravity: "enterprise" } },
	};
	fs.writeFileSync(configPath, JSON.stringify(config));
	const invalidModel = run(
		root,
		"agents",
		"resolve",
		"coding",
		"tech-lead",
		"--format",
		"antigravity",
		"--json",
	);
	assert.equal(invalidModel.status, 0, invalidModel.stderr);
	assert.match(invalidModel.stderr, /not a supported Antigravity model tier/);
	assert.deepEqual(JSON.parse(invalidModel.stdout), {
		step: "coding",
		role: "tech-lead",
		format: "antigravity",
		model: "inherit",
		source: "invalid model fallback (runtime default)",
	});
	const models = run(
		root,
		"agents",
		"models",
		"--format",
		"antigravity",
		"--json",
	);
	assert.deepEqual(JSON.parse(models.stdout), {
		format: "antigravity",
		models: ["inherit", "flash", "pro"],
	});
});

test("update backfills visible model defaults in legacy configs without replacing choices", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-upgrade-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	fs.writeFileSync(
		configPath,
		JSON.stringify({
			projectName: "Legacy project",
			customSetting: { keep: true },
		}),
	);
	const first = run(root, "update");
	assert.equal(first.status, 0, first.stderr);
	assert.match(first.stdout, /Added missing model defaults/);
	const migrated = JSON.parse(fs.readFileSync(configPath, "utf8"));
	assert.equal(migrated.projectName, "Legacy project");
	assert.deepEqual(migrated.customSetting, { keep: true });
	const inheritedModels = {
		codex: "inherit",
		antigravity: "inherit",
		claude: "inherit",
	};
	assert.deepEqual(migrated.agentModels, {
		"project-manager": inheritedModels,
		"tech-lead": inheritedModels,
		"ui-ux-designer": inheritedModels,
		"backend-developer": inheritedModels,
		"frontend-developer": inheritedModels,
		security: inheritedModels,
	});
	assert.deepEqual(migrated.workflowModels, { planning: {}, coding: {} });

	fs.writeFileSync(
		configPath,
		JSON.stringify({
			projectName: "Legacy project",
			customSetting: { keep: true },
			agentModels: { "tech-lead": "chosen-model" },
			workflowModels: { planning: { "tech-lead": "planning-model" } },
		}),
	);
	const second = run(root, "update");
	assert.equal(second.status, 0, second.stderr);
	const partial = JSON.parse(fs.readFileSync(configPath, "utf8"));
	assert.equal(partial.agentModels["tech-lead"], "chosen-model");
	assert.deepEqual(partial.agentModels["backend-developer"], inheritedModels);
	assert.equal(partial.workflowModels.planning["tech-lead"], "planning-model");
	assert.deepEqual(partial.workflowModels.coding, {});
	const textAfterMigration = fs.readFileSync(configPath, "utf8");
	const third = run(root, "update");
	assert.equal(third.status, 0, third.stderr);
	assert.doesNotMatch(third.stdout, /Added missing model defaults/);
	assert.equal(fs.readFileSync(configPath, "utf8"), textAfterMigration);
});
