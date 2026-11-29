import fs from "node:fs";
import path from "node:path";
import { packageLocalPath, packageRoot } from "./workflows-config.mjs";

export function copyPaths(root, relativePaths, options) {
	const written = [];

	for (const relativePath of relativePaths) {
		const source = path.join(packageRoot, relativePath);
		if (!fs.existsSync(source)) {
			continue;
		}

		if (fs.statSync(source).isDirectory()) {
			for (const filePath of walkFiles(source)) {
				const nestedRelativePath = path.relative(packageRoot, filePath);
				if (writeManagedFile(root, nestedRelativePath, options)) {
					written.push(nestedRelativePath);
				}
			}
			continue;
		}

		if (writeManagedFile(root, relativePath, options)) {
			written.push(relativePath);
		}
	}

	return written;
}

function writeManagedFile(root, relativePath, options) {
	const source = path.join(packageRoot, relativePath);
	const target = path.join(root, relativePath);

	if (!options.overwrite && fs.existsSync(target)) {
		return false;
	}

	fs.mkdirSync(path.dirname(target), { recursive: true });
	if (shouldWriteReferenceShim(relativePath)) {
		fs.writeFileSync(target, buildReferenceShim(root, relativePath));
	} else {
		fs.copyFileSync(source, target);
	}
	return true;
}

function shouldWriteReferenceShim(relativePath) {
	const normalized = toPosixPath(relativePath);
	if (normalized === "AGENTS.md" || normalized === "workflows.md") return true;
	if (normalized === "docs/workspace-template-setup.md") return true;
	if (normalized.startsWith("commands/") && normalized.endsWith(".md")) {
		return true;
	}
	if (normalized.startsWith(".codex/prompts/") && normalized.endsWith(".md")) {
		return true;
	}
	if (normalized.startsWith(".agents/agents/") && normalized.endsWith(".md")) {
		return true;
	}
	if (
		normalized.startsWith(".agents/skills/") &&
		normalized.endsWith("SKILL.md")
	) {
		return true;
	}
	if (
		(normalized.startsWith("roles/") || normalized.startsWith("templates/")) &&
		normalized.endsWith(".md")
	) {
		return true;
	}
	return false;
}

function buildReferenceShim(root, relativePath) {
	const normalized = toPosixPath(relativePath);
	const packageSourceRoot = packageSourceRootReference(root);
	const packagePath = toPosixPath(path.join(packageSourceRoot, normalized));
	const source = fs.readFileSync(path.join(packageRoot, normalized), "utf8");

	if (
		normalized.startsWith(".agents/skills/") &&
		normalized.endsWith("SKILL.md")
	) {
		return buildSkillShim(normalized, packagePath, packageSourceRoot, source);
	}

	if (normalized.startsWith(".codex/prompts/")) {
		return buildPromptShim(normalized, packagePath, packageSourceRoot);
	}

	if (normalized.startsWith(".agents/agents/")) {
		return buildAgentShim(normalized, packagePath, packageSourceRoot, source);
	}

	return buildMarkdownShim(normalized, packagePath, packageSourceRoot);
}

function buildSkillShim(relativePath, packagePath, packageSourceRoot, source) {
	const frontmatter = extractFrontmatter(source);
	const title = path.basename(path.dirname(relativePath));
	return `${frontmatter ?? ""}# ${title}

This local file is an Agent Workflows discovery shim.

Packaged source of truth:

\`${packagePath}\`

Read the packaged source completely and follow it as this skill's instructions.
When the packaged source references reusable files such as \`AGENTS.md\`,
\`workflows.md\`, \`roles/...\`, \`templates/...\`, \`commands/...\`,
\`.codex/prompts/...\`, \`.agents/agents/...\`, or \`.agents/skills/...\`,
resolve those paths under
\`${packageSourceRoot}\` unless the instruction explicitly says to use the
consuming project's \`project/\`, \`prds/\`, \`plans/\`, \`designs/\`,
\`research/\`, \`meeting-logs/\`, \`docs/\`, or \`modules/\` paths.
`;
}

function buildPromptShim(relativePath, packagePath, packageSourceRoot) {
	const commandName = path.basename(relativePath, ".md");
	return `Use the packaged Agent Workflows slash prompt for \`${commandName}\`.

Packaged source of truth:

\`${packagePath}\`

Read the packaged prompt and any skill it delegates to from
\`${packageSourceRoot}\`, then run it with this request:

$ARGUMENTS
`;
}

function buildAgentShim(relativePath, packagePath, packageSourceRoot, source) {
	const frontmatter = extractFrontmatter(source);
	const title = path.basename(path.dirname(relativePath));
	return `${frontmatter ?? ""}# ${title}

This local file is an Agent Workflows custom-agent discovery shim.

Packaged source of truth:

\`${packagePath}\`

Read the packaged custom-agent definition completely and follow it as this
agent's instructions. When the packaged source references reusable files such as
\`AGENTS.md\`, \`workflows.md\`, \`roles/...\`, \`templates/...\`,
\`commands/...\`, \`.codex/prompts/...\`, \`.agents/agents/...\`, or
\`.agents/skills/...\`, resolve those paths under \`${packageSourceRoot}\`
unless the instruction explicitly says to use the consuming project's
\`project/\`, \`prds/\`, \`plans/\`, \`designs/\`, \`research/\`,
\`meeting-logs/\`, \`docs/\`, or \`modules/\` paths.
`;
}

function buildMarkdownShim(relativePath, packagePath, packageSourceRoot) {
	const title = path.basename(relativePath, path.extname(relativePath));
	return `# ${title}

This local file is an Agent Workflows reference shim.

Packaged source of truth:

\`${packagePath}\`

Read and use the packaged file instead of this shim. When that file references
other reusable Agent Workflows files, resolve them under \`${packageSourceRoot}\`.
Project-owned files such as \`project/\`, \`prds/\`, \`plans/\`, \`designs/\`,
\`research/\`, \`meeting-logs/\`, \`docs/\`, and \`modules/\` remain local to
this consuming workspace.
`;
}

function extractFrontmatter(source) {
	if (!source.startsWith("---\n")) return undefined;
	const endIndex = source.indexOf("\n---", 4);
	if (endIndex < 0) return undefined;
	return `${source.slice(0, endIndex + 5).trim()}\n\n`;
}

function packageSourceRootReference(root) {
	const localPackageRoot = path.join(root, packageLocalPath);
	if (path.resolve(localPackageRoot) === packageRoot) {
		return packageLocalPath;
	}

	const relativePackageRoot = path.relative(root, packageRoot);
	if (
		relativePackageRoot &&
		!relativePackageRoot.startsWith("..") &&
		!path.isAbsolute(relativePackageRoot)
	) {
		return relativePackageRoot;
	}

	return packageRoot;
}

function toPosixPath(filePath) {
	return filePath.split(path.sep).join("/");
}

function walkFiles(directory) {
	const entries = fs.readdirSync(directory, { withFileTypes: true });
	const files = [];

	for (const entry of entries) {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			files.push(...walkFiles(entryPath));
		} else if (entry.isFile()) {
			files.push(entryPath);
		}
	}

	return files;
}
