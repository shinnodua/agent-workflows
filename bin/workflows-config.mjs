import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const packageRoot = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);
const manifestDirectory = ".agent-workflows";
const manifestPath = path.join(manifestDirectory, "manifest.json");
const metadataPath = path.join(manifestDirectory, "metadata.json");
export const packageJson = readJson(path.join(packageRoot, "package.json"));
export const packageLocalPath = path.join(
	"node_modules",
	...packageJson.name.split("/"),
);

export const managedPaths = [
	"AGENTS.md",
	"CLAUDE.md",
	"workflows.md",
	".codex/prompts",
	".claude/skills",
	".claude/agents",
	".agents/agents",
	".agents/skills",
	"commands",
	"docs/workspace-template-setup.md",
	"roles",
	"templates",
];

export const scaffoldOnlyPaths = [
	"workspace.config.json",
	".gitmodules.example",
	"project/PROJECT.md",
	"project/repositories.json",
	"project/validation.json",
	"project/workflows.json",
	"prds/.gitkeep",
	"plans/.gitkeep",
	"designs/.gitkeep",
	"research/.gitkeep",
	"meeting-logs/.gitkeep",
	"task-summary/.gitkeep",
	"docs/.gitkeep",
	"modules/.gitkeep",
];

export function readJson(filePath) {
	return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

export function readWorkspaceConfig(root) {
	const configPath = path.join(root, "workspace.config.json");
	try {
		return readJson(configPath);
	} catch (error) {
		throw new Error(
			`workspace.config.json could not be read as JSON: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

export function prepareWorkspaceConfig(root) {
	const configPath = path.join(root, "workspace.config.json");
	const defaults = readJson(path.join(packageRoot, "workspace.config.json"));
	if (!fs.existsSync(configPath)) {
		const config = structuredClone(defaults);
		config.autoMode = readLegacyAutoMode(root) ?? { enabled: false };
		return { config, changed: true };
	}
	const config = readWorkspaceConfig(root);
	if (!config || typeof config !== "object" || Array.isArray(config)) {
		throw new Error("workspace.config.json must contain a JSON object.");
	}
	let changed = false;
	if (!Object.hasOwn(config, "autoMode")) {
		const legacy = readLegacyAutoMode(root);
		config.autoMode = legacy ?? { enabled: false };
		changed = true;
	}
	validateAutoModeConfig(config.autoMode);
	if (!Object.hasOwn(config, "agentModels")) {
		config.agentModels = { ...defaults.agentModels };
		changed = true;
	} else if (
		config.agentModels &&
		typeof config.agentModels === "object" &&
		!Array.isArray(config.agentModels)
	) {
		for (const [role, model] of Object.entries(defaults.agentModels)) {
			if (!Object.hasOwn(config.agentModels, role)) {
				config.agentModels[role] = model;
				changed = true;
			}
		}
	}
	if (!Object.hasOwn(config, "workflowModels")) {
		config.workflowModels = structuredClone(defaults.workflowModels);
		changed = true;
	} else if (
		config.workflowModels &&
		typeof config.workflowModels === "object" &&
		!Array.isArray(config.workflowModels)
	) {
		for (const [step, selections] of Object.entries(defaults.workflowModels)) {
			if (!Object.hasOwn(config.workflowModels, step)) {
				config.workflowModels[step] = structuredClone(selections);
				changed = true;
			}
		}
	}
	return { config, changed };
}

function readLegacyAutoMode(root) {
	const target = path.join(root, metadataPath);
	if (!fs.existsSync(target)) return undefined;
	let metadata;
	try {
		metadata = readJson(target);
	} catch (error) {
		throw new Error(
			`${metadataPath} could not be read during migration: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
		throw new Error(
			`${metadataPath} must contain a JSON object during migration.`,
		);
	}
	if (!Object.hasOwn(metadata, "autoMode")) return undefined;
	validateAutoModeConfig(metadata.autoMode, metadataPath);
	return structuredClone(metadata.autoMode);
}

export function validateAutoModeConfig(
	autoMode,
	source = "workspace.config.json",
) {
	if (
		!autoMode ||
		typeof autoMode !== "object" ||
		Array.isArray(autoMode) ||
		typeof autoMode.enabled !== "boolean" ||
		(autoMode.updatedAt !== undefined && typeof autoMode.updatedAt !== "string")
	) {
		throw new Error(`${source} has invalid autoMode configuration.`);
	}
}

export function cleanupLegacyAutoMode(root) {
	const target = path.join(root, metadataPath);
	if (!fs.existsSync(target)) return;
	let metadata;
	try {
		metadata = readJson(target);
	} catch {
		return;
	}
	if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
		return;
	if (!Object.hasOwn(metadata, "autoMode")) return;
	delete metadata.autoMode;
	if (Object.keys(metadata).length === 0) {
		fs.unlinkSync(target);
		return;
	}
	const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
	try {
		fs.writeFileSync(temporary, `${JSON.stringify(metadata, null, "\t")}\n`, {
			flag: "wx",
		});
		fs.renameSync(temporary, target);
	} finally {
		if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
	}
}

export function writeWorkspaceConfig(root, config) {
	const target = path.join(root, "workspace.config.json");
	const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
	try {
		fs.writeFileSync(temporary, `${JSON.stringify(config, null, "\t")}\n`, {
			flag: "wx",
		});
		fs.renameSync(temporary, target);
	} finally {
		if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
	}
}

export function mergePackageScripts(root) {
	const packagePath = path.join(root, "package.json");
	const packageData = fs.existsSync(packagePath)
		? readJson(packagePath)
		: { private: true };
	const scripts = {
		...(packageData.scripts ?? {}),
		"workspace:check":
			packageData.scripts?.["workspace:check"] ?? "workflows check",
		"workspace:integrity":
			packageData.scripts?.["workspace:integrity"] ?? "workflows integrity",
		"dashboard:dev":
			packageData.scripts?.["dashboard:dev"] ?? "workflows dashboard",
		"workflows:update":
			packageData.scripts?.["workflows:update"] ?? "workflows update",
	};

	fs.writeFileSync(
		packagePath,
		`${JSON.stringify({ ...packageData, scripts }, null, "\t")}\n`,
	);
}

export function writeManifest(root) {
	const manifest = {
		packageName: packageJson.name,
		packageVersion: packageJson.version,
		managedPaths,
		scaffoldOnlyPaths,
		updatedAt: new Date().toISOString(),
	};
	const target = path.join(root, manifestPath);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.writeFileSync(target, `${JSON.stringify(manifest, null, "\t")}\n`);
}

export function loadManifest(root) {
	const target = path.join(root, manifestPath);
	if (!fs.existsSync(target)) {
		throw new Error(
			`No ${manifestPath} found in ${root}. Run workflows init first.`,
		);
	}

	return readJson(target);
}
