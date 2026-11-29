import fs from "node:fs";
import path from "node:path";
import type { HardnessScanReport, ProjectProfile } from "../../../types";
import {
	buildScanReportFromResults,
	type FileScanResult,
} from "./hardnessScanner";

function walkCodeFiles(directory: string): string[] {
	if (!fs.existsSync(directory)) {
		return [];
	}

	const entries = fs.readdirSync(directory, { withFileTypes: true });
	const files: string[] = [];

	for (const entry of entries) {
		const entryPath = path.join(directory, entry.name);

		if (entry.isDirectory()) {
			if (
				["node_modules", "dist", "target", ".git", "build"].includes(entry.name)
			) {
				continue;
			}
			files.push(...walkCodeFiles(entryPath));
			continue;
		}

		if (entry.isFile() && /\.(tsx?|rs)$/i.test(entry.name)) {
			files.push(entryPath);
		}
	}

	return files;
}

function scanCodeFile(workspaceRoot: string, filePath: string): FileScanResult {
	const content = fs.readFileSync(filePath, "utf8");
	const lines = content.split("\n");
	const lineCount = lines.length;
	const relativePath = path.relative(workspaceRoot, filePath);
	const isTsx = filePath.endsWith(".tsx");

	let rawHtmlTagsCount = 0;
	let destructuredParamPropsCount = 0;
	let missingBlockBracesCount = 0;
	let useCallbackCount = 0;
	let hardcodedStringJsxCount = 0;

	if (isTsx) {
		const rawTagsMatches = content.match(
			/<(div|span|p|button|input|select)\b/g,
		);
		rawHtmlTagsCount = rawTagsMatches ? rawTagsMatches.length : 0;

		const destructuredParamMatches = content.match(
			/function\s+[A-Z]\w*\s*\(\s*\{/g,
		);
		destructuredParamPropsCount = destructuredParamMatches
			? destructuredParamMatches.length
			: 0;

		const jsxTextMatches = content.match(/>\s*[A-Za-z][^<{\n]{1,100}\s*</g);
		hardcodedStringJsxCount = jsxTextMatches ? jsxTextMatches.length : 0;
	}

	const missingBracesMatches = content.match(
		/\bif\s*\([^)]+\)\s*(?!\{)[^\n;]+;/g,
	);
	missingBlockBracesCount = missingBracesMatches
		? missingBracesMatches.length
		: 0;

	const useCallbackMatches = content.match(/\buseCallback\b/g);
	useCallbackCount = useCallbackMatches ? useCallbackMatches.length : 0;

	const stateSyncEffectMatches = content.match(
		/useEffect\s*\([\s\S]{0,500}?\bset[A-Z]\w*\s*\(/g,
	);
	const consoleErrorMatches = content.match(/\bconsole\.error\s*\(/g);
	const functionMatches = content.match(
		/\b(?:function\s+\w+|(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>)\s*\{/g,
	);

	let longFunctionCount = 0;
	for (const match of functionMatches ?? []) {
		const start = content.indexOf(match);
		const openingBrace = content.indexOf("{", start);
		let depth = 0;
		let closingBrace = -1;

		for (let index = openingBrace; index < content.length; index += 1) {
			if (content[index] === "{") depth += 1;
			if (content[index] === "}") depth -= 1;
			if (depth === 0) {
				closingBrace = index;
				break;
			}
		}

		if (
			closingBrace >= 0 &&
			content.slice(start, closingBrace).split("\n").length > 50
		) {
			longFunctionCount += 1;
		}
	}

	return {
		relativePath,
		lineCount,
		rawHtmlTagsCount,
		destructuredParamPropsCount,
		missingBlockBracesCount,
		useCallbackCount,
		rawUseEffectCount: (content.match(/\buseEffect\b/g) || []).length,
		stateSyncEffectCount: stateSyncEffectMatches?.length ?? 0,
		consoleErrorCount: consoleErrorMatches?.length ?? 0,
		longFunctionCount,
		hardcodedStringJsxCount,
	};
}

export function loadHardnessScanReport(
	workspaceRoot: string,
	projectProfile: ProjectProfile,
	timestamp: string,
): HardnessScanReport {
	const scanDirs = [
		...projectProfile.repositories.flatMap(
			(repository) => repository.codeScanDirectories ?? [],
		),
		path.join(workspaceRoot, "dashboard/src"),
	].map((directory) =>
		path.isAbsolute(directory)
			? directory
			: path.join(workspaceRoot, directory),
	);

	const codeFiles = scanDirs.flatMap((dir) => walkCodeFiles(dir));
	const scanResults = codeFiles.map((file) =>
		scanCodeFile(workspaceRoot, file),
	);

	return buildScanReportFromResults(scanResults, timestamp);
}
