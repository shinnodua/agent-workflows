import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { run } from "./workflows-test-helpers.mjs";

test("runtime-specific role models sync and survive legacy updates", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-models-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	config.agentModels["tech-lead"] = {
		antigravity: "pro",
		claude: "example-claude-v2",
	};
	config.agentModels["frontend-developer"] = {
		antigravity: "flash",
		claude: "example-ui-3",
	};
	fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

	const firstSync = run(root, "agents", "sync", "--format", "antigravity");
	assert.equal(firstSync.status, 0, firstSync.stderr);
	assert.match(
		firstSync.stdout,
		/tech-lead: antigravity=pro, claude=example-claude-v2 \(updated/,
	);
	for (const [role, agentsModel, claudeModel] of [
		["frontend-developer", "flash", "example-ui-3"],
		["project-manager", "inherit", "inherit"],
	]) {
		assert.match(
			fs.readFileSync(
				path.join(root, `.agents/agents/${role}/agent.md`),
				"utf8",
			),
			new RegExp(`^model: ${agentsModel}$`, "m"),
		);
		assert.match(
			fs.readFileSync(path.join(root, `.claude/agents/${role}.md`), "utf8"),
			new RegExp(`^model: ${claudeModel}$`, "m"),
		);
	}
	assert.match(
		fs.readFileSync(
			path.join(root, ".agents/agents/tech-lead/agent.md"),
			"utf8",
		),
		/^model: pro$/m,
	);
	assert.match(
		fs.readFileSync(path.join(root, ".claude/agents/tech-lead.md"), "utf8"),
		/^model: example-claude-v2$/m,
	);
	assert.match(
		run(root, "agents", "sync", "--format", "antigravity").stdout,
		/already up to date/,
	);

	const manifestPath = path.join(root, ".agent-workflows/manifest.json");
	const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
	manifest.managedPaths.push("workspace.config.json");
	fs.writeFileSync(manifestPath, JSON.stringify(manifest));
	assert.equal(run(root, "update").status, 0);
	assert.equal(
		JSON.parse(fs.readFileSync(configPath, "utf8")).agentModels["tech-lead"]
			.antigravity,
		"pro",
	);
	assert.match(
		fs.readFileSync(path.join(root, ".claude/agents/tech-lead.md"), "utf8"),
		/^model: example-claude-v2$/m,
	);

	config.agentModels["tech-lead"] = "inherit";
	fs.writeFileSync(configPath, JSON.stringify(config));
	assert.equal(run(root, "agents", "sync").status, 0);
	assert.match(
		fs.readFileSync(
			path.join(root, ".agents/agents/tech-lead/agent.md"),
			"utf8",
		),
		/^model: inherit$/m,
	);
});

test("legacy agents and claude model objects remain readable during update", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-legacy-models-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	config.agentModels["tech-lead"] = {
		agents: "inherit",
		claude: "sonnet",
	};
	config.workflowModels = {
		planning: {
			"tech-lead": { agents: "inherit", claude: "opus" },
		},
	};
	fs.writeFileSync(configPath, JSON.stringify(config));
	const update = run(root, "update");
	assert.equal(update.status, 0, update.stderr);
	assert.match(
		fs.readFileSync(
			path.join(root, ".agents/agents/tech-lead/agent.md"),
			"utf8",
		),
		/^model: inherit$/m,
	);
	assert.match(
		fs.readFileSync(path.join(root, ".claude/agents/tech-lead.md"), "utf8"),
		/^model: sonnet$/m,
	);
	const resolve = (format) => {
		const result = run(
			root,
			"agents",
			"resolve",
			"planning",
			"tech-lead",
			"--format",
			format,
			"--json",
		);
		assert.equal(result.status, 0, result.stderr);
		return JSON.parse(result.stdout).model;
	};
	assert.equal(resolve("agents"), "inherit");
	assert.equal(resolve("claude"), "opus");
});

