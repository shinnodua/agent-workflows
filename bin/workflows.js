#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { officeCommand } from "./office-sessions.mjs";
import { taskSummaryCheckpointCommand } from "./task-summary-checkpoints.mjs";
import { taskSummaryUsageCommand } from "./task-summary-usage.mjs";
import {
	cleanupLegacyAutoMode,
	loadManifest,
	managedPaths,
	mergePackageScripts,
	packageRoot,
	prepareWorkspaceConfig,
	readJson,
	readWorkspaceConfig,
	scaffoldOnlyPaths,
	validateAutoModeConfig,
	writeManifest,
	writeWorkspaceConfig,
} from "./workflows-config.mjs";
import {
	listAgentModels,
	readModelConfiguration,
	resolveAgentModelCommand,
	syncAgentModels,
	syncAgentModelsCommand,
} from "./workflows-models.mjs";
import { copyPaths } from "./workflows-shims.mjs";

const require = createRequire(import.meta.url);

const [, , command = "help", ...args] = process.argv;

try {
	if (command === "init") {
		initWorkspace(resolveRoot(args));
	} else if (command === "update") {
		updateWorkspace(resolveRoot(args));
	} else if (command === "dashboard") {
		startDashboard(resolveRoot(args), args);
	} else if (command === "integrity") {
		runPackagedScript("scripts/workspace-integrity.ts", resolveRoot(args));
	} else if (command === "check") {
		runCheck(resolveRoot(args));
	} else if (command === "auto") {
		autoMode(resolveRoot(args), passthroughArgs(args));
	} else if (command === "office") {
		console.log(
			JSON.stringify(
				officeCommand(resolveRoot(args), passthroughArgs(args)),
				null,
				2,
			),
		);
	} else if (command === "summary") {
		const summaryArgs = passthroughArgs(args);
		if (["usage", "totals"].includes(summaryArgs[0])) {
			taskSummaryUsageCommand(summaryArgs);
		} else {
			console.log(
				JSON.stringify(
					taskSummaryCheckpointCommand(resolveRoot(args), summaryArgs),
					null,
					2,
				),
			);
		}
	} else if (command === "agents") {
		const agentArgs = passthroughArgs(args);
		if (agentArgs.length === 1 && agentArgs[0] === "sync") {
			syncAgentModels(resolveRoot(args));
		} else if (agentArgs[0] === "sync") {
			syncAgentModelsCommand(resolveRoot(args), agentArgs.slice(1));
		} else if (agentArgs[0] === "models") {
			listAgentModels(agentArgs.slice(1));
		} else if (agentArgs[0] === "resolve") {
			resolveAgentModelCommand(resolveRoot(args), agentArgs.slice(1));
		} else {
			throw new Error(
				"Usage: workflows agents sync [--format <codex|antigravity>] | models --format <runtime> | resolve <step> <role> --format <runtime> [--json] [--root <path>].",
			);
		}
	} else {
		printHelp();
	}
} catch (error) {
	console.error(
		`workflows: ${error instanceof Error ? error.message : String(error)}`,
	);
	process.exitCode = 1;
}

function initWorkspace(root) {
	fs.mkdirSync(root, { recursive: true });
	const configExisted = fs.existsSync(path.join(root, "workspace.config.json"));
	const scaffolded = copyPaths(
		root,
		scaffoldOnlyPaths.filter(
			(relativePath) => relativePath !== "workspace.config.json",
		),
		{ overwrite: false },
	);
	const prepared = prepareWorkspaceConfig(root);
	const { models } = readModelConfiguration(root, prepared.config);
	validateAutoModeConfig(prepared.config.autoMode);
	if (prepared.changed) writeWorkspaceConfig(root, prepared.config);
	if (!configExisted) scaffolded.push("workspace.config.json");
	cleanupLegacyAutoMode(root);
	const managed = copyPaths(root, managedPaths, { overwrite: false });
	syncAgentModels(root, models);
	mergePackageScripts(root);
	writeManifest(root);

	console.log(`Initialized Agent Workflows in ${root}`);
	console.log(
		`Wrote ${managed.length} managed workflow files and scaffolded ${scaffolded.length} project files.`,
	);
	console.log(
		"Next: use /project-setup or $project-setup to configure this project's workflow profile.",
	);
	console.log(
		"Restart or reload any active agent session so it can discover the local custom agent, command, and skill shims.",
	);
}

function updateWorkspace(root) {
	const manifest = loadManifest(root);
	const prepared = prepareWorkspaceConfig(root);
	const { models } = readModelConfiguration(root, prepared.config);
	validateAutoModeConfig(prepared.config.autoMode);
	const paths = [
		...new Set([...(manifest?.managedPaths ?? []), ...managedPaths]),
	].filter((relativePath) => relativePath !== "workspace.config.json");
	if (prepared.changed) writeWorkspaceConfig(root, prepared.config);
	cleanupLegacyAutoMode(root);
	const managed = copyPaths(root, paths, { overwrite: true });
	syncAgentModels(root, models);
	writeManifest(root);

	console.log(`Updated ${managed.length} managed workflow files in ${root}`);
	if (prepared.changed) {
		console.log("Added missing model defaults to workspace.config.json.");
	}
	console.log(
		"Project profile files and existing artifacts were left unchanged.",
	);
	console.log(
		"Restart or reload any active agent session so it can discover refreshed custom agent, command, and skill shims.",
	);
}

function startDashboard(root, cliArgs) {
	const dashboardArgs = passthroughArgs(cliArgs);
	const result = spawnSync(
		"bun",
		[
			"run",
			"--cwd",
			path.join(packageRoot, "dashboard"),
			"dev",
			...dashboardArgs,
		],
		{
			env: {
				...process.env,
				WORKFLOWS_WORKSPACE_ROOT: root,
			},
			stdio: "inherit",
		},
	);

	process.exit(result.status ?? 1);
}

