import fs from "node:fs";
import path from "node:path";
import type {
	Artifact,
	ArtifactType,
	ProjectProfile,
	WorkspaceModule,
} from "../../../types";
import { parseWorkspaceMetadata } from "./workspaceMetadata";

export type WorkspaceConfig = {
	artifactDirectories?: string[];
	projectProfile?: string;
};

export type ArtifactTarget = {
	type: ArtifactType;
	directory: string;
	sourceModule: WorkspaceModule;
};

const statusPattern =
	/^\s*-\s*Status:\s*`?([^`\n]+?)`?\s*$|^\s*Status:\s*`?([^`\n]+?)`?\s*$/im;

function walkMarkdown(directory: string): string[] {
	if (!fs.existsSync(directory)) {
		return [];
	}

	const entries = fs.readdirSync(directory, { withFileTypes: true });
	const files: string[] = [];

	for (const entry of entries) {
		const entryPath = path.join(directory, entry.name);

		if (entry.isDirectory()) {
			if ([".git", "dist", "node_modules"].includes(entry.name)) {
				continue;
			}
			files.push(...walkMarkdown(entryPath));
			continue;
		}

		if (entry.isFile() && entry.name.endsWith(".md")) {
			files.push(entryPath);
		}
	}

	return files;
}

function getFirstMatch(content: string, patterns: RegExp[]) {
	for (const pattern of patterns) {
		const match = content.match(pattern);
		const value = match?.[1]?.trim();
		if (value) {
			return value.replace(/^`|`$/g, "");
		}
	}

	return undefined;
}

function titleFrom(content: string, relativePath: string) {
	return (
		getFirstMatch(content, [
			/^\s*-\s*Title:\s*`?([^`\n]+?)`?\s*$/im,
			/^#\s+(.+)$/m,
		]) ?? path.basename(relativePath, ".md")
	);
}

function statusFrom(content: string) {
	const match = content.match(statusPattern);
	return (match?.[1] ?? match?.[2] ?? "unknown").trim().replace(/^`|`$/g, "");
}

export function loadWorkspaceConfig(workspaceRoot: string): WorkspaceConfig {
	const configPath = path.join(workspaceRoot, "workspace.config.json");
	if (!fs.existsSync(configPath)) {
		return {};
	}

	return JSON.parse(fs.readFileSync(configPath, "utf8")) as WorkspaceConfig;
}

export function loadProjectProfile(
	workspaceRoot: string,
	config: WorkspaceConfig,
): ProjectProfile {
	const profilePath = path.join(
		workspaceRoot,
		config.projectProfile ?? "project/repositories.json",
	);
	if (!fs.existsSync(profilePath)) {
		return { repositories: [] };
	}

	return JSON.parse(fs.readFileSync(profilePath, "utf8")) as ProjectProfile;
}

export function buildArtifactTargets(
	config: WorkspaceConfig,
	profile: ProjectProfile,
): ArtifactTarget[] {
	const rootTypeByDirectory: Record<string, ArtifactType> = {
		designs: "design",
		docs: "document",
		plans: "plan",
		prds: "prd",
		research: "research",
	};
	const rootTargets = (
		config.artifactDirectories ?? [
			"prds",
			"plans",
			"designs",
			"research",
			"docs",
		]
	).flatMap((directory) => {
		const type = rootTypeByDirectory[directory];
		return type
			? [{ type, directory, sourceModule: "workspace" as WorkspaceModule }]
			: [];
	});
	const submoduleTargets = profile.repositories.flatMap((repository) => {
		const directories = repository.artifactDirectories ?? {};
		return [
			directories.plans
				? {
						type: "plan" as const,
						directory: directories.plans,
						sourceModule: repository.id,
					}
				: undefined,
			directories.designs
				? {
						type: "design" as const,
						directory: directories.designs,
						sourceModule: repository.id,
					}
				: undefined,
			directories.research
				? {
						type: "research" as const,
						directory: directories.research,
						sourceModule: repository.id,
					}
				: undefined,
			directories.docs
				? {
						type: "document" as const,
						directory: directories.docs,
						sourceModule: repository.id,
					}
				: undefined,
		].filter((target): target is NonNullable<typeof target> => Boolean(target));
	});

	return [...rootTargets, ...submoduleTargets];
}

function idFrom(type: ArtifactType, content: string) {
	const labelByType: Record<ArtifactType, string> = {
		design: "Design ID",
		document: "Document ID",
		plan: "Plan ID",
		prd: "PRD ID",
		research: "Research ID",
	};

	return getFirstMatch(content, [
		new RegExp(
			`^\\s*-\\s*${labelByType[type]}:\\s*\`?([^\`\\n]+?)\`?\\s*$`,
			"im",
		),
	]);
}

function relatedArtifactIdsFrom(content: string, ownId?: string) {
	const idPattern = /\b(?:PRD|PLAN|DESIGN|RESEARCH)-\d{8}-[a-z0-9-]+\b/gi;
	const ids = new Set<string>();

	for (const match of content.matchAll(idPattern)) {
		const id = match[0];

		if (id !== ownId) {
			ids.add(id);
		}
	}

	return Array.from(ids);
}

