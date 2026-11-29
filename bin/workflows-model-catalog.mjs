import { spawnSync } from "node:child_process";

export const roleNames = [
	"project-manager",
	"tech-lead",
	"ui-ux-designer",
	"backend-developer",
	"frontend-developer",
	"security",
];

export const workflowSteps = [
	"research",
	"prd",
	"design",
	"meeting",
	"planning",
	"coding",
	"code-review",
	"validation",
];

export function readCodexModelCatalog() {
	const result = spawnSync("codex", ["debug", "models"], {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
	});
	if (result.error || result.status !== 0) return null;
	try {
		const catalog = JSON.parse(result.stdout);
		const models = catalog.models
			?.filter(
				(model) => model.visibility === "list" || model.visibility === "allon",
			)
			.map((model) => model.slug);
		return Array.isArray(models) ? new Set(models) : null;
	} catch {
		return null;
	}
}

export function validateRuntimeModel(runtime, model, context) {
	if (model === "inherit") return model;
	if (runtime === "antigravity") {
		if (["flash", "pro"].includes(model)) return model;
		console.error(
			`Warning: model ${JSON.stringify(model)} is not a supported Antigravity model tier for ${context}. Supported values are inherit, flash, and pro. Falling back to inherit (runtime default).`,
		);
		return "inherit";
	}
	if (runtime === "claude") {
		console.error(
			`Warning: cannot verify model ${JSON.stringify(model)} for ${context} because Claude Code does not expose a local model catalog; passing it through.`,
		);
		return model;
	}
	const catalog = readCodexModelCatalog();
	if (!catalog) {
		console.error(
			`Warning: cannot verify Codex model ${JSON.stringify(model)} for ${context}; passing it through.`,
		);
		return model;
	}
	if (catalog.has(model)) return model;
	const suggestion = [...catalog]
		.map((candidate) => ({
			candidate,
			distance: editDistance(model, candidate),
		}))
		.sort((a, b) => a.distance - b.distance)[0];
	const hint =
		suggestion &&
		suggestion.distance <= Math.max(2, Math.floor(model.length / 3))
			? ` Did you mean ${JSON.stringify(suggestion.candidate)}?`
			: "";
	console.error(
		`Warning: model ${JSON.stringify(model)} is not in the installed Codex model catalog for ${context}.${hint} Falling back to inherit (runtime default).`,
	);
	return "inherit";
}

export function isAgentRuntime(value) {
	return ["codex", "agents", "antigravity", "claude"].includes(value);
}

export function normalizeAgentRuntime(value) {
	if (!isAgentRuntime(value)) {
		throw new Error(
			"Expected codex, antigravity, or claude (agents is a legacy alias for codex).",
		);
	}
	return value === "agents" ? "codex" : value;
}

function editDistance(left, right) {
	const row = Array.from({ length: right.length + 1 }, (_, index) => index);
	for (let i = 1; i <= left.length; i += 1) {
		let diagonal = row[0];
		row[0] = i;
		for (let j = 1; j <= right.length; j += 1) {
			const previous = row[j];
			row[j] = Math.min(
				row[j] + 1,
				row[j - 1] + 1,
				diagonal + (left[i - 1] === right[j - 1] ? 0 : 1),
			);
			diagonal = previous;
		}
	}
	return row[right.length];
}

export function resolveAgentModel(configuration, step, role, format) {
	const requestedFormat = format;
	format = normalizeAgentRuntime(format);
	const stepModels = configuration.workflowModels[step] ?? {};
	for (const [source, selection] of [
		[`workflowModels.${step}.${role}`, stepModels[role]],
		[`workflowModels.${step}.default`, stepModels.default],
		[`agentModels.${role}`, configuration.models[role]],
	]) {
		if (selection) {
			return {
				step,
				role,
				format: requestedFormat,
				model: selection[format],
				source,
			};
		}
	}
	return {
		step,
		role,
		format: requestedFormat,
		model: "inherit",
		source: "runtime default",
	};
}