function runCheck(root) {
	const configPath = path.join(root, "workspace.config.json");
	if (fs.existsSync(configPath)) {
		const config = readWorkspaceConfig(root);
		if (!config || typeof config !== "object" || Array.isArray(config)) {
			throw new Error("workspace.config.json must contain a JSON object.");
		}
		readModelConfiguration(root, config);
		if (Object.hasOwn(config, "autoMode")) {
			validateAutoModeConfig(config.autoMode);
		}
	}
	const commands = [
		// `check --formatter-enabled=false` can be overridden by consumer config.
		[resolvePackageBin("@biomejs/biome"), ["lint", root]],
		["bun", [path.join(packageRoot, "scripts/workspace-integrity.ts")]],
	];

	for (const [binary, commandArgs] of commands) {
		const result = spawnSync(binary, commandArgs, {
			cwd: root,
			env: {
				...process.env,
				WORKFLOWS_WORKSPACE_ROOT: root,
			},
			stdio: "inherit",
		});
		if (result.status !== 0) {
			process.exit(result.status ?? 1);
		}
	}
}

function runPackagedScript(scriptPath, root) {
	const result = spawnSync("bun", [path.join(packageRoot, scriptPath)], {
		cwd: root,
		env: {
			...process.env,
			WORKFLOWS_WORKSPACE_ROOT: root,
		},
		stdio: "inherit",
	});

	process.exit(result.status ?? 1);
}

function autoMode(root, actionArgs) {
	const [action = "status", ...extra] = actionArgs;
	if (extra.length > 0 || !["on", "off", "toggle", "status"].includes(action)) {
		throw new Error(
			"Usage: workflows auto on|off|toggle|status [--root <path>].",
		);
	}

	const prepared = prepareWorkspaceConfig(root);
	const config = prepared.config;
	validateAutoModeConfig(config.autoMode);
	const target = path.join(root, "workspace.config.json");

	if (action !== "status") {
		const enabled =
			action === "toggle" ? !config.autoMode.enabled : action === "on";
		config.autoMode = {
			...config.autoMode,
			enabled,
			updatedAt: new Date().toISOString(),
		};
		writeWorkspaceConfig(root, config);
	} else if (prepared.changed) {
		writeWorkspaceConfig(root, config);
	}
	cleanupLegacyAutoMode(root);

	console.log(
		`Auto mode: ${config.autoMode.enabled ? "on" : "off"} (${target})`,
	);
}

function resolveRoot(cliArgs) {
	const rootFlagIndex = cliArgs.findIndex(
		(arg) => arg === "--root" || arg === "-r",
	);
	const rootValue =
		rootFlagIndex >= 0 ? cliArgs[rootFlagIndex + 1] : process.cwd();
	if (!rootValue || rootValue.startsWith("-")) {
		throw new Error("--root requires a path.");
	}

	return path.resolve(rootValue);
}

function passthroughArgs(cliArgs) {
	const result = [];
	for (let index = 0; index < cliArgs.length; index += 1) {
		const arg = cliArgs[index];
		if (arg === "--root" || arg === "-r") {
			index += 1;
			continue;
		}
		result.push(arg);
	}
	return result;
}

function resolvePackageBin(packageName) {
	const packagePath = require.resolve(`${packageName}/package.json`);
	const packageData = readJson(packagePath);
	const bin =
		typeof packageData.bin === "string"
			? packageData.bin
			: packageData.bin?.[Object.keys(packageData.bin)[0]];
	if (!bin) {
		throw new Error(`${packageName} does not expose a binary.`);
	}

	return path.join(path.dirname(packagePath), bin);
}

function printHelp() {
	console.log(`Agent Workflows

Usage:
  workflows summary usage <codex|claude|gemini|antigravity> | totals
  workflows summary checkpoint start|finish <feature> <step> <attempt> [--root <path>]
  workflows summary checkpoint next <feature> <step> <attempt> <next-step> <next-attempt> [--root <path>]
  workflows summary snapshot
  workflows summary record <feature> <runtime> <complete|partial> [--root <path>]
  workflows summary reconcile <feature> <step> <complete|partial> [--root <path>]
  workflows summary record-child <feature> <step> <attempt> <excluded|included|unknown> [--root <path>]
  workflows init [--root <path>]
  workflows update [--root <path>]
  workflows dashboard [--root <path>] [-- --vite-arg]
  workflows integrity [--root <path>]
  workflows check [--root <path>]
  workflows auto on|off|toggle|status [--root <path>]
  workflows agents sync [--root <path>]
  workflows agents sync [--format <codex|antigravity>] [--root <path>]
  workflows agents models --format <codex|antigravity|claude> [--json]
  workflows agents resolve <step> <role> --format <codex|antigravity|claude> [--json] [--root <path>]

Commands:
  init       Write local workflow shims into a developer project and create a manifest.
  update     Refresh workflow-owned shims and add missing model defaults to older configs.
  dashboard  Start the packaged dashboard against the developer project.
  integrity  Run the packaged workspace integrity check against the project.
  check      Run package-provided workspace checks against the project.
  auto       Persist or inspect workspace auto mode (default: off).
  agents    Sync base role models or resolve workflow-step overrides.

Agent command and skill loading:
  Run workflows init once after global install, or bunx workflows init for a project-local install.
  Run workflows update after package upgrades. Set AGENT_WORKFLOWS_AUTO_UPDATE=1 during installation to opt in to an automatic refresh.
  Restart or reload active agent sessions after either command so they discover refreshed shims.`);
}
