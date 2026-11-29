import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { run } from "./workflows-test-helpers.mjs";

test("workspace check accepts formatting differences without changing files", (context) => {
	// Resolve macOS temp aliases so Biome loads the fixture's actual config.
	const root = fs.realpathSync(
		fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-check-")),
	);
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const configPath = path.join(root, "workspace.config.json");
	const config = {
		artifactDirectories: ["prds", "plans", "designs", "research", "docs"],
	};
	for (const content of [
		JSON.stringify(config),
		JSON.stringify(config, null, 2),
	]) {
		fs.writeFileSync(configPath, content);
		const result = run(root, "check");
		assert.equal(result.status, 0, result.stdout + result.stderr);
		assert.equal(fs.readFileSync(configPath, "utf8"), content);
	}

	const biomeConfig = JSON.stringify({
		formatter: { enabled: true },
		overrides: [
			{ includes: ["workspace.config.json"], formatter: { enabled: true } },
		],
		linter: {
			rules: { preset: "recommended", suspicious: { noDebugger: "error" } },
		},
	});
	fs.writeFileSync(path.join(root, "biome.json"), biomeConfig);
	const sourcePath = path.join(root, "example.js");
	const source = 'export const value={name:"example"}';
	fs.writeFileSync(sourcePath, source);
	const result = run(root, "check");
	assert.equal(result.status, 0, result.stdout + result.stderr);
	assert.equal(fs.readFileSync(sourcePath, "utf8"), source);
	assert.equal(
		fs.readFileSync(path.join(root, "biome.json"), "utf8"),
		biomeConfig,
	);

	// Consumer lint rules must still reject actual code problems.
	fs.writeFileSync(sourcePath, "debugger;\n");
	const invalidSource = run(root, "check");
	assert.equal(invalidSource.status, 1);
	assert.match(invalidSource.stdout + invalidSource.stderr, /noDebugger/);
	assert.equal(fs.readFileSync(sourcePath, "utf8"), "debugger;\n");

	fs.writeFileSync(sourcePath, "export const value = ;\n");
	const invalidSyntax = run(root, "check");
	assert.equal(invalidSyntax.status, 1);
	assert.match(invalidSyntax.stdout + invalidSyntax.stderr, /parse/);
	assert.equal(fs.readFileSync(sourcePath, "utf8"), "export const value = ;\n");
});

test("workspace check preserves syntax, settings, and integrity failures", (context) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-check-"));
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const configPath = path.join(root, "workspace.config.json");
	for (const [content, diagnostic] of [
		["{broken", /could not be read as JSON/],
		['{"autoMode":{"enabled":"yes"}}', /invalid autoMode configuration/],
	]) {
		fs.writeFileSync(configPath, content);
		const result = run(root, "check");
		assert.equal(result.status, 1);
		assert.match(result.stderr, diagnostic);
		assert.equal(fs.readFileSync(configPath, "utf8"), content);
	}
	fs.writeFileSync(configPath, '{"artifactDirectories":["prds"]}');
	fs.mkdirSync(path.join(root, "prds"));
	const artifact =
		"# Fixture\n\n- PRD ID: `PRD-20261102-duplicate`\n- Status: `draft`\n";
	for (const name of ["first.md", "second.md"]) {
		fs.writeFileSync(path.join(root, "prds", name), artifact);
	}
	const invalidArtifacts = run(root, "check");
	assert.equal(invalidArtifacts.status, 1);
	assert.match(
		invalidArtifacts.stdout + invalidArtifacts.stderr,
		/Duplicate artifact ID/,
	);
});

test("workspace check validates model config keys and values", (context) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-check-"));
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const configPath = path.join(root, "workspace.config.json");

	fs.writeFileSync(
		configPath,
		JSON.stringify({ agentModels: { "unknown-role": "inherit" } }, null, 2),
	);
	const invalidRole = run(root, "check");
	assert.equal(invalidRole.status, 1);
	assert.match(invalidRole.stderr, /unknown role "unknown-role"/);

	fs.writeFileSync(
		configPath,
		JSON.stringify({ agentModels: { "tech-lead": "" } }, null, 2),
	);
	const invalidModel = run(root, "check");
	assert.equal(invalidModel.status, 1);
	assert.match(invalidModel.stderr, /invalid model/);
});

