import fs from "node:fs";
import path from "node:path";
import { readWorkspaceConfig } from "./workflows-config.mjs";
import {
	isAgentRuntime,
	normalizeAgentRuntime,
	readCodexModelCatalog,
	resolveAgentModel,
	roleNames,
	validateRuntimeModel,
	workflowSteps,
} from "./workflows-model-catalog.mjs";

export function readModelConfiguration(
	root,
	config = readWorkspaceConfig(root),
) {
	if (!config || typeof config !== "object" || Array.isArray(config)) {
		throw new Error("workspace.config.json must contain a JSON object.");
	}
	const configured = Object.hasOwn(config, "agentModels")
		? config.agentModels
		: {};
	if (
		!configured ||
		typeof configured !== "object" ||
		Array.isArray(configured)
	) {
		throw new Error("workspace.config.json agentModels must be an object.");
	}
	for (const role of Object.keys(configured)) {
		if (!roleNames.includes(role)) {
			throw new Error(
				`workspace.config.json agentModels has unknown role ${JSON.stringify(role)}; expected ${roleNames.join(", ")}.`,
			);
		}
	}
	const models = {};
	for (const role of roleNames) {
		const selection = Object.hasOwn(configured, role)
			? configured[role]
			: "inherit";
		models[role] = parseModelSelection(selection, `agentModels.${role}`);
	}
	const configuredWorkflow = Object.hasOwn(config, "workflowModels")
		? config.workflowModels
		: {};
	if (
		!configuredWorkflow ||
		typeof configuredWorkflow !== "object" ||
		Array.isArray(configuredWorkflow)
	) {
		throw new Error("workspace.config.json workflowModels must be an object.");
	}
	const workflowModels = {};
	for (const [step, selections] of Object.entries(configuredWorkflow)) {
		if (!workflowSteps.includes(step)) {
			throw new Error(
				`workspace.config.json workflowModels has unknown step ${JSON.stringify(step)}; expected ${workflowSteps.join(", ")}.`,
			);
		}
		if (
			!selections ||
			typeof selections !== "object" ||
			Array.isArray(selections)
		) {
			throw new Error(
				`workspace.config.json workflowModels.${step} must be an object of role selections.`,
			);
		}
		workflowModels[step] = {};
		for (const [role, selection] of Object.entries(selections)) {
			if (role !== "default" && !roleNames.includes(role)) {
				throw new Error(
					`workspace.config.json workflowModels.${step} has unknown role ${JSON.stringify(role)}; expected default or ${roleNames.join(", ")}.`,
				);
			}
			workflowModels[step][role] = parseModelSelection(
				selection,
				`workflowModels.${step}.${role}`,
			);
		}
	}
	return { models, workflowModels };
}

function parseModelSelection(selection, key) {
	if (typeof selection === "string") {
		const model = validateModel(selection, key);
		return { codex: model, antigravity: model, claude: model };
	}
	if (!selection || typeof selection !== "object" || Array.isArray(selection)) {
		throw new Error(
			`workspace.config.json ${key} has invalid model ${JSON.stringify(selection)}; use a model ID or runtime-keyed model values.`,
		);
	}
	const keys = Object.keys(selection);
	const legacyShape =
		keys.length === 2 && keys.includes("agents") && keys.includes("claude");
	if (
		!keys.length ||
		keys.some(
			(runtime) =>
				!["codex", "agents", "antigravity", "claude"].includes(runtime),
		) ||
		(keys.includes("agents") && !legacyShape)
	) {
		throw new Error(
			`workspace.config.json ${key} must use codex, antigravity, and/or claude model keys. Legacy objects must contain both agents and claude keys.`,
		);
	}
	if (keys.includes("agents") && keys.includes("codex")) {
		throw new Error(
			`workspace.config.json ${key} cannot contain both agents and codex.`,
		);
	}
	const normalized = {
		codex: "inherit",
		antigravity: "inherit",
		claude: "inherit",
		...selection,
	};
	if (Object.hasOwn(selection, "agents")) normalized.codex = selection.agents;
	return {
		codex: validateModel(normalized.codex, `${key}.codex`),
		antigravity: validateModel(normalized.antigravity, `${key}.antigravity`),
		claude: validateModel(normalized.claude, `${key}.claude`),
	};
}

function validateModel(model, key) {
	if (
		typeof model !== "string" ||
		!/^[A-Za-z0-9][A-Za-z0-9._/@-]*$/.test(model)
	) {
		throw new Error(
			`workspace.config.json ${key} has invalid model ${JSON.stringify(model)}; use a nonempty single-line model ID or inherit.`,
		);
	}
	return model;
}

export function syncAgentModelsCommand(root, args) {
	let format = "codex";
	for (let index = 0; index < args.length; index += 1) {
		if (args[index] === "--format") {
			format = normalizeAgentRuntime(args[++index]);
		} else {
			throw new Error(
				`Unknown agents sync option ${JSON.stringify(args[index])}.`,
			);
		}
	}
	syncAgentModels(root, readModelConfiguration(root).models, format);
}