function getSectionLines(lines: string[], startIndex: number) {
	const sectionLines: string[] = [];

	for (let index = startIndex; index < lines.length; index += 1) {
		const line = lines[index] ?? "";

		if (/^##\s+/.test(line)) {
			break;
		}

		sectionLines.push(line);
	}

	return sectionLines;
}

function goalFrom(content: string) {
	const lines = content.replace(/\r\n/g, "\n").split("\n");
	const headingIndex = lines.findIndex((line) =>
		/^##\s+Goal(s)?\s*$/i.test(line),
	);

	if (headingIndex === -1) {
		return undefined;
	}

	const sectionLines = getSectionLines(lines, headingIndex + 1);
	const goalLines = sectionLines
		.map((line) => line.trim())
		.filter(Boolean)
		.filter((line) => !/^[-*]\s*`?<[^>]+>`?\s*$/.test(line))
		.map((line) => line.replace(/^[-*]\s+/, "").trim());

	return goalLines.join(" ").trim() || undefined;
}

function taskKeyFrom(artifact: {
	id?: string;
	prdId?: string;
	planId?: string;
	parentPlanId?: string;
	relativePath: string;
	title: string;
}) {
	const source =
		artifact.prdId ??
		artifact.parentPlanId ??
		artifact.planId ??
		artifact.id ??
		artifact.relativePath.replace(/\.md$/i, "") ??
		artifact.title;

	return source
		.toLowerCase()
		.replace(/^(prd|plan|design|research)-\d{8}-/, "")
		.replace(/^(prd|plan|design|research)-/, "")
		.replace(/-\w+$/, (suffix) => {
			if (["-core", "-api", "-web", "-app"].includes(suffix)) {
				return "";
			}
			return suffix;
		})
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function readArtifact(
	workspaceRoot: string,
	filePath: string,
	type: ArtifactType,
	sourceModule: WorkspaceModule,
): Artifact {
	const content = fs.readFileSync(filePath, "utf8");
	const modified = fs.statSync(filePath).mtime.toISOString();
	const relativePath = path.relative(workspaceRoot, filePath);
	const prdId = getFirstMatch(content, [
		/^\s*-\s*PRD ID:\s*`?([^`\n]+?)`?\s*$/im,
	]);
	const planId = getFirstMatch(content, [
		/^\s*-\s*Plan ID:\s*`?([^`\n]+?)`?\s*$/im,
	]);
	const parentPlanId = getFirstMatch(content, [
		/^\s*-\s*Parent plan ID:\s*`?([^`\n]+?)`?\s*$/im,
	]);
	const id = idFrom(type, content);
	const markdownMetadata = {
		created: getFirstMatch(content, [
			/^\s*-\s*Created:\s*`?([^`\n]+?)`?\s*$/im,
		]),
		id,
		parentPlanId,
		planId,
		prdId,
		relatedArtifactIds: relatedArtifactIdsFrom(content, id),
		status: statusFrom(content),
		type,
		updated: getFirstMatch(content, [
			/^\s*-\s*Last updated:\s*`?([^`\n]+?)`?\s*$/im,
		]),
		owner: getFirstMatch(content, [/^\s*-\s*Owner:\s*`?([^`\n]+?)`?\s*$/im]),
	};
	const parsedMetadata = parseWorkspaceMetadata(content, markdownMetadata);
	const metadata = parsedMetadata.metadata;
	const artifact = {
		content,
		created: metadata.created,
		goal: goalFrom(content),
		id: metadata.id,
		metadataErrors: parsedMetadata.errors,
		metadataFormat: parsedMetadata.format,
		metadataWarnings: parsedMetadata.warnings,
		modified,
		owner: metadata.owner,
		parentPlanId: metadata.parentPlanId,
		planId: metadata.planId,
		prdId: metadata.prdId,
		relatedArtifactIds: metadata.relatedArtifactIds,
		relativePath,
		sourceModule,
		sourceHref: `/@fs/${filePath}`,
		status: metadata.status ?? "unknown",
		title: titleFrom(content, relativePath),
		type: metadata.type ?? type,
		updated: metadata.updated,
	};

	return {
		...artifact,
		taskKey: taskKeyFrom(artifact),
	};
}

function getArtifactTime(artifact: Artifact) {
	return artifact.updated ?? artifact.created ?? artifact.modified;
}

function sortArtifactsByTime(first: Artifact, second: Artifact) {
	return (
		getArtifactTime(second).localeCompare(getArtifactTime(first)) ||
		first.relativePath.localeCompare(second.relativePath, "en")
	);
}

export function loadArtifacts(
	workspaceRoot: string,
	artifactTargets: ArtifactTarget[],
): Artifact[] {
	return artifactTargets
		.flatMap(({ type, directory, sourceModule }) =>
			walkMarkdown(path.join(workspaceRoot, directory)).map((filePath) =>
				readArtifact(workspaceRoot, filePath, type, sourceModule),
			),
		)
		.sort(sortArtifactsByTime);
}