test("auto mode persists in workspace config and survives workflow updates", (context) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-auto-"));
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const configPath = path.join(root, "workspace.config.json");

	assert.match(run(root, "auto", "status").stdout, /Auto mode: off/);
	assert.equal(
		JSON.parse(fs.readFileSync(configPath, "utf8")).autoMode.enabled,
		false,
	);
	assert.equal(run(root, "init").status, 0);
	assert.equal(run(root, "auto", "on").status, 0);
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	config.projectNote = "keep this";
	fs.writeFileSync(configPath, JSON.stringify(config));
	assert.equal(run(root, "update").status, 0);
	assert.match(run(root, "auto", "status").stdout, /Auto mode: on/);
	assert.equal(
		JSON.parse(fs.readFileSync(configPath, "utf8")).projectNote,
		"keep this",
	);
	assert.match(run(root, "auto", "toggle").stdout, /Auto mode: off/);
	assert.match(run(root, "auto", "toggle").stdout, /Auto mode: on/);
	assert.match(run(root, "auto", "off").stdout, /Auto mode: off/);
	assert.equal(
		fs.existsSync(path.join(root, ".codex/prompts/auto-mode.md")),
		true,
	);
	assert.equal(
		fs.existsSync(path.join(root, ".claude/skills/auto-mode/SKILL.md")),
		true,
	);
});

test("legacy auto mode migrates to workspace config and keeps unrelated metadata", (context) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-auto-"));
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	assert.equal(run(root, "init").status, 0);
	const configPath = path.join(root, "workspace.config.json");
	const configBeforeMigration = JSON.parse(fs.readFileSync(configPath, "utf8"));
	delete configBeforeMigration.autoMode;
	fs.writeFileSync(configPath, JSON.stringify(configBeforeMigration));
	const legacyPath = path.join(root, ".agent-workflows/metadata.json");
	fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
	fs.writeFileSync(
		legacyPath,
		JSON.stringify({
			autoMode: { enabled: true, updatedAt: "2026-10-01T08:39:26.255Z" },
			projectNote: "preserve me",
		}),
	);
	assert.equal(run(root, "update").status, 0);
	const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
	assert.deepEqual(config.autoMode, {
		enabled: true,
		updatedAt: "2026-10-01T08:39:26.255Z",
	});
	assert.deepEqual(JSON.parse(fs.readFileSync(legacyPath, "utf8")), {
		projectNote: "preserve me",
	});
	assert.match(run(root, "auto", "status").stdout, /Auto mode: on/);

	const explicitConfig = { ...config, autoMode: { enabled: false } };
	fs.writeFileSync(configPath, JSON.stringify(explicitConfig));
	fs.writeFileSync(
		legacyPath,
		JSON.stringify({ autoMode: { enabled: true }, projectNote: "keep me too" }),
	);
	assert.equal(run(root, "update").status, 0);
	assert.match(run(root, "auto", "status").stdout, /Auto mode: off/);
	assert.deepEqual(JSON.parse(fs.readFileSync(legacyPath, "utf8")), {
		projectNote: "keep me too",
	});

	const freshRoot = fs.mkdtempSync(
		path.join(os.tmpdir(), "agent-workflows-auto-init-"),
	);
	context.after(() => fs.rmSync(freshRoot, { recursive: true, force: true }));
	const freshLegacyPath = path.join(
		freshRoot,
		".agent-workflows/metadata.json",
	);
	fs.mkdirSync(path.dirname(freshLegacyPath), { recursive: true });
	fs.writeFileSync(
		freshLegacyPath,
		JSON.stringify({ autoMode: { enabled: true } }),
	);
	assert.equal(run(freshRoot, "init").status, 0);
	assert.equal(
		JSON.parse(
			fs.readFileSync(path.join(freshRoot, "workspace.config.json"), "utf8"),
		).autoMode.enabled,
		true,
	);
	assert.equal(fs.existsSync(freshLegacyPath), false);
});

test("invalid auto mode config fails closed without overwriting it", (context) => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-workflows-auto-"));
	context.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const target = path.join(root, "workspace.config.json");
	fs.writeFileSync(target, '{"autoMode":{"enabled":"yes"}}');
	const result = run(root, "auto", "on");
	assert.equal(result.status, 1);
	assert.match(result.stderr, /invalid autoMode configuration/);
	assert.equal(
		fs.readFileSync(target, "utf8"),
		'{"autoMode":{"enabled":"yes"}}',
	);
	fs.writeFileSync(target, "{broken");
	const malformed = run(root, "auto", "status");
	assert.equal(malformed.status, 1);
	assert.match(malformed.stderr, /could not be read as JSON/);
});