export function syncAgentModels(
	root,
	models = readModelConfiguration(root).models,
	format = "codex",
) {
	if (!["codex", "antigravity"].includes(format)) {
		throw new Error("agents sync --format must be codex or antigravity.");
	}
	const changes = [];
	const effectiveModels = Object.fromEntries(
		roleNames.map((role) => [
			role,
			{
				agents: validateRuntimeModel(
					format,
					models[role][format],
					`base role ${role}`,
				),
				claude: validateRuntimeModel(
					"claude",
					models[role].claude,
					`base role ${role}`,
				),
			},
		]),
	);
	for (const role of roleNames) {
		for (const [agentFormat, relativePath] of [
			["agents", `.agents/agents/${role}/agent.md`],
			["claude", `.claude/agents/${role}.md`],
		]) {
			const target = path.join(root, relativePath);
			const source = fs.readFileSync(target, "utf8");
			const frontmatterEnd = source.startsWith("---\n")
				? source.indexOf("\n---\n", 4)
				: -1;
			const frontmatter = source.slice(0, frontmatterEnd + 1);
			const modelLines = frontmatter.match(/^model:.*$/gm);
			if (frontmatterEnd < 0 || modelLines?.length !== 1) {
				throw new Error(
					`${relativePath} must have exactly one model frontmatter line.`,
				);
			}
			const effective =
				agentFormat === "claude"
					? effectiveModels[role].claude
					: effectiveModels[role].agents;
			const updated =
				frontmatter.replace(/^model:.*$/m, `model: ${effective}`) +
				source.slice(frontmatterEnd + 1);
			changes.push({
				target,
				relativePath,
				updated,
				changed: updated !== source,
			});
		}
	}
	for (const change of changes) {
		if (change.changed) fs.writeFileSync(change.target, change.updated);
	}
	for (const role of roleNames) {
		const configured = models[role];
		const effectiveAgent = effectiveModels[role].agents;
		const roleChanges = changes.filter(
			(change) =>
				change.relativePath.includes(`/${role}/`) ||
				change.relativePath.endsWith(`/${role}.md`),
		);
		console.log(
			`${role}: ${format === "codex" ? "agents" : format}=${effectiveAgent}${effectiveAgent !== configured[format] ? ` (configured ${configured[format]})` : ""}, claude=${effectiveModels[role].claude}${effectiveModels[role].claude !== configured.claude ? ` (configured ${configured.claude})` : ""} (${roleChanges.some((change) => change.changed) ? "updated" : "already up to date"} in both agent formats)`,
		);
	}
	console.log(
		"Base role files are synchronized. Workflow-step overrides apply when a coordinator spawns a new agent; reload the runtime for changed base models.",
	);
}

export function resolveAgentModelCommand(root, args) {
	const [step, role, ...options] = args;
	let format;
	let json = false;
	for (let index = 0; index < options.length; index += 1) {
		if (options[index] === "--format") {
			format = options[++index];
		} else if (options[index] === "--json") {
			json = true;
		} else {
			throw new Error(
				`Unknown agents resolve option ${JSON.stringify(options[index])}.`,
			);
		}
	}
	if (!workflowSteps.includes(step)) {
		throw new Error(
			`Unknown workflow step ${JSON.stringify(step)}; expected ${workflowSteps.join(", ")}.`,
		);
	}
	if (!roleNames.includes(role)) {
		throw new Error(
			`Unknown agent role ${JSON.stringify(role)}; expected ${roleNames.join(", ")}.`,
		);
	}
	if (!isAgentRuntime(format)) {
		throw new Error(
			"--format must be codex, antigravity, or claude (agents is a legacy alias for codex).",
		);
	}
	const requestedFormat = format;
	format = normalizeAgentRuntime(format);
	const configuration = readModelConfiguration(root);
	const resolution = resolveAgentModel(configuration, step, role, format);
	const selectedModel = resolution.model;
	resolution.model = validateRuntimeModel(
		format,
		resolution.model,
		`${step} step for ${role}`,
	);
	if (resolution.model !== selectedModel) {
		resolution.source = "invalid model fallback (runtime default)";
	}
	resolution.format = requestedFormat;
	console.log(
		json
			? JSON.stringify(resolution)
			: `${resolution.model}${resolution.model === "inherit" ? " (runtime default)" : ""} (source: ${resolution.source}; runtime: ${format})`,
	);
}

export function listAgentModels(args) {
	let format;
	let json = false;
	for (let index = 0; index < args.length; index += 1) {
		if (args[index] === "--format") format = args[++index];
		else if (args[index] === "--json") json = true;
		else
			throw new Error(
				`Unknown agents models option ${JSON.stringify(args[index])}.`,
			);
	}
	if (!isAgentRuntime(format)) {
		throw new Error(
			"Usage: workflows agents models --format <codex|antigravity|claude> [--json].",
		);
	}
	format = normalizeAgentRuntime(format);
	if (format === "antigravity") {
		const models = ["inherit", "flash", "pro"];
		console.log(json ? JSON.stringify({ format, models }) : models.join("\n"));
		return;
	}
	if (format === "claude") {
		const note =
			"Claude Code has no local model catalog; use its documented aliases such as sonnet or opus, or a full model ID.";
		console.log(
			json ? JSON.stringify({ format, catalogAvailable: false, note }) : note,
		);
		return;
	}
	const catalog = readCodexModelCatalog();
	if (!catalog)
		throw new Error("Could not read the installed Codex model catalog.");
	const models = [...catalog].sort();
	console.log(json ? JSON.stringify({ format, models }) : models.join("\n"));
}