test("invalid role model configuration leaves agent definitions unchanged", (context) => {
	const root = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-models-"),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	const agentPath = path.join(root, ".agents/agents/tech-lead/agent.md");
	const before = fs.readFileSync(agentPath, "utf8");
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	config.agentModels["tech-lead"] = "invalid model\nname";
	fs.writeFileSync(configPath, JSON.stringify(config));
	const invalidValue = run(root, "agents", "sync");
	assert.equal(invalidValue.status, 1);
	assert.match(invalidValue.stderr, /agentModels\.tech-lead has invalid model/);
	assert.equal(fs.readFileSync(agentPath, "utf8"), before);
	assert.equal(run(root, "update").status, 1);
	assert.equal(fs.readFileSync(agentPath, "utf8"), before);

	config.agentModels["tech-lead"] = "inherit";
	config.agentModels.unknown = "inherit";
	fs.writeFileSync(configPath, JSON.stringify(config));
	assert.match(run(root, "agents", "sync").stderr, /unknown role/);
	assert.equal(fs.readFileSync(agentPath, "utf8"), before);
	config.agentModels = null;
	fs.writeFileSync(configPath, JSON.stringify(config));
	assert.match(
		run(root, "agents", "sync").stderr,
		/agentModels must be an object/,
	);
	assert.equal(fs.readFileSync(agentPath, "utf8"), before);
	fs.writeFileSync(configPath, "{broken");
	assert.match(run(root, "agents", "sync").stderr, /could not be read as JSON/);
	assert.equal(fs.readFileSync(agentPath, "utf8"), before);
});

test("workflow steps override role models with source attribution", (context) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-steps-"));
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	config.agentModels["tech-lead"] = {
		antigravity: "flash",
		claude: "base-claude",
	};
	config.workflowModels = {
		planning: {
			default: { antigravity: "pro" },
			"tech-lead": { antigravity: "flash", claude: "planning-claude" },
		},
		coding: { "tech-lead": { antigravity: "pro" } },
		"code-review": {
			default: { antigravity: "flash" },
			security: { antigravity: "pro" },
		},
		validation: { "tech-lead": { antigravity: "inherit" } },
	};
	fs.writeFileSync(configPath, JSON.stringify(config));
	const resolve = (step, role, format) => {
		const result = run(
			root,
			"agents",
			"resolve",
			step,
			role,
			"--format",
			format,
			"--json",
		);
		assert.equal(result.status, 0, result.stderr);
		return JSON.parse(result.stdout);
	};
	assert.deepEqual(resolve("planning", "tech-lead", "antigravity"), {
		step: "planning",
		role: "tech-lead",
		format: "antigravity",
		model: "flash",
		source: "workflowModels.planning.tech-lead",
	});
	assert.equal(
		resolve("planning", "tech-lead", "claude").model,
		"planning-claude",
	);
	assert.equal(resolve("coding", "tech-lead", "antigravity").model, "pro");
	assert.deepEqual(resolve("code-review", "security", "antigravity"), {
		step: "code-review",
		role: "security",
		format: "antigravity",
		model: "pro",
		source: "workflowModels.code-review.security",
	});
	assert.equal(
		resolve("code-review", "tech-lead", "antigravity").model,
		"flash",
	);
	assert.equal(
		resolve("planning", "frontend-developer", "antigravity").model,
		"pro",
	);
	assert.equal(resolve("research", "tech-lead", "antigravity").model, "flash");
	assert.deepEqual(
		[
			resolve("validation", "tech-lead", "antigravity").model,
			resolve("validation", "tech-lead", "antigravity").source,
		],
		["inherit", "workflowModels.validation.tech-lead"],
	);
	assert.match(
		run(
			root,
			"agents",
			"resolve",
			"planning",
			"tech-lead",
			"--format",
			"antigravity",
		).stdout,
		/flash \(source: workflowModels\.planning\.tech-lead; runtime: antigravity\)/,
	);
	assert.match(
		run(root, "agents", "resolve", "unknown", "tech-lead", "--format", "agents")
			.stderr,
		/Unknown workflow step/,
	);
	assert.match(
		run(root, "agents", "resolve", "planning", "unknown", "--format", "agents")
			.stderr,
		/Unknown agent role/,
	);
	assert.match(
		run(root, "agents", "resolve", "planning", "tech-lead", "--format", "other")
			.stderr,
		/--format must be codex, antigravity, or claude/,
	);
});
